import { Badge, Button } from '@/components/ui'
import { formatDateTime } from '@/utils/format'
import { estadoTone, fechaRespuesta, motivoLabel } from '../rules'

/** Resumen de un chat en la lista: motivo, estado, autor y última entrada. */
export default function MensajeCard({ mensaje, autor, onOpen, activo = false, children }) {
  const ultima = mensaje.ultima_entrada
  const estado = mensaje.estado ?? 'abierto'
  return (
    <article className={`me-card at-card${activo ? ' is-active' : ''}${onOpen ? ' is-clickable' : ''}`}
      aria-label={`Chat: ${mensaje.asunto}`} aria-current={activo || undefined}
      tabIndex={onOpen ? 0 : undefined}
      onClick={onOpen ? () => onOpen(mensaje) : undefined}
      onKeyDown={onOpen ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(mensaje) } } : undefined}>
      <header className="me-card__head">
        <div>
          <Badge tone="neutral">{motivoLabel(mensaje.motivo)}</Badge>
          <h3 className="me-card__title">{mensaje.asunto}</h3>
          <p className="me-card__meta">{autor ?? mensaje.autor?.nombre ?? 'Cliente'} · {formatDateTime(mensaje.creado_en)}</p>
        </div>
        <Badge tone={estadoTone(estado)}>{estado === 'cerrado' ? 'Cerrado' : 'Abierto'}</Badge>
      </header>
      <p className="me-card__body">
        {ultima?.contenido ?? mensaje.contenido}
        {ultima?.creado_en && <span className="me-card__meta"> · {formatDateTime(fechaRespuesta(ultima))}</span>}
      </p>
      <div className="me-card__foot">
        <span className="me-card__meta">{mensaje.total_entradas ?? 1} {mensaje.total_entradas === 1 ? 'entrada' : 'entradas'}</span>
        {onOpen && <Button size="sm" variant="outline-primary" onClick={(e) => { e.stopPropagation(); onOpen(mensaje) }} aria-label={`Abrir chat: ${mensaje.asunto}`}>Abrir chat</Button>}
        {children}
      </div>
    </article>
  )
}
