// 精選地點已併回首頁。舊連結轉址：?id=RCTP 直接生成該處，其餘回首頁。
import { featured } from './featured.js';

const id = new URLSearchParams(location.search).get('id');
const item = featured.find((place) => place.id === id);
const url = new URL('../', location.href);
if (item) url.search = new URLSearchParams({
  lon: item.lon.toFixed(6), lat: item.lat.toFixed(6), size: item.size.toFixed(1), title: item.name, style: 'city',
});
location.replace(url);
