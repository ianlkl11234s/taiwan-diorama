#!/usr/bin/env python3
"""下載並彙整全臺 16 縣市官方開放「門牌位置坐標」資料（皆為政府資料開放授權條款第 1 版），
逐縣市串流解析中文／數字樓層、轉換 WGS84、以 1 m 格彙整成獨特建築點位後即刪原始大檔，
最終輸出單一精簡索引：work/p1/addr/tw_addr_pts.parquet（供 build_buildings_v4.py 使用）。"""
from __future__ import annotations

import csv
import io
import json
import math
import os
import re
import subprocess
import time
import urllib.request
import zipfile
from pathlib import Path

import duckdb
from pyproj import Transformer

ROOT = Path(__file__).resolve().parents[2]
WORK = ROOT / "work/p1"
EXP_ADDR = WORK / "exp_addr"
ADDR_DIR = WORK / "addr"
COUNTIES_DIR = ADDR_DIR / "counties"
OUT_PARQUET = ADDR_DIR / "tw_addr_pts.parquet"
MANIFEST = ADDR_DIR / "manifest.json"

# 16 個提供免費開放門牌坐標（data.gov.tw license=1）之縣市；臺中市已有 1/1000 官方建物不需門牌補底
COUNTIES = [
    {"id": "taipei", "name": "臺北市", "nid": 155472, "crs": "EPSG:3826", "pick": "first_csv", "local": EXP_ADDR / "taipei_addr.csv"},
    {"id": "newtaipei", "name": "新北市", "nid": 168887, "crs": "EPSG:3826", "pick": "first_csv"},
    {"id": "taoyuan", "name": "桃園市", "nid": 157689, "crs": "EPSG:3826", "pick": "last_csv"},
    {"id": "hsinchu_city", "name": "新竹市", "nid": 157547, "crs": "EPSG:3826", "pick": "all_csv"},
    {"id": "hsinchu_county", "name": "新竹縣", "nid": 172380, "crs": "EPSG:3826", "pick": "first_csv"},
    {"id": "miaoli", "name": "苗栗縣", "nid": 178083, "crs": "EPSG:3826", "pick": "first_csv"},
    {"id": "changhua", "name": "彰化縣", "nid": 170727, "crs": "EPSG:3826", "pick": "first_csv"},
    {"id": "chiayi_county", "name": "嘉義縣", "nid": 172873, "crs": "EPSG:3826", "pick": "first_csv"},
    {"id": "tainan", "name": "臺南市", "nid": 120044, "crs": "EPSG:3826", "pick": "first_csv"},
    {"id": "kaohsiung", "name": "高雄市", "nid": 177859, "crs": "EPSG:3826", "pick": "latest_csv", "local": EXP_ADDR / "kaohsiung_addr.csv"},
    {"id": "pingtung", "name": "屏東縣", "nid": 170847, "crs": "EPSG:3826", "pick": "first_csv"},
    {"id": "hualien", "name": "花蓮縣", "nid": 175221, "crs": "EPSG:3826", "pick": "first_csv"},
    {"id": "taitung", "name": "臺東縣", "nid": 165619, "crs": "EPSG:3826", "pick": "first_csv"},
    {"id": "penghu", "name": "澎湖縣", "nid": 170852, "crs": "EPSG:3825", "pick": "first_csv", "local": EXP_ADDR / "penghu_addr.csv"},
    {"id": "kinmen", "name": "金門縣", "nid": 171571, "crs": "EPSG:3825", "pick": "first_csv"},
]

CN_DIG = {"零": 0, "〇": 0, "一": 1, "二": 2, "兩": 2, "三": 3, "四": 4, "五": 5, "六": 6, "七": 7, "八": 8, "九": 9}
FW_TRANS = str.maketrans("０１２３４５６７８９Ｆｆ", "0123456789Ff")
FLOOR_RE = re.compile(r"([0-9一二兩三四五六七八九十百零〇]{1,4})\s*(?:樓|F)")


