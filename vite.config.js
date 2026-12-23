import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { env } from 'node:process'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const stemsDir = env.GITMUSIC_TRANCE_STEMS_DIR
const stemAssets = {
  '/trance-performance.json': 'application/json',
  '/trance-performance.mp3': 'audio/mpeg',
}

const localStems = {
  name: 'gitmusic-local-trance-stems',
  configureServer(server) {
    server.middlewares.use('/__gitmusic', async (request, response, next) => {
      const name = request.url
      if (!Object.hasOwn(stemAssets, name)) return next()
      if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(request.socket.remoteAddress)) {
        response.statusCode = 404
        return response.end()
      }
      try {
        const contents = await readFile(join(stemsDir, name.slice(1)))
        response.setHeader('Content-Type', stemAssets[name])
        response.end(contents)
      } catch {
        response.statusCode = 404
        response.end()
      }
    })
  },
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), stemsDir && localStems],
  define: { 'import.meta.env.VITE_GITMUSIC_TRANCE_STEMS': JSON.stringify(Boolean(stemsDir)) },
  base: '/',
  server: {
    proxy: {
      '/api/gitlab': {
        target: 'https://gitlab.com',
        changeOrigin: true,
        rewrite: (path) => {
          const url = new URL(path, 'http://localhost');
          const username = url.searchParams.get('username');
          return `/users/${username}/calendar.json`;
        }
      }
    }
  }
})
