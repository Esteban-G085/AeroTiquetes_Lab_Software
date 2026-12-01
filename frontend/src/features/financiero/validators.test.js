import {
  parseMonto, validarMonto, validarTarjeta, vencimientoVigente, normalizarVencimiento, validarLuhn,
} from './validators'

const AHORA = new Date('2026-11-06T12:00:00')
const tarjeta = (extra = {}) => ({ tipo: 'credito', numero: '4111 1111 1111 1111', titular: 'María José Gómez', vencimiento: '12/29', codigo: '123', ...extra })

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

describe('tarjetas (SRS 3.2.6 RF04–RF08)', () => {
  it('una tarjeta completa es válida', () => {
    expect(validarTarjeta(tarjeta(), AHORA)).toEqual({})
  })
  it('exige todos los campos al crear', () => {
    expect(Object.keys(validarTarjeta({ tipo: '', numero: '', titular: '', vencimiento: '', codigo: '' }, AHORA))).toHaveLength(5)
  })
  it('al editar no exige número ni CVV, pero los valida si se escriben', () => {
    const guardada = tarjeta({ numero: '1234', codigo: '' })
    expect(validarTarjeta(guardada, AHORA, { edicion: true })).toEqual({})
    expect(validarTarjeta(guardada, AHORA).numero).toBeTruthy()
    expect(validarTarjeta({ ...guardada, numero: '4111111111111234' }, AHORA, { edicion: true }).numero).toMatch(/Luhn/)
    expect(validarTarjeta({ ...guardada, codigo: '12' }, AHORA, { edicion: true }).codigo).toBeTruthy()
  })
  it('valida número (13–19 dígitos), código (3–4) y tipo', () => {
    const e = validarTarjeta(tarjeta({ numero: '1234', codigo: '12', tipo: 'otra' }), AHORA)
    expect(e.numero).toBeTruthy()
    expect(e.codigo).toBeTruthy()
    expect(e.tipo).toBeTruthy()
  })
  it('el número debe pasar la verificación de Luhn', () => {
    expect(validarLuhn('4111 1111 1111 1111')).toBe(true)
    expect(validarLuhn('5500000000000004')).toBe(true)
    expect(validarLuhn('4111111111111234')).toBe(false)
    expect(validarLuhn('1234')).toBe(false)
    expect(validarTarjeta(tarjeta({ numero: '4111111111111234' }), AHORA).numero).toMatch(/Luhn/)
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
