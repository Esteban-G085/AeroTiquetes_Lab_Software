// Reglas del formulario de noticias (HU11). Espejo de `NoticiaCrear`: título y contenido son
// obligatorios en la pantalla y `vigente_hasta` se envía como ISO con zona (no hora local suelta).

export const TITULO_MAX = 200     // NoticiaCrear.titulo
export const CONTENIDO_MAX = 10000 // Sprint 4: límite del contenido aumentado a 10000
export const DIAS_VIGENCIA = 8     // Vigencia máxima: publicada_en + 8 días

const text = (v) => String(v ?? '').trim()

/** "2026-12-01T10:00" (hora de Colombia, UTC-5 todo el año) → ISO UTC, o null si no es válida. */
export function isoColombia(valor) {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/.exec(text(valor))
  if (!m) return null
  const instant = Date.parse(`${m[1]}T${m[2]}:00-05:00`)
  return Number.isFinite(instant) ? new Date(instant).toISOString() : null
}

/** → { errores, payload }. Si hay errores, `payload` es null. */
export function validarNoticia(values = {}) {
  const errores = {}
  const titulo = text(values.titulo)
  const contenido = text(values.contenido)
  const imagen = text(values.imagenUrl)
  const idVuelo = text(values.idVuelo)
  const vigenteHasta = text(values.vigenteHasta)

  if (!titulo) errores.titulo = 'Escribe el título de la noticia.'
  else if (titulo.length > TITULO_MAX) errores.titulo = `Máximo ${TITULO_MAX} caracteres.`
  if (!contenido) errores.contenido = 'Escribe el contenido de la noticia.'
  else if (contenido.length > CONTENIDO_MAX) errores.contenido = `Máximo ${CONTENIDO_MAX} caracteres.`
  if (idVuelo && !/^\d+$/.test(idVuelo)) errores.id_vuelo = 'Escribe un número de vuelo válido.'
  if (imagen && imagen.length > 500) errores.imagen_url = 'Máximo 500 caracteres.'

  const vigenteIso = vigenteHasta ? isoColombia(vigenteHasta) : null
  if (vigenteHasta && !vigenteIso) errores.vigente_hasta = 'Escribe una fecha y hora válidas.'

  if (Object.keys(errores).length) return { errores, payload: null }
  return {
    errores,
    payload: {
      tipo: 'vuelo',
      titulo,
      contenido,
      imagen_url: imagen || null,
      id_vuelo: idVuelo ? Number(idVuelo) : null,
      vigente_hasta: vigenteIso, // null = el backend aplica 8 días (NoticiaCrear)
    },
  }
}

/** Valida un campo de vigencia contra una fecha de publicación dada.
 *  Devuelve el ISO válido o null si está fuera del rango [publicadaEn, publicadaEn + 8 días]. */
export function validarVigencia(vigenteHastaStr, publicadaEn) {
  if (!vigenteHastaStr) return { error: 'La vigencia es obligatoria al editar.' }
  const vigenteIso = isoColombia(vigenteHastaStr)
  if (!vigenteIso) return { error: 'Escribe una fecha y hora válidas.' }

  const publicada = new Date(publicadaEn)
  const maxima = new Date(publicada.getTime() + DIAS_VIGENCIA * 24 * 60 * 60 * 1000)
  const vigente = new Date(vigenteIso)

  if (vigente < publicada) {
    return { error: 'La vigencia no puede ser anterior a la fecha de publicación.' }
  }
  if (vigente > maxima) {
    return { error: `La vigencia no puede superar los ${DIAS_VIGENCIA} días después de la publicación.` }
  }
  return { valor: vigenteIso }
}

/** → { errores, payload } para editar una noticia existente.
 *  `tipo` y `vigente_hasta` son obligatorios al editar (contrato Sprint 4). */
export function validarEdicionNoticia(values = {}, publicadaEn) {
  const errores = {}
  const titulo = text(values.titulo)
  const contenido = text(values.contenido)
  const imagen = text(values.imagenUrl)
  const idVuelo = text(values.idVuelo)
  const tipo = text(values.tipo) || 'vuelo'
  const vigenteHasta = text(values.vigenteHasta)

  if (!tipo) errores.tipo = 'El tipo es obligatorio.'
  else if (tipo.length > TITULO_MAX) errores.tipo = `Máximo ${TITULO_MAX} caracteres.`
  if (titulo && titulo.length > TITULO_MAX) errores.titulo = `Máximo ${TITULO_MAX} caracteres.`
  if (contenido && contenido.length > CONTENIDO_MAX) errores.contenido = `Máximo ${CONTENIDO_MAX} caracteres.`
  if (idVuelo && !/^\d+$/.test(idVuelo)) errores.id_vuelo = 'Escribe un número de vuelo válido.'
  if (imagen && imagen.length > 500) errores.imagen_url = 'Máximo 500 caracteres.'

  let vigenteIso = null
  if (!vigenteHasta) {
    errores.vigente_hasta = 'La vigencia es obligatoria al editar.'
  } else {
    const resultado = validarVigencia(vigenteHasta, publicadaEn)
    if (resultado.error) errores.vigente_hasta = resultado.error
    else vigenteIso = resultado.valor
  }

  if (Object.keys(errores).length) return { errores, payload: null }
  return {
    errores,
    payload: {
      tipo,
      titulo: titulo || undefined,
      contenido: contenido || undefined,
      imagen_url: imagen || null,
      id_vuelo: idVuelo ? Number(idVuelo) : null,
      vigente_hasta: vigenteIso,
    },
  }
}
