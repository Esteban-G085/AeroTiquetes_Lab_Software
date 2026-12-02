import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { EmptyState, ErrorState } from '@/components/feedback'
import { Badge, Button, Card } from '@/components/ui'
import { PageHeader } from '@/components/layout'
import { FlightCard } from '@/components/travel'
import { ROLES } from '@/config/roles'
import { useAuth } from '@/context/AuthContext'
import { formatDate, formatTime } from '@/utils/format'
import { listarRecomendaciones } from '../api'
import { etiquetaRecomendacion, esPersonalizada, validarLimite } from '../rules'
import '../recomendacion.css'

/** HU43 — Página de recomendaciones de vuelos (solo cliente con sesión). */
export default function RecomendacionesPage() {
  const { rol } = useAuth()
  const [datos, setDatos] = useState(null)
  const [status, setStatus] = useState('loading') // loading | ready | empty | error
  const [limite, setLimite] = useState(validarLimite(6))

  const esCliente = rol === ROLES.CLIENTE

  const cargar = useCallback(async () => {
    if (!esCliente) return
    setStatus('loading')
    try {
      const respuesta = await listarRecomendaciones({ limite })
      setDatos(respuesta)
      setStatus(respuesta.items.length === 0 ? 'empty' : 'ready')
    } catch {
      setStatus('error')
    }
  }, [esCliente, limite])

  useEffect(() => {
    cargar()
  }, [cargar])

  const personalizada = esPersonalizada(datos?.tipo)
  const items = datos?.items ?? []

  return (
    <div className="rec-page">
      <a href="#contenido-principal" className="skip-link">Saltar al contenido principal</a>

      <BackLink to="/">Volver al inicio</BackLink>

      <PageHeader
        eyebrow="Recomendaciones"
        title={etiquetaRecomendacion(datos?.tipo)}
        subtitle={datos?.mensaje ?? (personalizada ? 'Rutas sugeridas a partir de tus compras y búsquedas.' : 'Todavía no tenemos suficiente historial tuyo: estas son las rutas más populares con vuelos disponibles.')}
        actions={
          esCliente && (
            <Button type="button" variant="outline-secondary" size="sm" onClick={() => setLimite(validarLimite(12))}>
              Ver más ({limite === 6 ? 12 : 6})
            </Button>
          )
        }
      />

      <main id="contenido-principal" tabIndex={-1}>
        {status === 'loading' && (
          <div className="rec-skeleton" role="status" aria-label="Cargando recomendaciones" aria-live="polite">
            <div className="rec-card-skeleton" />
            <div className="rec-card-skeleton" />
            <div className="rec-card-skeleton" />
          </div>
        )}

        {status === 'error' && (
          <ErrorState
            message="No se pudieron cargar las recomendaciones. Intenta de nuevo más tarde."
            onRetry={cargar}
          />
        )}

        {status === 'empty' && (
          <EmptyState
            title={personalizada ? 'No hay rutas para recomendarte aún' : 'No hay vuelos disponibles'}
            message={
              personalizada
                ? 'Cuando compres o busques vuelos, te sugeriremos rutas basadas en tu historial.'
                : 'Intenta de nuevo más tarde.'
            }
            actions={
              esCliente && (
                <Button as={Link} to="/" variant="primary">
                  Ir al buscador
                </Button>
              )
            }
          />
        )}

        {status === 'ready' && items.length > 0 && (
          <section aria-label="Lista de recomendaciones">
            <div className="rec-grid">
              {items.map((item) => {
                const v = item.vuelo
                const tienePromo = v.promocion?.porcentaje && v.promocion.porcentaje > 0
                const precioOriginal = tienePromo ? v.costo : null
                const promoTexto = tienePromo ? `Descuento del ${v.promocion.porcentaje}%` : null
                const motivos = []
                if (item.compras > 0) motivos.push(`${item.compras} compra${item.compras > 1 ? 's' : ''}`)
                if (item.busquedas > 0) motivos.push(`${item.busquedas} búsqueda${item.busquedas > 1 ? 's' : ''}`)
                const detalle = motivos.length > 0 ? `Basado en ${motivos.join(' y ')}.` : undefined

                return (
                  <article key={v.id} className="rec-card" aria-labelledby={`rec-titulo-${v.id}`}>
                    <Card as="section" className="rec-card__body">
                      <div className="rec-card__meta">
                        <Badge tone={personalizada ? 'success' : 'neutral'}>
                          {item.motivo}
                        </Badge>
                        {tienePromo && <Badge tone="danger">{promoTexto}</Badge>}
                        <span className="rec-card__puntaje">Puntaje: {(item.puntaje * 100).toFixed(0)}%</span>
                      </div>

                      <FlightCard
                        codigo={v.codigo}
                        origen={{ ciudad: v.origen?.ciudad || '', codigo: v.origen?.codigo || '' }}
                        destino={{ ciudad: v.destino?.ciudad || '', codigo: v.destino?.codigo || '' }}
                        salida={v.salida_utc}
                        llegada={v.llegada_utc}
                        salidaZona={v.origen?.zona_horaria || 'America/Bogota'}
                        llegadaZona={v.destino?.zona_horaria || 'America/Bogota'}
                        duracionMin={v.duracion_min}
                        precio={v.precio_efectivo ?? v.costo_efectivo ?? v.costo ?? 0}
                        precioOriginal={precioOriginal}
                        moneda="COP"
                        etiqueta={personalizada ? item.motivo : undefined}
                        detalles={detalle}
                        action={
                          <Button
                            as={Link}
                            to={`/vuelos/${v.id}`}
                            variant="primary"
                            size="sm"
                            className="rec-card__ver"
                          >
                            Ver vuelo
                          </Button>
                        }
                      />

                      <div className="rec-card__footer">
                        <p className="rec-card__fecha">
                          Sale el {formatDate(v.salida_utc, v.origen?.zona_horaria || 'America/Bogota')} a las{' '}
                          {formatTime(v.salida_utc, v.origen?.zona_horaria || 'America/Bogota')}
                        </p>
                        {v.tiquetes_vendidos != null && (
                          <span className="rec-card__cupos">{v.tiquetes_vendidos} tiquete{v.tiquetes_vendidos !== 1 ? 's' : ''} vendidos</span>
                        )}
                      </div>
                    </Card>
                  </article>
                )
              })}
            </div>
          </section>
        )}
      </main>
    </div>
  )
}
