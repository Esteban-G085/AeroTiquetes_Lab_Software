import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import AppRouter from '@/routes/AppRouter'
import { ApiError } from '@/services/apiError'
import { renderWithProviders, seedSession } from '@/test/helpers'
import * as api from '../api'

vi.mock('../api')

const RESUMENES = [
  {
    id: 1, motivo: 'consulta', asunto: 'Consulta sobre reserva', estado: 'abierto',
    creado_en: '2027-03-01T15:00:00Z', autor: { nombre: 'Ana Gómez' },
    ultima_entrada: { id: 2, lado: 'administrador', contenido: 'Sí, escríbenos el código de reserva.', creado_en: '2027-03-02T10:00:00Z', administrador: { nombre: 'Administrador 2' } },
    total_entradas: 2, sin_respuesta_admin: false,
  },
  {
    id: 2, motivo: 'equipaje', asunto: 'Pregunta sobre equipaje', estado: 'cerrado',
    creado_en: '2027-03-03T09:00:00Z', autor: { nombre: 'Ana Gómez' },
    ultima_entrada: { id: 5, lado: 'administrador', contenido: 'Ya cerramos tu caso.', creado_en: '2027-03-04T09:00:00Z', administrador: { nombre: 'Administrador 2' } },
    total_entradas: 4, sin_respuesta_admin: false,
  },
]

const HILO_ABIERTO = {
  id: 1, motivo: 'consulta', asunto: 'Consulta sobre reserva', estado: 'abierto',
  creado_en: '2027-03-01T15:00:00Z', autor: { nombre: 'Ana Gómez' }, cerrado_en: null, cerrado_por: null,
  entradas: [
    { id: 1, lado: 'cliente', contenido: '¿Puedo modificar los datos del viajero?', creado_en: '2027-03-01T15:00:00Z', administrador: null },
    { id: 2, lado: 'administrador', contenido: 'Sí, escríbenos el código de reserva.', creado_en: '2027-03-02T10:00:00Z', administrador: { nombre: 'Administrador 2' } },
  ],
}

const HILO_CERRADO = { ...HILO_ABIERTO, id: 2, asunto: 'Pregunta sobre equipaje', estado: 'cerrado', cerrado_por: { nombre: 'Admin 2' } }

