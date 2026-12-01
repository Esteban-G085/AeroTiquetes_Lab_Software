import { useEffect, useState } from 'react'
import { Badge, Button, Notice, Skeleton } from '@/components/ui'
import { formatDateTime } from '@/utils/format'
import { estadoTone, fechaRespuesta, nombreAdministrador, motivoLabel, puedeEscribir, validarEntrada, CONTENIDO_MAX } from '../rules'
import CampoTexto from './CampoTexto'

/**
 * Hilo de soporte compartido por cliente y administrador. Muestra todas las entradas, permite seguir
 * escribiendo mientras esté abierto y deja el historial en solo lectura cuando el admin lo cierra.
 */
export default function ChatThread({ hilo, lado = 'cliente', onEnviar, onCerrar, saving = false, error = '' }) {
  const [texto, setTexto] = useState('')
  const [formError, setFormError] = useState('')

  useEffect(() => { setFormError(error ?? '') }, [error])

  if (!hilo) return <div role="status" aria-label="Cargando chat"><Skeleton height="10rem" /></div>

  const cerrado = !puedeEscribir(hilo.estado)

  async function enviar(e) {
    e.preventDefault()
    const msg = validarEntrada(texto)
    setFormError(msg ?? '')
    if (msg) return
    try {
      await onEnviar(texto)
      setTexto('')
    } catch (err) {
      setFormError(err?.fields?.contenido ?? err.message)
    }
  }

  return (
    <section className="me-thread at-card" aria-label={`Chat: ${hilo.asunto}`}>
      <header className="me-card__head">
        <div>
          <p className="me-card__meta">{motivoLabel(hilo.motivo)} · {hilo.autor?.nombre ?? 'Cliente'}</p>
          <h3 className="me-card__title">{hilo.asunto}</h3>
        </div>
        <Badge tone={estadoTone(hilo.estado)}>{hilo.estado === 'cerrado' ? 'Cerrado' : 'Abierto'}</Badge>
      </header>

      <ol className="me-thread__list">
        {hilo.entradas.map((entrada) => {
          const deAdmin = entrada.lado === 'administrador'
          return (
            <li key={entrada.id} className={`me-thread__entry${deAdmin ? ' is-admin' : ' is-cliente'}`}>
              <p className="me-card__meta">
                {deAdmin ? `${nombreAdministrador(entrada)} · soporte` : hilo.autor?.nombre ?? 'Cliente'}
                {fechaRespuesta(entrada) ? ` · ${formatDateTime(fechaRespuesta(entrada))}` : ''}
              </p>
              <p className="me-card__body mb-0">{entrada.contenido}</p>
            </li>
          )
        })}
      </ol>

      {cerrado ? (
        <Notice tone="info">
          Este chat fue cerrado{hilo.cerrado_por?.nombre ? ` por ${hilo.cerrado_por.nombre}` : ''}. El historial queda en solo lectura.
        </Notice>
      ) : (
        <form className="me-reply" onSubmit={enviar} noValidate aria-label="Responder chat">
          {formError && <div role="alert" className="at-field__error">{formError}</div>}
          <CampoTexto
            label={lado === 'admin' ? 'Tu respuesta' : 'Tu mensaje'}
            name="contenido" rows={3} max={CONTENIDO_MAX}
            value={texto} onChange={(e) => { setTexto(e.target.value); setFormError('') }} error={formError}
          />
          <div className="me-form__actions">
            {lado === 'admin' && <Button type="button" variant="danger" onClick={onCerrar} disabled={saving}>Cerrar chat</Button>}
            <Button type="submit" loading={saving}>Enviar mensaje</Button>
          </div>
        </form>
      )}
    </section>
  )
}
