import { fechaRespuesta, nombreAdministrador, validarMensaje, validarRespuesta } from './rules'

describe('validarMensaje (HU32: asunto y contenido obligatorios con longitudes)', () => {
  it('un mensaje completo es válido', () => {
    expect(validarMensaje({ asunto: 'Consulta sobre mi reserva', contenido: '¿Puedo modificar los datos del viajero?' })).toEqual({})
  })
  it('asunto y contenido son obligatorios', () => {
    expect(validarMensaje({ asunto: '  ', contenido: '' })).toEqual({ asunto: 'Este campo es obligatorio.', contenido: 'Este campo es obligatorio.' })
  })
  it('respeta mínimos y máximos', () => {
    expect(validarMensaje({ asunto: 'Hola', contenido: 'Mensaje largo suficiente' }).asunto).toMatch(/al menos 5/)
    expect(validarMensaje({ asunto: 'Asunto válido', contenido: 'corto' }).contenido).toMatch(/al menos 10/)
    expect(validarMensaje({ asunto: 'x'.repeat(121), contenido: 'Mensaje largo suficiente' }).asunto).toMatch(/Máximo 120/)
    expect(validarMensaje({ asunto: 'Asunto válido', contenido: 'x'.repeat(1001) }).contenido).toMatch(/Máximo 1000/)
  })
})

describe('respuesta del administrador (HU33)', () => {
  it('valida el contenido de la respuesta', () => {
    expect(validarRespuesta('')).toMatch(/obligatorio/)
    expect(validarRespuesta('ok')).toMatch(/al menos 5/)
    expect(validarRespuesta('Claro, te ayudamos con eso.')).toBeNull()
  })
  it('identifica al administrador que respondió, venga como objeto, texto o campo plano', () => {
    expect(nombreAdministrador({ administrador: { nombre: 'Administrador 2' } })).toBe('Administrador 2')
    expect(nombreAdministrador({ administrador: 'Jose Luis' })).toBe('Jose Luis')
    expect(nombreAdministrador({ nombre_administrador: 'Marta' })).toBe('Marta')
    expect(nombreAdministrador({})).toBe('Administrador')
  })
  it('la fecha de la respuesta puede llamarse creada_en o respondida_en', () => {
    expect(fechaRespuesta({ creada_en: 'a' })).toBe('a')
    expect(fechaRespuesta({ respondida_en: 'b' })).toBe('b')
    expect(fechaRespuesta({})).toBeNull()
  })
})
