"""data/packs/index.json：內附資料包的靜態清單。

網站在沒有後端（例如 GitHub Pages）時讀這份清單，列出可以直接開的地點與縮圖。
01_build_pack.py 建完一個資料包、serve.py 建完或存縮圖後都會重寫它；也可以單獨跑：
    python3 scripts/pack_index.py

只收進 git 會帶上的資料包：從網頁生成的本機地點（名稱 p<緯度>n<經度>e<邊長>，已 gitignore）與暫存資料夾不列。
路徑一律相對 repo 根目錄，網站放在子路徑下也能用。
"""
import json
import re
from pathlib import Path

PACKS = Path(__file__).resolve().parent.parent / "data/packs"
LOCAL = re.compile(r"^p\d")


def summary(d):
    try:
        m = json.loads((d / "meta.json").read_text())
    except (OSError, ValueError):
        return None
    thumb = d / "thumb.png"
    return {
        "name": d.name, "title": m.get("title"), "center": m.get("center"), "size_m": m.get("size_m"),
        "built": m.get("built"), "build_seconds": m.get("build_seconds"),
        "thumb": f"data/packs/{d.name}/thumb.png" if thumb.exists() else None,
    }


def write_index(packs=PACKS):
    items = [s for d in sorted(packs.iterdir())
             if d.is_dir() and not d.name.startswith(".") and not LOCAL.match(d.name)
             for s in [summary(d)] if s]
    (packs / "index.json").write_text(json.dumps({"packs": items}, ensure_ascii=False, indent=1) + "\n")
    return items


if __name__ == "__main__":
    for s in write_index():
        print(s["name"], s["title"], "縮圖" if s["thumb"] else "（沒有縮圖）")
