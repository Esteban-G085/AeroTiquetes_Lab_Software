import { adaptarRecomendacion, adaptarVueloRecomendacion } from './adaptadores'

const VUELO = {
  id: 7, codigo: 'AT-0007', tipo: 'nacional', estado: 'programado',
  origen: { codigo: 'BOG', nombre: 'Bogotá', zona_horaria: 'America/Bogota' },
  destino: { codigo: 'MDE', nombre: 'Medellín', zona_horaria: 'America/Bogota' },
  salida_utc: '2027-03-12T13:00:00Z', llegada_utc: '2027-03-12T14:00:00Z', duracion_min: 60,
  costo: 300000, costo_efectivo: 240000, precio_efectivo: 240000, promocion: { porcentaje: 20 },
  tiquetes_vendidos: 2,
}

describe('adaptadores de recomendaciones', () => {
  it('pasa el VueloOut del backend a la forma de FlightCard (ciudades, horas, precio)', () => {
    const v = adaptarVueloRecomendacion(VUELO)
    expect(v.origen).toEqual({ ciudad: 'Bogotá', codigo: 'BOG' })
    expect(v.destino).toEqual({ ciudad: 'Medellín', codigo: 'MDE' })
    expect(v).toMatchObject({
      salida: VUELO.salida_utc, llegada: VUELO.llegada_utc,
      salida_zona: 'America/Bogota', llegada_zona: 'America/Bogota',
      precio: 240000, promocion: { porcentaje: 20 },
    })
  })

  it('prefiere precio_efectivo, luego costo_efectivo y por último costo', () => {
    expect(adaptarVueloRecomendacion({ ...VUELO, precio_efectivo: undefined }).precio).toBe(240000)
    expect(adaptarVueloRecomendacion({ ...VUELO, precio_efectivo: undefined, costo_efectivo: undefined }).precio).toBe(300000)
  })

  it('tolera un vuelo incompleto sin romper la tarjeta', () => {
    expect(adaptarVueloRecomendacion({ id: 1, codigo: 'AT-1' })).toMatchObject({
      origen: { ciudad: '', codigo: '' }, destino: { ciudad: '', codigo: '' }, precio: 0, promocion: null,
    })
    expect(adaptarVueloRecomendacion(null)).toBeNull()
  })

  it('conserva los datos de la recomendación y adapta su vuelo', () => {
    const r = adaptarRecomendacion({ vuelo: VUELO, puntaje: 0.625, compras: 1, busquedas: 1, motivo: 'Por tus compras y búsquedas' })
    expect(r).toMatchObject({ puntaje: 0.625, compras: 1, busquedas: 1, motivo: 'Por tus compras y búsquedas' })
    expect(r.vuelo.origen.ciudad).toBe('Bogotá')
  })
})