describe('MensajesPage — el cliente abre chats con motivo (HU32 / HU33)', () => {
  beforeEach(() => {
    seedSession({ rol: 'cliente' }, { nombres: 'Ana' })
    api.listarMisMensajes.mockResolvedValue(RESUMENES)
    api.obtenerConversacion.mockImplementation(async (id) => (Number(id) === 2 ? HILO_CERRADO : HILO_ABIERTO))
  })
  const open = async () => {
    renderWithProviders(<AppRouter />, { route: '/mensajes' })
    await screen.findByRole('heading', { name: 'Mensajes a la aerolínea' })
    await screen.findByRole('article', { name: 'Chat: Consulta sobre reserva' })
  }

  it('muestra motivo, estado y última entrada de cada chat', async () => {
    await open()
    const abierto = screen.getByRole('article', { name: 'Chat: Consulta sobre reserva' })
    expect(within(abierto).getByText('Consulta general')).toBeInTheDocument()
    expect(within(abierto).getByText('Abierto')).toBeInTheDocument()
    expect(within(abierto).getByText(/Sí, escríbenos el código de reserva/)).toBeInTheDocument()
    const cerrado = screen.getByRole('article', { name: 'Chat: Pregunta sobre equipaje' })
    expect(within(cerrado).getByText('Equipaje')).toBeInTheDocument()
    expect(within(cerrado).getByText('Cerrado')).toBeInTheDocument()
  })

  it('valida motivo, asunto y mensaje antes de publicar', async () => {
    await open()
    await userEvent.click(screen.getByRole('button', { name: 'Publicar mensaje' }))
    expect(await screen.findAllByText('Este campo es obligatorio.')).toHaveLength(3)
    expect(api.publicarMensaje).not.toHaveBeenCalled()
  })

  it('publica el chat con el motivo elegido y limpia el formulario', async () => {
    api.publicarMensaje.mockResolvedValue({ id: 3 })
    await open()
    await userEvent.selectOptions(screen.getByLabelText('Motivo'), 'facturacion')
    await userEvent.type(screen.getByLabelText('Asunto'), 'Cambio de fecha')
    await userEvent.type(screen.getByLabelText('Mensaje'), 'Quiero cambiar la fecha de mi vuelo, ¿es posible?')
    await userEvent.click(screen.getByRole('button', { name: 'Publicar mensaje' }))
    expect(api.publicarMensaje).toHaveBeenCalledWith({
      motivo: 'facturacion', asunto: 'Cambio de fecha', contenido: 'Quiero cambiar la fecha de mi vuelo, ¿es posible?',
    })
    expect(await screen.findByText(/Abrimos tu chat/)).toBeInTheDocument()
    expect(screen.getByLabelText('Asunto')).toHaveValue('')
    expect(api.listarMisMensajes).toHaveBeenCalledTimes(2)
  })

  it('pinta en su campo el error del backend', async () => {
    api.publicarMensaje.mockRejectedValue(new ApiError({ status: 422, message: 'Datos inválidos', fields: { asunto: 'Ese asunto no es válido.' } }))
    await open()
    await userEvent.selectOptions(screen.getByLabelText('Motivo'), 'consulta')
    await userEvent.type(screen.getByLabelText('Asunto'), 'Asunto válido')
    await userEvent.type(screen.getByLabelText('Mensaje'), 'Un mensaje de suficiente largo')
    await userEvent.click(screen.getByRole('button', { name: 'Publicar mensaje' }))
    expect(await screen.findByText('Ese asunto no es válido.')).toBeInTheDocument()
  })

  it('filtra sus chats por motivo y estado', async () => {
    await open()
    await userEvent.selectOptions(screen.getByLabelText('Filtrar por motivo'), 'queja')
    await waitFor(() => expect(api.listarMisMensajes).toHaveBeenLastCalledWith({ motivo: 'queja', estado: '' }))
    await userEvent.selectOptions(screen.getByLabelText('Filtrar por estado'), 'cerrado')
    await waitFor(() => expect(api.listarMisMensajes).toHaveBeenLastCalledWith({ motivo: 'queja', estado: 'cerrado' }))
  })

  it('abre el hilo, ve las entradas de ambos lados y puede escribir', async () => {
    api.agregarEntradaCliente.mockResolvedValue({ ...HILO_ABIERTO, entradas: [...HILO_ABIERTO.entradas, { id: 3, lado: 'cliente', contenido: 'Gracias', creado_en: '2027-03-02T11:00:00Z', administrador: null }] })
    await open()
    await userEvent.click(screen.getByRole('button', { name: 'Abrir chat: Consulta sobre reserva' }))
    const hilo = await screen.findByRole('region', { name: 'Chat: Consulta sobre reserva' })
    expect(within(hilo).getByText('¿Puedo modificar los datos del viajero?')).toBeInTheDocument()
    expect(within(hilo).getByText('Sí, escríbenos el código de reserva.')).toBeInTheDocument()
    await userEvent.type(within(hilo).getByLabelText('Tu mensaje'), 'Gracias')
    await userEvent.click(within(hilo).getByRole('button', { name: 'Enviar mensaje' }))
    expect(api.agregarEntradaCliente).toHaveBeenCalledWith(1, 'Gracias')
    expect(await within(hilo).findByText('Gracias')).toBeInTheDocument()
  })

  it('un chat cerrado se ve en solo lectura', async () => {
    await open()
    await userEvent.click(screen.getByRole('button', { name: 'Abrir chat: Pregunta sobre equipaje' }))
    const hilo = await screen.findByRole('region', { name: 'Chat: Pregunta sobre equipaje' })
    expect(within(hilo).getByText(/El historial queda en solo lectura/)).toBeInTheDocument()
    expect(within(hilo).queryByRole('textbox')).not.toBeInTheDocument()
  })

  it('sin chats explica cómo empezar', async () => {
    api.listarMisMensajes.mockResolvedValue([])
    renderWithProviders(<AppRouter />, { route: '/mensajes' })
    await screen.findByRole('heading', { name: 'Mensajes a la aerolínea' })
    expect(await screen.findByText('Aún no tienes chats')).toBeInTheDocument()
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

describe('AdminMensajesPage — bandeja, hilo y cierre (HU33)', () => {
  beforeEach(() => {
    seedSession({ rol: 'administrador' }, { nombre: 'Jose' })
    api.listarMensajesAdmin.mockResolvedValue({ total: 2, pagina: 1, tamano: 50, items: RESUMENES })
    api.obtenerEstadisticasBandeja.mockResolvedValue({ total: 2, abiertos: 1, cerrados: 1, sin_responder: 1, respondidos: 1 })
    api.obtenerConversacion.mockImplementation(async (id) => (Number(id) === 2 ? HILO_CERRADO : HILO_ABIERTO))
  })
  const open = async () => {
    renderWithProviders(<AppRouter />, { route: '/admin/mensajes' })
    await screen.findByRole('heading', { name: 'Mensajes de clientes' })
    await screen.findByRole('article', { name: 'Chat: Consulta sobre reserva' })
  }

  it('abre en Sin responder y cierra el hilo al cambiar cualquier filtro', async () => {
    await open()
    expect(screen.getByRole('button', { name: 'Sin responder' })).toHaveAttribute('aria-pressed', 'true')
    expect(api.listarMensajesAdmin).toHaveBeenCalledWith({ motivo: '', estado: '', sin_responder: true, pagina: 1, tamano: 50 })
    await userEvent.click(screen.getByRole('button', { name: 'Abrir chat: Consulta sobre reserva' }))
    expect(await screen.findByRole('region', { name: 'Chat: Consulta sobre reserva' })).toBeInTheDocument()
    await userEvent.selectOptions(screen.getByLabelText('Filtrar por estado'), 'cerrado')
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Chat: Consulta sobre reserva' })).not.toBeInTheDocument())
    await userEvent.click(screen.getByRole('button', { name: 'Abrir chat: Consulta sobre reserva' }))
    expect(await screen.findByRole('region', { name: 'Chat: Consulta sobre reserva' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Todos' }))
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Chat: Consulta sobre reserva' })).not.toBeInTheDocument())
    await waitFor(() => expect(api.listarMensajesAdmin).toHaveBeenLastCalledWith({ motivo: '', estado: 'cerrado', sin_responder: false, pagina: 1, tamano: 50 }))
  })

  it('filtra por motivo, estado y sin responder', async () => {
    await open()
    await userEvent.click(screen.getByRole('button', { name: 'Sin responder' }))
    await waitFor(() => expect(api.listarMensajesAdmin).toHaveBeenLastCalledWith({ motivo: '', estado: '', sin_responder: true, pagina: 1, tamano: 50 }))
    await userEvent.selectOptions(screen.getByLabelText('Filtrar por motivo'), 'consulta')
    await waitFor(() => expect(api.listarMensajesAdmin).toHaveBeenLastCalledWith({ motivo: 'consulta', estado: '', sin_responder: true, pagina: 1, tamano: 50 }))
  })

  it('si fallan los contadores avisa y permite reintentar', async () => {
    api.obtenerEstadisticasBandeja
      .mockRejectedValueOnce(new Error('fallo de red'))
      .mockResolvedValue({ total: 2, abiertos: 1, cerrados: 1, sin_responder: 1, respondidos: 1 })
    await open()
    expect(await screen.findByText(/No pudimos cargar los contadores/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    await waitFor(() => expect(screen.getByText('Total')).toBeInTheDocument())
    expect(screen.queryByText(/No pudimos cargar los contadores/)).not.toBeInTheDocument()
  })

  it('responde dentro del hilo y recarga la bandeja', async () => {
    api.agregarEntradaAdmin.mockResolvedValue(HILO_ABIERTO)
    await open()
    await userEvent.click(screen.getByRole('button', { name: 'Abrir chat: Consulta sobre reserva' }))
    const hilo = await screen.findByRole('region', { name: 'Chat: Consulta sobre reserva' })
    await userEvent.type(within(hilo).getByLabelText('Tu respuesta'), 'Listo, revisa tu correo.')
    await userEvent.click(within(hilo).getByRole('button', { name: 'Enviar mensaje' }))
    expect(api.agregarEntradaAdmin).toHaveBeenCalledWith(1, 'Listo, revisa tu correo.')
    expect(api.listarMensajesAdmin).toHaveBeenCalledTimes(2)
  })

  it('cierra el chat en cualquier momento y el historial queda en solo lectura', async () => {
    api.cerrarChat.mockResolvedValue(HILO_CERRADO)
    await open()
    await userEvent.click(screen.getByRole('button', { name: 'Abrir chat: Consulta sobre reserva' }))
    const hilo = await screen.findByRole('region', { name: 'Chat: Consulta sobre reserva' })
    await userEvent.click(within(hilo).getByRole('button', { name: 'Cerrar chat' }))
    const dialog = await screen.findByRole('dialog', { name: 'Cerrar chat' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cerrar chat' }))
    expect(api.cerrarChat).toHaveBeenCalledWith(1)
    expect(await screen.findByText(/El historial queda en solo lectura/)).toBeInTheDocument()
  })

  it('abre el chat al pulsar la tarjeta, no solo el botón', async () => {
    await open()
    await userEvent.click(screen.getByRole('article', { name: 'Chat: Consulta sobre reserva' }))
    expect(await screen.findByRole('region', { name: 'Chat: Consulta sobre reserva' })).toBeInTheDocument()
    expect(api.obtenerConversacion).toHaveBeenCalledWith(1)
  })

  it('abre el hilo encima de la bandeja y marca la tarjeta seleccionada', async () => {
    await open()
    await userEvent.click(screen.getByRole('button', { name: 'Abrir chat: Consulta sobre reserva' }))
    const hilo = await screen.findByRole('region', { name: 'Chat: Consulta sobre reserva' })
    const tarjeta = screen.getByRole('article', { name: 'Chat: Consulta sobre reserva' })
    expect(tarjeta).toHaveAttribute('aria-current', 'true')
    expect(hilo.compareDocumentPosition(tarjeta) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('muestra el error si no se puede abrir el hilo, con opción de reintentar', async () => {
    api.obtenerConversacion.mockRejectedValueOnce(new Error('No se pudo abrir el chat.'))
    await open()
    await userEvent.click(screen.getByRole('button', { name: 'Abrir chat: Consulta sobre reserva' }))
    expect((await screen.findAllByText('No se pudo abrir el chat.')).length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: /reintentar/i })).toBeInTheDocument()
  })

  it('el administrador no inicia chats nuevos', async () => {
    await open()
    expect(screen.queryByRole('form', { name: 'Nuevo mensaje' })).not.toBeInTheDocument()
  })

  it('un cliente no entra a los mensajes de administración', async () => {
    seedSession({ rol: 'cliente' }, { nombres: 'Ana' })
    renderWithProviders(<AppRouter />, { route: '/admin/mensajes' })
    expect(await screen.findByText('No tienes acceso a esta sección')).toBeInTheDocument()
  })
})
