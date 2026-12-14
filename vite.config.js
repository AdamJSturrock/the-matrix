import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  build: {
    target: 'esnext',
    sourcemap: true,
    chunkSizeWarningLimit: 1400,
  },
  server: {
    port: 5173,
    open: false,
  },
})
