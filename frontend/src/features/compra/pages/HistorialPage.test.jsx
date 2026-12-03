import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import AppRouter from '@/routes/AppRouter'
import { renderWithProviders, seedSession, VUELO_EJEMPLO } from '@/test/helpers'
import * as api from '../api'

vi.mock('../api')

const H = 3_600_000
const en = (horas) => new Date(Date.now() + horas * H).toISOString()
const viajero = { nombres: 'Ana María', apellidos: 'Gómez', documento: 'A12345' }
const tiquete = (id, codigo, extra = {}) => ({ id, codigo_reserva: codigo, numero_silla: 34, checkin_en: null, viajero, ...extra })
const compra = (id, extra = {}) => ({ id, vuelo: { ...VUELO_EJEMPLO, salida: en(10), llegada: en(11) }, clase: 'economica', estado: 'confirmada', total: 250000, tiquetes: [tiquete(1, 'AB12CD')], ...extra })
const reserva = (id, extra = {}) => ({
  id, vuelo: { ...VUELO_EJEMPLO, salida: en(72), llegada: en(73) }, clase: 'economica', estado: 'activa', expira_en: en(5),
  tiquetes: [tiquete(9, 'ZZ99XX')], ...extra,
})

const open = async (historial) => {
  api.obtenerHistorial.mockResolvedValue(historial)
  renderWithProviders(<AppRouter />, { route: '/mis-viajes' })
  await screen.findByRole('heading', { name: 'Mis viajes' })
}

beforeEach(() => seedSession({ rol: 'cliente' }, { nombres: 'Ana' }))

describe('HistorialPage (HU9)', () => {
  it('lista las compras con su estado y el código de cada tiquete', async () => {
    await open({ compras: [compra(1), compra(2, { estado: 'cancelada', reintegro: 250000, tiquetes: [tiquete(3, 'CC33DD')] })], reservas: [] })
    expect(await screen.findByText('AB12CD')).toBeInTheDocument()
    expect(screen.getByText('Confirmada')).toBeInTheDocument()
    expect(screen.getByText('Cancelada')).toBeInTheDocument()
  })

  it('el filtro "Canceladas" deja solo las canceladas', async () => {
    await open({ compras: [compra(1), compra(2, { estado: 'cancelada', tiquetes: [tiquete(3, 'CC33DD')] })], reservas: [] })
    await userEvent.click(await screen.findByRole('button', { name: 'Canceladas' }))
    expect(screen.getByText('CC33DD')).toBeInTheDocument()
    expect(screen.queryByText('AB12CD')).not.toBeInTheDocument()
  })

  it('una compra activa muestra la silla y ofrece check-in, detalle y cancelar', async () => {
    await open({ compras: [compra(1)], reservas: [] })
    expect(await screen.findByText('Silla 34')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Check-in de Ana María, código AB12CD/ })).toHaveAttribute('href', '/tiquetes/1/check-in')
    expect(screen.getByRole('button', { name: 'Ver detalle del tiquete AB12CD' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancelar compra' })).toBeInTheDocument()
  })

  it('antes de las 24 h no ofrece el enlace de check-in y dice desde cuándo estará disponible', async () => {
    await open({ compras: [compra(1, { vuelo: { ...VUELO_EJEMPLO, salida: en(48), llegada: en(49) } })], reservas: [] })
    expect(await screen.findByText(/Check-in desde el/)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Check-in de/ })).not.toBeInTheDocument()
  })

  it('D12: con el check-in hecho ya no se puede cancelar la compra y se explica por qué', async () => {
    await open({ compras: [compra(1, { tiquetes: [tiquete(1, 'AB12CD', { checkin_en: en(-1) })] })], reservas: [] })
    expect(await screen.findByText('Check-in hecho')).toBeInTheDocument()
    expect(screen.getByText(/Con el check-in hecho ya no se puede cancelar/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cancelar compra' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Check-in de/ })).not.toBeInTheDocument()
  })

  it('un tiquete de un vuelo cancelado muestra que la decisión está pendiente', async () => {
    await open({ compras: [compra(1, { tiquetes: [tiquete(1, 'AB12CD', { decision_cancelacion: 'pendiente' })] })], reservas: [] })
    expect(await screen.findByText('Vuelo cancelado · decisión pendiente')).toBeInTheDocument()
  })

  it('RF15: cancelar la compra pide confirmación y reintegra a la billetera', async () => {
    api.cancelarCompra.mockResolvedValue({ reintegro: 250000, saldo: 900000 })
    await open({ compras: [compra(1)], reservas: [] })
    await userEvent.click(await screen.findByRole('button', { name: 'Cancelar compra' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/Te reintegramos/)).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancelar compra' }))
    expect(api.cancelarCompra).toHaveBeenCalledWith(1)
    expect(await screen.findByText(/Reintegramos/)).toBeInTheDocument()
  })

  it('RF15: a menos de 1 hora del vuelo ya no se puede cancelar y se explica por qué', async () => {
    await open({ compras: [compra(1, { vuelo: { ...VUELO_EJEMPLO, salida: en(0.5), llegada: en(1.5) } })], reservas: [] })
    expect(await screen.findByText(/Ya no se puede cancelar/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cancelar compra' })).not.toBeInTheDocument()
  })

  it('la pestaña Reservas muestra cuánto falta para que venza y permite pagar o cancelar', async () => {
    await open({ compras: [], reservas: [reserva(5)] })
    await userEvent.click(await screen.findByRole('tab', { name: /Reservas/ }))
    expect(await screen.findByText(/Vence en/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Pagar reserva' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancelar reserva' })).toBeInTheDocument()
  })

  it('una reserva cuyo plazo ya pasó figura como vencida y no tiene acciones', async () => {
    await open({ compras: [], reservas: [reserva(5, { expira_en: en(-1) })] })
    await userEvent.click(await screen.findByRole('tab', { name: /Reservas/ }))
    expect(await screen.findByText('Vencida')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cancelar reserva' })).not.toBeInTheDocument()
  })

  it('«Ver detalle» abre los datos del tiquete con silla, check-in y pasabordo, y enlaza a la ficha completa', async () => {
    await open({ compras: [compra(1, { tiquetes: [tiquete(1, 'AB12CD', { checkin_en: en(-1), pasabordo: { codigo: 'PB1', anulado_en: null } })] })], reservas: [] })
    await userEvent.click(await screen.findByRole('button', { name: 'Ver detalle del tiquete AB12CD' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Detalle del tiquete')).toBeInTheDocument()
    expect(within(dialog).getByText('A12345')).toBeInTheDocument()
    expect(within(dialog).getByText('Hecho')).toBeInTheDocument()
    expect(within(dialog).getByText('Vigente')).toBeInTheDocument()
    expect(within(dialog).getByRole('link', { name: 'Abrir tiquete' })).toHaveAttribute('href', '/tiquetes/1')
  })

  it('sin compras explica y ofrece buscar vuelos', async () => {
    await open({ compras: [], reservas: [] })
    expect(await screen.findByText('Aún no tienes compras')).toBeInTheDocument()
  })
})
