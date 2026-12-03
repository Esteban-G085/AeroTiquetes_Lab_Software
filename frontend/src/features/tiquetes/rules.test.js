import {
  COLUMNAS, LETRAS, agruparAsientos, evaluarCambioSilla, evaluarCheckin, normalizarRapido, pasabordoAnulado, pasabordoVigente, posicionDe, rangoDe, sillaDe, validarRapido, ventanaCheckin,
} from './rules'

const H = 3_600_000
const SALIDA = '2027-03-12T13:15:00Z'
const s = Date.parse(SALIDA)
const t = (extra = {}) => ({ estado: 'comprado', checkin_en: null, cambios_silla: 0, decision_cancelacion: null, vuelo: { salida: SALIDA, estado: 'programado' }, ...extra })

describe('ventana de check-in (HU34: desde 24 h hasta 1 h antes)', () => {
  it('antes de las 24 h todavía no abre', () => {
    expect(ventanaCheckin(SALIDA, s - 24 * H - 1).estado).toBe('antes')
  })
  it('abre exactamente 24 h antes y cierra exactamente 1 h antes', () => {
    expect(ventanaCheckin(SALIDA, s - 24 * H).estado).toBe('abierta')
    expect(ventanaCheckin(SALIDA, s - H).estado).toBe('abierta')
    expect(ventanaCheckin(SALIDA, s - H + 1).estado).toBe('cerrada')
  })
})

describe('check-in rápido (HU35)', () => {
  it('exige código y documento con las longitudes de RapidoIn', () => {
    expect(Object.keys(validarRapido({}))).toEqual(['codigo_reserva', 'documento'])
    expect(validarRapido({ codigo_reserva: 'ABC', documento: '1' })).toMatchObject({
      codigo_reserva: expect.stringMatching(/4 y 20/), documento: expect.stringMatching(/3 y 40/),
    })
    expect(validarRapido({ codigo_reserva: 'AB12CD', documento: '1034567890' })).toEqual({})
    expect(validarRapido({ codigo_reserva: 'A'.repeat(21), documento: 'B'.repeat(41) })).toHaveProperty('codigo_reserva')
  })
  it('normaliza igual que el backend antes de buscar', () => {
    expect(normalizarRapido({ codigo_reserva: ' ab 12 cd ', documento: '1.034 567-890' })).toEqual({
      codigo_reserva: 'AB12CD', documento: '1034567890',
    })
  })
})

describe('evaluarCheckin', () => {
  it('un tiquete comprado dentro de la ventana puede hacer check-in', () => {
    expect(evaluarCheckin(t(), s - 10 * H)).toMatchObject({ puede: true, hecho: false, motivo: null })
  })
  it('solo `comprado`: una reserva sin pagar se rechaza', () => {
    const r = evaluarCheckin(t({ estado: 'reservado' }), s - 10 * H)
    expect(r.puede).toBe(false)
    expect(r.motivo).toMatch(/reserva sin pagar/)
  })
  it('un tiquete cancelado se rechaza y, si la decisión está pendiente, lo explica', () => {
    expect(evaluarCheckin(t({ estado: 'cancelado' }), s - 10 * H).motivo).toMatch(/cancelado/)
    expect(evaluarCheckin(t({ decision_cancelacion: 'pendiente', vuelo: { salida: SALIDA, estado: 'cancelado' } }), s - 10 * H).motivo).toMatch(/reubicación o reintegro/)
  })
  it('explica por qué no se puede fuera de la ventana', () => {
    expect(evaluarCheckin(t(), s - 48 * H).motivo).toMatch(/todavía no está habilitado/)
    expect(evaluarCheckin(t(), s - 30 * 60_000).motivo).toMatch(/ya cerró/)
  })
  it('con `checkin_en` el check-in ya está hecho (D2: el estado sigue siendo comprado)', () => {
    expect(evaluarCheckin(t({ checkin_en: '2027-03-11T20:00:00Z' }), s - 10 * H)).toMatchObject({ puede: false, hecho: true })
  })
  it('una fecha de salida inválida no se confunde con «el check-in ya cerró»', () => {
    const r = evaluarCheckin(t({ vuelo: { salida: 'no-es-fecha', estado: 'programado' } }), s)
    expect(r.puede).toBe(false)
    expect(r.ventana.estado).toBe('desconocida')
    expect(r.motivo).toMatch(/fecha de salida/)
  })
})

