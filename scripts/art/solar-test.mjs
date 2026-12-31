// node scripts/art/solar-test.mjs [--json]，另見 solar-test.py 獨立星曆比對。
import assert from 'node:assert/strict';
import { solarAt, solarDay, solarDirection, taipeiNow } from '../../web/solar.js';

const places = [
  ['信義', 121.5645, 25.0335], ['九份', 121.8442, 25.1095],
  ['台南', 120.2025, 22.9930], ['池上', 121.225, 23.0970],
  ['高雄港', 120.29005, 22.5959], ['蘭嶼', 121.5106, 22.053],
];
const dates = ['2026-03-20', '2026-06-21', '2026-09-23', '2026-12-22'];
const records = [];

assert.deepEqual(taipeiNow(new Date('2025-12-31T16:00:00Z')), { date: '2026-01-01', minute: 0 });
assert.deepEqual(taipeiNow(new Date('2024-02-29T15:59:30Z')), { date: '2024-02-29', minute: 1439.5 });

for (const [place, lon, lat] of places) {
  const leap = solarAt(lon, lat, '2024-02-29', 1440);
  const march = solarAt(lon, lat, '2024-03-01', 0);
  for (const k of ['azimuth', 'altitude']) assert(Math.abs(leap[k] - march[k]) < 1e-9);
  const summer = solarDay(lon, lat, dates[1]), winter = solarDay(lon, lat, dates[3]);
  assert(summer.sunrise < winter.sunrise && summer.sunset > winter.sunset);
  for (const date of dates) {
    const day = solarDay(lon, lat, date);
    const { sunrise, noon, sunset, golden, blue } = day;
    assert(0 < sunrise && sunrise < noon && noon < golden && golden < sunset && sunset < blue && blue < 1440);
    for (const [minute, expected] of [[sunrise, -0.833], [sunset, -0.833], [golden, 4], [blue, -4]]) {
      assert(Math.abs(solarAt(lon, lat, date, minute).altitude - expected) < 1e-5);
    }
    // 固定日期每日循環 48 秒，逐格檢查方向向量（跨正北時方位角本身可相差近 360°）。
    let last = solarDirection(solarAt(lon, lat, date, 0));
    for (let frame = 1; frame <= 1152; frame++) {
      const v = solarDirection(solarAt(lon, lat, date, (frame % 1152) * 1440 / 1152));
      assert(Math.hypot(...v.map((x, i) => x - last[i])) < 0.015);
      last = v;
    }
    const times = { midnight: 0, dawn: sunrise - 30, sunrise, morning: 540, noon, afternoon: 900,
      golden, sunset, blue, dusk: sunset + 30 };
    const samples = Object.entries(times).map(([event, minute]) => {
      const position = solarAt(lon, lat, date, minute);
      const [x, y, z] = solarDirection(position);
      assert(Math.abs(Math.hypot(x, y, z) - 1) < 1e-12);
      assert(position.azimuth >= 0 && position.azimuth < 360);
      if (event === 'morning') assert(x > 0);
      if (event === 'afternoon') assert(x < 0);
      if (event === 'noon') assert(Math.abs(x) < 1e-6);
      if (event === 'midnight') assert(y < 0);
      // 理想水平地面上 1 m 垂直桿的投影，以東、南為正。
      const shadow = y <= 0 ? null : { east: -x / y, south: -z / y };
      return { event, minute, ...position, shadow };
    });
    records.push({ place, lon, lat, date, day, samples });
  }
}

console.log(process.argv.includes('--json') ? JSON.stringify(records)
  : `Solar checks passed: ${records.length} site-days, ${records.length * records[0].samples.length} positions.`);
