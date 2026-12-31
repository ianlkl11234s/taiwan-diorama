// NOAA Solar Calculator / Meeus. 本島及離島，經度向東為正。
// 台灣自 1980 年起全年 UTC+8。日期參數採當地 YYYY-MM-DD，不取執行環境的時區。
const RAD = Math.PI / 180;
const TAIPEI = 480;
const wrap = deg => ((deg % 360) + 360) % 360;

export function taipeiNow(date = new Date()) {
  const local = new Date(date.getTime() + TAIPEI * 60000);
  return {
    date: local.toISOString().slice(0, 10),
    minute: local.getUTCHours() * 60 + local.getUTCMinutes()
      + (local.getUTCSeconds() + local.getUTCMilliseconds() / 1000) / 60,
  };
}

// t 為從 J2000.0 起算的儒略世紀，回傳赤緯（弧度）與均時差（分鐘）。
function ephemeris(midnight, minute) {
  const t = (midnight + minute / 1440 - 10957.5) / 36525;
  const L = wrap(280.46646 + t * (36000.76983 + 0.0003032 * t)) * RAD;
  const M = wrap(357.52911 + t * (35999.05029 - 0.0001537 * t)) * RAD;
  const e = 0.016708634 - t * (0.000042037 + 0.0000001267 * t);
  const C = (1.914602 - t * (0.004817 + 0.000014 * t)) * Math.sin(M)
    + (0.019993 - 0.000101 * t) * Math.sin(2 * M) + 0.000289 * Math.sin(3 * M);
  const omega = (125.04 - 1934.136 * t) * RAD;
  const lambda = L + (C - 0.00569 - 0.00478 * Math.sin(omega)) * RAD;
  const obliquity = (23 + (26 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813))) / 60) / 60
    + 0.00256 * Math.cos(omega)) * RAD;
  const y = Math.tan(obliquity / 2) ** 2;
  const E = y * Math.sin(2 * L) - 2 * e * Math.sin(M)
    + 4 * e * y * Math.sin(M) * Math.cos(2 * L)
    - 0.5 * y * y * Math.sin(4 * L) - 1.25 * e * e * Math.sin(2 * M);
  return { dec: Math.asin(Math.sin(obliquity) * Math.sin(lambda)), eq: 4 * E / RAD };
}

function taipeiMidnight(dateISO) {
  return Date.parse(dateISO + 'T00:00:00+08:00') / 86400000;
}

// minute 允許小數、跨日。太陽中心的幾何高度角，不另計大氣折射。
// 從正北順時針量方位角，利用水平分量的 atan2 避免天頂附近的 acos 除零。
export function solarAt(lon, lat, dateISO, minute) {
  const { dec, eq } = ephemeris(taipeiMidnight(dateISO), minute);
  const H = ((minute + eq - TAIPEI - 720) / 4 + lon) * RAD;
  const phi = lat * RAD;
  const cosH = Math.cos(H) * Math.cos(dec);
  const east = -Math.sin(H) * Math.cos(dec);
  const north = Math.cos(phi) * Math.sin(dec) - Math.sin(phi) * cosH;
  const up = Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * cosH;
  return {
    azimuth: wrap(Math.atan2(east, north) / RAD),
    altitude: Math.atan2(up, Math.hypot(east, north)) / RAD,
  };
}

// 由中心指向主光，與 Three.js 的 +X 東、+Y 上、+Z 南對齊，無關鏡頭。
export function solarDirection({ azimuth, altitude }) {
  const az = azimuth * RAD, el = altitude * RAD;
  return [Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)];
}

// 反求太陽通過指定高度的時刻，每次用新時刻重算赤緯和均時差。
// 日出落取太陽中心在標準地平線下 0.833°，已含平均半徑與近地折射。
// golden / blue 為午後拍攝捷徑，分別取 +4° 和 −4°，並非天文事件。
export function solarDay(lon, lat, dateISO) {
  const midnight = taipeiMidnight(dateISO);
  const phi = lat * RAD;
  const meanNoon = 720 + TAIPEI - 4 * lon;
  function crossing(sign, altitude) {
    let time = meanNoon + 360 * sign;
    for (let i = 0; i < 4; i++) {
      const { dec, eq } = ephemeris(midnight, time);
      time = meanNoon - eq;
      if (sign) {
        const cosH = (Math.sin(altitude * RAD) - Math.sin(phi) * Math.sin(dec))
          / (Math.cos(phi) * Math.cos(dec));
        time += 4 * sign * Math.acos(cosH) / RAD;
      }
    }
    return time;
  }
  return {
    sunrise: crossing(-1, -0.833), noon: crossing(0), sunset: crossing(1, -0.833),
    golden: crossing(1, 4), blue: crossing(1, -4),
  };
}
