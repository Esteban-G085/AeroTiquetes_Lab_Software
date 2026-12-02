import { http } from '@/services/http'
import { listarRecomendaciones, enviarMensajeChatbot } from './api'

describe('API de recomendaciones (HU43)', () => {
  it('listarRecomendaciones -> GET /recomendaciones sin límite', async () => {
    let seen
    http.defaults.adapter = async (config) => { seen = config; return { status: 200, data: { tipo: 'populares', etiqueta: 'Rutas populares', mensaje: null, items: [] }, headers: {}, config } }
    await listarRecomendaciones()
    expect(seen.method).toBe('get')
    expect(seen.url).toBe('/recomendaciones')
    expect(seen.params ?? {}).toEqual({})
  })

  it('listarRecomendaciones envía límite como query', async () => {
    let seen
    http.defaults.adapter = async (config) => { seen = config; return { status: 200, data: { tipo: 'personalizada', etiqueta: 'Recomendados para ti', mensaje: null, items: [] }, headers: {}, config } }
    await listarRecomendaciones({ limite: 10 })
    expect(seen.params).toEqual({ limite: 10 })
  })

  it('listarRecomendaciones devuelve los datos del backend', async () => {
    const esperado = { tipo: 'personalizada', etiqueta: 'Recomendados para ti', mensaje: null, items: [] }
    http.defaults.adapter = async () => ({ status: 200, data: esperado, headers: {}, config: {} })
    const resultado = await listarRecomendaciones()
    expect(resultado).toEqual(esperado)
  })
})

describe('API de chatbot (HU44-HU46)', () => {
  it('enviarMensajeChatbot -> POST /chatbot/mensajes con mensaje e historial', async () => {
    let seen
    http.defaults.adapter = async (config) => { seen = config; return { status: 200, data: { intencion: 'saludo', respuesta: '¡Hola!', vuelos: [], sugerencias: [], enlaces: [], ciudades: [] }, headers: {}, config } }
    await enviarMensajeChatbot({ mensaje: 'Hola', historial: [{ rol: 'usuario', texto: 'Hola' }] })
    expect(seen.method).toBe('post')
    expect(seen.url).toBe('/chatbot/mensajes')
    expect(JSON.parse(seen.data)).toEqual({ mensaje: 'Hola', historial: [{ rol: 'usuario', texto: 'Hola' }] })
  })

  it('enviarMensajeChatbot usa historial vacío por defecto', async () => {
    let seen
    http.defaults.adapter = async (config) => { seen = config; return { status: 200, data: { intencion: 'saludo', respuesta: '¡Hola!', vuelos: [], sugerencias: [], enlaces: [], ciudades: [] }, headers: {}, config } }
    await enviarMensajeChatbot({ mensaje: 'Hola' })
    expect(JSON.parse(seen.data)).toEqual({ mensaje: 'Hola', historial: [] })
  })
})
