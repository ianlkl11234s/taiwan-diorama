// JMA Himawari B13/TBB (10.4 µm infrared) imagery.  The request happens only
// when satelliteView is called; it requests only the selected point's z5 tile.
const JMA = 'https://www.jma.go.jp/bosai/himawari/data/satimg';
const ZOOM = 5;
const MAX_AGE_MS = 90 * 60 * 1000;

export class SatelliteUnavailableError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'SatelliteUnavailableError';
    this.code = code;
  }
}

function mercatorPixel(lon, lat, z) {
  const n = 2 ** z * 256;
  const clippedLat = Math.max(-85.05112878, Math.min(85.05112878, lat));
  return {
    x: ((lon + 180) / 360) * n,
    y: ((1 - Math.asinh(Math.tan(clippedLat * Math.PI / 180)) / Math.PI) / 2) * n,
  };
}

export function b13TileUrl({ basetime, validtime }, tile) {
  return `${JMA}/${basetime}/fd/${validtime}/B13/TBB/${tile.z}/${tile.x}/${tile.y}.jpg`;
}

export function taipeiTime(validtime) {
  if (!/^\d{14}$/.test(validtime || '')) throw new SatelliteUnavailableError('SATELLITE_TIME', 'JMA observation time is invalid.');
  const utcMs = Date.UTC(
    Number(validtime.slice(0, 4)), Number(validtime.slice(4, 6)) - 1,
    Number(validtime.slice(6, 8)), Number(validtime.slice(8, 10)),
    Number(validtime.slice(10, 12)), Number(validtime.slice(12, 14)),
  );
  const parts = new Intl.DateTimeFormat('zh-TW', {
      timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hour12: false,
    }).formatToParts(new Date(utcMs));
  const value = type => parts.find(part => part.type === type)?.value;
  return { utcMs, text: `${value('year')}/${value('month')}/${value('day')} ${value('hour')}:${value('minute')}（台灣時間）` };
}

function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}

// B13/TBB JPEG is a rendered infrared image, not calibrated radiance data.
// Keep the measurement as an image-tone signal: it may drive an atmospheric
// *visualisation*, but must not be presented as cloud cover or rainfall.
export function infraredToneObservation(meanLuma, brightFraction) {
  if (!Number.isFinite(meanLuma) || !Number.isFinite(brightFraction)) {
    throw new SatelliteUnavailableError('SATELLITE_PIXELS', 'Satellite image pixels could not be analysed.');
  }
  const meanSignal = clamp01((meanLuma - 70) / 110);
  const brightSignal = clamp01(brightFraction);
  const toneSignal = clamp01(meanSignal * 0.72 + brightSignal * 0.28);
  const tone = toneSignal < 0.34 ? '偏暗' : (toneSignal > 0.66 ? '偏亮' : '中等');
  return {
    meanLuma,
    brightFraction: brightSignal,
    toneSignal,
    // Bounded deliberately so satellite mode retains terrain readability.
    sceneCloudStrength: 0.10 + toneSignal * 0.70,
    summary: `選區周邊紅外線影像亮度訊號${tone}`,
  };
}

function assertFresh(frame) {
  const { utcMs } = taipeiTime(frame.validtime);
  if (Date.now() - utcMs > MAX_AGE_MS || utcMs - Date.now() > 10 * 60 * 1000) {
    throw new SatelliteUnavailableError('SATELLITE_STALE', 'JMA satellite observation is not current enough.');
  }
}

export function tileFor(lon, lat) {
  const px = mercatorPixel(lon, lat, ZOOM);
  return { z: ZOOM, x: Math.floor(px.x / 256), y: Math.floor(px.y / 256), px };
}

function markerPosition(tile) {
  return { x: tile.px.x - tile.x * 256, y: tile.px.y - tile.y * 256 };
}

function infraredToneAtMarker(context, marker) {
  const r = 9;
  const x = Math.max(0, Math.min(256 - r * 2, Math.round(marker.x) - r));
  const y = Math.max(0, Math.min(256 - r * 2, Math.round(marker.y) - r));
  const pixels = context.getImageData(x, y, r * 2, r * 2).data;
  let total = 0, bright = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    const luma = pixels[i] * 0.2126 + pixels[i + 1] * 0.7152 + pixels[i + 2] * 0.0722;
    total += luma;
    if (luma >= 135) bright++;
  }
  return infraredToneObservation(total / (pixels.length / 4), bright / (pixels.length / 4));
}

function drawFrame(image, marker, time) {
  const analysisCanvas = document.createElement('canvas');
  analysisCanvas.width = 256;
  analysisCanvas.height = 256;
  const analysisContext = analysisCanvas.getContext('2d', { willReadFrequently: true });
  analysisContext.drawImage(image, 0, 0, 256, 256);
  const observation = infraredToneAtMarker(analysisContext, marker);
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', `日本氣象廳 Himawari B13 紅外線衛星圖，${time}`);
  const context = canvas.getContext('2d');
  context.imageSmoothingEnabled = false;
  context.drawImage(image, 0, 0, 512, 512);
  const x = marker.x * 2, y = marker.y * 2;
  context.strokeStyle = '#ff4d37';
  context.fillStyle = '#ff4d37';
  context.lineWidth = 3;
  context.beginPath(); context.arc(x, y, 9, 0, Math.PI * 2); context.stroke();
  context.beginPath(); context.arc(x, y, 2.5, 0, Math.PI * 2); context.fill();
  return { canvas, observation };
}

export async function satelliteView({ lon, lat, signal } = {}) {
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) {
    throw new SatelliteUnavailableError('SATELLITE_COORDINATES', 'A finite longitude and latitude are required.');
  }
  const tile = tileFor(lon, lat);
  const marker = markerPosition(tile);
  const timeResponse = await fetch(`${JMA}/targetTimes_fd.json`, { signal, cache: 'no-store' });
  if (!timeResponse.ok) throw new SatelliteUnavailableError('SATELLITE_TIME_FETCH', `JMA time index failed (${timeResponse.status}).`);
  const times = await timeResponse.json();
  const frame = Array.isArray(times) ? times.at(-1) : null;
  if (!frame?.basetime || !frame?.validtime) throw new SatelliteUnavailableError('SATELLITE_TIME', 'JMA returned no satellite frame.');
  assertFresh(frame);
  const tileResponse = await fetch(b13TileUrl(frame, tile), { signal, cache: 'force-cache' });
  if (!tileResponse.ok) throw new SatelliteUnavailableError('SATELLITE_TILE_FETCH', `JMA B13 tile failed (${tileResponse.status}).`);
  const bitmap = await createImageBitmap(await tileResponse.blob());
  try {
    const result = drawFrame(bitmap, marker, taipeiTime(frame.validtime).text);
    return {
      ...result,
      time: taipeiTime(frame.validtime).text,
      // This source contains no precipitation measurement.  Consumers must
      // keep rain at zero unless they have a separate observation source.
      precipitationObserved: false,
    };
  } finally {
    bitmap.close?.();
  }
}
