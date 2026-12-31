// Produce labelled contact sheets directly from the viewer JPEGs.
import {launchCloud} from './cloud.mjs';
import fs from 'node:fs';
import path from 'node:path';

const source=process.argv[2] || 'work/exhibit/prints';
const out=path.dirname(source);
const browser=await launchCloud();
try {
  const page=await browser.newPage({viewport:{width:1512,height:600}});
  const plate=async (key,title,entries)=>{
    const cells=entries.map(([id,mode])=>{
      const info=JSON.parse(fs.readFileSync(path.join(source,id+'.json'),'utf8'))[mode];
      const img=fs.readFileSync(path.join(source,id+'-'+mode+'.jpg')).toString('base64');
      const caption=info.edition || (mode==='before'?'原景':mode==='whole'?'全景':'近景');
      const label=info.edition ? info.title+'　'+caption : info.title+'　'+caption+'　'+info.time.slice(-5);
      return '<figure><img src="data:image/jpeg;base64,'+img+'"><figcaption>'+label+'</figcaption></figure>';
    });
    await page.setContent(`<!doctype html><html lang="zh-Hant"><meta charset="utf-8">
      <style>body{background:#f8f6ef;color:#213f37;margin:0;padding:38px;font-family:serif}
      header{display:flex;align-items:baseline;justify-content:space-between;letter-spacing:.12em;font-size:33px;margin-bottom:24px}
      small{font:18px sans-serif;letter-spacing:.15em}main{display:grid;grid-template-columns:repeat(3,1fr);gap:20px}
      figure{margin:0}img{display:block;width:100%}figcaption{padding-top:12px;letter-spacing:.09em;font-size:23px}
      footer{border-top:1px solid #c9c9ba;margin-top:25px;padding-top:17px;color:#54625d;font-size:16px}
      </style><header>${title}<small>某處　SOMEWHERE　／　2026.10.17</small></header>
      <main>${cells.join('')}</main>
      <footer>內政部 20 m DTM　·　Overture　·　GBA　·　Meta × WRI　·　© OpenStreetMap contributors (ODbL)　／　模擬日照與藝術化地景</footer></html>`);
    await page.evaluate(()=>Promise.all([...document.images].map(i=>i.decode())));
    await page.screenshot({path:path.join(out,key+'.jpg'),quality:95,fullPage:true});
  };
  await plate('P7','07　光落在島上',[['xinyi','whole'],['jiufen','detail'],['chishang','detail'],['harbor','whole'],['pinglin','detail'],['lanyu','whole']]);
  await plate('P8','08　坪林的十四層地形',['contour','wood','acrylic','strata','float','puzzle'].map(mode=>['pinglin',mode]));
  await plate('P7-comparison','正午原景　／　自動全景　／　走近取景',
    ['xinyi','jiufen','chishang','tainan','harbor','lanyu','pinglin'].flatMap(id=>['before','whole','detail'].map(mode=>[id,mode])));
} finally {await browser.close();}
