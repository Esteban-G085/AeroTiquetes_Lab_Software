import { useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { Badge, Button, ConfirmDialog, Skeleton } from '@/components/ui'
import { EmptyState, ErrorState, useToast } from '@/components/feedback'
import { PageHeader } from '@/components/layout'
import { FlightCard, toFlightProps } from '@/components/travel'
import { formatPrice } from '@/utils/format'
import { useAsyncData } from '@/utils/useAsyncData'
import { listarAfectados, obtenerVueloAdmin, reintegrarTiquete } from '../api'
import { adaptarVueloAdmin } from '../adaptadores'
import { decisionDe, estaPendiente, personaDe, puedeReintegrar } from '../rules'
import ReubicarDialog from '../components/ReubicarDialog'
import '../vuelos.css'

const FILTROS = [['pendientes', 'Pendientes'], ['resueltos', 'Resueltos'], ['todos', 'Todos']]
const claseTxt = (c) => (c === 'primera' ? 'Primera clase' : 'Económica')

function Panel({ vuelo, inicial }) {
  const toast = useToast()
  const [afectados, setAfectados] = useState(inicial)
  const [filtro, setFiltro] = useState('pendientes')
  const [reubicando, setReubicando] = useState(null)
  const [reintegrando, setReintegrando] = useState(null)
  const [saving, setSaving] = useState(false)

  const pendientes = afectados.filter(estaPendiente).length
  const visibles = afectados.filter((a) => filtro === 'todos' || (filtro === 'pendientes' ? estaPendiente(a) : !estaPendiente(a)))
  const resolver = (a, decision) => setAfectados((l) => l.map((x) => (x.id === a.id ? { ...x, decision_cancelacion: decision } : x)))

  async function reintegrar() {
    const a = reintegrando
    setSaving(true)
    try {
      await reintegrarTiquete(a.id)
      const p = personaDe(a)
      toast.success(`Reintegramos ${formatPrice(a.precio)} a la billetera de ${p.nombres} ${p.apellidos}.`)
      resolver(a, 'reintegrado')
      setReintegrando(null)
    } catch (err) {
      toast.error(err.message)
      setReintegrando(null)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="vu-page">
      <PageHeader eyebrow="Administración" title={`Pasajeros afectados · ${vuelo.codigo}`}
        subtitle="El vuelo está cancelado. Decide por cada pasajero: reubicarlo en otro vuelo o reintegrar su dinero."
        actions={<Link to="/admin/vuelos" className="btn btn-ghost">Volver a los vuelos</Link>} />
      <FlightCard {...toFlightProps(vuelo)} etiqueta="Vuelo cancelado" />

      <dl className="vu-stats mt-3" aria-label="Resumen de decisiones">
        <div><dt>Afectados</dt><dd>{afectados.length}</dd></div>
        <div><dt>Pendientes</dt><dd>{pendientes}</dd></div>
        <div><dt>Resueltos</dt><dd>{afectados.length - pendientes}</dd></div>
      </dl>

      <div className="at-filters" role="group" aria-label="Filtrar pasajeros">
        {FILTROS.map(([id, label]) => (
          <button key={id} type="button" className={`at-filters__btn${filtro === id ? ' is-active' : ''}`} aria-pressed={filtro === id} onClick={() => setFiltro(id)}>{label}</button>
        ))}
      </div>

      {afectados.length === 0 && <EmptyState icon="ticket" title="Este vuelo no tenía pasajeros" message="No hay tiquetes que reubicar ni reintegrar." />}
      {afectados.length > 0 && visibles.length === 0 && (
        <EmptyState icon="check" title={filtro === 'pendientes' ? 'No quedan decisiones pendientes' : 'No hay pasajeros en este filtro'} message="Todos los pasajeros afectados ya tienen una decisión." />
      )}
      {visibles.length > 0 && (
        <ul className="vu-people">
          {visibles.map((a) => {
            const p = personaDe(a)
            const d = decisionDe(a)
            return (
              <li key={a.id} className="vu-people__item at-card">
                <div className="vu-people__main">
                  <strong>{p.nombres} {p.apellidos}</strong>
                  <span className="vu-people__sub">
                    <span className="at-mono">{a.codigo_reserva}</span> · {claseTxt(a.clase)} · pagó {formatPrice(a.precio)}
                    {a.estado === 'reservado' && ' · reserva (sin pago)'}
                    {a.checkin_en && ' · tenía check-in (pasabordo anulado)'}
                  </span>
                </div>
                <Badge tone={d.tone}>{d.label}</Badge>
                <div className="vu-people__actions">
                  <Button size="sm" disabled={!estaPendiente(a)} onClick={() => setReubicando(a)} aria-label={`Reubicar a ${p.nombres} ${p.apellidos}`}>Reubicar</Button>
                  <Button size="sm" variant="danger" disabled={!puedeReintegrar(a)} onClick={() => setReintegrando(a)} aria-label={`Reintegrar a ${p.nombres} ${p.apellidos}`}>Reintegrar</Button>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      <ReubicarDialog vueloId={vuelo.id} afectado={reubicando} onClose={() => setReubicando(null)}
        onDone={(a, decision) => { resolver(a, decision); setReubicando(null) }} />

      <ConfirmDialog open={Boolean(reintegrando)} danger loading={saving} title="Reintegrar dinero" confirmLabel="Procesar reintegro" cancelLabel="Volver"
        message={reintegrando && `Se acreditarán ${formatPrice(reintegrando.precio)} en la billetera de quien compró el tiquete (viajero: ${personaDe(reintegrando).nombres} ${personaDe(reintegrando).apellidos}, código ${reintegrando.codigo_reserva}). Se hace una sola vez por tiquete y no se puede deshacer.`}
        onCancel={() => !saving && setReintegrando(null)} onConfirm={reintegrar} />
    </div>
  )
}

const cargar = async (id) => {
  const [vuelo, afectados] = await Promise.all([obtenerVueloAdmin(id), listarAfectados(id)])
  return { vuelo: adaptarVueloAdmin(vuelo), afectados }
}

/** HU26–HU28 — Pasajeros afectados por un vuelo cancelado: reubicar o reintegrar, uno por uno. Sin reintegro automático (D7). */
export default function AfectadosPage() {
  const { id } = useParams()
  const { state } = useLocation()
  // Recién cancelado: la lista llega con la navegación (no hace falta volver a pedirla)
  const traido = state?.vuelo && Array.isArray(state?.afectados) ? { vuelo: adaptarVueloAdmin(state.vuelo), afectados: state.afectados } : null
  const { status, data, error, reload } = useAsyncData(() => (traido ? Promise.resolve(traido) : cargar(id)))

  if (status === 'loading') return <div role="status" aria-label="Cargando pasajeros afectados" className="vu-page d-grid gap-3"><Skeleton height="2.5rem" width="55%" /><Skeleton height="8rem" /><Skeleton height="6rem" /></div>
  if (status === 'error') {
    return error?.status === 404
      ? <EmptyState icon="plane" title="No encontramos este vuelo" action={<Link to="/admin/vuelos" className="btn btn-primary">Volver a los vuelos</Link>} />
      : <ErrorState message={error?.message} onRetry={reload} />
  }
  return <Panel key={id} vuelo={data.vuelo} inicial={data.afectados} />
}
