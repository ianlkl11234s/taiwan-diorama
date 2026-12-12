#!/usr/bin/env python3
"""預烤全臺 9 大類微縮地景 POI 圖磚：work/p1/out_v2/poi_z14.pmtiles（只寫本機，不上傳 R2）。

整合來源（皆為政府開放資料或 ODbL，不含 owner-only 名冊）：
  - 迷你台灣公開圖層：校地多邊形（campus_polygon_v2）、醫療院所（medical_poi，濾除 AED）、
    軌道車站（rail/*/stations）、補習班（cram_schools_v2）、運動場館（sports/all_venues）、旅宿（hotels_national）
  - OpenStreetMap（taiwan-latest.osm.pbf）：學校、醫院／診所、廟宇、車站、商場市場、超商、公部門／圖書館／博物館、警消

輸出兩個圖層（z14，不切邊）：
  - poi_poly：面狀園區（校地、醫院、商場、公部門、運動場館、廟宇）
  - poi_pt  ：點狀設施（車站、醫療、學校、廟宇、百貨超商、補習班、公部門、警消）

用法：
  python3 scripts/p1/build_poi.py           # 支援中斷續跑（.done 標記＋原子改名）
  python3 scripts/p1/build_poi.py --force   # 強制重跑
"""
import argparse
import glob
import json
import os
import re
import subprocess
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
PROJ = HERE.parents[1]
GIS = Path(os.environ.get("DIORAMA_GIS_ROOT") or (PROJ.parent if (PROJ.parent / "taipei-gis-analytics").exists() else PROJ.parents[2]))
ANALYTICS = GIS / "taipei-gis-analytics"
PULSE = GIS / "mini-taiwan-pulse/public"
OSM_PBF = ANALYTICS / "data/raw/osm/taiwan-latest.osm.pbf"

WORK = PROJ / "work/p1/poi"
OUT = PROJ / "work/p1/out_v2/poi_z14.pmtiles"

# 臺灣本島＋離島合理範圍，濾除異常座標（如 0,0）
def valid_ll(lo, la):
    return 118.0 <= lo <= 122.6 and 21.5 <= la <= 26.5


def atomic_write_done(path: Path, info: dict):
    tmp = Path(str(path) + ".done.part")
    tmp.write_text(json.dumps(info, ensure_ascii=False, indent=1), encoding="utf-8")
    os.replace(tmp, Path(str(path) + ".done"))


def is_done(path: Path):
    return path.exists() and Path(str(path) + ".done").exists()


def parse_tags(s):
    if not s:
        return {}
    return dict(re.findall(r'"([^"]+)"=>"([^"]*)"', s))


def run_cmd(cmd):
    r = subprocess.run([str(c) for c in cmd], capture_output=True, text=True)
    if r.returncode != 0:
        raise RuntimeError(f"指令失敗：{' '.join(map(str, cmd))}\n{r.stderr[-1500:]}")
    return r.stdout


def emit(fh, fid, cat, name, geom, imp=1, sub=None):
    props = {"cat": cat, "imp": imp}
    if name:
        props["name"] = str(name).strip()[:48]
    if sub:
        props["sub"] = sub
    fh.write(json.dumps({"type": "Feature", "id": fid, "properties": props, "geometry": geom}, ensure_ascii=False) + "\n")


