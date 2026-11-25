# Contrato Sprint 3 — integración parcial (B2-17 + B2-20, F2)

Rama: `integration/sprint3-b2-f2`. Este documento describe **solo** lo que se pudo integrar sin los
entregables B1/F1. No reemplaza a `CONTRATO_VUELOS.md` ni a `CONTRATO_SPRINT2.md`: los complementa.

## Alcance incluido

| Historia |Entregable| Incluido |
| --- | --- | --- |
| HU25 Promociones | B2-17 | Alta, reemplazo y retiro de descuento; precios efectivos en búsqueda, detalle y panel |
| HU32/HU33 Mensajería | B2-20 | Envío del cliente, bandeja mínima del administrador y respuesta |

### Diferido a la llegada de B1/F1

- B2-18 (cancelación con afectados) y B2-19 (vuelos alternativos): dependen de
  `Tiquete.decision_cancelacion` y de la migración `022`.
- Los parches de `compras/service.py` y `compras/router.py` de B2-17: son B1/F1.
- F2-17 (pantalla de afectados, reubicar/reintegrar): depende de B1.
- La bandeja completa del administrador (HU41) y la respuesta avanzada: Iteración 4.
- `PATCH /admin/vuelos/{id}/cancelar` mantiene el contrato de Sprint 2: todavía no devuelve
  `{ vuelo, afectados }`.

## Promociones (HU25)

### Escritura (solo administrador)

| Método | Ruta | Cuerpo | Respuesta |
| --- | --- | --- | --- |
| `POST` | `/admin/vuelos/{id}/promocion` | `{ "porcentaje": 25 }` | `201` + `PromocionOut` |
| `DELETE` | `/admin/vuelos/{id}/promocion` | — | `204` (idempotente) |

`PromocionOut`:

```json
{
  "id": 3,
  "id_vuelo": 9,
  "id_administrador": 2,
  "porcentaje": 25,
  "creada_en": "2026-11-25T14:30:00Z",
  "activa": true
}
```

Reglas:

- `porcentaje` es entero estricto de **1 a 100**. Fuera de rango: `422` con
  `error.code = "validacion"` y `error.fields.porcentaje`.
- Solo se puede promocionar un vuelo `programado` con salida futura; si no: `409` con
  `error.code = "vuelo_no_promocionable"`.
- Sin token: `401`. Con token de cliente: `403`.
- Las escrituras son transaccionales. Reemplazar una promoción desactiva la anterior; se conserva el
  historial en la tabla `promocion` (migración `021_promociones`).
- **El costo base no cambia**: `costo` y `costo_primera` siguen siendo las tarifas originales.

### Lectura

Todo `VueloOut` (búsqueda, detalle público y consulta del panel) incorpora:

```json
{
  "costo": 200000,
  "costo_primera": 400000,
  "precio_efectivo": 100000,
  "precio_efectivo_economica": 100000,
  "precio_efectivo_primera": 200000,
  "promocion_porcentaje": 50
}
```

- `precio_efectivo_*`: tarifa con el descuento vigente, en COP enteros (redondeo al peso más cercano).
- `precio_efectivo`: tarifa según la `clase` pedida en la búsqueda; por defecto, económica.
- `promocion_porcentaje`: `0` cuando no hay descuento. Las promociones se desactivan automáticamente
  en la lectura cuando el vuelo ya no está `programado` o su salida pasó.
- El filtro `precioMax`/`precioMin` y los órdenes `precio_asc`/`precio_desc` de `GET /vuelos` usan
  el precio efectivo, no el costo base.

### UI F2

- `ConsultarVueloPage` muestra el panel `PromocionPanel`: porcentaje vigente, tarifas efectivas con
  su precio anterior tachado, formulario para aplicar/reemplazar y confirmación para retirar.
- `VuelosTable` muestra el porcentaje y las tarifas efectivas (con las base como referencia).
- `FlightResults` etiqueta los vuelos con descuento y muestra la tarifa cobrada; `VueloDetalle`
  muestra ambas tarifas efectivas sin ocultar el costo original.

## Mensajería (HU32/HU33)

| Método | Ruta | Cuerpo | Respuesta | Rol |
| --- | --- | --- | --- | --- |
| `POST` | `/mensajes` | `{ "asunto", "contenido" }` | `201` + `MensajeOut` | cliente |
| `GET` | `/mensajes/mios` | — | `200` + `[MensajeOut]` | cliente |
| `GET` | `/admin/mensajes` | — | `200` + `[MensajeAdminOut]` | administrador |
| `POST` | `/admin/mensajes/{id}/respuesta` | `{ "contenido" }` | `201` + `RespuestaOut` | administrador |

`MensajeOut`:

```json
{
  "id": 3,
  "asunto": "Consulta sobre mi vuelo",
  "contenido": "Hola, necesito ayuda.",
  "creado_en": "2026-11-25T14:30:00Z",
  "respuestas": [{
    "id": 5,
    "contenido": "Hemos revisado tu caso.",
    "creada_en": "2026-11-25T15:00:00Z",
    "id_administrador": 2,
    "administrador": "Marta Admin"
  }],
  "estado": "respondido"
}
```

`MensajeAdminOut` agrega `id_cliente` y `cliente` (nombre del cliente, o su usuario si no tiene
nombres registrados).

Reglas:

- `asunto`: 1–150 caracteres; `contenido`: 1–5000. Se recorta el espacio sobrante.
  Fuera de rango: `422` con `error.fields`.
- `GET /mensajes/mios` solo devuelve los mensajes propios; un cliente nunca ve los de otro.
- `GET /admin/mensajes` y la respuesta requieren rol administrador: `401` sin token, `403` con otro rol.
- Responder a un mensaje inexistente: `404` con `error.code = "mensaje_no_encontrado"`.
- Las tablas `mensaje` y `respuesta` ya existían desde la migración `007_noticias`; no hay migración nueva.

### UI F2

Ruta `/admin/mensajes` (módulo `features/mensajeria`): bandeja mínima con asunto, cliente, fecha,
estado, respuestas existentes y un formulario por mensaje para responder.

## Verificación

- Backend: `pytest -q tests/test_promociones.py tests/test_mensajeria_sprint3.py tests/test_contrato_vuelos.py`
  y la suite completa.
- Frontend: `npm run lint`, `npm test` y `npm run build`.
