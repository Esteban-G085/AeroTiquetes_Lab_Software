import { Link } from 'react-router-dom'
import { EstadoBadge } from '@/components/travel'
import { TIPO_LABEL } from '@/domain/estados'
import { porcentajeDescuento, precioEfectivo, tienePromocion } from '@/utils/precio'
import { formatDateShort, formatDuration, formatPrice, formatTime } from '@/utils/format'

/**
 * Tabla de vuelos programados del panel (HU19). Solo presenta; los filtros y la carga son de la página.
 * Usa la tabla compartida (.at-table, en styles/components.css): con scroll en pantallas medianas
 * y una tarjeta por fila en móvil, donde cada celda se rotula con su data-label.
 * Sprint 3: el costo muestra la tarifa con promoción (HU25) y las acciones suman «Promoción» y «Ver afectados» (HU26–HU28).
 */
/** Costo por clase (económica / primera). Con promoción activa tacha la tarifa base y muestra el porcentaje (HU25). */
function Costo({ v }) {
  const t = { precio: v.costo ?? 0, precio_primera: v.costo_primera ?? v.costo ?? 0, precio_efectivo: v.costo_efectivo, precio_primera_efectivo: v.costo_primera_efectivo, promocion: v.promocion }
  if (!tienePromocion(t)) return <>{formatPrice(t.precio)} / {formatPrice(t.precio_primera)}</>
  return (
    <span className="vu-price">
      <s aria-label={`Antes ${formatPrice(t.precio)}`}>{formatPrice(t.precio)}</s>
      {formatPrice(precioEfectivo(t))} / {formatPrice(precioEfectivo(t, 'primera'))}
      <span className="vu-price__off">{porcentajeDescuento(t)}% de descuento</span>
    </span>
  )
}

export default function VuelosTable({ vuelos = [], onPromocion }) {
  return (
    <div className="at-table at-table--cards at-card at-card--flush">
      <div className="at-table__scroll">
        <table>
          <caption className="visually-hidden">Vuelos programados</caption>
          <thead>
            <tr>
              <th scope="col">Código</th>
              <th scope="col">Ruta</th>
              <th scope="col">Salida</th>
              <th scope="col">Duración</th>
              <th scope="col" className="text-end">Costo</th>
              <th scope="col">Cupos (Econ./Prim.)</th>
              <th scope="col">Estado</th>
              <th scope="col"><span className="visually-hidden">Acciones</span></th>
            </tr>
          </thead>
          <tbody>
            {vuelos.map((v) => (
              <tr key={v.id ?? v.codigo}>
                <td className="at-mono vu-table__code" data-label="Código">{v.codigo}</td>
                <td data-label="Ruta">
                  <span className="vu-table__cell">
                    <span className="vu-table__route">
                      {v.origen?.codigo} <span aria-hidden="true">→</span> {v.destino?.codigo}
                    </span>
                    <span className="vu-table__cities">
                      {TIPO_LABEL[v.tipo] ?? v.tipo} · {v.origen?.nombre} · {v.destino?.nombre}
                    </span>
                  </span>
                </td>
                <td data-label="Salida">
                  <span className="vu-table__cell">
                    <span className="vu-table__val">{formatDateShort(v.salida_utc, v.origen?.zona_horaria)}</span>
                    <span className="vu-table__cities">{formatTime(v.salida_utc, v.origen?.zona_horaria)}</span>
                  </span>
                </td>
                <td className="vu-table__val" data-label="Duración">{formatDuration(v.duracion_min)}</td>
                <td className="text-end vu-table__val" data-label="Costo">
                  <Costo v={v} />
                </td>
                <td className="vu-table__val" data-label="Cupos">{v.cupos_economica ?? 0} / {v.cupos_primera ?? 0}</td>
                <td data-label="Estado"><EstadoBadge estado={v.estado} /></td>
                <td className="text-end" data-label="">
                  <span className="vu-table__actions">
                    <Link className="btn btn-sm btn-outline-primary" to={`/admin/vuelos/${v.id}`}>Consultar</Link>
                    {v.estado === 'cancelado' && (
                      <Link
                        className="btn btn-sm btn-outline-primary" to={`/admin/vuelos/${v.id}/afectados`}
                        aria-label={`Ver pasajeros afectados del vuelo ${v.codigo}`}
                      >
                        Ver afectados
                      </Link>
                    )}
                    {v.estado === 'programado' && (
                      <>
                        <Link className="btn btn-sm btn-outline-secondary" to={`/admin/vuelos/${v.id}/editar`}>Editar</Link>
                        {onPromocion && (
                          <button
                            type="button" className="btn btn-sm btn-outline-primary" onClick={() => onPromocion(v)}
                            aria-label={`Promoción del vuelo ${v.codigo}`}
                          >
                            Promoción
                          </button>
                        )}
                        <Link className="btn btn-sm btn-outline-danger" to={`/admin/vuelos/${v.id}/cancelar`}>
                          Cancelar
                        </Link>
                      </>
                    )}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
