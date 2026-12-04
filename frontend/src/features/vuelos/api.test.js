import { http } from '@/services/http'
import { crearVuelo, subirImagenNoticiaDeVuelo, listarVuelos, obtenerVueloAdmin, actualizarVuelo, cancelarVuelo, listarVuelosRealizados, aplicarPromocion, desactivarPromocion } from './api'

let seen
const reply = (data, status = 200) => {
  http.defaults.adapter = async (config) => { seen = config; return { status, data, headers: {}, config } }
}

describe('API de administración de vuelos (HU18, HU19)', () => {
  it('listarVuelos -> GET /admin/vuelos con los filtros usados', async () => {
    reply({ total: 1, items: [{ id: 1 }] })
    await expect(listarVuelos({ estado: 'cancelado', origen: '', destino: '' })).resolves.toEqual({ total: 1, pagina: 1, tamano: 50, items: [{ id: 1 }] })
    expect(seen.method).toBe('get')
    expect(seen.url).toBe('/admin/vuelos')
    expect(seen.params).toEqual({ estado: 'cancelado' })
  })

  it('crearVuelo -> POST /admin/vuelos con el payload del plan', async () => {
    reply({ id: 9, codigo: 'AT-0009' }, 201)
    const payload = { tipo: 'nacional', origen: 'BOG', destino: 'MDE', fecha: '2030-01-15', hora: '08:00', duracion: 90, costo: 300000 }
    await expect(crearVuelo(payload)).resolves.toEqual({ id: 9, codigo: 'AT-0009' })
    expect(seen.method).toBe('post')
    expect(seen.url).toBe('/admin/vuelos')
    expect(JSON.parse(seen.data)).toEqual(payload)
  })

  it('subirImagenNoticiaDeVuelo -> POST /admin/vuelos/{id}/noticia/imagen (multipart)', async () => {
    reply({ id: 3, imagen_url: '/static/noticias/v.png' })
    const imagen = new File(['png'], 'v.png', { type: 'image/png' })

    await expect(subirImagenNoticiaDeVuelo(9, imagen)).resolves.toEqual({ id: 3, imagen_url: '/static/noticias/v.png' })
    expect(seen.method).toBe('post')
    expect(seen.url).toBe('/admin/vuelos/9/noticia/imagen')
    expect(seen.data).toBeInstanceOf(FormData)
    expect(seen.data.get('imagen')).toBe(imagen)
  })

  it('obtenerVueloAdmin -> GET /admin/vuelos/{id}', async () => {
    reply({ id: 9 })
    await obtenerVueloAdmin(9)
    expect(seen.url).toBe('/admin/vuelos/9')
  })

  it('actualizarVuelo -> PUT /admin/vuelos/{id}', async () => {
    reply({ id: 9, codigo: 'AT-0009' }, 200)
    const payload = { tipo: 'nacional', origen: 'BOG', destino: 'MDE', fecha: '2030-02-15', hora: '10:00', duracion: 120, costo: 320000 }
    await expect(actualizarVuelo(9, payload)).resolves.toEqual({ id: 9, codigo: 'AT-0009' })
    expect(seen.method).toBe('put')
    expect(seen.url).toBe('/admin/vuelos/9')
    expect(JSON.parse(seen.data)).toEqual(payload)
  })

  it('cancelarVuelo -> PATCH /admin/vuelos/{id}/cancelar sin cuerpo si no hay causa; devuelve { vuelo, afectados }', async () => {
    reply({ vuelo: { id: 9, codigo: 'AT-0009', estado: 'cancelado' }, afectados: [] }, 200)
    await expect(cancelarVuelo(9)).resolves.toEqual({ vuelo: { id: 9, codigo: 'AT-0009', estado: 'cancelado' }, afectados: [] })
    expect(seen.method).toBe('patch')
    expect(seen.url).toBe('/admin/vuelos/9/cancelar')
    expect(JSON.parse(seen.data)).toEqual({})
  })

  it('cancelarVuelo envía el código de la causa y el detalle libre como `motivo`', async () => {
    reply({ vuelo: { id: 9, estado: 'cancelado' }, afectados: [{ id: 4, decision_cancelacion: 'pendiente' }] }, 200)
    const r = await cancelarVuelo(9, { causa: 'falla_tecnica', detalle: '  Motor 2  ' })
    expect(JSON.parse(seen.data)).toEqual({ causa: 'falla_tecnica', motivo: 'Motor 2' })
    expect(r.afectados).toHaveLength(1)
  })

  it('aplicarPromocion -> POST /admin/vuelos/{id}/promocion con el porcentaje', async () => {
    reply({ id: 3, id_vuelo: 9, porcentaje: 25, activa: true }, 201)
    await expect(aplicarPromocion(9, 25)).resolves.toMatchObject({ porcentaje: 25 })
    expect(seen.method).toBe('post')
    expect(seen.url).toBe('/admin/vuelos/9/promocion')
    expect(JSON.parse(seen.data)).toEqual({ porcentaje: 25 })
  })

  it('desactivarPromocion -> DELETE /admin/vuelos/{id}/promocion', async () => {
    reply(null, 204)
    await desactivarPromocion(9)
    expect(seen.method).toBe('delete')
    expect(seen.url).toBe('/admin/vuelos/9/promocion')
  })

  it('listarVuelosRealizados -> GET /admin/vuelos/realizados con la página pedida', async () => {
    reply({ total: 2, pagina: 2, tamano: 50, items: [{ id: 9 }, { id: 10 }] })
    await expect(listarVuelosRealizados({ pagina: 2 })).resolves.toEqual({ total: 2, pagina: 2, tamano: 50, items: [{ id: 9 }, { id: 10 }] })
    expect(seen.method).toBe('get')
    expect(seen.url).toBe('/admin/vuelos/realizados')
    expect(seen.params).toEqual({ pagina: 2 })
  })
})
