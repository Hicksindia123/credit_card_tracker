import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// GitHub Pages serves projects at https://<username>.github.io/<repo-name>/.
// In GitHub Actions, VITE_BASE_PATH is set automatically to /<repo-name>/.
// For local dev (`npm run dev`), it defaults to '/'.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  base: process.env.VITE_BASE_PATH || '/',
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
