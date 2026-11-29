import { http } from '@/services/http'
import { tiqueteDe } from './rules'

// Cliente de API de Tiquetes, sillas y check-in (B1-20 … B1-23; HU34–HU38). Contrato: docs/CONTRATO_SPRINT3.md §1–§3
// El tiquete trae `checkin_en`, `cambios_silla`, `numero_silla`, `decision_cancelacion` y `pasabordo` (TiqueteOut ampliado).

const asList = (data) => (Array.isArray(data) ? data : data?.asientos ?? data?.items ?? [])
/** Credenciales del check-in rápido: el código en mayúsculas y sin espacios; el backend normaliza el documento (espacios, puntos, guiones). */
const cred = ({ codigo_reserva, documento }) => ({ codigo_reserva: String(codigo_reserva).trim().toUpperCase(), documento: String(documento).trim() })

/** GET /tiquetes/{id} → TiqueteOut (cliente dueño). */
export async function obtenerTiquete(id) {
  const { data } = await http.get(`/tiquetes/${encodeURIComponent(id)}`)
  return tiqueteDe(data)
}

/** GET /tiquetes/{id}/asientos → AsientoOut[] { id, numero, clase, estado_visual, espacio_extra }. */
export async function listarAsientos(id) {
  const { data } = await http.get(`/tiquetes/${encodeURIComponent(id)}/asientos`)
  return asList(data)
}

/** PATCH /tiquetes/{id}/silla { asiento_id } → TiqueteOut. Un solo cambio y solo antes del check-in. */
export async function cambiarSilla(id, asientoId) {
  const { data } = await http.patch(`/tiquetes/${encodeURIComponent(id)}/silla`, { asiento_id: asientoId })
  return tiqueteDe(data)
}

/** POST /tiquetes/{id}/check-in { asiento_id? } → CheckInOut. Genera el pasabordo y lo envía por correo. */
export async function hacerCheckin(id, asientoId) {
  const { data } = await http.post(`/tiquetes/${encodeURIComponent(id)}/check-in`, asientoId ? { asiento_id: asientoId } : {})
  return data?.tiquete ? { ...data, tiquete: tiqueteDe(data.tiquete) } : data
}

/** GET /tiquetes/{id}/pasabordo → PDF (Blob). */
export async function descargarPasabordo(id) {
  const { data } = await http.get(`/tiquetes/${encodeURIComponent(id)}/pasabordo`, { responseType: 'blob' })
  return data
}

/** POST /check-in/rapido/validar { codigo_reserva, documento } → TiqueteOut (público, sin sesión). */
export async function validarRapido(c) {
  const { data } = await http.post('/check-in/rapido/validar', cred(c))
  return tiqueteDe(data)
}

/** GET /check-in/rapido/asientos?codigo_reserva=&documento= → AsientoOut[] (público, tras validar). */
export async function asientosRapido(c) {
  const { data } = await http.get('/check-in/rapido/asientos', { params: cred(c) })
  return asList(data)
}

/** POST /check-in/rapido/confirmar { codigo_reserva, documento, asiento_id? } → CheckInOut. */
export async function confirmarRapido(c, asientoId) {
  const { data } = await http.post('/check-in/rapido/confirmar', { ...cred(c), ...(asientoId ? { asiento_id: asientoId } : {}) })
  return data?.tiquete ? { ...data, tiquete: tiqueteDe(data.tiquete) } : data
}

/** POST /check-in/rapido/pasabordo { codigo_reserva, documento } → PDF (Blob). Público; solo si ya se hizo el check-in. */
export async function descargarPasabordoRapido(c) {
  const { data } = await http.post('/check-in/rapido/pasabordo', cred(c), { responseType: 'blob' })
  return data
}
