// Reglas de la administración de vuelos (SRS 3.2.1, HU12–HU14 y HU20–HU22) que el front aplica para responder de inmediato.
// El backend (B2) es la autoridad: si rechaza, se muestra su mensaje.
// Las claves son las del contrato real: `salida_utc`, `costo`, `costo_primera` (ver docs/CONTRATO_VUELOS.md).

import { clasificarVuelo } from '@/domain/ciudades'

/** Estados del vuelo (SRS Vuelos RF11–RF13). "sucedido" = ya llegó su hora de salida; "realizado" = se completó. */
export const ESTADOS_VUELO = {
  programado: { label: 'Programado', tone: 'success' },
  sucedido: { label: 'Sucedido', tone: 'warning' },
  realizado: { label: 'Realizado', tone: 'neutral' },
  cancelado: { label: 'Cancelado', tone: 'danger' },
}
export const estadoVuelo = (e) => ESTADOS_VUELO[e] ?? { label: e, tone: 'neutral' }

export const DURACION_MIN = 10        // minutos
export const DURACION_MAX = 1440      // 24 h
export const PRECIO_MAX = 100_000_000
export const PROMOCION_MIN = 1        // HU25: porcentaje entero de descuento
export const PROMOCION_MAX = 100

export const REQUIRED = 'Este campo es obligatorio.'

/** Zona en la que el administrador programa y edita (HU18): hora de Colombia, sea cual sea el aeropuerto de origen. */
export const ZONA_PROGRAMACION = 'America/Bogota'

/** Fecha (YYYY-MM-DD) y hora (HH:MM) que tiene un instante en una zona horaria IANA. */
export function partesEnZona(iso, timeZone = ZONA_PROGRAMACION) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(iso))
  const get = (t) => parts.find((p) => p.type === t).value
  return { fecha: `${get('year')}-${get('month')}-${get('day')}`, hora: `${get('hour')}:${get('minute')}` }
}

/** Igual que `partesEnZona` en la zona de programación; nombre usado por `VueloForm`. */
export const fechaHoraColombia = (iso) => (iso ? partesEnZona(iso, ZONA_PROGRAMACION) : null)

export const duracionDe = (horas, minutos) => {
  const h = Number(horas)
  const m = Number(minutos)
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0)
}

export const horasMinutosDe = (duracionMin) => {
  const d = Number(duracionMin)
  if (!Number.isFinite(d) || d <= 0) return { horas: '1', minutos: '30' }
  return { horas: String(Math.floor(d / 60)), minutos: String(d % 60).padStart(2, '0') }
}

const salidaDe = (v) => v?.salida_utc ?? v?.salida

/** Valores iniciales del formulario de edición a partir del vuelo de la API, en hora de Colombia. */
export function valoresDesdeVuelo(v) {
  const local = fechaHoraColombia(salidaDe(v))
  const costo = v.costo ?? v.precio
  const primera = v.costo_primera ?? v.precio_primera ?? costo
  return {
    origen: v.origen?.codigo ?? '',
    destino: v.destino?.codigo ?? '',
    fecha: local?.fecha ?? '',
    hora: local?.hora ?? '08:00',
    ...horasMinutosDe(v.duracion_min),
    costo: costo == null ? '' : String(costo),
    costoPrimera: primera == null ? '' : String(primera),
  }
}

/**
 * Cuerpo exacto de `PUT /admin/vuelos/{id}` (HU12): sin `tipo` ni `estado`, con `precio_primera`.
 * Acepta tanto los nombres del formulario (`horas`, `minutos`, `costo`, `costoPrimera`) como los
 * del contrato (`duracion_min`, `precio`, `precio_primera`) para tener una sola implementación.
 */
export function payloadEditarVuelo(f) {
  const precio = Number(f.precio ?? f.costo)
  const primeraRaw = f.precio_primera ?? f.costoPrimera
  const primera = String(primeraRaw ?? '').trim() === '' ? precio : Number(primeraRaw)
  return {
    origen: f.origen,
    destino: f.destino,
    fecha: f.fecha,
    hora: f.hora,
    duracion_min: f.duracion_min == null ? duracionDe(f.horas, f.minutos) : Number(f.duracion_min),
    precio,
    precio_primera: primera,
  }
}

/** Alias del contrato F2; apunta a la misma función que usa `VueloForm`. */
export const payloadVuelo = payloadEditarVuelo

const entero = (v) => /^\d+$/.test(String(v ?? '').trim())

/** Instante UTC de una fecha/hora programada en Colombia (UTC-5 todo el año). */
export function instanteColombia(fecha, hora) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(fecha ?? '')) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(String(hora ?? ''))) return null
  const instant = Date.parse(`${fecha}T${hora}:00Z`) + 5 * 3_600_000
  return Number.isFinite(instant) ? instant : null
}

