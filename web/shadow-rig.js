// 日光陰影。偏移量一律以公尺計算，深度與涵蓋範圍貼緊模型本身；
// 近看時再加一張只涵蓋焦點周圍的細緻陰影，屋簷、陽台和行道樹才有自己的影子。
//
// 舊設定的 bias −0.0003 乘上 19.9 公里的深度範圍等於沿光線退 6 公尺，normalBias 又抬高 2.5 公尺，
// 正午時矮於 7 公尺的房子在地面上完全沒有影子。
import * as THREE from 'three';

const S = 0.001;

const SAMPLE = /* glsl */`
	#define SHADOW_TAP( o ) texture2DCompare( map, c.xy + ( o ) * r, c.z + clamp( dot( ( o ) * r, plane ), - limit, limit ) )
	// 陰影圖座標對螢幕的變化率換算成接收面自己的斜率。柔邊取樣沿斜面比較，平地不會被判成自己的影子。
	vec2 shadowPlane( vec3 c ) {
		vec3 dx = dFdx( c ), dy = dFdy( c );
		float det = dx.x * dy.y - dx.y * dy.x;
		return abs( det ) < 1e-16 ? vec2( 0.0 ) : vec2( dy.y * dx.z - dx.y * dy.z, dx.x * dy.z - dy.x * dx.z ) / det;
	}
	float shadowAt( sampler2D map, vec2 size, float bias, float radius, vec3 c, vec2 plane ) {
		c.z += bias;
		if ( c.x < 0.0 || c.x > 1.0 || c.y < 0.0 || c.y > 1.0 || c.z > 1.0 ) return 1.0;
		vec2 r = radius / size;
		// 每個像素把取樣環轉一點，柔邊不再排成與陰影格線平行的斜紋。
		// 內圈四點、外圈八點，與原本 17 點同寬而少四次取樣。逐點寫開，不用陣列與迴圈：陣列動態取值在 Metal 上會整組複製。
		float turn = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) * 0.7853982, limit = 24.0 * abs( bias );
		vec2 u = vec2( cos( turn ), sin( turn ) ), v = vec2( - u.y, u.x );
		float lit = texture2DCompare( map, c.xy, c.z ) + SHADOW_TAP( u ) + SHADOW_TAP( v ) + SHADOW_TAP( - u ) + SHADOW_TAP( - v );
		// 中心與外圈四個方向一致就是全亮或全暗，畫面上多半如此，其餘八點不必查。
		if ( lit < 0.5 ) return 0.0;
		if ( lit > 4.5 ) return 1.0;
		vec2 a = u * 0.4237 + v * 0.1791, b = v * 0.4237 - u * 0.1791, d = ( u + v ) * 0.7071, e = ( v - u ) * 0.7071;
		lit += SHADOW_TAP( a ) + SHADOW_TAP( b ) + SHADOW_TAP( - a ) + SHADOW_TAP( - b ) + SHADOW_TAP( d ) + SHADOW_TAP( e ) + SHADOW_TAP( - d ) + SHADOW_TAP( - e );
		return lit / 13.0;
	}
	#ifdef SOFT_TABLE
	// 桌面上的影子：先估遮擋物離桌面多遠，再決定半影寬度。貼著底座的地方銳利，越往外越柔。
	float tableShadow( sampler2D map, vec3 c ) {
		if ( c.x < 0.0 || c.x > 1.0 || c.y < 0.0 || c.y > 1.0 || c.z > 1.0 ) return 1.0;
		float turn = 6.2831853 * fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ), near = 0.0, n = 0.0;
		for ( int i = 0; i < 10; i ++ ) {
			float a = turn + float( i ) * 2.3999632, d = unpackRGBAToDepth( texture2D( map, c.xy + vec2( cos( a ), sin( a ) ) * sqrt( ( float( i ) + 0.5 ) / 10.0 ) * 0.02 ) );
			if ( d < c.z - 0.0008 ) { near += d; n += 1.0; }
		}
		if ( n < 0.5 ) return 1.0;
		float width = clamp( ( c.z - near / n ) * SOFT_TABLE, 0.0010, 0.020 ), lit = 0.0;
		for ( int i = 0; i < 20; i ++ ) {
			float a = turn + float( i ) * 2.3999632;
			lit += texture2DCompare( map, c.xy + vec2( cos( a ), sin( a ) ) * sqrt( ( float( i ) + 0.5 ) / 20.0 ) * width, c.z - 0.0008 );
		}
		return lit / 20.0;
	}
	#endif
	#if NUM_DIR_LIGHT_SHADOWS > 1
	// 第 0 張涵蓋整座模型，第 1 張只涵蓋焦點周圍，在邊緣淡入。
	// facing 是法線與光的夾角；背光面本來就沒有直射光，不必查陰影圖。斜率要在分支之前算，否則交界處的導數不可靠。
	float sunShadow( float facing ) {
		#ifdef SOFT_TABLE
		return mix( 1.0, tableShadow( directionalShadowMap[ 0 ], vDirectionalShadowCoord[ 0 ].xyz ), directionalLightShadows[ 0 ].shadowIntensity );
		#endif
		vec3 wide = vDirectionalShadowCoord[ 0 ].xyz, fine = vDirectionalShadowCoord[ 1 ].xyz;
		vec2 wp = shadowPlane( wide ), fp = shadowPlane( fine );
		if ( facing <= 0.0 ) return 1.0;
		vec2 d = abs( fine.xy - 0.5 ) * 2.0;
		float k = ( 1.0 - smoothstep( 0.80, 0.97, max( d.x, d.y ) ) ) * step( 0.001, directionalLightShadows[ 1 ].shadowIntensity );
		float lit = 1.0;
		if ( k < 1.0 ) lit = shadowAt( directionalShadowMap[ 0 ], directionalLightShadows[ 0 ].shadowMapSize, directionalLightShadows[ 0 ].shadowBias, directionalLightShadows[ 0 ].shadowRadius, wide, wp );
		if ( k > 0.0 ) lit = mix( lit, shadowAt( directionalShadowMap[ 1 ], directionalLightShadows[ 1 ].shadowMapSize, directionalLightShadows[ 1 ].shadowBias, directionalLightShadows[ 1 ].shadowRadius, fine, fp ), k );
		return mix( 1.0, lit, directionalLightShadows[ 0 ].shadowIntensity );
	}
	#endif
`;

