import {
  CAUSAS_CANCELACION, decisionDe, estaPendiente, evaluarCancelacion, evaluarEdicion, evaluarPromocion,
  partesEnZona, payloadEditarVuelo, payloadVuelo, personaDe, precioConDescuento, puedeReintegrar,
  validarCancelacion, validarPorcentaje, validarPromocion, validarVuelo, valoresDesdeVuelo,
} from './rules'

const H = 3_600_000
const vuelo = (extra = {}) => ({
  id: 12, codigo: 'AT-204', estado: 'programado', tiquetes_vendidos: 0,
  origen: { codigo: 'BOG' }, destino: { codigo: 'MDE' },
  salida_utc: new Date(Date.now() + 48 * H).toISOString(), duracion_min: 55,
  costo: 250000, costo_primera: 380000, ...extra,
})
const valido = {
  fecha: '2027-03-12', hora: '08:15', origen: 'BOG', destino: 'MDE',
  duracion_min: '55', precio: '250000',
}

describe('fecha y hora en una zona horaria', () => {
  it('convierte el instante a la hora local de la zona', () => {
    expect(partesEnZona('2027-03-12T13:15:00Z', 'America/Bogota')).toEqual({ fecha: '2027-03-12', hora: '08:15' })
    expect(partesEnZona('2027-03-12T13:15:00Z', 'Europe/Madrid')).toEqual({ fecha: '2027-03-12', hora: '14:15' })
  })
  it('cruza la medianoche cuando corresponde', () => {
    expect(partesEnZona('2027-03-12T03:30:00Z', 'America/Bogota')).toEqual({ fecha: '2027-03-11', hora: '22:30' })
  })
  it('el formulario arranca en hora de Colombia y el cuerpo de PUT vuelve a números', () => {
    const v = valoresDesdeVuelo(vuelo({ salida_utc: '2027-03-12T13:15:00Z' }))
    expect(v).toEqual({
      origen: 'BOG', destino: 'MDE', fecha: '2027-03-12', hora: '08:15',
      horas: '0', minutos: '55', costo: '250000', costoPrimera: '380000',
    })
    expect(payloadEditarVuelo(v)).toEqual({
      origen: 'BOG', destino: 'MDE', fecha: '2027-03-12', hora: '08:15',
      duracion_min: 55, precio: 250000, precio_primera: 380000,
    })
  })
  it('un vuelo que sale de Madrid se edita con la hora de Colombia, no con la de su aeropuerto', () => {
    expect(valoresDesdeVuelo(vuelo({ salida_utc: '2027-03-12T13:15:00Z', salida_zona: 'Europe/Madrid' })).hora).toBe('08:15')
  })
  it('acepta las claves antiguas como respaldo (salida, precio)', () => {
    const v = valoresDesdeVuelo({
      salida: '2027-03-12T13:15:00Z', origen: { codigo: 'BOG' }, destino: { codigo: 'MDE' },
      duracion_min: 55, precio: 250000,
    })
    expect(v.costo).toBe('250000')
    expect(v.costoPrimera).toBe('250000')  // sin tarifa de primera: vale la económica
  })
})

describe('PUT /admin/vuelos/{id} (HU12)', () => {
  it('es el mismo cuerpo para payloadVuelo y payloadEditarVuelo: sin tipo ni estado, con precio_primera', () => {
    const cuerpo = {
      origen: 'BOG', destino: 'MDE', fecha: '2027-03-12', hora: '08:15',
      duracion_min: 55, precio: 250000,
    }
    const esperado = { ...cuerpo, precio_primera: 250000 }
    expect(payloadVuelo(cuerpo)).toEqual(esperado)
    expect(payloadEditarVuelo(cuerpo)).toEqual(esperado)
    expect(payloadEditarVuelo(cuerpo)).not.toHaveProperty('estado')
    expect(payloadEditarVuelo(cuerpo)).not.toHaveProperty('tipo')
  })
})

