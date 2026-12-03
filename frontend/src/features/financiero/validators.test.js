import {
  parseMonto, validarMonto, validarTarjeta, vencimientoVigente, normalizarVencimiento,
} from './validators'

const AHORA = new Date('2026-11-06T12:00:00')
const tarjeta = (extra = {}) => ({ tipo: 'credito', marca: 'Visa', ultimos4: '1111', titular: 'María José Gómez', vencimiento: '12/29', ...extra })

describe('montos de la billetera', () => {
  it('interpreta montos escritos con puntos y rechaza basura', () => {
    expect(parseMonto('1.500.000')).toBe(1500000)
    expect(parseMonto('1,500,000')).toBe(1500000)
    expect(parseMonto('1500000')).toBe(1500000)
    expect(Number.isNaN(parseMonto('abc'))).toBe(true)
    expect(Number.isNaN(parseMonto('abc123'))).toBe(true)
    expect(Number.isNaN(parseMonto('12.5'))).toBe(true)
    expect(Number.isNaN(parseMonto('-100'))).toBe(true)
    expect(validarMonto('abc123')).toMatch(/solo números/)
  })
  it('recargar exige un monto mayor a 0 (no se puede fijar el saldo en 0)', () => {
    expect(validarMonto('')).toMatch(/obligatorio/)
    expect(validarMonto('0')).toMatch(/mayor a 0/)
    expect(validarMonto('50000')).toBeNull()
  })
  it('limita el monto por operación', () => {
    expect(validarMonto('100000001')).toMatch(/máximo/)
  })
})

describe('tarjetas de demostración (solo últimos 4 dígitos)', () => {
  it('una tarjeta completa es válida', () => {
    expect(validarTarjeta(tarjeta(), AHORA)).toEqual({})
  })
  it('exige todos los campos al crear', () => {
    expect(Object.keys(validarTarjeta({ tipo: '', marca: '', ultimos4: '', titular: '', vencimiento: '' }, AHORA))).toHaveLength(5)
  })
  it('rechaza menos de 4 dígitos, más de 4 dígitos y letras en ultimos4', () => {
    expect(validarTarjeta(tarjeta({ ultimos4: '123' }), AHORA).ultimos4).toBeTruthy()
    expect(validarTarjeta(tarjeta({ ultimos4: '12345' }), AHORA).ultimos4).toBeTruthy()
    expect(validarTarjeta(tarjeta({ ultimos4: '12ab' }), AHORA).ultimos4).toBeTruthy()
    expect(validarTarjeta(tarjeta({ ultimos4: 'abcd' }), AHORA).ultimos4).toBeTruthy()
  })
  it('valida tipo y marca permitidos', () => {
    const e = validarTarjeta(tarjeta({ tipo: 'otra', marca: 'Diners' }), AHORA)
    expect(e.tipo).toBeTruthy()
    expect(e.marca).toBeTruthy()
  })
  it('el mes de vencimiento actual todavía es válido; uno anterior no', () => {
    expect(vencimientoVigente('11/26', AHORA)).toBe(true)
    expect(vencimientoVigente('10/26', AHORA)).toBe(false)
    expect(vencimientoVigente('13/30', AHORA)).toBe(false)
    expect(vencimientoVigente('1230', AHORA)).toBe(true)
  })
  it('normaliza el vencimiento a MM/AA', () => {
    expect(normalizarVencimiento('1229')).toBe('12/29')
    expect(normalizarVencimiento('12 / 29')).toBe('12/29')
  })
})
