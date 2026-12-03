import { lazy } from 'react'
import { ROLES } from '@/config/roles'
import ChatWidget from '@/features/recomendacion/components/ChatWidget'

// F1 — módulo Recomendación y Chatbot (Sprint 4: F1-24 … F1-26, HU43-HU46).
// Solo cliente: root y administrador no ven recomendaciones ni chatbot (D5).
// El widget de chatbot se puede embebir en cualquier página; la ruta /chatbot existe para probarlo de forma aislada.
export default {
  name: 'recomendacion',
  routes: [
    {
      path: '/recomendaciones',
      title: 'Recomendados para ti',
      Component: lazy(() => import('./pages/RecomendacionesPage')),
      roles: [ROLES.CLIENTE],
      nav: { label: 'Recomendados', area: 'main', order: 25 },
    },
    {
      path: '/chatbot',
      title: 'Asistente de vuelo',
      Component: lazy(() => import('./pages/ChatbotPage')),
      roles: [ROLES.CLIENTE],
    },
  ],
}

// Exporta ChatWidget para que pueda ser importado por otros módulos
// siguiendo la regla de imports públicos del feature (@/features/recomendacion)
export { ChatWidget }
