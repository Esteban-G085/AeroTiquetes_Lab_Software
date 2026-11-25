import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ToastProvider } from '@/components/feedback'
import PromocionPanel from './PromocionPanel'
import * as api from '../api'

vi.mock('../api')

const BASE = {
  id: 9, codigo: 'AT-0009', estado: 'programado',
  salida_utc: new Date(Date.now() + 3 * 86_400_000).toISOString(),
  costo: 200000, costo_primera: 400000,
  precio_efectivo_economica: 200000, precio_efectivo_primera: 400000,
  promocion_porcentaje: 0,
}

const montar = (extra = {}, onCambio = vi.fn()) => render(
  <ToastProvider>
    <PromocionPanel vuelo={{ ...BASE, ...extra }} onCambio={onCambio} />
  </ToastProvider>,
)

beforeEach(() => { vi.clearAllMocks() })

describe('PromocionPanel (HU25)', () => {
  it('aplica un porcentaje válido y recarga la ficha', async () => {
    api.aplicarPromocion.mockResolvedValue({ id: 3, porcentaje: 25, activa: true })
    const onCambio = vi.fn()
    montar({}, onCambio)

    await userEvent.type(screen.getByLabelText(/Porcentaje de descuento/), '25')
    await userEvent.click(screen.getByRole('button', { name: 'Aplicar promoción' }))

    await waitFor(() => expect(api.aplicarPromocion).toHaveBeenCalledWith(9, 25))
    expect(onCambio).toHaveBeenCalled()
  })

  it('valida el rango en el cliente sin llamar a la API', async () => {
    montar()
    await userEvent.type(screen.getByLabelText(/Porcentaje de descuento/), '101')
    await userEvent.click(screen.getByRole('button', { name: 'Aplicar promoción' }))

    expect(await screen.findByText(/entre 1 y 100/)).toBeInTheDocument()
    expect(api.aplicarPromocion).not.toHaveBeenCalled()
  })

  it('muestra el precio con descuento y retira la promoción tras confirmar', async () => {
    api.desactivarPromocion.mockResolvedValue(undefined)
    const onCambio = vi.fn()
    montar({
      promocion_porcentaje: 50,
      precio_efectivo_economica: 100000,
      precio_efectivo_primera: 200000,
    }, onCambio)

    expect(screen.getByText('50% de descuento vigente')).toBeInTheDocument()
    expect(screen.getByText(/\$ 100\.000/)).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Retirar promoción' }))
    const dialog = screen.getByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Retirar' }))

    await waitFor(() => expect(api.desactivarPromocion).toHaveBeenCalledWith(9))
    expect(onCambio).toHaveBeenCalled()
  })

  it('un vuelo cancelado no ofrece promociones', () => {
    montar({ estado: 'cancelado' })
    expect(screen.queryByRole('button', { name: /Aplicar promoción/ })).not.toBeInTheDocument()
    expect(screen.getByText(/no admite promociones/)).toBeInTheDocument()
  })
})
