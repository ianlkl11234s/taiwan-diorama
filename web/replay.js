// 資料回放：把有來源、有時間的小切片換成檢視器看得懂的太陽、風、雲與雨。
// 粗格點與單一測站只決定整塊地景的氣氛，不推算逐街風況；離線回放一律標明資料時間，不稱為即時。
export const SCHEMA = 'somewhere-world/1';
export const KINDS = { observation: '實測', analysis: '模式分析', forecast: '模式預報', astronomical: '天文推算', artistic: '示意' };
// 狀態由可信到不可信。expired 保留最後一筆並提示；outside 與 missing 不給數值。
export const STATUS = { observed: '當時紀錄', interpolated: '兩筆紀錄之間內插', daily: '當日統計', expired: '資料已過期，沿用最後一筆', outside: '不在資料範圍', missing: '缺值' };
const RAD = Math.PI / 180, HOUR = 3600000, MIN = 60000;
const mod = (a, n) => ((a % n) + n) % n;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

// 氣象風向是來向；向量是去向（u 向東、v 向北）。
export const windToUV = (speed, from) => [-speed * Math.sin(from * RAD), -speed * Math.cos(from * RAD)];
export function uvToWind(u, v) {
  const speed = Math.hypot(u, v);
  return speed < 0.05 ? { speed: 0, from: null, to: null } : { speed, from: mod(Math.atan2(-u, -v) / RAD, 360), to: mod(Math.atan2(u, v) / RAD, 360) };
}
// 場景座標：X 向東、Z 向南。
export const sceneVector = (u, v) => { const L = Math.hypot(u, v); return L < 0.05 ? null : [u / L, -v / L]; };
export const kilometres = (a, b) => { const k = Math.cos((a.lat + b.lat) / 2 * RAD); return Math.hypot((a.lon - b.lon) * k, a.lat - b.lat) * 111.32; };

const NEED = ['source_id', 'title', 'attribution', 'license', 'kind', 'timezone', 'resolution', 'units', 'missing', 'quality', 'version', 'valid_for_min'];
export function checkSlice(s) {
  if (s?.schema !== SCHEMA) throw new Error('資料格式版本不符');
  for (const k of NEED) if (s[k] === undefined || s[k] === '' || s[k] === null) throw new Error(`資料缺少 ${k}`);
  if (!KINDS[s.kind]) throw new Error(`不認得的資料類型 ${s.kind}`);
  if (s.kind === 'forecast' && !s.issued_at) throw new Error('預報需要起報時間');
  if (!s.samples && !s.frames) throw new Error('沒有任何時間點');
  if (s.samples && !(s.place?.radius_km > 0)) throw new Error('測站資料需要代表範圍');
  if (s.frames && !(s.extent?.length === 4 && s.grid)) throw new Error('格點資料需要範圍與網格');
  const times = (s.samples || s.frames).map((x) => Date.parse(x.valid_at));
  if (times.some((t) => !Number.isFinite(t))) throw new Error('有效時間無法解讀');
  if (times.some((t, i) => i && t < times[i - 1])) throw new Error('時間點沒有依序排列');
  return s;
}
export const covers = (s, at) => s.place ? kilometres(s.place, at) <= s.place.radius_km : at.lon >= s.extent[0] && at.lat >= s.extent[1] && at.lon <= s.extent[2] && at.lat <= s.extent[3];

function gridUV(s, frame, { lon, lat }) {
  const { lon0, lat0, step, cols, rows } = s.grid, x = clamp((lon - lon0) / step, 0, cols - 1), y = clamp((lat0 - lat) / step, 0, rows - 1);
  const c = Math.min(cols - 2, Math.floor(x)), r = Math.min(rows - 2, Math.floor(y)), a = x - c, b = y - r;
  let u = 0, v = 0, w = 0;
  for (const [i, j, k] of [[r, c, (1 - a) * (1 - b)], [r, c + 1, a * (1 - b)], [r + 1, c, (1 - a) * b], [r + 1, c + 1, a * b]]) {
    const n = i * cols + j; if (!Number.isFinite(frame.u[n]) || !Number.isFinite(frame.v[n])) continue;
    u += frame.u[n] * k; v += frame.v[n] * k; w += k;
  }
  return w > 0.5 ? [u / w, v / w] : null;    // 缺值超過一半就當缺值，不補零
}
const pointUV = (x) => Number.isFinite(x?.speed) && (x.speed < 0.05 || Number.isFinite(x.from_deg)) ? windToUV(x.speed, x.from_deg ?? 0) : null;
const dayOf = (ms, offset = 8) => new Date(ms + offset * HOUR).toISOString().slice(0, 10);

