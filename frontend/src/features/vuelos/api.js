import { http } from '@/services/http'

// Cliente de API del módulo Administración de vuelos (HU18, HU19). Contrato con B2:
// docs/CONTRATO_VUELOS.md
//   GET  /admin/vuelos?estado&origen&destino&pagina   → { total, items }
//   POST /admin/vuelos  { tipo, origen, destino, fecha, hora, duracion, costo, costo_primera? }
//   GET  /admin/vuelos/{id}
//   PUT  /admin/vuelos/{id}  { origen, destino, fecha, hora, duracion_min, precio, precio_primera? }
//     `fecha` y `hora` son HORA DE COLOMBIA (America/Bogota); el tipo se deduce de las ciudades.
//   PATCH /admin/vuelos/{id}/cancelar
//   GET  /admin/vuelos/realizados
//   POST /admin/vuelos/{id}/promocion  { porcentaje }  (HU25)
//   DELETE /admin/vuelos/{id}/promocion                (HU25)
// El backend genera el código consecutivo, la hora de llegada y los cupos por clase (D3, D4).

const sinVaciar = (obj) =>
  Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== '' && v !== null && v !== undefined))

/** HU19 — Listado de vuelos programados con filtros opcionales. */
export async function listarVuelos(filtros = {}) {
  const { data } = await http.get('/admin/vuelos', { params: sinVaciar(filtros) })
  const items = Array.isArray(data) ? data : data?.items ?? []
  return { total: Number(data?.total ?? items.length), items }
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

/** HU13 — Cancela un vuelo programado. `motivo` es el código de una causa prefijada, obligatoria con tiquetes vendidos. */
export async function cancelarVuelo(id, motivo = '') {
  const { data } = await http.patch(
    `/admin/vuelos/${encodeURIComponent(id)}/cancelar`,
    motivo ? { motivo } : {},
  )
  return data
}

/** HU25 — Aplicar o reemplazar la promoción activa de un vuelo (1–100 %). */
export async function aplicarPromocion(id, porcentaje) {
  const { data } = await http.post(`/admin/vuelos/${encodeURIComponent(id)}/promocion`, { porcentaje })
  return data
}

/** HU25 — Retirar la promoción activa de un vuelo (idempotente, 204). */
export async function desactivarPromocion(id) {
  await http.delete(`/admin/vuelos/${encodeURIComponent(id)}/promocion`)
}

/** HU14 — Listar vuelos realizados o sucedidos. */
export async function listarVuelosRealizados() {
  const { data } = await http.get('/admin/vuelos/realizados')
  const items = Array.isArray(data) ? data : data?.items ?? []
  return { total: Number(data?.total ?? items.length), items }
}

/** HU13 — Obtener los asientos individuales de un vuelo con su estado. */
export async function obtenerAsientosVuelo(id) {
  const { data } = await http.get(`/admin/vuelos/${encodeURIComponent(id)}/asientos`)
  return Array.isArray(data) ? data : []
}
