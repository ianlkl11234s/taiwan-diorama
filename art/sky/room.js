import {renderer,position} from './render.js'

const edition={
 fire:['金邊','臺北　象山・信義','山頭的樹先亮起來。再過幾分鐘，整座城市只剩一座塔碰得到雲。'],
 veil:['初透','南投　日月潭','早晨從山的右邊進來。隔著一片水，還沒有人出門。'],
 storm:['雨歇','新北　九份','雲裂開一道縫，光在兩排房子之間走了一段路。'],
 tide:['渡口','新北　淡水河口','走到河的盡頭，才發現今天最後的一點金色還在水上。'],
 blue:['晚燈','新北　九份','山的輪廓漸漸消失。有人開了一盞燈，接著是另一盞。']
}
const $=selector=>document.querySelector(selector)
const still=$('#still'),canvas=$('canvas'),play=$('#play'),quality=$('#quality'),scrub=$('#scrub'),notice=$('#notice')
const pad=n=>String(n).padStart(2,'0')
const label=minute=>pad(Math.floor(minute/60))+':'+pad(minute%60)
const clip=$('#clip'),watch=$('#watch'),download=$('#download')
function closeMovie(){
 clip.pause();clip.removeAttribute('src');clip.load();clip.hidden=true
 watch.textContent='播放短片'
 $('#full').hidden=!stage.requestFullscreen
 $('#save').hidden=false
}
function offerMovie(){
 watch.hidden=false
 download.href=current.id+'.mp4'
 download.hidden=false
}
watch.onclick=()=>{
 if(clip.hidden){
  playing=false;sync()
  clip.src=download.href;clip.poster=still.src
  clip.hidden=false;still.hidden=true;canvas.hidden=true
  $('.bar').hidden=true;$('#full').hidden=true;$('#save').hidden=true
  watch.textContent=ready?'回互動版':'回劇照'
  notice.textContent=''
  $('#time').textContent=current.date+'　'+label(current.minute-5)+' – '+label(current.minute+5)+'　／　16 秒'
  clip.play().catch(()=>{})
 }else{
  closeMovie()
  if(!ready)return fallback()
  $('.bar').hidden=false;canvas.hidden=false;paint()
 }
}
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
let lite=innerWidth<760||navigator.hardwareConcurrency<=4||reduced
let current,scenes,r,job=0,ready=false,phase=.5,playing=!reduced,prev=0,raf=0,stalls=0,manual=false
function resize(){
 const w=lite?768:1440
 canvas.width=w;canvas.height=w*9/16
 quality.setAttribute('aria-pressed',String(lite))
}
function paint(){
 if(!ready)return
 const {altitude,azimuth}=r.draw(current,phase,lite)
 const minute=Math.round(current.minute-5+10*phase)
 $('output').textContent=label(minute)
 scrub.value=Math.round(600*phase)
 scrub.setAttribute('aria-valuetext',label(minute))
 $('#time').textContent=current.date+'　臺灣時間　／　太陽方位 '+azimuth.toFixed(1)+'°　仰角 '+altitude.toFixed(1)+'°'
}
function animate(now){
 if(!ready||!playing||document.hidden)return
 const dt=prev?now-prev:0
 if(dt>88&&!lite&&!manual&&++stalls>8){lite=true;resize()}
 if(dt>=(lite?49:31)||!prev){
  phase+=Math.min(dt,140)/32000
  if(phase>=1){phase=1;playing=false;play.textContent='重播'}
  paint()
  prev=now
 }
 if(playing)raf=requestAnimationFrame(animate)
}
function sync(){
 cancelAnimationFrame(raf)
 prev=0
 play.textContent=playing?'暫停':phase===1?'重播':'播放'
 if(playing&&ready&&!document.hidden)raf=requestAnimationFrame(animate)
}
function fallback(){
 ready=false;sync()
 closeMovie();offerMovie()
 canvas.hidden=true;still.hidden=false
 $('.bar').hidden=true
 notice.textContent='目前展示靜態作品。可切換五景，按「播放短片」看光線變化。'
 const {altitude,azimuth}=position(current,.5)
 $('#time').textContent=current.date+'　'+label(current.minute)+'　／　太陽方位 '+azimuth.toFixed(1)+'°　仰角 '+altitude.toFixed(1)+'°'
}
async function select(){
 closeMovie();watch.hidden=true;download.hidden=true
 const serial=++job
 const id=location.hash.slice(1)
 current=scenes.find(s=>s.id===id)||scenes[0]
 const [name,place,poem]=edition[current.id]
 document.title=name+'・雲過某處 ｜ SOMEWHERE'
 ready=false;sync()
 canvas.hidden=true
 still.src=current.id+'.jpg';still.hidden=false;still.alt=place+'　'+name
 $('#save').href=still.src
 $('#save').download=current.id+'.jpg'
 $('h2').textContent=name;$('#place').textContent=place;$('#poem').textContent=poem
 for(const b of document.querySelectorAll('nav button'))b.setAttribute('aria-pressed',String(b.dataset.id===current.id))
 $('.bar').hidden=true
 $('#time').textContent=current.date+'　'+label(current.minute)
 if(!r)return fallback()
 notice.textContent='正在準備光景…'
 try{
  await r.load(current,()=>job!==serial)
  if(job!==serial)return
  phase=playing?0:.5
  ready=true
  resize();paint()
  still.hidden=true;canvas.hidden=false;$('.bar').hidden=false
  notice.textContent=''
  offerMovie();sync()
 }catch(error){if(job===serial){console.warn(error);fallback()}}
}
$('#save').onclick=event=>{
 if(!ready)return
 const a=event.currentTarget
 a.href=canvas.toDataURL('image/jpeg',.96)
 a.download=current.id+'-'+label(Math.round(current.minute-5+10*phase)).replace(':','')+'.jpg'
}
play.onclick=()=>{if(phase===1)phase=0;playing=!playing;sync()}
scrub.oninput=()=>{phase=+scrub.value/600;playing=false;sync();paint()}
quality.onclick=()=>{lite=!lite;manual=true;resize();paint()}
document.addEventListener('visibilitychange',sync)
const stage=$('#stage')
if(!stage.requestFullscreen)$('#full').hidden=true
$('#full').onclick=()=>document.fullscreenElement?document.exitFullscreen():stage.requestFullscreen()
canvas.addEventListener('webglcontextlost',()=>{r=null;job++;fallback()})
async function start(){
 scenes=await (await fetch('scenes.json')).json()
 for(const {id} of scenes){
  const b=document.createElement('button'),img=new Image()
  img.src=id+'.jpg';img.alt=''
  b.append(img,edition[id][0]);b.dataset.id=id;b.onclick=()=>{location.hash=id}
  $('nav').append(b)
 }
 try{r=await renderer(canvas)}catch(error){console.warn(error)}
 window.addEventListener('hashchange',select)
 await select()
}
start().catch(()=>{notice.textContent='讀取失敗，請重新整理。'})
