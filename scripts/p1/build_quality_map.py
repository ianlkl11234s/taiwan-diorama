#!/usr/bin/env python3
"""從建物 v3 圖磚（work/p1/out_v3/buildings_z14.pmtiles）統計全臺 z13（約 4.5 km 格）建物精細度，
輸出精簡 JSON 至 web/building-quality.json，供選點頁即時顯示「哪裡建物最完整」熱圖與選框完整度徽章。"""
from __future__ import annotations

import json
import math
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PMTILES = ROOT / "work/p1/out_v4/buildings_z14.pmtiles"
if not PMTILES.exists():
    PMTILES = ROOT / "work/p1/out_v3/buildings_z14.pmtiles"
OUT = ROOT / "web/building-quality.json"
ZQ = 13


def main() -> None:
    import duckdb

    if not PMTILES.exists():
        raise FileNotFoundError(f"找不到 {PMTILES}")
    t0 = time.time()
    con = duckdb.connect()
    con.execute("LOAD spatial; SET threads=4;")

    n = 2 ** ZQ
    # 依 mvt_id 去重後以重心歸戶到 z13 網格
    rows = con.execute(f"""
        WITH dedup AS (
          SELECT
            mvt_id, src,
            ST_Transform(ST_Centroid(geom), 'EPSG:3857', 'EPSG:4326', always_xy := true) AS pt
          FROM ST_Read('{PMTILES}', layer='buildings')
          QUALIFY ROW_NUMBER() OVER (PARTITION BY mvt_id) = 1
        ),
        cells AS (
          SELECT
            CAST(FLOOR((ST_X(pt) + 180.0) / 360.0 * {n}) AS INTEGER) AS x,
            CAST(FLOOR((1.0 - ASINH(TAN(RADIANS(ST_Y(pt)))) / PI()) / 2.0 * {n}) AS INTEGER) AS y,
            src
          FROM dedup
        )
        SELECT
          x, y,
          COUNT(*) AS total,
          COUNT(*) FILTER (WHERE src LIKE 'tc114%') AS off_cnt,
          COUNT(*) FILTER (WHERE src IN ('ov_osm', 'v4_permit', 'v4_addr_h')) AS osm_h,
          COUNT(*) FILTER (WHERE src = 'ov_osm_gba') AS osm_gba,
          COUNT(*) FILTER (WHERE src IN ('ov_shi', 'ov_shi_gba', 'v4_voro')) AS shi_cnt,
          COUNT(*) FILTER (WHERE src IN ('ov_est', 'v4_addr')) AS ov_est,
          COUNT(*) FILTER (WHERE src NOT LIKE 'tc114%' AND src NOT LIKE 'ov_%' AND src NOT LIKE 'v4_%') AS gba_cnt
        FROM cells
        GROUP BY x, y
        HAVING COUNT(*) >= 8
        ORDER BY x, y
    """).fetchall()

    # 精細度分級：
    #   3 = 極完整（官方逐棟測繪 ≥ 50%）
    #   2 = 很完整（OSM 人工精繪佔比 ≥ 40%，或 OSM 精繪 ≥ 350 棟且佔比 ≥ 22%）
    #   1 = 良好（Overture 精細輪廓總佔比 ≥ 55%，以 Shi AI＋OSM 為主）
    #   0 = 基礎（GBA 衛星補底偏多或建物稀疏）
    cells_out = []
    tier_counts = {0: 0, 1: 0, 2: 0, 3: 0}
    for x, y, total, off_c, osm_h, osm_gba, shi_c, ov_est, gba_c in rows:
        osm_c = osm_h + osm_gba
        ov_c = osm_c + shi_c + ov_est
        off_r = off_c / total
        osm_r = osm_c / total
        ov_r = (off_c + ov_c) / total
        if off_r >= 0.45:
            tier = 3
        elif (osm_r >= 0.38 and osm_c >= 40) or (osm_c >= 350 and osm_r >= 0.22):
            tier = 2
        elif ov_r >= 0.55 and total >= 30:
            tier = 1
        else:
            tier = 0
        tier_counts[tier] += 1
        # 精簡欄位：[x, y, tier, total, off_pct, osm_pct, osm_h_pct]
        cells_out.append([
            int(x), int(y), tier, int(total),
            round(off_r * 100),
            round(osm_r * 100),
            round((osm_h / total) * 100),
        ])

    doc = {
        "_doc": "全臺（含澎湖、金門、馬祖、小琉球、綠島、蘭嶼）z13 網格建物精細度摘要（由 v4 建物圖磚統計）。cells 格式：[x, y, tier(0基礎/1良好/2很完整OSM/3極完整官方), total, off_pct, osm_pct, osm_h_pct]",
        "z": ZQ,
        "tiers": [
            {"id": 3, "name": "極完整", "short": "官方逐棟", "color": "#268259", "desc": "官方 1/1000 逐棟測繪＋實測樓層（臺中市）"},
            {"id": 2, "name": "很完整", "short": "OSM 精細", "color": "#2f78b8", "desc": "OSM／建照／門牌精細輪廓與實測樓層為主"},
            {"id": 1, "name": "良好", "short": "AI 混合", "color": "#c98f2e", "desc": "Overture 真實輪廓＋門牌補棟＋GBA 高度回填"},
            {"id": 0, "name": "基礎", "short": "衛星補底", "color": "#9b968c", "desc": "GBA 衛星補底為主或山區建物較少"},
        ],
        "highlights": [
            {"title": "臺中中區・車站", "tag": "官方逐棟", "tier": 3, "lon": 120.6847, "lat": 24.1372, "size": 1.8},
            {"title": "臺北信義・101", "tag": "建照＋門牌精細", "tier": 2, "lon": 121.5645, "lat": 25.0337, "size": 2.0},
            {"title": "高雄愛河灣・駁二", "tag": "OSM＋門牌精細", "tier": 2, "lon": 120.2855, "lat": 22.6205, "size": 1.8},
            {"title": "臺南中西區・赤崁", "tag": "OSM＋門牌精細", "tier": 2, "lon": 120.2025, "lat": 22.9975, "size": 1.6},
            {"title": "澎湖馬公港城", "tag": "真實輪廓＋門牌", "tier": 1, "lon": 119.5680, "lat": 23.5685, "size": 1.6},
            {"title": "馬祖南竿・介壽", "tag": "Overture 解鎖", "tier": 1, "lon": 119.9515, "lat": 26.1580, "size": 1.6},
        ],
        "cells": cells_out,
    }
    OUT.write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")))
    print(f"Done in {time.time() - t0:.1f}s -> {OUT.name} ({OUT.stat().st_size / 1024:.1f} KB, {len(cells_out)} cells, tiers={tier_counts})")


if __name__ == "__main__":
    main()
