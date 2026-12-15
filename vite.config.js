import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  root: here('./client'),
  publicDir: here('./client/public'),
  resolve: { alias: { '@shared': here('./shared') } },
  server: { fs: { allow: [here('.')] } },
  build: {
    outDir: here('./dist'), emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 1200,
    rollupOptions: { output: { manualChunks: { three: ['three'] } } },
  },
});
