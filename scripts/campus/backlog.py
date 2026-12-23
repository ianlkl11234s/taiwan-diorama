#!/usr/bin/env python3
"""逐區細修的佇列。清單在 docs/coverage-queue.csv，一列一框，約 1.3 公里見方。

  python3 scripts/campus/backlog.py              目前進度與下一批
  python3 scripts/campus/backlog.py add B01      把一批登記進 sites.json，接著印出要跑的指令
  python3 scripts/campus/backlog.py done B01     建置與檢查都過了，標記完成
  python3 scripts/campus/backlog.py make         由 work/inventory/frames.csv 重排；已登記與完成的批次不動
"""
import csv, json, sys
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
QUEUE, SITES = ROOT / 'docs/coverage-queue.csv', ROOT / 'scripts/campus/sites.json'
COLS = 'batch id name county rank worth defect buildings guessed cut lane status west south east north'.split()
DOORS = {'臺北市': (155472, ''), '新北市': (168887, ''), '桃園市': (157689, '115年'), '新竹市': (157547, ['東區', '北區', '香山區']), '新竹縣': (172380, ''), '苗栗縣': (178083, ''), '彰化縣': (170727, ''), '嘉義縣': (172873, ''),
         '臺南市': (120044, '114年'), '高雄市': (177859, '115年6月'), '屏東縣': (170847, ''), '花蓮縣': (175221, ''), '臺東縣': (165619, ''), '澎湖縣': (170852, ''), '金門縣': (171571, '')}
SIZE = 8


def read():
    with QUEUE.open(encoding='utf-8-sig') as f:
        return list(csv.DictReader(f))


def write(rows):
    with QUEUE.open('w', encoding='utf-8-sig', newline='') as f:
        w = csv.DictWriter(f, COLS, lineterminator='\n')
        w.writeheader()
        w.writerows(rows)


def make():
    kept = [r for r in read() if r['status'] != '待做'] if QUEUE.exists() else []
    seen = {r['id'] for r in kept}
    with (ROOT / 'work/inventory/frames.csv').open(encoding='utf-8-sig') as f:
        frames = list(csv.DictReader(f))
    rows = []
    for r in frames:
        rank, county = int(r['rank']), r['county']
        # 門牌可用的先做。離島坐標分帶不同，要先補程式；沒有門牌坐標的縣市只能補顏色、樹與地面。
        lane = '離島' if county in ('澎湖縣', '金門縣') else '完整' if county in DOORS else '只補顏色'
        row = dict(id=f'f{rank:03d}', name=r['name'], county=county, rank=rank, worth=r['value'], defect=r['defect'], buildings=r['buildings'], guessed=r['share_address'], cut=r['cut'], lane=lane, status='待做', **{k: r[k] for k in ('west', 'south', 'east', 'north')})
        if row['id'] not in seen:
            rows.append(row)
    tier = lambda r: ({'完整': 0, '離島': 2, '只補顏色': 3}[r['lane']] or (0 if r['rank'] <= 100 else 1))
    groups = defaultdict(list)
    for r in rows:
        groups[tier(r), r['county']].append(r)
    # 同縣市共用一份門牌檔，所以一批只放同一縣市；湊不滿的併成跨縣市批次。
    chunks, rest = [], defaultdict(list)
    for (t, _), g in groups.items():
        full = len(g) // SIZE * SIZE
        chunks += [(t, g[i:i + SIZE]) for i in range(0, full, SIZE)]
        rest[t] += g[full:]
    for t, g in rest.items():
        chunks += [(t, g[i:i + SIZE]) for i in range(0, len(g), SIZE)]
    chunks.sort(key=lambda c: (c[0], sum(r['rank'] for r in c[1]) / len(c[1])))
    n = max([int(r['batch'][1:]) for r in kept] or [0])
    for k, (_, g) in enumerate(chunks, n + 1):
        for r in g:
            r['batch'] = f'B{k:02d}'
    write(kept + [r for _, g in chunks for r in g])
    print(len(kept) + len(rows), '框', n + len(chunks), '批')


def show():
    rows = read()
    print('進度', dict(Counter(r['status'] for r in rows)))
    todo = next((r['batch'] for r in rows if r['status'] != '完成'), None)
    for r in rows:
        if r['batch'] == todo:
            print(f"{r['batch']} {r['id']} {r['county']} {r['name']}（{r['buildings']} 棟，門牌猜測 {float(r['guessed']):.0%}，切半 {r['cut']}）{r['lane']}・{r['status']}")


def add(batch):
    rows, sites = read(), json.loads(SITES.read_text())
    pick = [r for r in rows if r['batch'] == batch]
    if not pick:
        sys.exit('沒有這一批：' + batch)
    if any(r['lane'] == '離島' for r in pick):
        sys.exit('離島的門牌坐標分帶不同，fetch.py 要先支援才能做這一批')
    for r in pick:
        box = [round(float(r[k]), 5) for k in ('west', 'south', 'east', 'north')]
        for k, s in sites.items():
            b = s['bbox']
            if k != r['id'] and box[0] < b[2] and box[2] > b[0] and box[1] < b[3] and box[3] > b[1]:
                sys.exit(f"{r['name']} 和已完成的 {s['title']} 重疊")
        site = dict(title=r['name'], short=r['name'], bbox=box)
        if r['county'] in DOORS:
            data, match = DOORS[r['county']]
            site['addresses'] = dict(dataset=data, **({'match': match} if match else {}))
        sites.setdefault(r['id'], site)
        r['status'] = '進行中' if r['status'] == '待做' else r['status']
    SITES.write_text('{\n' + ',\n'.join(f' {json.dumps(k)}: {json.dumps(v, ensure_ascii=False)}' for k, v in sites.items()) + '\n}\n')
    write(rows)
    ids = ' '.join(r['id'] for r in pick)
    print(f'python3 scripts/campus/fetch.py {ids}\npython3 scripts/campus/build.py {ids}\nfor k in {ids}; do python3 scripts/campus/sheet.py $k work/campus/$k/sheet.jpg; done\nnode scripts/verify/verify_campuses.mjs')


def done(batch):
    rows = read()
    for r in rows:
        if r['batch'] == batch:
            if not (ROOT / f"web/campuses/{r['id']}.json").exists():
                sys.exit(f"{r['id']} {r['name']} 還沒有建置結果")
            r['status'] = '完成'
    write(rows)
    show()


if __name__ == '__main__':
    a = sys.argv[1:]
    {'make': make, 'add': lambda: add(a[1]), 'done': lambda: done(a[1])}.get(a[0] if a else '', show)()
