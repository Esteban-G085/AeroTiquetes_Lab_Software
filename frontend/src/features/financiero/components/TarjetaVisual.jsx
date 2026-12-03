import { Icon } from '@/components/ui'
import { maskCard } from '@/utils/format'
import { tipoLabel } from '../validators'

/** Tarjeta de demostración. Muestra marca, tipo, DEMO, últimos 4 dígitos, titular y vencimiento. */
export default function TarjetaVisual({ tarjeta, onEdit, onDelete }) {
  const marca = (tarjeta.marca || 'Otra').toUpperCase()
  const tipo = tipoLabel(tarjeta.tipo).toUpperCase()
  const enmascarado = `•••• •••• •••• ${tarjeta.ultimos4}`

  return (
    <article className={`fi-card fi-card--${tarjeta.tipo}`} aria-label={`Tarjeta ${tipoLabel(tarjeta.tipo)} ${maskCard(tarjeta.ultimos4)}`}>
      <header className="fi-card__top">
        <span className="fi-card__type">{`${marca} · ${tipo} · DEMO`}</span>
        <Icon name="card" size={26} />
      </header>
      <p className="fi-card__num at-mono">{enmascarado}</p>
      <footer className="fi-card__bottom">
        <span className="fi-card__holder">{tarjeta.titular}</span>
        <span className="fi-card__exp at-mono">{tarjeta.vencimiento}</span>
      </footer>
      <span className="fi-card__tools">
        <button type="button" className="fi-card__btn" aria-label={`Editar tarjeta ${maskCard(tarjeta.ultimos4)}`} onClick={() => onEdit(tarjeta)}><Icon name="pencil" size={18} /></button>
        <button type="button" className="fi-card__btn" aria-label={`Eliminar tarjeta ${maskCard(tarjeta.ultimos4)}`} onClick={() => onDelete(tarjeta)}><Icon name="trash" size={18} /></button>
      </span>
    </article>
  )
}
