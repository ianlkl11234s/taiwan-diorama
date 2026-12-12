#!/usr/bin/env python3
"""預烤全臺軌道光帶圖磚：work/p1/out_v2/rail_z14.pmtiles（只寫本機，不上傳 R2）。

收錄來源（迷你台灣公開軌道軌跡，去重為每條路線單一主軸，附官方標準路線色）：
  - 臺北／新北／桃園捷運與輕軌：淡水信義(紅)、板南(藍)、松山新店(綠)、中和新蘆(橘)、
    文湖(棕)、環狀(黃)、機場捷運(紫)、淡海輕軌、安坑輕軌、三鶯線、貓空纜車
  - 臺中捷運綠線
  - 高雄捷運紅／橘線、高雄輕軌環狀線
  - 台灣高鐵（橘）
  - 臺鐵全臺主支線黃金軌跡（藍）

用法：
  python3 scripts/p1/build_rail.py [--force]
"""
import argparse
import glob
import json
import os
import subprocess
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
PROJ = HERE.parents[1]
GIS = Path(os.environ.get("DIORAMA_GIS_ROOT") or (PROJ.parent if (PROJ.parent / "taipei-gis-analytics").exists() else PROJ.parents[2]))
RAIL_ROOT = GIS / "mini-taiwan-pulse/public/rail"
WORK = PROJ / "work/p1/rail"
OUT = PROJ / "work/p1/out_v2/rail_z14.pmtiles"

# 每條軌道代表性單向主軌（避免 0/1 雙向或區間車重複堆疊）
CANONICAL = [
    # 臺北／新北／桃園捷運與輕軌
    ("trtc/tracks/R-1-0.geojson",   "MRT",  "淡水信義線", "#e3002c", 1),
    ("trtc/tracks/R-3-0.geojson",   "MRT",  "新北投支線", "#fd92a3", 1),
    ("trtc/tracks/BL-1-0.geojson",  "MRT",  "板南線",     "#0070bd", 1),
    ("trtc/tracks/G-1-0.geojson",   "MRT",  "松山新店線", "#008659", 1),
    ("trtc/tracks/G-3-0.geojson",   "MRT",  "小碧潭支線", "#cfdb00", 1),
    ("trtc/tracks/O-1-0.geojson",   "MRT",  "中和新蘆線", "#f8b61c", 1),
    ("trtc/tracks/O-2-0.geojson",   "MRT",  "蘆洲支線",   "#f8b61c", 1),
    ("trtc/tracks/BR-1-0.geojson",  "MRT",  "文湖線",     "#c48c31", 1),
    ("trtc/tracks/Y-1-0.geojson",   "MRT",  "環狀線",     "#f5c400", 1),
    ("trtc/tracks/A-1-0.geojson",   "MRT",  "桃園機場捷運", "#8246af", 1),
    ("trtc/tracks/V-1-0.geojson",   "LRT",  "淡海輕軌",   "#e5554f", 1),
    ("trtc/tracks/V-2-0.geojson",   "LRT",  "淡海輕軌藍海線", "#e5554f", 1),
    ("trtc/tracks/K-1-0.geojson",   "LRT",  "安坑輕軌",   "#c4a668", 1),
    ("trtc/tracks/LB-1-0.geojson",  "MRT",  "三鶯線",     "#6db7d0", 1),
    ("trtc/tracks/MK-1-0.geojson",  "LRT",  "貓空纜車",   "#38b6d9", 1),
    # 臺中捷運
    ("tmrt/tracks/TMRT-G-0.geojson", "MRT", "臺中捷運綠線", "#00a650", 1),
    # 高雄捷運與輕軌
    ("krtc/tracks/KRTC-R-0.geojson", "MRT", "高雄捷運紅線", "#e20a16", 1),
    ("krtc/tracks/KRTC-O-0.geojson", "MRT", "高雄捷運橘線", "#f8981d", 1),
    ("klrt/tracks/KLRT-C-0.geojson", "LRT", "高雄環狀輕軌", "#7cbd2c", 1),
    # 台灣高鐵
    ("thsr/tracks/THSR-1-0.geojson", "THSR", "台灣高鐵",   "#eb6100", 2),
]