def log(msg: str) -> None:
    print(f"[{time.strftime('%H:%M:%S')}] {msg}", flush=True)


def parse_cn_int(s: str) -> int | None:
    s = s.strip()
    if not s:
        return None
    if s.isdigit():
        return int(s)
    total = 0
    cur = 0
    for ch in s:
        if ch in CN_DIG:
            cur = CN_DIG[ch]
        elif ch == "十":
            total += (cur if cur else 1) * 10
            cur = 0
        elif ch == "百":
            total += (cur if cur else 1) * 100
            cur = 0
        else:
            return None
    val = total + cur
    return val if val > 0 else None


def parse_floor(text: str) -> int | None:
    if not text:
        return None
    s = text.translate(FW_TRANS)
    if "地下" in s or "B" in s.upper():
        return None
    m = FLOOR_RE.search(s)
    if not m:
        return None
    v = parse_cn_int(m.group(1))
    return v if (v is not None and 1 <= v <= 120) else None


def fetch_urls(nid: int, pick: str) -> tuple[str, list[tuple[str, str]]]:
    req = urllib.request.Request(f"https://data.gov.tw/api/v2/rest/dataset/{nid}", headers={"User-Agent": "Mozilla/5.0"})
    data = json.loads(urllib.request.urlopen(req, timeout=25).read().decode())
    res = data.get("result", {})
    title = res.get("title", "")
    dists = res.get("distribution", [])
    csvs = [(d.get("resourceFormat", "").upper(), (d.get("resourceDownloadUrl") or "").strip())
            for d in dists if (d.get("resourceFormat") or "").upper() in ("CSV", "ZIP") and (d.get("resourceDownloadUrl") or "").strip()]
    jsons = [(d.get("resourceFormat", "").upper(), (d.get("resourceDownloadUrl") or "").strip())
             for d in dists if (d.get("resourceFormat") or "").upper() == "JSON" and (d.get("resourceDownloadUrl") or "").strip()]
    if pick == "all_csv":
        return title, csvs
    if pick == "all_json":
        return title, jsons
    if pick == "last_csv" or pick == "latest_csv":
        return title, [csvs[-1]] if csvs else ([jsons[-1]] if jsons else [])
    return title, [csvs[0]] if csvs else ([jsons[0]] if jsons else [])


def download_file(url: str, dst: Path) -> bool:
    cmd = ["curl", "-sL", "-k", "--max-time", "120", "--retry", "2", "-A", "Mozilla/5.0", "-o", str(dst), url]
    r = subprocess.run(cmd)
    return r.returncode == 0 and dst.exists() and dst.stat().st_size > 200


def detect_xy_cols(cols: list[str]) -> tuple[str | None, str | None, list[str]]:
    clean = [c.strip().lstrip("\ufeff") for c in cols]
    x_cands = ["橫座標", "橫坐標", "x_3826", "XCoordinate", "TWD97_X", "TWD97X", "X坐標", "X座標", "x", "X", "經度", "lon", "LON", "lng", "LNG", "WGS84_X", "POINT_X"]
    y_cands = ["縱座標", "縱坐標", "y_3826", "YCoordinate", "TWD97_Y", "TWD97Y", "Y坐標", "Y座標", "y", "Y", "緯度", "lat", "LAT", "WGS84_Y", "POINT_Y"]
    xc = yc = None
    for cand in x_cands:
        for orig, cl in zip(cols, clean):
            if cl.lower() == cand.lower():
                xc = orig
                break
        if xc:
            break
    for cand in y_cands:
        for orig, cl in zip(cols, clean):
            if cl.lower() == cand.lower():
                yc = orig
                break
        if yc:
            break
    if not xc or not yc:
        for orig, cl in zip(cols, clean):
            lo = cl.lower()
            if not xc and ("橫" in cl or "經度" in cl or "twd97x" in lo or lo.endswith("_x") or lo == "x"):
                xc = orig
            if not yc and ("縱" in cl or "緯度" in cl or "twd97y" in lo or lo.endswith("_y") or lo == "y"):
                yc = orig
    addr_cols = [orig for orig, cl in zip(cols, clean) if any(k in cl.lower() for k in ["號", "樓", "門牌", "地址", "number", "housenumber", "addr"])]
    return xc, yc, addr_cols