def stage_osm_poi(force=False):
    poly_out = WORK / "osm_poly.geojsonl"
    pt_out = WORK / "osm_pt.geojsonl"
    if not force and is_done(poly_out) and is_done(pt_out):
        print("[skip] OSM POI 已完成")
        return
    WORK.mkdir(parents=True, exist_ok=True)
    t0 = time.time()
    print("[1/3] 萃取 OSM POI（面＋點）…", flush=True)

    # 1a. OSM multipolygons（面狀 POI）
    tmp_mp = WORK / "raw_mp.geojsonl"
    where_mp = (
        "amenity IS NOT NULL OR shop IS NOT NULL OR tourism IS NOT NULL OR leisure IS NOT NULL "
        "OR other_tags LIKE '%\"railway\"=>%' OR other_tags LIKE '%\"office\"=>\"government\"%' "
        "OR building IN ('school','university','hospital','temple','train_station','civic','public','retail','commercial')"
    )
    run_cmd(["ogr2ogr", "-f", "GeoJSONSeq", tmp_mp, OSM_PBF, "multipolygons", "-where", where_mp])

    fid = 1
    n_poly = 0
    with open(poly_out.with_suffix(".geojsonl.part"), "w", encoding="utf-8") as fh:
        for line in open(tmp_mp, encoding="utf-8"):
            f = json.loads(line)
            g = f.get("geometry")
            if not g:
                continue
            p = f["properties"]
            tags = parse_tags(p.get("other_tags"))
            am = p.get("amenity") or tags.get("amenity") or ""
            sh = p.get("shop") or tags.get("shop") or ""
            tu = p.get("tourism") or tags.get("tourism") or ""
            le = p.get("leisure") or tags.get("leisure") or ""
            rw = tags.get("railway") or ""
            of = tags.get("office") or ""
            bl = p.get("building") or ""
            nm = p.get("name") or ""

            cat, sub, imp = None, None, 2
            if rw in ("station", "subway_entrance") or bl == "train_station" or am == "bus_station":
                cat, imp = "transit", 5
            elif am in ("hospital", "clinic") or bl == "hospital":
                cat, sub, imp = "med", ("hospital" if (am == "hospital" or bl == "hospital") else "clinic"), (5 if am == "hospital" or bl == "hospital" else 3)
            elif am in ("school", "university", "college", "kindergarten") or bl in ("school", "university"):
                cat, imp = "edu", 4
            elif am == "place_of_worship" or bl == "temple":
                cat, imp = "temple", 3
            elif am in ("police", "fire_station"):
                cat, imp = "safety", 4
            elif am in ("townhall", "courthouse", "library", "community_centre", "public_building", "post_office") or tu in ("museum", "gallery") or of == "government" or bl in ("civic", "public"):
                cat, imp = "civic", 3
            elif le in ("sports_centre", "stadium", "swimming_pool"):
                cat, imp = "park", 3
            elif sh in ("mall", "department_store", "supermarket") or am == "marketplace" or tu == "hotel":
                cat, imp = "comm", 3
            elif sh == "convenience":
                cat, imp = "life", 1

            if cat:
                emit(fh, fid, cat, nm, g, imp=imp, sub=sub)
                fid += 1
                n_poly += 1
    tmp_mp.unlink(missing_ok=True)
    os.replace(poly_out.with_suffix(".geojsonl.part"), poly_out)
    atomic_write_done(poly_out, {"count": n_poly})

    # 1b. OSM points（點狀 POI）
    tmp_pt = WORK / "raw_pt.geojsonl"
    where_pt = (
        "other_tags LIKE '%\"amenity\"=>%' OR other_tags LIKE '%\"shop\"=>%' OR other_tags LIKE '%\"railway\"=>%' "
        "OR other_tags LIKE '%\"tourism\"=>%' OR other_tags LIKE '%\"office\"=>\"government\"%'"
    )
    run_cmd(["ogr2ogr", "-f", "GeoJSONSeq", tmp_pt, OSM_PBF, "points", "-where", where_pt])

    n_pt = 0
    with open(pt_out.with_suffix(".geojsonl.part"), "w", encoding="utf-8") as fh:
        for line in open(tmp_pt, encoding="utf-8"):
            f = json.loads(line)
            g = f.get("geometry")
            if not g or g.get("type") != "Point":
                continue
            lo, la = g["coordinates"][:2]
            if not valid_ll(lo, la):
                continue
            p = f["properties"]
            tags = parse_tags(p.get("other_tags"))
            am = tags.get("amenity") or ""
            sh = tags.get("shop") or ""
            tu = tags.get("tourism") or ""
            rw = tags.get("railway") or ""
            of = tags.get("office") or ""
            nm = p.get("name") or ""

            cat, sub, imp = None, None, 1
            if rw in ("station", "halt") or am == "bus_station":
                cat, imp = "transit", 5
            elif am in ("hospital", "clinic", "pharmacy"):
                cat, sub, imp = "med", am, (5 if am == "hospital" else 2 if am == "clinic" else 1)
            elif am in ("school", "university", "college", "kindergarten"):
                cat, imp = "edu", 3
            elif am == "place_of_worship":
                cat, imp = "temple", 3
            elif am in ("police", "fire_station"):
                cat, imp = "safety", 4
            elif am in ("townhall", "courthouse", "library", "community_centre", "post_office") or tu in ("museum", "gallery") or of == "government":
                cat, imp = "civic", 3
            elif sh in ("mall", "department_store", "supermarket") or am == "marketplace":
                cat, imp = "comm", 3
            elif sh == "convenience":
                cat, imp = "life", 1

            if cat:
                emit(fh, fid, cat, nm, g, imp=imp, sub=sub)
                fid += 1
                n_pt += 1
    tmp_pt.unlink(missing_ok=True)
    os.replace(pt_out.with_suffix(".geojsonl.part"), pt_out)
    atomic_write_done(pt_out, {"count": n_pt})
    print(f"  OSM POI 完成：面 {n_poly:,}、點 {n_pt:,}（{time.time()-t0:.1f}s）", flush=True)


