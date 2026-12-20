import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

const demo = process.env.VITE_DEMO === '1';
export default defineConfig({
  root: 'src/client',
  base: './', // relative asset paths so the same build works on GitHub Pages under /<repo>/
  plugins: [react(), ...(demo ? [viteSingleFile()] : [])],
  build: { outDir: demo ? '../../dist-demo' : '../../dist', emptyOutDir: true, chunkSizeWarningLimit: 2000 },
  server: { port: 5173, proxy: { '/api/': 'http://localhost:8787' } },
  test: { root: '.', include: ['test/**/*.test.ts'] },
} as any);