describe('validarVuelo (HU12)', () => {
  it('un vuelo completo es válido', () => {
    expect(validarVuelo(valido)).toEqual({})
  })
  it('exige todos los campos', () => {
    expect(Object.keys(validarVuelo({ fecha: '', hora: '', origen: '', destino: '', duracion_min: '', precio: '' }))).toHaveLength(6)
  })
  it('también entiende los nombres del formulario (horas, minutos, costo)', () => {
    expect(validarVuelo({ fecha: '2027-03-12', hora: '08:15', origen: 'BOG', destino: 'MDE', horas: '1', minutos: '30', costo: '250000' })).toEqual({})
  })
  it('el destino debe ser distinto del origen', () => {
    expect(validarVuelo({ ...valido, destino: 'BOG' }).destino).toMatch(/distinto del origen/)
  })
  it('valida hora, duración y costo', () => {
    const e = validarVuelo({ ...valido, hora: '25:00', duracion_min: '5', precio: '-3' })
    expect(e.hora).toBeTruthy()
    expect(e.duracion_min).toMatch(/entre 10 y 1440/)
    expect(e.precio).toBeTruthy()
    expect(validarVuelo({ ...valido, precio: '0' }).precio).toBeTruthy()
    expect(validarVuelo({ ...valido, precio: '100000001' }).precio).toMatch(/máximo/)
  })
  it('rechaza una salida que ya pasó en hora de Colombia, aunque la fecha sea hoy', () => {
    const ahora = Date.parse('2027-03-12T14:00:00Z') // 09:00 en Colombia
    expect(validarVuelo({ ...valido, hora: '08:15' }, { ahora }).fecha).toMatch(/futura/)
    expect(validarVuelo({ ...valido, hora: '10:00' }, { ahora })).toEqual({})
  })
  it('rechaza decimales en horas o tarifas y una primera clase inválida', () => {
    expect(validarVuelo({ ...valido, horas: '1.5', minutos: '30' }).horas).toMatch(/enteras/)
    expect(validarVuelo({ ...valido, precio: '250000.5' }).precio).toMatch(/entero/)
    expect(validarVuelo({ ...valido, precio_primera: '380000.5' }).precio_primera).toMatch(/entero/)
    expect(validarVuelo({ ...valido, precio_primera: '0' }).precio_primera).toBeTruthy()
  })
  it('rechaza rutas no permitidas y el cambio de nacional a internacional al editar', () => {
    expect(validarVuelo({ ...valido, destino: 'XXX' }).destino).toMatch(/Combinación no permitida/)
    expect(validarVuelo({ ...valido, destino: 'MAD' }, { vuelo: vuelo({ tipo: 'nacional' }) }).tipo).toMatch(/No se puede cambiar/)
    expect(validarVuelo({ ...valido, destino: 'MAD' }, { vuelo: vuelo({ tipo: 'internacional' }) })).toEqual({})
  })
})

describe('evaluarEdicion (HU20: no sucedido, sin tiquetes vendidos, no realizado)', () => {
  it('un vuelo programado sin tiquetes se puede editar', () => {
    expect(evaluarEdicion(vuelo())).toEqual({ puede: true, motivo: null })
  })
  it('con tiquetes vendidos no se puede y se dice cuántos', () => {
    const r = evaluarEdicion(vuelo({ tiquetes_vendidos: 3 }))
    expect(r.puede).toBe(false)
    expect(r.motivo).toMatch(/3 tiquetes vendidos/)
  })
  it('un vuelo sucedido, realizado, cancelado o con salida_utc pasada no se puede editar', () => {
    for (const estado of ['sucedido', 'realizado', 'cancelado']) expect(evaluarEdicion(vuelo({ estado })).puede).toBe(false)
    expect(evaluarEdicion(vuelo({ salida_utc: new Date(Date.now() - H).toISOString() })).puede).toBe(false)
  })
})

describe('promociones (HU25)', () => {
  it('acepta porcentajes enteros de 1 a 100', () => {
    expect(validarPromocion('1')).toBeNull()
    expect(validarPromocion('25')).toBeNull()
    expect(validarPromocion('100')).toBeNull()
  })
  it('rechaza vacío, no entero y fuera de rango', () => {
    expect(validarPromocion('')).toBeTruthy()
    expect(validarPromocion('12.5')).toMatch(/entero/)
    expect(validarPromocion('0')).toMatch(/entre 1 y 100/)
    expect(validarPromocion('101')).toMatch(/entre 1 y 100/)
  })
  it('calcula el precio con descuento en COP', () => {
    expect(precioConDescuento(200000, 25)).toBe(150000)
    expect(precioConDescuento(400000, 100)).toBe(0)
  })
  it('solo promociona vuelos programados con salida futura', () => {
    expect(evaluarPromocion(vuelo())).toEqual({ puede: true, motivo: null })
    for (const estado of ['cancelado', 'realizado', 'sucedido']) {
      expect(evaluarPromocion(vuelo({ estado })).puede).toBe(false)
    }
    expect(evaluarPromocion(vuelo({ salida_utc: new Date(Date.now() - H).toISOString() })).puede).toBe(false)
  })
})

