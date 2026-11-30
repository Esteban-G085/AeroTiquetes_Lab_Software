import { useEffect, useMemo, useRef, useState } from 'react'
import { caracteristicas, contar, estadoDe, ETIQUETA_ESTADO, nombreClase, notaDe, puedeElegir } from '../cabina/modelo'
import '../cabina/cabina3d.css'

/**
 * Cabina 3D para elegir silla (HU37 / HU38). Es el prototipo `index.html` del equipo integrado con datos reales.
 *  asientos          : AsientoMapaOut[] (id, numero '12A', fila, columna, clase, estado_visual, espacio_extra, seleccionable)
 *  vuelo             : { codigo, origen: { codigo }, destino: { codigo } } (solo para el encabezado)
 *  pasajero          : nombre del viajero (opcional)
 *  elegida           : id de la silla elegida sin confirmar, o null
 *  permitido         : { puede, motivo } ya evaluado por el flujo (no decide reglas aquí)
 *  claseTiquete      : 'economica' | 'primera' (para explicar por qué una silla de otra clase no se elige)
 *  etiquetaConfirmar : texto del botón de la tarjeta (p. ej. «Confirmar cambio a este asiento»)
 *  onConfirmar(id)   : el usuario pulsó el botón de la tarjeta sobre una silla elegible
 *  onFallo()         : no se pudo iniciar WebGL → el padre muestra el mapa 2D
 */
