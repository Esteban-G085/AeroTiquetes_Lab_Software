import { useNavigate } from 'react-router-dom'
import { useToast } from '@/components/feedback'
import { BackLink, PageHeader } from '@/components/layout'
import { useCiudades } from '@/utils/useCiudades'
import VueloForm from '../components/VueloForm'
import { crearVuelo, subirImagenNoticiaDeVuelo } from '../api'
import '../vuelos.css'

/** HU18 — Programar un vuelo (solo administrador). */
export default function ProgramarVueloPage() {
  const { ciudades } = useCiudades()
  const navigate = useNavigate()
  const toast = useToast()

  // Sin try/catch: el formulario muestra los errores del backend en cada campo (ApiError.fields).
  async function guardar(payload, imagen) {
    const creado = await crearVuelo(payload)
    if (imagen) {
      try {
        await subirImagenNoticiaDeVuelo(creado.id, imagen)
      } catch {
        // El vuelo ya existe: la imagen se puede agregar después desde Noticias.
        toast.info('El vuelo se programó, pero la imagen no se pudo subir. Puedes agregarla desde Noticias.')
      }
    }
    toast.success(`Vuelo ${creado?.codigo ?? ''} programado correctamente.`.replace('  ', ' '))
    navigate(`/admin/vuelos/${creado.id}`, { replace: true })
  }

  return (
    <div className="vu-page">
      <BackLink to="/admin/vuelos">Volver al panel</BackLink>

      <PageHeader
        eyebrow="Administración"
        title="Programar vuelo"
        subtitle="El código consecutivo, la hora de llegada y los cupos por clase los genera el sistema."
      />

      <VueloForm ciudades={ciudades} onGuardar={guardar} />
    </div>
  )
}
