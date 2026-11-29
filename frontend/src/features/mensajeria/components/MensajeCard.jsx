import { Badge } from '@/components/ui'
import { formatDateTime } from '@/utils/format'
import { fechaRespuesta, nombreAdministrador } from '../rules'

/** Un mensaje con su respuesta (HU33): estado claro («Respondido» / «Sin respuesta»), quién respondió y cuándo. */
export default function MensajeCard({ mensaje, autor, children }) {
  const r = mensaje.respuesta
  return (
    <article className="me-card at-card" aria-label={`Mensaje: ${mensaje.asunto}`}>
      <header className="me-card__head">
        <div>
          <h3 className="me-card__title">{mensaje.asunto}</h3>
          <p className="me-card__meta">{autor ? `${autor} · ` : ''}{formatDateTime(mensaje.creado_en)}</p>
        </div>
        <Badge tone={r ? 'success' : 'warning'}>{r ? 'Respondido' : 'Sin respuesta'}</Badge>
      </header>
      <p className="me-card__body">{mensaje.contenido}</p>
      {r && (
        <div className="me-card__reply">
          <p className="me-card__meta">Respuesta de <strong>{nombreAdministrador(r)}</strong>{fechaRespuesta(r) ? ` · ${formatDateTime(fechaRespuesta(r))}` : ''}</p>
          <p className="me-card__body mb-0">{r.contenido}</p>
        </div>
      )}
      {children}
    </article>
  )
}
