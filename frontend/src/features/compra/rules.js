// Reglas de negocio de compra y reserva (SRS 3.2.2) que el front aplica para responder de inmediato.
// Son espejo de las del backend (B1): el backend sigue siendo la autoridad. Si una regla cambia, se cambia SOLO aquí.

import { esCorreoValido } from '@/domain/correo'
import { precioEfectivo } from '@/utils/precio'

export const MAX_TIQUETES_VUELO = 5          // RF05: por vuelo y por cliente (compra o reserva), no acumulado
export const MAYORIA_EDAD = 18               // RF19: para todos los destinos
export const VIGENCIA_RESERVA_H = 24         // RF04
export const CANCELAR_COMPRA_ANTES_MIN = 60  // RF15: hasta 1 hora antes de la salida

export const CLASES = [
  { value: 'economica', label: 'Económica' },
  { value: 'primera', label: 'Primera clase' },
]
/** Silla de un tiquete (`numero_silla`; `silla` por compatibilidad). El backend la asigna al azar al reservar o comprar (D1). */
export const sillaDe = (t) => t?.numero_silla ?? t?.silla ?? null

export const claseLabel = (value) => CLASES.find((c) => c.value === value)?.label ?? value

/** Normaliza un documento para comparar el del viajero con el de la cuenta (espacios, puntos y guiones). */
export const normalizarDocumento = (d) => String(d ?? '').replace(/[\s.-]/g, '').toUpperCase()

/**
 * Tarifa por persona de la clase elegida (D3), ya con la promoción activa (Sprint 3, HU25). El backend cobra la tarifa de
 * primera en primera clase y aplica el descuento; los totales del front deben usar esta función, no `vuelo.precio`.
 */
export const precioParaClase = (vuelo, clase) => precioEfectivo(vuelo, clase)

/** Cupos libres de una clase (D4). `undefined` si el vuelo resumido no los informa. */
export function cuposParaClase(vuelo, clase) {
  const valor = clase === 'primera' ? vuelo?.cupos_primera : vuelo?.cupos_economica
  return valor == null ? undefined : Math.max(Number(valor) || 0, 0)
}

export const GENEROS = [
  { value: 'femenino', label: 'Femenino' },
  { value: 'masculino', label: 'Masculino' },
  { value: 'otro', label: 'Otro' },
]

/** Datos obligatorios de cada viajero (RF06). */
export const VIAJERO_VACIO = Object.freeze({
  documento: '', nombres: '', apellidos: '', fecha_nacimiento: '', genero: '',
  telefono: '', correo: '', contacto_nombre: '', contacto_telefono: '',
})

/**
 * Copia al viajero los datos que la cuenta (GET /me) puede aportar. Solo sobrescribe los campos
 * que el perfil trae con valor; el documento se normaliza para cumplir la regla RF06 del formulario.
 */
export const datosViajeroDesdePerfil = (perfil, viajero = {}) => {
  if (!perfil) return viajero
  const contacto = [perfil.nombres, perfil.apellidos].filter(Boolean).join(' ').trim()
  const datos = {
    documento: normalizarDocumento(perfil.dni),
    nombres: perfil.nombres,
    apellidos: perfil.apellidos,
    fecha_nacimiento: perfil.fecha_nacimiento,
    genero: perfil.genero,
    correo: perfil.correo,
    telefono: perfil.telefono,
    contacto_nombre: contacto,
    contacto_telefono: perfil.telefono,
  }
  return Object.entries(datos).reduce((acc, [campo, valor]) => (
    valor === undefined || valor === null || valor === '' ? acc : { ...acc, [campo]: valor }
  ), { ...viajero })
}

