// Shot coordinates use the viewer's kilometres, radians and normalized light dial.
const mix=(a,b,t)=>a+(b-a)*t;
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const ease=(t,curve)=>curve==='linear'?t:curve==='soft'?t*t*(3-2*t):t**3*(10-15*t+6*t*t);
export const duration=shots=>shots.reduce((sum,s)=>sum+s.seconds+s.wait,0);

export function sampleMovie(shots,seconds) {
  if (!shots.length) return null;
  let i=0, local=Math.max(0,seconds);
  while(i<shots.length-1 && local>=shots[i].seconds+shots[i].wait) {
    local-=shots[i].seconds+shots[i].wait;
    i++;
  }
  const shot=shots[i], a=shot.pose;
  const b=shot.move==='next' && shots[i+1] ? shots[i+1].pose : a;
  const t=ease(clamp(local/shot.seconds,0,1),shot.curve);
  const angle=Math.atan2(Math.sin(b.az-a.az),Math.cos(b.az-a.az));
  const pose={
    az:a.az+t*(shot.move==='orbit'?shot.degrees*Math.PI/180:angle),
    el:mix(a.el,b.el,t), distance:mix(a.distance,b.distance,t),
    target:a.target.map((v,k)=>mix(v,b.target[k],t)),
    light:mix(a.light,b.light,t), focus:a.focus, lens:a.lens
  };
  if (shot.move==='push') pose.distance*=1-t*.38;
  if (shot.move==='pull') pose.distance*=1+t*.6;
  if (shot.move==='pan') {
    pose.target[0]+=Math.cos(a.az)*a.distance*.15*t;
    pose.target[2]+=Math.sin(a.az)*a.distance*.15*t;
  }
  return {pose,i,local,cue:shot.cue?local:null,wonder:shot.wonder,followWish:shot.move==='wish',progress:clamp(local/(shot.seconds+shot.wait),0,1)};
}

const $=id=>document.getElementById(id);
const scaleLabel=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
const moves={next:'移至下一鏡',still:'定鏡',push:'推進',pull:'拉遠',orbit:'環繞',pan:'平移',wish:'跟拍天燈'};
const defaults=pose=>({pose,originalLight:pose.light,move:'still',seconds:4,wait:0,curve:'film',degrees:35,cue:false});
const names=['自選範本…','一座城市的誕生','黃昏以後','城市的一天','漫遊街區','今晚的煙火','等待列車'];

function template(id,pose) {
  const view=(angle,factor,light,seconds,wait=0)=>({
    ...defaults({...pose,az:pose.az+angle*Math.PI/180,distance:pose.distance*factor,light,focus:'tilt'}),
    seconds,wait,move:'next'
  });
  const sets=[
    [],
    [view(0,1,.22,7),view(14,.78,.4,4)],
    [view(0,1,.54,7),view(16,.72,.77,6,2),view(24,.89,.96,4)],
    [view(0,1,.02,8),view(0,1,.4,8),view(0,1,.75,7),view(0,1,.98,4)],
    [view(-12,1,.38,7),view(10,.64,.42,6,2),view(24,.74,.51,6),view(30,1,.55,3)],
    [view(0,1,.77,6),{...view(8,.82,.97,9),cue:true}],
    [view(0,1,pose.light,12),view(0,1,pose.light,6)]
  ];
  const list=sets[id];
  list.at(-1).move=id===6?'pull':'still';
  return list;
}

