import { useState } from 'react'
import { Button, Input, Skeleton } from '@/components/ui'
import { EmptyState, ErrorState, useToast } from '@/components/feedback'
import { PageHeader } from '@/components/layout'
import { useAsyncData } from '@/utils/useAsyncData'
import { listarMisMensajes, publicarMensaje } from '../api'
import { ASUNTO_MAX, CONTENIDO_MAX, validarMensaje } from '../rules'
import CampoTexto from '../components/CampoTexto'
import MensajeCard from '../components/MensajeCard'
import '../mensajeria.css'

/** HU32 + HU33 — Muro de mensajes del cliente: publicar un mensaje a los administradores y ver sus respuestas. */
export default function MensajesPage() {
  const toast = useToast()
  const { status, data, error, reload, refresh } = useAsyncData(listarMisMensajes)
  const [values, setValues] = useState({ asunto: '', contenido: '' })
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)

  const onChange = (e) => {
    setValues((v) => ({ ...v, [e.target.name]: e.target.value }))
    setErrors((p) => (p[e.target.name] ? { ...p, [e.target.name]: undefined } : p))
  }

  async function submit(e) {
    e.preventDefault()
    const found = validarMensaje(values)
    setErrors(found)
    setFormError('')
    if (Object.keys(found).length) return
    setSaving(true)
    try {
      await publicarMensaje(values)
      toast.success('Publicamos tu mensaje. Los administradores lo verán y te responderán aquí.')
      setValues({ asunto: '', contenido: '' })
      refresh()
    } catch (err) {
      const known = Object.fromEntries(Object.entries(err.fields ?? {}).filter(([k]) => k in values))
      setErrors(known)
      setFormError(Object.keys(known).length ? '' : err.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="me-page">
      <PageHeader eyebrow="Soporte" title="Mensajes a la aerolínea"
        subtitle="Escribe tu consulta y un administrador te responderá aquí. No es un chat en tiempo real: vuelve más tarde para ver la respuesta." />

      <form className="at-card me-form" onSubmit={submit} noValidate aria-label="Nuevo mensaje">
        <h2 className="me-section">Nuevo mensaje</h2>
        {formError && <div role="alert" className="at-field__error mb-2">{formError}</div>}
        <Input label="Asunto" name="asunto" maxLength={ASUNTO_MAX} autoComplete="off" value={values.asunto} onChange={onChange} error={errors.asunto} />
        <CampoTexto label="Mensaje" name="contenido" max={CONTENIDO_MAX} value={values.contenido} onChange={onChange} error={errors.contenido} />
        <div className="me-form__actions"><Button type="submit" loading={saving}>Publicar mensaje</Button></div>
      </form>

      <section aria-labelledby="me-mios" className="mt-4">
        <h2 id="me-mios" className="me-section">Mis mensajes</h2>
        {status === 'loading' && <div role="status" aria-label="Cargando tus mensajes" className="d-grid gap-3"><Skeleton height="6rem" /><Skeleton height="6rem" /></div>}
        {status === 'error' && <ErrorState message={error?.message} onRetry={reload} />}
        {status === 'ready' && data.length === 0 && <EmptyState icon="chat" title="Aún no has publicado mensajes" message="Cuando publiques uno, aparecerá aquí con su respuesta." />}
        {status === 'ready' && data.length > 0 && <div className="d-grid gap-3">{data.map((m) => <MensajeCard key={m.id} mensaje={m} />)}</div>}
      </section>
    </div>
  )
}
