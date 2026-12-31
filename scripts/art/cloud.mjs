// Use Chromium's EGL backend in a Linux VM. The proxy preserves distinct
// byte ranges and the HTTP status, including missing tiles.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';

export function launchCloud() {
  return chromium.launch({
    env: { ...process.env, EGL_PLATFORM: 'surfaceless', LIBGL_ALWAYS_SOFTWARE: '1', LP_NUM_THREADS: '4' },
    executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
    args: [
      '--no-sandbox',
      '--use-gl=angle',
      '--use-angle=gl-egl',
      '--ignore-gpu-blocklist',
      '--disable-software-rasterizer',
      '--disable-gpu-sandbox',
      '--disable-dev-shm-usage',
      '--enable-precise-memory-info',
    ],
  });
}
export async function routeTiles(ctx, { map = false, out = 'work/art-direction' } = {}) {
  fs.mkdirSync(out + '/cache', { recursive: true });
  const proxy = async (r) => {
    const url = r.request().url(),
      range = r.request().headers().range;
    const key =
      out +
      '/cache/' +
      createHash('sha256')
        .update(url + (range || ''))
        .digest('hex');
    try {
      if (!fs.existsSync(key)) {
        const { stdout } = await promisify(execFile)(
          'curl',
          [
            '-sSL',
            '--retry',
            '2',
            '--max-time',
            '25',
            '-D',
            '-',
            ...(range ? ['-H', 'Range: ' + range] : []),
            url,
          ],
          { encoding: 'buffer', maxBuffer: 30000000 },
        );
        fs.writeFileSync(key + '.' + process.pid, stdout);
        fs.renameSync(key + '.' + process.pid, key);
      }
      const buf = fs.readFileSync(key);
      let start = 0,
        head;
      do {
        const i = buf.indexOf('\r\n\r\n', start);
        head = buf.subarray(start, i).toString();
        start = i + 4;
      } while (buf.subarray(start, start + 5).toString() === 'HTTP/');
      const status = Number(head.split(' ')[1]),
        headers = {
          'access-control-allow-origin': '*',
          'access-control-expose-headers': 'Content-Range,ETag,Content-Length',
        };
      for (const h of head.split('\r\n'))
        if (/^(content-range|content-type|etag|content-encoding):/i.test(h))
          headers[h.split(':')[0]] = h.slice(h.indexOf(':') + 1).trim();
      if (status >= 400) console.warn(url, status);
      await r.fulfill({ status, headers, body: buf.subarray(start) });
    } catch (e) {
      console.error(url, range, e.message);
      await r.abort().catch(() => {});
    }
  };
  await ctx.route(/^https:\/\/(data|tiles)\.itsmigu\.com\//, proxy);
  if (map) await ctx.route(/^https:\/\/tiles\.openfreemap\.org\//, proxy);
  await ctx.route(/google-analytics|googletagmanager/, (r) => r.abort());
}
