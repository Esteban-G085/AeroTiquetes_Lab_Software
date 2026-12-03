import { http } from '@/services/http'
import { normalizarVencimiento } from './validators'

// Cliente de API de Gestión financiera (B1-16, HU10). Contrato real del backend: docs/CONTRATO_COMPRAS.md §1
// La billetera se crea con saldo 0 al primer acceso del cliente.
// Sin historial de movimientos ni comprobantes: el SRS los excluye (RF19, RF20).
//
// Nunca se envían ni se almacenan números completos de tarjetas ni códigos CVV.

const text = (v) => String(v ?? '').trim()

const saldoDe = (data) => ({ saldo: data.saldo, moneda: 'COP' })

/** GET /mi-billetera → { saldo, moneda } */
export async function obtenerBilletera() {
  const { data } = await http.get('/mi-billetera')
  return saldoDe(data)
}

/** Recargar exige elegir una tarjeta registrada y vigente; el backend audita cuál se usó.
 *  POST /mi-billetera/agregar-saldo { monto, id_tarjeta } → { saldo }. Nunca se envía el CVV. */
export async function agregarSaldo(monto, idTarjeta) {
  const { data } = await http.post('/mi-billetera/agregar-saldo', {
    monto, id_tarjeta: Number(idTarjeta),
  })
  return saldoDe(data)
}

/** "12/2030" → "12/30" (así lo muestra y lo edita la pantalla). */
const vencimientoCorto = (v) => {
  const m = /^(\d{2})\/(\d{2})(\d{2})?$/.exec(String(v ?? ''))
  return m ? `${m[1]}/${m[3] ?? m[2]}` : String(v ?? '')
}

/** Tarjeta del backend → tarjeta de la pantalla (solo últimos 4 dígitos). */
export const adaptarTarjeta = (t) => ({
  id: t.id,
  tipo: t.tipo,
  marca: t.marca ?? 'Otra',
  ultimos4: t.ultimos4,
  titular: t.titular,
  vencimiento: vencimientoCorto(t.fecha_expiracion),
})

const CAMPOS_DEL_FORMULARIO = { fecha_expiracion: 'vencimiento' }

/** Los errores por campo usan `fecha_expiracion`; el formulario lo llama `vencimiento`. */
function adaptarError(err) {
  if (err && typeof err === 'object' && err.fields) {
    err.fields = Object.fromEntries(Object.entries(err.fields).map(([k, v]) => [CAMPOS_DEL_FORMULARIO[k] ?? k, v]))
  }
  return err
}

const asList = (data) => (Array.isArray(data) ? data : data?.items ?? [])

/** GET /mi-billetera/tarjetas → [{ id, tipo, marca, ultimos4, titular, vencimiento }] */
export async function listarTarjetas() {
  const { data } = await http.get('/mi-billetera/tarjetas')
  return asList(data).map(adaptarTarjeta)
}

const toPayload = (v) => ({
  tipo: v.tipo,
  marca: v.marca,
  ultimos4: text(v.ultimos4),
  titular: text(v.titular),
  fecha_expiracion: normalizarVencimiento(v.vencimiento),
})

/** POST /mi-billetera/tarjetas */
export async function crearTarjeta(values) {
  try {
    const { data } = await http.post('/mi-billetera/tarjetas', toPayload(values))
    return adaptarTarjeta(data)
  } catch (err) {
    throw adaptarError(err)
  }
}

/** PUT /mi-billetera/tarjetas/{id} */
export async function actualizarTarjeta(id, values) {
  try {
    const { data } = await http.put(`/mi-billetera/tarjetas/${encodeURIComponent(id)}`, toPayload(values))
    return adaptarTarjeta(data)
  } catch (err) {
    throw adaptarError(err)
  }
}

/** DELETE /mi-billetera/tarjetas/{id} */
export async function eliminarTarjeta(id) {
  await http.delete(`/mi-billetera/tarjetas/${encodeURIComponent(id)}`)
}
