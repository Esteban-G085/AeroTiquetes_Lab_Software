import './Paginacion.css'

/**
 * Controles de página para listados del backend. `pagina` es 1-based; `total` y `tamano`
 * vienen de la respuesta paginada. No renderiza nada si cabe todo en una página.
 */
export default function Paginacion({ pagina = 1, total = 0, tamano = 50, onChange, label = 'resultados' }) {
  const porPagina = Math.max(1, Number(tamano) || 1)
  const paginas = Math.max(1, Math.ceil((Number(total) || 0) / porPagina))
  if (paginas <= 1) return null

  const actual = Math.min(Math.max(Number(pagina) || 1, 1), paginas)
  const ir = (n) => onChange?.(Math.min(Math.max(n, 1), paginas))

  return (
    <nav className="at-pag" aria-label={`Paginación de ${label}`}>
      <button type="button" className="btn btn-sm btn-outline-secondary" disabled={actual <= 1} onClick={() => ir(actual - 1)}>
        Anterior
      </button>
      <span className="at-pag__info" aria-live="polite">Página {actual} de {paginas}</span>
      <button type="button" className="btn btn-sm btn-outline-secondary" disabled={actual >= paginas} onClick={() => ir(actual + 1)}>
        Siguiente
      </button>
    </nav>
  )
}
