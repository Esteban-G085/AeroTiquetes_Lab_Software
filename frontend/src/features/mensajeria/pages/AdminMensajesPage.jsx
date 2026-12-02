import { useCallback, useEffect, useRef, useState } from 'react'
import { ConfirmDialog, Notice, Paginacion, Select, Skeleton } from '@/components/ui'
import { EmptyState, ErrorState, useToast } from '@/components/feedback'
import { PageHeader } from '@/components/layout'
import { useAsyncData } from '@/utils/useAsyncData'
import {
  agregarEntradaAdmin, cerrarChat, listarMensajesAdmin, obtenerEstadisticasBandeja, obtenerConversacion,
} from '../api'
import { ESTADOS, MOTIVOS } from '../rules'
import ChatThread from '../components/ChatThread'
import MensajeCard from '../components/MensajeCard'
import '../mensajeria.css'

const FILTROS_VACIOS = { motivo: '', estado: '', q: '' }
const TAMANO_PAGINA = 50
const opciones = (lista) => lista.map(({ value, label }) => ({ value, label }))

/** HU41/HU42 (admin) — Bandeja paginada con filtros, estadísticas, hilo de conversación y cierre. */
export default function AdminMensajesPage() {
  const toast = useToast()
  const [filtros, setFiltros] = useState(FILTROS_VACIOS)
  // «Sin responder» es la vista de entrada: muestra los chats que aún no tienen respuesta de soporte.
  const [pendientes, setPendientes] = useState(true)
  const [pagina, setPagina] = useState(1)
  const clave = JSON.stringify({ ...filtros, pendientes, pagina })
  const { status, data, error, reload, refresh } = useAsyncData(() => {
    const filtrosLimpios = { ...filtros, pagina, tamano: TAMANO_PAGINA }
    if (!filtrosLimpios.q) delete filtrosLimpios.q
    // El backend, en modo paginado, asume `sin_responder=true`; «Todos» debe mandar `false` explícito.
    filtrosLimpios.sin_responder = pendientes
    return listarMensajesAdmin(filtrosLimpios)
  })
  const [stats, setStats] = useState(null)
  const [statsError, setStatsError] = useState(false)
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

  const cargarEstadisticas = useCallback(async () => {
    try {
      setStats(await obtenerEstadisticasBandeja())
      setStatsError(false)
    } catch {
      setStats(null)
      setStatsError(true)
    }
  }, [])

  useEffect(() => {
    cargarEstadisticas()
  }, [cargarEstadisticas, clave])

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
    setPagina(1)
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
        subtitle="Filtra por motivo, estado o búsqueda, conversa con el cliente y cierra el chat cuando esté resuelto." />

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
        <div className="me-busqueda">
          <input
            type="search"
            className="form-control form-control-sm"
            placeholder="Buscar en asunto o contenido…"
            value={filtros.q}
            onChange={(e) => { const q = e.target.value; cambiarFiltro(() => setFiltros((f) => ({ ...f, q }))) }}
            aria-label="Buscar mensajes"
          />
        </div>
      </div>

      {stats && (
        <div className="me-stats at-card at-card--padded mb-3">
          <div className="row g-3">
            <div className="col-auto">
              <strong className="d-block text-muted small">Total</strong>
              <span className="badge bg-primary">{stats.total}</span>
            </div>
            <div className="col-auto">
              <strong className="d-block text-muted small">Abiertos</strong>
              <span className="badge bg-success">{stats.abiertos}</span>
            </div>
            <div className="col-auto">
              <strong className="d-block text-muted small">Cerrados</strong>
              <span className="badge bg-secondary">{stats.cerrados}</span>
            </div>
            <div className="col-auto">
              <strong className="d-block text-muted small">Sin responder</strong>
              <span className="badge bg-warning text-dark">{stats.sin_responder}</span>
            </div>
            <div className="col-auto">
              <strong className="d-block text-muted small">Respondidos</strong>
              <span className="badge bg-info text-dark">{stats.respondidos}</span>
            </div>
          </div>
        </div>
      )}

      {statsError && (
        <Notice tone="warning" className="mb-3">
          No pudimos cargar los contadores de la bandeja.{' '}
          <button type="button" className="btn btn-link btn-sm p-0 align-baseline" onClick={cargarEstadisticas}>
            Reintentar
          </button>
        </Notice>
      )}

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
      {status === 'ready' && data && data.items.length === 0 && (
        <EmptyState icon="chat" title={pendientes ? 'No hay chats sin responder' : 'Aún no hay chats'} message="Cuando un cliente escriba, aparecerá aquí." />
      )}
      {status === 'ready' && data && data.items.length > 0 && (
        <>
          <div className="d-grid gap-3 mt-3">
            {data.items.map((m) => (
              <MensajeCard key={m.id} mensaje={m} autor={m.autor?.nombre ?? m.nombre_cliente} activo={hiloId === m.id}
                onOpen={abrirChat} />
            ))}
          </div>
          <Paginacion
            pagina={data.pagina ?? 1}
            total={data.total ?? 0}
            tamano={data.tamano ?? TAMANO_PAGINA}
            onChange={setPagina}
            label="mensajes"
          />
        </>
      )}
      <ConfirmDialog open={confirmandoCierre} danger loading={cerrando} title="Cerrar chat"
        confirmLabel="Cerrar chat" cancelLabel="Volver"
        message="El chat quedará en solo lectura para el cliente y para los administradores. No se podrá reabrir."
        onCancel={() => setConfirmandoCierre(false)} onConfirm={cerrar} />
    </div>
  )
}
