// Modelo puro de la cabina 3D (sin Three.js): traduce las sillas REALES del backend (`AsientoMapaOut`) a lo que dibuja la escena
// y a los textos de la tarjeta. Se separa de la escena para poder probarlo sin WebGL.
//
// Integración B1: el prototipo `index.html` usaba 120 sillas inventadas con estados `available|occupied|current`. Aquí la
// distribución sale de `fila`/`columna`/`clase` del backend (150 nacional o 250 internacional, columnas A–F) y los estados de
// `estado_visual` + `seleccionable`.
import { LETRAS, posicionDe } from '../rules'

/** Estados que dibuja la escena. `other`: libre pero de otra clase (se ve, no se elige). `chosen`: elegida sin confirmar. */
export const ESTADO_3D = Object.freeze({
  current: 'current', available: 'available', occupied: 'occupied', reserved: 'reserved', other: 'other', chosen: 'chosen',
})

export const ETIQUETA_ESTADO = Object.freeze({
  current: 'Tu asiento actual',
  available: 'Disponible',
  occupied: 'No disponible',
  reserved: 'Reservada',
  other: 'Otra clase',
  chosen: 'Elegida',
})

export const nombreClase = (clase) => (clase === 'primera' ? 'Primera clase' : 'Económica')

/** Estado visual de una silla para la escena. */
export function estadoDe(asiento, elegida = null) {
  if (asiento.estado_visual === 'mia') return ESTADO_3D.current
  if (asiento.estado_visual === 'no_disponible') return ESTADO_3D.occupied
  if (asiento.estado_visual === 'reservada') return ESTADO_3D.reserved
  if (elegida !== null && asiento.id === elegida) return ESTADO_3D.chosen
  return asiento.seleccionable === false ? ESTADO_3D.other : ESTADO_3D.available
}

/** Características reales de la silla (nada inventado): ubicación en la fila, clase y espacio extra. */
export function caracteristicas(asiento) {
  const { columna } = posicionDe(asiento)
  const lista = []
  lista.push(columna === 'A' || columna === 'F' ? 'Ventana' : columna === 'C' || columna === 'D' ? 'Pasillo' : 'Asiento central')
  if (asiento.espacio_extra) lista.push('Espacio extra para piernas')
  lista.push(nombreClase(asiento.clase))
  return lista
}

/** Texto de ayuda de la tarjeta según el estado y lo que permita el tiquete. */
export function notaDe(asiento, { estado, permitido = { puede: true }, claseTiquete = null, confirmada = false }) {
  if (confirmada) return `Elegiste la silla ${asiento.numero}. Confírmala para terminar.`
  if (estado === ESTADO_3D.current) return 'Esta es tu silla actual. Elige una en verde para cambiarla.'
  if (estado === ESTADO_3D.occupied) return 'Esta silla ya está ocupada. Elige una de las sillas en verde.'
  if (estado === ESTADO_3D.reserved) return 'Esta silla está retenida por una reserva sin pagar. Elige una de las sillas en verde.'
  if (estado === ESTADO_3D.other) {
    return claseTiquete
      ? `Esta silla es de ${nombreClase(asiento.clase).toLowerCase()} y tu tiquete es de ${nombreClase(claseTiquete).toLowerCase()}: solo puedes cambiar dentro de tu clase.`
      : 'Esta silla es de otra clase: solo puedes cambiar dentro de la clase de tu tiquete.'
  }
  if (!permitido.puede) return permitido.motivo ?? 'No puedes cambiar de silla en este momento.'
  return estado === ESTADO_3D.chosen ? 'Silla elegida. Puedes confirmarla o escoger otra.' : 'Disponible para elegir.'
}

/** ¿Se puede pulsar «confirmar» sobre esta silla? */
export const puedeElegir = (estado, permitido = { puede: true }) =>
  permitido.puede && (estado === ESTADO_3D.available || estado === ESTADO_3D.chosen)

/** Conteos de la leyenda. */
export function contar(asientos, elegida = null) {
  const c = { available: 0, occupied: 0, reserved: 0 }
  for (const a of asientos) {
    const e = estadoDe(a, elegida)
    if (e === ESTADO_3D.available || e === ESTADO_3D.chosen || e === ESTADO_3D.other) c.available += 1
    else if (e === ESTADO_3D.occupied) c.occupied += 1
    else if (e === ESTADO_3D.reserved) c.reserved += 1
  }
  return c
}

const PASO = { primera: 1.6, extra: 1.6, normal: 1.05, cocina: 2.3 }

/**
 * Distribución a lo largo del fuselaje: z de cada fila y largo del avión.
 *  → { filas: Map<fila, { z, clase, extra }>, zPrimera, zUltima, corte, z0, z1 }
 * `corte` es la z entre la última fila de primera y la primera de económica (cocina y línea dorada), o null si hay una sola clase.
 */
export function distribucion(asientos) {
  const porFila = new Map()
  for (const a of asientos) {
    const { fila } = posicionDe(a)
    const f = porFila.get(fila) ?? { clase: a.clase, extra: false }
    f.extra = f.extra || Boolean(a.espacio_extra)
    if (a.clase === 'primera') f.clase = 'primera'
    porFila.set(fila, f)
  }
  const numeros = [...porFila.keys()].sort((a, b) => a - b)
  const filas = new Map()
  let z = 0
  let anterior = null
  let corte = null
  numeros.forEach((n, i) => {
    const info = porFila.get(n)
    if (i > 0) {
      const cambioClase = anterior.clase === 'primera' && info.clase !== 'primera'
      z += cambioClase ? PASO.cocina : info.clase === 'primera' ? PASO.primera : info.extra ? PASO.extra : PASO.normal
      if (cambioClase) corte = z - PASO.cocina / 2
    }
    filas.set(n, { z, ...info })
    anterior = info
  })
  // Se centra el eje: la mitad de la cabina queda en z = 0
  const largo = z
  const desplazamiento = -largo / 2
  const out = new Map()
  for (const [n, v] of filas) out.set(n, { ...v, z: v.z + desplazamiento })
  const zPrimera = numeros.length ? out.get(numeros[0]).z : 0
  const zUltima = numeros.length ? out.get(numeros[numeros.length - 1]).z : 0
  return { filas: out, zPrimera, zUltima, corte: corte === null ? null : corte + desplazamiento, z0: zPrimera - 10.8, z1: zUltima + 9.8 }
}

/** Posición x (a lo ancho) de una columna A–F: 3 + pasillo + 3. */
export function posicionX(columna, { mitadPasillo = 0.36, ancho = 0.5, paso = 0.58 } = {}) {
  const li = Math.max(0, LETRAS.indexOf(columna))
  const lado = li < 3 ? -1 : 1
  const k = li < 3 ? 2 - li : li - 3 // 0 = junto al pasillo
  return lado * (mitadPasillo + ancho / 2 + 0.035 + k * paso)
}

/** ¿Hay WebGL? En jsdom (pruebas) no se intenta: el componente cae al mapa 2D. */
export function hayWebGL() {
  try {
    if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)) return false
    const c = document.createElement('canvas')
    return Boolean(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')))
  } catch {
    return false
  }
}
