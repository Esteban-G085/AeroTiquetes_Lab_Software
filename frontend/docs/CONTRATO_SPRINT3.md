# Contrato Frontend (F1/F2) ⇄ Backend (B1/B2) — Sprint 3

**Para quién:** B1 (tiquetes, sillas, check-in, pasabordo, reubicación, reintegro) y B2 (promociones, cancelación de vuelo, alternativas, mensajería).
**Qué es:** lo que el frontend ya envía y espera. Se suma a `CONTRATO_SPRINT2.md` (lo que no se menciona aquí no cambió). El front está construido contra la **API real** (sin mocks).

## Cómo leer este documento (importante)
El plan del Sprint 3 fija **rutas, métodos y nombres de campo de los cuerpos** (§9 del plan). Pero **no fija la forma de las respuestas** (`TiqueteOut`, `AsientoOut`, `CheckInOut`, `AfectadoOut`, `AlternativaOut`, `MensajeOut`…): esas formas las **asumí** a partir del plan y de los nombres de campo que el plan menciona. Por eso cada ítem lleva una marca:

| Marca | Significa |
|---|---|
| ✅ | Ruta, método y cuerpo **tal como están en el plan** |
| 🔶 | **Forma de la respuesta asumida** por el front → B1/B2: confirmen o corrijan (cada módulo tiene un `api.js`/`rules.js` donde se ajusta) |
| 🔜 | **No está en el plan**; el front lo necesita o lo propone (ver «Respuestas del backend», al final) |

Convenciones de siempre: JWT en `Authorization: Bearer`; `snake_case`; fechas ISO 8601; errores `{ "error": { "code", "message", "fields" } }`. El front muestra `message` tal cual y pinta `fields` en el campo con el **mismo nombre**.

---
## 1. Tiquete — `TiqueteOut` ampliado 🔶  (`src/features/tiquetes/`)
```json
{ "id": 4, "codigo_reserva": "AB12CD", "estado": "comprado", "clase": "economica",
  "numero_silla": 34, "precio": 250000,
  "checkin_en": null, "cambios_silla": 0, "decision_cancelacion": null,
  "pasabordo": { "codigo": "PB-8F3K", "generado_en": "…", "anulado_en": null },
  "viajero": { "nombres": "Ana María", "apellidos": "Gómez", "documento": "1234567890", "correo": "ana@correo.com", "…": "los 9 datos" },
  "vuelo": { …vuelo… } }
```
* `estado`: `reservado` | `comprado` | `cancelado`. **El check-in no cambia el estado** (D2): se sabe por `checkin_en` (≠ null).
* `numero_silla` (entero): asignada al azar al reservar o comprar (D1). `precio`: lo pagado por ese tiquete.
* `cambios_silla`: 0 o 1 (D4). `decision_cancelacion`: `null` | `pendiente` | `reubicado` | `reintegrado` (D7).
* `pasabordo`: `null` o el objeto; **anulado** si `anulado_en ≠ null` (D10; también se acepta `estado: "anulado"`).
* `vuelo` incluye `estado` (`programado` | `sucedido` | `realizado` | `cancelado`).
* **`GET /mi-historial`** (Sprint 2): cada tiquete de `compras[].tiquetes[]` y `reservas[].tiquetes[]` debe traer **`id`, `numero_silla`, `checkin_en`, `decision_cancelacion`, `pasabordo`** (el front arma el historial con eso: badge de check-in, enlace al check-in, cancelar bloqueado tras el check-in).

### ✅ GET `/tiquetes/{id}` (cliente dueño) → `TiqueteOut`
404 o 403 si no es suyo: el front responde igual en ambos casos («No encontramos este tiquete»).

## 2. Sillas — B1-20, B1-21  (HU36, HU37)
### ✅ GET `/tiquetes/{id}/asientos` (cliente dueño) → `AsientoOut[]` 🔶
```json
[ { "id": 126, "numero": 26, "clase": "economica", "estado_visual": "disponible", "espacio_extra": true } ]
```
* `estado_visual`: `disponible` | `no_disponible` | `reservada` | `mia` (el asiento actual de **este** tiquete). Se acepta también `{ "asientos": [...] }`.
* Todos los asientos del vuelo (150 nacional: 1–25 primera; 250 internacional: 1–50 primera). `id` = `asiento_id`; `numero` es lo que ve el usuario. El mapa se dibuja en filas de 5 (2 + pasillo + 3).

