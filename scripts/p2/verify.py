#!/usr/bin/env python3
"""P2 驗證：瀏覽器版生成器（web/gen/）vs Python 01_build_pack.py，5 個地點。

  python3 scripts/p2/verify.py                 # 5 個地點都跑
  python3 scripts/p2/verify.py --only jiufen   # 只跑一個
  python3 scripts/p2/verify.py --skip-ref      # Python 參考包已有就不重跑

需要：Vite 開發伺服器（npm run dev，port 4385；R2 還沒有的版本用 VITE_DIORAMA_DATA=/local-data/ npm run dev 讀本機檔）＋agent-browser（有視窗的 Chrome；--session 預設 diorama-verify）。
流程：
  ref：01_build_pack.py（原始來源：20 m DTM、z16 建物碎片、全臺 pbf、樹冠 tif）→ work/p2/ref/<地點>/
  js ：瀏覽器開 web/gen/test.html，跑 worker（只讀 R2 上的 P1 圖磚與 bathy 高程）→ 存成同格式 → work/p2/js/<地點>/
  比對：沿用 scripts/p1/verify.py 的 compare（建物、道路、分區、水體、樹點、水塔、加蓋），加上高程差異統計與生成時間。
每個地點重開一次瀏覽器（新設定檔、沒有快取）跑兩次 JS：第一次＝冷開（PMTiles 目錄、圖磚、CDN 套件都要下載），第二次＝暖快取。
"""
import argparse
import base64
import json
import os
import subprocess
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
PROJ = HERE.parents[1]
WORK = PROJ / "work/p2"
sys.path.insert(0, str(PROJ / "scripts/p1"))
from verify import compare, recipe_args  # noqa: E402
from run import VERIFY  # noqa: E402
# 建物 v2（臺中官方建物）多驗兩塊：臺中車站一帶、跨臺中市界（霧峰／草屯一帶）。原本五個地點都在臺中外。
VERIFY = VERIFY + [("taichung-station", 120.6847, 24.1372, 1800), ("taichung-border", 120.6975, 24.0068, 1800)]


def ab(session, *args, timeout=120):
    r = subprocess.run(["perl", "-e", "alarm shift; exec @ARGV", str(timeout), "agent-browser", "--session", session, *args],
                       capture_output=True, text=True)
    if r.returncode != 0:
        raise RuntimeError(f"agent-browser {args[:1]} 失敗：{r.stderr[-500:]}")
    return r.stdout.strip()


def ab_eval(session, js, timeout=120):
    out = ab(session, "eval", js, timeout=timeout)
    v = json.loads(out.splitlines()[-1])
    return json.loads(v) if isinstance(v, str) and v[:1] in "{[" else v


def run_js(session, base, name, lon, lat, size):
    params = json.dumps({"lon": lon, "lat": lat, "size_m": size, "name": name})
    cold = ab_eval(session, f"__gen.run({params}).then(t => JSON.stringify(t))", timeout=180)
    warm = ab_eval(session, f"__gen.run({params}).then(t => JSON.stringify(t))", timeout=180)
    if "error" in warm:
        raise RuntimeError(f"{name}：JS 生成失敗 {warm}")
    pack = ab_eval(session, "__gen.dump()", timeout=120)
    d = WORK / "js" / name
    d.mkdir(parents=True, exist_ok=True)
    (d / "height.f32").write_bytes(base64.b64decode(pack["height"]))
    (d / "trees.f32").write_bytes(base64.b64decode(pack["trees"]))
    for k in ("buildings", "roads", "landuse", "water", "features", "meta"):
        (d / f"{k}.json").write_text(json.dumps(pack[k], ensure_ascii=False))
    return cold, warm


def exact_roofs(ref, js):
    """水塔與加蓋改成每棟獨立亂數後，兩邊應逐一相同：Python 的每一個在瀏覽器版找最近的一個，
    水塔位置差 ≤ 0.1 m、加蓋重心差 ≤ 0.5 m 算相同（舊版用取整後比集合，剛好跨格的會被誤判不同）。"""
    from scipy.spatial import cKDTree

    def load(d):
        b = json.loads((d / "buildings.json").read_text()); f = json.loads((d / "features.json").read_text())
        t = np.array([x[:2] for x in f.get("tanks", [])], float).reshape(-1, 2)
        a = np.array([np.asarray(x["rings"][0])[:, :2].mean(0) for x in b if x.get("src") == "roof_add"], float).reshape(-1, 2)
        return t, a

    def hit(a, b, tol):
        if not len(a) or not len(b):
            return 0
        return int((cKDTree(b).query(a)[0] <= tol).sum())
    (tr, ar), (tj, aj) = load(ref), load(js)
    nt, na = hit(tr, tj, 0.1), hit(ar, aj, 0.5)
    pct = lambda n, a: round(n / len(a) * 100 - 100, 2) if len(a) else 0.0
    return [{"item": "水塔逐一相同（最近的一個 ≤ 0.1 m）", "ref": len(tr), "p1": nt, "diff_pct": pct(nt, tr), "note": f"瀏覽器版 {len(tj)} 個"},
            {"item": "加蓋逐一相同（重心最近 ≤ 0.5 m）", "ref": len(ar), "p1": na, "diff_pct": pct(na, ar), "note": f"瀏覽器版 {len(aj)} 個"}]


