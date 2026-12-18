import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'lms-service-worker',
      apply: 'build',
      generateBundle(_, bundle) {
        // Os nomes dos arquivos do Vite já incluem o hash do conteúdo.
        const read = (name: string) => readFileSync(path.resolve(__dirname, name), 'utf8')
        const worker = read('sw.js')
        const hash = createHash('sha256').update(worker).update(Object.keys(bundle).sort().join('\n'))
        for (const file of ['index.html', 'public/offline.html', 'public/offline.js', 'public/app.webmanifest']) hash.update(read(file))
        this.emitFile({ type: 'asset', fileName: 'sw.js',
          source: worker.replace('__RELEASE__', hash.digest('hex').slice(0, 16)) })
      },
    }
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 5173,
    host: true,
    proxy: {
      '/api': {
        target: 'http://localhost:8080',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
      '/notifications/stream': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
      '^/(auth|movies|rate|favorite|watched|custom-lists|stats|notifications|lms-filmes|lmsfilmes|lms-rating|lmsrating|lms-favorite|lmsfavorite)': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
    }
  },
  build: {
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom', 'react-router-dom'],
          'vendor-query': ['@tanstack/react-query', 'axios', 'zustand'],
          'vendor-ui': ['lucide-react', 'sonner', 'canvas-confetti'],
        },
      },
    },
  },
})