### ✅ PATCH `/tiquetes/{id}/silla` `{ "asiento_id": 135 }` → `TiqueteOut` 🔶
Un solo cambio por tiquete y solo antes del check-in (D3, D4). Errores sugeridos (el front muestra `message`): 409 si ya cambió, si ya tiene check-in, si el asiento está ocupado o es de otra clase.
> El front **no** deja elegir silla al reservar ni al comprar (D1): ahí no se manda ningún asiento.

## 3. Check-in y pasabordo — B1-22, B1-23  (HU34, HU35, HU38)
Regla (la valida también el front para explicar): solo `comprado`, desde **24 h** hasta **1 h** antes de `vuelo.salida`; el backend es la autoridad.

| Método y ruta | Cuerpo / params | Respuesta | |
|---|---|---|---|
| ✅ `POST /tiquetes/{id}/check-in` | `{}` o `{ "asiento_id": 135 }` | `CheckInOut` 🔶 | con sesión. Genera el pasabordo y lo envía por correo. `asiento_id` = «conservar o elegir otra» en un solo paso |
| ✅ `GET /tiquetes/{id}/pasabordo` | — | `application/pdf` (binario) | con sesión; el cliente dueño lo descarga |
| ✅ `POST /check-in/rapido/validar` | `{ "codigo_reserva", "documento" }` | `TiqueteOut` 🔶 | **público** (sin sesión) |
| ✅ `GET /check-in/rapido/asientos` | query `codigo_reserva`, `documento` | `AsientoOut[]` | público |
| ✅ `POST /check-in/rapido/confirmar` | `{ "codigo_reserva", "documento", "asiento_id"? }` | `CheckInOut` 🔶 | público. Envía el pasabordo por correo |

`CheckInOut` 🔶 = `{ "tiquete": TiqueteOut, "pasabordo": { … } }` (el front también acepta el tiquete directo).
* El front manda `codigo_reserva` **en mayúsculas y sin espacios**; el `documento` lo manda **tal como se escribe** (el backend normaliza espacios, puntos y guiones, D5).
* Código y documento que no coinciden: 404 (o 422). El front muestra «No encontramos un tiquete con ese código de reserva y ese documento» sin decir cuál falló.
* **Con sesión iniciada**, si el código pertenece a un tiquete del propio cliente, el backend lo resuelve aunque el documento no coincida (útil cuando compró para otra persona): así el front muestra el motivo real —ventana, cancelación o check-in hecho— en vez de un falso «no encontrado». Para un tiquete ajeno sigue siendo el mismo 404.
* **Un visitante no tiene descarga** (el plan no define un endpoint público de PDF): recibe el pasabordo **solo por correo** (pregunta 5).
* **Cancelar compra después del check-in** (D12): el front ya no ofrece «Cancelar compra» si algún tiquete tiene `checkin_en`; el backend debe rechazarlo (409).

---
## 4. Promociones — B2-17  (HU25)  (`src/features/vuelos/`)
| Método y ruta | Cuerpo | Respuesta |
|---|---|---|
| ✅ `POST /admin/vuelos/{id}/promocion` | `{ "porcentaje": 15 }` (entero 1–100) | `PromocionOut` 🔶 `{ "id", "id_vuelo", "porcentaje", "activa": true }` |
| ✅ `DELETE /admin/vuelos/{id}/promocion` | — | 204/200. **Desactiva** (no borra) la promoción activa |

