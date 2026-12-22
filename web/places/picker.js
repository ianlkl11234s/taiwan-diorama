import { featured } from './featured.js';

const $ = (id) => document.getElementById(id);
const categories = ['機場', '港口', '地標', '校園'];
const query = new URLSearchParams(location.search);
const legacyId = query.get('id');

function mainURL(item) {
  const url = new URL('../', location.href);
  url.search = new URLSearchParams({
    lon: item.lon.toFixed(6), lat: item.lat.toFixed(6), size: item.size.toFixed(1), title: item.name, style: 'city',
  });
  return url;
}

// Keep /places/?id=RCTP-style links working through the main generator.
if (legacyId) {
  const item = featured.find((place) => place.id === legacyId);
  location.replace(item ? mainURL(item) : new URL('../', location.href));
} else {
  const category = $('category');
  const place = $('place');
  const note = $('note');
  const count = (name) => featured.filter((item) => item.category === name).length;
  const entries = (select, values) => select.replaceChildren(...values.map((value) => new Option(value, value)));
  entries(category, categories.map((name) => `${name} · ${count(name)}`));
  category.value = `機場 · ${count('機場')}`;

  const selectedCategory = () => category.value.split(' · ')[0];
  const selected = () => featured.find((item) => item.id === place.value);
  function refreshNote() {
    const item = selected();
    if (!item) return;
    note.textContent = `選區邊長 ${item.size.toFixed(1)} km。生成後可從「重新構圖」切換近景。`;
  }
  function refreshPlaces() {
    const choices = featured.filter((item) => item.category === selectedCategory());
    place.replaceChildren(...choices.map((item) => new Option(item.name, item.id)));
    refreshNote();
  }
  category.onchange = refreshPlaces;
  place.onchange = refreshNote;
  $('picker').onsubmit = (event) => {
    event.preventDefault();
    const item = selected();
    if (item) location.assign(mainURL(item));
  };
  refreshPlaces();
  place.value='RCTP';
  refreshNote();
}
