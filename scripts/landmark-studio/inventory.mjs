// Audit the live registries rather than counting text matches in the model sources.
import {readFileSync,writeFileSync} from 'node:fs';
import {locations} from '../../web/places/index.js';
import {newPlaces} from '../../web/places/catalog.js';
import {sites} from '../../web/places/landmarks.js';
import {revised} from '../../web/places/revised.js';
import {heritage} from '../../web/places/heritage.js';
const json=name=>JSON.parse(readFileSync('web/'+name+'.json'));
const labels=json('places/labels'),halls=json('places/halls'),traditional=json('landmarks');
const list=['# 現有入口逐項盤點','','此表按入口列出，同一地點可能有多個 ID，不能加總為不重複的建物數。','',
  '|來源|ID|名稱|位置或說明|','|---|---|---|---|'];
function add(layer,id,name,extra){ list.push('|'+[layer,id,name,extra].join('|')+'|'); }
for(const [id,center] of Object.entries(locations)){
  const entry=newPlaces[id];
  if(!entry && id!=='port' && !sites[id])throw Error(id);
  const source=entry?.kind || (heritage[id]?'heritage':revised[id]?'revised':id==='smelter'?'smelter':id==='port'?'port':'landmarks.js');
  add(source,id,entry?.name||labels[id]||'高雄港',center.join(', ')+(halls[id]?' · '+halls[id].halls.length+' 棟':''));
}
for(const key of ['landmarks','bridges'])for(const r of traditional[key])
  add('landmarks.json / '+key,r.id,r.name,r.where||r.kind);
for(const t of json('settlements/index'))add('settlements',t.id,t.title,t.view.slice(0,2).join(', '));
for(const [x,y,name] of json('gen/coastal-sites').lighthouses)add('coastal','通用塔位',name,[x,y].join(', '));
writeFileSync('docs/landmark-studio/ENTRIES.md',list.join('\n')+'\n');