export default function Cabina3D({
  asientos, vuelo, pasajero, elegida = null, permitido = { puede: true }, claseTiquete = null,
  etiquetaConfirmar = 'Elegir esta silla', onConfirmar, onFallo,
}) {
  const stageRef = useRef(null)
  const pinActualRef = useRef(null)
  const pinSelRef = useRef(null)
  const tipRef = useRef(null)
  const escenaRef = useRef(null)
  const toastTimer = useRef(null)
  const [carga, setCarga] = useState('cargando') // cargando | listo
  const [selId, setSelId] = useState(null)
  const [corte, setCorte] = useState(false)
  const [aviso, setAviso] = useState('')

  const actual = useMemo(() => asientos.find((a) => a.estado_visual === 'mia') ?? null, [asientos])
  const sel = selId === null ? null : (asientos.find((a) => a.id === selId) ?? null)
  const conteo = useMemo(() => contar(asientos, elegida), [asientos, elegida])

  const avisar = (texto, ms = 3400) => {
    setAviso(texto)
    clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setAviso(''), ms)
  }

  // La escena se crea una vez por montaje (el padre usa `key` si cambia el vuelo) y se destruye al salir.
  useEffect(() => {
    let cancelado = false
    let escena = null
    import('../cabina/escena')
      .then(({ crearEscena }) => {
        if (cancelado || !stageRef.current) return
        escena = crearEscena({
          contenedor: stageRef.current,
          asientos,
          elegida,
          pins: { actual: pinActualRef.current, seleccion: pinSelRef.current, tip: tipRef.current },
          alSeleccionar: (a) => setSelId(a ? a.id : null),
        })
        escenaRef.current = escena
        if (import.meta.env.DEV) window.__cabina3d = escena // solo desarrollo: las pruebas E2E la usan para ubicar sillas en pantalla
        requestAnimationFrame(() => requestAnimationFrame(() => !cancelado && setCarga('listo')))
        toastTimer.current = setTimeout(() => !cancelado && avisar('Arrastra para rotar · rueda o pellizco para zoom · toca un asiento verde', 5200), 1800)
      })
      .catch(() => { if (!cancelado) onFallo?.() })
    return () => {
      cancelado = true
      clearTimeout(toastTimer.current)
      escena?.destruir()
      escenaRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- la escena se monta una sola vez; los cambios llegan por `actualizar`
  }, [])

  useEffect(() => { escenaRef.current?.actualizar(asientos, elegida) }, [asientos, elegida])

  const cerrar = () => { escenaRef.current?.limpiar(); setSelId(null) }
  const alTeclado = (e) => { if (e.key === 'Escape') cerrar() }

  const estado = sel ? estadoDe(sel, elegida) : null
  const elegible = sel ? puedeElegir(estado, permitido) : false
  const confirmada = sel && elegida === sel.id
  const nota = sel ? notaDe(sel, { estado, permitido, claseTiquete, confirmada }) : ''

  function confirmar() {
    if (!sel || !elegible) return
    onConfirmar?.(sel.id)
    avisar(`Elegiste la silla ${sel.numero}`)
  }

  const vista = (nombre) => escenaRef.current?.vista(nombre)
  const miAsiento = () => { if (actual) escenaRef.current?.seleccionar(actual.id) }
  const alternarCorte = () => setCorte(escenaRef.current ? escenaRef.current.corte() : false)

  return (
    <section className="c3d" aria-label={`Cabina 3D del vuelo ${vuelo?.codigo ?? ''}`} onKeyDown={alTeclado}>
      <div className="c3d__stage" ref={stageRef} />
      <p className="c3d-sr">
        Mapa interactivo en 3D, pensado para ratón o pantalla táctil. Si usas teclado o lector de pantalla, cambia al mapa simple con el botón «Ver mapa simple».
      </p>

      <header className="c3d-glass c3d-top">
        <p className="c3d-eyebrow">Elige tu silla</p>
        <h2>
          Vuelo {vuelo?.codigo}
          {vuelo?.origen && vuelo?.destino && <span className="c3d-route">{vuelo.origen.codigo} → {vuelo.destino.codigo}</span>}
        </h2>
        <p className="c3d-sub">
          {pasajero && <span className="c3d-pax">{pasajero} · </span>}
          {actual ? <>Silla actual <b>{actual.numero}</b></> : 'Aún sin silla asignada'}
        </p>
      </header>

      <nav className="c3d-glass c3d-tools" aria-label="Vistas de la cabina">
        <button type="button" className="c3d-tool" title="Vista exterior" onClick={() => vista('exterior')}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z" /><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5" /></svg>
          <span>Exterior</span>
        </button>
        <button type="button" className="c3d-tool" title="Vista dentro de la cabina" onClick={() => vista('cabina')}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3v10h9l2.5 6" /><path d="M7 13v6M16 13h3" /></svg>
          <span>Cabina</span>
        </button>
        <button type="button" className="c3d-tool" title="Ir a mi silla actual" onClick={miAsiento} disabled={!actual}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3" /><circle cx="12" cy="12" r="8" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" /></svg>
          <span>Mi silla</span>
        </button>
        <button type="button" className="c3d-tool" title="Cortar el techo del fuselaje" aria-pressed={corte} onClick={alternarCorte}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></svg>
          <span>Corte</span>
        </button>
      </nav>

      <aside className="c3d-glass c3d-legend" aria-label="Leyenda de colores">
        <div className="c3d-lg"><i className="c3d-dot c3d-dot--current" /><span>Tu silla</span></div>
        <div className="c3d-lg"><i className="c3d-dot c3d-dot--available" /><span>Disponible</span><b>{conteo.available}</b></div>
        <div className="c3d-lg"><i className="c3d-dot c3d-dot--occupied" /><span>No disponible</span><b>{conteo.occupied}</b></div>
        {conteo.reserved > 0 && <div className="c3d-lg"><i className="c3d-dot c3d-dot--reserved" /><span>Reservada</span><b>{conteo.reserved}</b></div>}
      </aside>

      <section className="c3d-glass c3d-card" hidden={!sel} aria-live="polite" aria-hidden={!sel}>
        {sel && (
          <>
            <button type="button" className="c3d-close" aria-label="Cerrar" onClick={cerrar}>×</button>
            <div className="c3d-seat-head">
              <div className="c3d-seat-no">{sel.numero}</div>
              <div className="c3d-badges">
                <span className={`c3d-badge c3d-badge--${sel.clase}`}>{nombreClase(sel.clase)}</span>
                <span className={`c3d-status c3d-status--${estado}`}>{ETIQUETA_ESTADO[estado]}</span>
              </div>
            </div>
            <ul className="c3d-feats">{caracteristicas(sel).map((f) => <li key={f}>{f}</li>)}</ul>
            <div className="c3d-swap" hidden={!elegible || !actual}>
              <span>{actual?.numero}</span>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16M14 6l6 6-6 6" /></svg>
              <b>{sel.numero}</b>
            </div>
            <p className="c3d-note">{nota}</p>
            <button type="button" className="c3d-btn" disabled={!elegible} onClick={confirmar}>
              {confirmada ? 'Silla confirmada' : etiquetaConfirmar}
            </button>
          </>
        )}
      </section>

      <div className="c3d-pin c3d-pin--current" ref={pinActualRef}><span>{actual ? `Tu silla · ${actual.numero}` : ''}</span></div>
      <div className="c3d-pin c3d-pin--sel" ref={pinSelRef}><span>{sel ? sel.numero : ''}</span></div>
      <div className="c3d-tip" ref={tipRef} />
      <div className={`c3d-toast${aviso ? ' show' : ''}`} role="status">{aviso}</div>

      <div className={`c3d-loader${carga === 'listo' ? ' done' : ''}`} role="status" aria-label="Preparando la cabina 3D">
        <div className="c3d-spinner" />
        <p>Preparando la cabina 3D…</p>
      </div>
    </section>
  )
}
