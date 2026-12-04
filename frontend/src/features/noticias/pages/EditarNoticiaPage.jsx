import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useToast } from '@/components/feedback'
import { BackLink, PageHeader } from '@/components/layout'
import { Button, Card, Input, Notice } from '@/components/ui'
import { useAuth } from '@/context/AuthContext'
import { formatDate } from '@/utils/format'
import { validateImagen } from '@/utils/imagen'
import NoticiaImagenPicker from '../components/NoticiaImagenPicker'
import {
  obtenerNoticia,
  editarNoticia,
  eliminarNoticia,
  subirImagenNoticia,
  eliminarImagenNoticia,
} from '../api'
import { validarEdicionNoticia } from '../rules'
import '../noticias.css'

/** HU39 (admin) — Editar una noticia existente (solo administrador). */
export default function EditarNoticiaPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  useAuth() // verifica sesión (protegido por RouteGuard con rol ADMIN)

  const [noticia, setNoticia] = useState(null)
  const [status, setStatus] = useState('loading') // loading | ready | error | not-found

  const [titulo, setTitulo] = useState('')
  const [contenido, setContenido] = useState('')
  const [tipo, setTipo] = useState('vuelo')
  const [imagenActual, setImagenActual] = useState('')
  const [imagenFile, setImagenFile] = useState(null)
  const [quitarImagen, setQuitarImagen] = useState(false)
  const [idVuelo, setIdVuelo] = useState('')
  const [vigenteHasta, setVigenteHasta] = useState('')
  const [publicadaEn, setPublicadaEn] = useState('')

  const [enviando, setEnviando] = useState(false)
  const [errores, setErrores] = useState({})
  const [errorGeneral, setErrorGeneral] = useState('')
  const [formTouched, setFormTouched] = useState(false)

  const cargar = useCallback(async () => {
    setStatus('loading')
    try {
      const n = await obtenerNoticia(id)
      setNoticia(n)
      setTitulo(n.titulo || '')
      setContenido(n.contenido || '')
      setTipo(n.tipo || 'vuelo')
      setImagenActual(n.imagen_url || '')
      setImagenFile(null)
      setQuitarImagen(false)
      setIdVuelo(String(n.id_vuelo ?? ''))
      setPublicadaEn(n.publicada_en || '')
      if (n.vigente_hasta) {
        // Convertir ISO UTC a datetime-local (hora local del navegador)
        const d = new Date(n.vigente_hasta)
        const offset = d.getTimezoneOffset() * 60000
        const local = new Date(d.getTime() - offset)
        setVigenteHasta(local.toISOString().slice(0, 16))
      }
      setStatus('ready')
    } catch (err) {
      setStatus(err?.status === 404 ? 'not-found' : 'error')
    }
  }, [id])

  useEffect(() => {
    cargar()
  }, [cargar])

  const hayCambiosSinGuardar =
    formTouched &&
    (titulo.trim() !== '' ||
      contenido.trim() !== '' ||
      tipo !== 'vuelo' ||
      imagenFile !== null ||
      quitarImagen ||
      idVuelo !== '' ||
      vigenteHasta !== '')

  const limpiarErrores = () => {
    setErrores({})
    setErrorGeneral('')
  }

  async function enviar(e) {
    e.preventDefault()
    limpiarErrores()
    const { errores: locales, payload } = validarEdicionNoticia(
      { titulo, contenido, tipo, idVuelo, vigenteHasta },
      publicadaEn
    )
    const errorImagen = validateImagen(imagenFile)
    if (errorImagen) locales.imagen = errorImagen
    if (Object.keys(locales).length) {
      setErrores(locales)
      return
    }
    setEnviando(true)
    try {
      await editarNoticia(id, payload)
      let avisoImagen = ''
      if (imagenFile) {
        try {
          await subirImagenNoticia(id, imagenFile)
        } catch {
          avisoImagen = 'Los cambios se guardaron, pero la imagen no se pudo subir. Intenta de nuevo más tarde.'
        }
      } else if (quitarImagen) {
        try {
          await eliminarImagenNoticia(id)
        } catch {
          avisoImagen = 'Los cambios se guardaron, pero la imagen no se pudo quitar. Intenta de nuevo más tarde.'
        }
      }
      if (avisoImagen) toast.info(avisoImagen)
      toast.success('Noticia actualizada correctamente.')
      navigate('/admin/noticias', { replace: true })
    } catch (err) {
      if (err?.fields) {
        setErrores(err.fields)
      }
      setErrorGeneral(err?.message ?? 'No se pudo editar la noticia.')
    } finally {
      setEnviando(false)
    }
  }

  async function confirmarEliminar() {
    setEnviando(true)
    try {
      await eliminarNoticia(id)
      toast.success('La noticia fue eliminada.')
      navigate('/admin/noticias', { replace: true })
    } catch (err) {
      setEnviando(false)
      toast.error(err?.message ?? 'No se pudo eliminar la noticia.')
    }
  }

  const handleTituloChange = (e) => {
    setFormTouched(true)
    setTitulo(e.target.value)
  }
  const handleContenidoChange = (e) => {
    setFormTouched(true)
    setContenido(e.target.value)
  }
  const handleTipoChange = (e) => {
    setFormTouched(true)
    setTipo(e.target.value)
  }
  const handleImagenChange = (file) => {
    setFormTouched(true)
    setImagenFile(file)
    setQuitarImagen(false)
    setErrores((prev) => ({ ...prev, imagen: undefined }))
  }
  const handleQuitarImagen = () => {
    setFormTouched(true)
    setImagenFile(null)
    if (imagenActual) setQuitarImagen(true)
    setErrores((prev) => ({ ...prev, imagen: undefined }))
  }
  const handleIdVueloChange = (e) => {
    setFormTouched(true)
    setIdVuelo(e.target.value)
  }
  const handleVigenteHastaChange = (e) => {
    setFormTouched(true)
    setVigenteHasta(e.target.value)
  }

  if (status === 'loading') {
    return (
      <div className="not-page">
        <PageHeader eyebrow="Administración" title="Cargando noticia…" />
      </div>
    )
  }

  if (status === 'not-found') {
    return (
      <div className="not-page">
        <BackLink to="/admin/noticias">Volver a noticias</BackLink>
        <PageHeader
          eyebrow="Administración"
          title="Noticia no encontrada"
          subtitle="La noticia no existe o ya fue eliminada."
        />
      </div>
    )
  }

  if (status === 'error') {
    return (
      <div className="not-page">
        <BackLink to="/admin/noticias">Volver a noticias</BackLink>
        <PageHeader
          eyebrow="Administración"
          title="Error al cargar la noticia"
          subtitle="Intenta de nuevo más tarde."
        />
      </div>
    )
  }

  return (
    <div className="not-page">
      <BackLink to="/admin/noticias">Volver a noticias</BackLink>

      <PageHeader
        eyebrow="Administración"
        title="Editar noticia"
        subtitle={`Publicada el ${formatDate(noticia.publicada_en, 'America/Bogota')}`}
      />

      <Card as="form" className="not-card at-card--padded" onSubmit={enviar} noValidate>
        <div className="not-form__grid">
          <Input
            label="Tipo *"
            type="text"
            value={tipo}
            onChange={handleTipoChange}
            placeholder="vuelo"
            required
            error={errores.tipo}
          />
          <Input
            label="Título"
            type="text"
            value={titulo}
            onChange={handleTituloChange}
            placeholder="Título de la noticia"
            error={errores.titulo}
          />
          <div className="at-field">
            <label htmlFor="contenido" className="form-label">
              Contenido
            </label>
            <textarea
              id="contenido"
              className={`form-control ${errores.contenido ? 'is-invalid' : ''}`}
              value={contenido}
              onChange={handleContenidoChange}
              placeholder="Escribe el cuerpo de la noticia…"
              rows={5}
              maxLength={10000}
              aria-invalid={!!errores.contenido || undefined}
              aria-describedby={errores.contenido ? 'error-contenido' : undefined}
            />
            {errores.contenido && (
              <p id="error-contenido" className="at-field__error" role="alert">
                {errores.contenido}
              </p>
            )}
          </div>
          <div className="not-form__full">
            <NoticiaImagenPicker
              file={imagenFile}
              imagenUrl={quitarImagen ? null : imagenActual}
              error={errores.imagen}
              onChange={handleImagenChange}
              onQuitar={handleQuitarImagen}
            />
          </div>
          <Input
            label="ID de vuelo vinculado (opcional)"
            type="number"
            min="1"
            value={idVuelo}
            onChange={handleIdVueloChange}
            placeholder="Ej. 12"
            error={errores.id_vuelo}
          />
          <Input
            label="Vigente hasta *"
            type="datetime-local"
            value={vigenteHasta}
            onChange={handleVigenteHastaChange}
            required
            error={errores.vigente_hasta}
          />
        </div>

        <div className="mt-4">
          <small className="text-muted">
            La vigencia debe estar entre la fecha de publicación ({formatDate(noticia.publicada_en, 'America/Bogota')}) y 8 días después.
          </small>
        </div>

        {errorGeneral && (
          <Notice tone="danger" className="mt-4" role="alert">
            {errorGeneral}
          </Notice>
        )}

        <div className="not-form__actions mt-4">
          <Button type="submit" loading={enviando} disabled={enviando}>
            Guardar cambios
          </Button>
          <Button
            type="button"
            variant="outline-secondary"
            onClick={() => {
              if (
                hayCambiosSinGuardar &&
                !window.confirm('¿Descartar los cambios sin guardar?')
              ) {
                return
              }
              navigate('/admin/noticias', { replace: true })
            }}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            variant="danger"
            onClick={confirmarEliminar}
            disabled={enviando}
          >
            Eliminar noticia
          </Button>
        </div>
      </Card>
    </div>
  )
}