// 取某地某時的風。先內插向量再換角度，跨過正北不會繞一整圈。
export function windAt(s, at, ms) {
  if (!covers(s, at)) return { status: 'outside' };
  const list = (s.samples || s.frames).map((x) => ({ t: Date.parse(x.valid_at), uv: s.grid ? gridUV(s, x, at) : pointUV(x), stat: x.stat })).filter((x) => x.uv);
  const give = (uv, status, more) => ({ status, u: uv[0], v: uv[1], ...uvToWind(...uv), ...more });
  const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
  const hold = s.valid_for_min * MIN, day = s.days?.find((d) => d.date === dayOf(ms)), base = pointUV(day?.wind);
  if (!list.length && !base) return { status: 'missing' };
  let i = -1; list.forEach((x, k) => { if (x.t <= ms) i = k; });
  const a = list[i], b = list[i + 1];
  if (a && b && b.t - a.t <= (s.max_gap_min || 180) * MIN) { const k = (ms - a.t) / (b.t - a.t || 1); return give(mix(a.uv, b.uv, k), k === 0 ? 'observed' : 'interpolated', { valid_at: k < 0.5 ? a.t : b.t }); }
  const near = [a, b].filter(Boolean).sort((p, q) => Math.abs(p.t - ms) - Math.abs(q.t - ms))[0], gap = near ? Math.abs(near.t - ms) : Infinity;
  if (base) {   // 有當日統計時，靠近紀錄時刻才採用該筆，之間平滑過渡
    const k = 1 - clamp((gap - hold * 0.6) / (hold * 1.4)), w = k * k * (3 - 2 * k);
    return w > 0.5 ? give(mix(base, near.uv, w), 'observed', { valid_at: near.t, stat: near.stat }) : give(w ? mix(base, near.uv, w) : base, 'daily', { valid_at: Date.parse(day.date + 'T00:00:00+08:00'), stat: day.wind.stat });
  }
  if (gap <= hold) return give(near.uv, 'observed', { valid_at: near.t, stat: near.stat });
  return a ? give(a.uv, 'expired', { valid_at: a.t, stat: a.stat }) : { status: 'missing' };
}

// 太陽位置（NOAA 簡式，臺灣範圍誤差小於 0.1 度）。方位角自正北順時針。
export function solar(ms, lon, lat) {
  const d = ms / 86400000 - 10957.5, g = (357.529 + 0.98560028 * d) * RAD, q = 280.459 + 0.98564736 * d, L = (q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * RAD, e = (23.439 - 0.00000036 * d) * RAD;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), dec = Math.asin(Math.sin(e) * Math.sin(L)), H = mod((18.697374558 + 24.06570982441908 * d) * 15 + lon - ra / RAD + 180, 360) - 180;
  const h = H * RAD, p = lat * RAD, el = Math.asin(Math.sin(p) * Math.sin(dec) + Math.cos(p) * Math.cos(dec) * Math.cos(h));
  const az = Math.atan2(-Math.sin(h), Math.tan(dec) * Math.cos(p) - Math.sin(p) * Math.cos(h));
  return { az: mod(az / RAD, 360), el: el / RAD + (el > -0.02 ? 0.0167 / Math.tan((el / RAD + 7.31 / (el / RAD + 4.4)) * RAD) : 0) };
}
export function sunTimes(date, lon, lat) {
  const t0 = Date.parse(date + 'T00:00:00+08:00'); let rise = null, set = null, prev = solar(t0, lon, lat).el;
  for (let m = 5; m <= 1440; m += 5) { const el = solar(t0 + m * MIN, lon, lat).el, at = t0 + (m - 5 * (el + 0.27) / (el - prev || 1)) * MIN; if (prev < -0.27 && el >= -0.27) rise = at; if (prev >= -0.27 && el < -0.27) set = at; prev = el; }
  return { rise, set };
}
// 檢視器時間軸 0–0.8 為 06:00–18:00，0.8–1 為 18:00–24:00。
export const clockHours = (T) => T <= 0.8 ? 6 + T * 15 : 18 + (T - 0.8) * 30;

