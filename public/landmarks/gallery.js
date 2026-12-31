const input = document.querySelector('input');
const type = document.querySelector('select');
const count = document.querySelector('output');
const cards = document.querySelector('#cards');
const template = document.querySelector('template');
const normalize = text => text.trim().replaceAll('台','臺').toLowerCase();

function card(row) {
  const item = template.content.firstElementChild.cloneNode(true);
  const {id,name,county,district,kind,feature,lon,lat} = row;
  item.id = id;
  item.querySelector('p').textContent = county+' '+district+'　/　'+kind;
  item.querySelector('h2').textContent = name;
  item.querySelector('.feature').textContent = feature;
  const image = item.querySelector('img');
  const button = item.querySelector('button');
  function show(far) {
    image.src = './'+id+(far?'-area':'')+'.webp';
    image.alt = name+(far?'周邊街區':'微縮模型');
    button.textContent = far?'看地標':'看街區';
    button.onclick = () => show(!far);
  }
  show(false);
  const link = item.querySelector('a');
  link.href = '../web/?'+new URLSearchParams({lon,lat,size:.8,style:'city',title:name});
  link.setAttribute('aria-label','在地圖取景 '+name);
  return item;
}

try {
  const rows = await (await fetch('./index.json')).json();
  for (const kind of new Set(rows.map(r=>r.kind))) type.add(new Option(kind,kind));
  input.oninput = type.onchange = () => {
    const selected = rows.filter(r=>(!type.value || type.value===r.kind) &&
      normalize(r.county+r.district+r.name+r.feature).includes(normalize(input.value)));
    count.textContent = selected.length+' 座';
    cards.replaceChildren(...selected.map(card));
    if (!selected.length) cards.textContent = '找不到符合的地標，請試試其他名稱或地區。';
  };
  input.oninput();
  document.getElementById(location.hash.slice(1))?.scrollIntoView();
} catch {
  cards.textContent = '地標清單載入失敗，請重新整理。';
}
