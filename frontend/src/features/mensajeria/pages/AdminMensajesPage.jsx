import { useState } from 'react'
import { Button, Skeleton } from '@/components/ui'
import { EmptyState, ErrorState, useToast } from '@/components/feedback'
import { PageHeader } from '@/components/layout'
import { useAsyncData } from '@/utils/useAsyncData'
import { listarMensajesAdmin, responderMensaje } from '../api'
import { CONTENIDO_MAX, validarRespuesta } from '../rules'
import CampoTexto from '../components/CampoTexto'
import MensajeCard from '../components/MensajeCard'
import '../mensajeria.css'

const FILTROS = [['pendientes', 'Sin responder'], ['todos', 'Todos']]

function Responder({ mensaje, onDone }) {
  const toast = useToast()
  const [abierto, setAbierto] = useState(false)
  const [texto, setTexto] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function enviar(e) {
    e.preventDefault()
    const msg = validarRespuesta(texto)
    setError(msg ?? '')
    if (msg) return
    setSaving(true)
    try {
      await responderMensaje(mensaje.id, texto)
      toast.success('Respondiste el mensaje.')
      onDone()
    } catch (err) {
      setError(err.fields?.contenido ?? err.message)
    } finally {
      setSaving(false)
    }
  }

  if (!abierto) return <div><Button variant="outline-primary" size="sm" onClick={() => setAbierto(true)} aria-label={`Responder: ${mensaje.asunto}`}>Responder</Button></div>
  return (
    <form onSubmit={enviar} noValidate className="me-reply" aria-label={`Responder: ${mensaje.asunto}`}>
      <CampoTexto label="Tu respuesta" name="contenido" rows={3} max={CONTENIDO_MAX} value={texto} onChange={(e) => { setTexto(e.target.value); setError('') }} error={error} />
      <div className="me-form__actions">
        <Button variant="ghost" size="sm" onClick={() => setAbierto(false)} disabled={saving}>Cancelar</Button>
        <Button type="submit" size="sm" loading={saving}>Enviar respuesta</Button>
      </div>
    </form>
  )
}

/**
 * HU33 (lado administrador, mínimo) — Mensajes de los clientes con una acción para responder. La bandeja completa y la gestión de
 * respuestas son de la Iteración 4 (HU41, HU42). El administrador nunca inicia mensajes (SRS Noticias RF16): aquí solo responde.
 */
export default function AdminMensajesPage() {
  const { status, data, error, reload, refresh } = useAsyncData(listarMensajesAdmin)
  const [filtro, setFiltro] = useState('pendientes')
  const visibles = status === 'ready' ? data.filter((m) => filtro === 'todos' || !m.respuesta) : []

  return (
    <div className="me-page">
      <PageHeader eyebrow="Administración" title="Mensajes de clientes" subtitle="Los mensajes son visibles para todos los administradores. Responde desde aquí." />
      <div className="at-filters" role="group" aria-label="Filtrar mensajes">
        {FILTROS.map(([id, label]) => (
          <button key={id} type="button" className={`at-filters__btn${filtro === id ? ' is-active' : ''}`} aria-pressed={filtro === id} onClick={() => setFiltro(id)}>{label}</button>
        ))}
      </div>

      {status === 'loading' && <div role="status" aria-label="Cargando mensajes" className="d-grid gap-3"><Skeleton height="7rem" /><Skeleton height="7rem" /></div>}
      {status === 'error' && <ErrorState message={error?.message} onRetry={reload} />}
      {status === 'ready' && visibles.length === 0 && (
        <EmptyState icon="chat" title={filtro === 'pendientes' ? 'No hay mensajes sin responder' : 'Aún no hay mensajes'} message="Cuando un cliente publique un mensaje, aparecerá aquí." />
      )}
      {status === 'ready' && visibles.length > 0 && (
        <div className="d-grid gap-3">
          {visibles.map((m) => (
            <MensajeCard key={m.id} mensaje={m} autor={m.autor?.nombre ?? m.nombre_cliente}>
              {!m.respuesta && <Responder mensaje={m} onDone={refresh} />}
            </MensajeCard>
          ))}
        </div>
      )}
    </div>
  )
}
