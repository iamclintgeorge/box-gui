import path from 'node:path'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// Built into the Python package, which serves it. In dev, /api goes to the Flask service.
export default defineConfig({
  plugins: [vue()],
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  build: { outDir: path.resolve(import.meta.dirname, '../box_gui/static'), emptyOutDir: true },
  server: { port: 5373, proxy: { '/api': 'http://127.0.0.1:9001' } },
  test: { environment: 'jsdom' },
})