def to_wgs84(rx: float, ry: float, tr3826, tr3825, default_crs: str) -> tuple[float, float] | None:
    # 若本身已是經緯度
    if 118.0 <= rx <= 122.5 and 21.5 <= ry <= 26.5:
        return rx, ry
    if 21.5 <= rx <= 26.5 and 118.0 <= ry <= 122.5:
        return ry, rx
    # TWD97 TM2 坐標
    if 50_000 <= rx <= 450_000 and 2_400_000 <= ry <= 2_950_000:
        tr = tr3825 if default_crs == "EPSG:3825" else tr3826
        lo, la = tr.transform(rx, ry)
        if 118.0 <= lo <= 122.5 and 21.5 <= la <= 26.5:
            return lo, la
    return None


def ingest_rows(rows_iter, default_crs: str, tr3826, tr3825, buckets: dict) -> tuple[int, int, int]:
    n_raw = 0
    n_valid = 0
    n_fl = 0
    xc = yc = None
    addr_cols = None
    for row in rows_iter:
        if not isinstance(row, dict):
            continue
        if xc is None:
            xc, yc, addr_cols = detect_xy_cols(list(row.keys()))
            if not xc or not yc:
                log(f"    無法識別坐標欄位：{list(row.keys())[:12]}")
                return 0, 0, 0
        n_raw += 1
        try:
            rx = float(str(row.get(xc, "")).strip())
            ry = float(str(row.get(yc, "")).strip())
        except Exception:
            continue
        ll = to_wgs84(rx, ry, tr3826, tr3825, default_crs)
        if ll is None:
            continue
        lo, la = ll
        n_valid += 1
        fl = None
        for ac in addr_cols:
            v = row.get(ac)
            if v and ("樓" in str(v) or "F" in str(v).upper()):
                fl = parse_floor(str(v))
                if fl:
                    break
        if fl:
            n_fl += 1
        # 約 1 m 格彙整（0.00001° ≈ 1.0–1.1 m）
        key = (int(round(lo * 100_000)), int(round(la * 100_000)))
        b = buckets.get(key)
        if b is None:
            buckets[key] = [lo, la, 1, fl or 0]
        else:
            b[0] += lo
            b[1] += la
            b[2] += 1
            if fl and fl > b[3]:
                b[3] = fl
    return n_raw, n_valid, n_fl


