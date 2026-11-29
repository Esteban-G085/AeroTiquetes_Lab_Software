import { http } from '@/services/http'

// Cliente de API de Mensajería (B2-20; HU32, HU33). Contrato: docs/CONTRATO_SPRINT3.md §6
// MensajeOut: { id, asunto, contenido, creado_en, autor?: { nombre }, respuesta: { contenido, creada_en, administrador } | null }

const asList = (data) => (Array.isArray(data) ? data : data?.items ?? [])

/** POST /mensajes { asunto, contenido } (cliente) → MensajeOut. Queda visible para todos los administradores. */
export async function publicarMensaje({ asunto, contenido }) {
  const { data } = await http.post('/mensajes', { asunto: asunto.trim(), contenido: contenido.trim() })
  return data
}

/** GET /mensajes/mios (cliente) → MensajeOut[]: solo los propios, con su respuesta si la hay. */
export async function listarMisMensajes() {
  const { data } = await http.get('/mensajes/mios')
  return asList(data)
}

/** GET /admin/mensajes (administrador) → MensajeOut[]. 🔜 NO está en el plan: hace falta para elegir a qué mensaje responder (pregunta 8). */
export async function listarMensajesAdmin() {
  const { data } = await http.get('/admin/mensajes')
  return asList(data)
}

/** POST /admin/mensajes/{id}/respuesta { contenido } (administrador) → MensajeOut. Registra `id_administrador` (trazabilidad). */
export async function responderMensaje(id, contenido) {
  const { data } = await http.post(`/admin/mensajes/${encodeURIComponent(id)}/respuesta`, { contenido: contenido.trim() })
  return data
}
