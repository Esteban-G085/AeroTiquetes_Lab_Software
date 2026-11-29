# Contrato Sprint 3 — integración B2/F2 sobre B1/F1

Rama: `integration/sprint3-b2-f2`. Tras integrar el PR #8 (`sprint3-b1`), el contrato canónico es
`CONTRATO_SPRINT3.md` (B1/F1). Este documento conserva el detalle del trabajo B2/F2 y señala los
nombres compatibles que sigue consumiendo el panel del administrador.

## Alcance incluido

| Historia | Entregable | Estado tras la integración |
| --- | --- | --- |
| HU25 Promociones | B2-17 + B1 | Contrato canónico de B1; se conservan aliases `precio_efectivo_*` para el panel B2 |
| HU26–HU28 Cancelación, afectados y reintegro | B2-18/19 + F2-17 + B1 | Implementado por B1/F1 (migración `022`, tiquetes y cabina) |
| HU32/HU33 Mensajería | B2-20 + F1/F2 | Contrato canónico de F1/F1; se retiró la implementación duplicada de `noticias` |

Ya no hay entregables diferidos de esta rama: lo que antes estaba pendiente quedó cubierto por el
PR #8.

## Promociones (HU25)

### Escritura (solo administrador)

| Método | Ruta | Cuerpo | Respuesta |
| --- | --- | --- | --- |
| `POST` | `/admin/vuelos/{id}/promocion` | `{ "porcentaje": 25 }` | `201` + `PromocionOut` |
| `DELETE` | `/admin/vuelos/{id}/promocion` | — | `204`; si ya no hay activa, `404 promocion_no_encontrada` |

`PromocionOut` (canónico):

```json
{
  "id": 3,
  "id_vuelo": 9,
  "porcentaje": 25,
  "activa": true,
  "creada_en": "2026-11-25T14:30:00Z"
}
```

Reglas:

- `porcentaje` es entero de **1 a 100**. Fuera de rango o no entero: `422` con
  `error.code = "validacion"` y `error.fields.porcentaje`.
- Solo se promociona un vuelo `programado` con salida futura; si no: `409` con
  `error.code = "promocion_no_aplicable"` (o `conflicto_concurrencia` si dos administradores aplican
  a la vez).
- Sin token: `401`. Con token de cliente: `403`.
- Reemplazar desactiva la anterior sin borrarla; se conserva el historial (migración
  `021_promociones`). El `costo` base y los tiquetes ya vendidos no cambian.

### Lectura

Todo `VueloOut` (búsqueda, detalle público y consulta del panel) incorpora el contrato canónico:

```json
{
  "costo": 200000,
  "costo_primera": 400000,
  "promocion": { "porcentaje": 50 },
  "costo_efectivo": 100000,
  "costo_primera_efectivo": 200000,
  "precio_efectivo": 100000
}
```

- `promocion`: `null` cuando no hay descuento vigente.
- `costo_efectivo` / `costo_primera_efectivo`: tarifas con el descuento, en COP enteros (redondeo
  al peso más cercano).
- `precio_efectivo`: tarifa según la `clase` pedida en la búsqueda; por defecto, económica.
- Aliases del panel B2, con los mismos importes: `precio_efectivo_economica`,
  `precio_efectivo_primera` y `promocion_porcentaje` (`0` cuando no hay descuento).
- El filtro `precioMax`/`precioMin` y los órdenes `precio_asc`/`precio_desc` de `GET /vuelos` usan
  el precio efectivo, no el costo base.

### UI F2

- `ConsultarVueloPage` muestra `PromocionPanel`: porcentaje vigente, tarifas efectivas, formulario
  para aplicar/reemplazar y confirmación para retirar.
- `VuelosTable` y `VueloDetalle` muestran la tarifa con descuento y el precio anterior como
  referencia; `FlightResults` etiqueta los vuelos promocionados.

## Mensajería (HU32/HU33)

| Método | Ruta | Cuerpo | Respuesta | Rol |
| --- | --- | --- | --- | --- |
| `POST` | `/mensajes` | `{ "asunto", "contenido" }` | `201` + `MensajeOut` | cliente |
| `GET` | `/mensajes/mios` | — | `200` + `[MensajeOut]` | cliente |
| `GET` | `/admin/mensajes` | `?sin_responder=true` opcional | `200` + `[MensajeOut]` | administrador |
| `POST` | `/admin/mensajes/{id}/respuesta` | `{ "contenido" }` | `200` + `MensajeOut` | administrador |

`MensajeOut` (canónico):

```json
{
  "id": 3,
  "asunto": "Consulta sobre mi vuelo",
  "contenido": "Hola, necesito ayuda.",
  "creado_en": "2026-11-25T14:30:00Z",
  "autor": { "nombre": "Ana Gomez" },
  "respuesta": {
    "contenido": "Hemos revisado tu caso.",
    "creada_en": "2026-11-25T15:00:00Z",
    "administrador": { "nombre": "Marta Admin" }
  }
}
```

Reglas:

- `asunto`: 5–120 caracteres; `contenido`: 10–1000; `respuesta`: 5–1000. Se limpia el espacio
  sobrante. Fuera de rango: `422` con `error.fields`.
- `respuesta` es **singular**: el administrador responde una sola vez; la segunda respuesta da
  `409 mensaje_ya_respondido`. El administrador no publica mensajes (`403`).
- `GET /mensajes/mios` solo devuelve los propios; `401` sin token, `403` con rol incorrecto.
- Para responder un mensaje inexistente: `404`.
- Las tablas `mensaje` y `respuesta` vienen de la migración `007_noticias`; no hay migración nueva.

### UI F1/F2

Rutas `/mensajes` (cliente) y `/admin/mensajes` (administrador), implementadas por el módulo
`features/mensajeria` del PR #8.

## Verificación

- Backend: `pytest -q tests/test_promociones.py tests/test_sprint3_promociones_mensajes.py tests/test_contrato_vuelos.py`
  y la suite completa.
- Frontend: `npm run lint`, `npm test` y `npm run build`.
