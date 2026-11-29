import { porcentajeDescuento, precioEfectivo, tienePromocion } from './precio'

describe('precio con promoción (HU25)', () => {
  it('sin promoción el precio efectivo es la tarifa', () => {
    expect(precioEfectivo({ precio: 250000 })).toBe(250000)
    expect(precioEfectivo({ precio: 250000, precio_efectivo: 250000 })).toBe(250000)
    expect(tienePromocion({ precio: 250000, precio_efectivo: 250000 })).toBe(false)
    expect(porcentajeDescuento({ precio: 250000 })).toBe(0)
  })
  it('con promoción usa el precio efectivo y detecta el descuento', () => {
    const v = { precio: 200000, precio_efectivo: 150000 }
    expect(precioEfectivo(v)).toBe(150000)
    expect(tienePromocion(v)).toBe(true)
    expect(porcentajeDescuento(v)).toBe(25)
  })
  it('prefiere el porcentaje que envía el backend', () => {
    expect(porcentajeDescuento({ precio: 200000, precio_efectivo: 150000, promocion: { porcentaje: 25 } })).toBe(25)
    expect(porcentajeDescuento({ precio: 300000, precio_efectivo: 200000, promocion: { porcentaje: 33 } })).toBe(33)
  })
  it('un precio efectivo mayor o igual a la tarifa nunca se muestra como descuento', () => {
    expect(tienePromocion({ precio: 100, precio_efectivo: 120 })).toBe(false)
  })
})

describe('precio por clase (integración B1)', () => {
  const v = { precio: 200000, precio_primera: 500000, precio_efectivo: 150000, precio_primera_efectivo: 375000 }
  it('economica y primera usan su propia tarifa efectiva', () => {
    expect(precioEfectivo(v)).toBe(150000)
    expect(precioEfectivo(v, 'economica')).toBe(150000)
    expect(precioEfectivo(v, 'primera')).toBe(375000)
    expect(tienePromocion(v, 'primera')).toBe(true)
    expect(porcentajeDescuento(v, 'primera')).toBe(25)
  })
  it('sin tarifa de primera cae a la económica', () => {
    expect(precioEfectivo({ precio: 100, precio_efectivo: 80 }, 'primera')).toBe(80)
  })
})
