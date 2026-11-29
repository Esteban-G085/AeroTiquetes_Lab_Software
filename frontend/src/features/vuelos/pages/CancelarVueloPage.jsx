import { useNavigate, useParams } from 'react-router-dom'
import { useState } from 'react'
import { useToast } from '@/components/feedback'
import { BackLink, PageHeader } from '@/components/layout'
import { ConfirmDialog, Select } from '@/components/ui'
import useVueloAdmin from '../hooks/useVueloAdmin'
import { CAUSAS_CANCELACION, DETALLE_MAX, evaluarCancelacion, validarCancelacion } from '../rules'
import { cancelarVuelo } from '../api'
import '../vuelos.css'

/**
 * HU13 / HU26 — Cancelar un vuelo programado (solo administrador). Con tiquetes vendidos exige una causa prefijada y NO reintegra
 * solo (D7): después lleva a la lista de pasajeros afectados para reubicar o reintegrar a cada uno.
 */
export default function CancelarVueloPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  const [values, setValues] = useState({ causa: '', detalle: '' })
  const [errors, setErrors] = useState({})
  const [confirmar, setConfirmar] = useState({ open: false, loading: false })
  const { vuelo, status, error, recargar } = useVueloAdmin(id)

  const volver = <BackLink to="/admin/vuelos">Volver al panel</BackLink>

  if (status === 'loading') {
    return (
      <div className="vu-page">
        {volver}
        <div className="at-skeleton" />
      </div>
    )
  }

  if (status === 'error') {
    if (error?.status === 404) {
      return (
        <div className="vu-page">
          {volver}
          <div className="at-card at-card--empty">
            <p>Vuelo no encontrado</p>
            <p>El vuelo consultado no existe o fue retirado del sistema.</p>
          </div>
        </div>
      )
    }
    return (
      <div className="vu-page">
        {volver}
        <div className="at-card at-card--empty">
          <p>{error?.message ?? 'Error al cargar el vuelo.'}</p>
          <button className="btn btn-primary" onClick={recargar}>Reintentar</button>
        </div>
      </div>
    )
  }

  // Una sola regla de cancelación para el panel y esta pantalla (HU13/HU21): la aplica `rules.js`.
  const evaluacion = evaluarCancelacion(vuelo)
  const requiereCausa = evaluacion.requiereCausa
  const vendidos = Number(vuelo.tiquetes_vendidos) || 0

  if (!evaluacion.puede) {
    return (
      <div className="vu-page">
        {volver}
        <PageHeader eyebrow="Administración" title={`Vuelo ${vuelo.codigo}`} subtitle="No se puede cancelar" />
        <div className="at-card at-card--empty">
          <p>{evaluacion.motivo}</p>
        </div>
      </div>
    )
  }

  const onChange = (e) => {
    const { name, value } = e.target
    setValues((v) => ({ ...v, [name]: value }))
    setErrors((p) => (p[name] ? { ...p, [name]: undefined } : p))
  }

  async function manejarCancelar() {
    const problemas = validarCancelacion(values, requiereCausa)
    setErrors(problemas)
    if (Object.keys(problemas).length) {
      setConfirmar({ open: false, loading: false })
      return
    }
    setConfirmar((prev) => ({ ...prev, loading: true }))
    try {
      const r = await cancelarVuelo(id, values)
      if (r.afectados.length > 0) {
        toast.success(`Cancelamos el vuelo ${vuelo.codigo}. Decide ahora qué hacer con cada pasajero.`)
        navigate(`/admin/vuelos/${id}/afectados`, { replace: true, state: { vuelo: { ...vuelo, ...r.vuelo }, afectados: r.afectados } })
      } else {
        toast.success(`Cancelamos el vuelo ${vuelo.codigo} y liberamos sus cupos.`)
        navigate('/admin/vuelos', { replace: true })
      }
    } catch (err) {
      toast.error(err?.message ?? 'No se pudo cancelar el vuelo.')
      const conocidos = Object.fromEntries(Object.entries(err?.fields ?? {}).filter(([k]) => k in values))
      if (Object.keys(conocidos).length) setErrors(conocidos)
      setConfirmar({ open: false, loading: false })
    }
  }

  return (
    <div className="vu-page">
      {volver}

      <PageHeader
        eyebrow="Administración"
        title={`Cancelar vuelo ${vuelo.codigo}`}
        subtitle="El vuelo pasa a «cancelado» y se liberan sus cupos. El dinero no se devuelve solo: lo decides por pasajero."
      />

      <div className="at-card at-card--padded">
        {requiereCausa && (
          <div className="vu-cancelar__aviso">
            <p><strong>{vendidos} {vendidos === 1 ? 'tiquete vendido' : 'tiquetes vendidos'}</strong> en este vuelo.</p>
            <p>Se requiere elegir una de las causas prefijadas. Después verás la lista de pasajeros para reubicarlos o reintegrarlos.</p>
          </div>
        )}

        <Select
          label="Causa de la cancelación"
          name="causa"
          required={requiereCausa}
          hint={requiereCausa ? undefined : 'Opcional cuando el vuelo no tiene tiquetes vendidos.'}
          placeholder="Selecciona una causa"
          options={CAUSAS_CANCELACION}
          value={values.causa}
          error={errors.causa}
          onChange={onChange}
        />

        <div className="at-field mt-3">
          <label htmlFor="vu-detalle" className="form-label">Detalle (opcional)</label>
          <textarea
            id="vu-detalle" name="detalle" rows={3} maxLength={DETALLE_MAX}
            className={`form-control${errors.detalle ? ' is-invalid' : ''}`}
            aria-invalid={errors.detalle ? 'true' : undefined}
            value={values.detalle} onChange={onChange}
          />
          {errors.detalle && <div role="alert" className="at-field__error">{errors.detalle}</div>}
        </div>

        <div className="vu-cancelar__actions mt-3">
          <button
            type="button"
            className="btn btn-outline-danger"
            disabled={confirmar.loading || Boolean(validarCancelacion(values, requiereCausa).causa)}
            onClick={() => setConfirmar({ open: true, loading: false })}
          >
            Cancelar vuelo
          </button>
        </div>
      </div>

      <ConfirmDialog
        open={confirmar.open}
        title={`Cancelar vuelo ${vuelo.codigo}`}
        message={`Vas a cancelar el vuelo ${vuelo.codigo}. Se liberarán sus cupos y no se reintegra dinero automáticamente. Esta acción no se puede deshacer.`}
        confirmLabel="Sí, cancelar vuelo"
        cancelLabel="No, mantener"
        danger
        loading={confirmar.loading}
        onConfirm={manejarCancelar}
        onCancel={() => setConfirmar({ open: false, loading: false })}
      />
    </div>
  )
}