def parse_file_into_buckets(path: Path, fmt: str, default_crs: str, tr3826, tr3825, buckets: dict) -> tuple[int, int, int]:
    # 檢查是否為 zip（有些 CSV URL 實際回傳 zip）
    head = path.read_bytes()[:4]
    if head[:2] == b"PK":
        tot_r = tot_v = tot_f = 0
        with zipfile.ZipFile(path) as zf:
            for nm in zf.namelist():
                if nm.lower().endswith(".csv") or nm.lower().endswith(".json"):
                    tmp = path.parent / f"_unz_{Path(nm).name}"
                    tmp.write_bytes(zf.read(nm))
                    r, v, f = parse_file_into_buckets(tmp, "JSON" if nm.lower().endswith(".json") else "CSV", default_crs, tr3826, tr3825, buckets)
                    tmp.unlink(missing_ok=True)
                    tot_r += r; tot_v += v; tot_f += f
        return tot_r, tot_v, tot_f

    if fmt == "JSON" or head[:1] in (b"[", b"{"):
        txt = None
        for enc in ("utf-8-sig", "utf-8", "cp950"):
            try:
                txt = path.read_text(encoding=enc)
                break
            except Exception:
                pass
        if not txt:
            return 0, 0, 0
        obj = json.loads(txt)
        if isinstance(obj, dict):
            for v in obj.values():
                if isinstance(v, list):
                    obj = v
                    break
        if isinstance(obj, list):
            return ingest_rows(obj, default_crs, tr3826, tr3825, buckets)
        return 0, 0, 0

    # CSV：只用完整的前幾行判斷編碼，避免固定 byte 截斷把雙位元 Big5 字切半
    sample = path.read_bytes()[:8192]
    lines_b = sample.splitlines()
    probe = b"\n".join(lines_b[:3]) if len(lines_b) > 1 else sample
    enc = "utf-8-sig"
    for cand in ("utf-8-sig", "utf-8", "cp950", "big5"):
        try:
            probe.decode(cand)
            enc = cand
            break
        except Exception:
            pass
    with path.open("r", encoding=enc, errors="ignore") as fh:
        return ingest_rows(csv.DictReader(fh), default_crs, tr3826, tr3825, buckets)


def process_county(c: dict, tr3826, tr3825, force: bool = False) -> dict:
    cid = c["id"]
    out_p = COUNTIES_DIR / f"{cid}.parquet"
    done_p = COUNTIES_DIR / f"{cid}.json"
    if not force and out_p.exists() and done_p.exists():
        info = json.loads(done_p.read_text())
        log(f"  [略過已有] {c['name']}：{info['unique_pts']:,} 點（含樓層 {info['pts_with_floor']:,}）")
        return info

    t0 = time.time()
    buckets: dict = {}
    tot_raw = tot_val = tot_fl = 0
    title = c["name"]
    local_p: Path | None = c.get("local")

    if local_p and local_p.exists() and local_p.stat().st_size > 1000:
        log(f"解析本機 {c['name']}（{local_p.name}）...")
        r, v, f = parse_file_into_buckets(local_p, "CSV", c["crs"], tr3826, tr3825, buckets)
        tot_raw += r; tot_val += v; tot_fl += f
    else:
        log(f"下載並解析 {c['name']}（data.gov.tw/{c['nid']}）...")
        try:
            title, urls = fetch_urls(c["nid"], c["pick"])
        except Exception as e:
            log(f"  ⚠ {c['name']} API 失敗：{e}")
            return {"id": cid, "name": c["name"], "nid": c["nid"], "status": f"api_err: {e}", "unique_pts": 0, "pts_with_floor": 0}
        for ui, (fmt, url) in enumerate(urls):
            tmp = COUNTIES_DIR / f"_tmp_{cid}_{ui}.dat"
            if not download_file(url, tmp):
                log(f"  ⚠ {c['name']} 資源 #{ui} 下載失敗")
                tmp.unlink(missing_ok=True)
                continue
            try:
                r, v, f = parse_file_into_buckets(tmp, fmt, c["crs"], tr3826, tr3825, buckets)
                tot_raw += r; tot_val += v; tot_fl += f
            except Exception as e:
                log(f"  ⚠ {c['name']} 解析失敗：{e}")
            finally:
                tmp.unlink(missing_ok=True)

    if not buckets:
        info = {"id": cid, "name": c["name"], "nid": c["nid"], "title": title, "status": "empty", "raw_rows": tot_raw, "unique_pts": 0, "pts_with_floor": 0}
        log(f"  ⚠ {c['name']} 無有效點位（raw={tot_raw}）")
        return info

    rows_out = []
    pts_fl = 0
    for sx, sy, cnt, mfl in buckets.values():
        if mfl > 0:
            pts_fl += 1
        rows_out.append((sx / cnt, sy / cnt, mfl if mfl > 0 else None, cnt, cid))

    con = duckdb.connect()
    con.execute("CREATE TABLE t (lon DOUBLE, lat DOUBLE, max_floor SMALLINT, units INTEGER, county VARCHAR)")
    con.executemany("INSERT INTO t VALUES (?, ?, ?, ?, ?)", rows_out)
    part = COUNTIES_DIR / f"{cid}.part.parquet"
    con.execute(f"COPY t TO '{part}' (FORMAT PARQUET, COMPRESSION ZSTD)")
    os.replace(part, out_p)

    info = {
        "id": cid, "name": c["name"], "nid": c["nid"], "title": title, "status": "ok",
        "raw_rows": tot_raw, "valid_rows": tot_val, "rows_with_floor": tot_fl,
        "unique_pts": len(rows_out), "pts_with_floor": pts_fl,
        "bytes": out_p.stat().st_size, "sec": round(time.time() - t0, 1),
    }
    done_p.write_text(json.dumps(info, ensure_ascii=False, indent=2))
    log(f"  ✓ {c['name']}：原始 {tot_val:,} 筆 → {len(rows_out):,} 獨特點（含樓層 {pts_fl:,}，{out_p.stat().st_size/1e6:.2f} MB，{info['sec']}s）")
    return info


