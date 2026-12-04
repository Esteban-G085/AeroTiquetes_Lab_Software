import { http } from '@/services/http'
import { adaptarAlternativa } from './adaptadores'

// Cliente de API de Administración de vuelos: Sprint 2 (editar, cancelar, realizados) y Sprint 3 (promoción, afectados, reubicar, reintegrar).
// Contrato: docs/CONTRATO_SPRINT2.md §5 y docs/CONTRATO_SPRINT3.md §4–§5. Los errores de campo (`ApiError.fields`) usan los mismos nombres del formulario.

const asList = (data) => (Array.isArray(data) ? data : data?.items ?? [])

const sinVaciar = (obj) =>
  Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== '' && v !== null && v !== undefined))

/** HU19 — Listado de vuelos programados con filtros opcionales. */
export async function listarVuelos(filtros = {}) {
  const { data } = await http.get('/admin/vuelos', { params: sinVaciar(filtros) })
  const items = Array.isArray(data) ? data : data?.items ?? []
  return {
    total: Number(data?.total ?? items.length),
    pagina: Number(data?.pagina ?? filtros.pagina ?? 1),
    tamano: Number(data?.tamano ?? 50),
    items,
  }
}

/** HU19 — Catálogo de ciudades para los filtros del panel. */
export async function listarCiudades() {
  const { data } = await http.get('/ciudades')
  return Array.isArray(data) ? data : data?.items ?? []
}

/** HU18 — Programar un vuelo. Devuelve el vuelo creado (con `id` y `codigo`). */
export async function crearVuelo(payload) {
  const { data } = await http.post('/admin/vuelos', payload)
  return data
}

/**
 * Sube la imagen de la noticia que se crea automáticamente al programar un vuelo.
 * Se llama después de `crearVuelo`: la noticia ya existe cuando responde el POST.
 */
export async function subirImagenNoticiaDeVuelo(vueloId, file) {
  const form = new FormData()
  form.append('imagen', file)
  const { data } = await http.post(`/admin/vuelos/${encodeURIComponent(vueloId)}/noticia/imagen`, form)
  return data
}

/** HU19 — Consultar un vuelo programado. */
export async function obtenerVueloAdmin(id) {
  const { data } = await http.get(`/admin/vuelos/${encodeURIComponent(id)}`)
  return data
}

/** Alias del contrato F2: `obtenerVuelo` == `obtenerVueloAdmin`. */
export const obtenerVuelo = obtenerVueloAdmin

/** HU12 — Editar un vuelo programado. Devuelve el vuelo actualizado. */
export async function actualizarVuelo(id, payload) {
  const { data } = await http.put(`/admin/vuelos/${encodeURIComponent(id)}`, payload)
  return data
}

/** Alias del contrato F2: `editarVuelo` == `actualizarVuelo`. */
export const editarVuelo = actualizarVuelo

/**
 * PATCH /admin/vuelos/{id}/cancelar { causa?, motivo? } → { vuelo, afectados: AfectadoOut[] } (B2-18, HU26, D7).
 * Ya NO reintegra automáticamente: deja cada tiquete vendido con `decision_cancelacion = 'pendiente'`.
 * `causa` (código) es obligatoria si hay tiquetes vendidos; `motivo` es un detalle libre opcional.
 */
export async function cancelarVuelo(id, { causa, detalle } = {}) {
  const body = {}
  if (causa) body.causa = causa
  if (detalle && detalle.trim()) body.motivo = detalle.trim()
  const { data } = await http.patch(`/admin/vuelos/${encodeURIComponent(id)}/cancelar`, body)
  return { vuelo: data?.vuelo ?? data, afectados: data?.afectados ?? [] } // `vuelo` es el VueloOut crudo del backend
}

/** GET /admin/vuelos/{id}/afectados → AfectadoOut[]. Sirve para reabrir la lista después de cancelar (respuesta B1: sí existe). */
export async function listarAfectados(id) {
  const { data } = await http.get(`/admin/vuelos/${encodeURIComponent(id)}/afectados`)
  return asList(data)
}

