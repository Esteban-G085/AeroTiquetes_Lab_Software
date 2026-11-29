import { lazy } from 'react'
import { ROLES } from '@/config/roles'

// Mensajería (Sprint 3). El cliente publica y consulta (F1-17: HU32, HU33); el administrador solo responde (F2-18: HU33 mínima).
export default {
  name: 'mensajeria',
  routes: [
    { path: '/mensajes', title: 'Mensajes', Component: lazy(() => import('./pages/MensajesPage')),
      roles: [ROLES.CLIENTE], nav: { label: 'Mensajes', area: 'main', order: 30 } },
    { path: '/admin/mensajes', title: 'Mensajes de clientes', Component: lazy(() => import('./pages/AdminMensajesPage')),
      roles: [ROLES.ADMIN], nav: { label: 'Mensajes', area: 'main', order: 25 } },
  ],
}
