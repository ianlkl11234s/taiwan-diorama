#!/usr/bin/env python3
"""兩份 PMTiles 逐張圖磚比對（建物 v1 對 v2）：列出內容不同的圖磚，並檢查它們是不是都碰到某個範圍（例如臺中市界外擴）。

  python3 scripts/p1/diff_tiles.py work/p1/out/buildings_z14.pmtiles work/p1/out_v2/buildings_z14.pmtiles \
      --region <市界 GeoJSON> --buffer-m 3000

先比每張圖磚的原始位元組；範圍外有差異的圖磚再用 GDAL 解碼，逐棟比對 id、屬性與幾何。
"""
import argparse
import gzip
import hashlib
import json
import math
import struct


def varint(b, i):
    v = s = 0
    while True:
        c = b[i]; i += 1
        v |= (c & 0x7F) << s
        if c < 0x80:
            return v, i
        s += 7


def read_dir(b):
    i = 0
    n, i = varint(b, i)
    ids, runs, lens, offs = [0] * n, [0] * n, [0] * n, [0] * n
    last = 0
    for k in range(n):
        d, i = varint(b, i); last += d; ids[k] = last
    for k in range(n):
        runs[k], i = varint(b, i)
    for k in range(n):
        lens[k], i = varint(b, i)
    for k in range(n):
        v, i = varint(b, i)
        offs[k] = offs[k - 1] + lens[k - 1] if (v == 0 and k > 0) else v - 1
    return list(zip(ids, runs, lens, offs))


def tiles(path):
    """{tile_id: sha1(圖磚位元組)}"""
    f = open(path, "rb")
    h = f.read(127)
    assert h[:7] == b"PMTiles" and h[7] == 3
    root_off, root_len, meta_off, meta_len, leaf_off, leaf_len, data_off = struct.unpack("<7Q", h[8:64])
    comp = h[97]

    def dec(x):
        return gzip.decompress(x) if comp == 2 else x
    out = {}

    def walk(off, ln, base):
        f.seek(base + off); entries = read_dir(dec(f.read(ln)))
        for tid, run, ln2, off2 in entries:
            if run == 0:
                walk(off2, ln2, leaf_off)
            else:
                f.seek(data_off + off2); hsh = hashlib.sha1(f.read(ln2)).hexdigest()
                for r in range(run):
                    out[tid + r] = hsh
    walk(root_off, root_len, 0)
    return out


def tid_to_zxy(t):
    """PMTiles tile id（希爾伯特曲線）→ z, x, y"""
    acc, z = 0, 0
    while True:
        n = 4 ** z
        if t < acc + n:
            break
        acc += n; z += 1
    pos, x, y, s, n = t - acc, 0, 0, 1, 2 ** z
    while s < n:
        rx = 1 & (pos // 2); ry = 1 & (pos ^ rx)
        if ry == 0:
            if rx == 1:
                x, y = s - 1 - x, s - 1 - y
            x, y = y, x
        x += s * rx; y += s * ry
        pos //= 4; s *= 2
    return z, x, y


def tile_box(z, x, y):
    n = 2 ** z
    lon0, lon1 = x / n * 360 - 180, (x + 1) / n * 360 - 180
    lat = lambda yy: math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * yy / n))))
    return lon0, lat(y + 1), lon1, lat(y)


def decoded(path, zxy):
    """用 GDAL 讀一張圖磚（查詢框內縮一點，只碰到這一張），回傳排序後的 (id, 屬性, 幾何) 清單。"""
    import subprocess
    w, s, e, n = tile_box(*zxy)
    d = (e - w) * 0.02
    r = subprocess.run(["ogr2ogr", "-f", "GeoJSON", "/vsistdout/", path, "-oo", f"ZOOM_LEVEL={zxy[0]}",
                        "-spat_srs", "EPSG:4326", "-spat", str(w + d), str(s + d), str(e - d), str(n - d)],
                       check=True, capture_output=True, text=True)
    fs = json.loads(r.stdout)["features"]
    return sorted(json.dumps(f, sort_keys=True) for f in fs)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("a"); ap.add_argument("b")
    ap.add_argument("--region", help="GeoJSON（經緯度）：差異圖磚應該都碰到這個範圍外擴 --buffer-m")
    ap.add_argument("--buffer-m", type=float, default=3000)
    a = ap.parse_args()
    A, B = tiles(a.a), tiles(a.b)
    only_a, only_b = set(A) - set(B), set(B) - set(A)
    changed = {t for t in set(A) & set(B) if A[t] != B[t]}
    res = {"tiles_a": len(A), "tiles_b": len(B), "only_a": len(only_a), "only_b": len(only_b), "changed": len(changed), "same": len(set(A) & set(B)) - len(changed)}
    if a.region:
        from shapely.geometry import box, shape
        from shapely.ops import unary_union
        g = unary_union([shape(f["geometry"]) for f in json.load(open(a.region))["features"]])
        reg = g.buffer(a.buffer_m / 100000)   # 約略換成度（只拿來判斷「碰到」）
        outside = [tid_to_zxy(t) for t in changed | only_a | only_b if not reg.intersects(box(*tile_box(*tid_to_zxy(t))))]
        res["diff_outside_region"] = len(outside)
        # 位元組不同不一定內容不同（tippecanoe 的字串表順序會受整份檔案影響）：解碼比對每一棟（id、屬性、幾何）
        same = [zxy for zxy in outside if decoded(a.a, zxy) == decoded(a.b, zxy)]
        res["diff_outside_but_same_features"] = len(same)
        res["diff_outside_really_different"] = [zxy for zxy in outside if zxy not in same][:20]
    print(json.dumps(res, ensure_ascii=False))


if __name__ == "__main__":
    main()