def height_stats(ref, js):
    mr = json.loads((ref / "meta.json").read_text()); mj = json.loads((js / "meta.json").read_text())
    n = mr["height"]["n"]; p = mr["height"]["pad_cells"]
    a = np.fromfile(ref / "height.f32", "<f4").reshape(n, n)[p:-p, p:-p]
    b = np.fromfile(js / "height.f32", "<f4").reshape(n, n)[p:-p, p:-p]
    d = b - a
    land = a > 0.3
    q = lambda x: round(float(x), 2)
    return {"n": n, "mean": q(d.mean()), "mae": q(np.abs(d).mean()), "p95_abs": q(np.percentile(np.abs(d), 95)),
            "max_abs": q(np.abs(d).max()), "land_mae": q(np.abs(d[land]).mean()) if land.any() else None,
            "ref_range": [q(a.min()), q(a.max())], "js_range": [q(b.min()), q(b.max())],
            "exag": [mr.get("suggest_exag"), mj.get("suggest_exag")], "base": [mr.get("base_m"), mj.get("base_m")],
            "sea": [bool(mr.get("sea")), bool(mj.get("sea"))]}


def open_browser(a):
    ab(a.session, "--headed", "--args", "--disable-backgrounding-occluded-windows,--disable-renderer-backgrounding,--disable-background-timer-throttling",
       "open", f"{a.url}?r={os.urandom(3).hex()}", timeout=60)
    for _ in range(50):  # 等 test.html 的 module 載完
        try:
            if ab_eval(a.session, "typeof __gen", timeout=10) == "object":
                return
        except Exception:
            pass
    raise RuntimeError("測試頁沒有載入")


SHOTS = PROJ / "renders/preview"


def shots(a, names):
    """同角度截圖：同一個 viewer、同一個預設視角（hero），左 Python、右 JS；拼總覽。"""
    from PIL import Image, ImageDraw, ImageFont
    ab(a.session, "set", "viewport", "1280", "800", timeout=30)
    tiles = []
    for name, lon, lat, size in VERIFY:
        if name not in names:
            continue
        pair = []
        for side in ("py", "js"):
            if side == "py":
                js = f"__gen.loadDir('../../work/p2/ref/{name}/').then(p => __gen.show(p))"
            else:
                params = json.dumps({"lon": lon, "lat": lat, "size_m": size, "name": name})
                js = f"__gen.run({params}).then(() => __gen.show(window.__last))"
            ab_eval(a.session, js, timeout=180)
            ab_eval(a.session, "(async () => { const w = document.getElementById('v').contentWindow; w.__diorama.setStyle('white'); w.__diorama.setTime(0.4); "
                    "w.__diorama.setView('hero'); w.__diorama.clean(true); await new Promise(r => setTimeout(r, 1500)); w.__diorama.renderNow(); return 'ok'; })()", timeout=60)
            out = SHOTS / f"r8_{name}_{side}.png"
            ab(a.session, "screenshot", str(out), timeout=60)
            pair.append(out)
        tiles.append((name, pair))
    W, H = 640, 400
    FONT = Path("/System/Library/Fonts/STHeiti Medium.ttc")
    font = ImageFont.truetype(str(FONT), 22) if FONT.exists() else None
    sheet = Image.new("RGB", (W * 2, (H + 36) * len(tiles) + 40), "#f4f3f0")
    d = ImageDraw.Draw(sheet)
    d.text((16, 8), "左：Python 建包（20 m DTM）　右：瀏覽器生成（R2 圖磚，z13 高程）　同一個 viewer、同一個視角", fill="#2a2a28", font=font)
    for i, (name, pair) in enumerate(tiles):
        y = 40 + i * (H + 36)
        d.text((16, y + 4), name, fill="#2a2a28", font=font)
        for k, pth in enumerate(pair):
            sheet.paste(Image.open(pth).convert("RGB").resize((W, H)), (k * W, y + 34))
    out = SHOTS / "r8_compare_overview.png"
    sheet.save(out)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only")
    ap.add_argument("--skip-ref", action="store_true")
    ap.add_argument("--url", default="http://localhost:4385/web/gen/test.html")   # npm run dev（Vite）
    ap.add_argument("--session", default="diorama-verify")
    ap.add_argument("--shots-only", action="store_true", help="只拍同角度截圖（比對結果沿用 result.json）")
    ap.add_argument("--doc-only", action="store_true", help="只用 result.json 重寫 docs/P2-VERIFY.md")
    ap.add_argument("--local-data", action="store_true", help="開發伺服器用 VITE_DIORAMA_DATA=/local-data/ 讀本機檔（文件註明下載時間不是 R2）")
    a = ap.parse_args()
    results = json.loads((WORK / "result.json").read_text()) if (WORK / "result.json").exists() else {}
    if a.doc_only:
        return write_doc(results, a.local_data)
    open_browser(a)
    if a.shots_only:
        try:
            print(shots(a, [n for n, *_ in VERIFY if not a.only or n == a.only]))
        finally:
            ab(a.session, "close", timeout=30)
        return
    try:
        for name, lon, lat, size in VERIFY:
            if a.only and a.only != name:
                continue
            base = recipe_args(name, lon, lat, size)
            ref = WORK / "ref"
            if not (a.skip_ref and (ref / name / "meta.json").exists()):
                print(f"[{name}] Python", flush=True)
                subprocess.run([sys.executable, str(PROJ / "scripts/01_build_pack.py")] + base + ["--out", str(ref)], check=True, capture_output=True)
            print(f"[{name}] JS", flush=True)
            # 每個地點重開瀏覽器（新的設定檔＝沒有 HTTP 快取）：第一次＝冷開，第二次＝暖快取
            ab(a.session, "close", timeout=30)
            open_browser(a)
            cold, warm = run_js(a.session, base, name, lon, lat, size)
            rows = compare(ref / name, WORK / "js" / name)
            rows += exact_roofs(ref / name, WORK / "js" / name)
            pyt = json.loads((ref / name / "meta.json").read_text()).get("build_seconds")
            results[name] = {"rows": rows, "height": height_stats(ref / name, WORK / "js" / name),
                             "time": {"cold": cold, "warm": warm, "python_s": pyt}}
            bad = [x for x in rows if abs(x["diff_pct"]) > 5]
            print(f"[{name}] 超過 5%：{len(bad)}；冷開 {cold.get('wall')} ms（下載 {cold.get('download')}）、暖 {warm.get('wall')} ms", flush=True)
            (WORK / "result.json").write_text(json.dumps(results, ensure_ascii=False, indent=1))
    finally:
        try:
            ab(a.session, "close", timeout=30)
        except Exception:
            pass
    write_doc(results, a.local_data)


