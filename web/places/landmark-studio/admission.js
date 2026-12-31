import rules from '../../../docs/landmark-studio/viewer-allowlist.json' with { type: 'json' };
import sources from '../../data-sources.json' with { type: 'json' };
import legacy from '../../landmarks.json' with { type: 'json' };
import { locations } from '../index.js';
import { previewAt } from './edition.js';

// The public viewer should not bundle the rest of the studio's research models.
const models = {
  ntm: () => import('./models/ntm.js'),
  shihsan: () => import('./models/shihsan.js'),
  chiayi: () => import('./models/chiayi.js'),
  hayashi: () => import('./models/hayashi.js'),
  weather: () => import('./models/weather.js'),
};

// Check twice: against the untouched clone and against the viewer's working
// list after settlement, special-building overrides and buried-block removal.
export function matchHost(rule, buildings, hits) {
  if (!rule || hits.length !== 1) return null;
  const host = hits[0];
  const index = buildings.indexOf(host);
  if (index < 0 || host.id !== rule.id || host.pn !== rule.name || host.src !== rule.src ||
      host.lm || host.lm_name || host.lm_at || host.on !== undefined ||
      JSON.stringify(host.rings) !== JSON.stringify(rule.rings) ||
      buildings.some((b, i) => b.on === index || (i !== index && b.id === rule.id))) return null;
  return host;
}

export async function admit(id, pack) {
  const site = previewAt(id, pack?.meta);
  if (!site || !Object.hasOwn(models,id) || !Object.hasOwn(rules,id) || Object.hasOwn(locations,id) ||
      legacy.landmarks.some(row => row.id === id)) return null;
  const rule = rules[id];
  const {meta,buildings,features,water,roads,height,marine} = pack;
  if (rule.source !== sources.files.buildings || rule.name !== site.name ||
      meta.center.lon !== rule.center[0] || meta.center.lat !== rule.center[1] ||
      meta.generator !== 'browser' || meta.args?.seed !== 20261211 || meta.args.shape ||
      meta.missing?.length !== 0 || !meta.satellite || !(height instanceof ArrayBuffer) ||
      !Array.isArray(buildings) || buildings.some(b => !b?.rings?.length) ||
      !matchHost(rule,buildings,buildings.filter(b => b.id === rule.id))) return null;

  // Preserve the order and binary encoding used in the reviewed snapshot.
  const dem = btoa(String.fromCharCode(...new Uint8Array(height)));
  const payload = JSON.stringify([site,meta.base_m,meta.sea,meta.height,dem,buildings,features,water,roads,marine]);
  const digest = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(payload));
  const hex = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2,'0')).join('');
  if (hex !== rule.evidence) return null;
  return {
    id, name: site.name,
    async load() {
      const {default:build} = await models[id]();
      const {makeSite} = await import('./kit.js');
      return makeSite(site,build);
    },
    host: (rows,hits) => matchHost(rule,rows,hits),
  };
}
