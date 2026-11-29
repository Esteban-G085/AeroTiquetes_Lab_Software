# Estado del Sprint 3 — Frontend (F1 + F2)

Alcance según `Plan_Sprint_3.md`: **API real, sin mocks**, HU 25–28 y 32–38:
promoción (25), cancelación de vuelo, reubicación y reintegro (26–28), mensajería (32, 33), check-in con sesión y rápido (34, 35),
consultar tiquete (36), mapa de asientos y cambio único de silla (37) y silla en el check-in rápido (38).
Las tareas de backend (B1-19 … B2-21) **no** están en este entregable: el front las consume según **`CONTRATO_SPRINT3.md`** (documento para B1 y B2, con 11 preguntas abiertas).

## ⚠️ Lo que se verificó y lo que NO (leer primero)
1. **Sin `npm install` en el entorno donde se construyó** (no había internet): **Vitest, ESLint y `vite build` no se corrieron aquí.**
2. **Este zip se construyó sobre MI entrega del Sprint 2**, no sobre el repositorio real del equipo (que, según el plan, ya tiene su propio Sprint 2 con cientos de pruebas).
   Donde el plan fija rutas y cuerpos (§9) los usé tal cual; **las formas de las respuestas (`TiqueteOut`, `AsientoOut`, `AfectadoOut`, `MensajeOut`…) las asumí** a partir del plan.
   Eso está listado, marca por marca, en `CONTRATO_SPRINT3.md` (🔶) y es lo primero que hay que contrastar con `/openapi.json`. Al integrar con el repo real, copien por módulo: `features/tiquetes`, `features/mensajeria`, y los archivos nuevos de `features/vuelos` y `features/compra` (ver CHANGELOG).

| Verificación | Resultado |
|---|---|
| Todo el código y todas las pruebas se empaquetan con esbuild sin errores de sintaxis ni importaciones; sin imports sin usar | ✅ |
| Lógica pura (reglas de tiquete/check-in/sillas, promoción y causas, afectados, mensajes, precio efectivo, compra, billetera): **66 pruebas** ejecutadas en Node (33 son nuevas de este sprint) | ✅ 66/66 |
| Componentes nuevos renderizados en Node (mapa de asientos, ficha del tiquete, flujo de check-in, mensajes, tabla con descuento, historial) sin `undefined`/`NaN` | ✅ |
| Pruebas de pantallas (Vitest + Testing Library): **≈ 60 nuevas** (tiquete, check-in con sesión y rápido, mapa, mensajería cliente/administrador, promoción, cancelación, afectados, reubicar, reintegrar) y varias ajustadas | ⏳ **escritas, no ejecutadas** |
| `npm run lint`, `npm run build`, `npm run e2e`, `npm run audit:ui` | ⏳ **no ejecutados** |
| Integración con el backend real | ⏳ **no probada** |

**Antes de mergear:** `npm ci && npm run lint && npm test && npm run build`. Si una prueba de pantalla falla, lo más probable es un nombre accesible de botón o campo en el selector, no un defecto de la lógica.

## Tareas

| Tarea | Entregable | Dónde | Estado |
|---|---|---|---|
| F1-17 | Publicar mensaje y consultar los propios con respuesta y administrador | `features/mensajeria` · `/mensajes` | ✅ |
| F1-18 | Ruta `/tiquetes/:id` y ampliación del modal de detalle | `features/tiquetes` · `/tiquetes/:id` · modal de `/mis-viajes` | ✅ |
| F1-19 | Componente reutilizable `MapaAsientos` con los cinco estados visuales | `tiquetes/components/MapaAsientos` | ✅ |
| F1-20 | Cambio de silla único desde el detalle del tiquete | `/tiquetes/:id` | ✅ |
| F1-21 | Check-in con sesión: ventana, autocompletado, confirmación y descarga PDF | `/tiquetes/:id/check-in` | ✅ |
| F1-22 | Check-in rápido para visitante, reutilizando el mapa | `/check-in` (público) | ✅ · descarga: pregunta 5 |
| F1-23 | Vitest de mensajería, tiquete, mapa y check-in | `*.test.js(x)` | ✅ escritas · ⏳ por ejecutar |
| F2-16 | Aplicar/desactivar promoción en el panel; mostrar precio efectivo | `/admin/vuelos` (diálogo «Promoción») | ✅ |
| F2-17 | Gestión de cancelación: afectados, alternativas, reubicar y reintegrar | `/admin/vuelos/:id/cancelar` → `/admin/vuelos/:id/afectados` | ✅ · causas: pregunta 1 |
| F2-18 | Acción mínima de respuesta a mensaje | `/admin/mensajes` | ✅ · lista: pregunta 4 |
| F2-19 | Vitest del panel Sprint 3 | `*.test.js(x)` | ✅ escritas · ⏳ por ejecutar |

## Demo de cierre (sección 1 del plan) — qué pantalla cubre cada paso
1. **Promoción y precio efectivo** → `/admin/vuelos` → «Promoción». El precio con descuento se ve en la lista, el resumen de compra, el carrito y los vuelos de regreso. ⚠️ *La búsqueda y el detalle de vuelo son los stubs de Sprint 1 (F2)*: toman `toFlightProps`, que ya usa `precio_efectivo`.
2. **Comprar, abrir el tiquete, ver el mapa y cambiar la silla una vez** → `/mis-viajes` → «Ver detalle» → «Abrir tiquete» → `/tiquetes/:id`.
3. **Check-in dentro de la ventana; pasabordo por correo y descarga** → `/tiquetes/:id/check-in`.
4. **Visitante: check-in rápido y silla con el mismo mapa** → `/check-in`.
5. **Admin: cancelar vuelo con tiquetes, reubicar a uno y reintegrar a otro** → `/admin/vuelos/:id/cancelar` → `/afectados`.
6. **Cliente publica mensaje y ve la respuesta con el administrador** → `/mensajes` (cliente) y `/admin/mensajes` (administrador responde).

