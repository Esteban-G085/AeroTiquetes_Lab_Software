import { lazy } from 'react'
import { ALL_ROLES, ROLES } from '@/config/roles'

// API pública del feature para otros módulos (p. ej. el formulario de programar vuelo).
export { default as NoticiaImagenPicker } from './components/NoticiaImagenPicker'

// F2 — módulo Noticias (HU11, HU39 Sprint 4).
// Clientes y administradores pueden consultar noticias; la suscripción requiere sesión.
// /cancelar-suscripcion es pública (se abre desde el enlace del correo, sin sesión).
export default {
  name: 'noticias',
  routes: [
    {
      path: '/noticias',
      title: 'Noticias',
      Component: lazy(() => import('./pages/NoticiasPage')),
      roles: [ROLES.CLIENTE, ROLES.ADMIN, ROLES.ROOT],
      nav: { label: 'Noticias', area: 'main', order: 20 },
    },
    {
      path: '/admin/noticias',
      title: 'Noticias (administración)',
      Component: lazy(() => import('./pages/AdminNoticiasPage')),
      roles: [ROLES.ADMIN],
    },
    {
      path: '/noticias/crear',
      title: 'Crear noticia',
      Component: lazy(() => import('./pages/CrearNoticiaPage')),
      roles: [ROLES.ADMIN],
    },
    {
      path: '/noticias/:id/editar',
      title: 'Editar noticia',
      Component: lazy(() => import('./pages/EditarNoticiaPage')),
      roles: [ROLES.ADMIN],
    },
    {
      path: '/noticias/:id',
      title: 'Detalle de noticia',
      Component: lazy(() => import('./pages/NoticiaDetallePage')),
      roles: ALL_ROLES, // pública, como GET /noticias/{id} en el backend
    },
    {
      path: '/cancelar-suscripcion',
      title: 'Cancelar suscripción',
      Component: lazy(() => import('./pages/CancelarSuscripcionPage')),
      // Sin `roles` = pública: se abre desde el enlace del correo sin sesión.
    },
  ],
}
