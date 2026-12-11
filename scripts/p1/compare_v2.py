#!/usr/bin/env python3
"""建物 v1（GBA＋OSM）對 v2（臺中官方建物）前後近景對照：同一地點各用 Python 建一包（v1 加 --no-official），
在 web/gen/test.html 的 viewer 用同一個鏡頭拍，左 v1、右 v2，拼成 renders/preview/r10_<地點>.png。

  npm run dev（另一個終端機）
  python3 scripts/p1/compare_v2.py [--only taichung-station] [--skip-build]
"""
import argparse
import json
import subprocess
import sys
from pathlib import Path

PROJ = Path(__file__).resolve().parents[2]
OUT = PROJ / "work/p10/packs"
SHOTS = PROJ / "renders/preview"
AB = ["agent-browser", "--session", "diorama-r10"]
# 名稱、經度、緯度、邊長、近景鏡頭（方位角、仰角、距離、目標 [x 公里, y, z=-北]）
SITES = [
    ("taichung-station", "臺中車站一帶", 120.6847, 24.1372, 1800, (200, 38, 0.42, [0.05, 0.02, -0.05])),
    ("fengjia", "逢甲", 120.6466, 24.1789, 1800, (200, 38, 0.42, [0.0, 0.02, 0.0])),
    ("taichung-port", "臺中港（梧棲）", 120.5200, 24.2650, 2400, (200, 40, 0.5, [0.85, 0.02, 0.85])),
    ("taichung-temple", "上公舘福德宮（一座廟對到多棟官方建物）", 120.6691, 24.1369, 800, (200, 50, 0.09, [-0.003, 0.0, 0.004])),
    ("taichung-border", "臺中市界（霧峰／南投草屯，北側臺中、南側南投）", 120.6975, 24.0068, 1800, (180, 70, 0.75, [-0.35, 0.02, -0.35])),
]


def ab(*args, timeout=120):
    r = subprocess.run(["perl", "-e", "alarm shift; exec @ARGV", str(timeout)] + AB + list(args), capture_output=True, text=True)
    return r.stdout.strip()


def build(name, lon, lat, size):
    for ver, extra in (("v1", ["--no-official"]), ("v2", [])):
        cmd = [sys.executable, str(PROJ / "scripts/01_build_pack.py"), "--name", f"{name}-{ver}", "--title", f"{name} {ver}",
               "--lon", str(lon), "--lat", str(lat), "--size", str(size), "--out", str(OUT)] + extra
        r = subprocess.run(cmd, capture_output=True, text=True)
        if r.returncode:
            raise SystemExit(r.stderr[-2000:])
        m = json.loads((OUT / f"{name}-{ver}" / "meta.json").read_text())
        b = m["buildings"]
        print(f"[{name} {ver}] 建物 {b['count']} 棟，來源 {b['by_src']}，取代 {b.get('official_replace')}，水塔 {m['features']['water_tanks']}、加蓋 {m['features']['roof_additions']}，建包 {m['build_seconds']} 秒", flush=True)


def shoot(url, name, cam, views):
    out = []
    for ver in ("v1", "v2"):
        ab("eval", f"__gen.loadDir('../../work/p10/packs/{name}-{ver}/').then(p => __gen.show(p))", timeout=180)
        for vname in views:
            setv = ("w.__diorama.setView('hero');" if vname == "hero"
                    else f"w.__diorama.setCamera({cam[0]}, {cam[1]}, {cam[2]}, {json.dumps(cam[3])});")
            ab("eval", "(async () => { const w = document.getElementById('v').contentWindow; w.__diorama.setStyle('white'); w.__diorama.setTime(0.4); "
               f"{setv} w.__diorama.clean(true); await new Promise(r => setTimeout(r, 1500)); w.__diorama.renderNow(); return 'ok'; }})()", timeout=60)
            p = SHOTS / f"r10_{name}_{vname}_{ver}.png"
            ab("screenshot", str(p), timeout=60)
            out.append(p)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only")
    ap.add_argument("--skip-build", action="store_true")
    ap.add_argument("--url", default="http://localhost:4385/web/gen/test.html")
    a = ap.parse_args()
    from PIL import Image, ImageDraw, ImageFont
    font = ImageFont.truetype("/System/Library/Fonts/STHeiti Medium.ttc", 22)
    ab("close", timeout=30)
    ab("--headed", "--args", "--disable-backgrounding-occluded-windows,--disable-renderer-backgrounding,--disable-background-timer-throttling", "open", a.url, timeout=90)
    ab("set", "viewport", "1280", "800", timeout=30)
    try:
        for name, title, lon, lat, size, cam in SITES:
            if a.only and a.only != name:
                continue
            if not a.skip_build:
                build(name, lon, lat, size)
            shots = shoot(a.url, name, cam, ("hero", "near"))
            # 拼圖：上排 hero、下排近景；左 v1、右 v2
            W, H = 800, 500
            sheet = Image.new("RGB", (W * 2, (H + 40) * 2 + 44), "#f4f3f0")
            d = ImageDraw.Draw(sheet)
            d.text((16, 10), f"{title}　左：v1（GBA＋OSM）　右：v2（臺中市建物圖 114 年版）", fill="#2a2a28", font=font)
            for r, vname in enumerate(("hero", "near")):
                for c, ver in enumerate(("v1", "v2")):
                    img = Image.open(SHOTS / f"r10_{name}_{vname}_{ver}.png").convert("RGB").resize((W, H))
                    sheet.paste(img, (c * W, 44 + r * (H + 40) + 34))
                d.text((16, 44 + r * (H + 40) + 4), "全景" if vname == "hero" else "近景", fill="#2a2a28", font=font)
            sheet.save(SHOTS / f"r10_{name}.png")
            print(SHOTS / f"r10_{name}.png")
    finally:
        ab("close", timeout=30)


if __name__ == "__main__":
    main()
