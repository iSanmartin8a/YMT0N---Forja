import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const root = join(import.meta.dirname, 'landing');
const { version } = JSON.parse(readFileSync(join(import.meta.dirname, 'package.json'), 'utf8')) as { version: string };

// Página estática: vale cualquier alojamiento. LANDING_BASE fija la subcarpeta para que funcione también sin barra final (/forja).
export default defineConfig({
  root, base: process.env.LANDING_BASE ?? './', plugins: [react()],
  define: { __VERSION__: JSON.stringify(version) },
  server: { port: 4340, strictPort: true, host: '127.0.0.1' },
  build: { outDir: '../dist-landing', emptyOutDir: true, rolldownOptions: { input: [join(root, 'index.html'), join(root, 'demo.html')] } },
});
