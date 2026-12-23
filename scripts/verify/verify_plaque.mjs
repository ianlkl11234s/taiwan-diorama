// 底座銘牌的純函式檢查（不開瀏覽器）：node scripts/verify/verify_plaque.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createPlaque, plaqueText, plaqueSide, plaqueTone } from '../../web/plaque.js';
import { STYLES } from '../../web/styles.js';
assert.deepEqual(plaqueText('九份・金瓜石｜測試', 4000), { name: '九份・金瓜石', sub: '4 公里見方' });
assert.deepEqual(plaqueText('信義（象山）', 2400), { name: '信義', sub: '2.4 公里見方' });
assert.equal(plaqueText('', 800).name, '某處'); assert.equal(plaqueText(null, 800).name, '某處');
assert.deepEqual([0, 44, 46, 180, 270, 359, -90, 720].map(plaqueSide), [0, 0, 1, 2, 3, 0, 3, 0]);
// 牌面與刻字要讀得到：對比至少 4.5。
const lum = (h) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
for (const st of STYLES) { const t = plaqueTone(st.id), a = lum(t.plate), b = lum(t.ink), r = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); assert(r >= 4.5, `${st.id} 對比 ${r.toFixed(1)}`); }
// 座標屬敏感內容，銘牌不得出現。
assert.equal(createPlaque.length, 2, '只收地名與尺寸');
const src = readFileSync(new URL('../../web/plaque.js', import.meta.url), 'utf8'); assert(!/meta\.|\.lat\b|\.lon\b|coords/.test(src), '銘牌程式不讀座標');
console.log('銘牌檢查通過');
