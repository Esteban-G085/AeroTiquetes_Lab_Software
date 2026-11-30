// Reglas de la mensajería (SRS Noticias RF11–RF16, HU32/HU33). Chat asíncrono con motivos predefinidos.
// Las longitudes y los motivos coinciden con el backend (CONTRATO_SPRINT3.md §6).

export const ASUNTO_MIN = 5
export const ASUNTO_MAX = 120
export const CONTENIDO_MIN = 10
export const CONTENIDO_MAX = 1000
export const RESPUESTA_MIN = 5
export const ENTRADA_MIN = 1

export const MOTIVOS = Object.freeze([
  { value: 'consulta', label: 'Consulta general', icon: 'chat' },
  { value: 'soporte_tecnico', label: 'Soporte técnico', icon: 'wrench' },
  { value: 'queja', label: 'Queja', icon: 'alert' },
  { value: 'sugerencia', label: 'Sugerencia', icon: 'star' },
  { value: 'facturacion', label: 'Facturación y pagos', icon: 'card' },
  { value: 'cancelacion', label: 'Cancelación o cambio', icon: 'plane' },
  { value: 'equipaje', label: 'Equipaje', icon: 'bag' },
  { value: 'otro', label: 'Otro', icon: 'dots' },
])

export const MOTIVO_LABEL = Object.fromEntries(MOTIVOS.map((m) => [m.value, m.label]))
export const ESTADOS = Object.freeze([
  { value: 'abierto', label: 'Abierto' },
  { value: 'cerrado', label: 'Cerrado' },
])

const REQUIRED = 'Este campo es obligatorio.'
const text = (v) => String(v ?? '').trim()
export const motivoLabel = (motivo) => MOTIVO_LABEL[motivo] ?? 'Otro'
export const puedeEscribir = (estado) => estado !== 'cerrado'
export const estadoTone = (estado) => (estado === 'cerrado' ? 'neutral' : 'success')

/** Errores del formulario para abrir un chat (HU32). */
export function validarMensaje({ motivo, asunto, contenido }) {
  const e = {}
  if (!text(motivo) || !(motivo in MOTIVO_LABEL)) e.motivo = REQUIRED
  if (!text(asunto)) e.asunto = REQUIRED
  else if (text(asunto).length < ASUNTO_MIN) e.asunto = `Escribe al menos ${ASUNTO_MIN} caracteres.`
  else if (text(asunto).length > ASUNTO_MAX) e.asunto = `Máximo ${ASUNTO_MAX} caracteres.`
  if (!text(contenido)) e.contenido = REQUIRED
  else if (text(contenido).length < CONTENIDO_MIN) e.contenido = `Escribe al menos ${CONTENIDO_MIN} caracteres.`
  else if (text(contenido).length > CONTENIDO_MAX) e.contenido = `Máximo ${CONTENIDO_MAX} caracteres.`
  return e
}

/** Una entrada nueva del hilo admite respuestas cortas (1–1000 caracteres). */
export function validarEntrada(contenido) {
  const t = text(contenido)
  if (!t) return REQUIRED
  if (t.length > CONTENIDO_MAX) return `Máximo ${CONTENIDO_MAX} caracteres.`
  return null
}

/** Contrato heredado (`/respuesta`), que sigue exigiendo 5 caracteres. */
export function validarRespuesta(contenido) {
  const t = text(contenido)
  if (!t) return REQUIRED
  if (t.length < RESPUESTA_MIN) return `Escribe al menos ${RESPUESTA_MIN} caracteres.`
  if (t.length > CONTENIDO_MAX) return `Máximo ${CONTENIDO_MAX} caracteres.`
  return null
}

/** Nombre del administrador que respondió (acepta varias formas del contrato). */
export function nombreAdministrador(entrada) {
  const a = entrada?.administrador
  return (typeof a === 'string' ? a : a?.nombre) ?? entrada?.nombre_administrador ?? 'Administrador'
}

/** Fecha de una entrada (`creada_en` o `respondida_en`). */
export const fechaRespuesta = (entrada) => entrada?.creada_en ?? entrada?.respondida_en ?? null
