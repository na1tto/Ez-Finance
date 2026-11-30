import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => ({
  server: {
    host: '127.0.0.1', port: 5173, strictPort: true,
    proxy: { '/v1': loadEnv(mode, false, 'EZ_API_TARGET').EZ_API_TARGET || 'http://127.0.0.1:8080' },
  },
}))
