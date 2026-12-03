import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import AppRouter from '@/routes/AppRouter'
import { ApiError } from '@/services/apiError'
import { renderWithProviders, seedSession, VUELO_EJEMPLO } from '@/test/helpers'
import * as api from '../api'
import { guardarArchivo } from '../utils'

vi.mock('../api')
vi.mock('../utils', () => ({ guardarArchivo: vi.fn() }))

const H = 3_600_000
const en = (h) => new Date(Date.now() + h * H).toISOString()
const tiquete = (extra = {}, vuelo = {}) => ({
  id: 4, codigo_reserva: 'AB12CD', estado: 'comprado', clase: 'economica', numero_silla: '6D', precio: 250000,
  checkin_en: null, cambios_silla: 0, decision_cancelacion: null, pasabordo: null,
  viajero: { nombres: 'Ana María', apellidos: 'Gómez', documento: '1234567890', correo: 'ana@correo.com' },
  vuelo: { ...VUELO_EJEMPLO, estado: 'programado', salida: en(10), llegada: en(11), ...vuelo }, ...extra,
})
const ASIENTOS = [
  { id: 126, numero: '6A', fila: 6, columna: 'A', clase: 'economica', estado_visual: 'disponible', espacio_extra: true, seleccionable: true },
  { id: 127, numero: '6B', fila: 6, columna: 'B', clase: 'economica', estado_visual: 'no_disponible', espacio_extra: false, seleccionable: false },
  { id: 134, numero: '6D', fila: 6, columna: 'D', clase: 'economica', estado_visual: 'mia', espacio_extra: false, seleccionable: false },
  { id: 135, numero: '6E', fila: 6, columna: 'E', clase: 'economica', estado_visual: 'disponible', espacio_extra: false, seleccionable: true },
]
const type = (label, v) => userEvent.type(screen.getByLabelText(label), v)

beforeEach(() => {
  api.listarAsientos.mockResolvedValue(ASIENTOS)
  api.asientosRapido.mockResolvedValue(ASIENTOS)
})

describe('TiquetePage (HU36) y cambio de silla (HU37)', () => {
  beforeEach(() => seedSession({ rol: 'cliente' }, { nombres: 'Ana' }))
  const open = async (t = tiquete()) => {
    api.obtenerTiquete.mockResolvedValue(t)
    renderWithProviders(<AppRouter />, { route: '/tiquetes/4' })
    await screen.findByRole('heading', { name: 'Tiquete AB12CD' })
  }

  it('muestra vuelo, clase, silla, valor pagado y los estados del tiquete', async () => {
    await open()
    const ficha = screen.getByRole('article', { name: 'Tiquete AB12CD' })
    expect(within(ficha).getByText('Pago confirmado')).toBeInTheDocument()
    expect(within(ficha).getByText('Check-in pendiente')).toBeInTheDocument()
    expect(within(ficha).getByText('6D')).toBeInTheDocument()
    expect(within(ficha).getByText(/250\.000/)).toBeInTheDocument()
  })

  it('dentro de la ventana ofrece el check-in; fuera de ella lo explica', async () => {
    await open()
    expect(screen.getByRole('link', { name: 'Hacer check-in' })).toHaveAttribute('href', '/tiquetes/4/check-in')
  })

  it('fuera de la ventana de 24 h no hay botón de check-in y se dice por qué', async () => {
    await open(tiquete({}, { salida: en(24 * 4), llegada: en(24 * 4 + 1) }))
    expect(screen.getByText(/todavía no está habilitado/)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Hacer check-in' })).not.toBeInTheDocument()
  })

  it('cambia la silla una vez: elige en el mapa, confirma y se envía el asiento_id', async () => {
    api.cambiarSilla.mockResolvedValue(tiquete({ numero_silla: '6E', cambios_silla: 1 }))
    await open()
    await userEvent.click(screen.getByRole('button', { name: 'Elegir otra silla' }))
    await userEvent.click(await screen.findByRole('button', { name: /^Silla 6E,/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Cambiar de silla' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/único cambio/)).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Confirmar cambio' }))
    expect(api.cambiarSilla).toHaveBeenCalledWith(4, 135)
  })

  it('D4: con el cambio ya usado no se puede volver a cambiar', async () => {
    await open(tiquete({ cambios_silla: 1 }))
    expect(screen.getByText(/Ya usaste tu único cambio de silla/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Elegir otra silla' })).not.toBeInTheDocument()
  })

  it('D3: con check-in hecho la silla queda bloqueada y se puede descargar el pasabordo', async () => {
    api.descargarPasabordo.mockResolvedValue(new Blob(['%PDF'], { type: 'application/pdf' }))
    await open(tiquete({ checkin_en: en(-1), pasabordo: { codigo: 'PB1', anulado_en: null } }))
    expect(screen.getByText(/silla quedó bloqueada/)).toBeInTheDocument()
    expect(screen.getByText('Pasabordo vigente')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Descargar pasabordo/ }))
    expect(api.descargarPasabordo).toHaveBeenCalledWith(4)
    expect(guardarArchivo).toHaveBeenCalled()
  })

  it('D10: un pasabordo anulado se ve como anulado y no se puede descargar', async () => {
    await open(tiquete({ checkin_en: en(-1), pasabordo: { codigo: 'PB1', anulado_en: en(-0.5) } }))
    expect(screen.getByText('Pasabordo anulado')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Descargar pasabordo/ })).not.toBeInTheDocument()
  })

  it('si el vuelo fue cancelado, avisa que la aerolínea gestiona reubicación o reintegro', async () => {
    await open(tiquete({ estado: 'cancelado', decision_cancelacion: 'pendiente' }, { estado: 'cancelado' }))
    expect(screen.getAllByText(/reubicará o te reintegrará|reubicación o reintegro/).length).toBeGreaterThan(0)
    expect(screen.queryByRole('link', { name: 'Hacer check-in' })).not.toBeInTheDocument()
  })

  it('si el tiquete no es suyo o no existe, lo dice', async () => {
    api.obtenerTiquete.mockRejectedValue(new ApiError({ status: 404, message: 'x' }))
    renderWithProviders(<AppRouter />, { route: '/tiquetes/99' })
    expect(await screen.findByText('No encontramos este tiquete')).toBeInTheDocument()
  })

  it('un administrador no entra al tiquete de un cliente', async () => {
    seedSession({ rol: 'administrador' })
    renderWithProviders(<AppRouter />, { route: '/tiquetes/4' })
    expect(await screen.findByText('No tienes acceso a esta sección')).toBeInTheDocument()
    expect(api.obtenerTiquete).not.toHaveBeenCalled()
  })
})

