import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'

var __dirname = dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      // embed.html: the framed player (/embed/<roomId>, docs/EMBED.md).
      input: {
        main: resolve(__dirname, 'index.html'),
        embed: resolve(__dirname, 'embed.html'),
        // overlay.html: OBS browser sources (/overlay/<roomId>, docs/UNIFIED_CHAT.md).
        overlay: resolve(__dirname, 'overlay.html'),
        // tipjar.html: the framed tip jar (/tipjar/<username>).
        tipjar: resolve(__dirname, 'tipjar.html'),
        // song.html: the public song page (/song/<id>), song shop.
        song: resolve(__dirname, 'song.html'),
        // replay.html: the public replay page, replay shop.
        replay: resolve(__dirname, 'replay.html')
      },
      output: {
        manualChunks: {
          'react-vendor': ['react', 'react-dom'],
          'socket': ['socket.io-client'],
        }
      }
    },
    chunkSizeWarningLimit: 600
  }
})
