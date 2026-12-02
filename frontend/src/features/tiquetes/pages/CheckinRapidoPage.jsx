import { useState } from 'react'
import { Button, Input, Notice, Skeleton } from '@/components/ui'
import { PageHeader } from '@/components/layout'
import { useAsyncData } from '@/utils/useAsyncData'
import { asientosRapido, confirmarRapido, descargarPasabordoRapido, validarRapido as validarRapidoApi } from '../api'
import { normalizarRapido, validarRapido } from '../rules'
import FlujoCheckin from '../components/FlujoCheckin'
import '../tiquetes.css'

/** Valida el código y el documento antes de mostrar el flujo (así el visitante ve el tiquete o el error, sin pasos intermedios vacíos). */
function Validado({ cred, onOtro }) {
  const { status, data, error, reload } = useAsyncData(() => validarRapidoApi(cred))
  if (status === 'loading') return <div role="status" aria-label="Buscando tu tiquete"><Skeleton height="12rem" /></div>
  if (status === 'error') {
    const mensaje = error?.status === 404
      ? 'No encontramos un tiquete con ese código de reserva y ese documento. Revisa los datos e inténtalo de nuevo.'
      : error?.status === 422
        ? 'Revisa el formato del código de reserva y del documento e inténtalo de nuevo.'
        : error?.message
    return (
      <div className="d-grid gap-3">
        <Notice tone="danger">{mensaje}</Notice>
        <div className="d-flex gap-2">
          <Button variant="outline-primary" onClick={onOtro}>Corregir datos</Button>
          {error?.status >= 500 && <Button variant="ghost" onClick={reload}>Reintentar</Button>}
        </div>
      </div>
    )
  }
  return (
    <div className="d-grid gap-3">
      <FlujoCheckin tiquete={data}
        cargarAsientos={() => asientosRapido(cred)}
        confirmar={(asientoId) => confirmarRapido(cred, asientoId)}
        descargar={() => descargarPasabordoRapido(cred)} />
      <div><Button variant="ghost" onClick={onOtro}>Buscar otro tiquete</Button></div>
    </div>
  )
}

/** HU35 + HU38 — Check-in rápido sin sesión: código de reserva + documento (ambos), con el mismo mapa de sillas. */
export default function CheckinRapidoPage() {
  const [values, setValues] = useState({ codigo_reserva: '', documento: '' })
  const [errors, setErrors] = useState({})
  const [cred, setCred] = useState(null)

  const onChange = (e) => {
    setValues((v) => ({ ...v, [e.target.name]: e.target.value }))
    setErrors((p) => (p[e.target.name] ? { ...p, [e.target.name]: undefined } : p))
  }
  function submit(e) {
    e.preventDefault()
    const found = validarRapido(values)
    setErrors(found)
    if (!Object.keys(found).length) setCred(normalizarRapido(values))
  }

  return (
    <div className="ti-page">
      <PageHeader eyebrow="Check-in" title="Check-in rápido" subtitle="Sin iniciar sesión: con tu código de reserva y tu documento." />
      {cred ? (
        <Validado key={`${cred.codigo_reserva}|${cred.documento}`} cred={cred} onOtro={() => setCred(null)} />
      ) : (
        <form className="at-card ti-form" onSubmit={submit} noValidate>
          <h2 className="ti-step__title">Ingresa tus datos para continuar</h2>
          <Input label="Código de reserva" name="codigo_reserva" placeholder="Ej: AB12CD" autoComplete="off" value={values.codigo_reserva} onChange={onChange} error={errors.codigo_reserva} />
          <Input label="Documento de identidad" name="documento" placeholder="Número de documento" autoComplete="off" value={values.documento} onChange={onChange} error={errors.documento} />
          <p className="ti-form__hint">Disponible desde 24 h antes hasta 1 h antes del vuelo. Requiere pago confirmado.</p>
          <Button type="submit" size="lg">Continuar</Button>
        </form>
      )}
    </div>
  )
}
