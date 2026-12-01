import { isoColombia, validarNoticia } from './rules'

describe('formulario de noticias (HU11)', () => {
  it('convierte la hora de Colombia a ISO con zona', () => {
    expect(isoColombia('2026-12-01T10:00')).toBe('2026-12-01T15:00:00.000Z')
    expect(isoColombia('no es fecha')).toBeNull()
  })

  it('exige título y contenido no vacíos', () => {
    const { errores, payload } = validarNoticia({ titulo: '   ', contenido: '' })
    expect(errores.titulo).toMatch(/título/)
    expect(errores.contenido).toMatch(/contenido/)
    expect(payload).toBeNull()
  })

  it('respeta las longitudes de NoticiaCrear', () => {
    expect(validarNoticia({ titulo: 'a'.repeat(201), contenido: 'texto' }).errores.titulo).toMatch(/200/)
    expect(validarNoticia({ titulo: 'Título', contenido: 'a'.repeat(10001) }).errores.contenido).toMatch(/10000/)
  })

  it('envía el cuerpo canónico con la vigencia en ISO (o null)', () => {
    expect(validarNoticia({ titulo: '  Nuevo vuelo ', contenido: '  Ahora disponible ', idVuelo: '12', vigenteHasta: '2026-12-01T10:00' })).toEqual({
      errores: {},
      payload: {
        tipo: 'vuelo', titulo: 'Nuevo vuelo', contenido: 'Ahora disponible',
        imagen_url: null, id_vuelo: 12, vigente_hasta: '2026-12-01T15:00:00.000Z',
      },
    })
    expect(validarNoticia({ titulo: 'T', contenido: 'C' }).payload.vigente_hasta).toBeNull()
  })

  it('rechaza una vigencia mal escrita', () => {
    expect(validarNoticia({ titulo: 'T', contenido: 'C', vigenteHasta: '2026-12-01' }).errores.vigente_hasta).toBeTruthy()
  })
})
