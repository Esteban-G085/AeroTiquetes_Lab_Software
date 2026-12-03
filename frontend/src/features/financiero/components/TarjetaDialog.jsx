import { useState } from 'react'
import { Button, Input, Modal, Notice, Select } from '@/components/ui'
import { ApiError } from '@/services/apiError'
import { MARCAS_TARJETA, TARJETA_VACIA, TIPOS_TARJETA, validarTarjeta } from '../validators'

/**
 * Registrar o modificar una tarjeta de demostración (HU17).
 * Solo solicita tipo, marca, últimos 4 dígitos, titular y vencimiento (nunca número completo ni CVV).
 */
export default function TarjetaDialog({ open, tarjeta, onSave, onClose }) {
  // El formulario vive en un hijo con `key`, así cada apertura empieza limpia sin efectos de reinicio.
  if (!open) return null
  return <Formulario key={tarjeta?.id ?? 'nueva'} tarjeta={tarjeta} onSave={onSave} onClose={onClose} />
}

function Formulario({ tarjeta, onSave, onClose }) {
  const editando = Boolean(tarjeta)
  const [values, setValues] = useState(editando ? { ...TARJETA_VACIA, ...tarjeta } : { ...TARJETA_VACIA })
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)

  const onChange = (e) => {
    const { name, value } = e.target
    setValues((v) => ({ ...v, [name]: value }))
    setErrors((p) => (p[name] ? { ...p, [name]: undefined } : p))
  }

  async function submit(e) {
    e.preventDefault()
    const found = validarTarjeta(values, new Date())
    setErrors(found)
    if (Object.keys(found).length) { setFormError(''); return }
    setSaving(true); setFormError('')
    try {
      await onSave(values)
    } catch (err) {
      const fields = err instanceof ApiError ? err.fields : {}
      const known = Object.fromEntries(Object.entries(fields).filter(([k]) => k in values))
      setErrors(known)
      setFormError(Object.keys(known).length ? '' : err.message)
      setSaving(false)
    }
  }

  return (
    <Modal open title={editando ? 'Modificar tarjeta' : 'Agregar tarjeta'} onClose={() => !saving && onClose()}
      footer={(
        <>
          <Button variant="outline-secondary" onClick={onClose} disabled={saving}>Cancelar</Button>
          <Button type="submit" form="fi-tarjeta-form" loading={saving}>{editando ? 'Guardar cambios' : 'Guardar tarjeta'}</Button>
        </>
      )}>
      <form id="fi-tarjeta-form" onSubmit={submit} noValidate>
        {formError && <Notice tone="danger" className="mb-3">{formError}</Notice>}
        <Notice tone="info" className="mb-3">Modo demostración: no ingreses datos de una tarjeta real. No se realizan cobros.</Notice>
        <div className="row">
          <div className="col-6">
            <Select label="Tipo de tarjeta" name="tipo" placeholder="Selecciona" options={TIPOS_TARJETA} value={values.tipo} onChange={onChange} error={errors.tipo} />
          </div>
          <div className="col-6">
            <Select label="Marca" name="marca" placeholder="Selecciona" options={MARCAS_TARJETA} value={values.marca} onChange={onChange} error={errors.marca} />
          </div>
        </div>
        <Input label="Últimos 4 dígitos" name="ultimos4" inputMode="numeric" maxLength={4} placeholder="1234" autoComplete="off" value={values.ultimos4} onChange={onChange} error={errors.ultimos4} />
        <Input label="Nombre del titular" name="titular" autoComplete="off" value={values.titular} onChange={onChange} error={errors.titular} />
        <Input label="Vencimiento" name="vencimiento" placeholder="MM/AA" autoComplete="off" value={values.vencimiento} onChange={onChange} error={errors.vencimiento} />
      </form>
    </Modal>
  )
}
