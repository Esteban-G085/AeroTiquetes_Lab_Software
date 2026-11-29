import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import AppRouter from '@/routes/AppRouter'
import { ApiError } from '@/services/apiError'
import { CIUDADES as CATALOGO } from '@/domain/ciudades'
import { renderWithProviders, seedSession, VUELO_EJEMPLO } from '@/test/helpers'
import * as api from '../api'
import { CAUSAS_CANCELACION } from '../rules'

vi.mock('../api')
vi.mock('@/utils/useCiudades', () => ({
  useCiudades: () => ({ ciudades: CATALOGO, status: 'ready', recargar: () => {} }),
}))

// Sprint 3 contra el contrato real del backend: el vuelo llega como `VueloOut` (origen.nombre, costo, salida_utc, costo_efectivo, promocion).

const H = 3_600_000
const en = (h) => new Date(Date.now() + h * H).toISOString()
const V = (extra = {}) => ({
  id: 12, codigo: 'AT-204', tipo: 'nacional', estado: 'programado',
  origen: { codigo: 'BOG', nombre: 'Bogotá', pais: 'Colombia', zona_horaria: 'America/Bogota' },
  destino: { codigo: 'MDE', nombre: 'Medellín', pais: 'Colombia', zona_horaria: 'America/Bogota' },
  salida_utc: en(72), llegada_utc: en(73), duracion_min: 60, costo: 420000, costo_primera: 600000, costo_efectivo: 420000, costo_primera_efectivo: 600000,
  cupos_economica: 100, cupos_primera: 20, tiquetes_vendidos: 0, promocion: null, ...extra,
})
const CON_PROMO = { costo: 200000, costo_efectivo: 150000, costo_primera: 300000, costo_primera_efectivo: 225000, promocion: { porcentaje: 25 } }
const afectado = (id, nombres, extra = {}) => ({
  id, codigo_reserva: `TK${id}`, estado: 'comprado', clase: 'economica', precio: 420000, decision_cancelacion: 'pendiente',
  viajero: { nombres, apellidos: 'Gómez', documento: `D${id}` }, ...extra,
})
const AFECTADOS = [afectado(1, 'Laura'), afectado(2, 'Carlos'), afectado(3, 'Andrés', { estado: 'reservado', precio: 0 })]

beforeEach(() => {
  seedSession({ rol: 'administrador' }, { nombre: 'Jose' })
  api.listarVuelos.mockResolvedValue({ total: 0, items: [] })
  api.listarCiudades.mockResolvedValue([])
})

