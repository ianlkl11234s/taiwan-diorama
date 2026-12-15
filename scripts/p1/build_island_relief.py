"""Pack one-arcsecond Skadi relief on closed offshore islands, with OSM sea masks."""
import gzip
import json
from pathlib import Path
import subprocess
import sys
import numpy as np
from scipy.ndimage import distance_transform_edt, gaussian_filter
from shapely import contains_xy
from shapely.geometry import shape
from shapely.ops import polygonize, unary_union

work=Path('work/landscape')
cache=work/'p76/hgt'
cache.mkdir(parents=True,exist_ok=True)
tiles={}
for code in ('N26E119','N26E120','N25E119','N22E121'):
    path=cache/(code+'.hgt.gz')
    if '--fetch' in sys.argv:
        url=f'https://s3.amazonaws.com/elevation-tiles-prod/skadi/{code[:3]}/{path.name}'
        subprocess.run(['curl','-fsSL','--retry','2',url,'-o',str(path)],check=True)
    with gzip.open(path) as stream:
        tiles[int(code[4:]),int(code[1:3])]=np.frombuffer(stream.read(),'>i2').reshape(3601,3601)
with (work/'shore.jsonl').open() as stream:
    islands=[p for p in polygonize(shape(json.loads(l)['geometry']) for l in stream)
             if p.is_valid and .000001<p.area<.05]
land=unary_union(islands)
parts=[]
# Merge adjacent buffers so a strait never has two competing height fields.
for region in land.buffer(.009).geoms:
    a,b,c,d=np.rint(np.array(region.bounds)*3600).astype(int)
    y,x=np.mgrid[d:b-1:-1,a:c+1]
    dry=contains_xy(land,x/3600,y/3600)
    if not dry.any():continue
    heights=np.full(x.shape,-32768,dtype=float)
    for (west,south),src in tiles.items():
        u,v=x-west*3600,(south+1)*3600-y
        use=(u>=0)&(v>=0)&(u<=3600)&(v<=3600)
        heights[use]=src[v[use],u[use]]
    if np.any(heights[dry]<=-32768):continue
    # Preserve local relief, feather the last low-resolution land cell at the sea.
    dist=distance_transform_edt(~dry)
    z=np.where(dry,np.maximum(heights,1),-np.minimum(25,1+dist*1.2))
    z=gaussian_filter(z,.65)
    z=np.where(dry,np.maximum(z,1),np.minimum(z,-1))
    parts.append((a,d,x.shape[1],x.shape[0],np.rint(z*10).astype('<i2')))
if not parts:raise ValueError('No closed islands with elevation coverage')
out=Path('web/gen/island-relief.bin')
with out.open('wb') as f:
    np.array([len(parts)],'<i4').tofile(f)
    for a,d,w,h,z in parts:
        np.array([a,d,w,h],'<i4').tofile(f)
        z.tofile(f)
print(len(parts),out.stat().st_size)
