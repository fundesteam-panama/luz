// Servidor local para probar Luz en el navegador sin tocar los datos reales.
// Uso: node herramientas/servidor-local.mjs [puerto]   (por defecto 3917)
// Variables: las de .env.local + OPENROUTER_API_KEY / GROQ_API_KEY del entorno. Fuerza LUZ_PREFIJO=prueba-local/
// para que TODO lo que escriba quede bajo prueba-local/… en el Blob (nunca en candidatos/ reales).
import http from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';

const raiz = join(import.meta.dirname, '..');
for (const l of (existsSync(join(raiz, '.env.local')) ? readFileSync(join(raiz, '.env.local'), 'utf8') : '').split(/\r?\n/)) {
  const m = l.match(/^([A-Z0-9_]+)="?(.*?)"?$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
}
process.env.LUZ_PREFIJO = process.env.LUZ_PREFIJO_LOCAL || 'prueba-local/';
if (!process.env.LUZ_PREFIJO.startsWith('prueba')) throw new Error('El servidor local solo escribe bajo un prefijo de prueba.');
process.chdir(raiz);

const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.svg': 'image/svg+xml', '.json': 'application/json' };
const leerCuerpo = req => new Promise(ok => { const p = []; req.on('data', c => p.push(c)); req.on('end', () => ok(Buffer.concat(p))); });

http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://localhost');
  if (u.pathname.startsWith('/api/')) {
    const nombre = u.pathname.slice(5).replace(/[^a-z-]/g, '');
    const archivo = join(raiz, 'api', `${nombre}.js`);
    if (!existsSync(archivo)) { res.writeHead(404); return res.end('no'); }
    const { default: h } = await import('file://' + archivo.replace(/\\/g, '/'));
    req.query = Object.fromEntries(u.searchParams);
    if (nombre !== 'whatsapp') {
      const b = await leerCuerpo(req);
      try { req.body = b.length ? JSON.parse(b.toString()) : {}; } catch { req.body = b.toString(); }
    }
    res.status = c => { res.statusCode = c; return res; };
    res.json = o => { if (!res.getHeader('Content-Type')) res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(o)); return res; };
    res.send = t => { res.end(typeof t === 'string' ? t : JSON.stringify(t)); return res; };
    try { await h(req, res); } catch (e) { console.error(e); if (!res.headersSent) { res.statusCode = 500; res.end(String(e)); } }
    return;
  }
  let ruta = join(raiz, 'public', decodeURIComponent(u.pathname));
  if (existsSync(ruta) && statSync(ruta).isDirectory()) ruta = join(ruta, 'index.html');
  if (!existsSync(ruta)) { res.writeHead(404); return res.end('no'); }
  res.writeHead(200, { 'Content-Type': TIPOS[extname(ruta)] || 'application/octet-stream' });
  res.end(readFileSync(ruta));
}).listen(Number(process.argv[2]) || 3917, () => console.log(`Luz local en http://localhost:${Number(process.argv[2]) || 3917}/luz/ (prefijo ${process.env.LUZ_PREFIJO})`));
