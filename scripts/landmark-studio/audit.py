"""Check the rendered ground floors against the same Worker input as capture.py."""
import sys,json,subprocess
from pathlib import Path
from shapely.geometry import Polygon,LineString
from shapely.ops import unary_union

root=Path(sys.argv[1])
data=json.loads(subprocess.check_output(['node','scripts/landmark-studio/footprints.mjs',str(root)]))
report={}
sites=json.loads(Path('web/places/landmark-studio/sites.json').read_text())
for key,item in data.items():
    pack=json.loads((root/(key+'.json')).read_text())
    def poly(b):
        rings=b['rings']
        return Polygon(rings[0],rings[1:]).buffer(0)
    base=unary_union([Polygon(t).buffer(0) for t in item['base']])
    assert not base.is_empty
    outline=unary_union([Polygon([(x,-z) for x,z in ring]).buffer(0) for ring in sites[key]['outlines']])
    on_site=100*base.intersection(outline).area/base.area
    overlaps=[]
    left,_,right,_=base.bounds
    for i,b in enumerate(pack['buildings']):
        if i in item['omit']:continue
        if all(x>right for x,y in b['rings'][0]) or all(x<left for x,y in b['rings'][0]):continue
        p=poly(b)
        size=p.intersection(base).area
        if size>.01:overlaps.append([i,round(size,2),round(p.area,2)])
    roads=[]
    for r in pack['roads']:
        if r['c'] in ['footway','path','steps','pedestrian','cycleway','track'] or len(r['pts'])<2:continue
        line=LineString(r['pts'])
        if line.buffer(r["w"]/2).intersects(base):roads.append([r['c'],r['name'],round(line.intersection(base).length,2),round(line.buffer(r['w']/2).intersection(base).area,3)])
    water=sum(poly(b).intersection(base).area for b in pack['water'] if b.get('rings'))
    print(key,item['omit'],overlaps,roads,round(water,2))
    report[key]=dict(onSitePercent=round(on_site,1),excluded=item['omit'],otherIntersectionsM2=overlaps,roadEnvelope=roads,
                     waterM2=round(water,2),baseM2=round(base.area,2))
Path('docs/landmark-studio/geo-report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
if any(r['otherIntersectionsM2'] or r['roadEnvelope'] or r['waterM2'] for r in report.values()):
    raise SystemExit('Review ground-floor intersections before integration')
