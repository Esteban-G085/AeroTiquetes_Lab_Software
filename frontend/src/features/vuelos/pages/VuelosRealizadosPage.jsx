import { useEffect, useState } from 'react'
import { EmptyState, ErrorState } from '@/components/feedback'
import { Paginacion } from '@/components/ui'
import { PageHeader } from '@/components/layout'
import { BackLink } from '@/components/layout'
import VuelosTable from '../components/VuelosTable'
import VuelosTableSkeleton from '../components/VuelosTableSkeleton'
import { listarVuelosRealizados } from '../api'
import '../vuelos.css'

/** HU14 — Listar vuelos realizados o sucedidos (solo administrador). */
export default function VuelosRealizadosPage() {
  const [resultado, setResultado] = useState({ status: 'loading', vuelos: [], total: 0, pagina: 1, tamano: 50, error: null })
  const [intento, setIntento] = useState(0)
  const [pagina, setPagina] = useState(1)

  useEffect(() => {
    let vivo = true
    setResultado((r) => ({ ...r, status: 'loading', error: null }))
    listarVuelosRealizados({ pagina })
      .then((data) => {
        const página = Array.isArray(data)
          ? { items: data, total: data.length, pagina: 1, tamano: 50 }
          : data
        const { items, total, pagina: actual, tamano } = página
        if (vivo) setResultado({ status: 'ready', vuelos: items, total, pagina: actual, tamano, error: null })
      })
      .catch((error) => { if (vivo) setResultado({ status: 'error', vuelos: [], error }) })
    return () => { vivo = false }
  }, [intento, pagina])

  const volver = <BackLink to="/admin/vuelos">Volver al panel</BackLink>

  return (
    <div className="vu-page">
      {volver}

      <PageHeader
        eyebrow="Administración"
        title="Vuelos realizados"
        subtitle="Listado de vuelos ya ejecutados (estado realizado o sucedido)."
      />

      {resultado.status === 'ready' && <p className="vu-count">{resultado.total} {resultado.total === 1 ? 'vuelo' : 'vuelos'}</p>}

      <div className="at-enter-3">
        {resultado.status === 'loading' && <VuelosTableSkeleton />}

        {resultado.status === 'error' && (
          <ErrorState message={resultado.error?.message} onRetry={() => setIntento((n) => n + 1)} />
        )}

        {resultado.status === 'ready' && (
          resultado.vuelos.length > 0
            ? <>
                <VuelosTable vuelos={resultado.vuelos} />
                <Paginacion pagina={resultado.pagina} total={resultado.total} tamano={resultado.tamano}
                  onChange={setPagina} label="vuelos realizados" />
              </>
            : (
              <EmptyState
                title="No hay vuelos realizados"
                message="Aún no hay vuelos con estado realizado o sucedido en el sistema."
              />
            )
        )}
      </div>
    </div>
  )
}
