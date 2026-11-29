import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Button, Icon, Notice } from '@/components/ui'
import { useToast } from '@/components/feedback'
import { Stepper } from '@/components/travel'
import { formatDateTime } from '@/utils/format'
import { evaluarCambioSilla, evaluarCheckin, sillaDe, tiqueteDe } from '../rules'
import { guardarArchivo } from '../utils'
import PanelMapa from './PanelMapa'
import TiqueteResumen from './TiqueteResumen'

export const PASOS_CHECKIN = ['Tu tiquete', 'Silla', 'Pasabordo']

function Listo({ tiquete, descargar }) {
  const toast = useToast()
  const [loading, setLoading] = useState(false)
  async function bajar() {
    setLoading(true)
    try {
      guardarArchivo(await descargar(), `pasabordo-${tiquete.codigo_reserva}.pdf`)
    } catch (err) {
      toast.error(err.message)
    } finally {
      setLoading(false)
    }
  }
  return (
    <section className="ti-done at-card at-enter" aria-labelledby="ti-done-t">
      <span className="ti-done__icon"><Icon name="check" size={28} /></span>
      <h2 id="ti-done-t" className="ti-done__title">Check-in confirmado</h2>
      <p className="ti-done__lead">
        {tiquete.vuelo.origen.codigo} a {tiquete.vuelo.destino.codigo} · silla <strong>{sillaDe(tiquete)}</strong>. Tu silla quedó bloqueada.
      </p>
      {descargar && <Button size="lg" onClick={bajar} loading={loading}><Icon name="download" size={18} /> Descargar pasabordo (PDF)</Button>}
      <p className="ti-done__note">
        Enviamos el pasabordo en PDF al correo {tiquete.viajero?.correo ? <strong>{tiquete.viajero.correo}</strong> : 'del viajero'}.
        {' Si no te llega, revisa la carpeta de correo no deseado.'}
      </p>
    </section>
  )
}

/**
 * Flujo de check-in de UN tiquete: Tu tiquete → Silla → Pasabordo (HU34, HU35, HU38). Lo usan el check-in con sesión y el rápido.
 *  tiquete        : TiqueteOut inicial
 *  cargarAsientos : () => Promise<AsientoOut[]>
 *  confirmar      : (asientoId | undefined) => Promise<CheckInOut>   (elegir silla y confirmar son un solo paso: D3)
 *  descargar      : () => Promise<Blob>   (con sesión o, en el check-in rápido, con código + documento; además el PDF llega por correo)
 *  autocompletado : true cuando los datos del viajero vienen de la cuenta
 */
export default function FlujoCheckin({ tiquete: inicial, cargarAsientos, confirmar, descargar, autocompletado = false }) {
  const toast = useToast()
  const [tiquete, setTiquete] = useState(inicial)
  const [paso, setPaso] = useState(0)
  const [elegida, setElegida] = useState(null)
  const [confirming, setConfirming] = useState(false)
  const [formError, setFormError] = useState('')

  const ev = evaluarCheckin(tiquete)
  const cambio = evaluarCambioSilla(tiquete)
  const pasoActual = ev.hecho ? 2 : paso

  async function hacer() {
    setConfirming(true); setFormError('')
    try {
      const r = await confirmar(elegida ?? undefined)
      setTiquete(tiqueteDe(r))
      setPaso(2)
      toast.success('Check-in confirmado.')
    } catch (err) {
      setFormError(err.message)
    } finally {
      setConfirming(false)
    }
  }

  return (
    <div className="ti-flow">
      <Stepper steps={PASOS_CHECKIN} current={pasoActual} label="Progreso del check-in" />
      <TiqueteResumen tiquete={tiquete} />
      {autocompletado && <Notice tone="info">Completamos los datos del viajero con los de tu cuenta.</Notice>}

      {pasoActual === 0 && (
        <section className="at-card ti-step" aria-labelledby="ti-s0">
          <h2 id="ti-s0" className="ti-step__title">Confirmar abordaje</h2>
          {ev.puede ? (
            <>
              <Notice tone="success">Check-in disponible hasta {formatDateTime(ev.ventana.cierra, tiquete.vuelo.salida_zona)} (1 hora antes de la salida).</Notice>
              <p className="ti-step__text">Podrás conservar tu silla o elegir otra antes de confirmar. Al confirmar el check-in, la silla queda bloqueada.</p>
              <Button size="lg" onClick={() => setPaso(1)}>Continuar</Button>
            </>
          ) : (
            <>
              <Notice tone="warning">{ev.motivo}</Notice>
              {ev.ventana.estado === 'antes' && tiquete.estado === 'comprado' && (
                <p className="ti-step__text">Se habilita desde el {formatDateTime(ev.ventana.abre, tiquete.vuelo.salida_zona)}.</p>
              )}
              {tiquete.estado === 'reservado' && <Link to="/mis-viajes?ver=reservas" className="btn btn-outline-primary">Ir a mis reservas</Link>}
            </>
          )}
        </section>
      )}

      {pasoActual === 1 && (
        <section className="at-card ti-step" aria-labelledby="ti-s1">
          <h2 id="ti-s1" className="ti-step__title">Conserva o elige tu silla</h2>
          {formError && <Notice tone="danger">{formError}</Notice>}
          <PanelMapa
            cargar={cargarAsientos} permitido={cambio} elegida={elegida} onElegir={setElegida}
            vuelo={tiquete.vuelo} pasajero={[tiquete.viajero?.nombres, tiquete.viajero?.apellidos].filter(Boolean).join(' ')} claseTiquete={tiquete.clase}
            etiquetaConfirmar="Elegir esta silla"
          >
            {cambio.puede && <Notice tone="info">Si eliges otra silla aquí, se usa tu único cambio. Si no eliges ninguna, conservas la actual.</Notice>}
          </PanelMapa>
          <div className="ti-step__actions">
            <Button onClick={hacer} loading={confirming}>{elegida ? 'Elegir esta silla y confirmar check-in' : 'Conservar mi silla y confirmar check-in'}</Button>
            <Button variant="ghost" onClick={() => setPaso(0)} disabled={confirming}>Atrás</Button>
          </div>
        </section>
      )}

      {pasoActual === 2 && <Listo tiquete={tiquete} descargar={descargar} />}
    </div>
  )
}
