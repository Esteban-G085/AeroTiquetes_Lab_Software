// Adaptadores del backend a la forma que consumen las pantallas de recomendaciones y el chatbot.
// El backend entrega `origen.nombre` / `salida_utc` / `costo`; FlightCard y las pantallas usan
// `origen.ciudad` / `salida` / `precio`. Se mantienen aparte de `api.js` para que las pruebas
// puedan simular la API sin perder esta normalización.

/** VueloOut del backend → vuelo con la forma de FlightCard. */
export function adaptarVueloRecomendacion(v) {
  if (!v) return v
  const ciudad = (c) => ({ ciudad: c?.nombre ?? c?.ciudad ?? '', codigo: c?.codigo ?? '' })
  return {
    ...v,
    origen: ciudad(v.origen),
    destino: ciudad(v.destino),
    salida: v.salida_utc ?? v.salida,
    llegada: v.llegada_utc ?? v.llegada,
    salida_zona: v.origen?.zona_horaria ?? v.salida_zona,
    llegada_zona: v.destino?.zona_horaria ?? v.llegada_zona,
    precio: v.precio_efectivo ?? v.costo_efectivo ?? v.costo ?? 0,
    promocion: v.promocion ?? null,
  }
}

/** Item de GET /recomendaciones → `{ ...item, vuelo }` con el vuelo adaptado. */
export function adaptarRecomendacion(item) {
  return { ...item, vuelo: adaptarVueloRecomendacion(item?.vuelo) }
}
