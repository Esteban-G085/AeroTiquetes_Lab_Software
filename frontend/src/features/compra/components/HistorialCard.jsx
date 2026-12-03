import { Link } from 'react-router-dom'
import { Badge, Button } from '@/components/ui'
import { formatDateTime, formatPrice, formatRemaining } from '@/utils/format'
import { ventanaCheckin } from '@/features/tiquetes'
import { ESTADOS_COMPRA, ESTADOS_RESERVA, claseLabel, msRestantesReserva, puedeCancelarCompra, precioParaClase, sillaDe } from '../rules'
import { TramoLinea } from './ResumenViaje'

/**
 * Una compra o una reserva del historial (un vuelo con sus tiquetes). Solo presenta y avisa qué se quiere hacer:
 * las llamadas a la API las hace la página.
 *   kind: 'compra' | 'reserva'     now: ms (reloj de la página, para la cuenta regresiva)
 */
export default function HistorialCard({ kind, item, now, onCancelar, onPagar, onDetalle }) {
  const esCompra = kind === 'compra'
  const restante = !esCompra ? msRestantesReserva(item.expira_en, now) : null
  // Una reserva "activa" cuyo plazo ya pasó se muestra como vencida aunque el servidor aún no la haya liberado
  const estadoKey = !esCompra && item.estado === 'activa' && restante <= 0 ? 'vencida' : item.estado
  const estado = (esCompra ? ESTADOS_COMPRA : ESTADOS_RESERVA)[estadoKey] ?? { tone: 'neutral', label: item.estado }
  const activa = esCompra
    ? ['confirmada', 'pagada', 'parcialmente_cancelada'].includes(item.estado)
    : estadoKey === 'activa'
  // D12: una vez hecho el check-in el cliente ya no puede cancelar la compra (solo el administrador cancela el vuelo)
  const conCheckin = esCompra && item.tiquetes.some((t) => t.checkin_en)
  const cancelable = esCompra ? !conCheckin && (item.puede_cancelar ?? puedeCancelarCompra(item.vuelo.salida, now)) : restante > 0

  return (
    <article className="co-hist at-card" aria-label={`${esCompra ? 'Compra' : 'Reserva'} ${item.vuelo.codigo}`}>
      <header className="co-hist__head">
        <TramoLinea tramo={item.tramo} vuelo={item.vuelo} />
        <Badge tone={estado.tone}>{estado.label}</Badge>
      </header>

      <p className="co-hist__meta">
        Clase {claseLabel(item.clase).toLowerCase()} · {formatPrice(item.total ?? precioParaClase(item.vuelo, item.clase) * item.tiquetes.length, item.vuelo.moneda)}
        {!esCompra && activa && <> · <strong>Vence en {formatRemaining(restante)}</strong></>}
        {esCompra && item.estado === 'cancelada' && item.reintegro != null && <> · Reintegrado {formatPrice(item.reintegro)}</>}
      </p>

      <ul className="co-hist__tickets">
        {item.tiquetes.map((t) => {
          // Solo se ofrece el enlace dentro de la ventana: antes, el botón llevaba a un 409 explicable pero evitable.
          const ventana = esCompra && activa && !t.checkin_en ? ventanaCheckin(item.vuelo.salida, now) : null
          return (
            <li key={t.id} className="co-hist__ticket">
              <span className="co-hist__who">{t.viajero.nombres} {t.viajero.apellidos}</span>
              <span className="at-mono co-hist__code">{t.codigo_reserva}</span>
              {sillaDe(t) ? <span className="co-hist__seat">Silla {sillaDe(t)}</span> : null}
              <span className="co-hist__tools">
                {t.decision_cancelacion === 'pendiente' && <Badge tone="warning">Vuelo cancelado · decisión pendiente</Badge>}
                {esCompra && activa && t.checkin_en && <Badge tone="success">Check-in hecho</Badge>}
                {esCompra && activa && !t.checkin_en && (
                  ventana?.estado === 'abierta'
                    ? <Link to={`/tiquetes/${t.id}/check-in`} className="btn btn-outline-primary btn-sm" aria-label={`Check-in de ${t.viajero.nombres}, código ${t.codigo_reserva}`}>Check-in</Link>
                    : <span className="co-hist__note">
                      {ventana?.estado === 'antes'
                        ? `Check-in desde el ${formatDateTime(ventana.abre, item.vuelo.salida_zona)}.`
                        : 'El check-in ya cerró.'}
                    </span>
                )}
                <Button variant="ghost" size="sm" aria-label={`Ver detalle del tiquete ${t.codigo_reserva}`} onClick={() => onDetalle(item, t)}>Ver detalle</Button>
              </span>
            </li>
          )
        })}
      </ul>

      {activa && (
        <footer className="co-hist__foot">
          {!esCompra && <Button size="sm" onClick={() => onPagar(item)}>Pagar reserva</Button>}
          {cancelable
            ? <Button variant="danger" size="sm" onClick={() => onCancelar(item)}>{esCompra ? 'Cancelar compra' : 'Cancelar reserva'}</Button>
            : esCompra && <span className="co-hist__note">{conCheckin ? 'Con el check-in hecho ya no se puede cancelar la compra.' : 'Ya no se puede cancelar: el límite es 1 hora antes de la salida.'}</span>}
        </footer>
      )}
    </article>
  )
}
