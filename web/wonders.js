import * as THREE from 'three';
import { createSky } from './wonder-sky.js';
import { createLights } from './wonder-lights.js';
import { createClouds } from './wonder-clouds.js';
import './wonders.css';

const duration = 24;
const scenes = {
  fire: ['煙火', '花火大會', 'M12 2v6m0 8v6M2 12h6m8 0h6M5 5l4 4m6 6 4 4M5 19l4-4m6-6 4-4'],
  lantern: [
    '天燈節',
    '萬家燈海',
    'M6 4Q12 1 18 4L16 17Q12 19 8 17ZM8 15h8M12 10q-3 4 0 5 3-1 0-5M12 18v4',
    '點屋頂或街道，讓天燈從那裡升起。',
    '燈數',
    ['暖金', '朱紅', '彩燈'],
    15,
  ],
  meteor: [
    '流星雨',
    '星河入夜',
    'M2 18l14-14M7 20l14-14M1 14l9-9M17 14v7m-3-3h6',
    '點天空劃過流星，演出時城市會漸漸熄燈。',
    '密度',
    ['向左', '向右', '放射'],
    -20,
  ],
  drone: [
    '無人機',
    '星點成字',
    'M4 8h.1M8 5h.1M12 8h.1M16 5h.1M20 8h.1M4 12h.1M8 16h.1M12 20h.1M16 16h.1M20 12h.1',
    '點模型選擇升空位置，演出最後排出文字。',
    '規模',
    ['愛心', '星形', '文字'],
    19,
  ],
  aurora: [
    '極光',
    '北境光幕',
    'M2 7q4 7 10 0t10 0M2 13q4 7 10 0t10 0M5 10v6m6-8v6m6-10v6',
    '點天空移動光幕，拖曳滑桿調整亮度。',
    '亮度',
    ['靛青', '翡翠', '紫粉'],
    -28,
  ],
  moon: [
    '超級月亮',
    '月升城上',
    'M19 15a8 8 0 1 0-14 0M2 16h20M6 20h12',
    '點天空放置月亮，調整月面大小。',
    '大小',
    ['象牙白', '琥珀', '玫瑰'],
    21,
  ],
  cloud: [
    '雲海',
    '霧漫街區',
    'M4 15a4 4 0 0 1 2-8 6 6 0 0 1 12 1 4 4 0 0 1 1 7ZM2 19h13m3 0h4',
    '點街區引入雲霧，調整籠罩範圍。',
    '雲量',
    ['銀霧', '靛紫', '暮金'],
    -26,
  ],
  moonlight: [
    '月光',
    '全城熄燈',
    'M20 15A9 9 0 0 1 9 3a9 9 0 1 0 11 12ZM17 3v6m-3-3h6',
    '城市燈火已關閉。點天空改變月光方向。',
    '月光',
    ['象牙白', '琥珀', '玫瑰'],
    16,
  ],
};
const skyKinds = new Set(['meteor', 'moon', 'moonlight', 'aurora']);

