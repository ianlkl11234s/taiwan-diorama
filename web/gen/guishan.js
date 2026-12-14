// 3.8 km 只開放給龜山島附近，讓約 3 km 長的島嶼兩側都能保留海床。
export const guishan = { name: 'guishan', title: '龜山島', lon: 121.94973, lat: 24.84315, size: 3.8 };
export const nearGuishan = (lon, lat) => Math.abs(lon - guishan.lon) < 0.008 && Math.abs(lat - guishan.lat) < 0.008;
