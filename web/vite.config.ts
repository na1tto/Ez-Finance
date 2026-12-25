import { defineConfig, loadEnv, type Plugin } from 'vite'
import tailwindcss from '@tailwindcss/vite'
import { keyKind } from './src/auth/publicKey.ts'

// Tudo que é VITE_* vai para o bundle: uma chave privilegiada reprova o build, sem imprimir o valor.
const refusePrivilegedKey: Plugin = {
  name: 'ez-finance:chave-publica',
  apply: 'build',
  configResolved({ env }) {
    if (keyKind(String(env.VITE_SUPABASE_PUBLIC_KEY ?? '').trim()) === 'privileged') {
      throw new Error('VITE_SUPABASE_PUBLIC_KEY é uma chave privilegiada. Use a publishable (ou a anon).')
    }
  },
}

export default defineConfig(({ mode }) => ({
  plugins: [tailwindcss(), refusePrivilegedKey],
  // A CSP do servidor não permite data:, então todo asset sai como arquivo.
  build: { assetsInlineLimit: 0 },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: { '/v1': loadEnv(mode, false, 'EZ_API_TARGET').EZ_API_TARGET || 'http://127.0.0.1:8080' },
  },
}))
