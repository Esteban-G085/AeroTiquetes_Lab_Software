import { useState } from 'react'
import { Button, Modal, Notice, Skeleton } from '@/components/ui'
import { useToast } from '@/components/feedback'
import { formatDateTime, formatPrice } from '@/utils/format'
import { useAsyncData } from '@/utils/useAsyncData'
import { listarAlternativas, reubicarTiquete } from '../api'
import { personaDe } from '../rules'

const idDe = (alt) => alt.id_vuelo ?? alt.id

/**
 * Reubicar a UN pasajero afectado en un vuelo alternativo (HU27): mismo destino, mismo valor pagado, con cupo y salida futura.
 * Conserva el código de reserva y la clase; el backend anula el pasabordo y envía el correo.
 */
export default function ReubicarDialog({ vueloId, afectado, onClose, onDone }) {
  if (!afectado) return null
  return <Contenido key={afectado.id} vueloId={vueloId} afectado={afectado} onClose={onClose} onDone={onDone} />
}

function Contenido({ vueloId, afectado, onClose, onDone }) {
  const toast = useToast()
  const p = personaDe(afectado)
  const { status, data, error, reload } = useAsyncData(() => listarAlternativas(vueloId, afectado.id))
  const [elegida, setElegida] = useState(null)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')

  async function confirmar() {
    setSaving(true); setFormError('')
    try {
      await reubicarTiquete(afectado.id, elegida)
      toast.success(`Reubicamos a ${p.nombres} ${p.apellidos}. Le enviamos el correo con su nuevo vuelo.`)
      onDone(afectado, 'reubicado')
    } catch (err) {
      setFormError(err.message)
      setSaving(false)
    }
  }

  return (
    <Modal open title="Reubicar pasajero" onClose={() => !saving && onClose()}
      footer={(
        <>
          <Button variant="outline-secondary" onClick={onClose} disabled={saving}>Cancelar</Button>
          <Button onClick={confirmar} loading={saving} disabled={elegida === null}>Confirmar reubicación</Button>
        </>
      )}>
      <p className="mb-3"><strong>{p.nombres} {p.apellidos}</strong> · código <span className="at-mono">{afectado.codigo_reserva}</span> · pagó <strong>{formatPrice(afectado.precio)}</strong></p>
      {formError && <Notice tone="danger" className="mb-3">{formError}</Notice>}
      {status === 'loading' && <div role="status" aria-label="Buscando vuelos alternativos"><Skeleton height="6rem" /></div>}
      {status === 'error' && <Notice tone="danger">{error?.message} <Button variant="ghost" size="sm" onClick={reload}>Reintentar</Button></Notice>}
      {status === 'ready' && data.length === 0 && (
        <Notice tone="warning">No hay vuelos alternativos con el mismo destino, el mismo valor y cupo disponible. Puedes reintegrar el dinero.</Notice>
      )}
      {status === 'ready' && data.length > 0 && (
        <fieldset className="vu-alts">
          <legend className="visually-hidden">Vuelo alternativo</legend>
          {data.map((a) => {
            const id = idDe(a)
            return (
              <label key={id} className={`vu-alts__item${elegida === id ? ' is-checked' : ''}`}>
                <input type="radio" name="alternativa" value={id} checked={elegida === id} onChange={() => setElegida(id)} />
                <span className="vu-alts__body">
                  <strong>{a.codigo} · {a.origen.codigo} a {a.destino.codigo}</strong>
                  <span>{formatDateTime(a.salida, a.salida_zona)} · {a.cupos_disponibles} {a.cupos_disponibles === 1 ? 'cupo' : 'cupos'}</span>
                </span>
                <span className="vu-alts__price">{formatPrice(a.precio, a.moneda)}</span>
              </label>
            )
          })}
        </fieldset>
      )}
    </Modal>
  )
}
