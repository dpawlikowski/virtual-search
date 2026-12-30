import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const isLibBuild = process.env.BUILD_MODE === 'lib'

export default defineConfig({
  plugins: [react()],
  worker: {
    format: 'es',
  },
  root: '.',
  server: {
    open: true,
    proxy: { '/api/v1/search': 'http://127.0.0.1:8787' },
  },
  ...(isLibBuild
    ? {
        build: {
          lib: {
            entry: { headless: 'src/headless.ts', index: 'src/index.ts', bff: 'src/bff.ts' },
            formats: ['es'] as const,
            fileName: (_format, name) => name + '.js',
          },
          rollupOptions: {
            external: ['react', 'react-dom', '@tanstack/react-virtual', 'minisearch', 'idb'],
          },
        },
      }
    : {
        base: process.env.BASE_URL ?? '/',
        build: {
          outDir: 'dist-demo',
          rollupOptions: {
            input: 'index.html',
          },
        },
      }),
})
