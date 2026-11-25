import { http } from '@/services/http'

// Cliente de API de mensajería (HU32/HU33, B2-20). Contrato con B2:
//   POST /mensajes                    { asunto, contenido }       → mensaje creado (cliente)
//   GET  /mensajes/mios                                          → mensajes del cliente
//   GET  /admin/mensajes                                         → bandeja mínima (admin)
//   POST /admin/mensajes/{id}/respuesta  { contenido }            → respuesta creada (admin)
// La bandeja completa (HU41) y la respuesta avanzada quedan para la Iteración 4.

/** HU32 — Publicar un mensaje del cliente autenticado. */
export async function publicarMensaje(payload) {
  const { data } = await http.post('/mensajes', payload)
  return data
}

/** HU32 — Mensajes propios del cliente, con sus respuestas. */
export async function misMensajes() {
  const { data } = await http.get('/mensajes/mios')
  return Array.isArray(data) ? data : []
}

/** Bandeja mínima del administrador: todos los mensajes, los más recientes primero. */
export async function listarMensajes() {
  const { data } = await http.get('/admin/mensajes')
  return Array.isArray(data) ? data : []
}

/** HU33 — Responder un mensaje como administrador. */
export async function responderMensaje(id, contenido) {
  const { data } = await http.post(`/admin/mensajes/${encodeURIComponent(id)}/respuesta`, { contenido })
  return data
}
