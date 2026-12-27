import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'

var __dirname = dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  plugins: [react()],
  // The build's commit, for error reports (src/errorReporter.js).
  define: { __APP_RELEASE__: JSON.stringify(process.env.GITHUB_SHA ? process.env.GITHUB_SHA.slice(0, 7) : '') },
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
        replay: resolve(__dirname, 'replay.html'),
        // gift.html: buy, receive and spend a gift card for one creator's shop.
        gift: resolve(__dirname, 'gift.html'),
        // status.html: the public status page (/status), server/lib/statusMonitor.js.
        status: resolve(__dirname, 'status.html')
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
