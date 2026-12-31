import './layout-study.css';

// Local comparison only. Move the live controls once, never clone their state.
const $=id=>document.getElementById(id);
const tools=[
  ['style','風格','主題與建物顏色','M12 3 3 8l9 5 9-5-9-5ZM3 12l9 5 9-5M3 16l9 5 9-5'],
  ['light','光影','時間與天氣','M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0'],
  ['world','世界','交通與地景','M2 20h20M4 20V9h5v11M9 9V4l7-2v18m0-9h4v9M12 7v1m0 3v1m0 3v1'],
  ['lens','攝影','構圖與景深','M3 7h5l2-3h4l2 3h5v13H3ZM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0'],
  ['film','電影','運鏡與城市生長','M3 9h18v11H3ZM3 9l-1-4 18-3 1 4-18 3ZM7 5l3 3m3-4 3 3m-6 5 5 2.5-5 2.5Z'],
  ['spark','奇景','煙火、天燈與星空','M11 5v3m0 8v4M3 12h4m8 0h3M5 6l3 3m6 6 3 3M5 18l3-3m6-6 2-2m3-5v4m-2-2h4'],
  ['save','匯出','海報與模型','M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5'],
  ['prefs','設定','畫質與資料來源','M3 6h4m4 0h10M3 12h10m4 0h4M3 18h4m4 0h10M7 4h4v4H7zM13 10h4v4h-4zM7 16h4v4H7z']
];
const icon=path=>`<svg aria-hidden="true" viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;
const grid=icon('M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z');
const close=icon('M6 6l12 12M6 18 18 6');
export function mountStudy(initial,shift) {
  const dock=$('dock'),bar=$('bar'), mobile=matchMedia('(max-width:700px)');
  const host=window.frameElement ? window.parent : window;
  const body=document.body;
  let current='', opener;
  window.__ui.setStage(3);
  dock.insertAdjacentHTML('beforeend',`
    <nav id="compare" class="glass" aria-label="介面比較">
      ${['側列','隨手','沉浸'].map((s,i)=>`<button data-layout="${'abc'[i]}"><b>${'ABC'[i]}</b> ${s}</button>`).join('')}
    </nav>
    <nav id="rail" aria-label="工具" class="glass"></nav>
    <div id="watch" class="glass">
      <button id="runCity"></button>
      <button data-open="light" aria-label="光影">${icon(tools[1][3])}<span id="watchTime"></span></button>
      <input id="scrubSun" type="range" min="0" max="1" step=".005" aria-label="調整日照時間">
      <button data-open="style" aria-label="風格">${icon(tools[0][3])}</button>
      <button data-open="menu">${grid} 工具</button>
    </div>
    <button id="create" data-open="menu">${icon('M12 3v18M3 12h18')}創作</button>
  `);
  const toolButton=([id,label,hint,path])=>`<button data-open="${id}" aria-label="${label}" title="${label} · ${hint}">${icon(path)}<span>${label}<small>${hint}</small></span></button>`;
  $('rail').innerHTML=tools.map(toolButton).join('')+`<button data-open="menu" aria-label="更多工具">${grid}<span>更多</span></button>`;
  const panel=document.createElement('section');
  panel.id='toolPanel';
  panel.className='glass';
  panel.setAttribute('aria-labelledby','toolName');
  panel.innerHTML=`<header><button id="backTools" aria-label="所有工具">${grid}</button><h2 id="toolName"></h2><button id="foldTools" aria-expanded="true" title="收小面板">收小</button><button id="closeTools" aria-label="收起工具">${close}</button></header>
    <div id="toolGrid">${tools.map(toolButton).join('')}</div>`;
  dock.append(panel);
  panel.append(bar);
  bar.classList.remove('glass');
  const groups={
    style:[$('quickLook'),$('themePanel'),$('reviewRow')],
    light:[$('timeRow'),$('weatherPicker').closest('.grp')],
    world:[$('transportPanel'),$('streetPanel'),$('naturePanel'),$('displayPanel')],
    lens:[$('artPanel'),$('composition'),$('askShot'),$('ownView'),$('shotReason'),$('focusPicker').closest('.grp'),$('studioPanel'),$('xinyiViews'),bar.querySelector('.cam-foot')],
    film:[$('direction')],
    spark:[$('fireOn').closest('label'),$('fireworksPanel')],
    save:[$('exportPanel')],
    prefs:[$('qualityPanel'),$('label').querySelector('details')]
  };
  for (const [id,nodes] of Object.entries(groups)) {
    const box=document.createElement('div');
    box.dataset.group=id;
    box.append(...nodes);
    bar.append(box);
    if(id!=='world') for(const d of box.querySelectorAll('details.drawer')) d.open=true;
  }
  if (!$('naturePanel').open) $('transportPanel').open=true;
  function show(key) {
    if (current==='spark' && key!=='spark' && $('fireOn').checked) $('fireOn').click();
    current=key;
    panel.classList.remove('compact');
    $('foldTools').hidden=!key || key==='menu';
    $('foldTools').textContent='收小';
    $('foldTools').setAttribute('aria-expanded','true');
    if (key==='spark' && !$('fireOn').checked) $('fireOn').click();
    dock.dataset.active=key;
    panel.hidden=!key;
    $('toolGrid').hidden=key!=='menu';
    $('backTools').hidden=key==='menu';
    bar.hidden=key==='menu'||!key;
    $('toolName').textContent=tools.find(t=>t[0]===key)?.[1] || '創作工具';
    for(const el of bar.children) el.classList.toggle('shown',el.dataset.group===key);
    for(const b of dock.querySelectorAll('[data-open]')) {
      b.setAttribute('aria-expanded',String(!!key && (key===b.dataset.open || (b.id==='create'))));
    }
    bar.scrollTop=0;
    fitPanel();
  }
  function select(value) {
    if (body.dataset.study && body.dataset.study!==value) shift(0,0);
    body.dataset.study=value;
    const url=new URL(host.location.href);
    url.searchParams.set('ui',value);
    host.history.replaceState(host.history.state,'',url);
    for(const b of $('compare').children) b.setAttribute('aria-pressed',String(b.dataset.layout===value));
    show('');
  }
  function dismiss() {
    show('');
    if(opener?.getClientRects().length) opener.focus({preventScroll:true});
  }
  $('closeTools').onclick=dismiss;
  $('foldTools').onclick=()=>{
    const compact=panel.classList.toggle('compact');
    $('foldTools').textContent=compact?'展開':'收小';
    $('foldTools').setAttribute('aria-expanded',String(!compact));
  };
  $('backTools').onclick=()=>{
    show('menu');
    $('toolGrid').firstElementChild.focus({preventScroll:true});
  };
  dock.addEventListener('click',e=>{
    const b=e.target.closest('[data-layout],[data-open]');
    if (!b) return;
    if (b.dataset.layout) return select(b.dataset.layout);
    if (!panel.contains(b)) opener=body.dataset.study==='c' ? $('create') : b;
    const target=b.dataset.open;
    if (current===target || (current && b.id==='create')) return dismiss();
    show(target);
    if(!e.detail) $('closeTools').focus({preventScroll:true});
  });
  addEventListener('keydown',e=>{if(e.key==='Escape' && current) dismiss();});
  mobile.addEventListener('change',()=>show(''));
  $('scrubSun').oninput=e=>{
    $('time').value=e.target.value;
    $('time').dispatchEvent(new Event('input',{bubbles:true}));
  };
  $('runCity').onclick=()=>$('filmPlay').click();
  function refresh() {
    const playing=$('filmPlay').textContent==='暫停';
    if ($('runCity').dataset.playing!==String(playing)) {
      $('runCity').dataset.playing=String(playing);
      $('runCity').innerHTML=icon(playing?'M8 5v14m8-14v14':'M6 4l13 8-13 8Z');
      $('runCity').setAttribute('aria-label',playing?'暫停城市':'播放城市');
    }
    $('watchTime').textContent=$('timeLabel').textContent;
    for (const prop of ['max','step','value']) $('scrubSun')[prop]=$('time')[prop];
  }
  const observer=new MutationObserver(refresh);
  for (const node of [$('timeLabel'),$('filmPlay')]) observer.observe(node,{childList:true});
  refresh();
  function fitPanel() {
    if (body.dataset.study==='b') return;
    const rect=panel.getBoundingClientRect();
    if (!current || body.classList.contains('clean')) return shift(0,0);
    if (mobile.matches) {
      const lift=Math.min(innerHeight*.25,Math.max(0,(innerHeight-rect.top-80)/2));
      shift(0,Math.round(lift));
    } else {
      const left=rect.left<innerWidth/2;
      const margin=left ? rect.right : innerWidth-rect.left;
      shift(Math.round((left?-1:1)*margin*.45),0);
    }
  }
  new ResizeObserver(fitPanel).observe(panel);
  addEventListener('resize',fitPanel);
  if(initial==='b' && !new URLSearchParams(host.location.search).has('compare')) {
    $('compare').hidden=true;
    body.classList.add('cinema');
  }
  select(initial);
  return show;
}
