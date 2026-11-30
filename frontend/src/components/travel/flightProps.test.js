import { toFlightProps } from './flightProps'

const vuelo = {
  codigo: 'AT-204',
  origen: { ciudad: 'Bogotá', codigo: 'BOG' },
  destino: { ciudad: 'Medellín', codigo: 'MDE' },
  salida: '2027-03-12T13:15:00Z',
  llegada: '2027-03-12T14:30:00Z',
  duracion_min: 75,
  costo: 200000,
  costo_primera: 400000,
  costo_efectivo: 150000,
  costo_primera_efectivo: 300000,
  promocion: { porcentaje: 25 },
}

describe('toFlightProps (D3, HU25)', () => {
  it('muestra la tarifa efectiva de económica por defecto', () => {
    expect(toFlightProps(vuelo).precio).toBe(150000)
    expect(toFlightProps(vuelo).precioOriginal).toBe(200000)
  })

  it('muestra la tarifa efectiva y el precio base de la clase elegida', () => {
    expect(toFlightProps(vuelo, { clase: 'primera' }).precio).toBe(300000)
    expect(toFlightProps(vuelo, { clase: 'primera' }).precioOriginal).toBe(400000)
  })
})
