// 作品輸出的檔案檢查：尺寸表、文字欄位、檢查碼、損毀偵測。
import assert from 'node:assert/strict';
import { FORMATS, writeText, inspect, widen, included } from '../../web/print.js';
const png = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));
const out = writeText(png, { Title: '九份・傍晚', Source: '© OpenStreetMap contributors (ODbL)；地形：內政部 20 m DTM', Empty: '' });
const read = inspect(out);
assert.deepEqual([read.w, read.h], [1, 1]);
assert.equal(read.text.Title, '九份・傍晚');
assert.match(read.text.Source, /內政部/);
assert.ok(!('Empty' in read.text));
assert.throws(() => inspect(out.subarray(0, out.length - 6)), /不完整|損毀/);
const broken = out.slice(); broken[60] ^= 1; assert.throws(() => inspect(broken), /損毀/);
assert.throws(() => writeText(new Uint8Array(20), {}), /不是 PNG/);
for (const f of FORMATS) {
  const [a, b] = f.ratio.split(':').map(Number);
  assert.ok(Math.abs(f.w / f.h - a / b) < 0.01, `${f.id} 尺寸與比例不符`);
  assert.ok(Math.max(f.w, f.h) <= 4096, `${f.id} 超過常見貼圖上限`);
}
assert.ok(widen(1.6, 0.5625) > 1.4 && widen(0.5625, 0.5625) === 1 && widen(1.6, 1.78) === 1);
assert.ok(!included({ title: '家', coords: '25.0,121.5', mark: false }).join().includes('25.0'));
console.log('作品輸出通過：尺寸表、中文欄位、檢查碼、缺尾與改字都抓得到');
