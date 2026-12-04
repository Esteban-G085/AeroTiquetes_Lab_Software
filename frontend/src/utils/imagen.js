/** Reglas compartidas de imagenes subidas desde el navegador (perfil y noticias). */

export const IMAGE_MAX_BYTES = 2 * 1024 * 1024 // JPG/PNG <= 2 MB
export const IMAGE_TYPES = ['image/jpeg', 'image/png']

/** La imagen es opcional: sin archivo no hay error. */
export function validateImagen(file) {
  if (!file) return null
  if (!IMAGE_TYPES.includes(file.type)) return 'La imagen debe ser JPG o PNG.'
  if (file.size > IMAGE_MAX_BYTES) return 'La imagen no puede pesar más de 2 MB.'
  return null
}
