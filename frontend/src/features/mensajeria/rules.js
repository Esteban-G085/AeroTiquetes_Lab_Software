// Reglas de la mensajería (SRS Noticias RF11–RF16, HU32/HU33). Muro asíncrono, no chat en tiempo real.
// Las longitudes son las que el front valida; el backend debe usar las mismas (CONTRATO_SPRINT3.md, pregunta 9).

export const ASUNTO_MIN = 5
export const ASUNTO_MAX = 120
export const CONTENIDO_MIN = 10
export const CONTENIDO_MAX = 1000
export const RESPUESTA_MIN = 5

const REQUIRED = 'Este campo es obligatorio.'
const text = (v) => String(v ?? '').trim()

/** { asunto?, contenido? } con los errores del formulario de un mensaje nuevo (HU32). */
export function validarMensaje({ asunto, contenido }) {
  const e = {}
  if (!text(asunto)) e.asunto = REQUIRED
  else if (text(asunto).length < ASUNTO_MIN) e.asunto = `Escribe al menos ${ASUNTO_MIN} caracteres.`
  else if (text(asunto).length > ASUNTO_MAX) e.asunto = `Máximo ${ASUNTO_MAX} caracteres.`
  if (!text(contenido)) e.contenido = REQUIRED
  else if (text(contenido).length < CONTENIDO_MIN) e.contenido = `Escribe al menos ${CONTENIDO_MIN} caracteres.`
  else if (text(contenido).length > CONTENIDO_MAX) e.contenido = `Máximo ${CONTENIDO_MAX} caracteres.`
  return e
}

/** Error de la respuesta del administrador (HU33, mínima). */
export function validarRespuesta(contenido) {
  const t = text(contenido)
  if (!t) return REQUIRED
  if (t.length < RESPUESTA_MIN) return `Escribe al menos ${RESPUESTA_MIN} caracteres.`
  if (t.length > CONTENIDO_MAX) return `Máximo ${CONTENIDO_MAX} caracteres.`
  return null
}

/** Nombre del administrador que respondió: acepta `administrador: { nombre }`, `administrador: 'Nombre'` o `nombre_administrador`. */
export function nombreAdministrador(respuesta) {
  const a = respuesta?.administrador
  return (typeof a === 'string' ? a : a?.nombre) ?? respuesta?.nombre_administrador ?? 'Administrador'
}

/** Fecha de la respuesta (`creada_en` o `respondida_en`). */
export const fechaRespuesta = (respuesta) => respuesta?.creada_en ?? respuesta?.respondida_en ?? null
