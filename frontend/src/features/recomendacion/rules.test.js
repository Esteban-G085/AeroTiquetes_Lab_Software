import {
  LIMITE_RECOMENDACIONES_MIN, LIMITE_RECOMENDACIONES_MAX, LIMITE_RECOMENDACIONES_DEFECTO,
  MENSAJE_CHATBOT_MIN, MENSAJE_CHATBOT_MAX, HISTORIAL_CHATBOT_MAX,
  TIPOS_RECOMENDACION,
  validarLimite, validarMensajeChatbot, etiquetaRecomendacion, esPersonalizada,
} from './rules'

describe('validarLimite', () => {
  it('sin límite usa el valor por defecto', () => {
    expect(validarLimite(undefined)).toBe(LIMITE_RECOMENDACIONES_DEFECTO)
    expect(validarLimite(null)).toBe(LIMITE_RECOMENDACIONES_DEFECTO)
  })

  it('acepta valores entre 1 y 12', () => {
    expect(validarLimite(1)).toBe(1)
    expect(validarLimite(6)).toBe(6)
    expect(validarLimite(12)).toBe(12)
  })

  it('rechaza valores fuera de rango', () => {
    expect(validarLimite(0)).toBeNull()
    expect(validarLimite(13)).toBeNull()
    expect(validarLimite(-1)).toBeNull()
    expect(validarLimite(1.5)).toBeNull()
    expect(validarLimite('abc')).toBeNull()
  })
})

describe('validarMensajeChatbot', () => {
  it('mensaje vacío produce error', () => {
    const { errores } = validarMensajeChatbot({ mensaje: '' })
    expect(errores.mensaje).toBeTruthy()
  })

  it('mensaje muy largo produce error', () => {
    const { errores } = validarMensajeChatbot({ mensaje: 'x'.repeat(501) })
    expect(errores.mensaje).toMatch(/500/)
  })

  it('historial demasiado largo produce error', () => {
    const historial = Array(21).fill({ rol: 'usuario', texto: 'hola' })
    const { errores } = validarMensajeChatbot({ mensaje: 'x', historial })
    expect(errores.historial).toMatch(/20/)
  })

  it('historial con entradas inválidas las descarta', () => {
    const { payload } = validarMensajeChatbot({
      mensaje: 'x',
      historial: [null, { rol: 'usuario', texto: '  hola  ' }, { texto: 'sin rol' }],
    })
    expect(payload.historial).toEqual([{ rol: 'usuario', texto: 'hola' }])
  })

  it('caso válido devuelve payload limpio', () => {
    const { errores, payload } = validarMensajeChatbot({ mensaje: '  Hola  ', historial: [] })
    expect(errores).toEqual({})
    expect(payload).toEqual({ mensaje: 'Hola', historial: [] })
  })
})

describe('etiquetaRecomendacion', () => {
  it('personalizada → "Recomendados para ti"', () => {
    expect(etiquetaRecomendacion(TIPOS_RECOMENDACION.PERSONALIZADA)).toBe('Recomendados para ti')
  })
  it('populares → "Rutas populares"', () => {
    expect(etiquetaRecomendacion(TIPOS_RECOMENDACION.POPULARES)).toBe('Rutas populares')
  })
})

describe('esPersonalizada', () => {
  it('personalizada es true', () => {
    expect(esPersonalizada(TIPOS_RECOMENDACION.PERSONALIZADA)).toBe(true)
  })
  it('populares es false', () => {
    expect(esPersonalizada(TIPOS_RECOMENDACION.POPULARES)).toBe(false)
  })
})
