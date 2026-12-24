import * as THREE from 'three';

// 底片感：陽光的色溫、遠處的空氣，以及最後一道調色。只用在「微縮街景」，白模、紙與墨線維持原本的樣子。

// 太陽越低，光走過的空氣越厚，藍光散掉得越多。回傳相對於天頂的顏色倍率，亮度不變。
// 空氣質量用 Kasten–Young 式，紅綠藍的光學厚度取一般晴天的近似值。
export function sunTint(elevation) {
  const el = Math.max(1, elevation), mass = 1 / (Math.sin(el * Math.PI / 180) + 0.50572 * (el + 6.07995) ** -1.6364);
  const c = [0.10, 0.16, 0.30].map((depth) => Math.exp(-depth * (Math.min(mass, 9) - 1)));
  const l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  return c.map((v) => v / l);
}
// 霧的濃度跟著取景距離走：不管看整座模型還是一條街，焦點都清楚，遠處才淡。
export const haze = (distance) => Math.min(0.26, 0.30 / Math.max(0.2, distance));

// 色調映射之後的調色，輸入輸出都是線性的顯示亮度。
const GRADE = /* glsl */`
  vec3 filmGrade( vec3 c ) {
    vec3 p = pow( clamp( c, 0.0, 1.0 ), vec3( 0.4545 ) );
    // 樹與草的綠原本太螢光，往橄欖色帶一點。
    float leaf = max( 0.0, p.g - max( p.r, p.b ) );
    p += vec3( 0.20, -0.16, 0.03 ) * leaf;
    p = mix( p, p * p * ( 3.0 - 2.0 * p ), 0.42 );
    float l = dot( p, vec3( 0.2126, 0.7152, 0.0722 ) );
    // 暗部偏冷、亮部偏暖，幅度很小。
    p += vec3( -0.004, 0.0, 0.006 ) * ( 1.0 - l ) * ( 1.0 - l ) * smoothstep( 0.0, 0.12, l ) + vec3( 0.012, 0.003, -0.016 ) * l * l;
    return pow( clamp( p, 0.0, 1.0 ), vec3( 2.2 ) );
  }
`;
export const filmOn = { value: 0 };
// 離屏合成用的 ACES 後面接同一道調色，兩條路徑看起來要一樣。
export const FILM_GLSL = `uniform float uFilm;\n${GRADE}\n  vec3 filmTone( vec3 color ) { return uFilm > 0.5 ? filmGrade( color ) : color; }\n`;

export function installFilm(chunk = THREE.ShaderChunk) {
  const key = 'vec3 CustomToneMapping( vec3 color ) { return color; }', src = chunk.tonemapping_pars_fragment;
  if (!src.includes(key)) return false;
  chunk.tonemapping_pars_fragment = src.replace(key, `${GRADE}\nvec3 CustomToneMapping( vec3 color ) { return filmGrade( ACESFilmicToneMapping( color ) ); }`);
  return true;
}

// 上面兩道曲線的 JS 版，只用來反算霧色：離屏合成時霧會跟著畫面再映射一次，
// 直接給背景色的話，遠處會比背景亮一截，地平線上出現一條白帶。
const mul = (m, v) => m.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
const IN = [[0.59719, 0.35458, 0.04823], [0.076, 0.90834, 0.01566], [0.0284, 0.13383, 0.83777]], OUT = [[1.60475, -0.53108, -0.07367], [-0.10208, 1.10813, -0.00605], [-0.00327, -0.07276, 1.07602]];
const clamp = (v) => Math.min(1, Math.max(0, v));
export function toneCurve(rgb, exposure, film) {
  const v = mul(IN, rgb.map((c) => c * exposure / 0.6)).map((c) => (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.432951) + 0.238081));
  const c = mul(OUT, v).map(clamp);
  if (!film) return c;
  let p = c.map((x) => x ** 0.4545);
  const leaf = Math.max(0, p[1] - Math.max(p[0], p[2]));
  p = [0.20, -0.16, 0.03].map((k, i) => p[i] + k * leaf).map((x) => x + (x * x * (3 - 2 * x) - x) * 0.42);
  const l = 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2], t = clamp(l / 0.12), dark = (1 - l) ** 2 * t * t * (3 - 2 * t);
  return p.map((x, i) => clamp(x + [-0.004, 0.0, 0.006][i] * dark + [0.012, 0.003, -0.016][i] * l * l) ** 2.2);
}
// 找出映射之後剛好等於目標的顏色。
export function untone(target, exposure, film) {
  const want = [target.r, target.g, target.b].map((v) => Math.min(0.97, v)), c = want.map((v) => v / exposure);
  for (let n = 0; n < 40; n++) { const got = toneCurve(c, exposure, film); for (let i = 0; i < 3; i++) c[i] = Math.min(30, Math.max(1e-5, c[i] * ((want[i] + 1e-4) / (got[i] + 1e-4)) ** 0.8)); }
  return new THREE.Color(...c);
}
