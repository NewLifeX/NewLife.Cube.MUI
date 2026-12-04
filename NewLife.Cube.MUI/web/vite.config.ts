import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';
import type { IncomingMessage } from 'node:http';

/** 浏览器直接访问 SPA 路由（Accept 含 text/html）时交给 Vite 返回 index.html，API/XHR 才走代理 */
function spaBypass(req: IncomingMessage) {
  const accept = String(req.headers.accept ?? '');
  return accept.includes('text/html') ? '/index.html' : undefined;
}

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': resolve(import.meta.dirname, 'src'),
    },
  },
  server: {
    port: 5181,
    proxy: {
      '/Admin': { target: 'http://localhost:7123', changeOrigin: true, bypass: spaBypass },
      '/Cube': { target: 'http://localhost:7123', changeOrigin: true, bypass: spaBypass },
      '/Sso': { target: 'http://localhost:7123', changeOrigin: true },
      '/api': { target: 'http://localhost:7123', changeOrigin: true },
      '/Auth': { target: 'http://localhost:7123', changeOrigin: true, bypass: spaBypass },
      '/Notify': { target: 'http://localhost:7123', changeOrigin: true },
      '/Ai': { target: 'http://localhost:7123', changeOrigin: true },
    },
  },
  build: {
    outDir: '../wwwroot',
    emptyOutDir: true,
  },
});
