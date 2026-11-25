import { lazy } from 'react'
import { ROLES } from '@/config/roles'

// F2 — Mensajería (HU32/HU33, B2-20). Bandeja mínima del administrador:
// la bandeja completa (HU41) se integra en la Iteración 4, cuando llegue su entregable.
export default {
  name: 'mensajeria',
  routes: [
    {
      path: '/admin/mensajes',
      title: 'Mensajes',
      Component: lazy(() => import('./pages/MensajesAdminPage')),
      roles: [ROLES.ADMIN],
      nav: { label: 'Mensajes', area: 'main', order: 30 },
    },
  ],
}
