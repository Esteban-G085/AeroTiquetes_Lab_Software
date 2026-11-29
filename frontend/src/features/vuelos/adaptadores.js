// Adaptadores del backend a la forma de las pantallas del administrador de Sprint 3. Viven aparte de `api.js` para que
// las pruebas puedan simular la API sin perder estas funciones puras.

/**
 * Vuelo del backend (`VueloOut`) → forma de las pantallas del administrador de Sprint 3 (FlightCard, promoción, afectados).
 * Integración B1: F1 construyó esas pantallas con `origen.ciudad`, `precio`, `salida`; el backend entrega `origen.nombre`,
 * `costo`, `salida_utc` y los precios ya con descuento (`costo_efectivo`, `costo_primera_efectivo`, `promocion`).
 */
export function adaptarVueloAdmin(v) {
  if (!v) return v
  const ciudad = (c) => ({ ciudad: c?.nombre ?? c?.ciudad, codigo: c?.codigo })
  return {
    ...v,
    origen: ciudad(v.origen),
    destino: ciudad(v.destino),
    salida: v.salida_utc ?? v.salida,
    llegada: v.llegada_utc ?? v.llegada,
    salida_zona: v.origen?.zona_horaria ?? v.salida_zona,
    llegada_zona: v.destino?.zona_horaria ?? v.llegada_zona,
    precio: v.costo ?? v.precio ?? 0,
    precio_primera: v.costo_primera ?? v.precio_primera ?? v.costo ?? 0,
    precio_efectivo: v.costo_efectivo ?? v.precio_efectivo ?? v.costo ?? 0,
    precio_primera_efectivo: v.costo_primera_efectivo ?? v.precio_primera_efectivo,
    moneda: v.moneda ?? 'COP',
  }
}

/** `AlternativaOut` → forma de la pantalla de reubicación (ciudad, salida, salida_zona). */
export function adaptarAlternativa(a) {
  return {
    ...a,
    origen: { ciudad: a.origen?.nombre, codigo: a.origen?.codigo },
    destino: { ciudad: a.destino?.nombre, codigo: a.destino?.codigo },
    salida: a.salida_utc,
    salida_zona: a.origen?.zona_horaria,
  }
}
