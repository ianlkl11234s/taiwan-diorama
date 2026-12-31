import {setup} from './draw.js'
const $=selector=>document.querySelector(selector)
const canvas=$('canvas'),hint=$('#hint'),gate=$('#gate'),line=$('#line'),clock=$('#clock'),play=$('#play'),hours=$('#hours')
const initial={minute:1200,span:0,shutter:0,decay:1,reveal:.5}
const state={...initial}
const query=new URLSearchParams(location.search)
const at=Number(query.get('at'))
if(Number.isInteger(at)&&at>=240&&at<=1680)state.minute=at
if(query.get('view')==='city')state.reveal=1
if(query.get('view')==='light')state.reveal=0
if(query.get('cut')==='24')Object.assign(state,{minute:960,span:1440,shutter:24,reveal:1})
const pad=n=>String(n).padStart(2,'0')
function time(n){
 const m=(Math.round(n)+1440)%1440
 return pad(Math.floor(m/60))+':'+pad(m%60)
}
let render,playing=false,frame=0,last=0,failed=false
function stop(){
 playing=false
 last=0
 play.textContent='播放'
}
function selected(group,value){
 for(const b of document.querySelectorAll('#'+group+' button'))b.setAttribute('aria-pressed',String(b.value===String(value)))
}
function show(){
 const {minute,reveal,span,shutter,decay}=state
 clock.value=minute
 const text=(minute>=1440?'翌日 ':'')+time(minute)
 $('output').textContent=text
 clock.setAttribute('aria-valuetext',text)
 gate.value=Math.round(reveal*1000)
 gate.setAttribute('aria-valuetext','建築 '+Math.round(reveal*100)+'%')
 line.hidden=reveal===0||reveal===1
 line.style.left=(reveal*100)+'%'
 hours.hidden=!span
 if(span)for(const [i,label] of [...hours.children].entries())label.textContent=time(minute+(i-2)*360)
 selected('layers',gate.value);selected('memory',decay)
 selected('slices',span?(shutter?'hour':'flow'):'one')
 hint.textContent=span?
  '從左到右走過一天。下方時鐘是畫面中央的時間。':
  '左右拖動畫面，讓建築退去。到了深夜，看看哪一條街還記得白天。'
}
function paint(){
 if(failed||!render)return
 render(state)
 show()
}
function schedule(){
 if(!frame&&!failed)frame=requestAnimationFrame(animate)
}
function animate(now){
 frame=0
 if(playing&&last&&now-last<60){schedule();return}
 if(playing){
  state.minute=240+((state.minute-240+Math.min(200,last?now-last:0)*.02)%1440)
  last=now
 }
 paint()
 if(playing)schedule()
}
function fallback(){
 failed=true;stop();cancelAnimationFrame(frame)
 for(const el of [canvas,gate,line,clock,play,hours,$('#transport'),$('#controls')])el.hidden=true
 $('#fallback').hidden=false;$('#poster').hidden=false
 hint.textContent='目前展示晚間八點的對照圖。互動光跡需要 WebGL 2，也可以直接看影片。'
}
function connect(){
 for(let i=0;i<5;i++)hours.append(document.createElement('span'))
 gate.oninput=()=>{state.reveal=+gate.value/1000;schedule()}
 clock.oninput=()=>{stop();state.minute=+clock.value;schedule()}
 play.onclick=()=>{
  if(playing){stop();return}
  playing=true;play.textContent='暫停';schedule()
 }
 for(const button of document.querySelectorAll('fieldset button')){
  button.onclick=()=>{
   const key=button.parentElement.id
   if(key==='memory')state.decay=Number(button.value)
   if(key==='layers')state.reveal=Number(button.value)/1000
   if(key==='slices'){
    const slice=button.value!=='one'
    if(slice&&!state.span)state.minute=960
    state.span=slice?1440:0
    state.shutter=button.value==='hour'?24:0
    stop()
   }
   schedule()
  }
 }
 $('#home').onclick=()=>{stop();Object.assign(state,initial);schedule()}
 $('#save').onclick=e=>{
  stop();paint()
  const id=state.span?(state.shutter?'slices':'day'):'moment'
  e.currentTarget.download='Tainan-'+id+'-'+time(state.minute).replace(':','')+'.jpg'
  e.currentTarget.href=canvas.toDataURL('image/jpeg',.97)
 }
 document.addEventListener('visibilitychange',()=>{last=0})
}
async function start(){
 try{
  canvas.addEventListener('webglcontextlost',fallback)
  render=await setup(canvas)
  if(failed)return
  connect()
  for(const el of [canvas,gate,$('#transport'),$('#controls')])el.hidden=false
  $('#fallback').hidden=true;$('#poster').hidden=true
  paint()
 }catch(error){console.warn(error);fallback()}
}
start()
