// Only the top page loads the tag. Never pass search text, camera, names, URLs or exceptions.
const id = import.meta.env.VITE_GA4_ID || '';
const preference = 'somewhere.analytics';
const events = new Set(['page_view','search_place','generate_start','generate_success','generate_error',
  'generation_time','save_scene','share_scene','change_theme','change_weather','toggle_rail','toggle_poi',
  'toggle_transport','toggle_details','export_png','export_stl','export_glb']);
let send;
export function measure(name, value) {
  if (!events.has(name)) return;
  if (window.parent !== window) {
    try { window.parent.somewhereMeasure?.(name, value); } catch { /* third-party embed */ }
    return;
  }
  const params = {};
  if (name === 'generation_time' && Number.isFinite(value)) params.duration_ms = Math.round(value);
  if (name.startsWith('toggle_')) params.enabled = value ? 1 : 0;
  if (['change_theme','change_weather'].includes(name) && /^[a-z]{2,18}$/.test(value)) params.choice = value;
  send?.('event', name, params);
}

export function initAnalytics() {
  if (self !== top || !/^G-[A-Z0-9]{6,16}$/.test(id) || navigator.globalPrivacyControl || navigator.doNotTrack === '1') return;
  window.somewhereMeasure = measure;
  const control = document.getElementById('analyticsConsent');
  if (!control) return;
  control.parentElement.hidden = false;
  function update() {
    window['ga-disable-' + id] = !control.checked;
    if (!control.checked) { send = null; return; }
    // Isolate enhanced measurement from map history, search fields and download links.
    const frame = document.createElement('iframe');
    frame.hidden = true;
    frame.title = 'Google Analytics';
    frame.referrerPolicy = 'no-referrer';
    document.body.append(frame);
    const w = frame.contentWindow;
    w.dataLayer = [];
    send = function () { w.dataLayer.push(arguments); };
    w.gtag = send;
    const script = w.document.createElement('script');
    script.referrerPolicy = 'no-referrer';
    script.src = 'https://www.googletagmanager.com/gtag/js?id=' + id;
    const clean = { page_location: location.origin + location.pathname, page_referrer: '', page_title: 'SOMEWHERE',
      send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false };
    send('js', new Date());
    send('set', clean);
    send('config', id, clean);
    measure('page_view');
    w.document.head.append(script);
    control.addEventListener('change', () => {
      w['ga-disable-' + id] = true;
      frame.remove();
    }, { once:true });
  }
  try { control.checked = localStorage.getItem(preference) === 'yes'; } catch { /* opt out */ }
  control.onchange = () => {
    try { localStorage.setItem(preference, control.checked ? 'yes' : 'no'); } catch { /* session only */ }
    update();
  };
  update();
}
