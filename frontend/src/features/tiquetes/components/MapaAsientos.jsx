import { agruparAsientos, COLUMNAS, ESTADOS_VISUALES, LETRAS, rangoDe } from '../rules'

// Geometría del mapa (unidades del viewBox): sillas de 36, separación de 8 y pasillo después de la 3.ª columna (3 + pasillo + 3).
const S = 36
const GAP = 8
const AISLE = 26
const PAD = 14
const ROW = S + GAP
const colX = (c) => PAD + c * (S + GAP) + (c >= 3 ? AISLE : 0)
const WIDTH = PAD * 2 + COLUMNAS * S + (COLUMNAS - 1) * GAP + AISLE

function Silla({ asiento, x, y, seleccion, readOnly, onSelect }) {
  const esSeleccion = seleccion === asiento.id
  const libre = asiento.estado_visual === 'disponible' && asiento.seleccionable !== false // otra clase: se ve pero no se elige
  const activa = libre && !readOnly
  const estado = esSeleccion ? 'elegida' : asiento.estado_visual
  const nombre = [
    `Silla ${asiento.numero}`,
    asiento.clase === 'primera' ? 'primera clase' : 'económica',
    esSeleccion ? 'elegida' : (ESTADOS_VISUALES[asiento.estado_visual] ?? asiento.estado_visual).toLowerCase(),
    asiento.espacio_extra ? 'espacio extra para piernas' : null,
  ].filter(Boolean).join(', ')

  const pick = () => activa && onSelect(asiento.id)
  return (
    <g
      className={`ti-seat ti-seat--${estado}${asiento.espacio_extra ? ' ti-seat--extra' : ''}${activa ? ' is-clickable' : ''}`}
      role="button" aria-label={nombre} aria-pressed={esSeleccion} aria-disabled={!activa}
      tabIndex={activa || esSeleccion ? 0 : -1} transform={`translate(${x} ${y})`}
      onClick={pick}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick() } }}
    >
      <rect className="ti-seat__body" width={S} height={S} rx="8" />
      {asiento.espacio_extra && <rect className="ti-seat__extra" x="-3" y="-3" width={S + 6} height={S + 6} rx="11" />}
      {asiento.estado_visual === 'no_disponible' && <path className="ti-seat__mark" d={`M10 10 L${S - 10} ${S - 10} M${S - 10} 10 L10 ${S - 10}`} />}
      {asiento.estado_visual === 'reservada' && <path className="ti-seat__mark" d={`M8 ${S - 8} L${S - 8} 8 M8 ${S / 2} L${S / 2} 8 M${S / 2} ${S - 8} L${S - 8} ${S / 2}`} />}
      <text className="ti-seat__n" x={S / 2} y={S / 2 + 4.5} textAnchor="middle">{asiento.numero}</text>
    </g>
  )
}

function Zona({ titulo, filas, ...props }) {
  const alto = filas.length * ROW - GAP + PAD * 2
  return (
    <section className="ti-zone" aria-label={titulo}>
      <h3 className="ti-zone__title">{titulo}</h3>
      <div className="ti-zone__scroll">
        <svg className="ti-map" viewBox={`0 0 ${WIDTH} ${alto}`} role="group" aria-label={`Mapa de asientos: ${titulo}`} style={{ maxWidth: `${WIDTH * 1.5}px` }}>
          <rect className="ti-map__hull" x="1" y="1" width={WIDTH - 2} height={alto - 2} rx="22" />
          {filas.map((fila, r) => fila.map((asiento) => (
            <Silla key={asiento.id} asiento={asiento} x={colX(Math.max(0, LETRAS.indexOf(asiento.columna ?? asiento.numero?.slice(-1))))} y={PAD + r * ROW} {...props} />
          )))}
        </svg>
      </div>
    </section>
  )
}

export function Leyenda() {
  const items = [['disponible', 'Disponible'], ['no_disponible', 'No disponible'], ['reservada', 'Reservada'], ['mia', 'La mía'], ['elegida', 'Elegida'], ['extra', 'Espacio extra para piernas']]
  return (
    <ul className="ti-legend" aria-label="Leyenda del mapa">
      {items.map(([k, label]) => <li key={k}><span className={`ti-legend__sw ti-legend__sw--${k}`} aria-hidden="true" />{label}</li>)}
    </ul>
  )
}

/**
 * Mapa de asientos interactivo (SVG), compartido por «Mi tiquete», el check-in con sesión y el check-in rápido (HU37, HU38).
 *  asientos : [{ id, numero: '12A', fila, columna, clase: 'primera'|'economica', estado_visual: 'disponible'|'no_disponible'|'reservada'|'mia', espacio_extra?, seleccionable? }]
 *  seleccion / onSelect(id) : asiento elegido (aún sin confirmar) · readOnly: solo se ve (ya no se puede cambiar)
 * Cada silla es un botón con nombre completo y se maneja con teclado; el estado nunca depende solo del color
 * (✕ en no disponible, rayas en reservada, contorno punteado en espacio extra).
 */
export default function MapaAsientos({ asientos, seleccion = null, onSelect, readOnly = false }) {
  const grupos = agruparAsientos(asientos)
  const primera = asientos.filter((s) => s.clase === 'primera')
  const econ = asientos.filter((s) => s.clase === 'economica')
  const rango = rangoDe
  const props = { seleccion, readOnly, onSelect: onSelect ?? (() => {}) }
  return (
    <div className="ti-seatmap">
      <Leyenda />
      {grupos.primera.length > 0 && <Zona titulo={`Primera clase · ${rango(primera)}`} filas={grupos.primera} {...props} />}
      {grupos.economica.length > 0 && <Zona titulo={`Económica · ${rango(econ)}`} filas={grupos.economica} {...props} />}
    </div>
  )
}
