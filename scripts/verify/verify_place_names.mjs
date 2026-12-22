// A box picked by coordinates should carry the name people know.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { nameAt } from '../../web/place-names.js';
const stations = JSON.parse(readFileSync(new URL('../../web/station-names.json', import.meta.url)));
const rows = [['詔安厝', '', 121.5195, 25.0540, 'S'], ['司公汴', '', 121.5516, 25.0690, 'S'], ['牛皮寮', '', 120.5415, 22.8985, 'S'], ['美濃區', '', 120.5405, 22.8975, 'A']];
const name = (lon, lat) => nameAt(lon, lat, { rows, fame: [], stations });
assert.equal(name(121.5516, 25.0631), '臺北松山機場');
assert.equal(name(121.5205, 25.0527), '中山站附近');
assert.equal(name(121.5068, 25.0420), '西門紅樓');
assert.equal(name(120.5410, 22.8980), '美濃區附近');
assert.equal(name(120.9000, 23.2000), '');
assert(stations.length > 300 && stations.every(([n, x, y]) => n.endsWith('站') && x > 118 && x < 122.1 && y > 21.8 && y < 26.4));
console.log(JSON.stringify({ status: 'pass', stations: stations.length }));
