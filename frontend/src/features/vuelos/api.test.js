import { http } from '@/services/http'
import { crearVuelo, listarVuelos, obtenerVueloAdmin, actualizarVuelo, cancelarVuelo, listarVuelosRealizados, aplicarPromocion, desactivarPromocion } from './api'

let seen
const reply = (data, status = 200) => {
  http.defaults.adapter = async (config) => { seen = config; return { status, data, headers: {}, config } }
}

describe('API de administración de vuelos (HU18, HU19)', () => {
  it('listarVuelos -> GET /admin/vuelos con los filtros usados', async () => {
    reply({ total: 1, items: [{ id: 1 }] })
    await expect(listarVuelos({ estado: 'cancelado', origen: '', destino: '' })).resolves.toEqual({ total: 1, items: [{ id: 1 }] })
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

  it('cancelarVuelo -> PATCH /admin/vuelos/{id}/cancelar sin motivo si no hay causa', async () => {
    reply({ id: 9, codigo: 'AT-0009', estado: 'cancelado' }, 200)
    await expect(cancelarVuelo(9)).resolves.toEqual({ id: 9, codigo: 'AT-0009', estado: 'cancelado' })
    expect(seen.method).toBe('patch')
    expect(seen.url).toBe('/admin/vuelos/9/cancelar')
    expect(JSON.parse(seen.data)).toEqual({})
  })

  it('cancelarVuelo envía el código de la causa prefijada', async () => {
    reply({ id: 9, estado: 'cancelado' }, 200)
    await cancelarVuelo(9, 'falla_tecnica')
    expect(JSON.parse(seen.data)).toEqual({ motivo: 'falla_tecnica' })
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

  it('listarVuelosRealizados -> GET /admin/vuelos/realizados', async () => {
    reply({ total: 2, items: [{ id: 9 }, { id: 10 }] })
    await expect(listarVuelosRealizados()).resolves.toEqual({ total: 2, items: [{ id: 9 }, { id: 10 }] })
    expect(seen.method).toBe('get')
    expect(seen.url).toBe('/admin/vuelos/realizados')
  })
})
