import { defineConfig } from 'vite';

// Junta el proceso principal y el servidor en un archivo, para que la app no lleve node_modules.
export default defineConfig({
  publicDir: false,
  build: { ssr: 'desktop/main.ts', outDir: 'dist-desktop', target: 'node24', rolldownOptions: { external: ['electron', 'vite'], output: { entryFileNames: 'main.js' } } },
  ssr: { noExternal: true, external: ['electron', 'vite'] },
});