let installed = false;
// 在任何材質編譯前呼叫一次。找不到預期的片段就維持 three 原本的陰影，不讓畫面變黑。
export function installShadowShader(chunk = THREE.ShaderChunk) {
  if (installed) return true;
  const pars = chunk.shadowmap_pars_fragment, light = chunk.lights_fragment_begin;
  const at = pars.indexOf('float getShadow( sampler2D shadowMap');
  const call = 'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;';
  const from = light.indexOf('directionalLight = directionalLights[ i ];');
  const shade = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
  if (at < 0 || from < 0 || !light.includes(call) || light.indexOf(shade, from) < 0) return false;
  chunk.shadowmap_pars_fragment = pars.slice(0, at) + SAMPLE.trim() + '\n\n\t' + pars.slice(at);
  // 第 1 盞只提供陰影圖，不再計算一次光照。
  const tail = light.slice(from).replace(call, `#if NUM_DIR_LIGHT_SHADOWS > 1
		#if UNROLLED_LOOP_INDEX == 0
		directLight.color *= receiveShadow ? sunShadow( dot( geometryNormal, directLight.direction ) ) : 1.0;
		#endif
		#else
		directLight.color *= receiveShadow ? mix( 1.0, shadowAt( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ].xyz, shadowPlane( vDirectionalShadowCoord[ i ].xyz ) ), directionalLightShadow.shadowIntensity ) : 1.0;
		#endif`).replace(shade, `#if NUM_DIR_LIGHT_SHADOWS < 2 || UNROLLED_LOOP_INDEX != 1
		${shade}
		#endif`);
  chunk.lights_fragment_begin = light.slice(0, from) + tail;
  return installed = true;
}

// 光源座標軸與 three 的 lookAt 相同：z 指向太陽，x 水平。
export function lightAxes(dir) {
  const z = dir.clone().normalize();
  const x = new THREE.Vector3(0, 1, 0).cross(z);
  if (x.lengthSq() < 1e-8) x.set(1, 0, 0);
  x.normalize();
  return { x, y: z.clone().cross(x), z };
}

// 模型外盒在光源方向的投影。只要涵蓋所有會投影的物體，模型外的地面影子也完整。
export function lightBounds(dir, box) {
  const a = lightAxes(dir), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], p = new THREE.Vector3();
  for (let i = 0; i < 8; i++) {
    p.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z);
    [a.x, a.y, a.z].forEach((v, k) => { const d = p.dot(v); lo[k] = Math.min(lo[k], d); hi[k] = Math.max(hi[k], d); });
  }
  // 桌面上的影子落在模型外：遠平面要延伸到外盒頂緣沿光線碰到桌面的地方，否則影子會被切掉一段。
  const drop = Math.min(14, (box.max.y - box.min.y) / Math.max(0.03, a.z.y));
  let floor = Infinity;
  for (let i = 0; i < 4; i++) floor = Math.min(floor, p.set(i & 1 ? box.max.x : box.min.x, box.max.y, i & 2 ? box.max.z : box.min.z).dot(a.z) - drop);
  lo[2] = Math.min(lo[2], floor);
  return { ...a, lo, hi };
}

// 偏移量（公尺）：深度誤差與一格陰影的大小同階，另留 0.12 公尺給數值誤差。
export const shadowBias = (texel) => ({ along: 0.12 + 0.32 * texel, normal: 0.08 + 0.42 * texel });

