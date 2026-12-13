// 本機 Vite 提供已安裝的 Three.js 解碼器。官方資料與基準建包並行。
let receive;
const pack = new Promise(resolve => { receive = resolve; });
self.onmessage = ({ data }) => receive(data);
(async () => {
  try {
    importScripts('/node_modules/three/examples/jsm/libs/draco/draco_decoder.js');
    const { compare } = await import('./xinyi-i3s.js');
    const result = await compare(DracoDecoderModule({}), pack);
    postMessage(result, result.cases.flatMap(c => c.pieces.map(p => p.tris.buffer)));
  } catch (e) { postMessage({ error: e.message }); }
})();
