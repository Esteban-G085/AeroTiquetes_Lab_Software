import { useState } from 'react'
import { Button, Notice, Skeleton } from '@/components/ui'
import { ErrorState } from '@/components/feedback'
import { useAsyncData } from '@/utils/useAsyncData'
import { hayWebGL } from '../cabina/modelo'
import Cabina3D from './Cabina3D'
import MapaAsientos from './MapaAsientos'

/**
 * Carga y muestra el mapa de UN tiquete. No decide reglas: recibe `permitido` ({ puede, motivo }) ya evaluado.
 * Por defecto es la cabina 3D (integración Sprint 3); si el navegador no tiene WebGL, o la persona prefiere teclado/lector de
 * pantalla, se muestra el mapa simple 2D (SVG), que es el accesible.
 *  cargar()      → Promise<AsientoMapaOut[]>
 *  elegida / onElegir(id) : silla elegida sin confirmar
 *  vuelo / pasajero / claseTiquete / etiquetaConfirmar / onConfirmar(id) : datos y acción de la tarjeta de la cabina 3D
 *  children      : avisos o acciones que van encima del mapa
 */
export default function PanelMapa({ cargar, permitido, elegida, onElegir, vuelo, pasajero, claseTiquete, etiquetaConfirmar, onConfirmar, children }) {
  const { status, data, error, reload } = useAsyncData(cargar)
  const [modo, setModo] = useState(() => (hayWebGL() ? '3d' : '2d'))
  if (status === 'loading') return <div role="status" aria-label="Cargando el mapa de asientos"><Skeleton height="18rem" /></div>
  if (status === 'error') return <ErrorState message={error?.message} onRetry={reload} />

  const actual = data.find((a) => a.estado_visual === 'mia')
  const hay3d = hayWebGL()
  return (
    <div className="ti-panel">
      <p className="ti-panel__current">Tu silla actual: <strong>{actual ? actual.numero : 'sin asignar'}</strong></p>
      {!permitido.puede && <Notice tone="info">{permitido.motivo}</Notice>}
      {children}
      {hay3d && (
        <div className="ti-panel__modo">
          <Button variant="ghost" size="sm" onClick={() => setModo(modo === '3d' ? '2d' : '3d')} aria-pressed={modo === '2d'}>
            {modo === '3d' ? 'Ver mapa simple' : 'Ver cabina 3D'}
          </Button>
          {modo === '3d' && <span className="ti-panel__hint">El mapa simple sirve para usar teclado o lector de pantalla.</span>}
        </div>
      )}
      {modo === '3d' && hay3d ? (
        <Cabina3D
          asientos={data} vuelo={vuelo} pasajero={pasajero} elegida={elegida} permitido={permitido} claseTiquete={claseTiquete}
          etiquetaConfirmar={etiquetaConfirmar}
          onConfirmar={(id) => { onElegir(id); onConfirmar?.(id) }}
          onFallo={() => setModo('2d')}
        />
      ) : (
        <MapaAsientos asientos={data} seleccion={elegida} readOnly={!permitido.puede} onSelect={(id) => onElegir(elegida === id ? null : id)} />
      )}
    </div>
  )
}
