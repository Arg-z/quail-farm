import { defineConfig } from 'vite';

// Port tetap sesuai AGENTS.md: Vite 5173, API 8787.
export default defineConfig({
  server: {
    port: 5173,
    strictPort: true,
    host: true,
    allowedHosts: true,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8787',
        changeOrigin: true,
      },
    },
  },
  build: {
    target: 'es2022',
  },
});