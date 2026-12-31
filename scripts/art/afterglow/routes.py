"""Walkable graph and synthetic, repeatable day from a SOMEWHERE place pack."""
import sys, json, re
from pathlib import Path
import numpy as np
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import connected_components, dijkstra
from scipy.spatial import cKDTree
from scipy.ndimage import map_coordinates

root=Path(sys.argv[1] if len(sys.argv)>1 else 'work/after')
data=json.loads((root/'local.json').read_text())
meta=data['meta']
size=meta['size_m']
rng=np.random.default_rng(9441)
pos=[]; indices={}; edges={}; widths=[]; ends=set()
def edge(i,j):
    if i==j: return
    a,b=pos[i],pos[j]
    distance=np.hypot(b[0]-a[0],b[1]-a[1])
    edges[i,j]=edges[j,i]=max(.01,distance)
def node(p,w):
    k=tuple(np.round(p,1))
    if k not in indices:
        indices[k]=len(pos);pos.append(k);widths.append(w)
    i=indices[k];widths[i]=max(widths[i],w)
    return i
for r in data['roads']:
    if r['c'] in ('motorway','motorway_link','trunk','trunk_link') or r.get('b'):continue
    pts=np.array(r['pts'])[:,:2]
    if len(pts)<2:continue
    w=r.get('w',4)
    i=node(pts[0],w); ends.add(i)
    for a,b in zip(pts,pts[1:]):
        for q in np.linspace(a,b,max(2,int(np.ceil(np.linalg.norm(a-b)/7))+1))[1:]:
            j=node(q,w); edge(i,j);i=j
    ends.add(i)
if not edges: raise SystemExit('No connected walkable roads')
pos=np.array(pos);w=np.array(widths);tree=cKDTree(pos)
for i in ends:
    for j in tree.query_ball_point(pos[i],2.5):edge(i,j)
rows,cols=zip(*edges)
net=csr_matrix((list(edges.values()),(rows,cols)),shape=(len(pos),len(pos)))
_,labels=connected_components(net,directed=False)
lengths=np.bincount(labels)
active=np.flatnonzero(lengths[labels]>=min(16,lengths.max()))
# Different components stay disconnected, including both sides of an unbridged river.
A=cKDTree(pos[active])
sites={}
def add(p,kind,name=''):
    dist,k=A.query(p)
    if dist>min(size*.2,105):return
    name = name or ''
    if re.search('市場|市集|早市',name):kind='market'
    if re.search('商場|百貨|商圈',name):kind='comm'
    sites.setdefault(kind,set()).add(active[k])
for b in data.get('buildings',[]):
    add(np.array(b['rings'][0]).mean(axis=0),b.get('poi') or 'home',b.get('pn') or '')
for p in data.get('pois',[]):add([p['x'],p['y']],p['cat'],p.get('name') or '')
def pool(*keys):
    ns=sorted(set().union(*(sites.get(k,set()) for k in keys)))
    return np.array(ns if ns else active)
home=pool('home'); shop=pool('life','comm'); morning=pool('market') if 'market' in sites else shop
school=pool('edu'); shrine=pool('temple'); office=pool('civic','comm','med')
city=pool('civic','temple','comm','life','market')
# (hour, std, share, target nodes, dwell, hue, leaving destination)
phases=[(5.9,.68,5,morning,24,0,0),(7.52,.49,10,school,13,1,0),(8.48,.75,10,office,29,1,0),
 (10.0,1.12,8,city,30,0,0),(12.1,.54,11,shop,27,2,0),(14.3,1.18,7,city,24,1,0),
 (16.1,.49,6,school,12,0,1),(17.57,.65,12,office,12,1,1),(18.57,.78,11,shop,43,2,0),
 (19.84,.59,5,shrine,42,3,0),(20.6,.98,10,city,26,3,0),(22.2,.84,5,shop,8,0,1)]
# Compute shortest paths only for destinations actually used.
cache={}
def paths(k):
    if k not in cache:
        if len(cache)>320:cache.pop(next(iter(cache)))
        cache[k]=dijkstra(net,indices=k,return_predecessors=True)
    return cache[k]
def project():
    camera=json.loads((root/'camera.json').read_text())
    if (camera['lon'],camera['lat']) != (meta['center']['lon'],meta['center']['lat']):
        raise ValueError('Stale camera. Recapture the selected pack.')
    h=meta['height']
    ht=map_coordinates(np.reshape(data['heights'],(h['n'],h['n'])),[(h['extent_m']-pos[:,1])/h['res_m'],(h['extent_m']+pos[:,0])/h['res_m']],order=1,mode='nearest')-meta.get('base_m',0)
    v=np.c_[pos[:,0]*.001,(ht+1.)*.001,-pos[:,1]*.001,np.ones(len(pos))]@np.array(camera['ref']).reshape(4,4)
    return (v[:,:2]/v[:,3,None]+[1,-1])*[640,-400]
draw=(root/'camera.json').exists()
screen=project() if draw else pos
count=int(np.clip(len(active)*1.75,500,10500))
routes=[]
for i in range(count):
    if rng.random()<.20:
        start=rng.uniform(0,1440)
        if start<265 and rng.random()<.84:continue
        target=active;pause=4;hue=i%4;reverse=0
    else:
        hour,sigma,_,target,pause,hue,reverse=phases[rng.choice(len(phases),p=np.array([q[2] for q in phases])/100)]
        start=(rng.normal(hour,sigma)*60)%1440
    if rng.random()<.17:target=active
    k=int(rng.choice(target))
    src=home if rng.random()<.56 else active
    ds,prev=paths(k)
    valid=src[(ds[src]>=min(90,size*.1))&(ds[src]<min(840,.94*size))]
    if len(valid)==0:continue
    a=int(rng.choice(valid))
    route=[a]
    while a!=k:
        a=int(prev[a]);route.append(a)
    if reverse:route.reverse()
    d=np.abs(ds[route]-ds[route[0]])
    xy=screen[route].copy()
    delta=np.gradient(xy,axis=0)
    normals=np.c_[-delta[:,1],delta[:,0]]/np.maximum(.01,np.linalg.norm(delta,axis=1))[:,None]
    # Keep a lane through bends, no jumps between unrelated streets.
    side=rng.choice([-1,1])*rng.uniform(.1,.49)
    offset=np.minimum(12,w[route])*side*1.6
    xy+=normals*offset[:,None]
    p=np.c_[xy,d]
    routes.append((start,rng.uniform(44,92),rng.uniform(.4,1.7)*pause,hue,rng.uniform(.48,1.32),p))
if not routes:raise SystemExit('No reachable journeys in selection')
print('network',len(active),'nodes',len(sites),'uses',len(routes),'journeys')
print('destinations',{k:len(v) for k,v in sites.items()})
if draw:
    with open(root/'walks.txt','w') as f:
        print(len(routes),file=f)
        for t,s,stay,h,b,p in routes:
            print(t,s,stay,h,b,len(p),file=f)
            np.savetxt(f,p,fmt='%.2f')
