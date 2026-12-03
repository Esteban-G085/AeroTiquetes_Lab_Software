// Única puerta de entrada a las variables de entorno.
// Nadie más debería leer import.meta.env directamente.
const apiUrl = (import.meta.env.VITE_API_URL ?? '').trim()

// En producción no se admite el fallback: un build mal configurado apuntaría
// silenciosamente a localhost. El build también lo verifica (vite.config.js).
if (!apiUrl && import.meta.env.PROD) {
  throw new Error('VITE_API_URL es obligatoria en el build de producción.')
}

export const env = {
  apiUrl: apiUrl || 'http://localhost:8000',
  // Inactividad (RNF06). Debe ser <= a JWT_EXPIRE_MINUTES del backend (30).
  idleMinutes: Number(import.meta.env.VITE_IDLE_MINUTES) || 30,
  isDev: import.meta.env.DEV,
}
