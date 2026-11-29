import { useId } from 'react'

/** Área de texto con etiqueta, contador y error, con el mismo comportamiento accesible que `Input`. */
export default function CampoTexto({ label, name, value, onChange, error, max, rows = 4, hint }) {
  const id = useId()
  const errId = `${id}-err`
  return (
    <div className="at-field">
      <label htmlFor={id} className="form-label">{label}</label>
      <textarea id={id} name={name} rows={rows} maxLength={max} className={`form-control${error ? ' is-invalid' : ''}`}
        value={value} onChange={onChange} aria-invalid={error ? 'true' : undefined} aria-describedby={error ? errId : undefined} />
      <div className="me-counter">
        {hint && <span>{hint}</span>}
        {max && <span aria-hidden="true">{value.length}/{max}</span>}
      </div>
      {error && <div id={errId} role="alert" className="at-field__error">{error}</div>}
    </div>
  )
}
