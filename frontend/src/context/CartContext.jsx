import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { precioParaClase } from '@/features/compra'
import { useAuth } from './AuthContext'

/**
 * Carrito de compras (HU7 / F1-12). Es del cliente y vive en sessionStorage: se pierde al cerrar la pestaña
 * y se vacía al cerrar sesión, igual que el token. El backend no guarda carritos: recibe el contenido en POST /compras.
 *
 * Un ítem = un VUELO (un tramo) con sus viajeros:
 *   { vuelo: {...}, clase, viajeros: [...], tramo: 'ida' | 'vuelta', vuelo_regreso_id? }
 * Un trayecto completo se muestra como dos tramos, pero el item de ida guarda `vuelo_regreso_id`;
 * `api.js` lo envía al backend como un único item `completo`. La silla no se elige: el backend
 * asigna una libre al azar al confirmar la compra o la reserva.
 */
const CartContext = createContext(null)
const KEY = 'at.cart.v3'  // v3: sin selección de sillas (descarta carritos v2 con asientos guardados)

const safe = (fn, fallback) => { try { return fn() } catch { return fallback } }
const read = () => safe(() => {
  const list = JSON.parse(sessionStorage.getItem(KEY))
  return Array.isArray(list) ? list : []
}, [])
const write = (items) => safe(() => sessionStorage.setItem(KEY, JSON.stringify(items)))

/** Subtotal de un ítem: tarifa de la clase elegida × cantidad de viajeros (D3, RF03). */
export const subtotal = (item) => precioParaClase(item.vuelo, item.clase) * (item.viajeros?.length ?? 0)
export const cartTotal = (items) => items.reduce((sum, it) => sum + subtotal(it), 0)
export const cartCount = (items) => items.reduce((sum, it) => sum + (it.viajeros?.length ?? 0), 0)

/**
 * Un vuelo de regreso solo existe dentro de un trayecto completo: si se quita la ida (o se cambia
 * a "solo ida"), el tramo de vuelta queda huérfano y se elimina; la ida deja de anunciar un regreso.
 */
export function limpiarRegresos(items) {
  const ids = new Set(items.map((i) => String(i.vuelo.id)))
  const referenciados = new Set(items
    .map((i) => (i.vuelo_regreso_id == null ? null : String(i.vuelo_regreso_id)))
    .filter(Boolean))
  const esVueltaHuerfana = (i) => i.tramo === 'vuelta' && !referenciados.has(String(i.vuelo.id))
  const referenciaRota = (i) => i.tramo !== 'vuelta' && i.vuelo_regreso_id != null && !ids.has(String(i.vuelo_regreso_id))
  if (!items.some((i) => esVueltaHuerfana(i) || referenciaRota(i))) return items
  return items.filter((i) => !esVueltaHuerfana(i)).map((i) => {
    if (!referenciaRota(i)) return i
    const { vuelo_regreso_id: _vuelo_regreso_id, ...resto } = i // se elimina la referencia rota
    return { ...resto, trayecto: 'ida' }
  })
}

export function CartProvider({ children }) {
  const { isAuthenticated } = useAuth()
  const [items, setItems] = useState(read)

  useEffect(() => { write(items) }, [items])
  // Sin sesión no hay carrito (cierre manual, por inactividad o por vencimiento)
  useEffect(() => { if (!isAuthenticated) setItems([]) }, [isAuthenticated])

  /** Agrega o reemplaza (por vuelo) uno o varios ítems. Un vuelo no puede aparecer dos veces. */
  const upsertItems = useCallback((nuevos) => {
    const list = Array.isArray(nuevos) ? nuevos : [nuevos]
    setItems((prev) => {
      const ids = new Set(list.map((i) => String(i.vuelo.id)))
      const kept = prev.filter((i) => !ids.has(String(i.vuelo.id)))
      return limpiarRegresos([...kept, ...list])
    })
  }, [])

  const removeItem = useCallback((vueloId) => {
    setItems((prev) => limpiarRegresos(prev.filter((i) => String(i.vuelo.id) !== String(vueloId))))
  }, [])

  const clear = useCallback(() => setItems([]), [])

  const value = useMemo(() => ({
    items,
    count: cartCount(items),
    total: cartTotal(items),
    upsertItems,
    removeItem,
    clear,
    getItem: (vueloId) => items.find((i) => String(i.vuelo.id) === String(vueloId)) ?? null,
  }), [items, upsertItems, removeItem, clear])

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}

export function useCart() {
  const ctx = useContext(CartContext)
  if (!ctx) throw new Error('useCart debe usarse dentro de <CartProvider>')
  return ctx
}
