import { http } from '@/services/http'
import { publicarMensaje, listarMisMensajes, listarMensajesAdmin, responderMensaje } from './api'

let seen
const reply = (data, status = 200) => {
  http.defaults.adapter = async (config) => { seen = config; return { status, data, headers: {}, config } }
}

describe('API de mensajería (HU32/HU33)', () => {
  it('publicarMensaje -> POST /mensajes con asunto y contenido', async () => {
    reply({ id: 1, asunto: 'Ayuda' }, 201)
    await expect(publicarMensaje({ asunto: 'Ayuda', contenido: 'Hola' })).resolves.toEqual({ id: 1, asunto: 'Ayuda' })
    expect(seen.method).toBe('post')
    expect(seen.url).toBe('/mensajes')
    expect(JSON.parse(seen.data)).toEqual({ asunto: 'Ayuda', contenido: 'Hola' })
  })

  it('listarMisMensajes -> GET /mensajes/mios', async () => {
    reply([{ id: 1 }])
    await expect(listarMisMensajes()).resolves.toEqual([{ id: 1 }])
    expect(seen.method).toBe('get')
    expect(seen.url).toBe('/mensajes/mios')
  })

  it('listarMensajesAdmin -> GET /admin/mensajes', async () => {
    reply([{ id: 1 }, { id: 2 }])
    await expect(listarMensajesAdmin()).resolves.toEqual([{ id: 1 }, { id: 2 }])
    expect(seen.method).toBe('get')
    expect(seen.url).toBe('/admin/mensajes')
  })

  it('responderMensaje -> POST /admin/mensajes/{id}/respuesta con el contenido', async () => {
    reply({ id: 5, contenido: 'Listo' }, 201)
    await expect(responderMensaje(3, 'Listo')).resolves.toEqual({ id: 5, contenido: 'Listo' })
    expect(seen.method).toBe('post')
    expect(seen.url).toBe('/admin/mensajes/3/respuesta')
    expect(JSON.parse(seen.data)).toEqual({ contenido: 'Listo' })
  })
})
