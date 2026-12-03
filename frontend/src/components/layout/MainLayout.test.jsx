import { screen } from '@testing-library/react'
import { Route, Routes } from 'react-router-dom'
import MainLayout from './MainLayout'
import { renderWithProviders, seedSession } from '@/test/helpers'
import { http } from '@/services/http'

// Regresión: MainLayout importaba ChatWidget como default (el default del módulo es el objeto
// de configuración del feature) y React fallaba con "Element type is invalid ... got: object".
// Este test monta MainLayout de verdad (sin mocks del módulo) para que ese error no vuelva a pasar.

beforeEach(() => {
  http.defaults.adapter = async (config) => ({ status: 200, data: {}, headers: {}, config })
})

function renderLayout() {
  return renderWithProviders(
    <Routes>
      <Route element={<MainLayout />}>
        <Route index element={<p>contenido de prueba</p>} />
      </Route>
    </Routes>,
  )
}

const botonChat = () => screen.queryByRole('button', { name: 'Abrir asistente de vuelo' })

describe('MainLayout', () => {
  it('cliente: se monta sin errores y muestra el chatbot', () => {
    seedSession({ rol: 'cliente' })
    renderLayout()
    expect(screen.getByText('contenido de prueba')).toBeInTheDocument()
    expect(botonChat()).toBeInTheDocument()
  })

  it('administrador: se monta y NO muestra el chatbot', () => {
    seedSession({ rol: 'administrador' })
    renderLayout()
    expect(screen.getByText('contenido de prueba')).toBeInTheDocument()
    expect(botonChat()).not.toBeInTheDocument()
  })

  it('root: se monta y NO muestra el chatbot', () => {
    seedSession({ rol: 'root' })
    renderLayout()
    expect(screen.getByText('contenido de prueba')).toBeInTheDocument()
    expect(botonChat()).not.toBeInTheDocument()
  })

  it('visitante sin sesión: se monta y NO muestra el chatbot', () => {
    renderLayout()
    expect(screen.getByText('contenido de prueba')).toBeInTheDocument()
    expect(botonChat()).not.toBeInTheDocument()
  })
})
