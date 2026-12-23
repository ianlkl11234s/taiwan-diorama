// 作品優先 work 是預設版面；攝影優先 photo、極簡 min 仍是原型，網址加 ?ui=photo|min 切換。改版前的工具列是 ?ui=b。
// 疊在 layout-study 的 b 版上。既有控制項只搬移節點，狀態仍由 main.js 管，這裡不另存一份。
const $ = id => document.getElementById(id);
const RAD = Math.PI / 180;

export const MODES = { work: '作品優先', photo: '攝影優先', min: '極簡' };
// 成品順序與短名。畫幅、尺寸與上下留白以 main.js 的 workFormats 為準；短片沒有檔案可存，只在畫面播放。
export const OUTPUTS = [['poster', '海報'], ['desk', '桌布'], ['phone', '手機桌布'], ['square', '方形'], ['film', '短片']];
export const FILM = { id: 'film', ratio: '16:9', w: 16, h: 9, lift: 0 };

// 在可用範圍內放進最大的取景框。
export function fitFrame({ l, t, r, b }, ratio) {
  const w = Math.max(60, r - l), h = Math.max(60, b - t), fw = Math.min(w, h * ratio), fh = fw / ratio;
  return { x: l + (w - fw) / 2, y: t + (h - fh) / 2, w: fw, h: fh };
}
// 取景框就是輸出用的相機；視窗其餘部分只是框外延伸，所以框內所見與輸出檔相同。
export const viewOffset = (f, W, H, lift = 0) => [f.w, f.h, -f.x, -f.y - f.h * lift, W, H];

