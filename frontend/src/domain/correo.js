// Única definición de "correo válido" del front: espejo de `EmailStr` (Pydantic) en el backend.
// Usarla tanto en usuarios como en compra evita que un correo pase en un formulario y falle en otro.

const LOCAL = /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/
const DOMINIO = /^(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/
const TLD = /^[A-Za-z]{2,63}$/

/** `EmailStr`: una @, dominio con al menos un punto, TLD alfabético, sin espacios ni puntos repetidos. */
export function esCorreoValido(valor) {
  const correo = String(valor ?? '').trim()
  if (!correo || correo.length > 254 || /\s/.test(correo)) return false
  const partes = correo.split('@')
  if (partes.length !== 2) return false
  const [local, dominio] = partes
  if (!local || local.length > 64 || !LOCAL.test(local)) return false
  if (!DOMINIO.test(dominio)) return false
  return TLD.test(dominio.slice(dominio.lastIndexOf('.') + 1))
}