def stage_pulse_poi(force=False):
    poly_out = WORK / "pulse_poly.geojsonl"
    pt_out = WORK / "pulse_pt.geojsonl"
    if not force and is_done(poly_out) and is_done(pt_out):
        print("[skip] 迷你台灣 POI 已完成")
        return
    WORK.mkdir(parents=True, exist_ok=True)
    t0 = time.time()
    print("[2/3] 整合迷你台灣公開 POI 圖層（校地、醫療、軌道站點、場館、補習班）…", flush=True)

    fid = 10_000_000
    n_poly = 0
    # 2a. 校地多邊形（campus_polygon_v2.pmtiles，濾除 non_school）
    campus_pm = PULSE / "education/campus_polygon_v2.pmtiles"
    with open(poly_out.with_suffix(".geojsonl.part"), "w", encoding="utf-8") as fh:
        if campus_pm.exists():
            tmp_c = WORK / "campus.geojsonl"
            run_cmd(["ogr2ogr", "-f", "GeoJSONSeq", tmp_c, campus_pm, "-t_srs", "EPSG:4326"])
            for line in open(tmp_c, encoding="utf-8"):
                f = json.loads(line)
                p = f["properties"]
                if p.get("school_level") == "non_school" or not f.get("geometry"):
                    continue
                emit(fh, fid, "edu", p.get("school_name") or "", f["geometry"], imp=4)
                fid += 1
                n_poly += 1
            tmp_c.unlink(missing_ok=True)
    os.replace(poly_out.with_suffix(".geojsonl.part"), poly_out)
    atomic_write_done(poly_out, {"count": n_poly})

    # 2b. 點狀：醫療院所（濾除 AED 與長照，留醫院／診所／藥局／衛生所）＋軌道車站＋運動場館＋補習班
    n_pt = 0
    with open(pt_out.with_suffix(".geojsonl.part"), "w", encoding="utf-8") as fh:
        # 軌道車站（台鐵、高鐵、北捷、中捷、高捷、輕軌）
        for rf in sorted(glob.glob(str(PULSE / "rail/*/stations/*.geojson"))):
            d = json.load(open(rf, encoding="utf-8"))
            for f in d.get("features", []):
                g = f.get("geometry")
                if not g or g.get("type") != "Point":
                    continue
                lo, la = g["coordinates"][:2]
                if not valid_ll(lo, la):
                    continue
                p = f.get("properties", {})
                nm = p.get("name_zh") or p.get("name") or p.get("StationName") or ""
                if nm and not nm.endswith("站"):
                    nm = nm + "站"
                emit(fh, fid, "transit", nm, g, imp=5)
                fid += 1
                n_pt += 1

        # 醫療院所（medical_poi.pmtiles）
        med_pm = PULSE / "medical/medical_poi.pmtiles"
        if med_pm.exists():
            tmp_m = WORK / "med.geojsonl"
            run_cmd(["ogr2ogr", "-f", "GeoJSONSeq", tmp_m, med_pm, "-t_srs", "EPSG:4326"])
            for line in open(tmp_m, encoding="utf-8"):
                f = json.loads(line)
                g = f.get("geometry")
                if not g:
                    continue
                p = f["properties"]
                mc = p.get("med_cat") or ""
                if mc not in ("hospital", "clinic", "pharmacy", "other_medical"):
                    continue
                if mc == "other_medical" and (p.get("category_label") or "") != "衛生所":
                    continue
                # 展開 MultiPoint 取第一點
                if g["type"] == "MultiPoint" and g["coordinates"]:
                    g = {"type": "Point", "coordinates": g["coordinates"][0]}
                if g["type"] != "Point":
                    continue
                lo, la = g["coordinates"][:2]
                if not valid_ll(lo, la):
                    continue
                imp = 5 if mc == "hospital" else 3 if mc == "other_medical" else 2 if mc == "clinic" else 1
                emit(fh, fid, "med", p.get("name") or "", g, imp=imp, sub=("hospital" if mc == "hospital" else mc))
                fid += 1
                n_pt += 1
            tmp_m.unlink(missing_ok=True)

        # 運動場館（sports/all_venues.geojson，只取主要體育館／運動中心／泳池／棒球場）
        sp_f = PULSE / "sports/all_venues.geojson"
        if sp_f.exists():
            d = json.load(open(sp_f, encoding="utf-8"))
            for f in d.get("features", []):
                g = f.get("geometry")
                if not g or g.get("type") != "Point":
                    continue
                lo, la = g["coordinates"][:2]
                if not valid_ll(lo, la):
                    continue
                p = f.get("properties", {})
                cat_r = str(p.get("category") or "")
                if any(k in cat_r for k in ("運動中心", "體育館", "體育場", "棒球場", "游泳池")):
                    emit(fh, fid, "park", p.get("name") or "", g, imp=3)
                    fid += 1
                    n_pt += 1

        # 補習班（cram_schools_v2.pmtiles → life 類別，權重 1）
        cram_pm = PULSE / "education/cram_schools_v2.pmtiles"
        if cram_pm.exists():
            tmp_cr = WORK / "cram.geojsonl"
            run_cmd(["ogr2ogr", "-f", "GeoJSONSeq", tmp_cr, cram_pm, "-t_srs", "EPSG:4326"])
            for line in open(tmp_cr, encoding="utf-8"):
                f = json.loads(line)
                g = f.get("geometry")
                if not g:
                    continue
                if g["type"] == "MultiPoint" and g["coordinates"]:
                    g = {"type": "Point", "coordinates": g["coordinates"][0]}
                if g["type"] != "Point":
                    continue
                lo, la = g["coordinates"][:2]
                if not valid_ll(lo, la):
                    continue
                p = f["properties"]
                emit(fh, fid, "life", p.get("短期補習班名稱") or "", g, imp=1)
                fid += 1
                n_pt += 1
            tmp_cr.unlink(missing_ok=True)

    os.replace(pt_out.with_suffix(".geojsonl.part"), pt_out)
    atomic_write_done(pt_out, {"count": n_pt})
    print(f"  迷你台灣 POI 完成：校地面 {n_poly:,}、點 {n_pt:,}（{time.time()-t0:.1f}s）", flush=True)