describe('Check-in con sesión (HU34)', () => {
  beforeEach(() => seedSession({ rol: 'cliente' }, { nombres: 'Ana' }))
  const open = async (t = tiquete()) => {
    api.obtenerTiquete.mockResolvedValue(t)
    renderWithProviders(<AppRouter />, { route: '/tiquetes/4/check-in' })
    await screen.findByRole('heading', { name: 'Confirmar abordaje y obtener pasabordo' })
  }

  it('recorre tiquete → silla → pasabordo conservando la silla, y descarga el PDF', async () => {
    api.hacerCheckin.mockResolvedValue({ tiquete: tiquete({ checkin_en: en(0) }), pasabordo: { codigo: 'PB1' } })
    api.descargarPasabordo.mockResolvedValue(new Blob(['%PDF'], { type: 'application/pdf' }))
    await open()
    expect(await screen.findByText(/Completamos los datos del viajero con los de tu cuenta/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Conservar mi silla y confirmar check-in' }))
    expect(api.hacerCheckin).toHaveBeenCalledWith(4, undefined)
    expect(await screen.findByRole('heading', { name: 'Check-in confirmado' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Descargar pasabordo/ }))
    expect(api.descargarPasabordo).toHaveBeenCalledWith(4)
  })

  it('puede elegir otra silla antes de confirmar: se envía el asiento_id', async () => {
    api.hacerCheckin.mockResolvedValue({ tiquete: tiquete({ checkin_en: en(0), numero_silla: '6E' }) })
    await open()
    await userEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    await userEvent.click(await screen.findByRole('button', { name: /^Silla 6E,/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Elegir esta silla y confirmar check-in' }))
    expect(api.hacerCheckin).toHaveBeenCalledWith(4, 135)
  })

  it('fuera de la ventana no deja continuar', async () => {
    await open(tiquete({}, { salida: en(0.5), llegada: en(1.5) }))
    expect(screen.getByText(/ya cerró/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Continuar' })).not.toBeInTheDocument()
  })

  it('una reserva sin pagar no hace check-in', async () => {
    await open(tiquete({ estado: 'reservado' }))
    expect(screen.getAllByText(/reserva sin pagar/i).length).toBeGreaterThan(0)
    expect(screen.queryByRole('button', { name: 'Continuar' })).not.toBeInTheDocument()
  })

  it('si el backend rechaza el check-in, muestra el motivo en el paso de la silla', async () => {
    api.hacerCheckin.mockRejectedValue(new ApiError({ status: 409, message: 'Esa silla ya no está disponible.' }))
    await open()
    await userEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Conservar mi silla y confirmar check-in' }))
    expect(await screen.findByText('Esa silla ya no está disponible.')).toBeInTheDocument()
  })

  it('un tiquete con check-in ya hecho va directo al pasabordo', async () => {
    await open(tiquete({ checkin_en: en(-1) }))
    expect(await screen.findByRole('heading', { name: 'Check-in confirmado' })).toBeInTheDocument()
  })
})

describe('Check-in rápido, sin sesión (HU35 / HU38)', () => {
  const abrir = async () => {
    renderWithProviders(<AppRouter />, { route: '/check-in' })
    await screen.findByRole('heading', { name: 'Check-in rápido' })
  }
  const buscar = async () => {
    await type('Código de reserva', 'ab12cd')
    await type('Documento de identidad', '1.234.567-890')
    await userEvent.click(screen.getByRole('button', { name: 'Continuar' }))
  }

  it('un visitante entra y se le piden el código y el documento (ambos)', async () => {
    await abrir()
    await userEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(screen.getByText('Escribe tu código de reserva.')).toBeInTheDocument()
    expect(screen.getByText('Escribe el documento del viajero.')).toBeInTheDocument()
    expect(api.validarRapido).not.toHaveBeenCalled()
  })

  it('normaliza código y documento antes de buscar (igual que RapidoIn del backend)', async () => {
    api.validarRapido.mockResolvedValue(tiquete())
    await abrir()
    await buscar()
    expect(await screen.findByText(/Check-in disponible hasta/)).toBeInTheDocument()
    expect(api.validarRapido).toHaveBeenCalledWith({ codigo_reserva: 'AB12CD', documento: '1234567890' })
  })

  it('elige silla con el mismo mapa y confirma: el PDF llega por correo y también se puede bajar con código + documento', async () => {
    api.validarRapido.mockResolvedValue(tiquete())
    api.confirmarRapido.mockResolvedValue({ tiquete: tiquete({ checkin_en: en(0), numero_silla: '6E' }) })
    api.descargarPasabordoRapido.mockResolvedValue(new Blob(['%PDF'], { type: 'application/pdf' }))
    await abrir()
    await buscar()
    await userEvent.click(await screen.findByRole('button', { name: 'Continuar' }))
    await userEvent.click(await screen.findByRole('button', { name: /^Silla 6E,/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Elegir esta silla y confirmar check-in' }))
    expect(api.asientosRapido).toHaveBeenCalledWith({ codigo_reserva: 'AB12CD', documento: '1234567890' })
    expect(api.confirmarRapido).toHaveBeenCalledWith({ codigo_reserva: 'AB12CD', documento: '1234567890' }, 135)
    expect(await screen.findByRole('heading', { name: 'Check-in confirmado' })).toBeInTheDocument()
    expect(screen.getByText(/Enviamos el pasabordo en PDF al correo/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Descargar pasabordo/ }))
    expect(api.descargarPasabordoRapido).toHaveBeenCalledWith({ codigo_reserva: 'AB12CD', documento: '1234567890' })
  })

  it('si el código y el documento no coinciden, lo dice sin revelar cuál falló', async () => {
    api.validarRapido.mockRejectedValue(new ApiError({ status: 404, message: 'x' }))
    await abrir()
    await buscar()
    expect(await screen.findByText(/No encontramos un tiquete con ese código de reserva y ese documento/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Corregir datos' }))
    expect(screen.getByLabelText('Código de reserva')).toBeInTheDocument()
  })

  it('un formato inválido (422) se explica distinto de «no existe»', async () => {
    api.validarRapido.mockRejectedValue(new ApiError({ status: 422, message: 'x' }))
    await abrir()
    await buscar()
    expect(await screen.findByText(/Revisa el formato del código de reserva y del documento/)).toBeInTheDocument()
    expect(screen.queryByText(/No encontramos un tiquete/)).not.toBeInTheDocument()
  })

  it('las mismas reglas de ventana y de pago que el check-in con sesión', async () => {
    api.validarRapido.mockResolvedValue(tiquete({}, { salida: en(24 * 4), llegada: en(24 * 4 + 1) }))
    await abrir()
    await buscar()
    expect(await screen.findByText(/todavía no está habilitado/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Continuar' })).not.toBeInTheDocument()
  })
})
