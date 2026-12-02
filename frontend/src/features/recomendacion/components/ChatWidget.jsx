import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button, Input } from '@/components/ui'
import { useToast } from '@/components/feedback'
import { FlightCard } from '@/components/travel'
import { enviarMensajeChatbot } from '../api'
import { adaptarVueloRecomendacion } from '../adaptadores'
import { validarMensajeChatbot } from '../rules'
import '../recomendacion.css'

/** HU44-HU46 — Widget de chatbot embebido y responsive. Solo cliente con sesión.
 *
 * El historial de texto vive solo en la sesión del front (sessionStorage). Nada se
 * persiste en el backend ni en logs (D6). El bot no ejecuta compras ni pagos (D5, D7).
 * Los vuelos, sugerencias y enlaces de cada respuesta se muestran bajo el mensaje
 * del bot que los generó.
 */
export default function ChatWidget({ abiertoPorDefecto = false }) {
  const toast = useToast()
  const [abierto, setAbierto] = useState(abiertoPorDefecto)
  const [mensaje, setMensaje] = useState('')
  const [burbujas, setBurbujas] = useState([])
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState('')
  const scrollRef = useRef(null)
  const inputRef = useRef(null)

  // Burbuja: { id, rol, texto, vuelos?, sugerencias?, enlaces?, ciudades? }
  // El historial enviado al backend es solo [{ rol, texto }] (contrato del API).

  // Cargar historial de texto de sessionStorage al abrir
  useEffect(() => {
    if (abierto) {
      try {
        const guardado = sessionStorage.getItem('chatbot_historial')
        if (guardado) {
          const historial = JSON.parse(guardado)
          setBurbujas(historial.map((t) => ({ id: Date.now() + Math.random(), rol: t.rol, texto: t.texto })))
        }
      } catch {
        setBurbujas([])
      }
      inputRef.current?.focus()
    }
  }, [abierto])

  // Guardar historial de texto al cambiar (solo texto, para no crecer sessionStorage)
  useEffect(() => {
    try {
      const soloTexto = burbujas.map((b) => ({ rol: b.rol, texto: b.texto }))
      sessionStorage.setItem('chatbot_historial', JSON.stringify(soloTexto))
    } catch {
      // sessionStorage no disponible: continuar sin guardar
    }
  }, [burbujas])

  // Scroll automático al final
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' })
  }, [burbujas])

  const historialParaEnviar = burbujas.map((b) => ({ rol: b.rol, texto: b.texto }))

  const enviar = async (e) => {
    e.preventDefault()
    setError('')
    const { errores } = validarMensajeChatbot({ mensaje, historial: historialParaEnviar })
    if (Object.keys(errores).length) {
      setError(errores.mensaje || errores.historial || 'Mensaje inválido.')
      return
    }
    setCargando(true)
    const idUsuario = Date.now()
    const burbujaUsuario = { id: idUsuario, rol: 'usuario', texto: mensaje }
    setBurbujas((prev) => [...prev, burbujaUsuario])
    setMensaje('')
    try {
      const respuesta = await enviarMensajeChatbot({ mensaje, historial: historialParaEnviar })
      const burbujaBot = {
        id: Date.now(),
        rol: 'bot',
        texto: respuesta.respuesta,
        vuelos: respuesta.vuelos ?? [],
        sugerencias: respuesta.sugerencias ?? [],
        enlaces: respuesta.enlaces ?? [],
        ciudades: respuesta.ciudades ?? [],
      }
      setBurbujas((prev) => [...prev, burbujaBot])
      if (respuesta.vuelos && respuesta.vuelos.length > 0) {
        toast.success(`Encontré ${respuesta.vuelos.length} vuelo${respuesta.vuelos.length !== 1 ? 's' : ''}.`)
      }
    } catch (err) {
      setError(err?.message ?? 'No se pudo enviar el mensaje. Intenta de nuevo.')
      setBurbujas((prev) => prev.filter((b) => b.id !== idUsuario))
    } finally {
      setCargando(false)
    }
  }

  const usarSugerencia = (texto) => {
    setMensaje(texto)
    inputRef.current?.focus()
  }

  const limpiar = () => {
    setBurbujas([])
    try {
      sessionStorage.removeItem('chatbot_historial')
    } catch {
      // ignorar
    }
  }

  if (!abierto) {
    return (
      <button
        type="button"
        className="chat-widget__toggle"
        aria-label="Abrir asistente de vuelo"
        onClick={() => setAbierto(true)}
      >
        <span aria-hidden="true">💬</span>
      </button>
    )
  }

  const renderVuelos = (vuelos) =>
    vuelos.map((fila) => {
      const v = adaptarVueloRecomendacion(fila)
      return (
        <FlightCard
          key={v.id}
          codigo={v.codigo}
          origen={{ ciudad: v.origen?.ciudad || '', codigo: v.origen?.codigo || '' }}
          destino={{ ciudad: v.destino?.ciudad || '', codigo: v.destino?.codigo || '' }}
          salida={v.salida}
          llegada={v.llegada}
          salidaZona={v.salida_zona || 'America/Bogota'}
          llegadaZona={v.llegada_zona || 'America/Bogota'}
          duracionMin={v.duracion_min}
          precio={v.precio}
          moneda="COP"
          action={
            <Link
              to={`/vuelos/${v.id}`}
              className="btn btn-outline-primary btn-sm"
            >
              Ver detalle
            </Link>
          }
        />
      )
    })

  return (
    <div className="chat-widget">
      <div className="chat-widget__header">
        <h3 className="chat-widget__titulo">Asistente de vuelo</h3>
        <button
          type="button"
          className="chat-widget__cerrar"
          aria-label="Cerrar asistente"
          onClick={() => setAbierto(false)}
        >
          ✕
        </button>
      </div>

      <div className="chat-widget__mensajes" ref={scrollRef}>
        {burbujas.length === 0 && (
          <div className="chat-widget__vacio">
            <p>Hola. Soy el asistente de AeroTiquetes. Puedo mostrarte vuelos, corregir rutas y explicarte cómo buscar y comprar. ¿Qué necesitas?</p>
            <div className="chat-widget__sugerencias-iniciales">
              {['¿Qué vuelos hay disponibles?', '¿Cómo busco un vuelo?', '¿Cómo compro un tiquete?', '¿Qué ciudades tienen vuelos?'].map((s) => (
                <button
                  key={s}
                  type="button"
                  className="chat-widget__sugerencia"
                  onClick={() => usarSugerencia(s)}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {burbujas.map((b) => (
          <div key={b.id} className={`chat-widget__mensaje chat-widget__mensaje--${b.rol}`}>
            <span className="chat-widget__autor">{b.rol === 'usuario' ? 'Tú' : 'Asistente'}</span>
            <p className="chat-widget__texto" style={{ whiteSpace: 'pre-line' }}>{b.texto}</p>
            {b.rol === 'bot' && b.vuelos && b.vuelos.length > 0 && (
              <div className="chat-widget__vuelos">
                <p className="chat-widget__vuelos-titulo">Vuelos disponibles:</p>
                <div className="chat-widget__vuelos-lista">{renderVuelos(b.vuelos)}</div>
              </div>
            )}
            {b.rol === 'bot' && b.sugerencias && b.sugerencias.length > 0 && (
              <div className="chat-widget__sugerencias">
                {b.sugerencias.map((s, i) => (
                  <button
                    key={i}
                    type="button"
                    className="chat-widget__sugerencia"
                    onClick={() => usarSugerencia(s)}
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}
            {b.rol === 'bot' && b.enlaces && b.enlaces.length > 0 && (
              <div className="chat-widget__enlaces">
                {b.enlaces.map((enlace, i) => (
                  <a key={i} href={enlace.ruta} className="chat-widget__enlace" rel="noopener noreferrer">
                    {enlace.texto}
                  </a>
                ))}
              </div>
            )}
            {b.rol === 'bot' && b.ciudades && b.ciudades.length > 0 && (
              <div className="chat-widget__ciudades">
                <p className="chat-widget__vuelos-titulo">Ciudades disponibles:</p>
                <div className="chat-widget__vuelos-lista">
                  {b.ciudades.map((c) => (
                    <span key={c.codigo} className="chat-widget__ciudad">{c.nombre} ({c.codigo})</span>
                  ))}
                </div>
              </div>
            )}
          </div>
        ))}
        {cargando && (
          <div className="chat-widget__mensaje chat-widget__mensaje--bot">
            <span className="chat-widget__autor">Asistente</span>
            <div className="chat-widget__escribiendo">Escribiendo…</div>
          </div>
        )}
        {error && (
          <div className="chat-widget__error">{error}</div>
        )}
      </div>

      <form className="chat-widget__form" onSubmit={enviar} noValidate>
        <Input
          label="Escribe tu mensaje"
          value={mensaje}
          onChange={(e) => setMensaje(e.target.value)}
          placeholder="Ej. vuelos de Bogotá a Medellín el 15 de diciembre"
          error={error}
          disabled={cargando}
        />
        <div className="chat-widget__acciones">
          <Button type="submit" variant="primary" loading={cargando} disabled={cargando || !mensaje.trim()}>
            Enviar
          </Button>
          <Button type="button" variant="outline-secondary" size="sm" onClick={limpiar}>
            Nuevo chat
          </Button>
        </div>
      </form>
    </div>
  )
}
