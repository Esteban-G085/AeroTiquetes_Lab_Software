import { defineConfig } from 'vitest/config'
import { loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath, URL } from 'node:url'

// Un solo alias (@ -> src) para que los imports no dependan de la profundidad
// de carpetas y los módulos se puedan mover/unir sin romper rutas relativas.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')

  // El frontend de producción siempre debe saber a qué API llamar. Sin esto,
  // el build apuntaría al fallback de desarrollo (localhost) y fallaría en Vercel.
  if (mode === 'production' && !(env.VITE_API_URL || '').trim()) {
    throw new Error(
      'VITE_API_URL es obligatoria para el build de producción (por ejemplo https://api.tudominio.com).',
    )
  }

  return {
    plugins: [react()],
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    server: { port: 5173, strictPort: true }, // el backend habilita CORS para este origen
    test: {
      environment: 'jsdom',
      globals: true,
      setupFiles: './src/test/setup.js',
      css: false,
      coverage: {
        provider: 'v8',
        include: ['src/**/*.{js,jsx}'],
        exclude: ['src/**/*.test.{js,jsx}', 'src/test/**', 'src/main.jsx', 'src/pages/DevUiPage.jsx'],
        reporter: ['text-summary', 'text', 'html'],
      },
    },
  }
})
