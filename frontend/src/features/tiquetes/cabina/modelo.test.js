import { ESTADO_3D, caracteristicas, contar, distribucion, estadoDe, hayWebGL, notaDe, posicionX, puedeElegir } from './modelo'

const LETRAS = ['A', 'B', 'C', 'D', 'E', 'F']
const mapa = (primera = 12, total = 36) =>
  Array.from({ length: total }, (_, i) => {
    const pri = i < primera
    const fila = Math.floor((pri ? i : i - primera) / 6) + 1 + (pri ? 0 : Math.ceil(primera / 6))
    const columna = LETRAS[(pri ? i : i - primera) % 6]
    return { id: i + 1, numero: `${fila}${columna}`, fila, columna, clase: pri ? 'primera' : 'economica', estado_visual: 'disponible', espacio_extra: false, seleccionable: !pri }
  })

describe('estadoDe', () => {
  const base = { id: 7, estado_visual: 'disponible', seleccionable: true }
  it('traduce el estado visual del backend', () => {
    expect(estadoDe({ ...base, estado_visual: 'mia' })).toBe(ESTADO_3D.current)
    expect(estadoDe({ ...base, estado_visual: 'no_disponible' })).toBe(ESTADO_3D.occupied)
    expect(estadoDe({ ...base, estado_visual: 'reservada' })).toBe(ESTADO_3D.reserved)
    expect(estadoDe(base)).toBe(ESTADO_3D.available)
  })
  it('una libre de otra clase queda aparte y la elegida se destaca', () => {
    expect(estadoDe({ ...base, seleccionable: false })).toBe(ESTADO_3D.other)
    expect(estadoDe(base, 7)).toBe(ESTADO_3D.chosen)
    expect(estadoDe(base, 8)).toBe(ESTADO_3D.available)
  })
  it('la silla propia y las ocupadas nunca se marcan como elegidas', () => {
    expect(estadoDe({ ...base, estado_visual: 'mia' }, 7)).toBe(ESTADO_3D.current)
    expect(estadoDe({ ...base, estado_visual: 'no_disponible' }, 7)).toBe(ESTADO_3D.occupied)
  })
})

describe('caracteristicas y notas', () => {
  it('ventana / pasillo / central según la columna, sin inventar equipamiento', () => {
    expect(caracteristicas({ columna: 'A', numero: '3A', clase: 'economica' })).toEqual(['Ventana', 'Económica'])
    expect(caracteristicas({ columna: 'D', numero: '3D', clase: 'primera', espacio_extra: true })).toEqual(['Pasillo', 'Espacio extra para piernas', 'Primera clase'])
    expect(caracteristicas({ columna: 'B', numero: '3B', clase: 'economica' })[0]).toBe('Asiento central')
  })
  it('explica por qué no se puede elegir', () => {
    const a = { numero: '1A', clase: 'primera' }
    expect(notaDe(a, { estado: ESTADO_3D.other, claseTiquete: 'economica' })).toMatch(/primera clase y tu tiquete es de económica/i)
    expect(notaDe(a, { estado: ESTADO_3D.occupied })).toMatch(/ocupada/)
    expect(notaDe(a, { estado: ESTADO_3D.reserved })).toMatch(/reserva sin pagar/)
    expect(notaDe(a, { estado: ESTADO_3D.available, permitido: { puede: false, motivo: 'Ya hiciste el check-in.' } })).toBe('Ya hiciste el check-in.')
    expect(notaDe(a, { estado: ESTADO_3D.available })).toMatch(/Disponible/)
  })
  it('solo se confirma una silla libre y con permiso', () => {
    expect(puedeElegir(ESTADO_3D.available)).toBe(true)
    expect(puedeElegir(ESTADO_3D.chosen)).toBe(true)
    expect(puedeElegir(ESTADO_3D.other)).toBe(false)
    expect(puedeElegir(ESTADO_3D.available, { puede: false })).toBe(false)
  })
})

describe('contar', () => {
  it('cuenta libres, ocupadas y reservadas', () => {
    const m = mapa()
    m[0].estado_visual = 'no_disponible'
    m[1].estado_visual = 'reservada'
    m[2].estado_visual = 'mia'
    expect(contar(m)).toEqual({ available: 33, occupied: 1, reserved: 1 })
  })
})

describe('distribucion', () => {
  it('ubica una z por fila, crece hacia atrás y deja la cabina centrada', () => {
    const d = distribucion(mapa())
    const z = [...d.filas.values()].map((f) => f.z)
    expect(z).toEqual([...z].sort((a, b) => a - b))
    expect(d.zPrimera + d.zUltima).toBeCloseTo(0, 5)
    expect(d.z1 - d.z0).toBeGreaterThan(d.zUltima - d.zPrimera)
  })
  it('marca el corte entre primera y económica (cocina)', () => {
    const d = distribucion(mapa())
    const ultimaPrimera = d.filas.get(2).z
    const primeraEconomica = d.filas.get(3).z
    expect(d.corte).toBeGreaterThan(ultimaPrimera)
    expect(d.corte).toBeLessThan(primeraEconomica)
    expect(distribucion(mapa(0, 12)).corte).toBeNull()
  })
  it('soporta 150 y 250 sillas (la última fila puede quedar incompleta)', () => {
    expect(distribucion(mapa(25, 150)).filas.size).toBe(Math.ceil(25 / 6) + Math.ceil(125 / 6))
    expect(distribucion(mapa(50, 250)).filas.size).toBe(Math.ceil(50 / 6) + Math.ceil(200 / 6))
  })
  it('las filas con espacio extra separan más', () => {
    const m = mapa(0, 24)
    m.filter((a) => a.fila === 3).forEach((a) => { a.espacio_extra = true })
    const d = distribucion(m)
    expect(d.filas.get(3).z - d.filas.get(2).z).toBeGreaterThan(d.filas.get(2).z - d.filas.get(1).z)
  })
})

describe('posicionX', () => {
  it('3 + pasillo + 3, simétrico', () => {
    for (const [a, b] of [['A', 'F'], ['B', 'E'], ['C', 'D']]) expect(posicionX(a)).toBeCloseTo(-posicionX(b), 6)
    expect(posicionX('A')).toBeLessThan(posicionX('B'))
    expect(posicionX('C')).toBeLessThan(0)
    expect(posicionX('D')).toBeGreaterThan(0)
  })
})

describe('hayWebGL', () => {
  it('en jsdom no hay WebGL (se usa el mapa 2D)', () => {
    expect(hayWebGL()).toBe(false)
  })
})
