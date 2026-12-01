import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { EmptyState, ErrorState, useToast } from '@/components/feedback'
import { Button, Input, Select } from '@/components/ui'
import { PageHeader } from '@/components/layout'
import { ROLES } from '@/config/roles'
import { useAuth } from '@/context/AuthContext'
import { formatDate } from '@/utils/format'
import {
  listarNoticiasAdmin,
  eliminarNoticia,
} from '../api'
import '../noticias.css'

const ESTADOS = [
  { valor: 'todos', label: 'Todos' },
  { valor: 'vigente', label: 'Vigentes' },
  { valor: 'vencida', label: 'Vencidas' },
  { valor: 'eliminada', label: 'Eliminadas' },
]

/** HU39 — Listado de noticias para administrador con paginación y filtros. */
export default function AdminNoticiasPage() {
  const { rol } = useAuth()
  const toast = useToast()
  const [items, setItems] = useState([])
  const [total, setTotal] = useState(0)
  const [pagina, setPagina] = useState(1)
  const tamano = 50
  const [estado, setEstado] = useState('todos')
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('loading') // loading | ready | error
  const [confirmar, setConfirmar] = useState({ target: null, loading: false })

  const esAdmin = rol === ROLES.ADMIN

  const cargar = useCallback(async () => {
    setStatus('loading')
    try {
      const datos = await listarNoticiasAdmin({ pagina, tamano, estado, q })
      setItems(datos.items)
      setTotal(datos.total || 0)
      setStatus('ready')
    } catch {
      setStatus('error')
    }
  }, [pagina, tamano, estado, q])

  useEffect(() => {
    cargar()
  }, [cargar])

  const estadoDe = (n) => n.estado || 'vigente'

  const badgeEstado = (estadoVal) => {
    const clases = {
      vigente: 'bg-success text-white',
      vencida: 'bg-warning text-dark',
      eliminada: 'bg-danger text-white',
    }
    return `badge ${clases[estadoVal] || 'bg-secondary text-white'}`
  }

  async function confirmarEliminar() {
    setConfirmar((prev) => ({ ...prev, loading: true }))
    try {
      await eliminarNoticia(confirmar.target.id)
      toast.success('La noticia fue eliminada.')
      setConfirmar({ target: null, loading: false })
      await cargar()
    } catch (err) {
      toast.error(err?.message ?? 'No se pudo eliminar la noticia.')
      setConfirmar({ target: null, loading: false })
    }
  }

  return (
    <div className="not-page">
      <a href="#contenido-principal" className="skip-link">Saltar al contenido principal</a>

      <BackLink to="/">Volver al inicio</BackLink>

      <PageHeader
        eyebrow="Administración"
        title="Noticias"
        subtitle="Gestiona las noticias publicadas (crear, editar, eliminar)."
        actions={
          esAdmin && (
            <Link to="/noticias/crear" className="btn btn-primary">
              Nueva noticia
            </Link>
          )
        }
      />

      <main id="contenido-principal" tabIndex={-1}>
        {status === 'loading' && (
          <div className="not-skeleton" role="status" aria-label="Cargando noticias" aria-live="polite">
            <div className="not-card-skeleton" />
            <div className="not-card-skeleton" />
            <div className="not-card-skeleton" />
          </div>
        )}

        {status === 'error' && (
          <ErrorState
            message="No se pudieron cargar las noticias. Intenta de nuevo más tarde."
            onRetry={cargar}
          />
        )}

        {status === 'ready' && items.length === 0 && (
          <EmptyState
            title="No hay noticias"
            message="No se encontraron noticias con los filtros seleccionados."
          />
        )}

        {status === 'ready' && items.length > 0 && (
          <>
            <div className="at-card at-card--padded not-admin-header mb-4">
              <div className="row g-2 align-items-center">
                <div className="col-auto">
                  <Select
                    label="Estado"
                    value={estado}
                    onChange={(e) => {
                      setEstado(e.target.value)
                      setPagina(1)
                    }}
                  >
                    {ESTADOS.map((e) => (
                      <option key={e.valor} value={e.valor}>
                        {e.label}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="col-auto">
                  <Input
                    label="Buscar"
                    placeholder="Título o contenido"
                    value={q}
                    onChange={(e) => {
                      setQ(e.target.value)
                      setPagina(1)
                    }}
                  />
                </div>
                <div className="col-auto">
                  <Button
                    type="button"
                    variant="outline-secondary"
                    size="sm"
                    onClick={() => {
                      setEstado('todos')
                      setQ('')
                      setPagina(1)
                    }}
                  >
                    Limpiar filtros
                  </Button>
                </div>
              </div>
            </div>

            <div className="table-responsive">
              <table className="table table-striped align-middle">
                <thead>
                  <tr>
                    <th>Título</th>
                    <th>Tipo</th>
                    <th>Estado</th>
                    <th>Vigente hasta</th>
                    <th>Creado por</th>
                    <th>Actualizado por</th>
                    <th className="text-end">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((n) => {
                    const vigenteEfectiva = n.vigente_hasta_efectiva
                    return (
                      <tr key={n.id}>
                        <td>
                          <Link to={`/noticias/${n.id}`}>{n.titulo || '(sin título)'}</Link>
                        </td>
                        <td>{n.tipo}</td>
                        <td><span className={badgeEstado(estadoDe(n))}>{estadoDe(n)}</span></td>
                        <td>{vigenteEfectiva ? formatDate(vigenteEfectiva, 'America/Bogota') : '—'}</td>
                        <td>{n.creado_por != null ? `Admin #${n.creado_por}` : '—'}</td>
                        <td>{n.actualizado_por != null ? `Admin #${n.actualizado_por}` : '—'}</td>
                        <td className="text-end">
                          <Link
                            to={`/noticias/${n.id}/editar`}
                            className="btn btn-outline-primary btn-sm me-2"
                          >
                            Editar
                          </Link>
                          <Button
                            type="button"
                            variant="danger"
                            size="sm"
                            onClick={() => setConfirmar({ target: n, loading: false })}
                          >
                            Eliminar
                          </Button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            {total > tamano && (
              <div className="not-paginacion mt-4">
                <Button
                  type="button"
                  variant="outline-secondary"
                  size="sm"
                  disabled={pagina === 1}
                  onClick={() => setPagina(pagina - 1)}
                >
                  Anterior
                </Button>
                <span className="mx-2">
                  Página {pagina} de {Math.ceil(total / tamano)}
                </span>
                <Button
                  type="button"
                  variant="outline-secondary"
                  size="sm"
                  disabled={pagina * tamano >= total}
                  onClick={() => setPagina(pagina + 1)}
                >
                  Siguiente
                </Button>
              </div>
            )}
          </>
        )}
      </main>

      <ConfirmDialog
        open={Boolean(confirmar.target)}
        danger
        loading={confirmar.loading}
        title="Eliminar noticia"
        confirmLabel="Eliminar"
        message={
          confirmar.target
            ? `¿Seguro que quieres eliminar «${confirmar.target.titulo || 'esta noticia'}»? Desaparecerá del listado y no se volverá a publicar.`
            : ''
        }
        onConfirm={confirmarEliminar}
        onCancel={() => !confirmar.loading && setConfirmar({ target: null, loading: false })}
      />
    </div>
  )
}
