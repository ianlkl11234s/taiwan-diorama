// 作品輸出：每種尺寸重新取景、以原尺寸重繪，不裁切同一張圖。
// 來源、時間與「示意」說明寫進 PNG 的文字欄位；關掉畫面上的落款時，出處仍跟著檔案走。
export const FORMATS = [
  { id: 'poster', name: '直式海報', ratio: '4:5', w: 2400, h: 3000, lift: 0 },
  { id: 'square', name: '方形', ratio: '1:1', w: 2048, h: 2048, lift: 0 },
  { id: 'desk', name: '電腦桌布', ratio: '16:9', w: 3840, h: 2160, lift: 0 },
  // 手機上緣有時鐘、下緣有操作列，主體放低一點，兩端留空。
  { id: 'phone', name: '手機桌布', ratio: '9:16', w: 1440, h: 2560, lift: 0.06 },
];

const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc = (bytes) => { let c = 0xffffffff; for (const b of bytes) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const SIGN = [137, 80, 78, 71, 13, 10, 26, 10];
export const isPNG = (bytes) => SIGN.every((v, i) => bytes[i] === v);

function chunk(type, data) {
  const out = new Uint8Array(12 + data.length), view = new DataView(out.buffer);
  view.setUint32(0, data.length); out.set([...type].map((c) => c.charCodeAt(0)), 4); out.set(data, 8);
  view.setUint32(8 + data.length, crc(out.subarray(4, 8 + data.length)));
  return out;
}
// iTXt：UTF-8 文字，中文不會變成亂碼。放在 IHDR 之後。
export function writeText(bytes, entries) {
  if (!isPNG(bytes)) throw new Error('不是 PNG');
  const enc = new TextEncoder(), list = Object.entries(entries).filter(([, v]) => v).map(([k, v]) => {
    const key = enc.encode(k), text = enc.encode(String(v)), data = new Uint8Array(key.length + 5 + text.length);
    data.set(key); data.set(text, key.length + 5);
    return chunk('iTXt', data);
  });
  const head = 8 + 12 + new DataView(bytes.buffer, bytes.byteOffset).getUint32(8), out = new Uint8Array(bytes.length + list.reduce((n, c) => n + c.length, 0));
  out.set(bytes.subarray(0, head)); let at = head;
  for (const c of list) { out.set(c, at); at += c.length; }
  out.set(bytes.subarray(head), at);
  return out;
}
// 重新讀回檔案，確認尺寸、文字與每一段的檢查碼。
export function inspect(bytes) {
  if (!isPNG(bytes)) throw new Error('不是 PNG');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), dec = new TextDecoder(), text = {};
  let at = 8, w = 0, h = 0, ended = false;
  while (at + 12 <= bytes.length) {
    const n = view.getUint32(at), type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    if (at + 12 + n > bytes.length || view.getUint32(at + 8 + n) !== crc(bytes.subarray(at + 4, at + 8 + n))) throw new Error(`${type} 損毀`);
    if (type === 'IHDR') { w = view.getUint32(at + 8); h = view.getUint32(at + 12); }
    if (type === 'iTXt') { const d = bytes.subarray(at + 8, at + 8 + n), z = d.indexOf(0); text[dec.decode(d.subarray(0, z))] = dec.decode(d.subarray(z + 5)); }
    if (type === 'IEND') { ended = true; break; }
    at += 12 + n;
  }
  if (!ended) throw new Error('檔案不完整');
  return { w, h, text };
}

// 換畫幅時相機該退多少：沿用 setView 對窄畫面的倍率，讓同一塊模型在直幅裡仍然完整。
export const widen = (from, to) => Math.max(1, 0.85 / to) / Math.max(1, 0.85 / from);

// 輸出前給使用者看的清單：會寫進圖面與檔案的資訊。
export function included({ title, coords, time, source, mark }) {
  return [mark && title ? `地名：${title}` : '', mark && coords ? `座標：${coords}` : '', mark && time ? `時間：${time}` : '', `檔案內附資料來源${source ? '與回放時刻' : ''}`].filter(Boolean);
}

// 右下角的小落款。尺寸跟著短邊走，直幅與橫幅讀起來一樣大。
export function drawMark(ctx, w, h, { title, sub, dark, lift = 0 }) {
  const k = Math.min(w, h) / 1440, x = w - 56 * k, y = h - (lift ? h * 0.075 : 52 * k), face = '"PingFang TC","Noto Sans TC",sans-serif';
  ctx.save();
  ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic';
  // 字色看底下的實際亮度；底色介於中間或太花時，再用同色調的柔邊把字托出來。
  ctx.font = `400 ${17 * k}px ${face}`; const wide = ctx.measureText?.(sub)?.width || 420 * k;
  ctx.font = `500 ${30 * k}px ${face}`; const span = Math.min(x, Math.max(wide, ctx.measureText?.(title)?.width || 0) + 12 * k);
  const under = markTone(ctx, x - span, y - 62 * k, span, 72 * k), light = under ? under.mean < 0.2 : dark, halo = under ? Math.min(1, Math.max(under.spread * 3.2, 1 - Math.abs(under.mean - 0.2) * 5)) : 0;   // 0.2 是深字與淺字對比相等的亮度
  const ink = light ? '246,244,238' : '30,30,28';
  if (halo > 0.05) { ctx.shadowColor = light ? `rgba(18,18,20,${(0.75 * halo).toFixed(2)})` : `rgba(248,246,240,${(0.85 * halo).toFixed(2)})`; ctx.shadowBlur = 16 * k; }
  for (let i = 0; i < (halo > 0.05 ? 2 : 1); i++) {
    ctx.fillStyle = `rgba(${ink},.94)`; ctx.font = `500 ${30 * k}px ${face}`; ctx.fillText(title, x, y - 28 * k);
    ctx.fillStyle = `rgba(${ink},.82)`; ctx.font = `400 ${17 * k}px ${face}`; ctx.fillText(sub, x, y);
  }
  ctx.restore();
  return { light, halo };
}
// 落款底下的相對亮度（WCAG 定義）與起伏；取不到像素時回傳 null，由呼叫端的主題深淺決定。
export function markTone(ctx, x, y, w, h) {
  try {
    const d = ctx.getImageData(Math.max(0, Math.floor(x)), Math.max(0, Math.floor(y)), Math.max(1, Math.floor(w)), Math.max(1, Math.floor(h))).data, lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    let n = 0, s = 0, q = 0; for (let i = 0; i < d.length; i += 4 * 37) { const v = 0.2126 * lin(d[i]) + 0.7152 * lin(d[i + 1]) + 0.0722 * lin(d[i + 2]); n++; s += v; q += v * v; }
    return n ? { mean: s / n, spread: Math.sqrt(Math.max(0, q / n - (s / n) ** 2)) } : null;
  } catch { return null; }
}
