import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Frontend dev server proxies the Laravel API.
const API_TARGET = process.env.SYNTAF_API || 'http://127.0.0.1:8090'
const HOST = process.env.SYNTAF_HOST || '127.0.0.1'

export default defineConfig({
  plugins: [react()],
  server: {
    host: HOST,
    port: 5173,
    // Allow access via LAN IP / hostname during development.
    allowedHosts: true,
    proxy: {
      '/api': { target: API_TARGET, changeOrigin: true },
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
})
