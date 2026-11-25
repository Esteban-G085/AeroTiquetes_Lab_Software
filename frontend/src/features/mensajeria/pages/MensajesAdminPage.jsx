import { useCallback, useEffect, useState } from 'react'
import { useToast } from '@/components/feedback'
import { BackLink, PageHeader } from '@/components/layout'
import { Badge, Button, Card, Notice } from '@/components/ui'
import { formatDateTime } from '@/utils/format'
import { listarMensajes, responderMensaje } from '../api'
import '../mensajeria.css'

const MAXIMO = 5000
const ZONA = 'America/Bogota'

/** HU33 — Bandeja mínima del administrador: lee mensajes y responde uno por uno. */
export default function MensajesAdminPage() {
  const toast = useToast()
  const [mensajes, setMensajes] = useState([])
  const [status, setStatus] = useState('loading') // loading | ready | error
  const [textos, setTextos] = useState({})
  const [errores, setErrores] = useState({})
  const [enviando, setEnviando] = useState(null)

  const cargar = useCallback(async () => {
    setStatus('loading')
    try {
      setMensajes(await listarMensajes())
      setStatus('ready')
    } catch {
      setStatus('error')
    }
  }, [])

  useEffect(() => { cargar() }, [cargar])

  async function responder(e, mensaje) {
    e.preventDefault()
    const contenido = String(textos[mensaje.id] ?? '').trim()
    if (!contenido) {
      setErrores((prev) => ({ ...prev, [mensaje.id]: 'Escribe la respuesta antes de enviarla.' }))
      return
    }
    if (contenido.length > MAXIMO) {
      setErrores((prev) => ({ ...prev, [mensaje.id]: `La respuesta no puede superar los ${MAXIMO} caracteres.` }))
      return
    }
    setErrores((prev) => ({ ...prev, [mensaje.id]: '' }))
    setEnviando(mensaje.id)
    try {
      await responderMensaje(mensaje.id, contenido)
      toast.success(`Respuesta enviada a ${mensaje.cliente ?? 'el cliente'}.`)
      setTextos((prev) => ({ ...prev, [mensaje.id]: '' }))
      await cargar()
    } catch (err) {
      setErrores((prev) => ({ ...prev, [mensaje.id]: err?.fields?.contenido ?? err?.message ?? 'No se pudo enviar la respuesta.' }))
    } finally {
      setEnviando(null)
    }
  }

  return (
    <div className="ms-page">
      <BackLink to="/">Volver al inicio</BackLink>

      <PageHeader
        eyebrow="Administración"
        title="Mensajes de clientes"
        subtitle="Bandeja mínima: consulta los mensajes recibidos y responde a cada uno."
      />

      {status === 'loading' && (
        <p className="ms-estado" role="status" aria-live="polite">Cargando mensajes…</p>
      )}

      {status === 'error' && (
        <Notice tone="danger" role="alert">
          No se pudieron cargar los mensajes.{' '}
          <Button variant="link" onClick={cargar}>Reintentar</Button>
        </Notice>
      )}

      {status === 'ready' && mensajes.length === 0 && (
        <Card className="ms-estado">
          <h2 className="ms-estado__titulo">No hay mensajes por ahora</h2>
          <p className="mb-0">Los mensajes que envíen los clientes aparecerán aquí.</p>
        </Card>
      )}

      {status === 'ready' && mensajes.length > 0 && (
        <section className="ms-lista" aria-label="Mensajes recibidos">
          <p className="ms-lista__count">
            {mensajes.length} {mensajes.length === 1 ? 'mensaje' : 'mensajes'}
          </p>

          {mensajes.map((mensaje) => {
            const respondido = mensaje.estado === 'respondido'
            return (
              <Card key={mensaje.id} className="ms-card" aria-labelledby={`ms-asunto-${mensaje.id}`}>
                <div className="ms-card__head">
                  <div>
                    <h2 id={`ms-asunto-${mensaje.id}`} className="ms-card__asunto">{mensaje.asunto}</h2>
                    <p className="ms-card__meta">
                      {mensaje.cliente ?? 'Cliente'} · {formatDateTime(mensaje.creado_en, ZONA)}
                    </p>
                  </div>
                  <Badge tone={respondido ? 'success' : 'warning'}>
                    {respondido ? 'Respondido' : 'Sin respuesta'}
                  </Badge>
                </div>

                <p className="ms-card__contenido">{mensaje.contenido}</p>

                {mensaje.respuestas?.length > 0 && (
                  <div className="ms-card__respuestas">
                    <p className="at-detail__label">Respuestas</p>
                    {mensaje.respuestas.map((respuesta) => (
                      <div key={respuesta.id} className="ms-respuesta">
                        <p className="ms-respuesta__contenido">{respuesta.contenido}</p>
                        <p className="ms-card__meta">
                          {respuesta.administrador ?? 'Administrador'} · {formatDateTime(respuesta.creada_en, ZONA)}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                <form className="ms-card__form" onSubmit={(e) => responder(e, mensaje)} noValidate>
                  <label htmlFor={`ms-respuesta-${mensaje.id}`} className="form-label">
                    {respondido ? 'Nueva respuesta' : 'Responder al cliente'}
                  </label>
                  <textarea
                    id={`ms-respuesta-${mensaje.id}`}
                    className={`form-control ${errores[mensaje.id] ? 'is-invalid' : ''}`}
                    rows={3}
                    maxLength={MAXIMO}
                    placeholder="Escribe tu respuesta…"
                    value={textos[mensaje.id] ?? ''}
                    onChange={(e) => {
                      setTextos((prev) => ({ ...prev, [mensaje.id]: e.target.value }))
                      setErrores((prev) => ({ ...prev, [mensaje.id]: '' }))
                    }}
                    aria-invalid={Boolean(errores[mensaje.id]) || undefined}
                    aria-describedby={errores[mensaje.id] ? `ms-error-${mensaje.id}` : undefined}
                  />
                  {errores[mensaje.id] && (
                    <p id={`ms-error-${mensaje.id}`} className="at-field__error" role="alert">
                      {errores[mensaje.id]}
                    </p>
                  )}
                  <div className="ms-card__acciones">
                    <Button type="submit" loading={enviando === mensaje.id}>
                      Enviar respuesta
                    </Button>
                  </div>
                </form>
              </Card>
            )
          })}
        </section>
      )}
    </div>
  )
}
