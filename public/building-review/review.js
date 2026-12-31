'use strict';
const hills = [
  { id:'f335', city:'臺北市', name:'指南宮周邊', middle:'街屋', value:'24.3', unit:'公分', fact:'牆角與坡面的模型間隙',
    notes:['從彎路往下看，幾棟樓沿著山坡排成一列。兩版保留相同的屋脊線，變動集中在坡面和牆底。','先看紅磚樓的右下角。平直的牆底遇上斜坡，靠低處的一端會露出縫隙。切到牆腳，看看它怎麼接回草坡。','看牆角下方的深色三角形。把分隔線往左拉，牆面會順著坡度往下補齊。坡面仍遮住部分低窗，還需要現地資料確認。'] },
  { id:'f175', city:'臺北市', name:'萬芳醫院站周邊', middle:'俯視', value:'1.61', unit:'公尺', fact:'牆角與坡面的模型間隙',
    notes:['從高處看，藍色屋頂下方的長牆被屋簷擋住了。切到牆腳，能看到這棟樓的底部間隙。','屋頂邊線、設備和道路都沒有移動。調整的是建物下方的坡面和牆腳，這個角度很難看出差別。','留意畫面中央的轉角。原本懸在坡面上方的磚牆，往下延伸後接住了地面。這裡沒有改動屋頂的高度。'] },
  { id:'f008', city:'高雄市', name:'壽山園區', middle:'近景', value:'18.8', unit:'公分', fact:'坡面細化後、牆底延伸前的間隙',
    notes:['沿著林間的淺色長屋看向前院。從這個距離看，樹木和屋頂幾乎重合。把鏡頭靠近，才看得出坡度的影響。','看前院這棵樹後面的長牆。淺色牆和磚砌基座之間的界線不變，接觸草地的那一排磚卻多露出了一點。','把分隔線左右移動，對照最下面一排磚。補回坡面起伏後，牆腳也跟著延伸，消除了牆下的細縫。'] },
  { id:'f105', city:'新北市', name:'金山遊憩區', middle:'俯視', last:'彎道', value:'167', unit:'個頂點', fact:'從原始高程網格補回的地形細節',
    notes:['沿著山路看，屋子之間留著大小不一的空地。這一處只補回地形細節，沒有延長牆腳。','比較道路兩旁的明暗變化。坡面重新細分，樹和街屋的位置保持不變。','觀察彎道內側與路肩相接的草坡。這裡沒有足夠證據調整建物，保留原本的牆底和道路。'] },
  { id:'f124', city:'新北市', name:'坪林・山坡長屋', middle:'近景', value:'88.8', unit:'公分', fact:'原模型牆底到坡面的最大間隙',
    notes:['看畫面上方的白色長屋。左側的磚紅色長條和前排房屋都留在原位，改動集中在長屋的下坡側。','看前排屋頂左邊露出的一段磚牆。原本的牆腳截成一直線，調整後可以看見更多深色磚塊。','拉動分隔線，留意磚牆正下方露出的草坡。補長牆腳後，坡面和牆相接的地方形成一個淺淺的折角。'] },
  { id:'f158', city:'苗栗縣', name:'獅頭山・林間彎道', middle:'近景', value:'78.3', unit:'公分', fact:'原模型牆底到坡面的最大間隙',
    notes:['沿著林間彎道找到白色長樓。請看靠馬路的那一側。後方的紅屋頂與兩側樹林可用來比對位置。','看兩棵樹之間那段暗色牆面。原本的水平下緣和起伏的草坡之間有一條細縫，屋簷和窗台沒有移動。','將滑桿拉到中央，看看牆底的直線如何接上兩側不同的坡度。數字是這棟模型的間隙，實地有沒有擋土牆仍待確認。'] }
];
let cases=hills,placeButtons=[];
const el=id=>document.getElementById(id);
const ratio=el('ratio'),stage=el('stage'),modes=[...el('modes').children],views=[...el('views').children];
const src=(item,view,mode)=>(item.roof?'roofs/':'')+item.id+'-'+view+'-'+mode+'.webp';
function chapter(roofs){
  cases=roofs?roofCases:hills;
  const title=roofs?'屋頂多出來的那一角':'房子怎麼站在山坡上？';
  document.querySelector('h1').textContent=title;
  document.title=title+' · 某處';
  [...el('chapters').children].forEach((a,i)=>a.setAttribute('aria-current',String(i===Number(roofs))));
  el('places').replaceChildren();
  el('places').classList.toggle('roofs',roofs);
  placeButtons=cases.map((item,i)=>{
    const button=document.createElement('button'),thumb=new Image();
    thumb.src='thumbs/'+item.id+'.webp';
    thumb.alt='';
    thumb.loading='lazy';
    button.append(thumb,item.name);
    button.onclick=()=>{
      go(i,0);
      if(el('stage').getBoundingClientRect().top<0)el('stage').scrollIntoView();
    };
    el('places').append(button);
    return button;
  });
}
const steps=[100,50,0];
function split(value){
  ratio.value=value;
  ratio.setAttribute('aria-valuetext','調整前 '+value+'%，調整後 '+(100-value)+'%');
  stage.style.setProperty('--split',value+'%');
  el('divider').hidden=value===0||value===100;
  stage.querySelector('.tag').hidden=value<20;
  stage.querySelector('.right').hidden=value>80;
  modes.forEach((button,i)=>button.setAttribute('aria-pressed',String(i===(value===100?0:value===0?2:1))));
}
ratio.oninput=()=>split(ratio.valueAsNumber);
modes.forEach((button,i)=>button.onclick=()=>split(steps[i]));
function go(index,view){
  location.hash=cases[(index+cases.length)%cases.length].id+'/'+view;
}
let sequence=0;
async function show(){
  if(location.hash==='#credits'){
    el('credits').open=true;
    if(placeButtons.length)return;
  }
  const ticket=++sequence;
  const [key,v]=location.hash.slice(1).split('/');
  const roofs=roofCases.some(s=>s.id===key);
  if(!placeButtons.length || roofs!==(cases===roofCases))chapter(roofs);
  const index=Math.max(0,cases.findIndex(s=>s.id===key));
  const item=cases[index],view=/^[012]$/.test(v)?Number(v):1;
  stage.setAttribute('aria-busy','true');
  el('status').textContent='載入同一鏡位的兩張模型圖…';
  el('status').hidden=false;
  el('pair').replaceChildren();
  split(46);
  el('title').textContent=item.name;
  el('count').textContent='0'+(index+1)+' / 0'+cases.length;
  const touch=Math.min(screen.width,screen.height)<900 &&
    (matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent));
  el('live').hidden=!roofs || touch;
  el('desktop').hidden=!roofs || !touch;
  if(roofs)el('live').href='live/#'+key;
  el('region').textContent=item.city;
  el('observation').textContent=item.notes[view];
  el('measure').textContent=item.value;
  el('unit').textContent=item.unit;
  el('context').textContent=item.fact;
  el('prev').onclick=()=>go(index-1,0);
  el('next').onclick=()=>go(index+1,0);
  placeButtons.forEach((b,i)=>b.setAttribute('aria-current',String(i===index)));
  views.forEach((b,i)=>{
    b.textContent=['斜視',item.middle,item.last||'牆腳'][i];
    b.setAttribute('aria-pressed',String(i===view));
    b.onclick=()=>go(index,i);
  });
  const pair=['after','before'].map(mode=>{
    const image=new Image();
    image.alt=item.name+'・'+views[view].textContent+'・'+(mode==='before'?'調整前':'調整後');
    image.src=src(item,view,mode);
    return image;
  });
  try {
    await Promise.all(pair.map(img=>img.decode()));
    if(ticket!==sequence)return;
    el('pair').replaceChildren(...pair);
    el('status').hidden=true;
  } catch {
    if(ticket===sequence)el('status').textContent='圖片讀取失敗，請重新整理。';
  } finally {
    if(ticket===sequence)stage.setAttribute('aria-busy','false');
  }
}
window.addEventListener('hashchange',show);
show();
