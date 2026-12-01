import { lazy } from 'react'
import { ROLES } from '@/config/roles'

// API pública para otros features: consulta de asientos (la silla ya no se elige en Compra).
export { obtenerAsientosVuelo } from './api'

// F2 — módulo Administración de vuelos. Stubs de Sprint 1 (programar y consultar: F2-05, F2-06) + pantallas de Sprint 2
// (editar F2-11, cancelar F2-12, realizados F2-13) y de Sprint 3 (promoción F2-16, afectados/reubicar/reintegrar F2-17). Las rutas estáticas van ANTES de `/admin/vuelos/:id`.
export default {
  name: 'vuelos',
  routes: [
    { path: '/admin/vuelos', title: 'Vuelos', Component: lazy(() => import('./pages/VuelosAdminPage')),
      roles: [ROLES.ADMIN], nav: { label: 'Vuelos', area: 'main', order: 10 } },
    { path: '/admin/vuelos/nuevo', title: 'Programar vuelo', Component: lazy(() => import('./pages/ProgramarVueloPage')),
      roles: [ROLES.ADMIN] },
    { path: '/admin/vuelos/realizados', title: 'Vuelos realizados', Component: lazy(() => import('./pages/VuelosRealizadosPage')),
      roles: [ROLES.ADMIN], nav: { label: 'Realizados', area: 'main', order: 15 } },
    { path: '/admin/vuelos/:id/editar', title: 'Editar vuelo', Component: lazy(() => import('./pages/EditarVueloPage')),
      roles: [ROLES.ADMIN] },
    { path: '/admin/vuelos/:id/afectados', title: 'Pasajeros afectados', Component: lazy(() => import('./pages/AfectadosPage')),
      roles: [ROLES.ADMIN] },
    { path: '/admin/vuelos/:id/promociones', title: 'Promociones', Component: lazy(() => import('./pages/GestionPromocionesPage')),
      roles: [ROLES.ADMIN] },
    { path: '/admin/vuelos/:id/cancelar', title: 'Cancelar vuelo', Component: lazy(() => import('./pages/CancelarVueloPage')),
      roles: [ROLES.ADMIN] },
    { path: '/admin/vuelos/:id', title: 'Consultar vuelo', Component: lazy(() => import('./pages/ConsultarVueloPage')),
      roles: [ROLES.ADMIN] },
  ],
}
