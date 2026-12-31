// Audit the v7/OSM flags against the actual generated roads, with no mutation.
// The Worker does not preserve OSM way IDs. Compare per building, not per way.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {inspect} from './road.mjs';
import {groundRoad,profile,classify} from './road.js';

const doc='docs/building-evidence/',work='work/evidence/';
const read=path=>readFileSync(path,'utf8');
const rows=path=>read(path).trim().split('\n').filter(Boolean).map(JSON.parse);
const hash=path=>createHash('sha256').update(readFileSync(path)).digest('hex');
const tiles=JSON.parse(read(work+'tiles.json'));
for(const [key,file] of [['osm','osm_z14'],['buildings','buildings_z14']]){
  assert.equal(hash(work+file+'.pmtiles'),tiles[key][1],'Tile changed: '+key);
}
const hold=rows(doc+'wall-road-hold.jsonl');
const audit=new Map();
for(const file of readdirSync(doc).filter(k=>/^hills-\d+\.jsonl$/.test(k))){
  for(const r of rows(doc+file)){
    assert(!audit.has(r.site.name));
    audit.set(r.site.name,r);
  }
}
const draw=process.argv.includes('--maps');
const arg=process.argv.slice(2).find(s=>s!=='--maps');
const sketches=[];
const selection=arg?arg.split(','):
  [...audit].filter(([,r])=>r.walls.length).map(([key])=>key).sort();
assert.equal(selection.length,new Set(selection).size);
const output=[];
for(const key of selection){
  const review=audit.get(key);
  assert(review && !review.landmark,'Unreviewed frame '+key);
  const path=work+'road-pack/'+key;
  const packHash=hash(path+'.json');
  assert.equal(packHash,read(path+'.sha256'),'Stale generated streets');
  const pack=JSON.parse(read(path+'.json'));
  assert.equal(pack.frameTag,review.tag);
  const geometry=draw?new Map():null;
  const actual=await inspect(review,true,geometry);
  const expected=hold.filter(r=>r.frame===key);
  const basic=actual.map(r=>({...r,crossings:r.crossings.map(({feature,kind,length_m})=>({feature,kind,length_m}))}));
  assert.deepEqual(basic,expected,'Rerun road.mjs first for '+key);
  const byId=new Map(actual.map(r=>[r.id,r]));
  for(const w of review.walls){
    const target=pack.buildings.filter(b=>b.id===w.id && b.src===w.src);
    const source=byId.get(w.id);
    const gen=[],lines=[];
    if(target.length===1){
      for(const {pts,c,b,layer} of pack.roads){
        if(b || !groundRoad({highway:c,layer}))continue;
        const hit=profile(pts,target[0].rings);
        if(hit){gen.push({kind:c,...hit});if(draw)lines.push(pts);}
      }
    }
    const raw=source?.reason==='unmatched'?'unknown':classify(source?.crossings??[]);
    const model=target.length===1?classify(gen):'unknown';

    const match=raw==='unknown'||model==='unknown'?'unknown':
      raw==='none' && model==='none'?'clear':raw==='none'?'pack-only':
      model==='none'?'source-only':model===raw?'same-class':'different-class';
    if(draw && match!=='clear'){
      const ref=geometry.get(w.id);
      sketches.push({key,bid:w.bid,id:w.id,match,raw,model,
        tile:ref && {rings:ref.rings,lines:[...ref.lines.values()]},
        pack:target.length===1?{rings:target[0].rings,lines}:null});
    }
    output.push({frame:key,place:review.site.title,id:w.id,bid:w.bid,src:w.src,
      at:w.at.map(n=>+n.toFixed(7)),nameOfPoint:'wall-test',roadDate:pack.date,
      frameTag:review.tag,packHash,raw,model,match,source:source?.crossings??[],generated:gen,
      confidence:match==='unknown'?'unknown':'confirmed',scope:'2d-only',action:match==='clear'?'review-only':'hold'});
  }
}
// Full paths are local diagnostics only. Never include them in the ledger.
if(draw)writeFileSync(work+'road-sketches.json',JSON.stringify(sketches));
for(const r of output)console.log(JSON.stringify(r));
