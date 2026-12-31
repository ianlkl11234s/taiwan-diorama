// 桌機限定的門口：手機（觸控為主且螢幕窄）或瀏覽器不支援 WebGL2 時，不載入地圖與 3D，
// 改顯示一張安靜的提示頁＋作品圖。留一個「嘗試開啟 3D 地圖」可強制進入（記在 sessionStorage，同一個分頁內有效）。
// 用法：dioramaGate(() => { …真正載入網站的程式… })
(function () {
  const FORCE_KEY = 'diorama.force';

  function reason() {
    const touchOnly = matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
    const mobileUA = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);   // 有些瀏覽器不回報 pointer 媒體查詢
    const narrow = Math.min(screen.width, screen.height) < 900;
    if ((touchOnly || mobileUA) && narrow) return '模型很大，需要電腦的顯示卡與大螢幕。';
    let gl2 = false;
    try { gl2 = !!document.createElement('canvas').getContext('webgl2'); } catch (e) { gl2 = false; }
    if (!gl2) return '這個瀏覽器不支援 WebGL2，模型無法顯示。';
    return null;
  }

  function show(msg, enter) {
    const s = document.createElement('style');
    s.textContent = `
      #gate { position: fixed; inset: 0; z-index: 100; display: flex; flex-direction: column; align-items: center; justify-content: center;
        gap: 18px; padding: 32px 26px; box-sizing: border-box; background: #f4f3f0; color: #2a2a28; text-align: center;
        font-family: "PingFang TC", "Noto Sans TC", sans-serif; font-weight: 300; }
      #gate { overflow-y: auto; justify-content: safe center; }
      #gate img { width: min(520px, 92vw); max-height: 32vh; object-fit: contain; }
      #gate .eyebrow { font-size: 12px; letter-spacing: .32em; color: rgba(42,42,40,.5); }
      #gate h1 { margin: 0; font: 500 23px/1.3 "PingFang TC", "Noto Sans TC", "Helvetica Neue", sans-serif; letter-spacing: .14em; }
      #gate p { margin: 0; font-size: 13px; line-height: 1.8; color: rgba(42,42,40,.62); max-width: 22em; }
      #gate a { margin-top: 8px; font-size: 12px; color: rgba(42,42,40,.45); letter-spacing: .1em; text-decoration: none;
        border-bottom: 1px solid rgba(42,42,40,.2); padding-bottom: 1px; cursor: pointer; }`;
    document.head.appendChild(s);
    const g = document.createElement('div');
    g.id = 'gate';
    g.innerHTML = `
      <img src="../renders/preview/r4_white_t4_evening.png" alt="白色漂浮的象山・信義微縮模型（傍晚）">
      <div class="eyebrow">SOMEWHERE · 某處</div>
      <h1>島嶼作品選集</h1>
      <p>影片、光景與建築圖鑑都能在這裡看。<br>${/WebGL/.test(msg) ? '3D 地圖需要支援 WebGL 2 的瀏覽器。' : '互動 3D 地圖建議用電腦開啟。'}</p>
      <a href="../art/" style="color:white;background:#394e45;border-radius:4px;font-size:16px;padding:12px 20px">在這裡看藝術放映室 ↗</a>
      <a style="color:#394e45;font-size:15px" href="../landmarks/">台灣地標圖鑑 ↗</a>
      <a style="color:#394e45;font-size:15px" href="../building-review/">坡地建築對照 ↗</a>
      <a id="gateForce" href="#map">嘗試開啟 3D 地圖</a>`;
    document.body.appendChild(g);
    const landmark = new URLSearchParams(location.search).get('landmark');
    if (landmark && /^[a-z0-9-]{1,32}$/.test(landmark)) {
      const card = g.querySelector('a[href="../landmarks/"]');
      card.href = '../landmarks/#' + landmark;
      card.textContent = '回圖鑑看這座地標的前後對照 ↗';
      const photo = new Image();
      photo.onload = () => {
        photo.alt = '地標圖鑑的微縮模型';
        g.querySelector('img').replaceWith(photo);
      };
      photo.src = '../landmarks/' + landmark + '.webp';
    }
    g.querySelector('#gateForce').onclick = (event) => {
      event.preventDefault();
      sessionStorage.setItem(FORCE_KEY, '1');
      g.remove();
      enter();
    };
  }

  window.dioramaGate = function (enter) {
    const why = sessionStorage.getItem(FORCE_KEY) ? null : reason();
    if (why) show(why, enter); else enter();
  };
})();
