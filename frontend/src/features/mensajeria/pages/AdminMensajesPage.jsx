import { useCallback, useEffect, useRef, useState } from 'react'
import { ConfirmDialog, Select, Skeleton } from '@/components/ui'
import { EmptyState, ErrorState, useToast } from '@/components/feedback'
import { PageHeader } from '@/components/layout'
import { useAsyncData } from '@/utils/useAsyncData'
import {
  agregarEntradaAdmin, cerrarChat, listarMensajesAdmin, obtenerConversacion,
} from '../api'
import { ESTADOS, MOTIVOS } from '../rules'
import ChatThread from '../components/ChatThread'
import MensajeCard from '../components/MensajeCard'
import '../mensajeria.css'

const FILTROS_VACIOS = { motivo: '', estado: '' }
const opciones = (lista) => lista.map(({ value, label }) => ({ value, label }))

/** HU33 (lado administrador) — Bandeja con filtros por motivo/estado, hilo de conversación y cierre. */
export default function AdminMensajesPage() {
  const toast = useToast()
  const [filtros, setFiltros] = useState(FILTROS_VACIOS)
  // «Sin responder» es la vista de entrada: muestra los chats que aún no tienen respuesta de soporte.
  const [pendientes, setPendientes] = useState(true)
  const clave = JSON.stringify({ ...filtros, pendientes })
  const { status, data, error, reload, refresh } = useAsyncData(() => listarMensajesAdmin({
    ...filtros, ...(pendientes ? { sin_responder: true } : {}),
  }))
  const [hiloId, setHiloId] = useState(null)
  const [hilo, setHilo] = useState(null)
  const [hiloError, setHiloError] = useState('')
  const [cargandoHilo, setCargandoHilo] = useState(false)
  const [confirmandoCierre, setConfirmandoCierre] = useState(false)
  const [cerrando, setCerrando] = useState(false)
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

  // Cambiar de filtro descarta el hilo abierto: si el chat ya no está en la lista, no debe seguir visible.
  function cambiarFiltro(actualizar) {
    scrollPendiente.current = false
    setHiloId(null)
    setHilo(null)
    setHiloError('')
    actualizar()
  }

  async function responder(texto) {
    const actualizado = await agregarEntradaAdmin(hiloId, texto)
    setHilo(actualizado)
    refresh()
  }

  async function cerrar() {
    setCerrando(true)
    try {
      const actualizado = await cerrarChat(hiloId)
      setHilo(actualizado)
      toast.success('Chat cerrado correctamente.')
      refresh()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setCerrando(false)
      setConfirmandoCierre(false)
    }
  }

  return (
    <div className="me-page">
      <PageHeader eyebrow="Administración" title="Mensajes de clientes"
        subtitle="Filtra por motivo o estado, conversa con el cliente y cierra el chat cuando esté resuelto." />

      <div className="me-filters" role="group" aria-label="Filtrar mensajes">
        <Select label="Filtrar por motivo" name="motivo" options={opciones(MOTIVOS)} placeholder="Todos"
          value={filtros.motivo} onChange={(e) => { const motivo = e.target.value; cambiarFiltro(() => setFiltros((f) => ({ ...f, motivo }))) }} />
        <Select label="Filtrar por estado" name="estado" options={opciones(ESTADOS)} placeholder="Todos"
          value={filtros.estado} onChange={(e) => { const estado = e.target.value; cambiarFiltro(() => setFiltros((f) => ({ ...f, estado }))) }} />
        <div className="at-filters" role="group" aria-label="Estado de respuesta">
          <button type="button" className={`at-filters__btn${pendientes ? ' is-active' : ''}`} aria-pressed={pendientes}
            onClick={() => cambiarFiltro(() => setPendientes(true))}>Sin responder</button>
          <button type="button" className={`at-filters__btn${!pendientes ? ' is-active' : ''}`} aria-pressed={!pendientes}
            onClick={() => cambiarFiltro(() => setPendientes(false))}>Todos</button>
        </div>
      </div>

      {/* El hilo va antes de la bandeja: al abrirlo queda a la vista, no al final de la lista. */}
      {hiloId && (
        <div ref={threadRef} className="me-thread-wrap" aria-busy={cargandoHilo || undefined}>
          {hiloError ? (
            <ErrorState message={hiloError} onRetry={() => cargarHilo(hiloId)} />
          ) : (
            <ChatThread hilo={hilo} lado="admin" onEnviar={responder} onCerrar={() => setConfirmandoCierre(true)} />
          )}
        </div>
      )}

      {status === 'loading' && <div role="status" aria-label="Cargando mensajes" className="d-grid gap-3"><Skeleton height="7rem" /><Skeleton height="7rem" /></div>}
      {status === 'error' && <ErrorState message={error?.message} onRetry={reload} />}
      {status === 'ready' && data.length === 0 && (
        <EmptyState icon="chat" title={pendientes ? 'No hay chats sin responder' : 'Aún no hay chats'} message="Cuando un cliente escriba, aparecerá aquí." />
      )}
      {status === 'ready' && data.length > 0 && (
        <div className="d-grid gap-3 mt-3">
          {data.map((m) => (
            <MensajeCard key={m.id} mensaje={m} autor={m.autor?.nombre ?? m.nombre_cliente} activo={hiloId === m.id}
              onOpen={abrirChat} />
          ))}
        </div>
      )}

      <ConfirmDialog open={confirmandoCierre} danger loading={cerrando} title="Cerrar chat"
        confirmLabel="Cerrar chat" cancelLabel="Volver"
        message="El chat quedará en solo lectura para el cliente y para los administradores. No se podrá reabrir."
        onCancel={() => setConfirmandoCierre(false)} onConfirm={cerrar} />
    </div>
  )
}
