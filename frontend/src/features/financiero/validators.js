// Validaciones de la billetera simulada (SRS 3.2.6). Son espejo de las del backend (B1): este solo da respuesta inmediata.

export const TIPOS_TARJETA = [
  { value: 'credito', label: 'Crédito' },
  { value: 'debito', label: 'Débito' },
]
export const tipoLabel = (v) => TIPOS_TARJETA.find((t) => t.value === v)?.label ?? v

export const MARCAS_TARJETA = [
  { value: 'Visa', label: 'Visa' },
  { value: 'Mastercard', label: 'Mastercard' },
  { value: 'American Express', label: 'American Express' },
  { value: 'Discover', label: 'Discover' },
  { value: 'Otra', label: 'Otra' },
]

export const MONTO_MAX = 100_000_000
export const MONTOS_RAPIDOS = [50_000, 100_000, 200_000, 500_000]
export const TARJETA_VACIA = Object.freeze({ tipo: '', marca: '', ultimos4: '', titular: '', vencimiento: '' })

const REQUIRED = 'Este campo es obligatorio.'
const text = (v) => String(v ?? '').trim()
const NAME_RE = /^[\p{L}][\p{L}\s'’.-]*$/u

/** "1234 5678-9012" → "123456789012" */
export const soloDigitos = (v) => String(v ?? '').replace(/\D/g, '')

/**
 * Monto escrito por la persona ("1.500.000" o "1500000") → entero, o NaN.
 * Estricto: los puntos/comas solo agrupan miles (3 dígitos); "abc123" y "12.5" NO son montos.
 */
export const parseMonto = (v) => {
  const valor = text(v)
  if (!/^(?:\d+|\d{1,3}(?:[.,]\d{3})+)$/.test(valor)) return Number.NaN
  return Number(valor.replace(/[.,]/g, ''))
}

/** Recarga (RF02): debe ser > 0. No hay operacion de "establecer saldo". */
export function validarMonto(valor) {
  if (!text(valor)) return REQUIRED
  const n = parseMonto(valor)
  if (Number.isNaN(n)) return 'Escribe solo números.'
  if (n <= 0) return 'El monto debe ser mayor a 0.'
  if (n > MONTO_MAX) return 'El monto máximo por operación es $100.000.000.'
  return null
}

/** "MM/AA" (o "MMAA") vigente: el mes actual todavía es válido. */
export function vencimientoVigente(v, ahora = new Date()) {
  const m = /^(\d{2})\s*\/?\s*(\d{2})$/.exec(text(v))
  if (!m) return false
  const mes = Number(m[1])
  const anio = 2000 + Number(m[2])
  if (mes < 1 || mes > 12) return false
  return anio > ahora.getFullYear() || (anio === ahora.getFullYear() && mes >= ahora.getMonth() + 1)
}

const campos = {
  tipo: (v) => (!text(v) ? 'Selecciona una opción.' : TIPOS_TARJETA.some((t) => t.value === v) ? null : 'Selecciona una opción válida.'),
  marca: (v) => (!text(v) ? 'Selecciona una marca.' : MARCAS_TARJETA.some((m) => m.value === v) ? null : 'Selecciona una marca válida.'),
  ultimos4: (v) => {
    const val = text(v)
    if (!val) return REQUIRED
    if (!/^\d{4}$/.test(val)) return 'Ingresa exactamente 4 dígitos numéricos.'
    return null
  },
  titular: (v) => (!text(v) ? REQUIRED : !NAME_RE.test(text(v)) || text(v).length > 60 ? 'Usa solo letras (máximo 60).' : null),
  vencimiento: (v, ahora) => (!text(v) ? REQUIRED : !/^\d{2}\s*\/?\s*\d{2}$/.test(text(v)) ? 'Usa el formato MM/AA.' : !vencimientoVigente(v, ahora) ? 'La tarjeta está vencida o la fecha no es válida.' : null),
}

/**
 * { campo: mensaje } solo de los campos inválidos.
 */
export function validarTarjeta(values, ahora = new Date()) {
  const errors = {}
  for (const [campo, regla] of Object.entries(campos)) {
    const msg = regla(values[campo], ahora)
    if (msg) errors[campo] = msg
  }
  return errors
}

/** Normaliza a "MM/AA" para enviar al backend. */
export const normalizarVencimiento = (v) => {
  const d = soloDigitos(v)
  return `${d.slice(0, 2)}/${d.slice(2, 4)}`
}