**Precio con promoción (D6) en el vuelo 🔶:**
```json
{ …vuelo…, "precio": 200000, "precio_efectivo": 150000, "promocion": { "porcentaje": 25 } }
```
* `precio` = tarifa vigente; `precio_efectivo` = con el descuento de la promoción activa (si no hay promoción, igual a `precio` o ausente). `promocion.porcentaje` es opcional (si no viene, el front lo calcula de los dos precios).
* El front muestra `precio_efectivo` (precio tachado + «X% de descuento») en la lista de vuelos de administración, en el resumen del formulario de compra, en el carrito (el total usa `precio_efectivo × viajeros`) y en los vuelos de regreso. **El front nunca calcula lo que se cobra**: `POST /compras` debe cobrar `precio_efectivo` y devolver `total` coherente.
* Una promoción activa por vuelo: al aplicar otra, el backend desactiva la anterior. Vale hasta la salida; no cambia tiquetes ya vendidos ni el costo base.
* Errores: 409/422 con `message` (vuelo no programado, ya salió) o `fields.porcentaje`.

---
## 5. Cancelación de vuelo, afectados, reubicación y reintegro — B2-18, B2-19, B1-24  (HU26–HU28)
### ✅ PATCH `/admin/vuelos/{id}/cancelar` `{ "causa"?, "motivo"? }` → `{ "vuelo", "afectados": AfectadoOut[] }` 🔶
* **Cambio respecto al Sprint 2:** la respuesta ahora incluye `afectados` y **ya no reintegra automáticamente** (D7). Cada tiquete vendido queda con `decision_cancelacion = "pendiente"`.
* `causa` = **código** de la lista prefijada (**obligatoria si hay tiquetes vendidos**); `motivo` = detalle libre opcional (≤ 300). ⚠️ Los **6 códigos** de causa «ya publicados» **no los tenía**: el front trae 6 **provisionales** (`clima_adverso`, `falla_tecnica`, `cierre_aeropuerto`, `huelga`, `orden_autoridad`, `otra_fuerza_mayor`) en `src/features/vuelos/rules.js → CAUSAS_CANCELACION`. **Hay que reemplazarlos por los reales** (pregunta 1).
* Se anula el pasabordo de los tiquetes con check-in (D10).

`AfectadoOut` 🔶: `{ "id": <id del tiquete>, "codigo_reserva", "estado", "clase", "precio", "decision_cancelacion", "checkin_en"?, "viajero": { "nombres", "apellidos", "documento" } }` (también se acepta `pasajero` en lugar de `viajero`).

### 🔜 GET `/admin/vuelos/{id}/afectados` → `AfectadoOut[]`
No está en el plan. Se usa **solo** para reabrir la pantalla de afectados después de recargar o desde la lista (cuando el administrador no viene de cancelar). Si no existe, esa pantalla solo funciona justo después de cancelar (pregunta 2).

### ✅ GET `/admin/vuelos/{id}/alternativas` → `AlternativaOut[]` 🔶
El front la llama **con `?tiquete_id=<id del tiquete a reubicar>`** porque «mismo valor pagado» depende del tiquete (pregunta 3).
`AlternativaOut`: `{ "id_vuelo", "codigo", "origen", "destino", "salida", "salida_zona", "precio", "moneda", "cupos_disponibles" }` — mismo destino, mismo valor pagado, cupo disponible, salida futura.

### ✅ POST `/admin/tiquetes/{id}/reubicar` `{ "id_vuelo": 30 }` (B1-24)
Conserva el código de reserva y la clase (asigna silla en el vuelo nuevo), anula el pasabordo y envía correo. Una vez resuelto, un segundo intento debe fallar (409). El front marca al pasajero como «Reubicado».

### ✅ POST `/admin/tiquetes/{id}/reintegrar` (B1-24)
Acredita `precio` pagado a la billetera del comprador, **una sola vez** por tiquete (409 la segunda). Solo tiquetes **comprados**; el front lo bloquea para reservas. Envía correo. El front marca «Reintegrado».

---
## 6. Mensajería como chat de soporte — B2-20  (HU32, HU33)  (`src/features/mensajeria/`)
`mensaje` es la **cabecera del hilo** y `mensaje_entrada` guarda cada intervención. El cliente y el administrador pueden escribir varias veces; **solo el administrador cierra** y el cierre es definitivo (solo lectura, sin reabrir).

