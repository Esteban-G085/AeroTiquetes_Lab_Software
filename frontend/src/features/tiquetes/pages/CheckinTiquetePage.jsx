import { Link, useParams } from 'react-router-dom'
import { Skeleton } from '@/components/ui'
import { EmptyState, ErrorState } from '@/components/feedback'
import { PageHeader } from '@/components/layout'
import { useAsyncData } from '@/utils/useAsyncData'
import { descargarPasabordo, hacerCheckin, listarAsientos, obtenerTiquete } from '../api'
import FlujoCheckin from '../components/FlujoCheckin'
import '../tiquetes.css'

/** HU34 — Check-in con sesión de un tiquete propio: ventana, silla y pasabordo en PDF. */
export default function CheckinTiquetePage() {
  const { id } = useParams()
  const { status, data, error, reload } = useAsyncData(() => obtenerTiquete(id))
  return (
    <div className="ti-page">
      <PageHeader eyebrow="Check-in" title="Confirmar abordaje y obtener pasabordo" actions={<Link to={`/tiquetes/${id}`} className="btn btn-ghost">Volver al tiquete</Link>} />
      {status === 'loading' && <div role="status" aria-label="Cargando tu tiquete"><Skeleton height="12rem" /></div>}
      {status === 'error' && (error?.status === 404 || error?.status === 403
        ? <EmptyState icon="ticket" title="No encontramos este tiquete" action={<Link to="/mis-viajes" className="btn btn-primary">Ir a mis viajes</Link>} />
        : <ErrorState message={error?.message} onRetry={reload} />)}
      {status === 'ready' && (
        <FlujoCheckin tiquete={data} autocompletado
          cargarAsientos={() => listarAsientos(data.id)}
          confirmar={(asientoId) => hacerCheckin(data.id, asientoId)}
          descargar={() => descargarPasabordo(data.id)} />
      )}
    </div>
  )
}
