#!/usr/bin/env python3
"""微縮地景模型的本機小後端（內部版；只用 Python 標準庫）。

同一個 port 同時提供：
  靜態檔   /web/…、/data/packs/…（整個 projects/2026-12-diorama/）
  API      GET  /api/packs              已生成的資料包（收藏列）
           POST /api/build              {lon, lat, size_m, title} → 建包工作（同參數有快取就不重建）
           GET  /api/job/<id>           工作進度：state、stage、elapsed_s、error
           GET  /api/search?q=…         本機地名辭書（內政部 gazetteer：地標、聚落、自然地理實體）
           POST /api/thumb/<pack>       網頁送來的縮圖（PNG data URL）存成 data/packs/<pack>/thumb.png

用法（在 map-atelier 根目錄）：
  python3 projects/2026-12-diorama/scripts/serve.py --port 4383
  瀏覽器開 http://127.0.0.1:4383/web/

建包一次只跑一個（鎖），在暫存資料夾建好才換名，失敗的不會變成快取。只綁 127.0.0.1。
"""
import argparse
import base64
import csv
import json
import os
import re
import shutil
import subprocess
import sys
import threading
import time
import uuid
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from pack_index import write_index  # noqa: E402
PROJ = HERE.parent
PACKS = PROJ / "data/packs"
GAZ = Path(os.environ.get("DIORAMA_GIS_ROOT") or (PROJ.parent if (PROJ.parent / "taipei-gis-analytics").exists() else PROJ.parents[2])) / "taipei-gis-analytics/data/raw/base_map/gazetteer"
SIZE_MIN, SIZE_MAX = 800, 3000
STAGES = ["高程", "水體", "道路與分區（OSM）", "建物", "樹", "寫出"]

JOBS = {}
BUILD_LOCK = threading.Lock()


def recipe_presets():
    """recipe.json 裡的 pack（中心、邊長相同就直接用那個名字，例如 xiangshan-xinyi）。"""
    out = {}
    try:
        r = json.loads((PROJ / "recipe.json").read_text())
    except (OSError, ValueError):
        return out
    for name, p in r.get("packs", {}).items():
        a = p.get("args", [])
        try:
            lon, lat, size = (float(a[a.index(k) + 1]) for k in ("--lon", "--lat", "--size"))
        except (ValueError, IndexError):
            continue
        out[(round(lon, 4), round(lat, 4), int(size))] = name
    return out


def pack_name(lon, lat, size):
    hit = recipe_presets().get((round(lon, 4), round(lat, 4), int(size)))
    if hit:
        return hit, True
    return f"p{lat:.4f}n{lon:.4f}e{int(size)}".replace(".", "-"), False


def pack_summary(d):
    try:
        m = json.loads((d / "meta.json").read_text())
    except (OSError, ValueError):
        return None
    st = d.stat().st_mtime
    return {"name": d.name, "title": m.get("title"), "center": m.get("center"), "size_m": m.get("size_m"),
            "built": m.get("built"), "build_seconds": m.get("build_seconds"),
            # 相對 repo 根目錄（網頁在 web/ 底下會自己補 ../）
            "thumb": f"data/packs/{d.name}/thumb.png?{int((d / 'thumb.png').stat().st_mtime)}" if (d / "thumb.png").exists() else None,
            "mtime": st}


# ---------- 地名辭書 ----------
GAZ_ROWS = []


def load_gazetteer():
    for sub, fn in (("moi_landmark_40454", "landmark.csv"), ("moi_settlement_53677", "settlement.csv"),
                    ("moi_natural_40456", "natural.csv")):
        p = GAZ / sub / fn
        if not p.exists():
            continue
        with p.open(encoding="utf-8-sig") as f:
            for r in csv.DictReader(f):
                try:
                    GAZ_ROWS.append((r["PlaceName"], r.get("AnotherName") or "", r.get("Type") or "", r.get("County") or "",
                                     r.get("Town") or "", float(r["Longitude"]), float(r["Latitude"])))
                except (ValueError, KeyError):
                    continue


def search(q, limit=12):
    q = q.strip()
    if not q:
        return []
    exact, starts, contains = [], [], []
    for name, alt, typ, county, town, lon, lat in GAZ_ROWS:
        hit = {"name": name, "type": typ, "county": county, "town": town, "lon": lon, "lat": lat}
        if name == q:
            exact.append(hit)
        elif name.startswith(q) or alt.startswith(q):
            starts.append(hit)
        elif q in name or q in alt or q in town:
            contains.append(hit)
        if len(exact) + len(starts) >= limit * 2:
            break
    return (exact + starts + contains)[:limit]


