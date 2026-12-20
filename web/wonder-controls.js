// Fields are scoped to one wonder. Movie clips receive plain values, never live controls.
const fields = {
  lantern: [
    ['windAngle', '風向', 0, 360, 5, 335, '°'],
    ['windSpeed', '風速', 0, 3],
    ['liftSpeed', '升空速度', 0.5, 1.6],
    ['sway', '起伏幅度', 0, 2],
  ],
  meteor: [
    ['meteorSpeed', '速度', 0.4, 2],
    ['tailLength', '尾跡長度', 0.3, 2],
    ['meteorLight', '亮度', 0.25, 2, 0.05],
    ['giantRate', '巨型流星', 0, 1, 0.01, 0.12, '%'],
  ],
  drone: [
    ['droneHeight', '高度', 0.7, 1.45, 0.05],
    ['droneYaw', '朝向', -180, 180, 5, 0, '°'],
    ['droneColor', '燈色', ['自動', '暖金', '冰藍', '玫紅', '玉綠']],
    ['transitionSpeed', '轉場速度', 0.5, 2],
  ],
  aurora: [
    ['auroraHeight', '高度偏移', -0.12, 0.12, 0.01, 0, '%'],
    ['auroraWidth', '光幕寬度', 0.5, 1.4],
    ['wave', '波幅', 0.2, 2],
    ['flow', '流速', 0, 2],
  ],
  moon: [
    ['moonPhase', '月相', 0, 1, 0.01, 0.5, 'phase'],
    ['halo', '光暈', 0, 2],
    ['riseSpeed', '月升速度', 0.5, 2],
    ['moonDirection', '月升方向', ['左上', '直上', '右上'], -1],
  ],
  cloud: [
    ['coverage', '覆蓋範圍', 0.2, 1.4],
    ['dissolve', '演出消散速度', 0.5, 2],
  ],
  moonlight: [
    ['starDensity', '星空密度', 0, 2],
    ['shadowStrength', '陰影強度', 0, 1, 0.05, 1, '%'],
    ['blackout', '城市熄燈', 0, 1, 0.05, 1, '%'],
  ],
};
function format(v, unit) {
  if (unit === 'phase')
    return ['新月', '眉月', '上弦', '盈凸', '滿月', '虧凸', '下弦', '殘月', '新月'][Math.round(v * 8)];
  if (unit === '%') return Math.round(v * 100) + '%';
  return v + unit;
}
export function createAdjustments(panel, change, formations) {
  const cache = new Map();
  let state, kind;
  function sequence() {
    const list = panel.querySelector('[data-order]');
    const order = state.order;
    list.replaceChildren();
    order.forEach((value, i) => {
      const row = document.createElement('div');
      row.innerHTML = `<span>${i + 1}</span><select aria-label="第 ${i + 1} 段隊形"></select><button aria-label="上移第 ${i + 1} 段">↑</button><button aria-label="下移第 ${i + 1} 段">↓</button><button aria-label="刪除第 ${i + 1} 段">×</button>`;
      const select = row.querySelector('select');
      formations.forEach((name, j) => select.add(new Option(name, j)));
      select.value = value;
      select.onchange = () => {
        order[i] = +select.value;
        change();
      };
      const [up, down, del] = row.querySelectorAll('button');
      up.disabled = i === 0;
      down.disabled = i === order.length - 1;
      del.disabled = order.length === 1;
      function move(to) {
        const [item] = order.splice(i, 1);
        if (to !== null) order.splice(to, 0, item);
        sequence();
        change();
      }
      up.onclick = () => move(i - 1);
      down.onclick = () => move(i + 1);
      del.onclick = () => move(null);
      list.append(row);
    });
    const add = panel.querySelector('[data-formation]');
    add.disabled = order.length >= 6;
    add.onclick = () => {
      order.push((order.at(-1) + 1) % formations.length);
      sequence();
      change();
    };
  }
  function show(id) {
    kind = id;
    state = cache.get(id) ?? (id === 'drone' ? { order: [0, 1, 2] } : {});
    cache.set(id, state);
    panel.innerHTML = '<summary>進階調整</summary>';
    for (const [key, label, min, max, step = 0.1, initial = 1, unit = '×'] of fields[id]) {
      const row = document.createElement('label');
      row.textContent = label;
      const choice = Array.isArray(min);
      const input = document.createElement(choice ? 'select' : 'input');
      input.dataset.opt = key;
      row.append(input);
      if (choice) min.forEach((name, i) => input.add(new Option(name, i + (max ?? 0))));
      else {
        Object.assign(input, { type: 'range', min, max, step });
        row.append(document.createElement('output'));
      }
      input.value = state[key] ?? (choice ? 0 : initial);
      function update() {
        state[key] = +input.value;
        if (!choice) {
          const text = format(state[key], unit);
          row.lastChild.textContent = text;
          input.setAttribute('aria-valuetext', text);
        }
      }
      update();
      input.oninput = () => {
        update();
        change();
      };
      panel.append(row);
    }
    if (id === 'drone') {
      panel.insertAdjacentHTML(
        'beforeend',
        '<strong>演出順序 · 24 秒</strong><div data-order></div><button data-formation>＋ 新增隊形</button>',
      );
      sequence();
    }
    panel.insertAdjacentHTML('beforeend', '<button data-reset>恢復預設</button>');
    panel.querySelector('[data-reset]').onclick = () => {
      cache.delete(kind);
      show(kind);
      change();
    };
  }
  return {
    select(id) {
      panel.open = false;
      show(id);
    },
    values() {
      return { ...state, ...(state.order ? { order: [...state.order] } : {}) };
    },
  };
}
