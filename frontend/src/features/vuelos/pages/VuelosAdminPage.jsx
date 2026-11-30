import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { EmptyState, ErrorState } from '@/components/feedback'
import { Notice, Paginacion, Select } from '@/components/ui'
import { PageHeader } from '@/components/layout'
import { ESTADO_OPCIONES } from '@/domain/estados'
import { ciudadesDeColombia, ciudadesDelExterior } from '@/utils/ciudadesOpciones'
import { useCiudades } from '@/utils/useCiudades'
import VuelosTable from '../components/VuelosTable'
import PromocionDialog from '../components/PromocionDialog'
import VuelosTableSkeleton from '../components/VuelosTableSkeleton'
import { listarVuelos } from '../api'
import { adaptarVueloAdmin } from '../adaptadores'
import '../vuelos.css'

const FILTROS_VACIOS = { estado: '', origen: '', destino: '' }

const opcionesDe = (ciudades) => ciudades.map((c) => ({ value: c.codigo, label: `${c.nombre} (${c.codigo})` }))

/** HU19 — Panel de vuelos (solo administrador). Sprint 3: promoción (HU25) y pasajeros afectados (HU26–HU28). */
export default function VuelosAdminPage() {
  const { ciudades, status: ciudadesStatus } = useCiudades()
  const [filtros, setFiltros] = useState(FILTROS_VACIOS)
  const [resultado, setResultado] = useState({ status: 'loading', vuelos: [], total: 0, pagina: 1, tamano: 50, error: null })
  const [intento, setIntento] = useState(0)
  const [pagina, setPagina] = useState(1)
  const [promo, setPromo] = useState(null)

  const clave = JSON.stringify(filtros)

  useEffect(() => {
    let vivo = true
    setResultado((r) => ({ ...r, status: 'loading', error: null }))
    listarVuelos({ ...JSON.parse(clave), pagina })
      .then(({ items, total, pagina: actual, tamano }) => {
        if (vivo) setResultado({ status: 'ready', vuelos: items, total, pagina: actual, tamano, error: null })
      })
      .catch((error) => { if (vivo) setResultado({ status: 'error', vuelos: [], error }) })
    return () => { vivo = false }
  }, [clave, intento, pagina])

  const set = (campo) => (e) => { setPagina(1); setFiltros((f) => ({ ...f, [campo]: e.target.value })) }
  const limpiar = () => { setFiltros(FILTROS_VACIOS); setPagina(1) }

  return (
    <div className="vu-page">
      <PageHeader
        eyebrow="Administración"
        title="Vuelos programados"
        subtitle="Consulta, filtra, programa, edita y cancela los vuelos del sistema."
        actions={(
          <>
            <Link className="btn btn-outline-primary" to="/admin/vuelos/realizados">Vuelos realizados</Link>
            <Link className="btn btn-primary" to="/admin/vuelos/nuevo">Programar vuelo</Link>
          </>
        )}
      />

      {ciudadesStatus === 'fallback' && (
        <Notice tone="info" className="mb-3">
          No pudimos actualizar el catálogo de ciudades con el servidor; los filtros usan el catálogo local.
        </Notice>
      )}

      <div className="vu-filters at-card at-enter-2">
        <Select label="Estado" value={filtros.estado} onChange={set('estado')} placeholder="Todos"
          options={ESTADO_OPCIONES} />
        <Select label="Origen" value={filtros.origen} onChange={set('origen')} placeholder="Todos"
          options={opcionesDe(ciudadesDeColombia(ciudades))} />
        <Select label="Destino" value={filtros.destino} onChange={set('destino')} placeholder="Todos"
          options={opcionesDe([...ciudadesDeColombia(ciudades), ...ciudadesDelExterior(ciudades)])} />
        <button type="button" className="btn btn-outline-secondary vu-filters__clear" onClick={limpiar}>
          Limpiar filtros
        </button>
      </div>

      {resultado.status === 'ready' && <p className="vu-count">{resultado.total} {resultado.total === 1 ? 'vuelo' : 'vuelos'}</p>}

      <div className="at-enter-3">
        {resultado.status === 'loading' && <VuelosTableSkeleton />}

        {resultado.status === 'error' && (
          <ErrorState message={resultado.error?.message} onRetry={() => setIntento((n) => n + 1)} />
        )}

        {resultado.status === 'ready' && (
          resultado.vuelos.length > 0
            ? <>
                <VuelosTable vuelos={resultado.vuelos} onPromocion={(v) => setPromo(adaptarVueloAdmin(v))} />
                <Paginacion pagina={resultado.pagina} total={resultado.total} tamano={resultado.tamano}
                  onChange={setPagina} label="vuelos" />
              </>
            : (
              <EmptyState
                title="No hay vuelos con esos filtros"
                message="Programa un vuelo nuevo o quita los filtros para verlos todos."
              />
            )
        )}
      </div>

      <PromocionDialog vuelo={promo} onClose={() => setPromo(null)} onDone={() => { setPromo(null); setIntento((n) => n + 1) }} />
    </div>
  )
}
