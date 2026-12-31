// Reproduce roads that only intersect in the generated pack. Require a unique
// point-for-point reconstruction before attributing an effect to a stage.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {clipLine,lineLength,round,simplifyLine,tmerc} from '../../../web/gen/geom.js';
import {source} from '../review/tiles.mjs';
import {features,inspect} from './road.mjs';
import {groundRoad,profile} from './road.js';

const read=path=>readFileSync(path,'utf8');
const rows=path=>read(path).trim().split('\n').filter(Boolean).map(JSON.parse);
const doc='docs/building-evidence/',work='work/evidence/';
const tiles=JSON.parse(read(work+'tiles.json'));
for(const [key,stem] of [['osm','osm_z14'],['buildings','buildings_z14']]){
  const digest=createHash('sha256').update(readFileSync(work+stem+'.pmtiles')).digest('hex');
  assert.equal(digest,tiles[key][1],'Changed tiles '+key);
}
const osm=source(work+'osm_z14.pmtiles');
const selected=rows(doc+'road-review.jsonl').filter(r=>r.match==='pack-only');
for(const key of new Set(selected.map(r=>r.frame))){
  const raw=read(work+'road-pack/'+key+'.json');
  const hash=createHash('sha256').update(raw).digest('hex');
  const pack=JSON.parse(raw);
  const {center:{lon,lat},size}=pack;
  const site={lon,lat,size_m:size,name:key},P=tmerc(lon,lat);
  const walls=selected.filter(r=>r.frame===key);
  const footprints=new Map();
  assert.deepEqual(await inspect({site,walls},true,footprints),[]);
  const paths=new Map();
  for await(const {f,geometry} of features('roads',osm,P,size/2+100)){
    if(!groundRoad(f.properties))continue;
    const g=geometry();
    for(const line of g.type==='LineString'?[g.coordinates]:g.coordinates){
      for(const clipped of clipLine(line.map(p=>P.fwd(...p)),size/2)){
        if(lineLength(clipped)<1)continue;
        const simplified=simplifyLine(clipped,.5);
        const rounded=simplified.map(([x,y])=>[round(x),round(y)]);
        const code=JSON.stringify([f.properties.highway,rounded]);
        if(!paths.has(code))paths.set(code,new Map());
        paths.get(code).set(JSON.stringify([f.id,clipped]),{feature:f.id,clipped,simplified,rounded});
      }
    }
  }
  for(const r of walls){
    assert.equal(r.packHash,hash);
    const matches=pack.buildings.filter(b=>b.id===r.id && b.src===r.src);
    assert.equal(matches.length,1);
    const rings=matches[0].rings;
    const hits=pack.roads.filter(t=>!t.b&&groundRoad({highway:t.c,layer:t.layer})&&profile(t.pts,rings));
    assert.equal(hits.length,r.generated.length);
    for(const hit of hits){
      const candidates=paths.get(JSON.stringify([hit.c,hit.pts]));
      const row={frame:key,id:r.id,bid:r.bid,packHash:hash,kind:hit.c,action:'hold',
        candidates:candidates?.size??0};
      if(candidates?.size===1){
        const [{feature,clipped,simplified,rounded}]=candidates.values();
        const lengths=polygon=>[clipped,simplified,rounded].map(line=>profile(line,polygon)?.length_m??null);
        Object.assign(row,{feature,vertices:[clipped.length,simplified.length],
          tileFootprint:lengths(footprints.get(r.id).rings),generatedFootprint:lengths(rings)});
      }else row.length_m=profile(hit.pts,rings).length_m;
      console.log(JSON.stringify(row));
    }
  }
}
