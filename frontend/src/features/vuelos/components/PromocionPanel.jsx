import { useState } from 'react'
import { useToast } from '@/components/feedback'
import { Badge, Button, Card, ConfirmDialog, Input, Notice } from '@/components/ui'
import { formatPrice } from '@/utils/format'
import { aplicarPromocion, desactivarPromocion } from '../api'
import { evaluarPromocion, validarPromocion } from '../rules'

/**
 * HU25 — Aplicar, reemplazar o retirar la promoción de un vuelo (solo administrador).
 * Los precios mostrados vienen del backend (`costo_efectivo` / `costo_primera_efectivo`, con aliases
 * `precio_efectivo_*` para el panel B2); el front no calcula descuentos.
 * `onCambio` recarga la ficha para que el panel y la tabla reflejen el estado guardado.
 *
 * Convive con `PromocionDialog` a propósito: este panel vive en la ficha de consulta y recibe el
 * `VueloOut` crudo; el diálogo se abre desde la tabla de `VuelosAdminPage` con un vuelo adaptado.
 * Comparten `vuelos/api.js` y `vuelos/rules.js`, que son la única fuente de la regla de negocio.
 */
export default function PromocionPanel({ vuelo, onCambio }) {
  const toast = useToast()
  const [porcentaje, setPorcentaje] = useState('')
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [confirmarRetiro, setConfirmarRetiro] = useState(false)

  const activa = Number(vuelo?.promocion?.porcentaje ?? vuelo?.promocion_porcentaje ?? 0)
  const { puede, motivo } = evaluarPromocion(vuelo)

  async function aplicar(e) {
    e.preventDefault()
    const mensaje = validarPromocion(porcentaje)
    if (mensaje) {
      setError(mensaje)
      return
    }
    setError('')
    setGuardando(true)
    try {
      await aplicarPromocion(vuelo.id, Number(porcentaje))
      toast.success(`Promoción del ${porcentaje}% aplicada al vuelo ${vuelo.codigo}.`)
      setPorcentaje('')
      onCambio?.()
    } catch (err) {
      setError(err?.fields?.porcentaje ?? err?.message ?? 'No se pudo aplicar la promoción.')
    } finally {
      setGuardando(false)
    }
  }

  async function retirar() {
    setGuardando(true)
    try {
      await desactivarPromocion(vuelo.id)
      toast.success('La promoción del vuelo fue retirada.')
      setConfirmarRetiro(false)
      onCambio?.()
    } catch (err) {
      toast.error(err?.message ?? 'No se pudo retirar la promoción.')
      setConfirmarRetiro(false)
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Card className="vu-promocion" aria-labelledby="vu-promocion-titulo">
      <div className="vu-promocion__head">
        <div>
          <p className="at-detail__label">Promociones · HU25</p>
          <h2 id="vu-promocion-titulo" className="vu-promocion__titulo">Descuento aplicado al vuelo</h2>
        </div>
        {activa > 0
          ? <Badge tone="success">{activa}% de descuento vigente</Badge>
          : <Badge tone="neutral">Sin promoción activa</Badge>}
      </div>

      <dl className="vu-form__preview-grid vu-promocion__precios">
        <div>
          <dt>Económica</dt>
          <dd>
            {formatPrice(vuelo?.costo_efectivo ?? vuelo?.precio_efectivo_economica ?? vuelo?.costo ?? 0)}
            {activa > 0 && <span className="vu-promocion__antes"> antes {formatPrice(vuelo?.costo ?? 0)}</span>}
          </dd>
        </div>
        <div>
          <dt>Primera clase</dt>
          <dd>
            {formatPrice(vuelo?.costo_primera_efectivo ?? vuelo?.precio_efectivo_primera ?? vuelo?.costo_primera ?? vuelo?.costo ?? 0)}
            {activa > 0 && <span className="vu-promocion__antes"> antes {formatPrice(vuelo?.costo_primera ?? vuelo?.costo ?? 0)}</span>}
          </dd>
        </div>
      </dl>

      {!puede ? (
        <Notice tone="info" className="vu-promocion__aviso">{motivo}</Notice>
      ) : (
        <form className="vu-form" onSubmit={aplicar} noValidate>
          <Input
            label="Porcentaje de descuento (1–100)"
            type="number"
            min="1"
            max="100"
            step="1"
            inputMode="numeric"
            placeholder="Ej. 25"
            value={porcentaje}
            onChange={(e) => { setPorcentaje(e.target.value); setError('') }}
            error={error}
            hint="Se aplica a las dos clases y reemplaza cualquier promoción activa."
            disabled={guardando}
          />
          <div className="vu-form__actions">
            <Button type="submit" loading={guardando}>
              {activa > 0 ? 'Reemplazar promoción' : 'Aplicar promoción'}
            </Button>
            {activa > 0 && (
              <Button
                type="button"
                variant="danger"
                disabled={guardando}
                onClick={() => setConfirmarRetiro(true)}
              >
                Retirar promoción
              </Button>
            )}
          </div>
        </form>
      )}

      <ConfirmDialog
        open={confirmarRetiro}
        danger
        loading={guardando}
        title="Retirar promoción"
        confirmLabel="Retirar"
        message={`¿Seguro que quieres retirar el descuento del ${activa}% del vuelo ${vuelo?.codigo ?? ''}? Los precios volverán a las tarifas base.`}
        onConfirm={retirar}
        onCancel={() => !guardando && setConfirmarRetiro(false)}
      />
    </Card>
  )
}
