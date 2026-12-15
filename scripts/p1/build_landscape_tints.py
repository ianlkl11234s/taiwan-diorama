#!/usr/bin/env python3
"""Build a compact, offline Taiwan true-colour palette from ESA WorldCover S2 COG overviews.

This deliberately reads COG overviews through GDAL /vsicurl: it aggregates the
public 2021 RGBNIR composites, and never writes or packages source imagery.
Run from the repository root: python3 scripts/p1/build_landscape_tints.py
"""
import base64
import json
from pathlib import Path

import numpy as np
from osgeo import gdal

OUT = Path("data/landscape-tints.json")
WORK = Path("work/landscape/satellite/tints")
BUCKET = "https://esa-worldcover-s2.s3.eu-central-1.amazonaws.com"
TILES = ("N21E121", "N22E120", "N22E121", "N23E119", "N23E120", "N23E121",
         "N24E118", "N24E120", "N24E121", "N25E119", "N25E120", "N25E121")
# Includes the main island, Penghu, Kinmen, Matsu, Green Island and Lanyu.
ORIGIN = (118.0, 21.8)
STEP = 0.05
COLS, ROWS = 83, 94
ATTRIBUTION = (
    "ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data "
    "(2021) processed by ESA WorldCover consortium"
)


def url(tile):
    return (f"{BUCKET}/rgbnir/2021/N{tile[1:3]}/"
            f"ESA_WorldCover_10m_2021_v200_{tile}_S2RGBNIR.tif")


def cell_indices(tile, height, width):
    west, north = int(tile[4:]), int(tile[1:3]) + 1
    lon = west + (np.arange(width) + .5) / width
    lat = north - (np.arange(height) + .5) / height
    xx, yy = np.meshgrid(lon, lat)
    col = np.floor((xx - ORIGIN[0]) / STEP).astype(np.int32)
    row = np.floor((yy - ORIGIN[1]) / STEP).astype(np.int32)
    valid = (col >= 0) & (col < COLS) & (row >= 0) & (row < ROWS)
    return (row * COLS + col)[valid], valid


def build():
    # 750 px is the smallest embedded overview (about 130 m), then each output
    # cell pools roughly 1,400 samples per source tile rather than storing pixels.
    n = COLS * ROWS
    total = np.zeros((3, n), dtype=np.float64)
    count = np.zeros(n, dtype=np.uint32)
    sources = []
    gdal.UseExceptions()
    for tile in TILES:
        source = url(tile)
        ds = gdal.OpenEx("/vsicurl/" + source, gdal.OF_RASTER)
        if not ds or ds.RasterCount != 4:
            raise RuntimeError(f"cannot open four-band RGBNIR COG: {source}")
        # GDAL selects an embedded overview for this downsampled read.
        data = ds.ReadAsArray(buf_xsize=750, buf_ysize=750)
        if data.shape != (4, 750, 750):
            raise RuntimeError(f"unexpected overview for {tile}: {data.shape}")
        ids, in_grid = cell_indices(tile, 750, 750)
        rgb = data[:3, in_grid].astype(np.float64) * .0001
        # Zero is COG nodata.  Do not claim a tint for a no-data cell.
        good = np.all(rgb > 0, axis=0)
        ids, rgb = ids[good], rgb[:, good]
        count += np.bincount(ids, minlength=n).astype(np.uint32)
        for band in range(3):
            total[band] += np.bincount(ids, weights=rgb[band], minlength=n)
        sources.append(source)
        print(tile, len(ids), flush=True)

    mean = np.divide(total, count, out=np.zeros_like(total), where=count > 0)
    # Sentinel surface-reflectance RGB has a linear scale.  Fixed gamma/white
    # point avoids per-cell contrast manipulation and keeps adjacent cells honest.
    rgb8 = np.clip(np.rint(np.power(np.clip(mean / .30, 0, 1), 1 / 2.2) * 255), 0, 255).astype(np.uint8)
    # A full 0.05-degree cell spans about (750 * .05)^2 overview samples.
    alpha = np.where(count > 0,
                     np.maximum(1, np.rint(count * 255 / (750 * STEP) ** 2)),
                     0).clip(0, 255).astype(np.uint8)
    packed = np.empty((n, 4), dtype=np.uint8)
    packed[:, :3] = rgb8.T
    packed[:, 3] = alpha
    payload = {
        "v": 1,
        "grid": {"origin": list(ORIGIN), "step": STEP, "cols": COLS, "rows": ROWS,
                 "order": "south-to-north,west-to-east"},
        "encoding": "base64 rgba8; a=0 is null/no data, otherwise valid-source coverage 0-255",
        "px": base64.b64encode(packed.tobytes()).decode("ascii"),
        "source": {"name": "ESA WorldCover S2 RGBNIR composite", "year": 2021,
                   "overview": "embedded 750px COG overview; regional mean at 0.05 degree",
                   "urls": sources, "attribution": ATTRIBUTION, "license": "CC BY 4.0"},
    }
    encoded = json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n"
    if len(encoded.encode()) >= 80_000:
        raise RuntimeError(f"palette exceeds 80KB: {len(encoded.encode())}")
    WORK.mkdir(parents=True, exist_ok=True)
    OUT.write_text(encoded)
    print(f"{OUT} {len(encoded.encode())} bytes; valid cells={(count > 0).sum()}/{n}")


def check():
    doc = json.loads(OUT.read_text())
    grid, raw = doc["grid"], base64.b64decode(doc["px"], validate=True)
    expected = grid["cols"] * grid["rows"] * 4
    assert doc["v"] == 1 and len(raw) == expected and len(OUT.read_bytes()) < 80_000
    alpha = np.frombuffer(raw, dtype=np.uint8).reshape(-1, 4)[:, 3]
    assert alpha.any() and doc["source"]["year"] == 2021 and doc["source"]["license"] == "CC BY 4.0"
    print(f"ok: {len(raw)//4} cells, {(alpha > 0).sum()} valid, {len(OUT.read_bytes())} bytes")


if __name__ == "__main__":
    import sys
    check() if "--check" in sys.argv else build()