/** GET /admin/vuelos/{id}/alternativas?tiquete_id= → AlternativaOut[] (B2-19): mismo destino, mismo precio pagado, cupo y salida futura. */
export async function listarAlternativas(id, tiqueteId) {
  const { data } = await http.get(`/admin/vuelos/${encodeURIComponent(id)}/alternativas`, { params: { tiquete_id: tiqueteId } })
  // AlternativaOut → forma de la pantalla (ciudad, salida, salida_zona)
  return asList(data).map(adaptarAlternativa)
}

/** POST /admin/tiquetes/{id}/reubicar { id_vuelo } (B1-24, HU27). Conserva código y clase; anula el pasabordo; envía correo. */
export async function reubicarTiquete(tiqueteId, idVuelo) {
  const { data } = await http.post(`/admin/tiquetes/${encodeURIComponent(tiqueteId)}/reubicar`, { id_vuelo: idVuelo })
  return data
}

/** POST /admin/tiquetes/{id}/reintegrar (B1-24, HU28). Acredita el valor pagado a la billetera, una sola vez. */
export async function reintegrarTiquete(tiqueteId) {
  const { data } = await http.post(`/admin/tiquetes/${encodeURIComponent(tiqueteId)}/reintegrar`)
  return data
}

/** POST /admin/vuelos/{id}/promocion { porcentaje } → PromocionOut (HU25). Reemplaza la activa anterior. */
export async function aplicarPromocion(id, porcentaje) {
  const { data } = await http.post(`/admin/vuelos/${encodeURIComponent(id)}/promocion`, { porcentaje: Number(porcentaje) })
  return data
}

/** DELETE /admin/vuelos/{id}/promocion — desactiva la activa (204; 404 si ya no había). */
export async function desactivarPromocion(id) {
  await http.delete(`/admin/vuelos/${encodeURIComponent(id)}/promocion`)
}

/** GET /admin/vuelos/{id}/promociones → historial descendente (HU40, Sprint 4). */
export async function listarPromociones(id) {
  const { data } = await http.get(`/admin/vuelos/${encodeURIComponent(id)}/promociones`)
  return Array.isArray(data) ? data : []
}

/** PUT /admin/vuelos/{id}/promocion/{promocion_id} { porcentaje } → nueva fila, desactiva la anterior (HU40, Sprint 4). */
export async function editarPromocion(id, promocionId, porcentaje) {
  const { data } = await http.put(`/admin/vuelos/${encodeURIComponent(id)}/promocion/${encodeURIComponent(promocionId)}`, { porcentaje: Number(porcentaje) })
  return data
}

/** DELETE /admin/vuelos/{id}/promocion/{promocion_id} — desactiva una promoción específica (204, idempotente). */
export async function eliminarPromocion(id, promocionId) {
  await http.delete(`/admin/vuelos/${encodeURIComponent(id)}/promocion/${encodeURIComponent(promocionId)}`)
}

/** GET /admin/vuelos/realizados → vuelos con estado `sucedido` o `realizado` (B2-14). */
export async function listarVuelosRealizados(filtros = {}) {
  const { data } = await http.get('/admin/vuelos/realizados', { params: sinVaciar(filtros) })
  const items = Array.isArray(data) ? data : data?.items ?? []
  return {
    total: Number(data?.total ?? items.length),
    pagina: Number(data?.pagina ?? filtros.pagina ?? 1),
    tamano: Number(data?.tamano ?? 50),
    items,
  }
}

/** HU13 — Obtener los asientos individuales de un vuelo con su estado. */
export async function obtenerAsientosVuelo(id) {
  const { data } = await http.get(`/admin/vuelos/${encodeURIComponent(id)}/asientos`)
  return Array.isArray(data) ? data : []
}
