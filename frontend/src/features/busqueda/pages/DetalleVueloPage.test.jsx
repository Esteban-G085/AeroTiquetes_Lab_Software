import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import AppRouter from '@/routes/AppRouter'
import { ApiError } from '@/services/apiError'
import { renderWithProviders, seedSession } from '@/test/helpers'
import * as api from '../api'

vi.mock('../api')

const VUELO = {
  id: 7, codigo: 'AT-0007', tipo: 'nacional', estado: 'programado',
  origen: { codigo: 'BOG', nombre: 'Bogotá', pais: 'Colombia', zona_horaria: 'America/Bogota' },
  destino: { codigo: 'MDE', nombre: 'Medellín', pais: 'Colombia', zona_horaria: 'America/Bogota' },
  salida_utc: '2026-11-10T13:10:00Z', llegada_utc: '2026-11-10T14:15:00Z',
  duracion_min: 65, costo: 300000, cupos_economica: 125, cupos_primera: 25,
}

const abrir = async () => {
  renderWithProviders(<AppRouter />, { route: '/vuelos/7' })
  await screen.findByText('AT-0007')
}

beforeEach(() => {
  sessionStorage.clear()
  api.obtenerVuelo.mockResolvedValue(VUELO)
})

describe('DetalleVueloPage (HU5)', () => {
  it('presenta código, ruta, horas locales de cada ciudad, duración, cupos y costo', async () => {
    await abrir()
    expect(screen.getByText('Bogotá, Colombia')).toBeInTheDocument()
    expect(screen.getByText('Medellín, Colombia')).toBeInTheDocument()
    expect(screen.getByText('1 h 5 min')).toBeInTheDocument()
    // Dos tarifas (económica y primera) cuando el vuelo no trae `costo_primera`.
    expect(screen.getAllByText(/300\.000/)).toHaveLength(2)
    expect(screen.getByText('Programado', { selector: '.at-badge' })).toBeInTheDocument()
  })

  it('al visitante se le invita a iniciar sesión para reservar', async () => {
    await abrir()
    expect(screen.getByRole('link', { name: 'Inicia sesión para reservar' })).toHaveAttribute('href', '/login')
  })

  it('al cliente se le ofrece reservar o comprar (lleva a /comprar/:id)', async () => {
    seedSession({ rol: 'cliente' })
    await abrir()
    expect(screen.getByRole('link', { name: 'Reservar o comprar' })).toHaveAttribute('href', '/comprar/7')
  })

  it('si el vuelo no existe, ofrece volver a la búsqueda', async () => {
    api.obtenerVuelo.mockRejectedValue(new ApiError({ status: 404, message: 'No encontramos lo que buscas.' }))
    renderWithProviders(<AppRouter />, { route: '/vuelos/404' })
    expect(await screen.findByText('Vuelo no encontrado')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Volver a la búsqueda' })).toHaveAttribute('href', '/')
  })

  it('si falla la carga, ofrece reintentar', async () => {
    api.obtenerVuelo.mockRejectedValueOnce(new ApiError({ status: 500, message: 'Falló el servidor' }))
    renderWithProviders(<AppRouter />, { route: '/vuelos/7' })
    expect(await screen.findByText('Falló el servidor')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByText('AT-0007')).toBeInTheDocument()
  })

  it('abre con la franja de marca y el código del vuelo como título', async () => {
    await abrir()
    const titulo = screen.getByRole('heading', { level: 1, name: 'Vuelo AT-0007' })
    expect(titulo.closest('.at-hero')).not.toBeNull()
  })

  it('mientras carga muestra la ficha en esqueleto y la vuelta a los resultados', async () => {
    api.obtenerVuelo.mockReturnValue(new Promise(() => {}))
    renderWithProviders(<AppRouter />, { route: '/vuelos/7' })

    expect(await screen.findByRole('status', { name: 'Cargando vuelo…' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Volver a los resultados' })).toHaveAttribute('href', '/')
  })
})