const el = html => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const icon = path => `<svg aria-hidden="true" viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;
const PIN = icon('M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.500C5 14.800 12 21 12 21ZM14.500 9.500a2.500 2.500 0 1 1-5 0 2.500 2.500 0 1 1 5 0');
const CAM = icon('M3 7h5l2-3h4l2 3h5v13H3ZM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0');
const CLOSE = icon('M6 6l12 12M6 18 18 6');

export function mountModes(mode, { camera, controls, showTool, redraw }) {
  const body = document.body, dock = $('dock'), bar = $('bar'), panel = $('toolPanel');
  const host = window.frameElement ? window.parent : window, outer = id => host === window ? null : host.document.getElementById(id);
  const api = () => window.__diorama, narrow = matchMedia('(max-width:700px)');
  const glyph = key => dock.querySelector(`#toolGrid [data-open="${key}"] svg`).outerHTML;
  const tool = (key, name) => `<button data-open="${key}">${glyph(key)}<span>${name}</span></button>`;
  const grid = `<button data-open="menu">${$('backTools').innerHTML}<span>工具</span></button>`;
  body.dataset.mode = mode;
  // layout-study 會把網址改成 ui=b；換回來，重新整理才會留在同一版。
  const url = new URL(host.location.href);
  url.searchParams.set('ui', mode);
  host.history.replaceState(host.history.state, '', url);

  // ---------- 共用零件：畫幅、鏡位、輸出鈕 ----------
  const formats = Object.fromEntries(api().workFormats.map(f => [f.id, f]));
  const outputs = OUTPUTS.map(([id, label]) => ({ ...(formats[id] || FILM), label }));
  const frames = el('<div class="u-frames" role="group" aria-label="成品畫幅"></div>');
  for (const o of outputs) {
    if (o.id === 'film' && mode !== 'work') continue;
    const r = o.w / o.h, w = r < 1 ? 20 * r : Math.min(28, 20 * r);
    frames.append(el(`<button data-frame="${o.id}" aria-pressed="false" aria-label="${o.label} ${o.ratio}" title="${o.label} ${o.ratio}"><i style="width:${w}px;height:${w / r}px"></i><span>${o.label} <small>${o.ratio}</small></span></button>`));
  }
  const shots = el('<div class="u-shots" role="group" aria-label="鏡位"></div>');
  const own = $('ownView'), reason = $('shotReason'), why = el('<small class="u-why" hidden></small>');   // 理由全文較長，這裡只放第一句
  const shoot = el('<button id="uiShoot" class="u-main" disabled>輸出這張</button>');
  const say = el('<small id="uiSay" class="u-say" role="status"></small>');
  const view = el('<div id="uiFrame" class="ui" hidden><b></b><small></small></div>');
  const named = $('workMark'), placed = $('workCoords');   // 搬移途中會暫時離開文件，先留住參照
  dock.before(view);

  let frame = null, box = null, timeTouched = false, focusTouched = false;
  for (const [id, type] of [['time', 'input'], ['timeQuick', 'click']]) $(id).addEventListener(type, () => { timeTouched = true; soon(); });
  $('focusPicker').addEventListener('click', e => { if (e.isTrusted) focusTouched = true; });
  $('quickLook').addEventListener('change', () => { timeTouched = focusTouched = true; });

  const lens = () => Math.tan(16 * RAD) / Math.tan(camera.fov / 2 * RAD), slim = () => Math.max(1, .85 / camera.aspect);
  // 目前鏡位，距離已扣掉焦段與窄畫幅的倍率；換畫幅後交回 setCamera，會自動退到看得完整。
  function pose() {
    const [x, y, z, a, b, c] = api().camera(), v = [x - a, y - b, z - c], r = Math.hypot(...v);
    return [Math.atan2(v[0], -v[2]) / RAD, Math.asin(v[1] / r) / RAD, r / (lens() * slim()), [a, b, c]];
  }
  const rectOf = n => { const q = n?.getBoundingClientRect(); return q?.width && q.height ? q : null; };

  // ---------- 取景框 ----------
  function layout() {
    const main = rectOf(uiBar);
    if (main) body.style.setProperty('--bar-h', Math.round(main.height) + 'px');
    // 視窗不夠寬時，工具面板讓到取景列上方。
    const strip = trays.map(rectOf).find(Boolean);
    body.style.setProperty('--tray-h', strip && !narrow.matches && strip.right > innerWidth - 350 ? Math.round(strip.height) + 8 + 'px' : '0px');
    view.hidden = !frame;
    if (!frame) { box = null; return; }
    const a = { l: 14, r: innerWidth - 14, t: 14, b: innerHeight - 14 };
    for (const n of [uiBar, ...trays]) { const q = rectOf(n); if (q) a.b = Math.min(a.b, q.top - 12); }
    const p = rectOf(panel);
    if (p) { if (narrow.matches) a.b = Math.min(a.b, p.top - 10); else a.r = Math.min(a.r, p.left - 12); }
    const ratio = frame.w / frame.h, tops = [rectOf($('label')), mode !== 'min' && rectOf(outer('nav'))].filter(Boolean);
    let f = fitFrame(a, ratio);
    // 標題與右上角按鈕會被蓋到時，取景框才往下讓。
    if (tops.some(q => f.x < q.right + 10 && f.x + f.w > q.left - 10 && f.y < q.bottom + 8)) f = fitFrame({ ...a, t: Math.max(...tops.map(q => q.bottom)) + 10 }, ratio);
    box = f;
    camera.setViewOffset(...viewOffset(f, innerWidth, innerHeight, frame.lift));
    controls.maxDistance = 12 * slim() * lens();
    view.style.cssText = `left:${f.x}px;top:${f.y}px;width:${f.w}px;height:${f.h}px;--k:${Math.min(frame.w, frame.h) / 1440 * f.w / frame.w};--low:${frame.lift ? 7.5 : 0}`;
    redraw();
  }
  const verb = () => frame?.id === 'film' ? '播放' : mode === 'photo' ? '拍照' : '輸出這張';
  function setFrame(id) {
    if ((frame?.id || null) === id) return;
    const from = pose(), was = api().compose().framed;   // 先記下鏡位，換畫幅會改變相機比例
    frame = outputs.find(o => o.id === id) || null;
    if (!frame) {
      camera.clearViewOffset(); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
      controls.maxDistance = 12 * slim() * lens();
    }
    body.classList.toggle('u-framed', !!frame);
    for (const b of frames.children) b.setAttribute('aria-pressed', String(b.dataset.frame === id));
    shoot.disabled = !frame;
    shoot.textContent = verb();
    say.textContent = !frame ? '' : frame.id === 'film' ? '在畫面上播放 48 秒運鏡，目前不能存成影片檔。' : `${frame.w} × ${frame.h}`;
    layout();
    // 自動構圖過的就依新畫幅重算；自己轉過鏡頭的只退遠一點，不換角度。
    if (was) useShot(was.index, mode !== 'photo' && !timeTouched); else api().setCamera(...from);
    listShots(); mark();
  }
  // 框內預覽輸出時的落款，位置與大小和檔案一致。
  function mark() {
    const [title, sub] = view.children, on = frame && frame.id !== 'film' && named.checked;
    title.textContent = on ? $('titleText').textContent : '';
    const place = placed.checked ? $('subText').textContent.match(/[\d.]+°N\s*[\d.]+°E/)?.[0] : '';
    sub.textContent = on ? [place, $('timeLabel').textContent, 'SOMEWHERE・某處'].filter(Boolean).join('　') : '';
  }

  // ---------- 鏡位 ----------
  function useShot(i, clock = !timeTouched) {
    const focus = focusTouched && $('focusPicker').querySelector('.on')?.dataset.focus;
    const shot = api().frameShot(i, clock) || api().frameShot(0, clock);
    // 使用者選過的光線與焦點不被鏡位建議蓋掉。
    if (focus) $('focusPicker').querySelector(`[data-focus="${focus}"]`).click();
    pressed(); soon();
    return shot;
  }
  function pressed() {
    const now = api().compose().framed?.index;
    for (const b of shots.children) b.setAttribute('aria-pressed', String(+b.dataset.shot === now));
    why.textContent = reason.hidden ? '' : reason.textContent.replace(/^[^：]*：/, '').split('。')[0];
    why.title = reason.textContent; why.hidden = !why.textContent;
  }
  function listShots() {
    if (!api().ready) return;
    const set = api().compose().shots;
    $('composition').dispatchEvent(new Event('focus'));   // main.js 會把鏡位名稱填進選單
    const names = [...$('autoShots').children].map(o => o.textContent);
    if (shots.childElementCount !== set.length) shots.replaceChildren(...set.map((s, i) => el(`<button data-shot="${i}" aria-pressed="false"><canvas width="216" height="132"></canvas><span></span></button>`)));
    set.forEach((s, i) => { shots.children[i].lastElementChild.textContent = names[i] || `鏡位 ${i + 1}`; shots.children[i].title = s.reason; });
    pressed(); soon();
  }
  // 三張縮圖：同一輪內依序擺鏡位、畫一格、複製，再回到原鏡位，畫面不會閃。
  let timer;
  function soon() { clearTimeout(timer); timer = setTimeout(thumbs, 420); mark(); }
  function thumbs() {
    if (!api().ready || !rectOf(shots)) return;
    const set = api().compose().shots, back = pose(), src = $('c'), ex = +$('exag').value, k = src.width / innerWidth;
    const f = box || { x: 0, y: 0, w: innerWidth, h: innerHeight };
    for (const b of shots.children) {
      const s = set[b.dataset.shot]; if (!s) continue;
      api().setCamera(s.az, s.el, s.distance / (lens() * slim()), [s.target[0], s.target[1] * ex, s.target[2]]);
      api().renderNow();
      const c = b.firstElementChild, w = Math.min(f.w, f.h * c.width / c.height), h = w * c.height / c.width;
      c.getContext('2d').drawImage(src, (f.x + (f.w - w) / 2) * k, (f.y + (f.h - h) / 2) * k, w * k, h * k, 0, 0, c.width, c.height);
    }
    api().setCamera(...back); api().renderNow(); redraw();
  }

  // ---------- 輸出 ----------
  async function save() {
    if (!frame) return;
    if (frame.id === 'film') {
      if ($('filmPlay').textContent === '暫停') return $('filmPlay').click();
      if (!$('cameraFilm').checked) $('cameraFilm').click();
      return $('filmStart').click();
    }
    const name = frame.label;
    shoot.disabled = true; shoot.textContent = '輸出中…';
    try {
      const job = api().saveWork(frame.id, { mark: named.checked, coords: placed.checked });
      layout(); api().renderNow();   // 輸出會清掉取景框的投影，同一輪補回來，畫面不閃
      const r = await job;
      say.textContent = `已存${name} ${r.width} × ${r.height}${r.reduced ? '（這台裝置的上限）' : ''}`;
    } catch (e) {
      console.warn('輸出失敗', e); layout();
      say.textContent = '沒有存成，請再按一次。';
    } finally { shoot.disabled = !frame; shoot.textContent = verb(); }
  }

  // ---------- 三種版面 ----------
  const uiBar = el('<div id="uiBar" class="u u-glass" role="group"></div>'), trays = [];
  uiBar.setAttribute('aria-label', MODES[mode]);
  dock.append(uiBar);
  const tray = (id, name, ...nodes) => {
    const t = el(`<section class="u u-tray u-glass" data-tray="${id}" aria-label="${name}" hidden></section>`);
    t.append(...nodes); trays.push(t); dock.append(t);
    return t;
  };
  const row = (cls, ...nodes) => { const r = el(`<div class="${cls}"></div>`); r.append(...nodes); return r; };
  const back = row('u-back', why, own);
  // 攝影版的落款選項留在匯出面板，攝影列只放尺寸與狀態。
  const options = mode === 'photo' ? null : row('u-options', named.closest('label'), placed.closest('label'), say);
  let current = '';
  function openTray(id, by) {
    current = current === id ? '' : id;
    for (const t of trays) t.hidden = t.dataset.tray !== current;
    for (const b of uiBar.querySelectorAll('[data-tray-open]')) b.setAttribute('aria-expanded', String(b.dataset.trayOpen === current));
    if (current && !panel.hidden) showTool('');
    if (mode === 'min') setFrame(current === 'shoot' ? (narrow.matches ? 'phone' : 'desk') : null);
    layout();
    if (current && by && !by.detail) trays.find(t => !t.hidden)?.querySelector('button')?.focus({ preventScroll: true });
  }

  if (mode === 'work') {
    uiBar.append(frames, row('u-tools', ...[tool('style', '風格'), tool('light', '光線'), grid].map(el)), shoot);
    const t = tray('work', '取景', shots, row('u-side', back, options)), x = el(`<button class="u-x" aria-label="關閉取景框">${CLOSE}</button>`);
    t.append(x);
    x.onclick = () => { t.hidden = true; setFrame(null); frames.firstElementChild.focus({ preventScroll: true }); };
    frames.onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      t.hidden = false; t.classList.toggle('film', b.dataset.frame === 'film');
      setFrame(b.dataset.frame);
      if (b.dataset.frame === 'film') showTool('film'); else if (!panel.hidden && dock.dataset.active === 'film') showTool('');
    };
  } else if (mode === 'photo') {
    const focus = $('focusPicker'), focusName = focus.previousElementSibling, lensBox = $('lensPicker').closest('.grp');
    const dial = (id, ...nodes) => { const s = el(`<section class="u-dial" data-dial="${id}"></section>`); s.append(...nodes); return s; };
    const tabs = el(`<nav class="u-tabs" aria-label="攝影設定">${[['shot', '鏡位'], ['time', '光線'], ['lens', '焦段'], ['focus', '焦點']].map(([k, n]) => `<button data-dial-tab="${k}">${n}</button>`).join('')}</nav>`);
    focusName.textContent = '焦點';
    focus.onpointerenter = () => { focus.title = $('focusHint').textContent; };   // 寬版沒有空間放說明，改成提示
    uiBar.append(tabs, dial('shot', shots, back), dial('time', $('timeRow')), dial('lens', lensBox), dial('focus', focusName, focus, $('focusHint')),
      row('u-end', row('u-size', frames, say), shoot, el(grid.replace('工具', '其他'))));
    shoot.textContent = '拍照';
    const turn = k => { uiBar.dataset.dial = k; for (const b of tabs.children) b.setAttribute('aria-pressed', String(b.dataset.dialTab === k)); layout(); if (k === 'shot') soon(); };
    tabs.onclick = e => { const k = e.target.dataset.dialTab; if (k) turn(k); };
    // 再按一次同一個畫幅就收起觀景窗，看整個模型。
    frames.onclick = e => { const b = e.target.closest('button'); if (b) setFrame(b.dataset.frame === frame?.id ? null : b.dataset.frame); };
    turn('shot');
  } else {
    const looks = el('<div class="u-looks" role="group" aria-label="場景風格"></div>');
    for (const o of $('quickLook').options) if (o.value) looks.append(el(`<button data-look="${o.value}"><i></i><span>${o.textContent}</span></button>`));
    looks.onclick = e => {
      const k = e.target.closest('button')?.dataset.look; if (!k) return;
      $('quickLook').value = k; $('quickLook').dispatchEvent(new Event('change'));
      for (const b of looks.children) b.setAttribute('aria-pressed', String(b.dataset.look === k));
    };
    frames.onclick = e => { const b = e.target.closest('button'); if (b) setFrame(b.dataset.frame); };
    const link = (name, run) => { const b = el(`<button class="u-link">${name}</button>`); b.onclick = run; return b; };
    const more = el('<button class="u-link" data-open="menu">全部工具</button>'), tip = el('<div class="u u-note u-glass" role="status" hidden></div>');
    dock.append(tip);
    const home = () => {
      $('modePicker').querySelector('[data-m="home"]').click(); openTray('');
      tip.textContent = '點一下你家的屋頂。要輸入經緯度，請到「全部主題」。'; tip.hidden = false;
      $('c').addEventListener('pointerup', () => { tip.hidden = true; }, { once: true });
    };
    tray('place', '換地點', link('在地圖上選新地點', () => outer('toMap') ? outer('toMap').click() : location.assign('./')),
      ...(outer('toSwitch') ? [link('我的畫面與最近生成', () => { openTray('place'); outer('toSwitch').click(); })] : []));
    tray('style', '風格', looks, row('u-links', link('標出我家', home), el('<button class="u-link" data-open="style">全部主題</button>'), el('<button class="u-link" data-open="light">時間與天氣</button>'), more));
    tray('shoot', '拍照', frames, shots, options, row('u-links', back, link('收藏', keep), link('分享', share), shoot));
    uiBar.append(...[['place', '換地點', PIN], ['style', '風格', glyph('style')], ['shoot', '拍照', CAM]].map(([k, n, svg]) => el(`<button data-tray-open="${k}" aria-expanded="false">${svg}<span>${n}</span></button>`)));
    uiBar.addEventListener('click', e => { const b = e.target.closest('[data-tray-open]'); if (b) openTray(b.dataset.trayOpen, e); });
    // 外層右上角的三顆按鈕已收進這裡，離開模型頁時還原。
    const nav = outer('nav');
    if (nav) { nav.style.visibility = 'hidden'; addEventListener('pagehide', () => { nav.style.visibility = ''; }); }
  }
  function sceneURL() {
    const u = new URL(location.href);
    u.searchParams.set('style', api().style()); u.hash = api().snapshot();
    return u.href;
  }
  async function share() {
    if (outer('share')) return outer('share').click();
    try { await navigator.clipboard.writeText(sceneURL()); say.textContent = '已複製連結，內含位置、鏡位與光線。'; } catch { prompt('複製這個連結：', sceneURL()); }
  }
  function keep() {
    if (outer('saveView')) return outer('saveView').click();
    history.replaceState(null, '', sceneURL()); say.textContent = '已寫進網址，可加入書籤。';
  }

  shots.onclick = e => { const b = e.target.closest('button'); if (b) useShot(+b.dataset.shot); };
  shoot.onclick = save;
  // 展覽海報走整個視窗的舊流程，先收起取景框再輸出。
  $('expPoster').addEventListener('click', () => { if (frame) { setFrame(null); for (const t of trays) t.hidden = true; current = ''; } }, true);
  bar.addEventListener('click', e => { if (frame && e.target.closest('[data-work]')) { layout(); api().renderNow(); } });
  named.addEventListener('change', mark); placed.addEventListener('change', mark);
  showTool('');   // 讓新按鈕也帶上展開狀態

  // ---------- 連動 ----------
  addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !panel.hidden) return;
    if (mode === 'min' && current) { const b = uiBar.querySelector(`[data-tray-open="${current}"]`); openTray(''); b?.focus({ preventScroll: true }); }
    else if (mode !== 'min' && frame) { for (const t of trays) t.hidden = true; setFrame(null); }
  }, true);   // 先於 layout-study 的 Esc，一次只關一層
  controls.addEventListener('start', () => setTimeout(pressed));
  own.addEventListener('click', () => setTimeout(pressed));
  new MutationObserver(() => {
    if (mode === 'min' && !panel.hidden && current) { for (const t of trays) t.hidden = true; for (const b of uiBar.children) b.setAttribute('aria-expanded', 'false'); current = ''; setFrame(null); }
    layout();
  }).observe(panel, { attributes: true, attributeFilter: ['hidden', 'class'] });
  new MutationObserver(mark).observe($('timeLabel'), { childList: true });
  new MutationObserver(soon).observe($('themeName'), { childList: true });
  new MutationObserver(() => { if (frame?.id === 'film') shoot.textContent = $('filmPlay').textContent === '暫停' ? '暫停' : '播放'; }).observe($('filmPlay'), { childList: true });
  const size = new ResizeObserver(layout);
  for (const n of [uiBar, panel, $('titleText'), ...trays]) size.observe(n);   // 地名換成兩行時，取景框也要往下讓
  addEventListener('resize', layout);
  (function wait() {
    if (!api().ready) return requestAnimationFrame(wait);
    if (mode === 'photo') setFrame(narrow.matches ? 'phone' : 'desk');
    layout(); setTimeout(listShots, 900);
  })();
}