/**
 * Todas las reglas de programación/edición de vuelos en un solo lugar (HU12/HU18).
 * Acepta las claves del contrato (`precio`, `precio_primera`, `duracion_min`) y las del
 * formulario (`costo`, `costoPrimera`, `horas`, `minutos`). `vuelo` habilita las reglas
 * exclusivas de edición (instante futuro y prohibición de cambiar nacional↔internacional).
 * → { campo: mensaje } solo de los campos inválidos.
 */
export function validarVuelo(values, { ahora = Date.now(), vuelo = null } = {}) {
  const e = {}
  if (!values.fecha) e.fecha = 'Indica la fecha de salida.'
  else if (!/^\d{4}-\d{2}-\d{2}$/.test(values.fecha) || Number.isNaN(Date.parse(values.fecha))) e.fecha = 'Fecha no válida.'
  if (!values.hora) e.hora = REQUIRED
  else if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(values.hora)) e.hora = 'Hora no válida (HH:MM).'

  // La fecha y la hora se validan JUNTAS: "hoy a las 08:00" con las 10:00 ya pasó (D5).
  if (!e.fecha && !e.hora) {
    const salida = instanteColombia(values.fecha, values.hora)
    if (salida !== null && salida <= ahora) e.fecha = 'La salida debe ser futura (hora de Colombia).'
  }

  if (!values.origen) e.origen = 'Selecciona la ciudad de origen.'
  if (!values.destino) e.destino = 'Selecciona la ciudad de destino.'
  else if (values.origen && values.origen === values.destino) e.destino = 'El destino debe ser distinto del origen.'

  if (values.origen && values.destino && !e.destino) {
    const tipo = clasificarVuelo(values.origen, values.destino)
    if (!tipo) {
      e.destino = 'Combinación no permitida: un vuelo internacional solo une una ciudad autorizada de Colombia (Pereira, Bogotá, Medellín, Cali o Cartagena) con una ciudad del exterior.'
    } else if (vuelo) {
      const tipoAnterior = vuelo.tipo ?? clasificarVuelo(vuelo.origen?.codigo, vuelo.destino?.codigo)
      if (tipoAnterior && tipo !== tipoAnterior) {
        e.tipo = 'No se puede cambiar el tipo de vuelo (nacional/internacional) una vez programado.'
      }
    }
  }

  const duracion = values.duracion_min == null ? duracionDe(values.horas, values.minutos) : values.duracion_min
  if (!String(duracion ?? '').trim()) e.duracion_min = REQUIRED
  else if (!entero(duracion) || Number(duracion) < DURACION_MIN || Number(duracion) > DURACION_MAX) {
    e.duracion_min = `Escribe minutos enteros entre ${DURACION_MIN} y ${DURACION_MAX}.`
  }
  // Los campos del formulario deben ser enteros: "1,5 h" no es una duración válida para B2.
  if (values.horas != null && !entero(values.horas)) e.horas = 'Escribe horas enteras.'
  if (values.minutos != null && !entero(values.minutos)) e.minutos = 'Escribe minutos enteros.'

  const precio = values.precio ?? values.costo
  if (!String(precio ?? '').trim()) e.precio = REQUIRED
  else if (!entero(precio) || Number(precio) <= 0) e.precio = 'Escribe un valor entero mayor a 0.'
  else if (Number(precio) > PRECIO_MAX) e.precio = 'El valor máximo es $100.000.000.'

  // La tarifa de primera es opcional (si se omite, el backend la iguala a la económica).
  const primera = values.precio_primera ?? values.costoPrimera
  if (String(primera ?? '').trim()) {
    if (!entero(primera) || Number(primera) <= 0) e.precio_primera = 'Escribe un valor entero mayor a 0.'
    else if (Number(primera) > PRECIO_MAX) e.precio_primera = 'El valor máximo es $100.000.000.'
  }
  return e
}

/**
 * ¿Se puede editar? (HU20/HU12) Solo un vuelo que aún no ha sucedido, sin tiquetes vendidos y no realizado.
 *  → { puede, motivo }
 */
export function evaluarEdicion(v, ahora = Date.now()) {
  const salida = Date.parse(salidaDe(v))
  if (v.estado === 'cancelado') return { puede: false, motivo: 'Este vuelo está cancelado y no se puede editar.' }
  if (v.estado === 'realizado') return { puede: false, motivo: 'Este vuelo ya fue realizado y no se puede editar.' }
  if (v.estado === 'sucedido' || (Number.isFinite(salida) && salida <= ahora)) {
    return { puede: false, motivo: 'Este vuelo ya sucedió y no se puede editar.' }
  }
  const vendidos = Number(v.tiquetes_vendidos ?? 0)
  if (vendidos > 0) {
    return { puede: false, motivo: `Este vuelo tiene ${vendidos} ${vendidos === 1 ? 'tiquete vendido' : 'tiquetes vendidos'}: solo se puede consultar.` }
  }
  return { puede: true, motivo: null }
}

/**
 * ¿Se puede cancelar? (HU21) Un vuelo programado. Si ya tiene tiquetes vendidos, solo con una causa de fuerza mayor
 * registrada por el administrador (`requiereCausa`). Un vuelo realizado o ya sucedido no se cancela.
 *  → { puede, requiereCausa, motivo }
 */
