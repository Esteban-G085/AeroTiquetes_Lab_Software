import { lazy } from 'react'
import { ROLES } from '@/config/roles'

const { VISITANTE, CLIENTE } = ROLES

// F1 — módulo Tiquetes, sillas y check-in (Sprint 3: F1-18 … F1-22). El check-in rápido lo puede usar un visitante (sin sesión).
// Las rutas con parámetro del cliente van bajo /tiquetes/:id; el check-in rápido es la página pública /check-in.
export default {
  name: 'tiquetes',
  routes: [
    { path: '/tiquetes/:id', title: 'Mi tiquete', Component: lazy(() => import('./pages/TiquetePage')), roles: [CLIENTE] },
    { path: '/tiquetes/:id/check-in', title: 'Check-in', Component: lazy(() => import('./pages/CheckinTiquetePage')), roles: [CLIENTE] },
    { path: '/check-in', title: 'Check-in rápido', Component: lazy(() => import('./pages/CheckinRapidoPage')),
      roles: [VISITANTE, CLIENTE], nav: { label: 'Check-in', area: 'main', order: 40 } },
  ],
}

// Reglas de la ventana de check-in que también usa el historial de compras (evita duplicarlas).
export { ventanaCheckin } from './rules'
