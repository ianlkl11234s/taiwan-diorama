#!/usr/bin/env python3
"""地名搜尋的「知名度」：同名地點（例如五個「九份」）排序用的訊號，輸出 web/placename-fame.json。

規則（不寫例外清單，全部從 OpenStreetMap 標籤算）：
  對 placenames.json 每一列，找 1.5 km 內、正規化後同名的 OSM 節點（place＝聚落等級，或帶 wikidata／wikipedia 的地物），取最高分：
    place=city／town                         → 2
    place=village／suburb／quarter／neighbourhood → 1
    其他 place（hamlet、locality…）            → 0
    有 wikidata 或 wikipedia 標籤               → 再 +2
  只輸出分數 > 0、而且名稱有重複（同名 ≥ 2 列）的列；網頁搜尋時同名的依分數高低排。

  python3 scripts/p3/placename_fame.py            # OSM 抽取檔在 work/p3/osm_fame.geojsonl（沒有就從 pbf 抽）
"""
import json
import math
import os
import subprocess
import sys
import unicodedata
from collections import defaultdict
from pathlib import Path

PROJ = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(PROJ / "scripts/p1"))
from run import SRC, OUT  # noqa: E402

EXTRACT = PROJ / "work/p3/osm_fame.geojsonl"
DST = PROJ / "web/placename-fame.json"
PLACE_SCORE = {"city": 2, "town": 2, "village": 1, "suburb": 1, "quarter": 1, "neighbourhood": 1}


def norm(s):
    s = unicodedata.normalize("NFKC", s or "")
    return "".join(s.split()).replace("台", "臺").lower()


def extract():
    if EXTRACT.exists():
        return
    EXTRACT.parent.mkdir(parents=True, exist_ok=True)
    part = EXTRACT.with_suffix(".part")
    subprocess.run(["ogr2ogr", "-f", "GeoJSONSeq", str(part), str(SRC["osm"]), "points",
                    "-where", "name IS NOT NULL AND (place IS NOT NULL OR other_tags LIKE '%\"wikidata\"%' OR other_tags LIKE '%\"wikipedia\"%')",
                    "-select", "name,place,other_tags", "-lco", "COORDINATE_PRECISION=5"],
                   check=True, env=dict(os.environ, OSM_MAX_TMPFILE_SIZE="1024"))
    os.replace(part, EXTRACT)


def main():
    extract()
    osm = defaultdict(list)
    for line in open(EXTRACT, encoding="utf-8"):
        f = json.loads(line)
        p = f["properties"]
        tags = p.get("other_tags") or ""
        s = PLACE_SCORE.get(p.get("place"), 0) + (2 if ('"wikidata"' in tags or '"wikipedia"' in tags) else 0)
        if s:
            lon, lat = f["geometry"]["coordinates"]
            osm[norm(p["name"])].append((lon, lat, s))
    gaz = json.loads((OUT / "placenames.json").read_text())
    rows = gaz["rows"]
    count = defaultdict(int)
    for r in rows:
        count[norm(r[0])] += 1
    out = []
    for r in rows:
        k = norm(r[0])
        if count[k] < 2 or k not in osm:
            continue
        kx = 111320 * math.cos(math.radians(r[3]))
        best = max((s for lo, la, s in osm[k] if ((lo - r[2]) * kx) ** 2 + ((la - r[3]) * 110574) ** 2 < 1500 ** 2), default=0)
        if best:
            out.append([r[0], r[2], r[3], best])
    doc = {"_doc": "地名知名度（同名地點排序用）：[名稱, 經度, 緯度, 分數]，座標與 placenames.json 同一列相同。"
                   "分數＝1.5 km 內同名 OSM 節點：place=city/town 2、village/suburb/quarter/neighbourhood 1，有 wikidata／wikipedia 再 +2，取最高。"
                   "只列同名 ≥ 2 列且分數 > 0 者。產生：scripts/p3/placename_fame.py。資料：© OpenStreetMap contributors（ODbL）。",
           "rows": out}
    DST.write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")))
    print(f"{len(out)} 列 → {DST.relative_to(PROJ)}（{DST.stat().st_size / 1024:.0f} KB）")


if __name__ == "__main__":
    main()
