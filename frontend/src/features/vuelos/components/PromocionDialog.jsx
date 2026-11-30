import { useState } from 'react'
import { Button, Input, Modal, Notice } from '@/components/ui'
import { useToast } from '@/components/feedback'
import { formatPrice } from '@/utils/format'
import { porcentajeDescuento, precioEfectivo, tienePromocion } from '@/utils/precio'
import { aplicarPromocion, desactivarPromocion } from '../api'
import { precioConDescuento, validarPorcentaje } from '../rules'

/**
 * Aplicar o quitar la promoción de UN vuelo (HU25). Una sola promoción activa por vuelo: aplicar otra desactiva la anterior (sin borrarla).
 * El descuento vale hasta la salida del vuelo, sobre la tarifa vigente de ambas clases, y no cambia el costo base ni los tiquetes ya vendidos.
 *
 * Convive con `PromocionPanel` a propósito: este diálogo se abre desde la tabla del panel de administración
 * (`VuelosAdminPage`, vuelo ya adaptado), mientras que el panel se usa en la ficha de consulta
 * (`ConsultarVueloPage`, `VueloOut` crudo). Ambos llaman a los MISMOS endpoints de `vuelos/api.js`;
 * si cambia la regla de negocio, se toca `vuelos/rules.js`, no cada componente por separado.
 */
export default function PromocionDialog({ vuelo, onClose, onDone }) {
  // El formulario vive en un hijo con `key`: cada vuelo abre limpio sin efectos de reinicio.
  if (!vuelo) return null
  return <Contenido key={vuelo.id} vuelo={vuelo} onClose={onClose} onDone={onDone} />
}

function Contenido({ vuelo, onClose, onDone }) {
  const toast = useToast()
  const activa = tienePromocion(vuelo)
  const [valor, setValor] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')

  const msg = valor ? validarPorcentaje(valor) : null

  async function aplicar(e) {
    e.preventDefault()
    const m = validarPorcentaje(valor)
    setError(m ?? '')
    if (m) return
    setBusy('aplicar')
    try {
      await aplicarPromocion(vuelo.id, valor)
      toast.success(`Aplicamos ${valor}% de descuento al vuelo ${vuelo.codigo}.`)
      onDone()
    } catch (err) {
      setError(err.fields?.porcentaje ?? err.message)
      setBusy('')
    }
  }

  async function quitar() {
    setBusy('quitar'); setError('')
    try {
      await desactivarPromocion(vuelo.id)
      toast.success(`Quitamos la promoción del vuelo ${vuelo.codigo}.`)
      onDone()
    } catch (err) {
      setError(err.message)
      setBusy('')
    }
  }

  return (
    <Modal open title={`Promoción del vuelo ${vuelo.codigo}`} onClose={() => !busy && onClose()}
      footer={(
        <>
          <Button variant="outline-secondary" onClick={onClose} disabled={Boolean(busy)}>Cerrar</Button>
          <Button type="submit" form="vu-promo-form" loading={busy === 'aplicar'} disabled={busy === 'quitar'}>Aplicar promoción</Button>
        </>
      )}>
      <p className="mb-2">{vuelo.origen.ciudad} a {vuelo.destino.ciudad} · tarifa <strong>{formatPrice(vuelo.precio, vuelo.moneda)}</strong></p>
      {activa && (
        <Notice tone="info" className="mb-3">
          Hay una promoción activa de <strong>{porcentajeDescuento(vuelo)}%</strong>: el precio efectivo es <strong>{formatPrice(precioEfectivo(vuelo), vuelo.moneda)}</strong>.{' '}
          <Button variant="ghost" size="sm" onClick={quitar} loading={busy === 'quitar'} disabled={busy === 'aplicar'}>Quitar promoción</Button>
        </Notice>
      )}
      {error && <Notice tone="danger" className="mb-3">{error}</Notice>}
      <form id="vu-promo-form" onSubmit={aplicar} noValidate>
        <Input label="Descuento (%)" name="porcentaje" inputMode="numeric" autoComplete="off" value={valor} error={msg ?? undefined}
          onChange={(e) => { setValor(e.target.value); setError('') }} hint="Un número entero de 1 a 100." />
      </form>
      {valor && !msg && (
        <p className="vu-preview" aria-live="polite">Precio por persona con descuento (aprox.): <strong>{formatPrice(precioConDescuento(vuelo.precio, valor), vuelo.moneda)}</strong></p>
      )}
      <ul className="vu-notes">
        <li>Vale hasta la salida del vuelo y aplica a económica y primera.</li>
        <li>Si ya hay otra promoción activa, se desactiva y esta la reemplaza.</li>
        <li>No cambia el costo base ni el valor de los tiquetes ya vendidos.</li>
      </ul>
    </Modal>
  )
}
