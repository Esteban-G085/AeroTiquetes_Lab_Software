import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import AppRouter from '@/routes/AppRouter'
import { ApiError } from '@/services/apiError'
import { renderWithProviders, seedSession } from '@/test/helpers'
import * as api from '../api'

vi.mock('../api')

const MENSAJES = [
  { id: 1, asunto: 'Consulta sobre reserva', contenido: '¿Puedo modificar los datos del viajero?', creado_en: '2027-03-01T15:00:00Z',
    respuesta: { contenido: 'Sí, escríbenos el código de reserva.', creada_en: '2027-03-02T10:00:00Z', administrador: { nombre: 'Administrador 2' } } },
  { id: 2, asunto: 'Pregunta sobre equipaje', contenido: '¿Cuántos kilos puedo llevar en cabina?', creado_en: '2027-03-03T09:00:00Z', respuesta: null },
]

describe('MensajesPage — el cliente (HU32 / HU33)', () => {
  beforeEach(() => {
    seedSession({ rol: 'cliente' }, { nombres: 'Ana' })
    api.listarMisMensajes.mockResolvedValue(MENSAJES)
  })
  const open = async () => {
    renderWithProviders(<AppRouter />, { route: '/mensajes' })
    await screen.findByRole('heading', { name: 'Mensajes a la aerolínea' })
  }

  it('muestra sus mensajes con el estado y quién respondió', async () => {
    await open()
    const resp = await screen.findByRole('article', { name: 'Mensaje: Consulta sobre reserva' })
    expect(within(resp).getByText('Respondido')).toBeInTheDocument()
    expect(within(resp).getByText('Administrador 2')).toBeInTheDocument()
    expect(within(resp).getByText('Sí, escríbenos el código de reserva.')).toBeInTheDocument()
    const pend = screen.getByRole('article', { name: 'Mensaje: Pregunta sobre equipaje' })
    expect(within(pend).getByText('Sin respuesta')).toBeInTheDocument()
  })

  it('valida asunto y mensaje antes de publicar', async () => {
    await open()
    await userEvent.click(screen.getByRole('button', { name: 'Publicar mensaje' }))
    expect(await screen.findAllByText('Este campo es obligatorio.')).toHaveLength(2)
    expect(api.publicarMensaje).not.toHaveBeenCalled()
  })

  it('publica el mensaje, limpia el formulario y recarga la lista', async () => {
    api.publicarMensaje.mockResolvedValue({ id: 3 })
    await open()
    await userEvent.type(screen.getByLabelText('Asunto'), 'Cambio de fecha')
    await userEvent.type(screen.getByLabelText('Mensaje'), 'Quiero cambiar la fecha de mi vuelo, ¿es posible?')
    await userEvent.click(screen.getByRole('button', { name: 'Publicar mensaje' }))
    expect(api.publicarMensaje).toHaveBeenCalledWith({ asunto: 'Cambio de fecha', contenido: 'Quiero cambiar la fecha de mi vuelo, ¿es posible?' })
    expect(await screen.findByText(/Publicamos tu mensaje/)).toBeInTheDocument()
    expect(screen.getByLabelText('Asunto')).toHaveValue('')
    expect(api.listarMisMensajes).toHaveBeenCalledTimes(2)
  })

  it('pinta en su campo el error del backend', async () => {
    api.publicarMensaje.mockRejectedValue(new ApiError({ status: 422, message: 'Datos inválidos', fields: { asunto: 'Ese asunto no es válido.' } }))
    await open()
    await userEvent.type(screen.getByLabelText('Asunto'), 'Asunto válido')
    await userEvent.type(screen.getByLabelText('Mensaje'), 'Un mensaje de suficiente largo')
    await userEvent.click(screen.getByRole('button', { name: 'Publicar mensaje' }))
    expect(await screen.findByText('Ese asunto no es válido.')).toBeInTheDocument()
  })

  it('sin mensajes explica cómo empezar', async () => {
    api.listarMisMensajes.mockResolvedValue([])
    await open()
    expect(await screen.findByText('Aún no has publicado mensajes')).toBeInTheDocument()
  })

  it('un visitante debe iniciar sesión y un administrador no publica mensajes', async () => {
    sessionStorage.clear()
    renderWithProviders(<AppRouter />, { route: '/mensajes' })
    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument()
    seedSession({ rol: 'administrador' })
    renderWithProviders(<AppRouter />, { route: '/mensajes' })
    expect(await screen.findByText('No tienes acceso a esta sección')).toBeInTheDocument()
  })
})

describe('AdminMensajesPage — el administrador solo responde (HU33)', () => {
  beforeEach(() => {
    seedSession({ rol: 'administrador' }, { nombre: 'Jose' })
    api.listarMensajesAdmin.mockResolvedValue(MENSAJES.map((m) => ({ ...m, autor: { nombre: 'María Gómez' } })))
  })
  const open = async () => {
    renderWithProviders(<AppRouter />, { route: '/admin/mensajes' })
    await screen.findByRole('heading', { name: 'Mensajes de clientes' })
  }

  it('por defecto muestra los mensajes sin responder; «Todos» muestra también los respondidos', async () => {
    await open()
    expect(await screen.findByText('Pregunta sobre equipaje')).toBeInTheDocument()
    expect(screen.queryByText('Consulta sobre reserva')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Todos' }))
    expect(screen.getByText('Consulta sobre reserva')).toBeInTheDocument()
  })

  it('responde un mensaje: valida, envía el contenido y recarga', async () => {
    api.responderMensaje.mockResolvedValue({})
    await open()
    await userEvent.click(await screen.findByRole('button', { name: 'Responder: Pregunta sobre equipaje' }))
    const form = screen.getByRole('form', { name: 'Responder: Pregunta sobre equipaje' })
    await userEvent.click(within(form).getByRole('button', { name: 'Enviar respuesta' }))
    expect(await within(form).findByText('Este campo es obligatorio.')).toBeInTheDocument()
    expect(api.responderMensaje).not.toHaveBeenCalled()
    await userEvent.type(within(form).getByLabelText('Tu respuesta'), 'Puedes llevar hasta 10 kg en cabina.')
    await userEvent.click(within(form).getByRole('button', { name: 'Enviar respuesta' }))
    expect(api.responderMensaje).toHaveBeenCalledWith(2, 'Puedes llevar hasta 10 kg en cabina.')
    expect(api.listarMensajesAdmin).toHaveBeenCalledTimes(2)
  })

  it('un mensaje ya respondido no ofrece responder otra vez', async () => {
    await open()
    await userEvent.click(await screen.findByRole('button', { name: 'Todos' }))
    expect(screen.queryByRole('button', { name: 'Responder: Consulta sobre reserva' })).not.toBeInTheDocument()
  })

  it('el administrador no inicia mensajes: no hay formulario de nuevo mensaje', async () => {
    await open()
    expect(screen.queryByRole('form', { name: 'Nuevo mensaje' })).not.toBeInTheDocument()
  })

  it('un cliente no entra a los mensajes de administración', async () => {
    seedSession({ rol: 'cliente' }, { nombres: 'Ana' })
    renderWithProviders(<AppRouter />, { route: '/admin/mensajes' })
    expect(await screen.findByText('No tienes acceso a esta sección')).toBeInTheDocument()
  })
})