export function evaluarCancelacion(v, ahora = Date.now()) {
  if (v.estado === 'cancelado') return { puede: false, requiereCausa: false, motivo: 'Este vuelo ya está cancelado.' }
  if (v.estado === 'realizado') return { puede: false, requiereCausa: false, motivo: 'Este vuelo ya fue realizado: no se puede cancelar.' }
  if (v.estado === 'sucedido' || Date.parse(salidaDe(v)) <= ahora) return { puede: false, requiereCausa: false, motivo: 'Este vuelo ya sucedió: no se puede cancelar.' }
  return { puede: true, requiereCausa: Number(v.tiquetes_vendidos ?? 0) > 0, motivo: null }
}

/**
 * Causas de cancelación de un vuelo (HU26): la causa es OBLIGATORIA cuando hay tiquetes vendidos. El valor enviado al backend
 * es el código (enum `CausaCancelacion` de B2); la etiqueta es solo para mostrar. Es el único lugar donde viven.
 */
export const CAUSAS_CANCELACION = [
  { value: 'clima', label: 'Cierre del aeropuerto por condiciones climáticas' },
  { value: 'emergencia_medica', label: 'Emergencia médica a bordo' },
  { value: 'falla_tecnica', label: 'Falla técnica de la aeronave' },
  { value: 'huelga', label: 'Huelga del personal aeroportuario' },
  { value: 'restriccion', label: 'Restricción gubernamental o sanitaria' },
  { value: 'sobreventa', label: 'Sobreventa o reasignación operacional' },
]
/** Alias de Sprint 2 (HU13). */
export const MOTIVOS_CANCELACION = CAUSAS_CANCELACION
export const DETALLE_MAX = 300

/** Alias de Sprint 2: valida solo la causa. */
export const validarMotivo = (codigo, requerido) => validarCancelacion({ causa: codigo, detalle: '' }, requerido).causa ?? null

/** Error de la causa (obligatoria con tiquetes vendidos) y del detalle opcional. → { causa?, detalle? } */
export function validarCancelacion({ causa, detalle }, requiereCausa) {
  const e = {}
  if (!causa) { if (requiereCausa) e.causa = 'Selecciona la causa de fuerza mayor.' }
  else if (!CAUSAS_CANCELACION.some((c) => c.value === causa)) e.causa = 'Selecciona una causa válida.'
  if (String(detalle ?? '').trim().length > DETALLE_MAX) e.detalle = `Máximo ${DETALLE_MAX} caracteres.`
  return e
}

// ── Promociones (HU25, D6): contrato canónico B1/F1 ──
/** Descuento entero entre 1 y 100. → mensaje o null */
export function validarPorcentaje(valor) {
  const t = String(valor ?? '').trim()
  if (!t) return 'Este campo es obligatorio.'
  if (!/^\d+$/.test(t)) return 'Escribe un número entero, sin decimales.'
  const n = Number(t)
  if (n < PROMOCION_MIN || n > PROMOCION_MAX) return `El descuento debe estar entre ${PROMOCION_MIN} y ${PROMOCION_MAX}.`
  return null
}

/** Alias usado por el panel B2 (HU25): mismo contrato que `validarPorcentaje`. */
export const validarPromocion = validarPorcentaje

/** Vista previa del precio con descuento (solo informativa: el backend calcula y redondea). */
export const precioConDescuento = (precio, porcentaje) => Math.round(Number(precio) * (100 - Number(porcentaje)) / 100)

/** ¿Se puede aplicar promoción? Solo a un vuelo programado que no ha salido (D6: vigente hasta la salida). */
export function evaluarPromocion(v, ahora = Date.now()) {
  if (v.estado !== 'programado' || Date.parse(salidaDe(v)) <= ahora) {
    return { puede: false, motivo: 'Solo se aplica promoción a vuelos programados que aún no han salido.' }
  }
  return { puede: true, motivo: null }
}

// ── Decisión por pasajero afectado (HU26–HU28, D7) ──
export const DECISIONES = {
  pendiente: { label: 'Pendiente', tone: 'warning' },
  reubicado: { label: 'Reubicado', tone: 'success' },
  reintegrado: { label: 'Reintegrado', tone: 'success' },
}
export const decisionDe = (a) => DECISIONES[a.decision_cancelacion ?? 'pendiente'] ?? { label: a.decision_cancelacion, tone: 'neutral' }
export const estaPendiente = (a) => (a.decision_cancelacion ?? 'pendiente') === 'pendiente'
/** El reintegro aplica solo a tiquetes comprados, no a reservas (HU28). */
export const puedeReintegrar = (a) => estaPendiente(a) && (a.estado == null || a.estado === 'comprado')
/** Persona del afectado: `viajero` (como en el tiquete) o `pasajero`. */
export const personaDe = (a) => a.viajero ?? a.pasajero ?? {}
