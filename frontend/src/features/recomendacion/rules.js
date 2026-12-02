// Reglas de negocio del módulo Recomendación y Chatbot (Sprint 4, HU43-HU46).
// El backend es la autoridad; estas reglas son espejo para validar de inmediato en el front.

export const LIMITE_RECOMENDACIONES_MIN = 1
export const LIMITE_RECOMENDACIONES_MAX = 12
export const LIMITE_RECOMENDACIONES_DEFECTO = 6

export const MENSAJE_CHATBOT_MIN = 1
export const MENSAJE_CHATBOT_MAX = 500
export const HISTORIAL_CHATBOT_MAX = 20

export const TIPOS_RECOMENDACION = Object.freeze({
  PERSONALIZADA: 'personalizada',
  POPULARES: 'populares',
})

/** Valida el parámetro `limite` de GET /recomendaciones. → número o null si inválido. */
export function validarLimite(limite) {
  const n = Number(limite ?? LIMITE_RECOMENDACIONES_DEFECTO)
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < LIMITE_RECOMENDACIONES_MIN || n > LIMITE_RECOMENDACIONES_MAX) return null
  return n
}

/** Valida el cuerpo de POST /chatbot/mensajes. → { errores, payload } */
export function validarMensajeChatbot(valores = {}) {
  const errores = {}
  const mensaje = String(valores.mensaje ?? '').trim()
  if (!mensaje) errores.mensaje = 'Escribe un mensaje.'
  else if (mensaje.length > MENSAJE_CHATBOT_MAX) errores.mensaje = `Máximo ${MENSAJE_CHATBOT_MAX} caracteres.`

  let historial = []
  if (valores.historial != null) {
    if (!Array.isArray(valores.historial)) {
      errores.historial = 'El historial debe ser una lista.'
    } else if (valores.historial.length > HISTORIAL_CHATBOT_MAX) {
      errores.historial = `Máximo ${HISTORIAL_CHATBOT_MAX} turnos.`
    } else {
      historial = valores.historial
        .filter((t) => t && t.rol && t.texto != null)
        .map((t) => ({ rol: t.rol, texto: String(t.texto).trim() }))
        .slice(0, HISTORIAL_CHATBOT_MAX)
    }
  }

  if (Object.keys(errores).length) return { errores, payload: null }
  return { errores, payload: { mensaje, historial } }
}

/** Etiqueta de visualización para el tipo de recomendación. */
export function etiquetaRecomendacion(tipo) {
  return tipo === TIPOS_RECOMENDACION.POPULARES ? 'Rutas populares' : 'Recomendados para ti'
}

/** ¿Es una recomendación personalizada (tiene historial útil del cliente)? */
export function esPersonalizada(tipo) {
  return tipo === TIPOS_RECOMENDACION.PERSONALIZADA
}
