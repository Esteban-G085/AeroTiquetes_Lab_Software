import { useCallback, useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { useToast } from '@/components/feedback'
import { BackLink, PageHeader } from '@/components/layout'
import { Badge, Button, Card, ConfirmDialog, Input, Notice } from '@/components/ui'
import { formatDate } from '@/utils/format'
import {
  obtenerVueloAdmin,
  listarPromociones,
  aplicarPromocion,
  editarPromocion,
  eliminarPromocion,
} from '../api'
import { validarPorcentaje, evaluarPromocion } from '../rules'
import '../vuelos.css'

/** HU40 (admin) — Gestión de promociones de un vuelo: historial, editar y eliminar. */
export default function GestionPromocionesPage() {
  const { id } = useParams()
  const toast = useToast()
  const [vuelo, setVuelo] = useState(null)
  const [historial, setHistorial] = useState([])
  const [status, setStatus] = useState('loading') // loading | ready | error | not-found
  const [porcentaje, setPorcentaje] = useState('')
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [confirmar, setConfirmar] = useState({ target: null, loading: false })

  const cargar = useCallback(async () => {
    setStatus('loading')
    try {
      const [v, h] = await Promise.all([obtenerVueloAdmin(id), listarPromociones(id)])
      setVuelo(v)
      setHistorial(h)
      setStatus('ready')
    } catch (err) {
      setStatus(err?.status === 404 ? 'not-found' : 'error')
    }
  }, [id])

  useEffect(() => {
    cargar()
  }, [cargar])

  const puedeAplicar = vuelo ? evaluarPromocion(vuelo).puede : false
  const motivoNoPuede = vuelo ? evaluarPromocion(vuelo).motivo : null

  const activaActual = historial.find((p) => p.activa)

  async function aplicar(e) {
    e.preventDefault()
    setError('')
    const mensaje = validarPorcentaje(porcentaje)
    if (mensaje) {
      setError(mensaje)
      return
    }
    setGuardando(true)
    try {
      await aplicarPromocion(id, Number(porcentaje))
      toast.success(`Promoción del ${porcentaje}% aplicada al vuelo ${vuelo?.codigo ?? ''}.`)
      setPorcentaje('')
      await cargar()
    } catch (err) {
      setError(err?.fields?.porcentaje ?? err?.message ?? 'No se pudo aplicar la promoción.')
    } finally {
      setGuardando(false)
    }
  }

  async function editar(promocionId) {
    const nuevo = window.confirm('Editar una promoción crea una nueva fila y desactiva la anterior. ¿Continuar?')
    if (!nuevo) return
    setGuardando(true)
    try {
      await editarPromocion(id, promocionId, Number(porcentaje || activaActual?.porcentaje))
      toast.success('Promoción editada: se creó una nueva fila y la anterior quedó inactiva.')
      await cargar()
    } catch (err) {
      toast.error(err?.message ?? 'No se pudo editar la promoción.')
    } finally {
      setGuardando(false)
    }
  }

  async function eliminar(promocionId) {
    setConfirmar({ target: { id: promocionId }, loading: true })
    try {
      await eliminarPromocion(id, promocionId)
      toast.success('Promoción eliminada.')
      setConfirmar({ target: null, loading: false })
      await cargar()
    } catch (err) {
      toast.error(err?.message ?? 'No se pudo eliminar la promoción.')
      setConfirmar({ target: null, loading: false })
    }
  }

  const handlePorcentajeChange = (e) => {
    setPorcentaje(e.target.value)
    setError('')
  }

  if (status === 'loading') {
    return (
      <div className="vu-page">
        <PageHeader eyebrow="Administración" title="Cargando promociones…" />
      </div>
    )
  }

  if (status === 'not-found') {
    return (
      <div className="vu-page">
        <BackLink to="/admin/vuelos">Volver a vuelos</BackLink>
        <PageHeader
          eyebrow="Administración"
          title="Vuelo no encontrado"
          subtitle="El vuelo no existe o ya no está disponible."
        />
      </div>
    )
  }

  if (status === 'error') {
    return (
      <div className="vu-page">
        <BackLink to="/admin/vuelos">Volver a vuelos</BackLink>
        <PageHeader
          eyebrow="Administración"
          title="Error al cargar promociones"
          subtitle="Intenta de nuevo más tarde."
        />
      </div>
    )
  }

  return (
    <div className="vu-page">
      <BackLink to={`/admin/vuelos/${id}`}>Volver al vuelo {vuelo.codigo}</BackLink>

      <PageHeader
        eyebrow="Administración"
        title="Promociones"
        subtitle={`Historial de descuentos del vuelo ${vuelo.codigo} · ${vuelo.origen?.ciudad} → ${vuelo.destino?.ciudad}`}
      />

      {vuelo && !puedeAplicar && (
        <Notice tone="info" className="mb-4" role="alert">
          {motivoNoPuede}
        </Notice>
      )}

      <Card className="vu-card--padded mb-4">
        <div className="vu-form__grid">
          <Input
            label="Porcentaje de descuento (1–100) *"
            type="number"
            min="1"
            max="100"
            step="1"
            value={porcentaje}
            onChange={handlePorcentajeChange}
            error={error}
            hint="Se aplica a económica y primera, y reemplaza la promoción activa."
            disabled={guardando || !puedeAplicar}
          />
        </div>
        <div className="mt-3">
          <Button type="submit" form="form-promo" loading={guardando} disabled={guardando || !puedeAplicar}
            onClick={(e) => { e.preventDefault(); aplicar(e) }}>
            {activaActual ? 'Reemplazar promoción' : 'Aplicar promoción'}
          </Button>
          {activaActual && (
            <Button type="button" variant="outline-secondary" onClick={() => {
              setPorcentaje(String(activaActual.porcentaje))
            }}>
              Usar el mismo ({activaActual.porcentaje}%)
            </Button>
          )}
        </div>
        <form id="form-promo" style={{ display: 'none' }} />
      </Card>

      <Card className="vu-card--padded">
        <div className="d-flex justify-content-between align-items-start mb-3">
          <h2>Historial de promociones</h2>
          {historial.length > 0 && (
            <span className="badge bg-info text-dark">
              {historial.filter((p) => p.activa).length} activa{'s'}
            </span>
          )}
        </div>

        {historial.length === 0 && (
          <EmptyStatePromociones />
        )}

        {historial.length > 0 && (
          <div className="table-responsive">
            <table className="table table-striped align-middle">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Porcentaje</th>
                  <th>Estado</th>
                  <th>Vigente hasta</th>
                  <th>Administrador</th>
                  <th>Creada</th>
                  <th className="text-end">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {historial.map((p) => (
                  <tr key={p.id}>
                    <td>#{p.id}</td>
                    <td>{p.porcentaje}%</td>
                    <td>
                      <Badge tone={p.activa ? 'success' : 'neutral'}>
                        {p.activa ? 'Activa' : 'Inactiva'}
                      </Badge>
                    </td>
                    <td>{p.vigente_hasta ? formatDate(p.vigente_hasta, 'America/Bogota') : '—'}</td>
                    <td>Admin #{p.id_administrador ?? '—'}</td>
                    <td>{formatDate(p.creada_en, 'America/Bogota')}</td>
                    <td className="text-end">
                      {!p.activa && (
                        <Button
                          type="button"
                          variant="outline-primary"
                          size="sm"
                          onClick={() => editar(p.id)}
                        >
                          Editar
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="danger"
                        size="sm"
                        onClick={() => eliminar(p.id)}
                        disabled={confirmar.loading}
                      >
                        Eliminar
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <ConfirmDialog
        open={Boolean(confirmar.target)}
        danger
        loading={confirmar.loading}
        title="Eliminar promoción"
        confirmLabel="Eliminar"
        message={
          confirmar.target
            ? `¿Seguro que quieres eliminar la promoción del ${historial.find((p) => p.id === confirmar.target.id)?.porcentaje ?? ''}%? Los tiquetes ya vendidos conservan su precio pagado.`
            : ''
        }
        onConfirm={() => eliminar(confirmar.target.id)}
        onCancel={() => !confirmar.loading && setConfirmar({ target: null, loading: false })}
      />
    </div>
  )
}

function EmptyStatePromociones() {
  return (
    <div className="text-center py-5">
      <p className="text-muted">No hay promociones registradas para este vuelo.</p>
    </div>
  )
}
