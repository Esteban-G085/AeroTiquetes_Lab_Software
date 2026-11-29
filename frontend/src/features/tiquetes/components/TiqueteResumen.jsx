import { Badge, Icon, Notice } from '@/components/ui'
import { formatDateTime, formatPrice } from '@/utils/format'
import { claseLabel, estadoTiquete, pasabordoAnulado, pasabordoVigente, sillaDe } from '../rules'

/** Ficha del tiquete (HU36): ruta, vuelo, clase, silla, valor pagado y estados (pago, check-in, pasabordo). Solo presenta. */
export default function TiqueteResumen({ tiquete }) {
  const { vuelo, viajero } = tiquete
  const estado = estadoTiquete(tiquete.estado)
  const silla = sillaDe(tiquete)
  return (
    <article className="ti-ticket at-card" aria-label={`Tiquete ${tiquete.codigo_reserva}`}>
      <header className="ti-ticket__route">
        <div><strong className="ti-ticket__iata">{vuelo.origen.codigo}</strong><span>{vuelo.origen.ciudad}</span></div>
        <Icon name="plane" size={22} className="ti-ticket__plane" />
        <div className="ti-ticket__end"><strong className="ti-ticket__iata">{vuelo.destino.codigo}</strong><span>{vuelo.destino.ciudad}</span></div>
      </header>

      <dl className="ti-ticket__data">
        <div><dt>Código de reserva</dt><dd className="at-mono">{tiquete.codigo_reserva}</dd></div>
        <div><dt>Vuelo</dt><dd><span className="at-mono">{vuelo.codigo}</span></dd></div>
        <div><dt>Salida</dt><dd>{formatDateTime(vuelo.salida, vuelo.salida_zona)}</dd></div>
        <div><dt>Llegada</dt><dd>{formatDateTime(vuelo.llegada, vuelo.llegada_zona)}</dd></div>
        <div><dt>Viajero</dt><dd>{viajero.nombres} {viajero.apellidos}</dd></div>
        <div><dt>Clase</dt><dd>{claseLabel(tiquete.clase)}</dd></div>
        <div><dt>Silla</dt><dd>{silla ?? 'Sin asignar'}</dd></div>
        {tiquete.precio != null && <div><dt>Valor pagado</dt><dd>{formatPrice(tiquete.precio, vuelo.moneda)}</dd></div>}
      </dl>

      <p className="ti-ticket__badges">
        <Badge tone={estado.tone}>{estado.label}</Badge>
        {tiquete.estado === 'comprado' && <Badge tone={tiquete.checkin_en ? 'success' : 'neutral'}>{tiquete.checkin_en ? 'Check-in hecho' : 'Check-in pendiente'}</Badge>}
        {pasabordoVigente(tiquete) && <Badge tone="success">Pasabordo vigente</Badge>}
        {pasabordoAnulado(tiquete) && <Badge tone="danger">Pasabordo anulado</Badge>}
      </p>

      {tiquete.decision_cancelacion === 'pendiente' && (
        <Notice tone="warning">El vuelo fue cancelado. La aerolínea te reubicará o te reintegrará el dinero; te avisaremos por correo.</Notice>
      )}
      {tiquete.decision_cancelacion === 'reubicado' && <Notice tone="info">Te reubicamos en otro vuelo. Tu código de reserva se conserva.</Notice>}
      {tiquete.decision_cancelacion === 'reintegrado' && <Notice tone="info">Reintegramos el valor de este tiquete a tu billetera.</Notice>}
      {pasabordoAnulado(tiquete) && <Notice tone="warning">Tu pasabordo anterior ya no es válido. Si tu nuevo vuelo está dentro de la ventana, haz el check-in otra vez.</Notice>}
    </article>
  )
}
