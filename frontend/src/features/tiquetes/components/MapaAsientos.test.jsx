import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import MapaAsientos from './MapaAsientos'

// Como las entrega el backend: sillas de texto (`3B`), con fila y columna A–F. Primera: filas 1–2 (A–F y A–D); económica: filas 3–4.
const LETRAS = ['A', 'B', 'C', 'D', 'E', 'F']
const silla = (id, fila, columna, clase) => ({ id, numero: `${fila}${columna}`, fila, columna, clase, estado_visual: 'disponible', espacio_extra: false, seleccionable: clase === 'economica' })
const asientos = [
  ...LETRAS.map((c, i) => silla(101 + i, 1, c, 'primera')),
  ...LETRAS.slice(0, 4).map((c, i) => silla(107 + i, 2, c, 'primera')),
  ...LETRAS.map((c, i) => silla(111 + i, 3, c, 'economica')),
  ...LETRAS.map((c, i) => silla(117 + i, 4, c, 'economica')),
]
const por = (n) => asientos.findIndex((a) => a.numero === n)
asientos[por('1B')] = { ...asientos[por('1B')], estado_visual: 'no_disponible' }
asientos[por('1C')] = { ...asientos[por('1C')], estado_visual: 'reservada' }
asientos[por('1D')] = { ...asientos[por('1D')], estado_visual: 'mia' }
asientos[por('3A')] = { ...asientos[por('3A')], espacio_extra: true }

describe('MapaAsientos (HU37 / HU38)', () => {
  it('separa primera clase y económica, y rotula el rango de sillas', () => {
    render(<MapaAsientos asientos={asientos} />)
    expect(screen.getByRole('heading', { name: /Primera clase · sillas 1A a 2D/ })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /Económica · sillas 3A a 4F/ })).toBeInTheDocument()
  })

  it('cada silla es un botón con número, clase y estado (no depende solo del color)', () => {
    render(<MapaAsientos asientos={asientos} />)
    expect(screen.getByRole('button', { name: 'Silla 1A, primera clase, disponible' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Silla 1B, primera clase, no disponible' })).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByRole('button', { name: 'Silla 1C, primera clase, reservada' })).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByRole('button', { name: 'Silla 1D, primera clase, la mía' })).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByRole('button', { name: 'Silla 3A, económica, disponible, espacio extra para piernas' })).toBeInTheDocument()
  })

  it('al pulsar una silla disponible avisa su id y queda marcada como elegida', async () => {
    const onSelect = vi.fn()
    const { rerender } = render(<MapaAsientos asientos={asientos} onSelect={onSelect} />)
    await userEvent.click(screen.getByRole('button', { name: /^Silla 3B,/ }))
    expect(onSelect).toHaveBeenCalledWith(112)
    rerender(<MapaAsientos asientos={asientos} seleccion={112} onSelect={onSelect} />)
    expect(screen.getByRole('button', { name: 'Silla 3B, económica, elegida' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('las sillas no disponibles, reservadas o propias no se pueden elegir', async () => {
    const onSelect = vi.fn()
    render(<MapaAsientos asientos={asientos} onSelect={onSelect} />)
    for (const n of ['1B', '1C', '1D']) await userEvent.click(screen.getByRole('button', { name: new RegExp(`^Silla ${n},`) }))
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('se maneja con teclado (Enter y barra espaciadora)', async () => {
    const onSelect = vi.fn()
    render(<MapaAsientos asientos={asientos} onSelect={onSelect} />)
    screen.getByRole('button', { name: /^Silla 3C,/ }).focus()
    await userEvent.keyboard('{Enter}')
    await userEvent.keyboard(' ')
    expect(onSelect).toHaveBeenCalledTimes(2)
  })

  it('en solo lectura (ya hizo check-in o ya cambió) ninguna silla responde', async () => {
    const onSelect = vi.fn()
    render(<MapaAsientos asientos={asientos} readOnly onSelect={onSelect} />)
    await userEvent.click(screen.getByRole('button', { name: /^Silla 3B,/ }))
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('las sillas de otra clase se ven pero no se eligen', async () => {
    const onSelect = vi.fn()
    render(<MapaAsientos asientos={asientos} onSelect={onSelect} />)
    expect(screen.getByRole('button', { name: /^Silla 1A,/ })).toHaveAttribute('aria-disabled', 'true')
    await userEvent.click(screen.getByRole('button', { name: /^Silla 1A,/ }))
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('la leyenda muestra los cinco estados visuales, más «Elegida»', () => {
    render(<MapaAsientos asientos={asientos} />)
    const legend = screen.getByRole('list', { name: 'Leyenda del mapa' })
    for (const t of ['Disponible', 'No disponible', 'Reservada', 'La mía', 'Elegida', 'Espacio extra para piernas']) expect(legend).toHaveTextContent(t)
  })
})
