// Keep the original art dial and its shared links intact. Only a solar dial
// maps the entire normalized interval to 24 hours (including before 06:00).
import { solarAt, solarDay, taipeiNow } from './solar.js';

export const artHour = t => t <= .8 ? 6 + 15*t : 18 + 30*(t-.8);
const artTime = h => h < 6 ? .96 : h < 18 ? (h-6)/15 : .8+(h-18)/30;
const label = minute => {
  const m = Math.round(minute) % 1440;
  return [Math.floor(m/60),m%60].map(n=>String(n).padStart(2,'0')).join(':');
};
function valid(date) {
  return /^\d{4}-\d\d-\d\d$/.test(date) && date>='1980-01-01' && date<='2099-12-31'
    && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().startsWith(date);
}

export function solarClock({lon,lat}, {read, write, stopMovie, leaveReplay}) {
  const $ = id => document.getElementById(id);
  const mode = $('realSun'), date = $('sunDate'), live = $('sunLive'), slider = $('time');
  let days, cached, last, timer;
  date.value = taipeiNow().date;
  function at(t) {
    if (last !== t || !cached) {
      const {azimuth:az,altitude:el} = solarAt(lon,lat,date.value,t*1440);
      cached = {az,el};
      last = t;
    }
    return cached;
  }
  function stop() {
    clearTimeout(timer);
    live.checked = false;
  }
  function configure(on, iso) {
    if (on) leaveReplay();
    mode.checked = on;
    $('sunPanel').hidden = !on;
    $('timeQuick').hidden = on;
    slider.max = on ? '1439' : '1';
    slider.step = on ? '1' : '0.005';
    slider.title = on ? '臺灣時間 00:00–23:59' : '日出→正午→日落→夜';
    if (!on) return;
    cached = null;
    date.value = iso;
    days = solarDay(lon,lat,iso);
    for (const b of $('sunEvents').querySelectorAll('[data-at]')) {
      b.querySelector('span').textContent = label(days[b.dataset.at]);
    }
  }
  function set(iso,minute,follow=false) {
    if (!valid(iso) || !Number.isFinite(minute) || minute<0 || minute>=1440) throw RangeError('invalid local solar time');
    stop();
    if (!mode.checked || date.value!==iso || days?.date!==iso) {
      configure(true,iso);
      days.date = iso;
    }
    write(minute/1440,true);
    if (follow) {
      live.checked = true;
      timer = setTimeout(now, 60000 - Date.now()%60000 + 50);
    }
  }
  function now() {
    const t = taipeiNow();
    set(t.date,t.minute,live.checked);
  }
  function switchMode(on) {
    stop();
    if (on) set(date.value, Math.min(1439,artHour(read())*60));
    else {
      const t = artTime(read()*24);
      configure(false);
      write(t,true);
    }
  }
  function show(t) {
    const m = Math.min(1439,Math.round(t*1440));
    slider.value = mode.checked ? m : t;
    if (!mode.checked) return;
    const {az,el}=at(t);
    $('sunPosition').textContent = '方位 '+az.toFixed(1)+'°　高度 '+el.toFixed(1)+'°';
    $('timeLabel').textContent = label(m);
  }
  mode.onchange = () => {
    stopMovie();
    const on=mode.checked;
    mode.checked=!on;
    switchMode(on);
  };
  live.onchange = () => { stopMovie(); if(live.checked) now(); else stop(); };
  $('sunNow').onclick = () => { stopMovie(); stop(); now(); };
  date.onchange = () => {
    stopMovie();
    set(valid(date.value)?date.value:days.date,Math.min(1439.999,read()*1440));
  };
  $('sunEvents').onclick = e => {
    const button=e.target.closest('[data-at],[data-minute]');
    if (!button) return;
    const {at,minute}=button.dataset;
    stopMovie();
    set(date.value,at ? days[at] : Number(minute));
  };
  window.addEventListener('pagehide',stop);
  return {at,set,stop,show,switchMode,valid,get active(){return mode.checked;},get date(){return date.value;}};
}
