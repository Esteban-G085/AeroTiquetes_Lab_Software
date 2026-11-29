import { Link } from 'react-router-dom'
import { Badge, Button, Modal } from '@/components/ui'
import { formatDateOnly, formatDateTime, formatPrice } from '@/utils/format'
import { claseLabel, precioParaClase, sillaDe } from '../rules'

const Fila = ({ label, children }) => <div><dt>{label}</dt><dd>{children}</dd></div>

/** Detalle de un tiquete desde el historial: vuelo, clase, silla, viajero, check-in y pasabordo. La ficha completa está en /tiquetes/:id. */
export default function TiqueteDetalleModal({ item, tiquete, esCompra, onClose }) {
  if (!item || !tiquete) return null
  const { vuelo } = item
  const v = tiquete.viajero
  const pasabordo = tiquete.pasabordo
  const anulado = Boolean(pasabordo) && Boolean(pasabordo.anulado_en || pasabordo.estado === 'anulado')
  return (
    <Modal open title="Detalle del tiquete" onClose={onClose}
      footer={(
        <>
          {esCompra && <Link to={`/tiquetes/${tiquete.id}`} className="btn btn-outline-primary">Abrir tiquete</Link>}
          <Button variant="outline-secondary" onClick={onClose}>Cerrar</Button>
        </>
      )}>
      <dl className="co-detail">
        <Fila label="Código de reserva"><span className="at-mono">{tiquete.codigo_reserva}</span></Fila>
        <Fila label="Vuelo">{vuelo.codigo} · {vuelo.origen.ciudad} a {vuelo.destino.ciudad}</Fila>
        <Fila label="Salida">{formatDateTime(vuelo.salida, vuelo.salida_zona)} (hora local)</Fila>
        <Fila label="Llegada">{formatDateTime(vuelo.llegada, vuelo.llegada_zona)} (hora local)</Fila>
        <Fila label="Clase">{claseLabel(item.clase)}</Fila>
        {sillaDe(tiquete) ? <Fila label="Silla">{sillaDe(tiquete)}</Fila> : null}
        <Fila label="Viajero">{v.nombres} {v.apellidos}</Fila>
        <Fila label="Documento">{v.documento}</Fila>
        {v.fecha_nacimiento && <Fila label="Nacimiento">{formatDateOnly(v.fecha_nacimiento)}</Fila>}
        <Fila label="Valor">{formatPrice(tiquete.precio ?? precioParaClase(vuelo, item.clase), vuelo.moneda)}</Fila>
        {esCompra && <Fila label="Check-in"><Badge tone={tiquete.checkin_en ? 'success' : 'neutral'}>{tiquete.checkin_en ? 'Hecho' : 'Pendiente'}</Badge></Fila>}
        {pasabordo && <Fila label="Pasabordo"><Badge tone={anulado ? 'danger' : 'success'}>{anulado ? 'Anulado' : 'Vigente'}</Badge></Fila>}
      </dl>
    </Modal>
  )
}