describe('Promoción desde el panel de vuelos (HU25)', () => {
  const open = async (vuelos) => {
    api.listarVuelos.mockResolvedValue({ total: vuelos.length, items: vuelos })
    renderWithProviders(<AppRouter />, { route: '/admin/vuelos' })
    await screen.findByText('AT-204')
  }

  it('la lista muestra el precio efectivo y el descuento vigente', async () => {
    await open([V(CON_PROMO)])
    expect(screen.getByText('25% de descuento')).toBeInTheDocument()
    expect(screen.getByLabelText(/Antes .*200\.000/)).toBeInTheDocument()
  })

  it('aplica un descuento entero de 1 a 100 y recarga la lista', async () => {
    api.aplicarPromocion.mockResolvedValue({})
    await open([V()])
    await userEvent.click(screen.getByRole('button', { name: 'Promoción del vuelo AT-204' }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.type(within(dialog).getByLabelText('Descuento (%)'), '15')
    expect(await within(dialog).findByText(/con descuento \(aprox\.\)/)).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Aplicar promoción' }))
    expect(api.aplicarPromocion).toHaveBeenCalledWith(12, '15')
    expect(api.listarVuelos).toHaveBeenCalledTimes(2)
  })

  it('rechaza descuentos fuera de rango o con decimales sin llamar a la API', async () => {
    await open([V()])
    await userEvent.click(screen.getByRole('button', { name: 'Promoción del vuelo AT-204' }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.type(within(dialog).getByLabelText('Descuento (%)'), '120')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Aplicar promoción' }))
    expect(await within(dialog).findAllByText('El descuento debe estar entre 1 y 100.')).not.toHaveLength(0)
    expect(api.aplicarPromocion).not.toHaveBeenCalled()
  })

  it('con una promoción activa permite quitarla (se desactiva, no se borra)', async () => {
    api.desactivarPromocion.mockResolvedValue()
    await open([V(CON_PROMO)])
    await userEvent.click(screen.getByRole('button', { name: 'Promoción del vuelo AT-204' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/Hay una promoción activa/)).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Quitar promoción' }))
    expect(api.desactivarPromocion).toHaveBeenCalledWith(12)
  })

  it('muestra el error del backend dentro del diálogo', async () => {
    api.aplicarPromocion.mockRejectedValue(new ApiError({ status: 409, message: 'El vuelo ya salió.' }))
    await open([V()])
    await userEvent.click(screen.getByRole('button', { name: 'Promoción del vuelo AT-204' }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.type(within(dialog).getByLabelText('Descuento (%)'), '10')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Aplicar promoción' }))
    expect(await within(dialog).findByText('El vuelo ya salió.')).toBeInTheDocument()
  })

  it('un vuelo cancelado no ofrece promoción pero sí ver los pasajeros afectados', async () => {
    api.listarVuelos.mockResolvedValue({ total: 1, items: [V({ estado: 'cancelado' })] })
    renderWithProviders(<AppRouter />, { route: '/admin/vuelos' })
    expect(await screen.findByRole('link', { name: 'Ver pasajeros afectados del vuelo AT-204' })).toHaveAttribute('href', '/admin/vuelos/12/afectados')
    expect(screen.queryByRole('button', { name: /Promoción del vuelo/ })).not.toBeInTheDocument()
  })
})

describe('Cancelar vuelo con causa y sin reintegro automático (HU26)', () => {
  const open = async (vuelo = V()) => {
    api.obtenerVueloAdmin.mockResolvedValue(vuelo)
    renderWithProviders(<AppRouter />, { route: '/admin/vuelos/12/cancelar' })
    await screen.findByRole('heading', { name: 'Cancelar vuelo AT-204' })
  }

  it('con tiquetes vendidos la causa es obligatoria y se elige de la lista de 6', async () => {
    await open(V({ tiquetes_vendidos: 3 }))
    expect(within(screen.getByLabelText(/Causa de la cancelación/)).getAllByRole('option')).toHaveLength(CAUSAS_CANCELACION.length + 1)
    expect(screen.getByRole('button', { name: 'Cancelar vuelo' })).toBeDisabled() // sin causa no se puede confirmar
    expect(api.cancelarVuelo).not.toHaveBeenCalled()
  })

  it('al cancelar envía la causa y abre la lista de pasajeros afectados que devuelve el backend', async () => {
    api.cancelarVuelo.mockResolvedValue({ vuelo: V({ estado: 'cancelado' }), afectados: AFECTADOS })
    await open(V({ tiquetes_vendidos: 3 }))
    await userEvent.selectOptions(screen.getByLabelText(/Causa de la cancelación/), CAUSAS_CANCELACION[0].value)
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar vuelo' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/no se reintegra dinero automáticamente/)).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Sí, cancelar vuelo' }))
    expect(api.cancelarVuelo).toHaveBeenCalledWith('12', { causa: CAUSAS_CANCELACION[0].value, detalle: '' })
    expect(await screen.findByRole('heading', { name: 'Pasajeros afectados · AT-204' })).toBeInTheDocument()
    expect(api.listarAfectados).not.toHaveBeenCalled() // la lista llegó con la cancelación
    expect(screen.getByRole('button', { name: 'Reubicar a Laura Gómez' })).toBeInTheDocument()
  })

  it('sin tiquetes vendidos se cancela sin causa y vuelve a la lista', async () => {
    api.cancelarVuelo.mockResolvedValue({ vuelo: V({ estado: 'cancelado' }), afectados: [] })
    await open()
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar vuelo' }))
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Sí, cancelar vuelo' }))
    expect(api.cancelarVuelo).toHaveBeenCalledWith('12', { causa: '', detalle: '' })
    expect(await screen.findByRole('heading', { name: 'Vuelos programados' })).toBeInTheDocument()
  })

  it('si el backend rechaza, muestra el motivo y el vuelo sigue sin cancelarse', async () => {
    api.cancelarVuelo.mockRejectedValue(new ApiError({ status: 409, message: 'El vuelo ya fue realizado.' }))
    await open()
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar vuelo' }))
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Sí, cancelar vuelo' }))
    expect(await screen.findByText('El vuelo ya fue realizado.')).toBeInTheDocument()
  })
})

describe('AfectadosPage — reubicar o reintegrar, uno por uno (HU27 / HU28)', () => {
  const open = async (lista = AFECTADOS) => {
    api.obtenerVueloAdmin.mockResolvedValue(V({ estado: 'cancelado' }))
    api.listarAfectados.mockResolvedValue(lista)
    renderWithProviders(<AppRouter />, { route: '/admin/vuelos/12/afectados' })
    await screen.findByRole('heading', { name: 'Pasajeros afectados · AT-204' })
  }
  const resumen = () => screen.getByLabelText('Resumen de decisiones')

  it('al abrir directo pide la lista al backend y resume cuántos hay pendientes', async () => {
    await open()
    expect(await screen.findByRole('button', { name: 'Reubicar a Laura Gómez' })).toBeInTheDocument()
    expect(within(resumen()).getByText('Afectados').nextSibling).toHaveTextContent('3')
    expect(within(resumen()).getByText('Pendientes').nextSibling).toHaveTextContent('3')
  })

  it('reintegra: confirma el monto, llama a la API una vez y marca al pasajero como resuelto', async () => {
    api.reintegrarTiquete.mockResolvedValue({})
    await open()
    await userEvent.click(await screen.findByRole('button', { name: 'Reintegrar a Laura Gómez' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/420\.000/)).toBeInTheDocument()
    expect(within(dialog).getByText(/una sola vez por tiquete/)).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Procesar reintegro' }))
    expect(api.reintegrarTiquete).toHaveBeenCalledWith(1)
    expect(await screen.findByText(/Reintegramos/)).toBeInTheDocument()
    expect(within(resumen()).getByText('Resueltos').nextSibling).toHaveTextContent('1')
    expect(screen.queryByRole('button', { name: 'Reintegrar a Laura Gómez' })).not.toBeInTheDocument() // ya no está en «Pendientes»
  })

  it('un pasajero resuelto no se puede reintegrar de nuevo (se ve en «Resueltos» con los botones bloqueados)', async () => {
    await open([afectado(1, 'Laura', { decision_cancelacion: 'reintegrado' })])
    await userEvent.click(await screen.findByRole('button', { name: 'Resueltos' }))
    expect(screen.getByText('Reintegrado')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reintegrar a Laura Gómez' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Reubicar a Laura Gómez' })).toBeDisabled()
  })

  it('una reserva sin pagar se puede reubicar pero no tiene reintegro', async () => {
    await open()
    expect(await screen.findByRole('button', { name: 'Reintegrar a Andrés Gómez' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Reubicar a Andrés Gómez' })).toBeEnabled()
  })

  it('reubica: lista los vuelos alternativos (mismo valor y cupo), confirma y marca como reubicado', async () => {
    api.listarAlternativas.mockResolvedValue([
      { id_vuelo: 30, codigo: 'AT-218', origen: VUELO_EJEMPLO.origen, destino: VUELO_EJEMPLO.destino, salida: en(100), salida_zona: 'America/Bogota', precio: 420000, moneda: 'COP', cupos_disponibles: 12 },
    ])
    api.reubicarTiquete.mockResolvedValue({})
    await open()
    await userEvent.click(await screen.findByRole('button', { name: 'Reubicar a Laura Gómez' }))
    const dialog = await screen.findByRole('dialog')
    expect(api.listarAlternativas).toHaveBeenCalledWith(12, 1)
    expect(await within(dialog).findByText(/12 cupos/)).toBeInTheDocument()
    const confirmar = within(dialog).getByRole('button', { name: 'Confirmar reubicación' })
    expect(confirmar).toBeDisabled()
    await userEvent.click(within(dialog).getByRole('radio', { name: /AT-218/ }))
    await userEvent.click(confirmar)
    expect(api.reubicarTiquete).toHaveBeenCalledWith(1, 30)
    expect(await screen.findByText(/Reubicamos a Laura Gómez/)).toBeInTheDocument()
    expect(within(resumen()).getByText('Resueltos').nextSibling).toHaveTextContent('1')
  })

  it('sin alternativas con cupo lo dice y sugiere reintegrar', async () => {
    api.listarAlternativas.mockResolvedValue([])
    await open()
    await userEvent.click(await screen.findByRole('button', { name: 'Reubicar a Laura Gómez' }))
    expect(await screen.findByText(/No hay vuelos alternativos/)).toBeInTheDocument()
  })

  it('si el backend rechaza la reubicación, lo muestra y el diálogo sigue abierto', async () => {
    api.listarAlternativas.mockResolvedValue([{ id_vuelo: 30, codigo: 'AT-218', origen: VUELO_EJEMPLO.origen, destino: VUELO_EJEMPLO.destino, salida: en(100), salida_zona: 'America/Bogota', precio: 420000, cupos_disponibles: 1 }])
    api.reubicarTiquete.mockRejectedValue(new ApiError({ status: 409, message: 'El vuelo alternativo ya no tiene cupos.' }))
    await open()
    await userEvent.click(await screen.findByRole('button', { name: 'Reubicar a Laura Gómez' }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(await within(dialog).findByRole('radio', { name: /AT-218/ }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Confirmar reubicación' }))
    expect(await within(dialog).findByText('El vuelo alternativo ya no tiene cupos.')).toBeInTheDocument()
  })

  it('un cliente no entra a esta pantalla', async () => {
    seedSession({ rol: 'cliente' }, { nombres: 'Ana' })
    renderWithProviders(<AppRouter />, { route: '/admin/vuelos/12/afectados' })
    expect(await screen.findByText('No tienes acceso a esta sección')).toBeInTheDocument()
  })
})
