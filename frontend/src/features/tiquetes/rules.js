// Reglas del tiquete, el check-in y las sillas (SRS 3.2.7, HU34–HU38). Espejo de las del backend (B1): el backend es la autoridad.

export const VENTANA_ABRE_H = 24      // el check-in se habilita 24 h antes de `vuelo.salida`…
export const VENTANA_CIERRA_MIN = 60  // …y se cierra 1 h antes
export const CAMBIOS_SILLA_MAX = 1    // un solo cambio por tiquete, antes del check-in (D4)

const CODIGO_MIN = 4                  // RapidoIn del backend
const CODIGO_MAX = 20
const DOCUMENTO_MIN = 3
const DOCUMENTO_MAX = 40

/** Igual que el backend (HU35): el código ignora espacios; el documento ignora espacios, puntos y guiones. */
export const normalizarRapido = ({ codigo_reserva, documento }) => ({
  codigo_reserva: String(codigo_reserva ?? '').replace(/\s/g, '').toUpperCase(),
  documento: String(documento ?? '').replace(/[\s.-]/g, '').toUpperCase(),
})

/** Credenciales del check-in rápido: ambas obligatorias y con las longitudes de RapidoIn. */
export function validarRapido(values = {}) {
  const errores = {}
  const codigo = String(values.codigo_reserva ?? '').trim()
  const documento = String(values.documento ?? '').trim()
  if (!codigo) errores.codigo_reserva = 'Escribe tu código de reserva.'
  else if (codigo.length < CODIGO_MIN || codigo.length > CODIGO_MAX) {
    errores.codigo_reserva = `El código debe tener entre ${CODIGO_MIN} y ${CODIGO_MAX} caracteres.`
  }
  if (!documento) errores.documento = 'Escribe el documento del viajero.'
  else if (documento.length < DOCUMENTO_MIN || documento.length > DOCUMENTO_MAX) {
    errores.documento = `El documento debe tener entre ${DOCUMENTO_MIN} y ${DOCUMENTO_MAX} caracteres.`
  }
  return errores
}

/** Columnas del avión: 3 + pasillo + 3 (A–C | D–F). Las sillas son texto, p. ej. `12A` (fila 12, columna A). */
export const LETRAS = Object.freeze(['A', 'B', 'C', 'D', 'E', 'F'])
export const COLUMNAS = LETRAS.length
/** Posición de la silla: `fila`/`columna` si el backend las trae; si no, se sacan del número (`12A`). */
export function posicionDe(a) {
  const m = /^(\d+)([A-Z])$/.exec(String(a?.numero ?? ''))
  return { fila: Number(a?.fila ?? m?.[1] ?? 0), columna: String(a?.columna ?? m?.[2] ?? '') }
}

/** Silla actual de un tiquete (`numero_silla`; `silla` por compatibilidad con Sprint 2). */
export const sillaDe = (t) => t?.numero_silla ?? t?.silla ?? null

/** Estados de un tiquete (D2): `comprado` sigue siendo el estado aunque ya tenga check-in. */
export const ESTADOS_TIQUETE = {
  comprado: { label: 'Pago confirmado', tone: 'success' },
  reservado: { label: 'Reserva sin pagar', tone: 'warning' },
  cancelado: { label: 'Cancelado', tone: 'danger' },
}
export const estadoTiquete = (e) => ESTADOS_TIQUETE[e] ?? { label: e, tone: 'neutral' }

/** El pasabordo está vigente si existe y no fue anulado (D10: se anula al reubicar o cancelar). */
export const pasabordoVigente = (t) => Boolean(t?.pasabordo) && !t.pasabordo.anulado_en && t.pasabordo.estado !== 'anulado'
export const pasabordoAnulado = (t) => Boolean(t?.pasabordo) && !pasabordoVigente(t)

/**
 * Ventana de check-in de un vuelo.
 *  → { estado: 'antes' | 'abierta' | 'cerrada' | 'desconocida', abre, cierra }   (ms desde epoch)
 * 'desconocida' evita que una fecha de salida inválida se confunda con «el check-in ya cerró».
 */
export function ventanaCheckin(salidaIso, ahora = Date.now()) {
  const salida = Date.parse(salidaIso)
  if (!Number.isFinite(salida)) return { estado: 'desconocida', abre: null, cierra: null }
  const abre = salida - VENTANA_ABRE_H * 3_600_000
  const cierra = salida - VENTANA_CIERRA_MIN * 60_000
  return { estado: ahora < abre ? 'antes' : ahora <= cierra ? 'abierta' : 'cerrada', abre, cierra }
}

const vueloCancelado = (t) => t.estado === 'cancelado' || t.vuelo?.estado === 'cancelado'