// 陽台、雨棚、鐵窗這類一公尺上下的構件，在涵蓋整座模型的陰影圖裡只佔一兩格，畫了也看不見；
// 只把它們畫進焦點周圍那張細緻陰影。畫之前把數量歸零，畫完還原。
export function fineShadowOnly(mesh, wideCamera, on = () => true) {
  let shown = null;
  mesh.onBeforeShadow = (renderer, object, view, shadowCamera) => { if (shadowCamera === wideCamera && on()) { shown = mesh.count; mesh.count = 0; } };
  mesh.onAfterShadow = () => { if (shown !== null) { mesh.count = shown; shown = null; } };
  return mesh;
}

export function createShadowRig({ key, scene, renderer, unit = 1, detail = true, detailSize = 2048 }) {
  const box = new THREE.Box3(), dir = new THREE.Vector3(0, 1, 0);
  let bounds = null, soft = 1.6, fineAt = null;
  const near = detail ? new THREE.DirectionalLight(0x000000, 0) : null;
  if (near) {
    near.name = 'detail-shadow';
    near.castShadow = true;
    near.shadow.mapSize.setScalar(detailSize);
    near.shadow.intensity = 0;
    near.shadow.autoUpdate = false;   // 只有近看時才隨主陰影重畫
    // 緊接在主光之後，讓它固定是第 1 張陰影圖。
    scene.add(near, near.target);
  }
  function place(light, cx, cy, w, h, softM) {
    const { x, y, z, lo, hi } = bounds, sh = light.shadow, cam = sh.camera;
    const reach = hi[2] + 0.2, at = z.clone().multiplyScalar(reach).addScaledVector(x, cx).addScaledVector(y, cy);
    light.position.copy(at);
    light.target.position.copy(at).addScaledVector(z, -1);
    light.updateMatrixWorld(); light.target.updateMatrixWorld();
    Object.assign(cam, { left: -w / 2, right: w / 2, top: h / 2, bottom: -h / 2, near: 0.1, far: reach - lo[2] + 0.1 });
    cam.updateProjectionMatrix();
    const texel = Math.max(w, h) / sh.mapSize.x / S, b = shadowBias(texel);
    sh.bias = -b.along * S / (cam.far - cam.near);
    sh.normalBias = b.normal * S;
    sh.radius = Math.max(1, softM / texel);
    return texel;
  }
  const state = { wide: 0, fine: 0, renders: 0 };
  return {
    light: near, state,
    // 太陽或模型外形改變時重新貼合。softM 為影子邊緣的寬度（公尺）。
    aim(direction, extent, softM = soft) {
      dir.copy(direction).normalize();
      box.copy(extent);
      soft = softM;
      bounds = lightBounds(dir, box);
      const { lo, hi } = bounds, pad = 0.004 * unit;
      state.wide = place(key, (lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, hi[0] - lo[0] + pad, hi[1] - lo[1] + pad, softM);
      if (near && fineAt) this.focus(fineAt.target, fineAt.dist, true);
    },
    // 焦點離開中央三分之一或縮放超過三成才重畫。以整格移動，靜止的影子邊緣不會爬動。
    focus(target, dist, force = false) {
      if (!near || !bounds) return false;
      const on = dist < 1.05 * unit;
      if (!on) { if (!near.shadow.intensity) return false; near.shadow.intensity = 0; near.shadow.autoUpdate = false; fineAt = null; return true; }
      const size = Math.max(0.16, Math.min(1.5, dist * 1.5));
      const same = fineAt && !force && Math.abs(Math.log(size / fineAt.size)) < 0.26 && fineAt.target.distanceTo(target) < fineAt.size * 0.16;
      if (same) return false;
      const { x, y } = bounds, step = size / near.shadow.mapSize.x;
      const cx = Math.round(target.dot(x) / step) * step, cy = Math.round(target.dot(y) / step) * step;
      state.fine = place(near, cx, cy, size, size, Math.min(soft, 0.35 + dist * 1.1));
      near.shadow.intensity = 1;
      near.shadow.autoUpdate = true;
      fineAt = { target: target.clone(), dist, size };
      state.renders++;
      return true;
    },
    // 鏡頭移動只需重畫近看那一張。畫完呼叫 settle()，之後照常兩張一起更新。
    only() {
      if (!near || renderer.shadowMap.needsUpdate || !near.shadow.intensity) return;
      key.shadow.autoUpdate = false;
      renderer.shadowMap.needsUpdate = true;
    },
    settle() { key.shadow.autoUpdate = true; },
    resize(size, fine) {
      key.shadow.map?.dispose(); key.shadow.map = null; key.shadow.mapSize.setScalar(size);
      if (near) { near.shadow.map?.dispose(); near.shadow.map = null; near.shadow.mapSize.setScalar(fine); near.shadow.intensity = 0; near.shadow.autoUpdate = false; }
      fineAt = null;
    },
  };
}
