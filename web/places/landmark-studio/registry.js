import sites from './sites.json' with { type: 'json' };

// Isolate each A/B pair, even when two landmarks are neighbours.
const selected = new URLSearchParams(globalThis.location?.search).get('studio');
export const selections = selected === 'all' ? sites :
  Object.hasOwn(sites, selected) ? { [selected]: sites[selected] } : {};

const models = import.meta.glob('./models/*.js');
const sitesById = new Map();
export function resolveStudio(id) {
  if (!sitesById.has(id)) sitesById.set(id, loadSite(id).catch(error=>{
    sitesById.delete(id);
    throw error;
  }));
  return sitesById.get(id);
}

async function loadSite(id) {
  const load = models['./models/' + id + '.js'];
  if (!load) throw Error('Missing landmark ' + id);
  const start = performance.now();
  const { default: build } = await load();
  const { makeSite } = await import('./kit.js');
  return makeSite(sites[id], build, performance.now() - start);
}