export function createWonders(context) {
  const {
    panel,
    fireworks,
    firePanel,
    canvas,
    pointAtEvent,
    redraw,
    reducedMotion,
    setMoonlight,
    directFestival,
    record,
  } = context;
  const hub = document.createElement('div');
  hub.className = 'wonder';
  panel.prepend(hub);
  hub.innerHTML = `
    <div class="wonder-list">${Object.entries(scenes)
      .map(
        ([id, [name, title, path]]) =>
          `<button data-wonder="${id}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg><span>${name}<small>${title}</small></span></button>`,
      )
      .join('')}</div>
    <button data-library hidden>‹　全部奇景</button>
    <section class="wonder-controls" hidden>
      <div class="wonder-play"><button data-wplay>▶ 播放</button><button data-wstop hidden>停止</button></div>
      <output data-whint></output>
      <div class="wonder-config">
        <label class="wonder-text">文字<input data-words maxlength="6" value="某處" placeholder="最多六字" autocomplete="off"></label>
        <div class="wonder-row"><select data-variant aria-label="樣式"></select>
          <label><span data-param></span><input data-amount type="range" min="0" max="100" value="65"></label></div>
        <div class="wonder-row"><label><input data-direct type="checkbox" ${reducedMotion ? '' : 'checked'}>電影運鏡</label>
          <label><input data-soft type="checkbox" ${reducedMotion ? 'checked' : ''}>柔和</label>
          <button data-record>＋ 加入電影</button></div>
      </div>
    </section>`;
  const get = (q) => hub.querySelector(q);
  const menu = get('.wonder-list'),
    controls = get('.wonder-controls'),
    back = get('[data-library]');
  const play = get('[data-wplay]'),
    stop = get('[data-wstop]'),
    hint = get('[data-whint]');
  const amount = get('[data-amount]'),
    variant = get('[data-variant]'),
    words = get('[data-words]');
  const direct = get('[data-direct]'),
    soft = get('[data-soft]'),
    add = get('[data-record]');
  const layers = new Map();
  let floorVisible;
  let kind = null,
    enabled = false,
    down = null,
    current = null,
    movieScene = null;
  const pick = (x, y) => {
    const r = canvas.getBoundingClientRect();
    return pointAtEvent({ clientX: r.left + x * r.width, clientY: r.top + y * r.height });
  };
  function center() {
    return pick(0.5, 0.5) || pick(0.5, 0.56) || pick(0.5, 0.43) || new THREE.Vector3(0, 0.025, 0);
  }
  function layer(id) {
    const create = skyKinds.has(id) ? createSky : id === 'cloud' ? createClouds : createLights;
    if (!layers.has(create)) layers.set(create, create(context));
    return layers.get(create);
  }
  function clear() {
    if (current) layer(current.id).clear();
    if (floorVisible !== undefined) {
      context.ground.visible = floorVisible;
      floorVisible = undefined;
    }
    current = null;
    movieScene = null;
    setMoonlight(0);
    down = null;
    redraw();
  }
  function settings(point = center(), x = 0.5, y = 0.21) {
    return {
      point,
      x,
      y,
      amount: +amount.value / 100,
      variant: +variant.value,
      soft: soft.checked,
      text: words.value.trim() || '某處',
      duration,
    };
  }
  function draw(id, t, opts) {
    if (skyKinds.has(id) && floorVisible === undefined) {
      floorVisible = context.ground.visible;
      context.ground.visible = false;
    }
    const fade = THREE.MathUtils.smoothstep;
    const dark =
      id === 'moonlight' ? 1 : id === 'meteor' && opts.preset ? fade(t, 1, 6) * (1 - fade(t, 19, 24)) : 0;
    setMoonlight(dark, opts.amount, opts.x);
    layer(id).render(id, t, opts);
  }
  function setPlaying(on) {
    controls.classList.toggle('performing', on);
    stop.hidden = !on;
    play.textContent = on ? '暫停' : `▶　${scenes[kind][1]}　·　24 秒`;
    back.hidden = on;
    if (!on) hint.textContent = scenes[kind][3];
  }
  function start(preset, opts = settings(current?.opts.point, current?.opts.x, current?.opts.y)) {
    if (preset || current?.opts.preset) clear();
    opts.preset = preset;
    const { point } = opts;
    const shot =
      preset && direct.checked
        ? directFestival({
            items: [{ x: point.x * 1000, y: -point.z * 1000, floor: point.y, height: 260, gap: duration }],
            finale: 21,
            pushUntil: 8,
            sweep: 2,
            turn: scenes[kind][6],
            kind,
          })
        : null;
    current = { id: kind, opts, shot, start: performance.now(), paused: null };
    setPlaying(preset);
    canvas.style.cursor = preset ? '' : 'crosshair';
    redraw();
  }
  function show(id) {
    clear();
    fireworks.setEnabled(false);
    kind = id;
    menu.hidden = !!id;
    firePanel.hidden = id !== 'fire';
    back.hidden = !id;
    controls.hidden = !id || id === 'fire';
    if (!id) return;
    const [name, , , help, param, variants] = scenes[id];
    back.textContent = '‹　全部奇景　 /　' + name;
    if (id === 'fire') {
      fireworks.setEnabled(true);
      return;
    }
    get('.wonder-text').hidden = id !== 'drone';
    get('[data-param]').textContent = param;
    variant.replaceChildren(...variants.map((label, i) => new Option(label, String(i))));
    amount.value = 65;
    hint.textContent = help;
    setPlaying(false);
    canvas.style.cursor = 'crosshair';
    if (skyKinds.has(kind) || kind === 'cloud') start(false);
  }
  menu.querySelectorAll('button').forEach((b) => (b.onclick = () => show(b.dataset.wonder)));
  back.onclick = () => show(null);
  add.hidden = !record;
  add.onclick = () =>
    record({
      kind,
      name: scenes[kind][0],
      turn: direct.checked ? scenes[kind][6] : 0,
      options: { ...(current?.opts || settings()), preset: true },
    });
  play.onclick = () => {
    if (!current?.opts.preset) return start(true);
    if (current.paused === null) {
      current.paused = performance.now();
      play.textContent = '繼續';
    } else {
      current.start += performance.now() - current.paused;
      current.paused = null;
      play.textContent = '暫停';
    }
    redraw();
  };
  function finish() {
    const options = current.opts;
    clear();
    setPlaying(false);
    canvas.style.cursor = 'crosshair';
    if (kind === 'moonlight') start(false, options);
  }
  stop.onclick = finish;
  function change() {
    const old = current?.opts;
    if (!old && kind === 'lantern') return;
    const opts = settings(old?.point, old?.x, old?.y);
    if (!current) start(false, opts);
    else {
      Object.assign(current.opts, opts);
      redraw();
    }
  }
  amount.oninput = soft.onchange = variant.onchange = change;
  words.oninput = () => {
    variant.value = '2';
    change();
  };
  function onDown(e) {
    if (enabled && !controls.hidden && !current?.opts.preset && e.button === 0) down = [e.clientX, e.clientY];
  }
  function onUp(e) {
    const press = down;
    down = null;
    if (!press || Math.hypot(press[0] - e.clientX, press[1] - e.clientY) > 6) return;
    const r = canvas.getBoundingClientRect();
    const point = skyKinds.has(kind) ? center() : pointAtEvent(e);
    if (!point) {
      hint.textContent = '請點選模型上的街道或屋頂。';
      return;
    }
    start(false, settings(point, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height));
    if (kind === 'lantern') hint.textContent = '天燈正在升空，繼續點選就能再放一批。';
  }
  canvas.addEventListener('pointerdown', onDown, true);
  canvas.addEventListener('pointerup', onUp, true);
  return {
    setEnabled(on) {
      enabled = on;
      show(null);
    },
    releaseShot() {
      if (current) current.shot = null;
    },
    seek(clip, t) {
      if (clip !== movieScene) {
        clear();
        if (!clip) return;
        movieScene = clip;
        current = {
          id: clip.kind,
          opts: { ...clip.options, point: new THREE.Vector3().copy(clip.options.point) },
        };
      }
      if (clip) draw(clip.kind, Math.min(duration - 0.001, t), current.opts);
    },
    update(now) {
      if (!enabled || !current || movieScene) return false;
      const t = Math.max(0, ((current.paused ?? now) - current.start) / 1000);
      const { id, opts, shot } = current;
      if (opts.preset) {
        const elapsed = Math.min(t, duration);
        shot?.(elapsed);
        const label = scenes[id][1] + '　' + Math.floor(elapsed) + ' / ' + duration + ' 秒';
        if (hint.textContent !== label) hint.textContent = label;
        if (t >= duration) {
          finish();
          hint.textContent = '演出結束，可重播或點選畫面。';
          return true;
        }
      }
      draw(id, t, opts);
      return current.paused === null;
    },
    dispose() {
      clear();
      canvas.removeEventListener('pointerdown', onDown, true);
      canvas.removeEventListener('pointerup', onUp, true);
      for (const l of layers.values()) l.dispose();
      hub.remove();
    },
  };
}
