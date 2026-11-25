import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import AppRouter from '@/routes/AppRouter'
import { ApiError } from '@/services/apiError'
import { renderWithProviders, seedSession } from '@/test/helpers'
import * as api from '../api'

vi.mock('../api')

const MENSAJES = [
  {
    id: 3, id_cliente: 7, cliente: 'Ana Gómez', asunto: 'Consulta sobre mi vuelo',
    contenido: 'Hola, necesito ayuda con mi reserva.', creado_en: '2026-11-20T15:00:00Z',
    estado: 'sin_respuesta', respuestas: [],
  },
  {
    id: 2, id_cliente: 8, cliente: 'Luis Pérez', asunto: 'Reintegro pendiente',
    contenido: '¿Cuándo llega el reintegro?', creado_en: '2026-11-19T10:00:00Z',
    estado: 'respondido',
    respuestas: [{ id: 5, contenido: 'Ya fue enviado.', creada_en: '2026-11-20T09:00:00Z', administrador: 'Marta Admin' }],
  },
]

const abrir = async () => {
  renderWithProviders(<AppRouter />, { route: '/admin/mensajes' })
  await screen.findByText('Consulta sobre mi vuelo')
}

beforeEach(() => {
  sessionStorage.clear()
  seedSession({ rol: 'administrador' })
  api.listarMensajes.mockResolvedValue(MENSAJES)
})

describe('MensajesAdminPage (HU33)', () => {
  it('lista los mensajes con su estado y las respuestas recibidas', async () => {
    await abrir()
    expect(screen.getByText(/Ana Gómez/)).toBeInTheDocument()
    expect(screen.getByText('Sin respuesta')).toBeInTheDocument()
    expect(screen.getByText('Respondido')).toBeInTheDocument()
    expect(screen.getByText('Ya fue enviado.')).toBeInTheDocument()
    expect(screen.getAllByRole('textbox').map((t) => t.id)).toEqual(['ms-respuesta-3', 'ms-respuesta-2'])
  })

  it('envía la respuesta al mensaje elegido y recarga la bandeja', async () => {
    api.responderMensaje.mockResolvedValue({ id: 6, contenido: 'Hemos revisado tu caso.' })
    await abrir()

    const tarjeta = within(screen.getByRole('region', { name: 'Consulta sobre mi vuelo' }))
    await userEvent.type(tarjeta.getByLabelText('Responder al cliente'), 'Hemos revisado tu caso.')
    await userEvent.click(tarjeta.getByRole('button', { name: 'Enviar respuesta' }))

    await waitFor(() => expect(api.responderMensaje).toHaveBeenCalledWith(3, 'Hemos revisado tu caso.'))
    await waitFor(() => expect(api.listarMensajes).toHaveBeenCalledTimes(2))
  })

  it('no envía una respuesta vacía ni llama a la API', async () => {
    await abrir()
    const tarjeta = within(screen.getByRole('region', { name: 'Consulta sobre mi vuelo' }))
    await userEvent.click(tarjeta.getByRole('button', { name: 'Enviar respuesta' }))
    expect(await tarjeta.findByText(/Escribe la respuesta antes de enviarla/)).toBeInTheDocument()
    expect(api.responderMensaje).not.toHaveBeenCalled()
  })

  it('si falla la carga ofrece reintentar', async () => {
    api.listarMensajes.mockRejectedValueOnce(new ApiError({ status: 500, message: 'Falló el servidor' }))
    renderWithProviders(<AppRouter />, { route: '/admin/mensajes' })
    expect(await screen.findByText(/No se pudieron cargar los mensajes/)).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByText('Consulta sobre mi vuelo')).toBeInTheDocument()
  })

  it('un cliente no entra a la bandeja', async () => {
    sessionStorage.clear()
    seedSession({ rol: 'cliente' })
    renderWithProviders(<AppRouter />, { route: '/admin/mensajes' })
    expect(await screen.findByText('No tienes acceso a esta sección')).toBeInTheDocument()
    expect(api.listarMensajes).not.toHaveBeenCalled()
  })
})