def run_cmd(cmd):
    r = subprocess.run([str(c) for c in cmd], capture_output=True, text=True)
    if r.returncode != 0:
        raise RuntimeError(f"指令失敗：{' '.join(map(str, cmd))}\n{r.stderr[-1500:]}")


def iter_lines(geom):
    if not geom:
        return
    t = geom.get("type")
    if t == "LineString":
        yield geom["coordinates"]
    elif t == "MultiLineString":
        for c in geom["coordinates"]:
            yield c


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--force", action="store_true")
    args = ap.parse_args()

    if not args.force and OUT.exists():
        print(f"[skip] {OUT} 已存在（用 --force 重建）")
        return

    WORK.mkdir(parents=True, exist_ok=True)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    t0 = time.time()
    jl = WORK / "rail_lines.geojsonl"
    fid = 1
    counts = {}

    with open(jl, "w", encoding="utf-8") as fh:
        # 1) 捷運／輕軌／高鐵主線
        for rel, sys_id, name, color, tier in CANONICAL:
            fp = RAIL_ROOT / rel
            if not fp.exists():
                print(f"  [warn] 缺少 {rel}")
                continue
            d = json.load(open(fp, encoding="utf-8"))
            feats = d["features"] if "features" in d else [d]
            for f in feats:
                for coords in iter_lines(f.get("geometry")):
                    if len(coords) < 2:
                        continue
                    c2 = [[round(p[0], 6), round(p[1], 6)] for p in coords]
                    rec = {
                        "type": "Feature",
                        "id": fid,
                        "properties": {"id": fid, "sys": sys_id, "name": name, "color": color, "tier": tier},
                        "geometry": {"type": "LineString", "coordinates": c2},
                    }
                    fh.write(json.dumps(rec, ensure_ascii=False) + "\n")
                    fid += 1
                    counts[sys_id] = counts.get(sys_id, 0) + 1

        # 2) 臺鐵全臺黃金軌跡（只取 -0 方向，避免雙向重疊，轉成中文路線名）
        TRA_NAMES = {
            "WL": "臺鐵西部幹線", "YL": "臺鐵宜蘭線", "BH": "臺鐵北迴線", "TL": "臺鐵花東線",
            "SK": "臺鐵南迴線", "PT": "臺鐵屏東線", "CZ": "臺鐵屏東線", "PX": "臺鐵平溪線",
            "SA": "臺鐵深澳線", "NW": "臺鐵內灣線", "LJ": "臺鐵六家線", "JJ": "臺鐵集集線",
            "SH": "臺鐵沙崙線", "KL": "臺鐵縱貫線",
        }
        for fp_str in sorted(glob.glob(str(RAIL_ROOT / "tra/tracks_golden/*-0.geojson"))):
            fp = Path(fp_str)
            d = json.load(open(fp, encoding="utf-8"))
            feats = d["features"] if "features" in d else [d]
            line_code = fp.stem.replace("-0", "")
            prefix = line_code.split("-")[0]
            zh_name = TRA_NAMES.get(prefix, "臺鐵幹線")
            for f in feats:
                for coords in iter_lines(f.get("geometry")):
                    if len(coords) < 2:
                        continue
                    c2 = [[round(p[0], 6), round(p[1], 6)] for p in coords]
                    rec = {
                        "type": "Feature",
                        "id": fid,
                        "properties": {"id": fid, "sys": "TRA", "name": zh_name, "color": "#4285c4", "tier": 2},
                        "geometry": {"type": "LineString", "coordinates": c2},
                    }
                    fh.write(json.dumps(rec, ensure_ascii=False) + "\n")
                    fid += 1
                    counts["TRA"] = counts.get("TRA", 0) + 1

    part = OUT.with_name(OUT.name + ".part.pmtiles")
    part.unlink(missing_ok=True)
    run_cmd([
        "tippecanoe", "-o", part, "--force",
        "-Z", "14", "-z", "14",
        "--no-tile-size-limit", "--no-feature-limit",
        "--drop-rate=0", "--no-line-simplification",
        "--use-attribute-for-id=id",
        "-L", f"rail_lines:{jl}",
    ])
    os.replace(part, OUT)
    sz = OUT.stat().st_size
    print(f"  ✅ 完成：{OUT}（{sz/1e6:.2f} MB，共 {fid-1} 條軌跡 {counts}，{time.time()-t0:.1f}s）")


if __name__ == "__main__":
    main()
