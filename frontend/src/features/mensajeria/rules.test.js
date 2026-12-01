import {
  estadoTone, fechaRespuesta, motivoLabel, nombreAdministrador, puedeEscribir,
  validarEntrada, validarMensaje, validarRespuesta,
} from './rules'

describe('validarMensaje (HU32: motivo, asunto y contenido)', () => {
  it('un mensaje completo es válido', () => {
    expect(validarMensaje({ motivo: 'equipaje', asunto: 'Consulta sobre mi reserva', contenido: '¿Puedo modificar los datos del viajero?' })).toEqual({})
  })
  it('el motivo es obligatorio y debe ser uno de los predefinidos', () => {
    expect(validarMensaje({ motivo: '', asunto: 'Asunto válido', contenido: 'Mensaje suficiente' }).motivo).toMatch(/obligatorio/)
    expect(validarMensaje({ motivo: 'inventado', asunto: 'Asunto válido', contenido: 'Mensaje suficiente' }).motivo).toMatch(/obligatorio/)
    expect(motivoLabel('soporte_tecnico')).toBe('Soporte técnico')
  })
  it('asunto y contenido son obligatorios y respeta mínimos y máximos', () => {
    expect(validarMensaje({ motivo: 'consulta', asunto: '  ', contenido: '' })).toMatchObject({
      asunto: 'Este campo es obligatorio.', contenido: 'Este campo es obligatorio.',
    })
    expect(validarMensaje({ motivo: 'consulta', asunto: 'Hola', contenido: 'Mensaje largo suficiente' }).asunto).toMatch(/al menos 5/)
    expect(validarMensaje({ motivo: 'consulta', asunto: 'Asunto válido', contenido: 'corto' }).contenido).toMatch(/al menos 10/)
    expect(validarMensaje({ motivo: 'consulta', asunto: 'x'.repeat(121), contenido: 'Mensaje largo suficiente' }).asunto).toMatch(/Máximo 120/)
    expect(validarMensaje({ motivo: 'consulta', asunto: 'Asunto válido', contenido: 'x'.repeat(1001) }).contenido).toMatch(/Máximo 1000/)
  })
})

describe('entradas del chat y cierre', () => {
  it('una entrada admite respuestas cortas pero no vacías', () => {
    expect(validarEntrada('')).toMatch(/obligatorio/)
    expect(validarEntrada('ok')).toBeNull()
    expect(validarEntrada('x'.repeat(1001))).toMatch(/Máximo 1000/)
  })
  it('el contrato heredado de respuesta exige 5 caracteres', () => {
    expect(validarRespuesta('')).toMatch(/obligatorio/)
    expect(validarRespuesta('ok')).toMatch(/al menos 5/)
    expect(validarRespuesta('Claro, te ayudamos con eso.')).toBeNull()
  })
  it('un chat cerrado queda en solo lectura', () => {
    expect(puedeEscribir('abierto')).toBe(true)
    expect(puedeEscribir('cerrado')).toBe(false)
    expect(estadoTone('cerrado')).toBe('neutral')
    expect(estadoTone('abierto')).toBe('success')
  })
  it('identifica al administrador y la fecha de la entrada', () => {
    expect(nombreAdministrador({ administrador: { nombre: 'Administrador 2' } })).toBe('Administrador 2')
    expect(nombreAdministrador({ administrador: 'Jose Luis' })).toBe('Jose Luis')
    expect(nombreAdministrador({ nombre_administrador: 'Marta' })).toBe('Marta')
    expect(nombreAdministrador({})).toBe('Administrador')
    expect(fechaRespuesta({ creada_en: 'a' })).toBe('a')
    expect(fechaRespuesta({ respondida_en: 'b' })).toBe('b')
    expect(fechaRespuesta({})).toBeNull()
  })
})
