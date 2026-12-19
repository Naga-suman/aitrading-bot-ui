import { fileURLToPath } from 'node:url'
import { defineConfig, loadEnv, type ProxyOptions } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// The backend services do not send CORS headers, so the browser never calls them
// directly: every request goes to this server under /svc/<service>/... and is proxied.
// Point the targets at your services in ../.env, the file all services share (see .env.example).
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, fileURLToPath(new URL('..', import.meta.url)), '')
  const target = (name: string, fallback: string) => env[name] || fallback

  const route = (prefix: string, url: string, ws = false): Record<string, ProxyOptions> => ({
    [prefix]: {
      target: url,
      changeOrigin: true,
      ws,
      rewrite: (path) => path.slice(prefix.length) || '/',
    },
  })

  const proxy = {
    ...route('/svc/kite', target('KITE_API_URL', 'http://localhost:8001'), true),
    ...route('/svc/ai', target('AI_API_URL', 'http://localhost:8090')),
    ...route('/svc/news', target('NEWS_API_URL', 'http://localhost:8080')),
    ...route('/svc/logs', target('LOGGING_API_URL', 'http://localhost:8003')),
  }

  return {
    plugins: [react(), tailwindcss()],
    server: { port: Number(env.UI_PORT || 5173), strictPort: true, proxy },
    preview: { port: Number(env.UI_PORT || 5173), strictPort: true, proxy },
  }
})