const REQUIRED = 'Este campo es obligatorio.'
const text = (v) => String(v ?? '').trim()
const NAME_RE = /^[\p{L}][\p{L}\s'’.-]*$/u

/** Fecha local de hoy como YYYY-MM-DD (para el atributo `max` de <input type="date">). */
export function todayISO(now = new Date()) {
  const p = (n) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`
}

/** Edad cumplida (años) de alguien nacido en `ymd` (YYYY-MM-DD) en la fecha `refIso`. */
export function edadEn(ymd, refIso) {
  const [y, m, d] = String(ymd).split('-').map(Number)
  const ref = new Date(refIso)
  let edad = ref.getUTCFullYear() - y
  const antesDeCumple = ref.getUTCMonth() + 1 < m || (ref.getUTCMonth() + 1 === m && ref.getUTCDate() < d)
  if (antesDeCumple) edad -= 1
  return edad
}
export const esMayorDeEdad = (ymd, refIso) => edadEn(ymd, refIso) >= MAYORIA_EDAD

const phone = (v) => {
  const digits = text(v).replace(/\D/g, '')
  if (!text(v)) return REQUIRED
  if (!/^\+?[\d\s()-]+$/.test(text(v)) || digits.length < 7 || digits.length > 15) return 'Escribe un teléfono válido (7 a 15 dígitos).'
  return null
}

const campos = {
  documento: (v) => !text(v) ? REQUIRED : !/^[A-Za-z0-9-]{5,20}$/.test(text(v)) ? 'Entre 5 y 20 caracteres, solo letras y números.' : null,
  nombres: (v) => !text(v) ? REQUIRED : !NAME_RE.test(text(v)) || text(v).length > 60 ? 'Usa solo letras (máximo 60).' : null,
  apellidos: (v) => !text(v) ? REQUIRED : !NAME_RE.test(text(v)) || text(v).length > 60 ? 'Usa solo letras (máximo 60).' : null,
  fecha_nacimiento: (v, { hoy }) => !text(v) ? REQUIRED
    : !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v)) ? 'Fecha no válida.'
    : v > hoy ? 'La fecha de nacimiento no puede ser futura.'
    : v < '1900-01-01' ? 'Fecha no válida.' : null,
  genero: (v) => !text(v) ? 'Selecciona una opción.' : !GENEROS.some((g) => g.value === v) ? 'Selecciona una opción válida.' : null,
  telefono: phone,
  correo: (v) => !text(v) ? REQUIRED : !esCorreoValido(v) || text(v).length > 120 ? 'Escribe un correo válido.' : null,
  contacto_nombre: (v) => !text(v) ? REQUIRED : !NAME_RE.test(text(v)) || text(v).length > 80 ? 'Usa solo letras (máximo 80).' : null,
  contacto_telefono: phone,
}

/** Errores de UN viajero: { campo: mensaje } solo de los inválidos. */
export function validarViajero(viajero, { hoy = todayISO() } = {}) {
  const errors = {}
  for (const [campo, regla] of Object.entries(campos)) {
    const msg = regla(viajero?.[campo], { hoy })
    if (msg) errors[campo] = msg
  }
  return errors
}

/** Tiquetes que el cliente todavía puede sumar en un vuelo (RF05). */
export const cupoRestante = (tiquetesCliente = 0) => Math.max(MAX_TIQUETES_VUELO - Number(tiquetesCliente || 0), 0)

/**
 * Valida la lista de viajeros de UN vuelo.
 *  → { porViajero: [{campo: msg}, …], general: [mensajes], ok }
 *  Reglas: campos obligatorios (RF06) · sin documentos repetidos en el vuelo (RF09) ·
 *  al menos un mayor de 18 años en la fecha del vuelo, o el menor viajaría solo (RF18) · máximo 5 por vuelo (RF05).
 */
export function validarViajeros(viajeros, { salidaIso, tiquetesCliente = 0, cuposDisponibles = Infinity, hoy = todayISO() } = {}) {
  const porViajero = viajeros.map((v) => validarViajero(v, { hoy }))
  const general = []

  // Documentos repetidos: se marca cada repetición después de la primera
  const vistos = new Map()
  viajeros.forEach((v, i) => {
    // Igual que el backend (HU35): '1.034.567-890' y '1034567890' son el mismo documento.
    const doc = normalizarDocumento(v.documento)
    if (!doc) return
    if (vistos.has(doc)) {
      if (!porViajero[i].documento) porViajero[i].documento = 'Este documento ya está en la lista de viajeros de este vuelo.'
    } else vistos.set(doc, i)
  })

  const porCliente = cupoRestante(tiquetesCliente)
  const libres = Number.isFinite(cuposDisponibles) ? Math.max(0, cuposDisponibles) : Infinity
  const cupo = Math.min(porCliente, libres)
  if (viajeros.length > cupo) {
    if (cupo === 0) {
      general.push(libres === 0
        ? 'No hay cupos disponibles en la clase elegida para este vuelo.'
        : `Ya tienes ${MAX_TIQUETES_VUELO} tiquetes en este vuelo, que es el máximo por cliente.`)
    } else if (libres < porCliente) {
      general.push(`Solo quedan ${libres} ${libres === 1 ? 'cupo' : 'cupos'} en la clase elegida; ajusta el número de viajeros.`)
    } else {
      general.push(`En este vuelo puedes agregar como máximo ${cupo} ${cupo === 1 ? 'tiquete más' : 'tiquetes más'} (el límite es ${MAX_TIQUETES_VUELO} por cliente).`)
    }
  }

  // Un menor no puede ser el único viajero: debe ir con alguien mayor de edad en el mismo vuelo
  const conFecha = viajeros.filter((v, i) => !porViajero[i].fecha_nacimiento && text(v.fecha_nacimiento))
  if (conFecha.length === viajeros.length && viajeros.length > 0 && salidaIso) {
    const hayAdulto = viajeros.some((v) => esMayorDeEdad(v.fecha_nacimiento, salidaIso))
    if (!hayAdulto) general.push(`Un menor de edad no puede viajar solo: agrega al menos un viajero mayor de ${MAYORIA_EDAD} años en este vuelo.`)
  }

  const ok = general.length === 0 && porViajero.every((e) => Object.keys(e).length === 0)
  return { porViajero, general, ok }
}

// ---- Tiempos (reservas y cancelaciones) ----

/** ¿Se puede cancelar la compra? Hasta 1 hora antes de la salida (RF15). */
export const puedeCancelarCompra = (salidaIso, ahora = Date.now()) =>
  ahora <= Date.parse(salidaIso) - CANCELAR_COMPRA_ANTES_MIN * 60_000

/** Milisegundos que le quedan a una reserva (≤ 0 = vencida). */
export const msRestantesReserva = (expiraIso, ahora = Date.now()) => Date.parse(expiraIso) - ahora

/** Una reserva solo se puede cancelar o pagar dentro de sus 24 h de vigencia (RF04, RF16). */
export const reservaVigente = (expiraIso, ahora = Date.now()) => msRestantesReserva(expiraIso, ahora) > 0

// ---- Estados del historial ----
export const ESTADOS_COMPRA = {
  // Los del contrato de B1 también se aceptan: el adaptador puede conservarlos tal cual.
  pagada: { tone: 'success', label: 'Pagada', grupo: 'activas' },
  parcialmente_cancelada: { tone: 'warning', label: 'Parcialmente cancelada', grupo: 'activas' },
  confirmada: { tone: 'success', label: 'Confirmada', grupo: 'activas' },
  realizada: { tone: 'neutral', label: 'Realizada', grupo: 'realizadas' },
  cancelada: { tone: 'danger', label: 'Cancelada', grupo: 'canceladas' },
}
export const ESTADOS_RESERVA = {
  activa: { tone: 'success', label: 'Activa', grupo: 'activas' },
  comprada: { tone: 'success', label: 'Pagada', grupo: 'activas' },
  cancelada: { tone: 'danger', label: 'Cancelada', grupo: 'canceladas' },
  vencida: { tone: 'warning', label: 'Vencida', grupo: 'canceladas' },
}
