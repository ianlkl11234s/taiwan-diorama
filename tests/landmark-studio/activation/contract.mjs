// Test oracle only. Never imported by the map or by the model registry.
// Compare the unmodified Worker payload before any viewer-side transformations.
export async function evidence(pack,site) {
  const {meta,buildings,features,water,roads,height,marine}=pack;
  // pack.py serializes the Worker's small Float32 DEM buffer as base64.
  const dem=height instanceof ArrayBuffer ? btoa(String.fromCharCode(...new Uint8Array(height))) :
    height?.type==='ArrayBuffer' ? height.binary : null;
  if (!dem) throw Error('no DEM');
  const json = JSON.stringify([site,meta.base_m,meta.sea,meta.height,dem,buildings,features,water,roads,marine]);
  const bytes = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(json));
  return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
}

// Revalidate after dropBuried, at the last point before suppression. Never
// identify the host by its position in an array. All hits must resolve to it.
export function uniqueHost(rule,buildings,hits) {
  if (!rule || hits.length!==1) return false;
  const host=hits[0],index=buildings.indexOf(host);
  return index>=0 && host.id===rule.id && host.pn===rule.name && host.src===rule.src &&
    !host.lm && !host.lm_name && !host.lm_at && host.on===undefined &&
    JSON.stringify(host.rings)===JSON.stringify(rule.rings) &&
    !buildings.some(b=>(b!==host && b.id===host.id) || b.on===index);
}

export async function eligible({rules,key,enabled,pack,site,legacy,clipRing,source}) {
  if(enabled!==true || typeof key!=='string' || !Object.hasOwn(rules,key) ||
     !site || site.refine || site.beacon || legacy.has(key) || clipRing!=null) return false;
  const rule=rules[key],m=pack?.meta;
  if (!m || m.generator!=='browser' || m.size_m!==800 || m.clip!=null || m.args?.shape ||
      m.args?.seed!==20261211 || m.missing?.length!==0 || !m.satellite ||
      m.center?.lon!==rule.center[0] || m.center?.lat!==rule.center[1] ||
      source!==rule.source || !Array.isArray(pack.buildings) || pack.buildings.some(b=>!b?.rings?.length)) return false;
  const hits=pack.buildings.filter(b=>b?.id===rule.id);
  if (!uniqueHost(rule,pack.buildings,hits)) return false;
  try { return await evidence(pack,site)===rule.evidence } catch { return false }
}
