// Aplicación de escritorio: el mismo servidor y el mismo panel de siempre, dentro de una ventana.
import { randomBytes } from 'node:crypto';
import type { Server } from 'node:http';
import { join } from 'node:path';
import { app, BrowserWindow, dialog, Menu, safeStorage, screen, session, shell } from 'electron';
import { createForja } from '../server/http.ts';
import { fileStore, UserError, type Vault } from '../server/store.ts';
import { freshStrava } from '../server/strava.ts';

const PORTS = Array.from({ length: 10 }, (_, i) => 4330 + i);
// Para probar sin tocar los datos de verdad.
if (process.env.FORJA_DATA) app.setPath('userData', process.env.FORJA_DATA);
const DATA = join(app.getPath('userData'), 'datos');

/** El llavero en Mac y DPAPI en Windows: el archivo copiado a otro ordenador no sirve de nada. */
const vault: Vault = {
  seal(text) {
    if (!safeStorage.isEncryptionAvailable()) throw new UserError('El sistema no deja cifrar las claves, así que no se han guardado.');
    return safeStorage.encryptString(text).toString('base64');
  },
  open: (sealed) => safeStorage.decryptString(Buffer.from(sealed, 'base64')),
};

const key = randomBytes(32).toString('hex');
let origin = '';
let win: BrowserWindow | null = null;

async function listen(): Promise<void> {
  const local = fileStore(DATA, vault);
  const purge = () => freshStrava(local).catch((e: unknown) => console.error('No se ha podido borrar lo caducado de Strava:', e));
  void purge();
  setInterval(purge, 3600_000);
  for (const port of PORTS) {
    const at = `http://localhost:${port}`;
    const server = await createForja({ origin: at, local, desktop: { key, done: (notice) => showWindow(`/?aviso=${notice}`) } });
    if (await tryPort(server, port)) { origin = at; return; }
  }
  throw new Error('Los puertos que usa Forja (4330 a 4339) están ocupados por otros programas.');
}

const tryPort = (server: Server, port: number) => new Promise<boolean>((ok, fail) => {
  server.once('error', (e: NodeJS.ErrnoException) => (e.code === 'EADDRINUSE' ? ok(false) : fail(e)));
  server.listen(port, '127.0.0.1', () => ok(true));
});

/** Los enlaces de fuera, y el permiso de Strava, van al navegador de la persona: ahí ya tiene su sesión. */
const outside = (url: string) => { if (/^https:\/\//.test(url) || url === `${origin}/api/strava/connect`) void shell.openExternal(url); };

function showWindow(path?: string): void {
  if (win) {
    if (path) void win.loadURL(origin + path);
    if (win.isMinimized()) win.restore();
    win.show();
    app.focus({ steal: true });
    return;
  }
  const area = screen.getPrimaryDisplay().workAreaSize;
  win = new BrowserWindow({
    width: Math.min(1440, area.width), height: Math.min(900, area.height), minWidth: 900, minHeight: 600,
    title: 'Forja', backgroundColor: '#0b0f24', show: false,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  win.once('ready-to-show', () => win?.show());
  win.on('closed', () => { win = null; });
  win.webContents.setWindowOpenHandler(({ url }) => { outside(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e) => {
    if (new URL(e.url).origin === origin && !new URL(e.url).pathname.startsWith('/api/')) return;
    e.preventDefault();
    outside(e.url);
  });
  void win.loadURL(origin + (path ?? '/'));
}

const menu = () => Menu.buildFromTemplate([
  ...(process.platform === 'darwin' ? [{
    label: 'Forja', submenu: [
      { role: 'about' as const, label: 'Acerca de Forja' }, { type: 'separator' as const },
      { role: 'hide' as const, label: 'Ocultar Forja' }, { role: 'hideOthers' as const, label: 'Ocultar otros' }, { type: 'separator' as const },
      { role: 'quit' as const, label: 'Salir de Forja' },
    ],
  }] : []),
  { label: 'Edición', submenu: [
    { role: 'undo', label: 'Deshacer' }, { role: 'redo', label: 'Rehacer' }, { type: 'separator' },
    { role: 'cut', label: 'Cortar' }, { role: 'copy', label: 'Copiar' }, { role: 'paste', label: 'Pegar' }, { role: 'selectAll', label: 'Seleccionar todo' },
  ] },
  { label: 'Ver', submenu: [
    { role: 'reload', label: 'Recargar' }, { type: 'separator' },
    { role: 'resetZoom', label: 'Tamaño real' }, { role: 'zoomIn', label: 'Ampliar' }, { role: 'zoomOut', label: 'Reducir' }, { type: 'separator' },
    { role: 'togglefullscreen', label: 'Pantalla completa' },
  ] },
  { label: 'Ventana', submenu: [{ role: 'minimize', label: 'Minimizar' }, { role: 'close', label: 'Cerrar' }] },
  { label: 'Ayuda', submenu: [{ label: 'Abrir la carpeta de datos', click: () => void shell.openPath(DATA) }] },
]);

// Dos copias a la vez se pisarían los datos: la segunda solo trae al frente la primera.
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (origin) showWindow(); });
  app.on('activate', () => { if (origin) showWindow(); });
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
  void app.whenReady().then(async () => {
    Menu.setApplicationMenu(menu());
    // Solo esta ventana puede leer los datos; ni otros programas ni otras personas del ordenador.
    session.defaultSession.webRequest.onBeforeSendHeaders((d, done) => {
      done({ requestHeaders: new URL(d.url).origin === origin ? { ...d.requestHeaders, 'x-forja-ventana': key } : d.requestHeaders });
    });
    session.defaultSession.setPermissionRequestHandler((_, permission, done) => done(permission === 'clipboard-sanitized-write'));
    await listen();
    showWindow();
  }).catch((e: Error) => {
    dialog.showErrorBox('Forja no ha podido arrancar', e.message);
    app.quit();
  });
}
