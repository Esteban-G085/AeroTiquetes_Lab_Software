import { act, screen } from '@testing-library/react'
import { renderWithProviders, seedSession, VUELO_EJEMPLO } from '@/test/helpers'
import { limpiarRegresos, useCart } from './CartContext'

const viajero = (doc) => ({ documento: doc, nombres: 'Ana', apellidos: 'Gómez' })
const item = (id, n, precio = 100000) => ({ vuelo: { ...VUELO_EJEMPLO, id, precio }, clase: 'economica', tramo: 'ida', viajeros: Array.from({ length: n }, (_, i) => viajero(`D${id}${i}`)) })

let cart
const Probe = () => { cart = useCart(); return <p>{cart.count} tiquetes · ${cart.total}</p> }

describe('CartContext (carrito del cliente)', () => {
  beforeEach(() => seedSession({ rol: 'cliente' }))

  it('empieza vacío', () => {
    renderWithProviders(<Probe />)
    expect(screen.getByText('0 tiquetes · $0')).toBeInTheDocument()
  })

  it('cuenta tiquetes y suma precio × viajeros de cada vuelo', () => {
    renderWithProviders(<Probe />)
    act(() => cart.upsertItems([item(1, 2, 100000), item(2, 1, 50000)]))
    expect(screen.getByText('3 tiquetes · $250000')).toBeInTheDocument()
  })

  it('un vuelo no se repite: agregarlo de nuevo reemplaza el ítem', () => {
    renderWithProviders(<Probe />)
    act(() => cart.upsertItems(item(1, 2)))
    act(() => cart.upsertItems(item(1, 1)))
    expect(cart.items).toHaveLength(1)
    expect(cart.count).toBe(1)
  })

  it('quita un vuelo y vacía el carrito', () => {
    renderWithProviders(<Probe />)
    act(() => cart.upsertItems([item(1, 1), item(2, 1)]))
    act(() => cart.removeItem(1))
    expect(cart.items.map((i) => i.vuelo.id)).toEqual([2])
    act(() => cart.clear())
    expect(cart.count).toBe(0)
  })

  it('se guarda en sessionStorage y se recupera al recargar', () => {
    const { unmount } = renderWithProviders(<Probe />)
    act(() => cart.upsertItems(item(1, 2)))
    unmount()
    renderWithProviders(<Probe />)
    expect(cart.count).toBe(2)
  })
})

describe('regresos huérfanos', () => {
  const ida = (regreso = 2) => ({
    ...item(1, 1), tramo: 'ida', trayecto: regreso ? 'ida_vuelta' : 'ida',
    ...(regreso ? { vuelo_regreso_id: regreso } : {}),
  })
  const vuelta = () => ({ ...item(2, 1), tramo: 'vuelta' })

  it('quitar la ida también quita la vuelta', () => {
    renderWithProviders(<Probe />)
    act(() => cart.upsertItems([ida(), vuelta()]))
    act(() => cart.removeItem(1))
    expect(cart.items).toEqual([])
  })

  it('quitar la vuelta deja la ida como trayecto sencillo', () => {
    renderWithProviders(<Probe />)
    act(() => cart.upsertItems([ida(), vuelta()]))
    act(() => cart.removeItem(2))
    expect(cart.items).toHaveLength(1)
    expect(cart.items[0]).not.toHaveProperty('vuelo_regreso_id')
    expect(cart.items[0].trayecto).toBe('ida')
  })

  it('cambiar a solo ida limpia la referencia y el tramo sobrante', () => {
    renderWithProviders(<Probe />)
    act(() => cart.upsertItems([ida(), vuelta()]))
    act(() => cart.upsertItems([ida(null)]))
    expect(cart.items.map((i) => i.vuelo.id)).toEqual([1])
    expect(cart.items[0]).not.toHaveProperty('vuelo_regreso_id')
  })

  it('una vuelta sin ida que la referencie se descarta al cargar', () => {
    expect(limpiarRegresos([item(3, 1)])).toEqual([item(3, 1)]) // ida sencilla: intacta
    expect(limpiarRegresos([{ ...item(2, 1), tramo: 'vuelta' }])).toEqual([])
  })
})

describe('CartContext sin sesión', () => {
  it('un visitante nunca conserva un carrito', () => {
    sessionStorage.setItem('at.cart.v3', JSON.stringify([item(1, 2)]))
    renderWithProviders(<Probe />)
    expect(screen.getByText('0 tiquetes · $0')).toBeInTheDocument()
  })
})

describe('CartContext con promoción (HU25)', () => {
  it('el total usa el precio efectivo del vuelo, no la tarifa', () => {
    seedSession({ rol: 'cliente' })
    renderWithProviders(<Probe />)
    const conPromo = { ...item(1, 2, 100000), vuelo: { ...VUELO_EJEMPLO, id: 1, precio: 100000, precio_efectivo: 80000 } }
    act(() => cart.upsertItems(conPromo))
    expect(screen.getByText('2 tiquetes · $160000')).toBeInTheDocument()
  })
})
