/**
 * Precio con promoción (Sprint 3, HU25). El backend entrega la tarifa base (`costo`, `costo_primera`) y la efectiva
 * con el descuento de la promoción activa (`costo_efectivo`, `costo_primera_efectivo`, `promocion`). El front solo
 * MUESTRA: nunca calcula lo que se cobra. Sin promoción, el efectivo es igual a la tarifa base.
 *
 * Se conservan como fallback los alias del contrato previo (`precio`, `precio_*`) que usan algunos adaptadores
 * y fixtures. Integración Sprint 3 (B1): el backend cobra tarifa distinta por clase (D3), así que estas funciones
 * aceptan la `clase` (`'economica'` por defecto, `'primera'`).
 */
const esPrimera = (clase) => clase === 'primera'

/** Tarifa base (sin descuento) de la clase. */
export const precioBase = (v, clase) =>
  Number(esPrimera(clase)
    ? (v?.costo_primera ?? v?.precio_primera ?? v?.costo ?? v?.precio ?? 0)
    : (v?.costo ?? v?.precio ?? 0))

/**
 * Tarifa que se cobra por persona en la clase: con promoción si la hay.
 * Si no hay tarifa de primera, se usa la BASE de primera —nunca la efectiva de económica—.
 */
export const precioEfectivo = (v, clase) =>
  Number(esPrimera(clase)
    ? (v?.costo_primera_efectivo ?? v?.precio_primera_efectivo ?? precioBase(v, 'primera'))
    : (v?.costo_efectivo ?? v?.precio_efectivo ?? precioBase(v)))

/** ¿Hay un descuento real que mostrar? (precio efectivo menor que la tarifa base de la clase) */
export const tienePromocion = (v, clase) => {
  const base = precioBase(v, clase)
  return base > 0 && precioEfectivo(v, clase) < base
}

/** Porcentaje de descuento: el de la promoción si el backend lo envía; si no, el que resulta de los dos precios. */
export function porcentajeDescuento(v, clase) {
  if (!tienePromocion(v, clase)) return 0
  const p = v.promocion?.porcentaje ?? v.promocion_porcentaje
  return Number.isFinite(Number(p)) && Number(p) > 0
    ? Number(p)
    : Math.round((1 - precioEfectivo(v, clase) / precioBase(v, clase)) * 100)
}
