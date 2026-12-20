import * as THREE from 'three';
import { createSky } from './wonder-sky.js';
import { createLights } from './wonder-lights.js';
import { createDrones } from './wonder-drones.js';
import { createClouds } from './wonder-clouds.js';
import { createAdjustments } from './wonder-controls.js';
import './wonders.css';

const duration = 24;
const scenes = {
  fire: ['煙火', '花火大會', 'M12 2v6m0 8v6M2 12h6m8 0h6M5 5l4 4m6 6 4 4M5 19l4-4m6-6 4-4'],
  lantern: [
    '天燈節',
    '萬家燈海',
    'M6 4Q12 1 18 4L16 17Q12 19 8 17ZM8 15h8M12 10q-3 4 0 5 3-1 0-5M12 18v4',
    '寫下願望後點模型放飛，或直接從畫面中央放飛。',
    '燈海密度',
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
    '點模型選擇升空位置，在進階調整編排演出順序。',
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
    '點街區移動雲霧中心，拖曳滑桿調整霧層。',
    '雲量',
    ['銀霧', '靛紫', '暮金'],
    -26,
  ],
  moonlight: [
    '月光',
    '全城熄燈',
    'M20 15A9 9 0 0 1 9 3a9 9 0 1 0 11 12ZM17 3v6m-3-3h6',
    '點天空改變月光方向，可調整城市熄燈比例。',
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
      <label class="wonder-text wish-entry" hidden>願望<input data-wish autocomplete="off" maxlength="12" placeholder="寫在天燈上，最多 12 字"><small data-length>0/12</small></label>
      <div class="wonder-play"><button data-release hidden>放一盞</button><button data-wplay>▶ 播放</button><button data-wstop hidden>停止</button></div>
      <output data-whint></output>
      <div class="wonder-config">
        <label class="wonder-text drone-entry">文字<input data-words maxlength="6" value="某處" placeholder="最多六字" autocomplete="off"></label>
        <div data-cloud-modes hidden>${['平流薄霧', '山谷湧雲', '旋流雲海'].map((label, i) => `<button data-cloud-mode="${i}" aria-pressed="${i === 0}">${label}</button>`).join('')}</div>
        <div class="wonder-row"><select data-variant aria-label="樣式"></select>
          <label><span data-param></span><input data-amount type="range" min="0" max="100" value="65"></label></div>
        <div class="cloud-tuning" hidden>
          <label>霧頂<input type="range" data-height min="12" max="85" value="42"><output>42 m</output></label>
          <label>風速<input type="range" data-speed min="0" max="2" step=".1" value="1"><output>1.0×</output></label>
          <label>風向<input type="range" data-wind min="0" max="360" step="5" value="330"><output>330°</output></label>
        </div>
        <div class="wonder-row"><label><input data-direct type="checkbox" ${reducedMotion ? '' : 'checked'}><span data-direct-label>電影運鏡</span></label>
          <label><input data-soft type="checkbox" ${reducedMotion ? 'checked' : ''}>柔和</label>
          <button data-record>＋ 加入電影</button></div>
      </div>
      <details class="wonder-advanced"></details>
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
  const wish = get('[data-wish]'),
    mist = get('[data-height]'),
    speed = get('[data-speed]'),
    wind = get('[data-wind]');
  const advanced = createAdjustments(get('.wonder-advanced'), change, scenes.drone[5]);
  const cloudButtons = [...hub.querySelectorAll('[data-cloud-mode]')];
  let cloudMode = 0;
  const wishText = () => wish.value.trim();
  const layers = new Map();
  const release = get('[data-release]');
  const { model, camera, span, bearing } = context;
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
    const create = skyKinds.has(id)
      ? createSky
      : id === 'cloud'
        ? createClouds
        : id === 'drone'
          ? createDrones
          : createLights;
    if (!layers.has(create)) layers.set(create, create(context));
    return layers.get(create);
  }
  function clear() {
    if (current) layer(current.id).clear();
    current = null;
    movieScene = null;
    setMoonlight(0);
    down = null;
    redraw();
  }
  // Resolve one point on a vertical plane behind the city. Store it once,
  // never recompute it from the camera while orbiting or scrubbing a shot.
  function skyAnchor(yaw, event) {
    const rear = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const base = rear.clone().multiplyScalar(-span * (kind === 'meteor' ? 0.07 : 0.23));
    const surface = context.terrainAt(base.x, base.z);
    const min = kind === 'aurora' ? 0.26 : 0.16;
    base.y = surface + span * (kind === 'moonlight' ? 0.29 : 0.365);
    if (!event) return base;
    const rect = canvas.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(
      {
        x: (2 * (event.clientX - rect.left)) / rect.width - 1,
        y: 1 - (2 * (event.clientY - rect.top)) / rect.height,
      },
      camera,
    );
    ray.ray.applyMatrix4(model.matrixWorld.clone().invert());
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(rear, base);
    const hit = ray.ray.intersectPlane(plane, new THREE.Vector3());
    if (!hit) return base;
    const right = new THREE.Vector3(rear.z, 0, -rear.x);
    base.addScaledVector(right, THREE.MathUtils.clamp(hit.dot(right), -0.48 * span, 0.48 * span));
    base.y = THREE.MathUtils.clamp(hit.y, surface + min * span, surface + 0.58 * span);
    return base;
  }
  function settings(point = center(), previous, event) {
    const yaw = previous?.yaw ?? bearing();
    return {
      point,
      yaw,
      anchor: previous?.anchor ?? (skyKinds.has(kind) ? skyAnchor(yaw, event) : null),
      ...advanced.values(),
      amount: +amount.value / 100,
      variant: +variant.value,
      soft: soft.checked,
      text: words.value.trim() || '某處',
      ...(kind === 'lantern' ? { wish: wishText() } : {}),
      ...(kind === 'cloud'
        ? { cloudMode, cloudHeight: +mist.value, cloudSpeed: +speed.value, cloudWind: +wind.value }
        : {}),
      duration,
    };
  }
  function draw(id, t, opts) {
    const fade = THREE.MathUtils.smoothstep;
    const dark =
      id === 'moonlight' ? 1 : id === 'meteor' && opts.preset ? fade(t, 1, 6) * (1 - fade(t, 19, 24)) : 0;
    const lightAz = opts.anchor ? THREE.MathUtils.radToDeg(Math.atan2(opts.anchor.x, -opts.anchor.z)) : 215;
    setMoonlight(dark, opts.amount, lightAz, opts.shadowStrength, opts.blackout);
    return layer(id).render(id, t, opts);
  }
  function setPlaying(on) {
    controls.classList.toggle('performing', on);
    stop.hidden = !on;
    release.hidden = kind !== 'lantern' || on;
    get('.wish-entry').hidden = kind !== 'lantern' || on;
    release.textContent = wishText() ? '放飛願望' : '放一盞';
    play.textContent = on ? '暫停' : `▶　${scenes[kind][1]}　·　24 秒`;
    back.hidden = on;
    if (!on) hint.textContent = scenes[kind][3];
  }
  function start(preset, opts = settings(current?.opts.point, current?.opts)) {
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
    advanced.select(id);
    get('.drone-entry').hidden = id !== 'drone';
    get('[data-cloud-modes]').hidden = get('.cloud-tuning').hidden = id !== 'cloud';
    get('[data-direct-label]').textContent = id === 'lantern' && wishText() ? '跟拍天燈' : '電影運鏡';
    controls.classList.toggle('is-cloud', id === 'cloud');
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
      options: { ...settings(current?.opts.point, current?.opts), preset: true },
    });
  play.onclick = () => {
    if (!current?.opts.preset) {
      const options = settings(current?.opts.point, current?.opts);
      if (kind === 'lantern') options.wish = '';
      return start(true, options);
    }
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
    if (options.wish && current.shot) current.shot(24, options.point);
    clear();
    setPlaying(false);
    canvas.style.cursor = 'crosshair';
    if (kind === 'moonlight' || kind === 'cloud') start(false, options);
  }
  stop.onclick = finish;
  function change() {
    const old = current?.opts;
    if (!old && kind === 'lantern') return;
    const opts = settings(old?.point, old);
    if (!current) start(false, opts);
    else {
      if (kind === 'lantern') opts.wish = old.wish;
      Object.assign(current.opts, opts);
      redraw();
    }
  }
  amount.oninput = soft.onchange = variant.onchange = change;
  wish.oninput = () => {
    get('[data-length]').textContent = Array.from(wish.value).length + '/12';
    release.textContent = wishText() ? '放飛願望' : '放一盞';
    get('[data-direct-label]').textContent = wishText() ? '跟拍天燈' : '電影運鏡';
    hint.textContent = wishText() ? '點街道選起點，或按「放飛願望」從中央升空。' : scenes.lantern[3];
  };
  wish.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.isComposing && wishText()) {
      e.preventDefault();
      wish.blur();
      release.click();
    }
  };
  cloudButtons.forEach(
    (b, i) =>
      (b.onclick = () => {
        cloudMode = i;
        cloudButtons.forEach((other, j) => other.setAttribute('aria-pressed', String(i === j)));
        change();
      }),
  );
  for (const control of [mist, speed, wind]) {
    control.oninput = () => {
      control.nextElementSibling.textContent =
        control === mist
          ? mist.value + ' m'
          : control === speed
            ? (+speed.value).toFixed(1) + '×'
            : wind.value + '°';
      change();
    };
  }
  words.oninput = () => {
    variant.value = '2';
    change();
  };
  function letGo(point) {
    const opts = settings(point);
    if (opts.wish && !current?.opts.preset) return start(true, opts);
    if (!current) start(false, opts);
    else if (!current.opts.preset) current.opts = opts;
    const elapsed = Math.max(0, (performance.now() - current.start) / 1000);
    layer('lantern').release(point, elapsed, opts);
    if (!current.opts.preset) hint.textContent = '你的天燈正隨風升起。再點一次可放下一盞。';
    redraw();
  }
  release.onclick = () => letGo(center());
  function onDown(e) {
    if (
      enabled &&
      !controls.hidden &&
      (!current?.opts.preset || kind === 'cloud' || (kind === 'lantern' && current.paused === null)) &&
      e.button === 0
    )
      down = [e.clientX, e.clientY];
  }
  function onUp(e) {
    const press = down;
    down = null;
    if (!press || Math.hypot(press[0] - e.clientX, press[1] - e.clientY) > 6) return;
    const point = skyKinds.has(kind) ? center() : pointAtEvent(e);
    if (!point) {
      hint.textContent = '請點選模型上的街道或屋頂。';
      return;
    }
    if (kind === 'lantern') letGo(point);
    else if (kind === 'cloud' && current?.opts.preset) {
      current.opts.point = point;
      redraw();
    } else start(false, settings(point, null, e));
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
          opts: {
            ...clip.options,
            point: new THREE.Vector3().copy(clip.options.point),
            anchor: clip.options.anchor && new THREE.Vector3().copy(clip.options.anchor),
          },
        };
      }
      if (clip) return draw(clip.kind, Math.min(duration - 0.001, t), current.opts);
    },
    update(now) {
      if (!enabled || !current || movieScene) return false;
      const t = Math.max(0, ((current.paused ?? now) - current.start) / 1000);
      const { id, opts, shot } = current;
      if (opts.preset) {
        const elapsed = Math.min(t, duration);
        const title = opts.wish ? (elapsed < 10 ? '願望升空' : '萬家燈海') : scenes[id][1];
        const label = title + '　' + Math.floor(elapsed) + ' / ' + duration + ' 秒';
        if (hint.textContent !== label) hint.textContent = label;
        if (t >= duration) {
          if (id === 'lantern') {
            // Personal lanterns released near the finale keep their own flight time.
            current.shot = null;
            opts.preset = false;
            layer(id).endShow();
            setPlaying(false);
            canvas.style.cursor = 'crosshair';
            draw(id, t, opts);
          } else finish();
          hint.textContent = '演出結束，可重播或點選畫面。';
          return true;
        }
      }
      const tracked = draw(id, t, opts);
      shot?.(t, tracked);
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
