import { http } from '@/services/http'

// Cliente de API de Mensajería (HU32, HU33). Contrato: docs/CONTRATO_SPRINT3.md §6.
// Resumen: { id, motivo, asunto, estado, cerrado_en, autor, ultima_entrada, total_entradas, sin_respuesta_admin, respuesta }
// Hilo:    { id, motivo, asunto, estado, cerrado_en, autor, cerrado_por, entradas: [{ id, lado, contenido, creado_en, administrador }] }

const asList = (data) => (Array.isArray(data) ? data : data?.items ?? [])

// Los selects de «Todos» mandan ''. Los enums del backend no aceptan la cadena vacía: se omite.
// `false` SÍ se conserva (p. ej. `sin_responder=false`: en modo paginado el backend lo pone en
// `true` por defecto, así que «Todos» debe enviarlo explícitamente).
const params = (filtros) => Object.fromEntries(
  Object.entries(filtros).filter(([, valor]) => valor !== '' && valor !== null && valor !== undefined),
)

/** POST /mensajes { motivo, asunto, contenido } (cliente) → resumen del chat creado. */
export async function publicarMensaje({ motivo, asunto, contenido }) {
  const { data } = await http.post('/mensajes', {
    motivo, asunto: asunto.trim(), contenido: contenido.trim(),
  })
  return data
}

/** GET /mensajes/mios?motivo=&estado= (cliente) → resúmenes de sus chats. */
export async function listarMisMensajes(filtros = {}) {
  const { data } = await http.get('/mensajes/mios', { params: params(filtros) })
  return asList(data)
}

/** GET /mensajes/{id} (cliente dueño o administrador) → hilo completo con todas las entradas. */
export async function obtenerConversacion(id) {
  const { data } = await http.get(`/mensajes/${encodeURIComponent(id)}`)
  return data
}

/** POST /mensajes/{id}/entradas { contenido } (cliente) → hilo actualizado; 409 si está cerrado. */
export async function agregarEntradaCliente(id, contenido) {
  const { data } = await http.post(`/mensajes/${encodeURIComponent(id)}/entradas`, { contenido: contenido.trim() })
  return data
}

/** GET /admin/mensajes?pagina=&tamano=&motivo=&estado=&sin_responder=&q= → bandeja paginada (HU41, Sprint 4). */
export async function listarMensajesAdmin(filtros = {}) {
  const { data } = await http.get('/admin/mensajes', { params: params(filtros) })
  if (data && data.items !== undefined) {
    return {
      total: Number(data.total ?? 0),
      pagina: Number(data.pagina ?? filtros.pagina ?? 1),
      tamano: Number(data.tamano ?? filtros.tamano ?? 50),
      items: data.items,
    }
  }
  return { total: data.length, pagina: 1, tamano: data.length, items: data }
}

/** GET /admin/mensajes/estadisticas → {total, abiertos, cerrados, sin_responder, respondidos} (HU41, Sprint 4). */
export async function obtenerEstadisticasBandeja() {
  const { data } = await http.get('/admin/mensajes/estadisticas')
  return data
}

/** POST /admin/mensajes/{id}/entradas { contenido } (admin) → hilo actualizado. */
export async function agregarEntradaAdmin(id, contenido) {
  const { data } = await http.post(`/admin/mensajes/${encodeURIComponent(id)}/entradas`, { contenido: contenido.trim() })
  return data
}

/** POST /admin/mensajes/{id}/cerrar (admin) → hilo en solo lectura, sin reabrir. */
export async function cerrarChat(id) {
  const { data } = await http.post(`/admin/mensajes/${encodeURIComponent(id)}/cerrar`)
  return data
}

/** Alias heredado, mantenido para integraciones antiguas. */
export async function responderMensaje(id, contenido) {
  const { data } = await http.post(`/admin/mensajes/${encodeURIComponent(id)}/respuesta`, { contenido: contenido.trim() })
  return data
}
