import {acts,seconds,createStage} from './kinetic.js';

// 載入同一播放器。檢視器提供當前選區，離線試映提供隨檔的地景包。
export function mountPlayer(host,{places,load,exit}){
  const root=host.attachShadow({mode:'open'});
  root.innerHTML=`<style>
    :host{display:block;width:100%;height:100%;color:#193a38;background:#f7f4ec;font:14px/1.5 system-ui,sans-serif}
    *{box-sizing:border-box}
    main{height:100%;display:grid;grid-template-rows:auto 1fr auto auto;overflow:auto}
    button,select{border:1px solid #b6bcb1;background:none;border-radius:5px;color:inherit;cursor:pointer;min-height:38px;padding:6px 13px;font:inherit}
    button:hover,select:hover{background:#dfebe2}
    button[aria-pressed=true],#play{color:#faf8ef;background:#1e4841;border-color:#1e4841}
    button:focus-visible,select:focus-visible,input:focus-visible{outline:2px solid #bd542e;outline-offset:2px}
    header,nav,footer{display:flex;align-items:center;justify-content:center;gap:10px;padding:14px 3%}
    header{justify-content:space-between}
    h1{margin:0;font:500 clamp(18px,2.3vw,27px) serif;letter-spacing:.13em}
    small{font:11px/1.5 system-ui,sans-serif;letter-spacing:.14em;color:#57736c}
    header select{margin-left:auto;max-width:38%}
    select:disabled{opacity:1;border-color:transparent;appearance:none}
    section{overflow:hidden;position:relative;min-height:190px;background:#dfdbcf}
    #stage,canvas{display:block;width:100%;height:100%;touch-action:none}
    canvas{cursor:grab}canvas:active{cursor:grabbing}
    #status{position:absolute;inset:0;display:grid;place-items:center;background:#efebe1e8;z-index:2}
    #status:empty{display:none}
    #hint{position:absolute;bottom:14px;right:3%;pointer-events:none;letter-spacing:.08em;font-size:12px;background:#f6f0dfb3;padding:4px 9px;border-radius:4px}
    nav{gap:6px;padding-bottom:3px}nav button{white-space:nowrap;letter-spacing:.05em}
    nav span{font:11px monospace;margin-right:9px;opacity:.75}
    footer{padding:10px 3% 16px}
    footer input{flex:1;min-width:45px;max-width:680px;accent-color:#ad5c37;cursor:pointer}
    output{font:13px monospace;white-space:nowrap}
    #play{min-width:64px}
    [hidden]{display:none!important}
    @media(max-width:830px){
      nav{display:grid; grid-template-columns:repeat(3,1fr)}
      header small,#hint,output{display:none}
      button,select{font-size:13px;padding:5px 8px}header{padding:10px 12px}
      nav span{margin-right:5px;font-size:10px}footer{gap:6px}#play{min-width:48px}
    }
    @media(max-width:415px){nav span{display:none}h1{font-size:16px}header{gap:4px}#save{display:none}}
    @media(max-height:520px){nav{display:flex;flex-wrap:wrap;gap:4px}nav span,#hint,header small{display:none}header,nav,footer{padding:5px}button,select{min-height:30px}}
  </style>
  <main>
    <header><h1>紙上城市　<small>某處　／　SOMEWHERE　09</small></h1>
      <select id="site" aria-label="切換地景"></select><button id="exit">返回</button>
    </header>
    <section><div id="stage"></div><div id="hint">拖曳旋轉視角</div><div id="status" role="status"></div></section>
    <nav aria-label="動畫段落"></nav>
    <footer>
      <button id="play">播放</button><button id="again">重播</button>
      <input type="range" aria-label="動畫進度" min="0" max="1000" step="1" value="0">
      <output></output><button id="repeat" aria-pressed="false">循環</button>
      <button id="save">存圖</button>
    </footer>
  </main>`;
  const $=q=>root.querySelector(q);
  const picker=$('#site'), slider=$('input'), status=$('#status'), mount=$('#stage');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  let stage, canvas, playing=false, frame=0, t=0, act=0, az=318, tilt=32, last, generation=0, drag;
  function draw(){
    if(!stage)return;
    stage.render(acts[act][0],t,az,tilt);
    slider.value=Math.round(1000*t);
    $('output').textContent=(seconds*t).toFixed(1)+' / '+seconds+' s';
  }
  function tick(now){
    if(!playing)return;
    if(last!=null)t+=Math.min(250,now-last)/(seconds*1000);
    last=now;
    if(t>=1){
      if($('#repeat').ariaPressed==='true')t%=1;
      else {t=1;play(false);}
    }
    draw();
    if(playing)frame=requestAnimationFrame(tick);
  }
  function play(on){
    cancelAnimationFrame(frame);last=null;
    playing=!!on&&!!stage;
    $('#play').textContent=playing?'暫停':'播放';
    if(playing){if(t>=1)t=0; frame=requestAnimationFrame(tick);}
  }
  function choose(i){
    act=i; t=reduced ? .54 : 0;
    for(const [n,b] of [...$('nav').children].entries())b.ariaPressed=String(n===i);
    draw(); play(!reduced);
  }
  function fit(){
    if(!stage)return;
    const w=mount.clientWidth,h=mount.clientHeight;
    if(!w||!h)return;
    const ratio=Math.min(devicePixelRatio,1600/w,1200/h);
    stage.resize(Math.round(w*ratio),Math.round(h*ratio));draw();
  }
  const observer=new ResizeObserver(fit);
  observer.observe(mount);
  function release(){
    play(false);
    stage?.dispose(); stage=null; drag=null;
    mount.replaceChildren();
  }
  async function change(){
    const ticket=++generation;
    release(); status.textContent='正在裁切紙模型…';
    try{
      const input=await load(picker.value);
      if(ticket!==generation)return;
      canvas=document.createElement('canvas');mount.append(canvas);
      canvas.onpointerdown=e=>{
        drag={x:e.clientX,y:e.clientY,az,tilt};
        canvas.setPointerCapture(e.pointerId);
      };
      canvas.onpointermove=e=>{
        if(!drag)return;
        az=drag.az-(e.clientX-drag.x)*.4;
        tilt=Math.max(12,Math.min(72,drag.tilt+(e.clientY-drag.y)*.3));
        if(!playing)draw();
      };
      canvas.onlostpointercapture=()=>{drag=null;};
      canvas.onwebglcontextlost=()=>{
        if(ticket!==generation)return;
        play(false); status.textContent='繪圖資源不足，請重新開啟試映。';
      };
      az=318;tilt=32;
      stage=createStage(canvas,input);fit();choose(act);status.textContent='';
    }catch(e){
      if(ticket===generation){status.textContent='無法建立紙模型，請確認地景資料及 WebGL 2 支援。';console.error(e);}
    }
  }
  for(const [key,name] of places)picker.add(new Option(name,key));
  picker.disabled=places.length===1;
  picker.onchange=change;
  acts.forEach(([,title],i)=>{
    const b=document.createElement('button');
    b.innerHTML='<span>0'+(i+1)+'</span>'+title;
    b.onclick=()=>choose(i);$('nav').append(b);
  });
  $('#play').onclick=()=>play(!playing);
  $('#repeat').onclick=e=>{const b=e.currentTarget;b.ariaPressed=String(b.ariaPressed!=='true');};
  $('#again').onclick=()=>{t=0;play(true);};
  $('#exit').hidden=!exit; $('#exit').onclick=exit||null;
  slider.oninput=()=>{play(false);t=Number(slider.value)/1000;draw();};
  $('#save').onclick=()=>{
    if(!stage)return;
    const a=document.createElement('a');
    a.download='某處_'+picker.selectedOptions[0].text+'_'+acts[act][1]+'.png';
    a.href=canvas.toDataURL('image/png');a.click();
  };
  root.addEventListener('keydown',e=>{
    e.stopPropagation();
    if(e.key==='Escape'&&exit){e.preventDefault();exit();}
  });
  function visibility(){last=null;}
  document.addEventListener('visibilitychange',visibility);
  change();
  return ()=>{generation++;observer.disconnect();release();document.removeEventListener('visibilitychange',visibility);};
}

export function openPlayer(input,onClose) {
  const dialog=document.createElement('dialog');
  dialog.style.cssText='padding:0;border:0;width:100vw;height:100dvh;max-width:100vw;max-height:100dvh;margin:0';
  const host=document.createElement('div'); dialog.append(host);
  document.body.append(dialog);dialog.showModal();
  const release=mountPlayer(host,{places:[['here',input.meta.title||'目前地景']],load:()=>input,exit:()=>dialog.close()});
  dialog.onclose=()=>{release();dialog.remove();onClose();};
}
