// 評分只讀這塊地的幾何與日照。地名僅供展籤使用。
import { solarAt, solarDay } from './solar.js';

const studies = {
  towers: ['天際線', 29, 8, 'original', '長影從高樓腳下出發，越過街角，把幾個街廓縫在一起。'],
  streets: ['街屋', 43, 28, 'memory', '屋頂緊挨著屋頂。留在其間的細縫，剛好容得下一條街。'],
  slopes: ['山城', 36, 27, 'memory', '坡地把房子一排排托高。屋簷錯開的地方，山的輪廓露了出來。'],
  forest: ['山稜', 31, 21, 'natural', '山背留住光，谷底先收進陰影。遠近的稜線在這裡摺成幾頁。'],
  farm: ['田界', 48, 32, 'natural', '田埂一筆一筆劃過平地，長短不齊的綠，像是不同時候落的筆。'],
  pond: ['埤塘', 50, 37, 'natural', '一面面小水鏡落在田間，天空也被分成了幾筆。'],
  headland: ['山海交界', 34, 29, 'natural', '山稜一路降到海邊，留下窄窄的平地。沿著水線，目光又轉進下一個灣。'],
  coast: ['岸線', 37, 25, 'original', '水面留出大片空白，陸地的轉折在邊緣慢慢顯影。'],
  island: ['島嶼', 40, 31, 'original', '海從不同方向靠岸。從高處望去，島的邊緣收攏了浪的形狀。'],
  mixed: ['聚落', 38, 26, 'natural', '從高處看，路轉了幾個彎，屋舍與空地便有了各自的方向。'],
};

export function describeLand(profile, meta, blds) {
  const rise = meta.height?.max_m - meta.height?.min_m;
  const density = blds.length / (meta.size_m / 1000) ** 2;
  const high = blds.some(b => b.h >= 105);
  let kind = profile.kind;
  if (profile.seaCover>=.15 && rise>80 && kind!=='island') kind='headland';
  else if (!['farm','pond','island','coast'].includes(kind)) {
    if (rise > 80 && density >= 120) kind = 'slopes';
    else if (rise > 80) kind = 'forest';
    else if (high) kind = 'towers';
    else if (kind === 'urban' || density >= 500) kind = 'streets';
  }
  const [label, elevation, altitude, palette, essay] = studies[kind] || studies.mixed;
  const {lon, lat} = meta.center;
  return { kind, label, elevation, altitude, palette, essay,
    coords: lat.toFixed(4) + '° N　' + lon.toFixed(4) + '° E', az: profile.seaAz ?? profile.view.az };
}
const angle = (a,b) => Math.abs((a-b+540)%360-180);

export function curate(set, land, center, date, close = false) {
  const {lon, lat} = center;
  const day = solarDay(lon,lat,date);
  const hours = [];
  for (let minute = Math.ceil(day.sunrise); minute < day.sunset; minute += 8) {
    const sun = solarAt(lon,lat,date,minute);
    if (sun.altitude > 4) hours.push({...sun, minute});
  }
  const list = set.candidates?.length ? set.candidates : set.shots;
  let pool = list.filter(s => close ? s.intent !== 'whole' : s.intent === 'whole');
  if (!pool.length) pool = [set.shots[0] || set.fallback].filter(Boolean);
  let best;
  for (const shot of pool) {
    const m = shot.breakdown?.measured || {};
    const shore = ['coast','island','headland'].includes(land.kind);
    const height = close ? land.elevation * .85 : land.elevation;
    // 同時比較太陽高度與向光面，保留主體，讓田界、海岸與街道有斜向透視。
    // 避免低角度近景只剩半座山，尤其當稜線剛好抵達裁切邊界。
    // 高樓保留塔尖上方的天空，由原有主體完整度評分避免切頭。
    const edgeLoss = close && land.kind!=='towers' ? Math.max(0,.75-(m.cover??1)) + (m.empty?.b??0)*.45 +
      Math.max(0,Math.max(m.empty?.l??0,m.empty?.r??0)-.7)*.24 : 0;
    const score = shot.score - edgeLoss + .13 * Math.cos((shot.el-height)*.065)
      + .08 * Math.abs(Math.sin(shot.az*Math.PI/90))
      + .07 * (m.subjectVisible ?? m.lineVisible ?? .5)
      + (shore ? .13 * Math.cos(angle(shot.az,land.az)*Math.PI/180) : 0)
      + (shot.refined ? .035 : 0);
    for (const {altitude,azimuth,minute} of hours) {
      const grade = score - Math.abs(altitude-land.altitude)*.009
        - Math.abs(angle(azimuth, shot.az)-68)*.002 + (minute>day.noon ? .008 : 0);
      if (!best || grade > best.grade) best = {shot, minute, grade};
    }
  }
  return best;
}
