import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig(({ mode }) => ({
  resolve: mode === 'falso' ? { alias: { './db.js': resolve(import.meta.dirname, 'tests/db-falso.js'), './supa.js': resolve(import.meta.dirname, 'tests/supa-falso.js') } } : {},
  build: {
    rollupOptions: {
      input: { app: resolve(import.meta.dirname, 'index.html'), painel: resolve(import.meta.dirname, 'painel.html') },
    },
  },
}));
