import { defineConfig } from 'vite';
export default defineConfig({
  base: './',
  // CR-0030：WebGPU＋TSL 管線 — 將 `three` 解析到 `three/webgpu`（WebGPURenderer／NodeMaterial）進入點
  resolve: {
    alias: [
      { find: /^three$/, replacement: 'three/webgpu' },
    ],
  },
  server: { port: 5178, strictPort: false },
  build: {
    outDir: 'dist',
    target: 'esnext',
    chunkSizeWarningLimit: 2000,
  },
});
