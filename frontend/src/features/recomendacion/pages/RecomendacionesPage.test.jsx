import { screen } from '@testing-library/react'
import { renderWithProviders, seedSession } from '@/test/helpers'
import * as api from '../api'
import RecomendacionesPage from './RecomendacionesPage'

vi.mock('../api')

const item = (extra = {}) => ({
  vuelo: {
    id: 7, codigo: 'AT-0007', tipo: 'nacional', estado: 'programado',
    origen: { codigo: 'BOG', nombre: 'Bogotá', zona_horaria: 'America/Bogota' },
    destino: { codigo: 'MDE', nombre: 'Medellín', zona_horaria: 'America/Bogota' },
    salida_utc: '2027-03-12T13:00:00Z', llegada_utc: '2027-03-12T14:00:00Z', duracion_min: 60,
    costo: 300000, costo_efectivo: 240000, precio_efectivo: 240000, promocion: { porcentaje: 20 },
    tiquetes_vendidos: 2,
  },
  puntaje: 0.625, compras: 1, busquedas: 1, motivo: 'Por tus compras y búsquedas', ...extra,
})

beforeEach(() => seedSession({ rol: 'cliente' }, { nombres: 'Ana' }))

describe('RecomendacionesPage (HU43)', () => {
  it('monta la página, normaliza el vuelo del backend y muestra ciudades, motivo y precio', async () => {
    api.listarRecomendaciones.mockResolvedValue({
      tipo: 'personalizada', etiqueta: 'Recomendados para ti', mensaje: null, items: [item()],
    })
    renderWithProviders(<RecomendacionesPage />)

    expect(await screen.findByRole('heading', { name: 'Recomendados para ti' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Volver al inicio/ })).toHaveAttribute('href', '/')
    expect(screen.getByText(/Bogotá/)).toBeInTheDocument()
    expect(screen.getByText(/Medellín/)).toBeInTheDocument()
    expect(screen.getByText('Por tus compras y búsquedas')).toBeInTheDocument()
    expect(screen.getByText(/Descuento del 20%/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ver vuelo' })).toHaveAttribute('href', '/vuelos/7')
  })

  it('muestra el precio original tachado y el efectivo sin repetir el motivo', async () => {
    api.listarRecomendaciones.mockResolvedValue({
      tipo: 'personalizada', etiqueta: 'Recomendados para ti', mensaje: null, items: [item()],
    })
    renderWithProviders(<RecomendacionesPage />)

    const vuelo = await screen.findByRole('article', { name: /Vuelo AT-0007/ })
    expect(vuelo.querySelector('.at-flight__old')).toHaveTextContent('300.000')
    expect(vuelo.querySelector('.at-flight__amount')).toHaveTextContent('240.000')
    // El motivo vive solo en la insignia de la recomendación, no en el tag del FlightCard.
    expect(vuelo.querySelector('.at-flight__tag')).toBeNull()
    expect(screen.getAllByText('Por tus compras y búsquedas')).toHaveLength(1)
  })

  it('sin promoción real no dibuja precio anterior', async () => {
    const sinPromo = item()
    sinPromo.vuelo = { ...sinPromo.vuelo, promocion: null, precio_efectivo: 300000 }
    api.listarRecomendaciones.mockResolvedValue({
      tipo: 'personalizada', etiqueta: 'Recomendados para ti', mensaje: null, items: [sinPromo],
    })
    renderWithProviders(<RecomendacionesPage />)

    const vuelo = await screen.findByRole('article', { name: /Vuelo AT-0007/ })
    expect(vuelo.querySelector('.at-flight__old')).toBeNull()
    expect(vuelo.querySelector('.at-flight__amount')).toHaveTextContent('300.000')
  })

  it('con historial insuficiente muestra «Rutas populares» y el mensaje del backend', async () => {
    api.listarRecomendaciones.mockResolvedValue({
      tipo: 'populares', etiqueta: 'Rutas populares',
      mensaje: 'Todavía no tenemos suficiente historial tuyo: estas son las rutas más populares con vuelos disponibles.',
      items: [item({ puntaje: 0, compras: 0, busquedas: 0, motivo: 'Ruta popular' })],
    })
    renderWithProviders(<RecomendacionesPage />)

    expect(await screen.findByRole('heading', { name: 'Rutas populares' })).toBeInTheDocument()
    expect(screen.getByText(/Todavía no tenemos suficiente historial tuyo/)).toBeInTheDocument()
    expect(screen.getByText('Ruta popular')).toBeInTheDocument()
  })

  it('si la API falla ofrece reintentar', async () => {
    api.listarRecomendaciones.mockRejectedValue(new Error('boom'))
    renderWithProviders(<RecomendacionesPage />)

    expect(await screen.findByText(/No se pudieron cargar las recomendaciones/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Reintentar/ })).toBeInTheDocument()
  })
})
