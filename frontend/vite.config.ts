import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// В разработке запросы /api и /media уходят на Django (порт 8000)
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:8000',
      '/media': 'http://127.0.0.1:8000',
    },
  },
})
