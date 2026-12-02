import { http } from '@/services/http'
import {
  agregarEntradaAdmin, agregarEntradaCliente, cerrarChat, listarMisMensajes, listarMensajesAdmin,
  obtenerConversacion, publicarMensaje, responderMensaje,
} from './api'

let seen
const reply = (data, status = 200) => {
  http.defaults.adapter = async (config) => { seen = config; return { status, data, headers: {}, config } }
}

describe('API de mensajería como chat (HU32/HU33)', () => {
  it('publicarMensaje -> POST /mensajes con motivo, asunto y contenido', async () => {
    reply({ id: 1, motivo: 'equipaje' }, 201)
    await expect(publicarMensaje({ motivo: 'equipaje', asunto: ' Ayuda ', contenido: ' Hola ' })).resolves.toEqual({ id: 1, motivo: 'equipaje' })
    expect(seen.method).toBe('post')
    expect(seen.url).toBe('/mensajes')
    expect(JSON.parse(seen.data)).toEqual({ motivo: 'equipaje', asunto: 'Ayuda', contenido: 'Hola' })
  })

  it('listarMisMensajes y listarMensajesAdmin envían los filtros como query', async () => {
    reply([{ id: 1 }])
    await listarMisMensajes({ motivo: 'queja', estado: 'abierto' })
    expect(seen.url).toBe('/mensajes/mios')
    expect(seen.params).toEqual({ motivo: 'queja', estado: 'abierto' })

    await listarMensajesAdmin({ motivo: 'facturacion', sin_responder: true })
    expect(seen.url).toBe('/admin/mensajes')
    expect(seen.params).toEqual({ motivo: 'facturacion', sin_responder: true })
  })

  it('omite los filtros vacíos de «Todos» (los enums del backend los rechazarían)', async () => {
    reply([])
    await listarMisMensajes({ motivo: '', estado: '' })
    expect(seen.params).toEqual({})
    await listarMensajesAdmin({ motivo: '', estado: '' })
    expect(seen.params).toEqual({})
  })

  it('conserva sin_responder=false (necesario para que «Todos» no caiga en el default true)', async () => {
    reply([])
    await listarMensajesAdmin({ pagina: 1, tamano: 50, sin_responder: false })
    expect(seen.params).toEqual({ pagina: 1, tamano: 50, sin_responder: false })
  })

  it('obtenerConversacion -> GET /mensajes/{id}', async () => {
    reply({ id: 3, entradas: [] })
    await expect(obtenerConversacion(3)).resolves.toEqual({ id: 3, entradas: [] })
    expect(seen.url).toBe('/mensajes/3')
  })

  it('cliente y administrador escriben entradas en el hilo', async () => {
    reply({ id: 3, lado: 'cliente' }, 201)
    await agregarEntradaCliente(3, '  Una duda  ')
    expect(seen.url).toBe('/mensajes/3/entradas')
    expect(JSON.parse(seen.data)).toEqual({ contenido: 'Una duda' })

    await agregarEntradaAdmin(4, '  Te respondo  ')
    expect(seen.url).toBe('/admin/mensajes/4/entradas')
    expect(JSON.parse(seen.data)).toEqual({ contenido: 'Te respondo' })
  })

  it('cerrarChat -> POST /admin/mensajes/{id}/cerrar sin cuerpo', async () => {
    reply({ id: 3, estado: 'cerrado' })
    await expect(cerrarChat(3)).resolves.toEqual({ id: 3, estado: 'cerrado' })
    expect(seen.method).toBe('post')
    expect(seen.url).toBe('/admin/mensajes/3/cerrar')
  })

  it('responderMensaje sigue siendo el alias heredado', async () => {
    reply({ id: 5, contenido: 'Listo' })
    await responderMensaje(3, 'Listo')
    expect(seen.url).toBe('/admin/mensajes/3/respuesta')
    expect(JSON.parse(seen.data)).toEqual({ contenido: 'Listo' })
  })
})
