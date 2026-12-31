"""Build a local, offline review index in each verified archive."""
import json
from zipfile import ZipFile,ZIP_DEFLATED
from capture import WORK


def publish(name):
    root=WORK/name
    rows=[]
    obs=json.loads((root/'observations.json').read_text())
    for p in map(json.loads,(root/'progress.jsonl').read_text().splitlines()):
        for item in p['results']:
            key=p['frame']+'-'+str(item['original'])
            if item['status']=='held':
                continue
            rows.append(dict(key=key,site=p['site'],**item,review=obs[key]))
    title='加蓋收邊複驗' if name=='finish' else '逐框屋面校正'
    page=TEMPLATE.replace('TITLE',title).replace('CASES',json.dumps(rows,ensure_ascii=False).replace('<','\\u003c'))
    (root/'index.html').write_text(page)
    with ZipFile(root.with_suffix('.zip'),'a',ZIP_DEFLATED) as z:
        if 'index.html' in z.namelist():
            if z.read('index.html')!=page.encode():
                raise ValueError('Recreate ZIP with review.py --package')
        else:
            z.writestr('index.html',page)


TEMPLATE="""<!doctype html>
<html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>臺灣建築 · TITLE</title>
<style>
body{margin:auto;max-width:960px;background:#f7f5ef;color:#193739;font:16px/1.55 system-ui;padding:16px}
header,nav{display:flex;align-items:center;flex-wrap:wrap;gap:8px}
h1{font-size:24px;margin:0 auto 0 0}h2{font-size:19px;margin-bottom:0}
nav{position:sticky;top:0;background:#f7f5ef;padding:12px 0;border-bottom:1px solid #b0bab8}
button,select,input{font:inherit;max-width:100%;padding:6px;border:1px solid #9aa7a2;background:white;color:inherit;border-radius:4px}
button{cursor:pointer}input{width:9em}select{flex:1;min-width:12em}
p{margin:.5em 0}article{display:grid;grid-template-columns:1fr 1fr;gap:3px}img{width:100%;display:block}
b{color:#a03825}small{color:#4b6461}strong{display:block;margin-top:14px}
</style>
<header><h1>TITLE</h1><small>隔離建物層　WebGL　左前 / 右後</small></header>
<nav><input placeholder="框號、地名、ID" aria-label="搜尋"><select aria-label="選擇建物"></select>
<button id="prev">上一筆</button><button id="next">下一筆</button></nav>
<main></main>
<footer><small>內部模型核對用 · 程序推估 · 非實測 · 本機影像與混合圖資請勿另行發布</small></footer>
<script>
const rows=CASES;
const main=document.querySelector('main'),select=document.querySelector('select'),q=document.querySelector('input');
function add(parent,tag,text){
  const node=document.createElement(tag);
  if(text) node.textContent=text;
  parent.append(node);
  return node;
}
function draw(){
  main.replaceChildren();
  const row=rows.find(r=>r.key===select.value);
  if(!row){add(main,'p','找不到符合的建物');return}
  const r=row.review;
  add(main,'h2',row.key+'　'+row.site);
  add(main,'small','母棟 '+row.id+'　·　合批索引 '+row.index+'　·　'+r.date);
  if(row.status!=='reviewed')add(main,'b','　暫緩套用');
  if(r.note)add(main,'p',r.note);
  const [frame,i]=row.key.split('-');
  for(const [v,label] of Object.entries({top:'俯視',detail:'特寫',angle:'斜視',far:'遠景'})){
    if(!(v in row.pixels))continue;
    add(main,'strong',label+'　'+(r[v]||'')+'　·　'+row.pixels[v]+' px');
    const pair=add(main,'article');
    for(const mode of ['before','after']){
      const path=frame+'/'+i+'-'+v+'-'+mode+'.png';
      const a=add(pair,'a');a.href=path;a.target='_blank';
      const img=add(a,'img');img.src=path;img.alt=row.key+' '+v+' '+mode;
    }
  }
  location.hash=row.key;
}
function filter(){
  const old=location.hash.slice(1);
  select.replaceChildren();
  for(const row of rows){
    if((row.key+row.site+row.id).includes(q.value.trim())) select.add(new Option(row.key+' '+row.site,row.key));
  }
  if([...select.options].some(o=>o.value===old))select.value=old;
  draw();
}
function move(n){
  const len=select.length;if(!len)return;
  select.selectedIndex=(select.selectedIndex+n+len)%len;
  draw();
}
document.querySelector('#prev').onclick=()=>move(-1);
document.querySelector('#next').onclick=()=>move(1);
select.onchange=draw;q.oninput=filter;filter();
</script></html>"""

if __name__=='__main__':
    for stage in ['cohort','finish']:
        publish(stage)