def stage_tiles(force=False):
    if not force and is_done(OUT):
        print(f"[skip] {OUT.name} 已完成（{OUT.stat().st_size/1e6:.1f} MB）")
        return
    t0 = time.time()
    print("[3/3] 打包 poi_z14.pmtiles（tippecanoe z14，不切邊、不降採樣）…", flush=True)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    poly_all = WORK / "all_poly.geojsonl"
    pt_all = WORK / "all_pt.geojsonl"
    with open(poly_all, "w", encoding="utf-8") as out:
        for src in (WORK / "pulse_poly.geojsonl", WORK / "osm_poly.geojsonl"):
            if src.exists():
                out.write(src.read_text(encoding="utf-8"))
    with open(pt_all, "w", encoding="utf-8") as out:
        for src in (WORK / "pulse_pt.geojsonl", WORK / "osm_pt.geojsonl"):
            if src.exists():
                out.write(src.read_text(encoding="utf-8"))

    part = OUT.with_name(OUT.name + ".part.pmtiles")
    part.unlink(missing_ok=True)
    cmd = [
        "tippecanoe", "-o", part, "--force",
        "-Z", "14", "-z", "14",
        "--no-tile-size-limit", "--no-feature-limit",
        "--drop-rate=0", "--no-tiny-polygon-reduction",
        "--use-attribute-for-id=id",
        "-L", f"poi_poly:{poly_all}",
        "-L", f"poi_pt:{pt_all}",
    ]
    run_cmd(cmd)
    os.replace(part, OUT)
    poly_all.unlink(missing_ok=True)
    pt_all.unlink(missing_ok=True)
    sz = OUT.stat().st_size
    atomic_write_done(OUT, {"bytes": sz, "mb": round(sz / 1e6, 2)})
    print(f"  ✅ 完成：{OUT}（{sz/1e6:.2f} MB，{time.time()-t0:.1f}s）", flush=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--force", action="store_true")
    args = ap.parse_args()
    stage_osm_poi(args.force)
    stage_pulse_poi(args.force)
    stage_tiles(args.force)


if __name__ == "__main__":
    main()