def write_doc(results, local_data=False):
    L = ["# P2 驗證：瀏覽器生成 vs Python", "",
         "> `python3 scripts/p2/verify.py` 自動產生。ref＝`01_build_pack.py`（原始來源）；js＝`web/gen/` 在 Chrome 的 Web Worker 裡生成（只讀 R2 圖磚）。",
         "> 差異 > 5% 標 ⚠️，原因見文末「已知差異」。", "",
         "## 生成時間（開發用 Mac，" + ("圖磚讀本機檔（/local-data），下載時間不代表 R2）" if local_data else "家用網路）"), "",
         "| 地點 | 冷開：總計（下載＋計算） | 暖快取：總計（下載＋計算） | 下載量 | Python 建包 |", "|---|---|---|---|---|"]
    for name, *_ in VERIFY:
        if name not in results:
            continue
        t = results[name]["time"]; c, w = t["cold"], t["warm"]
        L.append(f"| {name} | {c['wall'] / 1000:.1f} s（{c['download'] / 1000:.1f}＋{c['compute'] / 1000:.1f}） | "
                 f"{w['wall'] / 1000:.1f} s（{w['download'] / 1000:.1f}＋{w['compute'] / 1000:.1f}） | {c['bytes'] / 1e6:.1f} MB／{c['requests']} 次 | {t['python_s']} s |")
    L += ["", "## 高程（JS：terrarium z13 雙線性；Python：20 m DTM 三次摺積＋GEBCO）", "",
          "| 地點 | 平均差 | 平均絕對差 | 陸地平均絕對差 | 95% 絕對差 | 最大絕對差 | 範圍 ref → js | 建議誇大 ref／js | 基準 ref／js | 海 |", "|---|---|---|---|---|---|---|---|---|---|"]
    for name, *_ in VERIFY:
        if name not in results:
            continue
        h = results[name]["height"]
        L.append(f"| {name} | {h['mean']:+.2f} m | {h['mae']} m | {h['land_mae']} m | {h['p95_abs']} m | {h['max_abs']} m | "
                 f"{h['ref_range']} → {h['js_range']} | {h['exag'][0]}／{h['exag'][1]} | {h['base'][0]}／{h['base'][1]} | {h['sea'][0]}／{h['sea'][1]} |")
    L.append("")
    for name, *_ in VERIFY:
        if name not in results:
            continue
        L += [f"## {name}", "", "| 項目 | Python | JS | 差異 |", "|---|---:|---:|---:|"]
        for x in results[name]["rows"]:
            flag = " ⚠️" if abs(x["diff_pct"]) > 5 else ""
            L.append(f"| {x['item']} | {x['ref']:g} | {x['p1']:g} | {x['diff_pct']:+.2f}%{flag} |")
        L.append("")
    notes = PROJ / "docs/P2-VERIFY-notes.md"
    if notes.exists():
        L.append(notes.read_text())
    (PROJ / "docs/P2-VERIFY.md").write_text("\n".join(L))


if __name__ == "__main__":
    main()
