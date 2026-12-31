declare const __VERSION__: string;
/** Dirección donde están los instaladores, sin barra final. Se define al compilar con VITE_DOWNLOADS. */
const BASE: string | undefined = import.meta.env.VITE_DOWNLOADS;

// `ready` solo pasa a true cuando esa versión se ha probado en un equipo de verdad.
const FILES = [
  { id: 'mac-arm64', name: 'Mac con Apple Silicon', detail: 'M1 o posterior', ext: 'dmg', ready: true },
  { id: 'mac-x64', name: 'Mac con Intel', detail: 'Modelos hasta 2020 o 2021', ext: 'dmg', ready: false },
  { id: 'win-x64', name: 'Windows', detail: 'Windows 10 y 11, 64 bits', ext: 'exe', ready: false },
];
export const DOWNLOADS = FILES.map((f) => ({ ...f, url: BASE && f.ready ? `${BASE}/Forja-${__VERSION__}-${f.id}.${f.ext}` : null }));