def main() -> None:
    ADDR_DIR.mkdir(parents=True, exist_ok=True)
    COUNTIES_DIR.mkdir(parents=True, exist_ok=True)
    tr3826 = Transformer.from_crs("EPSG:3826", "EPSG:4326", always_xy=True)
    tr3825 = Transformer.from_crs("EPSG:3825", "EPSG:4326", always_xy=True)

    results = []
    for c in COUNTIES:
        results.append(process_county(c, tr3826, tr3825))

    ok_files = [str(COUNTIES_DIR / f"{r['id']}.parquet") for r in results if r.get("status") == "ok" and (COUNTIES_DIR / f"{r['id']}.parquet").exists()]
    if not ok_files:
        raise RuntimeError("沒有任何縣市門牌成功下載")

    log(f"合併 {len(ok_files)} 縣市門牌索引 → {OUT_PARQUET.name} ...")
    con = duckdb.connect()
    part = ADDR_DIR / "tw_addr_pts.part.parquet"
    flist = ", ".join("'" + f.replace("'", "''") + "'" for f in ok_files)
    con.execute(f"""
        COPY (
          SELECT
            CAST(FLOOR((lon + 180.0) / 360.0 * 4096) AS INTEGER) AS tx,
            CAST(FLOOR((1.0 - ASINH(TAN(RADIANS(lat))) / PI()) / 2.0 * 4096) AS INTEGER) AS ty,
            lon, lat, max_floor, units, county
          FROM read_parquet([{flist}])
          ORDER BY tx, ty
        ) TO '{part}' (FORMAT PARQUET, COMPRESSION ZSTD)
    """)
    os.replace(part, OUT_PARQUET)

    tot_pts = sum(r.get("unique_pts", 0) for r in results)
    tot_fl = sum(r.get("pts_with_floor", 0) for r in results)
    tot_raw = sum(r.get("valid_rows", 0) for r in results)
    summary = {
        "at": time.strftime("%Y-%m-%dT%H:%M:%S"),
        "counties_ok": len(ok_files),
        "total_valid_rows": tot_raw,
        "total_unique_pts": tot_pts,
        "total_pts_with_floor": tot_fl,
        "parquet_bytes": OUT_PARQUET.stat().st_size,
        "counties": results,
    }
    MANIFEST.write_text(json.dumps(summary, ensure_ascii=False, indent=2))
    log(f"全臺門牌彙整完成：{len(ok_files)} 縣市、原始 {tot_raw:,} 筆 → {tot_pts:,} 獨特點（含樓層 {tot_fl:,}），索引僅 {OUT_PARQUET.stat().st_size/1e6:.1f} MB")


if __name__ == "__main__":
    main()