/**
 * ¿Puede este tiquete hacer check-in ahora? (HU34: solo `comprado`, desde 24 h hasta 1 h antes de la salida)
 *  → { puede, hecho, motivo, ventana }
 */
export function evaluarCheckin(t, ahora = Date.now()) {
  const ventana = ventanaCheckin(t?.vuelo?.salida, ahora)
  if (t?.checkin_en) return { puede: false, hecho: true, motivo: null, ventana }
  if (ventana.estado === 'desconocida') {
    return { puede: false, hecho: false, ventana, motivo: 'No pudimos leer la fecha de salida de este vuelo. Intenta de nuevo más tarde.' }
  }
  if (vueloCancelado(t)) {
    return { puede: false, hecho: false, ventana, motivo: t.decision_cancelacion === 'pendiente'
      ? 'El vuelo fue cancelado. La aerolínea está gestionando tu reubicación o reintegro.' : 'Este tiquete está cancelado.' }
  }
  if (t.estado !== 'comprado') return { puede: false, hecho: false, ventana, motivo: 'Este tiquete es de una reserva sin pagar: el check-in solo está disponible para tiquetes comprados.' }
  if (ventana.estado === 'antes') return { puede: false, hecho: false, ventana, motivo: 'El check-in todavía no está habilitado para este vuelo.' }
  if (ventana.estado === 'cerrada') return { puede: false, hecho: false, ventana, motivo: 'El check-in ya cerró: se cierra 1 hora antes de la salida.' }
  return { puede: true, hecho: false, motivo: null, ventana }
}

/**
 * ¿Puede cambiar de silla? (HU37: un único cambio por tiquete y solo antes del check-in; D3, D4)
 *  → { puede, motivo }
 */
export function evaluarCambioSilla(t, ahora = Date.now()) {
  if (t.checkin_en) return { puede: false, motivo: 'Ya hiciste el check-in: tu silla quedó bloqueada.' }
  if (vueloCancelado(t)) return { puede: false, motivo: 'Este tiquete está cancelado.' }
  if (Number(t.cambios_silla) >= CAMBIOS_SILLA_MAX) return { puede: false, motivo: 'Ya usaste tu único cambio de silla en este tiquete.' }
  if (Date.parse(t.vuelo.salida) <= ahora) return { puede: false, motivo: 'El vuelo ya salió.' }
  return { puede: true, motivo: null }
}

/** Agrupa las sillas por clase y por fila (A–F): { primera: [[a…], …], economica: [[…]] }. Cada fila va ordenada por columna. */
export function agruparAsientos(asientos) {
  const out = { primera: [], economica: [] }
  for (const clase of ['primera', 'economica']) {
    const filas = new Map()
    for (const a of asientos.filter((s) => s.clase === clase)) {
      const { fila } = posicionDe(a)
      if (!filas.has(fila)) filas.set(fila, [])
      filas.get(fila).push(a)
    }
    out[clase] = [...filas.entries()]
      .sort(([x], [y]) => x - y)
      .map(([, lista]) => lista.sort((a, b) => LETRAS.indexOf(posicionDe(a).columna) - LETRAS.indexOf(posicionDe(b).columna)))
  }
  return out
}

/** Rango legible de una clase, p. ej. «sillas 1A a 5A» (por fila y columna). */
export function rangoDe(asientos) {
  if (!asientos.length) return ''
  const orden = [...asientos].sort((a, b) => {
    const [pa, pb] = [posicionDe(a), posicionDe(b)]
    return pa.fila - pb.fila || LETRAS.indexOf(pa.columna) - LETRAS.indexOf(pb.columna)
  })
  return `sillas ${orden[0].numero} a ${orden[orden.length - 1].numero}`
}

export const ESTADOS_VISUALES = {
  disponible: 'Disponible',
  no_disponible: 'No disponible',
  reservada: 'Reservada',
  mia: 'La mía',
}

/** Algunas respuestas traen el tiquete directo y otras dentro de `{ tiquete }` (CheckInOut). */
export function tiqueteDe(data) {
  const t = data?.tiquete ?? data
  const v = t?.vuelo
  if (!v || v.salida !== undefined) return t
  // El backend manda `salida_utc`/`llegada_utc` y la zona dentro de cada ciudad; las pantallas usan `salida`, `llegada` y `*_zona`.
  return {
    ...t,
    vuelo: {
      ...v,
      origen: { ...v.origen, ciudad: v.origen?.ciudad ?? v.origen?.nombre },
      destino: { ...v.destino, ciudad: v.destino?.ciudad ?? v.destino?.nombre },
      salida: v.salida_utc,
      llegada: v.llegada_utc,
      salida_zona: v.origen?.zona_horaria,
      llegada_zona: v.destino?.zona_horaria,
    },
  }
}

export const claseLabel = (c) => (c === 'primera' ? 'Primera clase' : 'Económica')
