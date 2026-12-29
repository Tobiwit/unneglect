import { defineConfig } from 'vite'
import { backend } from './dev.js'

export default defineConfig({
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  plugins: [backend()],
  server: { watch: { ignored: ['**/.data/**'] } },
  build: { target: 'es2022', assetsInlineLimit: 0 },
})
