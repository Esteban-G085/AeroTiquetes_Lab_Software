import { useEffect, useId, useMemo, useRef } from 'react'
import { Button, Icon } from '@/components/ui'
import { resolveMediaUrl } from '@/utils/media'
import './NoticiaImagenPicker.css'

/**
 * Selector de imagen de una noticia (opcional) con vista previa.
 * La validación (JPG/PNG <= 2 MB) la hace el formulario que lo usa.
 *
 * `imagenUrl` es la imagen ya guardada (al editar); `file` es la nueva
 * selección del equipo, que se sube después de guardar la noticia.
 */
export default function NoticiaImagenPicker({
  file = null,
  imagenUrl = null,
  error = null,
  label = 'Imagen (opcional)',
  onChange,
  onQuitar,
  disabled = false,
}) {
  const inputRef = useRef(null)
  const id = useId()
  const etiquetaId = `${id}-label`

  // Solo la selección local necesita una URL temporal; las del backend no se revocan.
  const previewFile = useMemo(() => (file ? URL.createObjectURL(file) : null), [file])
  useEffect(() => () => { if (previewFile) URL.revokeObjectURL(previewFile) }, [previewFile])

  const preview = previewFile ?? resolveMediaUrl(imagenUrl)
  const hayImagen = Boolean(preview)

  const elegir = (e) => {
    const elegido = e.target.files?.[0] ?? null
    onChange?.(elegido)
    e.target.value = '' // permite volver a elegir el mismo archivo
  }

  return (
    <div className="not-imagen">
      <span id={etiquetaId} className="form-label">{label}</span>

      <div className="not-imagen__cuerpo">
        <div className="not-imagen__preview" aria-hidden="true">
          {preview
            ? <img src={preview} alt="" />
            : <Icon name="camera" size={30} />}
        </div>

        <div className="not-imagen__acciones">
          <input
            ref={inputRef}
            id={id}
            type="file"
            accept="image/jpeg,image/png"
            className="not-imagen__input"
            onChange={elegir}
            disabled={disabled}
            aria-labelledby={etiquetaId}
            aria-describedby={error ? `${id}-err` : `${id}-hint`}
          />
          <div className="not-imagen__botones">
            <Button
              type="button"
              variant="outline-secondary"
              onClick={() => inputRef.current?.click()}
              disabled={disabled}
            >
              {hayImagen ? 'Cambiar imagen' : 'Elegir imagen'}
            </Button>
            {hayImagen && (
              <Button type="button" variant="link" onClick={onQuitar} disabled={disabled}>
                Quitar imagen
              </Button>
            )}
          </div>
          <small id={`${id}-hint`} className="text-muted">
            JPG o PNG, máximo 2 MB. Si no eliges una, la noticia usa la portada vectorial.
          </small>
          {error && (
            <p id={`${id}-err`} className="at-field__error" role="alert">{error}</p>
          )}
        </div>
      </div>
    </div>
  )
}
