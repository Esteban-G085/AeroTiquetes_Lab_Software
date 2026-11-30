import { useCallback, useEffect, useRef, useState } from 'react'
import { Button, Input, Select, Skeleton } from '@/components/ui'
import { EmptyState, ErrorState, useToast } from '@/components/feedback'
import { PageHeader } from '@/components/layout'
import { useAsyncData } from '@/utils/useAsyncData'
import {
  agregarEntradaCliente, listarMisMensajes, obtenerConversacion, publicarMensaje,
} from '../api'
import { ASUNTO_MAX, CONTENIDO_MAX, ESTADOS, MOTIVOS, validarMensaje } from '../rules'
import CampoTexto from '../components/CampoTexto'
import ChatThread from '../components/ChatThread'
import MensajeCard from '../components/MensajeCard'
import '../mensajeria.css'

const VACIO = { motivo: '', asunto: '', contenido: '' }
const FILTROS_VACIOS = { motivo: '', estado: '' }
const opciones = (lista) => lista.map(({ value, label }) => ({ value, label }))

/** HU32 + HU33 — El cliente abre chats con motivo predefinido, filtra los suyos y conversa hasta que se cierren. */
export default function MensajesPage() {
  const toast = useToast()
  const [filtros, setFiltros] = useState(FILTROS_VACIOS)
  const clave = JSON.stringify(filtros)
  const { status, data, error, reload, refresh } = useAsyncData(() => listarMisMensajes(filtros))
  const [values, setValues] = useState(VACIO)
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)
  const [hiloId, setHiloId] = useState(null)
  const [hilo, setHilo] = useState(null)
  const [hiloError, setHiloError] = useState('')
  const [cargandoHilo, setCargandoHilo] = useState(false)
  const primeraCarga = useRef(true)
  const threadRef = useRef(null)
  const scrollPendiente = useRef(false)

  useEffect(() => {
    if (primeraCarga.current) { primeraCarga.current = false; return }
    reload()
  }, [clave, reload])

  const cargarHilo = useCallback(async (id) => {
    setCargandoHilo(true)
    setHiloError('')
    setHilo((actual) => (actual?.id === id ? actual : null)) // nunca muestres el hilo anterior
    try {
      setHilo(await obtenerConversacion(id))
    } catch (err) {
      setHiloError(err.message)
      toast.error(err.message)
    } finally {
      setCargandoHilo(false)
    }
  }, [toast])

  useEffect(() => {
    const timer = setInterval(() => {
      refresh()
      if (hiloId) cargarHilo(hiloId)
    }, 12_000)
    return () => clearInterval(timer)
  }, [refresh, hiloId, cargarHilo])

  // Al abrir un chat, llevar la vista al hilo (el polling no debe volver a desplazar).
  useEffect(() => {
    if (scrollPendiente.current && hilo) {
      scrollPendiente.current = false
      threadRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
    }
  }, [hilo, hiloId])

  function abrirChat(mensaje) {
    scrollPendiente.current = true
    setHiloId(mensaje.id)
    cargarHilo(mensaje.id)
  }

  function cambiarFiltro(actualizar) {
    scrollPendiente.current = false
    setHiloId(null)
    setHilo(null)
    setHiloError('')
    actualizar()
  }

  const onChange = (e) => {
    setValues((v) => ({ ...v, [e.target.name]: e.target.value }))
    setErrors((p) => (p[e.target.name] ? { ...p, [e.target.name]: undefined } : p))
  }

  async function submit(e) {
    e.preventDefault()
    const found = validarMensaje(values)
    setErrors(found)
    setFormError('')
    if (Object.keys(found).length) return
    setSaving(true)
    try {
      await publicarMensaje(values)
      toast.success('Abrimos tu chat. Los administradores te responderán aquí.')
      setValues(VACIO)
      refresh()
    } catch (err) {
      const known = Object.fromEntries(Object.entries(err.fields ?? {}).filter(([k]) => k in values))
      setErrors(known)
      setFormError(Object.keys(known).length ? '' : err.message)
    } finally {
      setSaving(false)
    }
  }

  async function responder(texto) {
    const actualizado = await agregarEntradaCliente(hiloId, texto)
    setHilo(actualizado)
    refresh()
  }

  return (
    <div className="me-page">
      <PageHeader eyebrow="Soporte" title="Mensajes a la aerolínea"
        subtitle="Elige un motivo, escribe tu consulta y conversa con soporte. El administrador puede cerrar el chat cuando lo resuelva." />

      <form className="at-card me-form" onSubmit={submit} noValidate aria-label="Nuevo mensaje">
        <h2 className="me-section">Nuevo mensaje</h2>
        {formError && <div role="alert" className="at-field__error mb-2">{formError}</div>}
        <Select label="Motivo" name="motivo" options={opciones(MOTIVOS)} placeholder="Elige un motivo"
          value={values.motivo} onChange={onChange} error={errors.motivo} />
        <Input label="Asunto" name="asunto" maxLength={ASUNTO_MAX} autoComplete="off"
          value={values.asunto} onChange={onChange} error={errors.asunto} />
        <CampoTexto label="Mensaje" name="contenido" max={CONTENIDO_MAX}
          value={values.contenido} onChange={onChange} error={errors.contenido} />
        <div className="me-form__actions"><Button type="submit" loading={saving}>Publicar mensaje</Button></div>
      </form>

      <section aria-labelledby="me-mios" className="mt-4">
        <h2 id="me-mios" className="me-section">Mis chats</h2>
        <div className="me-filters" role="group" aria-label="Filtrar chats">
          <Select label="Filtrar por motivo" name="motivo" options={opciones(MOTIVOS)} placeholder="Todos"
            value={filtros.motivo} onChange={(e) => { const motivo = e.target.value; cambiarFiltro(() => setFiltros((f) => ({ ...f, motivo }))) }} />
          <Select label="Filtrar por estado" name="estado" options={opciones(ESTADOS)} placeholder="Todos"
            value={filtros.estado} onChange={(e) => { const estado = e.target.value; cambiarFiltro(() => setFiltros((f) => ({ ...f, estado }))) }} />
        </div>

        {/* El hilo va antes de la lista para que al abrirlo quede a la vista. */}
        {hiloId && (
          <div ref={threadRef} className="me-thread-wrap" aria-busy={cargandoHilo || undefined}>
            {hiloError ? (
              <ErrorState message={hiloError} onRetry={() => cargarHilo(hiloId)} />
            ) : (
              <ChatThread hilo={hilo} lado="cliente" onEnviar={responder} />
            )}
          </div>
        )}

        {status === 'loading' && <div role="status" aria-label="Cargando tus chats" className="d-grid gap-3"><Skeleton height="6rem" /><Skeleton height="6rem" /></div>}
        {status === 'error' && <ErrorState message={error?.message} onRetry={reload} />}
        {status === 'ready' && data.length === 0 && <EmptyState icon="chat" title="Aún no tienes chats" message="Cuando escribas un mensaje, aparecerá aquí con las respuestas de soporte." />}
        {status === 'ready' && data.length > 0 && <div className="d-grid gap-3 mt-3">{data.map((m) => <MensajeCard key={m.id} mensaje={m} activo={hiloId === m.id} onOpen={abrirChat} />)}</div>}
      </section>
    </div>
  )
}