# ---------- 建包 ----------
def run_build(job):
    job["state"] = "queued"
    with BUILD_LOCK:
        job["state"] = "running"
        t0 = time.time()
        job["t0"] = t0
        name = job["name"]
        tmp = PACKS / f".building-{name}-{job['id'][:6]}"
        if tmp.exists():
            shutil.rmtree(tmp)
        cmd = [sys.executable, "-u", str(HERE / "01_build_pack.py"), "--name", name, "--title", job["title"],
               "--lon", f"{job['lon']:.5f}", "--lat", f"{job['lat']:.5f}", "--size", str(job["size"]),
               "--out", str(tmp)]
        log = []
        try:
            p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, cwd=str(PROJ))
            for line in p.stdout:
                line = line.rstrip()
                log.append(line)
                if line.startswith("[stage] "):
                    job["stage"] = line[8:]
            p.wait()
            if p.returncode != 0:
                raise RuntimeError("\n".join(log[-6:]) or f"exit {p.returncode}")
            dst = PACKS / name
            if dst.exists():
                shutil.rmtree(dst)
            (tmp / name).rename(dst)
            write_index()   # 靜態清單（本機生成的 p… 地點不列）
            job["state"] = "done"
        except Exception as e:  # noqa: BLE001 —— 錯誤原文交給前端顯示
            job["state"] = "error"
            job["error"] = str(e)[-800:]
        finally:
            if tmp.exists():
                shutil.rmtree(tmp, ignore_errors=True)
            job["elapsed_s"] = round(time.time() - t0, 1)


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(PROJ), **kw)

    def log_message(self, fmt, *args):
        if "/api/" in (self.path or ""):
            sys.stderr.write("[api] " + fmt % args + "\n")

    def send_json(self, obj, code=200):
        b = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def body(self):
        n = int(self.headers.get("Content-Length") or 0)
        return self.rfile.read(n) if n else b""

    def end_headers(self):
        if not self.path.startswith("/api/"):
            self.send_header("Cache-Control", "no-cache")   # 內部版：改了網頁或重建資料包，重新整理就看得到
        super().end_headers()

    def do_GET(self):
        u = urlparse(self.path)
        if u.path == "/":
            self.send_response(302)
            self.send_header("Location", "/web/")
            self.end_headers()
            return
        if u.path == "/web/backend.json":
            return self.send_json({"api": True})   # 靜態網站上這個檔寫的是 false：網頁靠它判斷有沒有後端
        if u.path == "/api/packs":
            items = [s for d in sorted(PACKS.iterdir()) if d.is_dir() and not d.name.startswith(".") for s in [pack_summary(d)] if s]
            items.sort(key=lambda s: -s["mtime"])
            return self.send_json(items)
        if u.path.startswith("/api/job/"):
            j = JOBS.get(u.path.rsplit("/", 1)[-1])
            if not j:
                return self.send_json({"error": "沒有這個工作"}, 404)
            out = {k: v for k, v in j.items() if k != "t0"}
            if j["state"] == "running":
                out["elapsed_s"] = round(time.time() - j["t0"], 1)
            out["stage_index"] = STAGES.index(j["stage"]) if j.get("stage") in STAGES else -1
            out["stage_count"] = len(STAGES)
            return self.send_json(out)
        if u.path == "/api/search":
            return self.send_json(search(parse_qs(u.query).get("q", [""])[0]))
        return super().do_GET()

    def do_POST(self):
        u = urlparse(self.path)
        if u.path == "/api/build":
            try:
                req = json.loads(self.body() or b"{}")
                lon, lat, size = float(req["lon"]), float(req["lat"]), int(round(float(req["size_m"])))
            except (ValueError, KeyError, TypeError):
                return self.send_json({"error": "需要 lon、lat、size_m"}, 400)
            if not (SIZE_MIN <= size <= SIZE_MAX):
                return self.send_json({"error": f"邊長要在 {SIZE_MIN}–{SIZE_MAX} m"}, 400)
            if not (119.3 <= lon <= 122.1 and 21.8 <= lat <= 25.4):
                return self.send_json({"error": "目前只支援臺灣本島與附近（資料範圍）"}, 400)
            name, preset = pack_name(lon, lat, size)
            if (PACKS / name / "meta.json").exists():
                return self.send_json({"name": name, "cached": True, "summary": pack_summary(PACKS / name)})
            for j in JOBS.values():   # 同一個包已在排隊或建造中 → 回同一個工作
                if j["name"] == name and j["state"] in ("queued", "running"):
                    return self.send_json({"name": name, "cached": False, "job": j["id"]})
            title = (str(req.get("title") or "").strip() or f"{lat:.4f}°N {lon:.4f}°E")[:40]
            jid = uuid.uuid4().hex
            JOBS[jid] = {"id": jid, "name": name, "title": title, "lon": lon, "lat": lat, "size": size,
                         "state": "queued", "stage": None, "elapsed_s": 0, "error": None}
            threading.Thread(target=run_build, args=(JOBS[jid],), daemon=True).start()
            return self.send_json({"name": name, "cached": False, "job": jid})
        if u.path.startswith("/api/thumb/"):
            name = u.path.rsplit("/", 1)[-1]
            d = PACKS / name
            if not re.fullmatch(r"[A-Za-z0-9_-]+", name) or not (d / "meta.json").exists():
                return self.send_json({"error": "沒有這個資料包"}, 404)
            m = re.match(rb"data:image/png;base64,(.*)", self.body(), re.S)
            if not m:
                return self.send_json({"error": "需要 PNG data URL"}, 400)
            png = base64.b64decode(m.group(1))
            if len(png) > 3_000_000:
                return self.send_json({"error": "太大"}, 413)
            (d / "thumb.png").write_bytes(png)
            write_index()
            return self.send_json({"ok": True})
        return self.send_json({"error": "not found"}, 404)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=4383)
    a = ap.parse_args()
    load_gazetteer()
    srv = ThreadingHTTPServer(("127.0.0.1", a.port), Handler)
    print(f"diorama 後端：http://127.0.0.1:{a.port}/web/（地名 {len(GAZ_ROWS)} 筆）", flush=True)
    srv.serve_forever()


if __name__ == "__main__":
    main()
