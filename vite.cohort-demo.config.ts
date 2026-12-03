// Standalone build of the Cohort Analytica sales demo:
//   npx vite build --config vite.cohort-demo.config.ts
// Output: dist-cohort-demo/ (relative paths, hash routing, no Supabase).
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react-swc';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  base: './',
  publicDir: false,
  resolve: { alias: { '@': path.resolve(__dirname, './src') } },
  build: {
    outDir: 'dist-cohort-demo',
    emptyOutDir: true,
    rollupOptions: { input: path.resolve(__dirname, 'cohort-analytica-demo.html') },
  },
});
