import {setup} from './draw.js'
import {initial,readMoment,momentQuery} from './moment.js'
const $=selector=>document.querySelector(selector)
const canvas=$('canvas'),hint=$('#hint'),gate=$('#gate'),line=$('#line'),clock=$('#clock'),play=$('#play'),hours=$('#hours')
const query=new URLSearchParams(location.search)
const state=readMoment(query)
const port=query.get('place')==='keelung'
const place=port?'keelung':'tainan'
const name=port?'Keelung':'Tainan'
const locations=[...document.querySelectorAll('nav a')]
for(const link of locations){
 if(link.dataset.place===place)link.setAttribute('aria-current','page')
 else link.removeAttribute('aria-current')
}
if(port){
 document.title='基隆港邊　｜　光的記憶'
 $('#poster').src='keelung/evening.jpg'
 $('#poster').alt='入夜後的基隆港邊，一半保留屋頂，一半只剩人群的光跡'
 canvas.setAttribute('aria-label','基隆港邊的生成式光影')
 $('#source').textContent='基隆取景自仁愛市場至港邊的街道，共 8,728 趟模擬行程。'
}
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
 $('output[for=clock]').textContent=text
 for(const link of locations)link.href=momentQuery(state,link.dataset.place)
 $('#address').hidden=true
 $('#notice').textContent=''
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
 $('#share').onclick=async()=>{
  stop()
  state.minute=Math.round(state.minute)
  if(frame){cancelAnimationFrame(frame);frame=0}
  paint()
  const url=new URL(momentQuery(state,place),location.href).href
  try{
   await navigator.clipboard.writeText(url)
   $('#notice').textContent='已複製此刻的連結'
  }catch{
   const address=$('#address')
   address.value=url;address.hidden=false;address.focus();address.select()
   $('#notice').textContent='請複製下方網址'
  }
 }
 $('#save').onclick=e=>{
  stop();paint()
  const id=state.span?(state.shutter?'slices':'day'):'moment'
  e.currentTarget.download=name+'-'+id+'-'+time(state.minute).replace(':','')+'.jpg'
  e.currentTarget.href=canvas.toDataURL('image/jpeg',.97)
 }
 document.addEventListener('visibilitychange',()=>{last=0})
}
async function start(){
 try{
  canvas.addEventListener('webglcontextlost',fallback)
  render=await setup(canvas,port?'keelung/':'')
  if(failed)return
  connect()
  for(const el of [canvas,gate,$('#transport'),$('#controls')])el.hidden=false
  $('#fallback').hidden=true;$('#poster').hidden=true
  paint()
 }catch(error){console.warn(error);fallback()}
}
start()