## Reglas del plan (sección 10) en el front

**HU25 · Promoción**
- [x] Porcentaje entero 1–100, validado; vista previa del precio (aproximada; el backend calcula).
- [x] Una promoción activa por vuelo: el diálogo avisa que la nueva reemplaza a la anterior y permite **quitarla** (desactivar).
- [x] Solo vuelos programados que no han salido.
- [x] `precio_efectivo` se muestra (con el precio anterior tachado y «X% de descuento») en lista de administración, resumen, carrito y regreso.
- [ ] «En búsqueda y detalle de vuelo» — son pantallas de Sprint 1 (F2) que siguen siendo stubs en este zip.

**HU26 · Cancelación**
- [x] Solo vuelos `programado` que no han salido.
- [x] Causa de la lista prefijada, obligatoria si hay tiquetes vendidos. ⚠️ **Los 6 códigos son provisionales** (pregunta 1).
- [x] Lista de afectados con decisión `pendiente`; pantalla con pendientes/resueltos y filtros.
- [x] Sin reintegro automático; la decisión es por tiquete; botones bloqueados cuando ya está resuelto (no hay decisiones duplicadas).

**HU27 · Reubicar** — [x] alternativas con cupo y mismo valor (por tiquete) · [x] confirmación · [x] aviso de que se conserva el código y se anula el pasabordo (lo hace el backend).
**HU28 · Reintegrar** — [x] solo comprados (reservas bloqueadas) · [x] muestra el monto antes de confirmar · [x] una sola vez (botón bloqueado después).

**HU32/HU33 · Mensajería**
- [x] Muro asíncrono, asunto y contenido obligatorios con longitudes (⚠️ provisionales, pregunta 9), confirmación visible, solo los propios mensajes.
- [x] Respuesta con contenido, fecha y administrador; «Sin respuesta» claro. El administrador no inicia mensajes.

**HU34/HU35 · Check-in** — [x] solo `comprado` · [x] ventana 24 h → 1 h · [x] autocompletado (datos de la cuenta) · [x] confirmar o elegir silla antes de confirmar · [x] descarga PDF (con sesión) · [x] rápido: código + documento sin sesión; el PDF llega por correo.
**HU36 · Tiquete** — [x] vuelo, clase, silla, estado, check-in y pasabordo vigente/anulado · [x] desde el historial y por ruta directa.
**HU37/HU38 · Mapa y silla** — [x] 150/250 sillas (según los asientos que devuelve el backend) · [x] 5 estados visuales (+ «Elegida») · [x] un único cambio (`cambios_silla`) · [x] bloqueado tras el check-in · [x] no se elige silla al reservar ni comprar · [x] el mismo `MapaAsientos` sirve al check-in rápido.
**D12** — [x] el cliente no ve «Cancelar compra» una vez hecho el check-in.

**Definición de terminado común**
- [ ] CI en verde (Vitest) — ⏳ ejecutar.
- [ ] Probado en web y móvil **con la API real** — ⏳.
- [x] Sin mocks en lo entregado · sin contraseñas ni tokens en el repositorio.
- [x] Contrato actualizado en `frontend/docs/` (`CONTRATO_SPRINT3.md`).

## Decisiones tomadas (informar al PO)
| Tema | Decisión | Motivo |
|---|---|---|
| Causas de cancelación | 6 códigos **provisionales** en `vuelos/rules.js` | No tenía los publicados; es el único lugar a cambiar |
| `alternativas` | Se llama con `?tiquete_id=` | «Mismo valor» depende del tiquete (D8); el plan la define por vuelo |
| Lista de afectados | Llega con la cancelación; `GET …/afectados` 🔜 solo para reabrirla | El plan no la lista; sin ella se pierde al recargar |
| Mensajes del administrador | Lista mínima `GET /admin/mensajes` 🔜 | Sin lista no se puede elegir a qué responder (D9) |
| Check-in rápido: PDF | Solo por correo (sin botón de descarga) | El plan no define descarga pública |
| Elegir silla dentro del check-in | Un solo paso «elegir/conservar y confirmar» (`asiento_id?`) | Plan D3; el backend decide si cuenta como el cambio único |
| Cambio de silla en reservas | Permitido si no hay cambio previo ni check-in | El plan no lo prohíbe; pregunta 8 |
| Mapa | Sillas numeradas, filas de 5 (2 + pasillo + 3), no «fila + letra» | 150/250 sillas numeradas (plan y SRS) |
| Ficha del tiquete | Página propia `/tiquetes/:id` + modal ampliado en el historial | F1-18 pide ambos |

## Pendiente / riesgos
* **Contrastar las formas de respuesta (🔶) con `/openapi.json`** y ajustar el `api.js`/`rules.js` de cada módulo.
* **Reemplazar las 6 causas** y confirmar las preguntas 2–5 del contrato (rutas 🔜).
* **Búsqueda real y detalle de vuelo** (Sprint 1, F2): mostrar `precio_efectivo` con `toFlightProps` y enlazar a `/comprar/<id>`.
* Correo SMTP real (reubicación, reintegro, pasabordo), generación del PDF y anulación de pasabordos: backend.
* `audit-ui.py` y `e2e-flows.py` no incluyen las pantallas nuevas.