describe('evaluarCancelacion (HU21)', () => {
  it('sin tiquetes vendidos se cancela sin motivo obligatorio', () => {
    expect(evaluarCancelacion(vuelo())).toEqual({ puede: true, requiereCausa: false, motivo: null })
  })
  it('con tiquetes vendidos exige registrar una causa de fuerza mayor', () => {
    expect(evaluarCancelacion(vuelo({ tiquetes_vendidos: 2 }))).toMatchObject({ puede: true, requiereCausa: true })
  })
  it('un vuelo realizado, sucedido, cancelado o con salida_utc pasada no se cancela', () => {
    for (const estado of ['realizado', 'sucedido', 'cancelado']) expect(evaluarCancelacion(vuelo({ estado })).puede).toBe(false)
    expect(evaluarCancelacion(vuelo({ salida_utc: new Date(Date.now() - H).toISOString() })).puede).toBe(false)
  })
})

describe('cancelación con causa prefijada (HU26)', () => {
  it('hay 6 causas y la causa es obligatoria solo cuando hay tiquetes vendidos', () => {
    expect(CAUSAS_CANCELACION).toHaveLength(6)
    expect(validarCancelacion({ causa: '', detalle: '' }, false)).toEqual({})
    expect(validarCancelacion({ causa: '', detalle: '' }, true).causa).toMatch(/Selecciona la causa/)
    expect(validarCancelacion({ causa: CAUSAS_CANCELACION[0].value, detalle: '' }, true)).toEqual({})
  })
  it('rechaza una causa que no está en la lista y un detalle demasiado largo', () => {
    expect(validarCancelacion({ causa: 'inventada', detalle: '' }, true).causa).toMatch(/válida/)
    expect(validarCancelacion({ causa: '', detalle: 'x'.repeat(301) }, false).detalle).toMatch(/Máximo 300/)
  })
})

describe('promoción (HU25)', () => {
  it('el descuento es un entero entre 1 y 100', () => {
    expect(validarPorcentaje('')).toMatch(/obligatorio/)
    expect(validarPorcentaje('0')).toMatch(/entre 1 y 100/)
    expect(validarPorcentaje('101')).toMatch(/entre 1 y 100/)
    expect(validarPorcentaje('12.5')).toMatch(/entero/)
    expect(validarPorcentaje('abc')).toMatch(/entero/)
    expect(validarPorcentaje('1')).toBeNull()
    expect(validarPorcentaje('100')).toBeNull()
  })
  it('la vista previa aplica el porcentaje a la tarifa', () => {
    expect(precioConDescuento(200000, 25)).toBe(150000)
    expect(precioConDescuento(250000, 100)).toBe(0)
  })
  it('solo se aplica a vuelos programados que no han salido', () => {
    expect(evaluarPromocion(vuelo()).puede).toBe(true)
    for (const estado of ['cancelado', 'sucedido', 'realizado']) expect(evaluarPromocion(vuelo({ estado })).puede).toBe(false)
    expect(evaluarPromocion(vuelo({ salida_utc: new Date(Date.now() - H).toISOString() })).puede).toBe(false)
  })
})

describe('decisión por pasajero (HU27, HU28, D7)', () => {
  it('un afectado sin decisión se considera pendiente', () => {
    expect(estaPendiente({})).toBe(true)
    expect(estaPendiente({ decision_cancelacion: 'pendiente' })).toBe(true)
    expect(estaPendiente({ decision_cancelacion: 'reubicado' })).toBe(false)
    expect(decisionDe({ decision_cancelacion: 'reintegrado' }).label).toBe('Reintegrado')
  })
  it('solo se reintegra un tiquete comprado y pendiente: una sola vez, nunca una reserva', () => {
    expect(puedeReintegrar({ estado: 'comprado', decision_cancelacion: 'pendiente' })).toBe(true)
    expect(puedeReintegrar({ estado: 'comprado', decision_cancelacion: 'reintegrado' })).toBe(false)
    expect(puedeReintegrar({ estado: 'reservado', decision_cancelacion: 'pendiente' })).toBe(false)
  })
  it('la persona del afectado viene como viajero o pasajero', () => {
    expect(personaDe({ viajero: { nombres: 'Ana' } }).nombres).toBe('Ana')
    expect(personaDe({ pasajero: { nombres: 'Luis' } }).nombres).toBe('Luis')
    expect(personaDe({})).toEqual({})
  })
})
