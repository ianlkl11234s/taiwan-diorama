// Dev-only adapter. Apply exactly these substitutions in memory or print a reviewable diff.
import { createServer } from 'vite';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const edits = {
  'web/places/index.js': [
    ['// Tiny spatial index.', `import { selections, resolveStudio } from './landmark-studio/registry.js';
// Tiny spatial index.`],
    ['export async function loadPlaces', `for (const [key, row] of Object.entries(selections)) locations[key] = row.center;
export async function loadPlaces`],
    [": (await import('./landmarks.js')).sites[id]", ": selections[id] ? await resolveStudio(id) : (await import('./landmarks.js')).sites[id]"],
  ],
  'web/places/spatial.js': [
    ['const clamp =', `import { selections, resolveStudio } from './landmark-studio/registry.js';
for (const [key, row] of Object.entries(selections)) {
  const r = Math.ceil(Math.hypot(...row.size.slice(0, 2)));
  extents[key] = [-r, r, -r, r];
}
const clamp =`],
    ["if (id === 'port') return portSite();", "if (selections[id]) return outlinedSite(await resolveStudio(id));\n  if (id === 'port') return portSite();"],
  ],
  'web/places-adapter.js': [
    ['const beacons =', "import { selections } from './places/landmark-studio/registry.js';\nconst beacons ="],
    ['function bridgeAxis(p)', `for (const [key, row] of Object.entries(selections)) {
  labels[key] = row.name;
  if (row.beacon) beacons[key] = row.beacon;
}
function bridgeAxis(p)`],
  ],
};
function adapt(file, code) {
  for (const [anchor, replace] of edits[file]) {
    if (code.split(anchor).length !== 2) throw Error('Recheck integration anchor in ' + file);
    code = code.replace(anchor, replace);
  }
  return code;
}
if (process.argv.includes('--patch')) {
  for (const file of Object.keys(edits)) {
    const input = adapt(file, readFileSync(file, 'utf8'));
    const result = spawnSync('diff', ['-u', '--label', 'a/'+file, '--label', 'b/'+file, file, '-'], { input });
    if (result.status !== 1) throw Error(String(result.stderr));
    process.stdout.write(result.stdout);
  }
} else {
  const server = await createServer({
    server: { host: '127.0.0.1', port: Number(process.env.STUDIO_PORT || 4391), strictPort: true, hmr: false },
    plugins: [{name:'landmark-preview', enforce:'pre', transform(code, id) {
      const file = Object.keys(edits).find(p => id.endsWith('/'+p));
      if (file) code = adapt(file, code);
      // Vite serves JSON imports as JS modules, including dynamic imports.
      if (id.endsWith('.js') && id.includes('/web/'))
        return code.replace(/(import\(['"][^'"]+\.json['"]),\s*\{\s*with:\s*\{\s*type:\s*['"]json['"]\s*\}\s*\}/g, '$1');
    }}],
  });
  await server.listen();
  server.printUrls();
}
