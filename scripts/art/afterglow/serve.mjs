// Preview only the curated exhibition files. Source data stays outside the web root.
import http from 'node:http';
import { createReadStream, statSync, lstatSync } from 'node:fs';
import { resolve, extname } from 'node:path';
const folder = resolve(process.argv[2] || 'work/after/public');
const types = {
  '.mp4': 'video/mp4',
  '.jpg': 'image/jpeg',
  '.zip': 'application/zip',
  '.html': 'text/html; charset=utf-8',
};
http
  .createServer((req, res) => {
    const fail = (n) => {
      res.writeHead(n);
      res.end();
    };
    if (!['GET', 'HEAD'].includes(req.method)) return fail(405);
    const url = new URL(req.url, 'http://localhost');
    const f = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    if (!/^[a-z0-9_-]+\.(mp4|html|jpg|zip)$/i.test(f)) return fail(404);
    const path = resolve(folder, f);
    let size;
    try {
      if (!lstatSync(path).isFile()) return fail(404);
      size = statSync(path).size;
    } catch {
      return fail(404);
    }
    res.setHeader('Content-Type', types[extname(f)]);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'private, no-cache');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (url.searchParams.has('save') || f.endsWith('.zip'))
      res.setHeader('Content-Disposition', 'attachment; filename="' + f + '"');
    let start = 0,
      end = size - 1;
    if (req.headers.range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
      if (!match || !(match[1] || match[2])) return fail(416);
      start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
      if (match[1] && match[2]) end = Math.min(end, Number(match[2]));
      if (start > end) {
        res.setHeader('Content-Range', 'bytes */' + size);
        return fail(416);
      }
      res.setHeader('Content-Range', 'bytes ' + start + '-' + end + '/' + size);
      res.statusCode = 206;
    }
    res.setHeader('Content-Length', end - start + 1);
    if (req.method === 'HEAD') return res.end();
    const stream = createReadStream(path, { start, end });
    res.on('close', () => stream.destroy());
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  })
  .listen(Number(process.env.PORT || 3000), '127.0.0.1');