* `MotivoChat` (8 opciones, `rules.js` = backend): `consulta`, `soporte_tecnico`, `queja`, `sugerencia`, `facturacion`, `cancelacion`, `equipaje`, `otro`. Se elige al abrir el chat.
* `ResumenChat` (`MensajeOut`, ampliado, compatible con el contrato anterior): `{ id, motivo, estado, asunto, contenido, creado_en, autor: { nombre }, respuesta, cerrado_en, ultima_entrada, total_entradas, sin_respuesta_admin }`. `respuesta` y `ultima_entrada`: `{ contenido, creada_en, administrador: { nombre } | null }`; `lado` en `ultima_entrada`: `cliente | administrador`. Se acepta `administrador` como texto, `nombre_administrador` y `respondida_en` como adaptadores.
* `ConversacionOut` (`GET /mensajes/{id}`): `{ id, motivo, asunto, estado, creado_en, cerrado_en, autor, cerrado_por, entradas: [{ id, lado, contenido, creado_en, administrador }] }`.

| Método y ruta | Quién | Cuerpo / query | Respuesta |
|---|---|---|---|
| ✅ `POST /mensajes` | cliente | `{ motivo, asunto, contenido }` | `201 ResumenChat` (1 entrada del cliente). Visible para **todos** los administradores |
| ✅ `GET /mensajes/mios` | cliente | `?motivo=&estado=` | `ResumenChat[]` propios; 404 si se pide un hilo ajeno |
| ✅ `GET /mensajes/{id}` | cliente dueño **o administrador** | — | `ConversacionOut` con todas las entradas ordenadas; 404 si el cliente pide un hilo ajeno, 403 para `root` |
| ✅ `POST /mensajes/{id}/entradas` | cliente | `{ contenido }` | `201 ConversacionOut`; `409 chat_cerrado` si ya está cerrado |
| ✅ `GET /admin/mensajes` | administrador | `?motivo=&estado=&sin_responder=` | `ResumenChat[]` de todos los clientes; `sin_responder=true` deja fuera los chats con entrada de administrador o `Respuesta` heredada. La bandeja abre en «Sin responder» |
| ✅ `POST /admin/mensajes/{id}/entradas` | administrador | `{ contenido }` | `201 ConversacionOut`; varias veces, `409 chat_cerrado` si cerrado |
| ✅ `POST /admin/mensajes/{id}/cerrar` | administrador | — | `ConversacionOut` con `estado=cerrado`, `cerrado_en`, `cerrado_por`; `409 chat_ya_cerrado` si se repite |
| ✅ `POST /admin/mensajes/{id}/respuesta` | administrador | `{ contenido }` | Alias heredado: **una sola** respuesta, `409 mensaje_ya_respondido` |

* **Asíncrono**, no WebSocket: ambas páginas consultan cada **12 s** (`setInterval`) la lista y el hilo abierto; no hay rutas nuevas (el hilo se abre en la misma pantalla).
* El administrador **no inicia** chats (RF16) y `root` no accede a `/admin/*`. Solo se ve la bandeja con el rol `administrador`.
* Longitudes: `asunto` 5–120, `contenido` del primer mensaje 10–1000, cada entrada 1–1000 (el alias `/respuesta` mantiene 5–1000). Errores de validación en `fields.motivo`, `fields.asunto`, `fields.contenido`.
* La migración `023_chat_mensajeria` migró los mensajes y respuestas anteriores como entradas (`motivo=otro`, `estado=abierto`); no se perdió historial. La `024_chat_indice_cerrado_por` añade el índice de la FK declarado en el modelo. Si un mensaje antiguo quedó sin entradas, `GET /mensajes/{id}` muestra su `contenido` original como primera entrada (`id=0`, `lado=cliente`) para que el hilo nunca aparezca vacío.

---
## 7. Qué cambia en lo que el front ya consumía (Sprint 2)
| Antes | Ahora |
|---|---|
| `tiquetes[].silla` opcional | `numero_silla` siempre (D1). El front acepta ambos nombres |
| `PATCH /admin/vuelos/{id}/cancelar` → vuelo, con `{ motivo }` | → `{ vuelo, afectados }`, con `{ causa, motivo? }`; sin reintegro automático |
| `precio` en carrito y resumen | `precio_efectivo ?? precio` |
| Historial: tiquete con código y viajero | Tiquete con `id`, `numero_silla`, `checkin_en`, `decision_cancelacion`, `pasabordo` |
| Cancelar compra: hasta 1 h antes | Además **bloqueado tras el check-in** (D12) |

