import { Link } from 'react-router-dom'
import { EmptyState } from '@/components/feedback'
import { Paginacion } from '@/components/ui'
import { FlightCard } from '@/components/travel'
import { TIPO_LABEL } from '@/domain/estados'
import { disponibilidadTexto } from '@/domain/vuelo'
import { formatPrice } from '@/utils/format'

/** Contrato canónico (`promocion.porcentaje`), con alias del panel B2 por compatibilidad. */
const descuentoDe = (vuelo) => Number(vuelo?.promocion?.porcentaje ?? vuelo?.promocion_porcentaje ?? 0)

/**
 * Resultados de la búsqueda (HU5). Muestra la página actual de vuelos programados con salida futura
 * —la falta de cupo no los oculta, solo se advierte en la tarjeta (D13)— con la información
 * completa que exige la historia: código, ruta, salida, llegada en hora local, duración,
 * tarifa cobrada (`precio_efectivo`, segun la clase pedida) y disponibilidad por clase.
 */
export default function FlightResults({ vuelos = [], total, pagina = 1, tamano = 50, onPagina, clase = '', huboBusqueda = false }) {
  if (!huboBusqueda) return null

  if (vuelos.length === 0) {
    return (
      <EmptyState
        title="No se encontraron vuelos"
        message="Prueba con otros criterios, amplía el rango de fechas o cambia el precio máximo."
      />
    )
  }

  const conteo = Number(total ?? vuelos.length)

  return (
    <section className="bu-results" aria-label="Resultados de la búsqueda">
      <p className="bu-results__count">
        {conteo} {conteo === 1 ? 'vuelo encontrado' : 'vuelos encontrados'}
      </p>

      <div className="bu-results__list">
        {vuelos.map((vuelo) => (
          <FlightCard
            key={vuelo.id ?? vuelo.codigo}
            codigo={vuelo.codigo}
            origen={{ ciudad: vuelo.origen?.nombre, codigo: vuelo.origen?.codigo }}
            destino={{ ciudad: vuelo.destino?.nombre, codigo: vuelo.destino?.codigo }}
            salida={vuelo.salida_utc}
            llegada={vuelo.llegada_utc}
            salidaZona={vuelo.origen?.zona_horaria}
            llegadaZona={vuelo.destino?.zona_horaria}
            duracionMin={vuelo.duracion_min}
            precio={
              vuelo.precio_efectivo ??
              (clase === 'primera' ? (vuelo.costo_primera ?? vuelo.costo) : vuelo.costo)
            }
            etiqueta={descuentoDe(vuelo) > 0
              ? `${descuentoDe(vuelo)}% de descuento`
              : undefined}
            detalles={`Vuelo ${TIPO_LABEL[vuelo.tipo] ?? vuelo.tipo}${
              clase === 'primera' ? ' · Tarifa primera' : ''
            }${
              descuentoDe(vuelo) > 0
                ? ` · antes ${formatPrice(clase === 'primera' ? (vuelo.costo_primera ?? vuelo.costo) : vuelo.costo)}`
                : ''
            }`}
            disponibilidad={disponibilidadTexto(vuelo)}
            action={<Link className="btn btn-outline-primary" to={`/vuelos/${vuelo.id}`}>Ver detalle</Link>}
          />
        ))}
      </div>

      <Paginacion pagina={pagina} total={conteo} tamano={tamano} onChange={onPagina} label="vuelos" />
    </section>
  )
}
