import { http } from '@/services/http'

// Cliente de API del módulo Recomendación y Chatbot (B1-26 … B1-29, Sprint 4).
// Contrato acordado con B1: ver docs/CONTRATO_SPRINT4.md §1 y §2.
// Solo rol `cliente` con sesión: sin sesión → 401, admin/root → 403.

/** GET /recomendaciones?limite=6 → { tipo, etiqueta, mensaje, items: [{ vuelo, puntaje, compras, busquedas, motivo }] } */
export async function listarRecomendaciones({ limite } = {}) {
  const params = {}
  if (limite != null) params.limite = limite
  const { data } = await http.get('/recomendaciones', Object.keys(params).length ? { params } : undefined)
  return data
}

/** POST /chatbot/mensajes { mensaje, historial? } → { intencion, respuesta, vuelos, sugerencias, enlaces, ciudades } */
export async function enviarMensajeChatbot({ mensaje, historial } = {}) {
  const { data } = await http.post('/chatbot/mensajes', { mensaje, historial: historial ?? [] })
  return data
}
