import { BackLink, PageHeader } from '@/components/layout'
import { ROLES } from '@/config/roles'
import { useAuth } from '@/context/AuthContext'
import ChatWidget from '../components/ChatWidget'
import '../recomendacion.css'

/** HU44-HU46 — Página del asistente de vuelo (solo cliente con sesión).
 * El widget ChatWidget se puede embebir en cualquier página; esta ruta existe
 * para probarlo de forma aislada y como entrada directa desde el menú.
 */
export default function ChatbotPage() {
  const { rol } = useAuth()
  const esCliente = rol === ROLES.CLIENTE

  if (!esCliente) {
    return (
      <div className="rec-page">
        <BackLink to="/">Volver al inicio</BackLink>
        <PageHeader
          eyebrow="Administración"
          title="Acceso denegado"
          subtitle="Solo los clientes pueden usar el asistente de vuelo."
        />
      </div>
    )
  }

  return (
    <div className="rec-page">
      <BackLink to="/">Volver al inicio</BackLink>

      <PageHeader
        eyebrow="Asistente de vuelo"
        title="Chatbot de AeroTiquetes"
        subtitle="Pregunta por vuelos, rutas o cómo buscar y comprar. El asistente no ejecuta compras ni pagos."
      />

      <div className="rec-card at-card at-card--padded">
        <ChatWidget />
      </div>
    </div>
  )
}