export function createMovie({root,capture,apply,prepare,clock,playing,fireCount,seedFireworks,open}) {
  let shots=[], selected=0, cursor=0, active=false, intro=false, undo=null;
  root.innerHTML=`
    <div class="movie-top"><strong>我的分鏡</strong><output id="movieTime">0:00 / 0:00</output></div>
    <div class="movie-row"><button id="movieAdd">＋ 記錄鏡位</button>
      <select id="moviePreset" aria-label="加入分鏡範本">${names.map((s,i)=>'<option value="'+i+'">'+s+'</option>').join('')}</select></div>
    <p id="movieNote" role="status"></p>
    <div id="movieTimeline" hidden>
      <div id="shotStrip" aria-label="鏡位順序"></div>
      <input id="movieScrub" aria-label="電影時間" type="range" min="0" step="0.0416666667" value="0">
      <div class="movie-row"><button id="moviePlay">播放電影</button><button id="movieRestart">從頭</button>
        <label><input type="checkbox" id="movieLoop"> 循環</label></div>
      <div class="movie-row"><label><input id="movieIntro" type="checkbox"> 片頭加上城市生長 · 12 秒</label></div>
      <div id="shotForm">
        <div class="movie-row"><strong id="shotTitle"></strong><button id="shotUpdate">更新為目前畫面</button></div>
        <label>運鏡<select id="shotMove">${Object.entries(moves).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')}</select></label>
        <label>秒數<input type="number" id="shotSeconds" min=".5" max="120" step=".5"></label>
        <label>停留<input type="number" id="shotWait" min="0" max="60" step=".5"></label>
        <label>速度<select id="shotCurve"><option value="film">電影</option><option value="linear">均速</option><option value="soft">柔和</option></select></label>
        <label id="angleRow">角度<input id="shotDegrees" type="number" min="-180" max="180" step="5"></label>
        <label>景深<select id="shotFocus"><option value="off">全清晰</option><option value="tilt">移軸</option><option value="lens">對焦</option></select></label>
        <label>光線<select id="shotLight"><option value="">原光線</option><option value=".04">晨曦</option><option value=".4">白天</option><option value=".74">黃昏</option><option value=".98">夜景</option></select></label>
        <label class="movie-row"><input id="shotCue" type="checkbox"> 本鏡播放煙火編排</label>
        <div class="movie-row"><button id="shotLeft">前移</button><button id="shotRight">後移</button><button id="shotCopy">複製</button><button id="shotDelete">刪除</button></div>
      </div>
    </div>
    <button id="undoShot" hidden>復原刪除</button>`;
  const strip=$('shotStrip'), note=$('movieNote'), slider=$('movieScrub');
  const startOf=i=>duration(shots.slice(0,i));
  const indexName=i=>String(i+1).padStart(2,'0');
  function refreshTime() {
    slider.max=duration(shots);
    slider.value=cursor;
    $('movieTime').textContent=scaleLabel(cursor)+' / '+scaleLabel(duration(shots));
    const label=active && playing()?'暫停':'播放電影';
    if ($('moviePlay').textContent!==label) $('moviePlay').textContent=label;
  }
  function selectCard(i) {
    const shot=shots[i];
    selected=i;
    for (const [k,b] of [...strip.children].entries()) b.setAttribute('aria-pressed',String(k===i));
    const btn=strip.children[i];
    if (btn && (btn.offsetLeft<strip.scrollLeft || btn.offsetLeft+btn.offsetWidth>strip.scrollLeft+strip.clientWidth)) {
      strip.scrollLeft=btn.offsetLeft-10;
    }
    $('shotTitle').textContent='鏡頭 '+indexName(i)+(shot.wonder?' · '+shot.wonder.name:'');
    $('shotLeft').disabled=!i;
    $('shotRight').disabled=i===shots.length-1;
    $('shotMove').options[0].disabled=i===shots.length-1;
    $('shotMove').querySelector('[value=wish]').hidden=!shot.wonder?.options.wish;
    $('shotMove').value=shot.move;
    $('shotSeconds').value=shot.seconds;
    $('shotWait').value=shot.wait;
    $('shotCurve').value=shot.curve;
    $('shotDegrees').value=shot.degrees;
    $('angleRow').hidden=shot.move!=='orbit';
    $('shotFocus').value=shot.pose.focus;
    $('shotLight').value=['.04','.4','.74','.98'].find(v=>+v===shot.pose.light) || '';
    $('shotCue').closest('label').hidden=shot.wonder?.kind==='fire';
    $('shotCue').checked=shot.cue;
    note.textContent=shot.cue && !fireCount()?'先到「奇景 → 煙火 → 編排」加入施放位置。':
      shot.move==='next'?'由此鏡移到下一鏡，再停留指定秒數。':'本鏡結束後直接切至下一鏡。';
  }
  function render() {
    $('movieTimeline').hidden=!shots.length;
    $('movieIntro').checked=intro;
    $('undoShot').hidden=!undo;
    if (shots.at(-1)?.move==='next') shots.at(-1).move='still';
    strip.replaceChildren(...shots.map((s,i)=>{
      const b=document.createElement('button');
      b.draggable=true;
      b.title='前往鏡頭 '+indexName(i);
      b.innerHTML=`<span>${indexName(i)} · ${s.seconds+s.wait}s</span><small>${moves[s.move]}${s.cue?' ✳':''}</small>`;
      if(s.img) b.style.backgroundImage='linear-gradient(transparent,#111c),url('+s.img+')';
      b.onclick=()=>seek(startOf(i));
      b.ondragstart=e=>e.dataTransfer.setData('application/x-city-shot',String(i));
      b.ondragover=e=>e.preventDefault();
      b.ondrop=e=>{
        e.preventDefault();
        const from=e.dataTransfer.getData('application/x-city-shot');
        if(from!=='') reorder(+from,i);
      };
      return b;
    }));
    if(shots.length) selectCard(Math.min(selected,shots.length-1));
    else note.textContent='轉動城市，記下第一鏡。換個角度再記一鏡，就能預覽兩者之間的運鏡。';
    refreshTime();
  }
  function sample(t) {
    cursor=clamp(t,0,duration(shots));
    const state=sampleMovie(shots,cursor);
    if (!state) return;
    if(state.i!==selected) selectCard(state.i);
    apply(state);
    refreshTime();
  }
  function stop() {
    if (!active) return;
    active=false;
    clock(false,cursor);
    refreshTime();
  }
  function seek(t,play=false) {
    if(!shots.length)return;
    prepare();
    active=true;
    sample(t);
    clock(play,cursor,play && t===0 && intro);
    refreshTime();
  }
  function commit(i,preview=true) {
    stop();
    selected=i;
    cursor=startOf(i);
    render();
    if (preview) seek(cursor);
    else if(!shots.length) {intro=false;apply({pose:capture(false),cue:null});}
  }
  function reorder(from,to) {
    if(!shots[from]||!shots[to]) return;
    shots.splice(to,0,shots.splice(from,1)[0]);
    commit(to);
  }
  function record(wonder=null) {
    stop();
    const pose=capture(true);
    const s=defaults(pose);
    if (wonder?.kind) {
      s.wonder=wonder;
      s.seconds=wonder.options.duration;
      s.move=wonder.turn?(wonder.options.wish?'wish':'orbit'):'still';
      s.explicit=true;
      s.degrees=wonder.turn;
    }
    s.img=pose.img;
    if (shots.at(-1)?.move==='still' && !shots.at(-1).explicit) shots.at(-1).move='next';
    shots.push(s);
    commit(shots.length-1,false);
    open();
    note.textContent=shots.length===1?'已記錄。移動鏡頭後再按「記錄鏡位」。':'已加入鏡頭 '+indexName(selected)+'，可從頭播放。';
  }
  $('movieAdd').onclick=()=>record();
  $('moviePreset').onchange=async e=>{
    const id=+e.target.value;
    if (!id) return;
    e.target.value='0';
    if (id===5 && !fireCount()) {
      try { await seedFireworks(); }
      catch { note.textContent='未能讀取煙火，請再試一次。'; return; }
    }
    const first=shots.length;
    if (id===1) intro=true;
    const list=template(id,capture(false));
    prepare();
    for (const s of list) {
      apply({pose:s.pose,cue:null});
      s.img=capture(true).img;
    }
    shots.push(...list);
    commit(first);
    if(id===5 && !fireCount()) note.textContent='沒有命中模型，請到煙火工具設定位置。';
    if(id===6) note.textContent='使用目前取景，請先以攝影或交通設施鏡位對準軌道。';
  };
  $('shotUpdate').onclick=()=>{
    const s=shots[selected];
    s.pose=capture(true);
    s.originalLight=s.pose.light;
    s.img=s.pose.img;
    commit(selected);
  };
  $('shotLeft').onclick=()=>reorder(selected,selected-1);
  $('shotRight').onclick=()=>reorder(selected,selected+1);
  $('shotCopy').onclick=()=>{
    shots.splice(selected+1,0,structuredClone(shots[selected]));
    commit(selected+1);
  };
  $('shotDelete').onclick=()=>{
    undo={i:selected,shot:shots.splice(selected,1)[0]};
    commit(Math.max(0,selected-1),!!shots.length);
  };
  $('undoShot').onclick=()=>{
    const {i,shot}=undo;
    undo=null;
    shots.splice(i,0,shot);
    commit(i);
  };
  for(const [id,key] of Object.entries({shotSeconds:'seconds',shotWait:'wait',shotDegrees:'degrees',shotMove:'move',shotCurve:'curve'})) {
    const input=$(id);
    input.onchange=()=>{
      const s=shots[selected];
      if(key==='move') s.explicit=true;
      s[key]=input.type==='number'?clamp(+input.value,+input.min,+input.max):input.value;
      commit(selected);
    };
  }
  $('shotFocus').onchange=e=>{shots[selected].pose.focus=e.target.value;commit(selected);};
  $('shotLight').onchange=e=>{
    const s=shots[selected];
    s.pose.light=e.target.value==='' ? (s.originalLight ?? s.pose.light) : +e.target.value;
    commit(selected);
  };
  $('shotCue').onchange=e=>{shots[selected].cue=e.target.checked;commit(selected);};
  $('movieIntro').onchange=e=>{intro=e.target.checked;};
  slider.oninput=()=>seek(+slider.value);
  $('moviePlay').onclick=()=>{
    if (active && playing()) {clock(false,cursor);refreshTime();return;}
    seek(active && cursor<duration(shots)?cursor:0,true);
  };
  $('movieRestart').onclick=()=>seek(0,true);
  function advance(dt) {
    const total=duration(shots);
    const next=cursor+dt;
    if(next>=total && !$('movieLoop').checked) {
      sample(total);
      clock(false,total);
    } else sample(next%total);
    refreshTime();
    return cursor;
  }
  render();
  return {record:()=>record(),recordWonder:record,advance,stop,seek,refreshTime,get active(){return active;},get time(){return cursor;},get length(){return duration(shots);}};
}
