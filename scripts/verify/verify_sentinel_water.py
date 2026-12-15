#!/usr/bin/env python3
"""Make a small, reproducible Sentinel-2 water-mask validation raster.

The product is deliberately a *validation artefact*: 0 means insufficient
clear observations, 1 land, and 2 water.  It does not fill cloud/no-data
pixels or infer shorelines.
"""
import argparse
import json
import os
import re
import subprocess
import tempfile
from datetime import date
from pathlib import Path
from urllib.parse import urlencode

import numpy as np
from osgeo import gdal

gdal.UseExceptions()

STAC = "https://earth-search.aws.element84.com/v1/search"
COLLECTION = "sentinel-2-l2a"
DEFAULT_SITES = {
    "fulong": (121.944556, 25.022306),
    "annan": (120.12068, 23.0231),
}
SIZE = 160
RESOLUTION = 10


def run(args, *, input_text=None):
    result = subprocess.run(args, input=input_text, text=True,
                            stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    if result.returncode:
        raise RuntimeError(f"command failed ({result.returncode}): {' '.join(args)}\n{result.stderr.strip()}")
    return result


def stac_items(lon, lat, start, end, limit):
    # Search overlapping scenes. Missing pixels are ignored in the vote.
    d = 0.009
    # Use GET: the endpoint's POST requests are reset by some network proxies.
    # ISO instants (rather than bare dates) are required by this STAC service.
    query = urlencode({"collections": COLLECTION,
                       "bbox": f"{lon-d},{lat-d},{lon+d},{lat+d}",
                       "datetime": f"{start}T00:00:00Z/{end}T23:59:59Z", "limit": 100})
    reply = run(["curl", "--max-time", "60", "--fail", "--silent", "--show-error", f"{STAC}?{query}"])
    features = json.loads(reply.stdout).get("features", [])
    features = [f for f in features if f.get("properties", {}).get("eo:cloud_cover", 100) < 55]
    # Keep different acquisition days, favoring low scene cloud first.  Dates
    # are retained in the item metadata so filtering is auditable.
    features.sort(key=lambda f: (f.get("properties", {}).get("eo:cloud_cover", 100),
                                 f.get("properties", {}).get("datetime", "")))
    chosen, days = [], set()
    for item in features:
        day = item.get("properties", {}).get("datetime", "")[:10]
        if day and day not in days:
            chosen.append(item)
            days.add(day)
        if len(chosen) == limit:
            break
    return chosen


def asset_href(item, names):
    assets = item.get("assets", {})
    for name in names:
        if name in assets and assets[name].get("href"):
            href = assets[name]["href"]
            # Earth Search returns public S3 URIs.  Explicit /vsicurl/ avoids
            # GDAL's S3 credential discovery and preserves COG range reads.
            if href.startswith("s3://sentinel-s2-l2a/"):
                href = "/vsicurl/https://sentinel-s2-l2a.s3.us-west-2.amazonaws.com/" + href.removeprefix("s3://sentinel-s2-l2a/")
            elif href.startswith("https://"):
                href = "/vsicurl/" + href
            return href
    raise ValueError(f"{item.get('id')}: missing asset; tried {names}")


def warp(src, dst, crs, extent, resampling):
    xmin, ymin, xmax, ymax = extent
    run(["gdalwarp", "-overwrite", "-multi", "-r", resampling,
         "-t_srs", crs, "-te", *map(str, (xmin, ymin, xmax, ymax)),
         "-tr", str(RESOLUTION), str(RESOLUTION), "-srcnodata", "0",
         "-dstnodata", "0", "-of", "GTiff", src, str(dst)])


def read_band(path):
    ds = gdal.Open(str(path))
    if ds is None:
        raise RuntimeError(f"GDAL could not open warped band: {path}")
    data = ds.ReadAsArray()
    ds = None
    if data is None or data.shape != (SIZE, SIZE):
        raise ValueError(f"{path}: expected {SIZE}x{SIZE}, received {None if data is None else data.shape}")
    return data.astype(np.float32, copy=False)


def build_site(name, lon, lat, args):
    # Site-centred tmerc makes one shared 1600m grid independent of UTM zone
    # alignment.  -te below is exactly 160 x 160 at 10m.
    crs = f"+proj=tmerc +lat_0={lat} +lon_0={lon} +k=1 +datum=WGS84 +units=m +type=crs"
    half = SIZE * RESOLUTION / 2
    extent = (-half, -half, half, half)
    items = stac_items(lon, lat, args.start, args.end, args.dates)
    if len(items) < 2:
        raise RuntimeError(f"{name}: only {len(items)} usable STAC dates; need at least 2")

    votes_water = np.zeros((SIZE, SIZE), dtype=np.uint8)
    votes_land = np.zeros((SIZE, SIZE), dtype=np.uint8)
    sources = []
    with tempfile.TemporaryDirectory(prefix=f"sentinel-{name}-") as temp:
        temp = Path(temp)
        for i, item in enumerate(items):
            green = temp / f"{i}-green.tif"
            nir = temp / f"{i}-nir.tif"
            scl = temp / f"{i}-scl.tif"
            warp(asset_href(item, ("green", "B03")), green, crs, extent, "bilinear")
            warp(asset_href(item, ("nir", "B08")), nir, crs, extent, "bilinear")
            # SCL is 20m; nearest neighbour retains ESA class meanings.
            warp(asset_href(item, ("scl", "SCL")), scl, crs, extent, "near")
            g, n, s = read_band(green), read_band(nir), read_band(scl)
            clear = np.isin(s, (4, 5, 6)) & (g > 0) & (n > 0)
            ndwi = np.divide(g.astype(np.float32) - n, g.astype(np.float32) + n,
                             out=np.zeros((SIZE, SIZE), dtype=np.float32), where=(g + n) > 0)
            water = clear & (ndwi > 0.0)
            votes_water += water
            votes_land += clear & ~water
            p = item.get("properties", {})
            sources.append({"id": item.get("id"), "datetime": p.get("datetime"),
                            "eo_cloud_cover": p.get("eo:cloud_cover"),
                            "assets": {"green": asset_href(item, ("green", "B03")),
                                       "nir": asset_href(item, ("nir", "B08")),
                                       "scl": asset_href(item, ("scl", "SCL"))}})
    # A class needs two clear observations and must win its clear-date vote.
    result = np.zeros((SIZE, SIZE), dtype=np.uint8)
    result[(votes_land >= 2) & (votes_land > votes_water)] = 1
    result[(votes_water >= 2) & (votes_water > votes_land)] = 2
    args.output.mkdir(parents=True, exist_ok=True)
    out_bin = args.output / f"{name}.bin"
    out_meta = args.output / f"{name}.json"
    result.tofile(out_bin)
    metadata = {
        "site": name, "longitude": lon, "latitude": lat, "crs": crs,
        "grid": {"width": SIZE, "height": SIZE, "resolution_m": RESOLUTION,
                 "extent_m": list(extent), "origin": [extent[0], extent[3]],
                 "axis": "columns eastward; rows north-to-south (north-up raster)"},
        "classes": {"0": "nodata_or_fewer_than_two_consensus_clear_observations",
                    "1": "land", "2": "water"},
        "method": {"collection": COLLECTION, "stac": STAC,
                   "search_date_range": f"{args.start}/{args.end}",
                   "clear_scl_classes": [4, 5, 6], "ndwi": "(green-nir)/(green+nir)",
                   "water_threshold": "> 0.0", "consensus": "at least two clear dates; winning class vote"},
        "sources": sources,
        "counts": {"nodata": int((result == 0).sum()), "land": int((result == 1).sum()),
                   "water": int((result == 2).sum())},
    }
    out_meta.write_text(json.dumps(metadata, ensure_ascii=False, indent=2) + "\n")
    print(f"{name}: {out_bin} {metadata['counts']}")


def main():
    os.environ.setdefault("GDAL_DISABLE_READDIR_ON_OPEN", "EMPTY_DIR")
    os.environ.setdefault("GDAL_HTTP_TIMEOUT", "30")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--site", action="append", nargs=3, metavar=("NAME", "LON", "LAT"),
                        help="additional or replacement site, repeatable")
    parser.add_argument("--start", default="2025-01-01")
    parser.add_argument("--end", default=str(date.today()))
    parser.add_argument("--dates", type=int, default=2, help="maximum distinct dates to use")
    parser.add_argument("--output", type=Path, default=Path("work/landscape/satellite/s2"))
    args = parser.parse_args()
    if not 2 <= args.dates <= 100:
        parser.error("--dates must be 2 to 100")
    sites = {str(n): (float(lon), float(lat)) for n, lon, lat in args.site} if args.site else DEFAULT_SITES
    for name, (lon, lat) in sites.items():
        if not re.fullmatch(r'[a-zA-Z0-9_-]+',name):
            parser.error('Invalid site name')
        build_site(name, lon, lat, args)


if __name__ == "__main__":
    main()