## Respuestas del backend (B1) — todas las preguntas del front quedaron cerradas
Verificado contra la API real (PostgreSQL, SMTP y navegador) y contra `/openapi.json`. Las formas 🔶 que asumió el front **se ajustaron en el front** (`adaptadores.js`, `rules.js`, `api.js`), no en el backend, salvo lo marcado como «backend».
1. **Causas de cancelación.** Los códigos publicados son `clima`, `emergencia_medica`, `falla_tecnica`, `huelga`, `restriccion`, `sobreventa`; ya están en `CAUSAS_CANCELACION`. Con tiquetes vendidos `causa` es obligatoria; `motivo` es el detalle libre (máx. 300). Si se manda solo `motivo` con un código de causa, el backend lo toma como causa (compatibilidad con Sprint 2).
2. **`GET /admin/vuelos/{id}/afectados`.** Existe (backend). Devuelve `AfectadoOut[]` con la decisión de cada tiquete.
3. **`alternativas`.** Acepta `?tiquete_id=` (backend): con él compara con lo que pagó el tiquete; sin él usa el precio del vuelo cancelado.
4. **`GET /admin/mensajes`.** Existe (backend), con filtros `motivo`, `estado`, `sin_responder`, además de las rutas nuevas `/entradas` y `/cerrar` (ver §6).
5. **Pasabordo del check-in rápido.** Se agregó `POST /check-in/rapido/pasabordo` `{codigo_reserva, documento}` → PDF (backend, público, solo si el check-in ya se hizo y el pasabordo está vigente). El front lo usa en `descargarPasabordoRapido`; el correo con el PDF adjunto sigue enviándose.
6. **Formas de respuesta.** `TiqueteOut.vuelo` trae `salida_utc`, `llegada_utc` y la zona dentro de `origen`/`destino`; el front lo normaliza en `tiqueteDe` (`salida`, `llegada`, `salida_zona`, `llegada_zona`). `AsientoOut` agrega `fila`, `columna` y `seleccionable`. `VueloOut` trae `costo_efectivo`, `costo_primera_efectivo` y `promocion` (el front los usa con `utils/precio.js`). `AfectadoOut` no trae `pasabordo_id`; el pasabordo se anula con `anulado_en`.
7. **Elegir silla dentro del check-in.** Si `asiento_id` es distinto de la silla actual **cuenta como el único cambio** (HU38) y respeta sus mismas reglas; si coincide con la actual, no consume el cambio.
8. **Reserva sin pagar.** Puede cambiar de silla (es un tiquete activo); **no** puede hacer check-in (`tiquete_no_comprado`) ni reintegrarse.
9. **Longitudes de mensajes.** Asunto 5–120, contenido inicial 10–1000, entradas del chat 1–1000 (alias heredado `/respuesta`: 5–1000). Coinciden con el front.
10. **Ownership.** `404 tiquete_no_encontrado` (no se revela si existe).
11. **Reubicado.** Conserva código de reserva, clase y precio; la silla vieja se libera, el pasabordo anterior se anula (`anulado_en`) y el cliente puede hacer check-in otra vez cuando abra la ventana del nuevo vuelo.

**Cambio de comportamiento acordado en el plan (D7):** cancelar un vuelo ya **no reintegra solo**; cada tiquete queda `decision_cancelacion = pendiente` hasta que el administrador lo reubica o reintegra (una sola vez). El reintegro se acredita a la billetera de **quien compró** el tiquete.

## Fuera del Sprint 3 (no hay nada en el front)
Gestión de noticias y promociones como módulo (HU39/HU40), recomendación (HU43) y chatbot (HU44/HU45). La bandeja de mensajes y el hilo con cierre (antes HU41/HU42) ya están implementados en este Sprint 3 (§6).
