// 僅測本機 Vite 的靜態資產與 PMTiles Range。絕不向正式站或第三方發送負載。
import assert from 'node:assert/strict';
import { PMTiles } from 'pmtiles';
import sources from '../../web/data-sources.json' with { type: 'json' };

const origin = 'http://127.0.0.1:4402';
const sites = [[121.543,25.033],[120.646,24.164],[120.393,23.712],[120.12068,23.0231],[121.212,23.097]];
async function visit(i) {
  const start = performance.now();
  const [lon,lat] = sites[i % sites.length];
  const x = Math.floor((lon+180)/360*16384);
  const y = Math.floor((1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)*8192);
  const html = await fetch(origin+'/web/viewer.html',{redirect:'error'});
  assert.equal(html.status,200);
  assert.ok((await html.text()).includes('farmChk'));
  let ranges = 0, bytes = 0;
  for (const key of ['buildings','osm','canopy','poi']) {
    const url = origin + '/local-data/' + sources.files[key];
    const pm = new PMTiles({
      getKey:()=>url,
      async getBytes(offset,length) {
        const response = await fetch(url,{headers:{Range:`bytes=${offset}-${offset+length-1}`},redirect:'error'});
        assert.equal(response.status,206);
        const data = await response.arrayBuffer();
        assert.equal(data.byteLength,length);
        ranges++;
        bytes+=length;
        return {data};
      },
    });
    const tile = await pm.getZxy(14,x,y);
    if (key==='buildings' || key==='osm') assert.ok(tile?.data.byteLength>0);
  }
  return {ms:Math.round(performance.now()-start),ranges,bytes};
}
for (const users of [10,50,100]) {
  const results = await Promise.all(Array.from({length:users},(_,i)=>visit(i)));
  results.sort((a,b)=>a.ms-b.ms);
  console.log({users,p95_ms:results[Math.ceil(users*.95)-1].ms,ranges:results.reduce((s,r)=>s+r.ranges,0),
    MiB:Math.round(results.reduce((s,r)=>s+r.bytes,0)/1048576)});
}