describe('cambio de silla (HU37: un solo cambio, antes del check-in)', () => {
  it('con cero cambios y sin check-in se puede', () => {
    expect(evaluarCambioSilla(t(), s - 10 * H)).toEqual({ puede: true, motivo: null })
  })
  it('D4: con un cambio ya hecho no se puede más', () => {
    const r = evaluarCambioSilla(t({ cambios_silla: 1 }), s - 10 * H)
    expect(r.puede).toBe(false)
    expect(r.motivo).toMatch(/único cambio/)
  })
  it('D3: después del check-in la silla es inmutable', () => {
    const r = evaluarCambioSilla(t({ checkin_en: '2027-03-11T20:00:00Z' }), s - 10 * H)
    expect(r.puede).toBe(false)
    expect(r.motivo).toMatch(/bloqueada/)
  })
  it('no se cambia la silla de un tiquete cancelado ni de un vuelo que ya salió', () => {
    expect(evaluarCambioSilla(t({ estado: 'cancelado' }), s - 10 * H).puede).toBe(false)
    expect(evaluarCambioSilla(t(), s + H).puede).toBe(false)
  })
})

describe('pasabordo (D10) y silla', () => {
  it('vigente mientras no tenga anulado_en; anulado después de reubicar o cancelar', () => {
    expect(pasabordoVigente(t({ pasabordo: { codigo: 'PB1', anulado_en: null } }))).toBe(true)
    expect(pasabordoAnulado(t({ pasabordo: { codigo: 'PB1', anulado_en: '2027-03-11T22:00:00Z' } }))).toBe(true)
    expect(pasabordoVigente(t())).toBe(false)
    expect(pasabordoAnulado(t())).toBe(false)
  })
  it('la silla es numero_silla (o silla por compatibilidad)', () => {
    expect(sillaDe({ numero_silla: '34C' })).toBe('34C')
    expect(sillaDe({ silla: '12A' })).toBe('12A')
    expect(sillaDe({})).toBeNull()
  })
})

describe('sillas del mapa (HU37)', () => {
  // Como las genera el backend: primera clase en sus propias filas (la última puede quedar incompleta) y luego la económica.
  const mapa = (primera, total) => Array.from({ length: total }, (_, i) => {
    const fila = Math.floor(i / COLUMNAS) + 1 + (i >= primera ? Math.ceil(primera / COLUMNAS) - Math.floor(primera / COLUMNAS) - (primera % COLUMNAS === 0 ? 0 : 0) : 0)
    return { id: i + 1, fila, columna: LETRAS[i % COLUMNAS], numero: `${fila}${LETRAS[i % COLUMNAS]}`, clase: i < primera ? 'primera' : 'economica' }
  })
  it('las columnas son A–F (3 + pasillo + 3) y la posición sale de fila/columna o del número', () => {
    expect(LETRAS).toEqual(['A', 'B', 'C', 'D', 'E', 'F'])
    expect(posicionDe({ numero: '12A', fila: 12, columna: 'A' })).toEqual({ fila: 12, columna: 'A' })
    expect(posicionDe({ numero: '7F' })).toEqual({ fila: 7, columna: 'F' })
  })
  it('agrupa por clase y por fila, cada fila ordenada de A a F', () => {
    const baraja = mapa(24, 150).reverse()
    const g = agruparAsientos(baraja)
    expect(g.primera).toHaveLength(4)
    expect(g.primera.every((f) => f.length === COLUMNAS)).toBe(true)
    expect(g.primera[0].map((a) => a.columna).join('')).toBe('ABCDEF')
    expect(g.economica[0][0].numero).toBe('5A')
    expect(g.economica).toHaveLength(21)
  })
  it('una fila incompleta (25 sillas de primera = 4 filas y una silla) se agrupa sola', () => {
    const g = agruparAsientos(mapa(25, 150))
    expect(g.primera).toHaveLength(5)
    expect(g.primera[4]).toHaveLength(1)
    expect(g.primera[4][0].columna).toBe('A')
  })
  it('rotula el rango de sillas de una clase', () => {
    expect(rangoDe(mapa(24, 150).filter((a) => a.clase === 'primera'))).toBe('sillas 1A a 4F')
    expect(rangoDe([])).toBe('')
  })
})
