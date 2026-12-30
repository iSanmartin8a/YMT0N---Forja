import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { createApi, json, type Config } from './api.ts';
import { UserError } from './store.ts';

export const ROOT = join(import.meta.dirname, '..');
const DIST = join(ROOT, 'dist');

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.svg': 'image/svg+xml', '.png': 'image/png',
};

function serveStatic(res: ServerResponse, pathname: string): void {
  const wanted = normalize(join(DIST, decodeURIComponent(pathname)));
  const file = wanted.startsWith(DIST + sep) && existsSync(wanted) && statSync(wanted).isFile() ? wanted : join(DIST, 'index.html');
  if (!existsSync(file)) { res.writeHead(500).end('Falta compilar: npm run build'); return; }
  res.writeHead(200, {
    'content-type': MIME[extname(file)] ?? 'application/octet-stream',
    // Los nombres de /assets cambian con su contenido; el resto se comprueba siempre.
    'cache-control': file.startsWith(join(DIST, 'assets')) ? 'public, max-age=31536000, immutable' : 'no-cache',
    'content-security-policy': "default-src 'self'; img-src 'self' data:; font-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin',
  });
  createReadStream(file).pipe(res);
}

/** Servidor completo: la API y la página, compilada o con Vite recargando al editar. */
export async function createForja(config: Config, dev = false): Promise<Server> {
  const api = createApi(config);
  const server = createServer();
  const vite = dev
    ? await (await import('vite')).createServer({ root: ROOT, appType: 'spa', server: { middlewareMode: true, hmr: { server } } })
    : null;
  if (vite) server.on('close', () => void vite.close());

  server.on('request', async (req: IncomingMessage, res: ServerResponse) => {
    try {
      const url = new URL(req.url ?? '/', config.origin);
      // En local, solo este ordenador: ni otras webs abiertas en el navegador ni dominios que apunten aquí.
      if (config.local && !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host ?? '')) { res.writeHead(403).end(); return; }
      // En la app de escritorio, al navegador solo le toca el permiso de Strava.
      if (config.desktop && req.headers['x-forja-ventana'] !== config.desktop.key && !/^\/api\/strava\/(connect|callback)$/.test(url.pathname)) {
        res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' }).end('Abre Forja desde su aplicación.');
        return;
      }
      if (url.pathname.startsWith('/api/')) await api(req, res, url);
      else if (vite) vite.middlewares(req, res);
      else serveStatic(res, url.pathname);
    } catch (e) {
      const known = e instanceof UserError;
      if (!known) console.error(e);
      const network = (e instanceof TypeError && e.message === 'fetch failed') || (e instanceof Error && e.name === 'TimeoutError');
      const message = known ? e.message
        : network ? 'No hay conexión con el servicio. Revisa tu red y prueba otra vez.'
        : config.desktop ? 'Algo ha fallado en Forja. Ciérrala, ábrela y prueba otra vez.'
        : config.local ? 'Algo ha fallado en el servidor local. Mira la terminal.' : 'Algo ha fallado en Forja. Prueba otra vez en un rato.';
      if (!res.headersSent) json(res, known ? e.status : 500, { error: message });
      else res.end();
    }
  });
  return server;
}
