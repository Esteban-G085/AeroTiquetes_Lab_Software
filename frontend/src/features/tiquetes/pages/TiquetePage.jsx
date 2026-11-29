import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Button, ConfirmDialog, Notice, Skeleton } from '@/components/ui'
import { EmptyState, ErrorState, useToast } from '@/components/feedback'
import { PageHeader } from '@/components/layout'
import { useAsyncData } from '@/utils/useAsyncData'
import { cambiarSilla, descargarPasabordo, listarAsientos, obtenerTiquete } from '../api'
import { evaluarCambioSilla, evaluarCheckin, pasabordoVigente, sillaDe } from '../rules'
import { guardarArchivo } from '../utils'
import PanelMapa from '../components/PanelMapa'
import TiqueteResumen from '../components/TiqueteResumen'
import '../tiquetes.css'

const nombreViajero = (t) => [t.viajero?.nombres, t.viajero?.apellidos].filter(Boolean).join(' ')

function Contenido({ tiquete, onChanged }) {
  const toast = useToast()
  const ev = evaluarCheckin(tiquete)
  const cambio = evaluarCambioSilla(tiquete)
  const [abierto, setAbierto] = useState(false)
  const [elegida, setElegida] = useState(null)
  const [confirmar, setConfirmar] = useState(false)
  const [saving, setSaving] = useState(false)
  const [bajando, setBajando] = useState(false)
  const [formError, setFormError] = useState('')
  const [version, setVersion] = useState(0) // al cambiar de silla se vuelve a cargar el mapa

  async function guardar() {
    setSaving(true); setFormError('')
    try {
      await cambiarSilla(tiquete.id, elegida)
      toast.success('Listo: cambiamos tu silla. Ya usaste tu único cambio.')
      setElegida(null); setConfirmar(false); setAbierto(false); setVersion((v) => v + 1)
      onChanged()
    } catch (err) {
      setConfirmar(false)
      setFormError(err.message)
      setVersion((v) => v + 1) // la silla pudo ocuparse mientras tanto
    } finally {
      setSaving(false)
    }
  }

  async function bajar() {
    setBajando(true)
    try {
      guardarArchivo(await descargarPasabordo(tiquete.id), `pasabordo-${tiquete.codigo_reserva}.pdf`)
    } catch (err) {
      toast.error(err.message)
    } finally {
      setBajando(false)
    }
  }

  return (
    <div className="ti-page">
      <PageHeader eyebrow="Mi tiquete" title={`Tiquete ${tiquete.codigo_reserva}`} actions={<Link to="/mis-viajes" className="btn btn-ghost">Volver a mis viajes</Link>} />
      <div className="ti-flow">
        <TiqueteResumen tiquete={tiquete} />

        <section className="at-card ti-step" aria-labelledby="ti-acc">
          <h2 id="ti-acc" className="ti-step__title">Check-in</h2>
          {ev.hecho && (
            <>
              <Notice tone="success">Ya hiciste el check-in de este tiquete.</Notice>
              {pasabordoVigente(tiquete) && <Button onClick={bajar} loading={bajando}>Descargar pasabordo (PDF)</Button>}
            </>
          )}
          {!ev.hecho && ev.puede && <Link to={`/tiquetes/${tiquete.id}/check-in`} className="btn btn-primary">Hacer check-in</Link>}
          {!ev.hecho && !ev.puede && <Notice tone="warning">{ev.motivo}</Notice>}
        </section>

        <section className="at-card ti-step" aria-labelledby="ti-silla">
          <h2 id="ti-silla" className="ti-step__title">Silla {sillaDe(tiquete) ? <span className="ti-step__seat">{sillaDe(tiquete)}</span> : null}</h2>
          {!cambio.puede && <Notice tone="info">{cambio.motivo}</Notice>}
          {formError && <Notice tone="danger">{formError}</Notice>}
          {cambio.puede && !abierto && (
            <>
              <p className="ti-step__text">Puedes cambiar tu silla una sola vez, y solo antes de hacer el check-in.</p>
              <Button variant="outline-primary" onClick={() => setAbierto(true)}>Elegir otra silla</Button>
            </>
          )}
          {cambio.puede && abierto && (
            <>
              <PanelMapa
                key={version} cargar={() => listarAsientos(tiquete.id)} permitido={cambio} elegida={elegida} onElegir={setElegida}
                vuelo={tiquete.vuelo} pasajero={nombreViajero(tiquete)} claseTiquete={tiquete.clase}
                etiquetaConfirmar="Confirmar cambio a este asiento" onConfirmar={() => setConfirmar(true)}
              />
              <div className="ti-step__actions">
                <Button disabled={elegida === null} onClick={() => setConfirmar(true)}>Cambiar de silla</Button>
                <Button variant="ghost" onClick={() => { setAbierto(false); setElegida(null) }}>Cancelar</Button>
              </div>
            </>
          )}
        </section>
      </div>

      <ConfirmDialog open={confirmar} loading={saving} title="Confirmar cambio de silla" confirmLabel="Confirmar cambio" cancelLabel="Volver"
        message="Es tu único cambio para este tiquete y no se puede deshacer. Después del check-in la silla queda bloqueada."
        onCancel={() => !saving && setConfirmar(false)} onConfirm={guardar} />
    </div>
  )
}

/** HU36 + HU37 — Consultar un tiquete propio y cambiar su silla (una sola vez, antes del check-in). */
export default function TiquetePage() {
  const { id } = useParams()
  return <Cargador key={id} id={id} />
}

function Cargador({ id }) {
  const { status, data, error, reload, refresh } = useAsyncData(() => obtenerTiquete(id))
  if (status === 'loading') return <div role="status" aria-label="Cargando tu tiquete" className="ti-page d-grid gap-3"><Skeleton height="2.5rem" width="50%" /><Skeleton height="12rem" /></div>
  if (status === 'error') {
    return error?.status === 404 || error?.status === 403
      ? <EmptyState icon="ticket" title="No encontramos este tiquete" message="Revisa que sea uno de tus tiquetes." action={<Link to="/mis-viajes" className="btn btn-primary">Ir a mis viajes</Link>} />
      : <ErrorState message={error?.message} onRetry={reload} />
  }
  return <Contenido tiquete={data} onChanged={refresh} />
}