// 一處一時的完整狀態。畫面參數與原始數值並列，說明文字只由資料產生。
export function worldState(s, at, date, T) {
  const ms = Date.parse(date + 'T00:00:00+08:00') + clockHours(T) * HOUR, sun = solar(ms, at.lon, at.lat), wind = windAt(s, at, ms), day = s.days?.find((d) => d.date === date);
  const inside = covers(s, at), cloud = inside && Number.isFinite(day?.cloud_tenths) ? day.cloud_tenths : null, wet = inside && day?.rain?.wettest_hour_end ? Date.parse(day.rain.wettest_hour_end) : null;
  const rainMm = wet && ms > wet - HOUR && ms <= wet ? day.rain.wettest_hour_mm : 0, vec = Number.isFinite(wind.u) ? sceneVector(wind.u, wind.v) : null;
  return {
    ms, sun, wind, cloud, rainMm, sunshine: inside ? day?.sunshine_h ?? null : null, trace: !!(inside && day?.rain?.trace),
    look: {
      sunAz: sun.az, sunEl: sun.el, night: 1 - smooth(-7, 2, sun.el),
      windDir: vec, windAmp: Number.isFinite(wind.speed) ? clamp(wind.speed / 3.4, 0, 2.6) : null,   // 3.4 m/s＝樹葉與小枝不停搖動，對應原本的示意強度
      cloud: cloud === null ? null : clamp(cloud / 10 * 0.8, 0, 0.8), rain: rainMm ? clamp(0.25 + rainMm / 12, 0, 0.9) : 0,
    },
  };
}
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

const POINTS = ['北', '北北東', '東北', '東北東', '東', '東南東', '東南', '南南東', '南', '南南西', '西南', '西南西', '西', '西北西', '西北', '北北西'];
export const compass = (deg) => deg === null ? '靜風' : POINTS[Math.round(deg / 22.5) % 16] + '風';
export const stamp = (ms) => { const t = new Date(ms + 8 * HOUR).toISOString(); return `${t.slice(0, 10).replaceAll('-', '/')} ${t.slice(11, 16)}`; };
// 模式分析場不是測站紀錄，說明文字要分開。
export const basis = (s, w) => w.stat || (w.status === 'observed' && s.kind !== 'observation' ? `該時刻的${KINDS[s.kind]}` : STATUS[w.status]);
export function describe(s, st) {
  const w = st.wind, lines = [];
  if (w.status === 'outside') lines.push('這個地點不在資料範圍內，風與雲維持示意。');
  else if (w.status === 'missing') lines.push('這個時間沒有風的紀錄，維持示意。');
  else lines.push(`${compass(w.from)} ${w.speed.toFixed(1)} m/s（${basis(s, w)}${w.status === 'expired' ? '，' + STATUS.expired : ''}）`);
  if (st.cloud !== null) lines.push(`雲量 ${st.cloud.toFixed(1)}／10（當日平均）`);
  if (st.rainMm) lines.push(`降雨 ${st.rainMm} mm／小時`); else if (st.trace) lines.push('當日有雨跡，畫面不下雨');
  lines.push(`太陽高度 ${st.sun.el.toFixed(0)}°，方位 ${st.sun.az.toFixed(0)}°（天文推算）`);
  return { lines, badge: `資料回放・${stamp(st.ms)}`, source: `${KINDS[s.kind]}｜${s.title}`, credit: s.attribution };
}

// 切換地點時舊請求可能較晚回來。每次載入發一張號碼牌，只有最後一張能寫入。
export function createReplay(load) {
  let ticket = 0, slice = null, place = null, date = null;
  return {
    async open(id, at) {
      const mine = ++ticket; slice = null; place = null; date = null;
      const raw = await load(id);
      if (mine !== ticket) return { stale: true };
      slice = checkSlice(raw); place = at; date = this.dates()[0];
      return { ok: true, covered: covers(slice, at) };
    },
    close() { ticket++; slice = null; place = null; date = null; },
    dates: () => slice ? [...new Set((slice.days?.map((d) => d.date) || []).concat(slice.days ? [] : (slice.frames || slice.samples).map((x) => dayOf(Date.parse(x.valid_at)))))] : [],
    pick(d) { if (slice && this.dates().includes(d)) date = d; return date; },
    get active() { return !!slice; }, get slice() { return slice; }, get date() { return date; },
    at: (T) => slice ? worldState(slice, place, date, T) : null,
    text: (T) => slice ? describe(slice, worldState(slice, place, date, T)) : null,
  };
}
