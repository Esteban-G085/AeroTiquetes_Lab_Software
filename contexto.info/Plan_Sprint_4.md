# Plan del Sprint 4 — Iteración 4

**Proyecto:** AeroTiquetes — Sistema de gestión de compra y reserva de tiquetes aéreos en línea  
**Equipo:** 2 Backend (B1, B2) · 2 Frontend (F1, F2)  
**Stack:** React + Vite + Bootstrap · Python + FastAPI + SQLAlchemy + Alembic · PostgreSQL · SMTP real · motor de chatbot basado en reglas (sin servicios externos de pago)  
**Fuentes:** `Historias de Usuario_1.docx` (23/09/2026), `Plan_Sprint_1.md`, `Plan_Sprint_2.md`, `Plan_Sprint_3.md`, SRS IEEE 830, `Requerimientos Lab Soft.md`, `ESTADO_SPRINT3.md` y los contratos de `frontend/docs/`  
**Estado:** aprobado en sesión de planificación. Las decisiones abiertas quedan cerradas en la sección 5. El código del Sprint 3 se publica en `master` antes de iniciar este sprint.

---

## 1. Objetivo del sprint

Dejar funcionando de punta a punta, con **API real, PostgreSQL real y correo SMTP real**, la capa final de negocio del sistema:

- El administrador **crea, edita y elimina noticias** y lleva el historial de lo que publicó.
- El administrador **crea, modifica y elimina promociones**, conservando el historial y sin alterar el precio de tiquetes ya vendidos.
- El administrador **consulta la bandeja completa de mensajes** y **responde** a los clientes con trazabilidad del administrador que intervino.
- El cliente ve **recomendaciones personales** al iniciar sesión, calculadas por igual a partir de sus compras y sus búsquedas.
- El cliente usa un **chatbot con sesión** para consultar vuelos directos y recibir orientación de búsqueda y compra, sin que el bot ejecute transacciones.

> Nota: **HU41 y HU42 no empiezan de cero**. El Sprint 3 ya entregó la bandeja real, los hilos de conversación, los filtros por motivo/estado, la vista «Sin responder», el cierre definitivo del administrador y el control de roles. El Sprint 4 las cierra formalmente con paginación, búsqueda, estadísticas y contrato estable; **no se rehace lo que ya funciona**.

**Demo de cierre (flujo que debe poder mostrarse y debe ser 100 % funcional):**

1. El administrador crea una noticia, la edita y la elimina; el correo a suscriptores se envió solo al crear y la lista pública deja de mostrarla.
2. El administrador crea una promoción sobre un vuelo programado; los suscriptores reciben el correo real y la búsqueda y el detalle muestran el precio efectivo.
3. El administrador modifica el porcentaje: se crea una nueva fila, la anterior queda en el historial y los tiquetes ya vendidos conservan el precio pagado.
4. El administrador abre la bandeja «Sin responder», busca por asunto, responde a un cliente y cierra el chat; las estadísticas se actualizan.
5. El cliente inicia sesión y ve «Recomendados para ti», calculados de sus compras y búsquedas por igual, solo con vuelos programados.
6. El cliente escribe al chatbot una ruta no permitida; el bot corrige la ruta y lista las ciudades disponibles.
7. El cliente pregunta por vuelos disponibles y por cómo buscar/comprar; el chatbot devuelve resultados reales y enlaces al flujo normal, sin ejecutar la compra.

---

## 2. Alcance: historias de la Iteración 4

La lista del documento de historias tiene **8 marcas `(4)`**, que corresponden a **8 fichas detalladas** (HU39–HU46). No hay que agrupar ninguna.

| HU | Nombre | Rol | Prioridad | Responsable en el doc | Módulo |
|----|--------|-----|-----------|-----------------------|--------|
| 39 | Gestionar noticias | Administrador | Media | Desarrollador 3 | Noticias |
| 40 | Gestionar promociones | Administrador | Media | Desarrollador 3 | Vuelos / promociones |
| 41 | Consultar mensajes (bandeja de administrador) | Administrador | Media | Desarrollador 3 | Mensajería |
| 42 | Responder mensaje | Administrador | Media | Desarrollador 3 | Mensajería |
| 43 | Consultar recomendaciones de vuelos | Cliente | Baja | Desarrollador 3 | Recomendación |
| 44 | Consultar vuelos mediante chatbot | Cliente | Baja | Desarrollador 3 | Chatbot |
| 45 | Recibir orientación de búsqueda mediante chatbot | Cliente | Baja | Desarrollador 3 | Chatbot |
| 46 | Recibir orientación de compra mediante chatbot | Cliente | Baja | Desarrollador 3 | Chatbot |

**Equivalencia con la lista marcada con `(4)`:**

| Ítems de la lista | HU |
|---|---|
| Gestionar noticias | HU39 |
| Gestionar promociones | HU40 |
| Consultar mensajes | HU41 |
| Responder mensaje | HU42 |
| Consultar recomendaciones de vuelos | HU43 |
| Consultar vuelos mediante chatbot | HU44 |
| Recibir orientación de búsqueda mediante chatbot | HU45 |
| Recibir orientación de compra mediante chatbot | HU46 |

> **HU24 «Gestionar roles» sigue fuera**, por instrucción del equipo. Las HU25–HU38 se consideran cerradas en el Sprint 3; solo se tocan si aparece un defecto, no para reabrir su alcance.

---

## 3. Reparto del equipo

El documento de historias asigna las ocho fichas a «Desarrollador 3», pero el equipo real es 2 backend + 2 frontend. Se mantiene el esquema de los sprints anteriores y la continuidad de módulos: B2 ya era dueño de vuelos, promociones, noticias y mensajería en los Sprints 2 y 3.

| Persona | Rol | Módulo principal | HU |
|---------|-----|------------------|----|
| **B1** | Backend | Recomendación, chatbot e índices de consulta | 43, 44, 45, 46 |
| **B2** | Backend | Noticias, promociones y bandeja de mensajes | 39, 40, 41, 42 |
| **F1** | Frontend | Cliente: recomendaciones y chatbot | 43, 44, 45, 46 |
| **F2** | Frontend | Panel administrativo: noticias, promociones y mensajería | 39, 40, 41, 42 |

**Parejas de trabajo:**

- **B1 ↔ F1:** experiencia del cliente. Dueños del contrato de `/recomendaciones` y `/chatbot/mensajes`.
- **B2 ↔ F2:** panel del administrador. Dueños del contrato de noticias, promociones y bandeja avanzada.

**Acoplamientos críticos:**

| Quién | Con quién | Qué |
|-------|-----------|-----|
| B2 (B2-23) | F2 (F2-21) | Historial de promociones, precio efectivo y aviso de correo |
| B2 (B2-24) | F2 (F2-22) | Parámetros nuevos de la bandeja sin romper filtros/hilos ya publicados |
| B1 (B1-28) | F1 (F1-25) | Nombres/alias de ciudades y corrección de rutas inválidas |
| B1 (B1-26) | B2 | Reutilización del servicio de búsqueda y del catálogo de ciudades |

---

## 4. Mapa de módulos (SRS)

| Módulo (SRS) | Qué incluye en este sprint | Back | Front |
|--------------|----------------------------|------|-------|
| **Noticias** | CRUD administrativo con borrado lógico, auditoría y correo solo al crear | B2 | F2 |
| **Promociones** | CRUD con historial, una activa por vuelo, precio efectivo y correo al crear | B2 | F2 |
| **Mensajería** | Bandeja completa con paginación, búsqueda y estadísticas; respuesta y cierre heredados | B2 | F2 |
| **Recomendación** | Punción 50/50 compras/búsquedas, solo vuelos programados, visible tras login | B1 | F1 |
| **Chatbot** | Motor de reglas en español, validación de ciudades, consulta de vuelos y guía de búsqueda/compra | B1 | F1 |

**Tablas nuevas:** ninguna.  
**Tablas reutilizadas:** `noticia`, `suscripcion`, `promocion`, `mensaje`, `mensaje_entrada`, `respuesta`, `vuelo`, `ciudad`, `busqueda`, `compra`, `tiquete`, `administrador`, `usuario`.

La migración `025_iteracion4` añade columnas de auditoría a `noticia` y los índices que falten; **no se editan** las migraciones `023_chat_mensajeria` ni `024_chat_indice_cerrado_por`, ya aplicadas.

---

## 5. Decisiones confirmadas

| # | Tema | Decisión | Origen |
|---|------|----------|--------|
| D1 | **HU41/HU42 heredadas** | Se conservan tal cual el hilo, los filtros, «Sin responder» por defecto, el cierre definitivo y el alias `POST /admin/mensajes/{id}/respuesta`. Se añaden paginación, búsqueda y estadísticas sin romper el contrato del Sprint 3. | Sprint 3 + PO |
| D2 | **Edición de noticias** | CRUD completo con borrado lógico y auditoría (`creado_por`, `actualizado_en`, `actualizado_por`). Editar **no reenvía correo** a los suscriptores; solo crear. La noticia automática al programar vuelo se mantiene. | Equipo |
| D3 | **Modificación de promoción** | Modificar crea **una fila nueva** y desactiva la anterior. Así se conserva el porcentaje vigente cuando se vendió cada tiquete y el panel puede mostrar el historial. | PO confirmado |
| D4 | **Recomendación** | Peso exacto **50 % compras / 50 % búsquedas** sobre pares origen–destino. Solo rutas con vuelo `programado` y salida futura; sin escalas. Si el cliente no tiene historial, se muestra «Populares» con etiqueta explícita, no como personalización. | Requisitos RF01–RF07 |
| D5 | **Rol del chatbot** | **Solo `cliente` con sesión iniciada**. Visitantes, administradores y root no ven el widget y reciben 403 si invocan la API. Coherente con HU44–46. | PO confirmado |
| D6 | **Historial del chatbot** | Se mantiene **solo durante la sesión** (estado de React / `sessionStorage`). No se crea tabla, no se guardan datos personales ni se envían correos. | Requisitos módulo Chatbot |
| D7 | **Motor del chatbot** | Determinista, basado en reglas e intenciones en español. Sin LLM de pago ni APIs externas. Reutiliza el servicio de `GET /vuelos` para datos reales. | Equipo |
| D8 | **Correo de promociones** | Se envía **un correo real por promoción creada** a suscriptores activos, con enlace de cancelación. No se reenvía al editar ni al desactivar. | PO confirmado |
| D9 | **Alembic** | Una sola revisión nueva `025_iteracion4`. Nunca editar migraciones ya mergeadas; si aparecen dos cabezas, `alembic merge`. | Convención del proyecto |
| D10 | **Errores y roles** | Formato único `{ "error": { "code", "message", "fields" } }`. `root` nunca accede a rutas de administrador; el cliente ajeno recibe 404 en hilos ajenos. | Sprints 1–3 |
| D11 | **Datos y entorno** | Sin mocks en lo entregado, PostgreSQL real, SMTP real (`smtp.gmail.com:587`), `.env` ignorado por Git, sin contraseñas en logs ni repositorio. | Requisitos + equipo |
| D12 | **Publicación** | Commit directo y `push origin/master` tras suites completas, **sin PR** (ajusta el flujo descrito en planes anteriores). El commit del Sprint 3 se publica antes de empezar este sprint. | Equipo |

---

## 6. Entorno y convenciones técnicas

| Servicio | Puerto / dato | Notas |
|----------|---------------|-------|
| FastAPI (uvicorn) | `127.0.0.1:8001` | Swagger en `/docs`, esquema en `/openapi.json` |
| Vite | `localhost:5173` | `VITE_API_URL=http://127.0.0.1:8001`; el preview puede publicarse con `npx vite preview --host 0.0.0.0 --port 5173 --strictPort` |
| PostgreSQL | `localhost:5432` | Contenedor `aerotiquetes-postgres`, BD `aerotiquetes`, usuario/contraseña `aerotiquetes` |
| SMTP | `smtp.gmail.com:587` | Usuario `smtp.aerolineas@gmail.com`; contraseña **solo** en `backend/.env` |

- Todo lo entregado consume **API real**, **PostgreSQL real** y **correo real**; sin MSW ni mocks.
- Fechas y horas en UTC; las recomendaciones y el chatbot comparan contra `vuelo.salida_utc`.
- Una sola cadena de Alembic desde `024_chat_indice_cerrado_por`.
- Integración front-back apenas exista cada endpoint, no al final del sprint.
- Al terminar el sprint se apagan uvicorn, Vite y el contenedor PostgreSQL, y se confirma que los puertos quedan libres.

---

## 7. Cambios de datos y migraciones

No se borra ningún dato existente: se conservan usuarios, vuelos, sillas, noticias, promociones, mensajes, entradas, compras, reservas y búsquedas ya registradas.

| Migración | Cambio |
|-----------|--------|
| `025_iteracion4` | Columnas nuevas en `noticia`: `creado_por` (FK a `administrador`, `SET NULL`, nullable), `actualizado_en` (UTC, nullable) y `actualizado_por` (FK a `administrador`, `SET NULL`, nullable). Backfill: `creado_por = vuelo.id_administrador` cuando la noticia esté vinculada a un vuelo; `actualizado_en = publicada_en`. Índices (solo si faltan): `busqueda(id_cliente, creada_en)`, `compra(id_cliente, creada_en)`, `vuelo(estado, salida_utc, id_origen, id_destino)`, `noticia(publicada_en, eliminada_en)`, `mensaje(estado, creado_en)` y `promocion(id_vuelo, activa)`. |

**Ampliación de esquemas Pydantic:**

- `NoticiaEditar`, `NoticiaGestionOut` (incluye `eliminada_en` y auditoría) y filtros de administración.
- `PromocionHistorialOut` y `PromocionEditar` (porcentaje entero 1–100).
- `BandejaFiltros` (`motivo`, `estado`, `sin_responder`, `q`, `pagina`, `tamano`) y `BandejaStats`.
- `RecomendacionOut` / `RecomendacionItem` con ruta, vuelo, salida, precio efectivo y motivo de la sugerencia.
- `ChatbotMensajeIn` / `ChatbotMensajeOut` con `intencion`, `respuesta`, `vuelos` opcionales y `sugerencias` opcionales.

**Dependencias nuevas:** ninguna. El chatbot se implementa con reglas en Python.  
**Contrato nuevo:** `frontend/docs/CONTRATO_SPRINT4.md`, con los esquemas y códigos de error de este sprint.

---

## 8. Tareas por persona

Tamaño relativo: **S** (≤ ½ día) · **M** (1–2 días) · **L** (3+ días). Numeración continua desde el Sprint 3 (B1-25, B2-21, F1-23, F2-19).

### 8.1 Backend 1 (B1) — Recomendación y chatbot

| ID | Tarea | HU | Tam. | Depende de |
|----|-------|----|------|------------|
| B1-26 | `GET /recomendaciones`: puntaje 50/50 a partir de `compra`/`tiquete` y `busqueda`, cruce con vuelos programados futuros, límite de resultados y fallback «Populares» | 43 | L | Tablas `busqueda`, `compra`, `vuelo` |
| B1-27 | Migración `025_iteracion4` y verificación de planes de consulta (objetivo ≤ 3 s) | 43, 44 | M | B1-26 |
| B1-28 | Normalizador de ciudades/alias y validación con corrección de la ruta permitida (grupos `colombia` / `exterior`) | 44 | M | Catálogo `ciudad` |
| B1-29 | Motor determinista de intenciones + `POST /chatbot/mensajes`: vuelos reales, guía de búsqueda, guía de compra y respuesta para ruta inválida; sin ejecutar compra | 44–46 | L | B1-27, B1-28, `GET /vuelos` |
| B1-30 | Pytest de recomendación, chatbot, permisos por rol y errores uniformes | 43–46 | M | continuo |

### 8.2 Backend 2 (B2) — Noticias, promociones y bandeja

| ID | Tarea | HU | Tam. | Depende de |
|----|-------|----|------|------------|
| B2-22 | `GET /admin/noticias` y `PUT /admin/noticias/{id}` con auditoría; borrado lógico existente adaptado | 39 | M | Módulo `noticias` del Sprint 2 |
| B2-23 | CRUD de promociones: historial, modificar con fila nueva, eliminar y correo real al crear | 40 | L | `021_promociones`, servicio SMTP |
| B2-24 | Bandeja avanzada: paginación, `q`, `GET /admin/mensajes/estadisticas`, conservando filtros, hilos y alias heredado | 41, 42 | M | Mensajería del Sprint 3 |
| B2-25 | Pytest de noticias, promociones, bandeja, correo y permisos | 39–42 | M | continuo |

### 8.3 Frontend 1 (F1) — Cliente

| ID | Tarea | HU | Tam. | Depende de |
|----|-------|----|------|------------|
| F1-24 | Sección «Recomendados para ti» en el inicio tras login, solo rol `cliente`, reutilizando tarjetas de vuelo, con estado vacío y fallback etiquetado | 43 | M | B1-26 |
| F1-25 | Widget de chatbot embebido y responsive: historial de sesión, sugerencias, tarjetas de vuelo y enlaces a detalle/compra | 44–46 | L | B1-29 |
| F1-26 | Vitest, accesibilidad, estados de carga/error y revisión móvil del flujo cliente | 43–46 | M | continuo |

### 8.4 Frontend 2 (F2) — Panel administrativo

| ID | Tarea | HU | Tam. | Depende de |
|----|-------|----|------|------------|
| F2-20 | Listado y formulario de noticias: crear, editar, eliminar con confirmación, filtros y estado de vigencia | 39 | M | B2-22 |
| F2-21 | CRUD de promociones en `/admin/vuelos`: historial, modificar, eliminar, vista previa de precio y aviso de correo enviado | 40 | L | B2-23 |
| F2-22 | Bandeja avanzada: paginación, búsqueda y métricas, conservando «Sin responder», hilo visible y cierre del hilo al filtrar | 41, 42 | M | B2-24 |
| F2-23 | Contrato `CONTRATO_SPRINT4.md` y Vitest del panel Sprint 4 | 39–42 | M | continuo |

---

## 9. Contrato de API

| Método | Ruta | Acceso | HU | Dueños |
|--------|------|--------|----|--------|
| GET | `/admin/noticias` (`?pagina=&tamano=&estado=&q=`) | Administrador | 39 | B2 / F2 |
| POST | `/admin/noticias` | Administrador | 39 | B2 / F2 |
| PUT | `/admin/noticias/{id}` | Administrador | 39 | B2 / F2 |
| DELETE | `/admin/noticias/{id}` | Administrador | 39 | B2 / F2 |
| GET | `/admin/vuelos/{id}/promociones` | Administrador | 40 | B2 / F2 |
| POST | `/admin/vuelos/{id}/promocion` `{ porcentaje }` | Administrador | 40 | B2 / F2 |
| PUT | `/admin/vuelos/{id}/promocion/{promocion_id}` `{ porcentaje }` | Administrador | 40 | B2 / F2 |
| DELETE | `/admin/vuelos/{id}/promocion/{promocion_id}` | Administrador | 40 | B2 / F2 |
| DELETE | `/admin/vuelos/{id}/promocion` | Administrador | 40 | B2 / F2 |
| GET | `/admin/mensajes` (`?motivo=&estado=&sin_responder=&q=&pagina=&tamano=`) | Administrador | 41 | B2 / F2 |
| GET | `/admin/mensajes/estadisticas` | Administrador | 41 | B2 / F2 |
| GET | `/mensajes/{id}` | Cliente dueño o administrador | 41, 42 | B2 / F2 |
| POST | `/admin/mensajes/{id}/entradas` `{ contenido }` | Administrador | 42 | B2 / F2 |
| POST | `/admin/mensajes/{id}/cerrar` | Administrador | 42 | B2 / F2 |
| GET | `/recomendaciones` | Cliente con sesión | 43 | B1 / F1 |
| POST | `/chatbot/mensajes` `{ mensaje, historial? }` | Cliente con sesión | 44–46 | B1 / F1 |

**Endpoints existentes reutilizados o ajustados:**

- `GET /noticias` y `GET /noticias/{id}` siguen públicos y respetan el borrado lógico.
- `GET /vuelos`, `GET /vuelos/{id}` y el carrito siguen mostrando `precio_efectivo`; el chatbot y las recomendaciones consumen el mismo servicio, no uno paralelo.
- `GET /mi-historial` y las compras siguen siendo la fuente de la mitad «compras» de la recomendación.
- `GET /admin/mensajes`, `POST /mensajes/{id}/entradas`, `POST /admin/mensajes/{id}/entradas`, `POST /admin/mensajes/{id}/cerrar` y el alias heredado `POST /admin/mensajes/{id}/respuesta` mantienen su contrato del Sprint 3; los parámetros nuevos son opcionales.
- `root` recibe 403 en todas las rutas `/admin/*`; el cliente ajeno recibe 404 en `/mensajes/{id}`.

---

## 10. Reglas de negocio y criterios de terminado por historia

El criterio oficial de aceptación de todas es *«El Product Owner confirma la historia»*. Para llegar a esa confirmación, cada historia debe cumplir como mínimo:

**HU39 · Gestionar noticias**
- [ ] El administrador puede crear, editar y eliminar noticias; la eliminación es lógica y la fila se conserva.
- [ ] La edición permite título, contenido, imagen, tipo, vuelo vinculado y vigencia, con validación de longitudes y fechas.
- [ ] La auditoría registra quién creó y quién editó, con fechas en UTC.
- [ ] El correo real a suscriptores se envía **solo al crear**, con enlace de cancelación vigente.
- [ ] La lista pública sigue mostrando solo noticias vigentes y no eliminadas; el administrador ve también las vencidas y eliminadas.

**HU40 · Gestionar promociones**
- [ ] Porcentaje entero entre 1 y 100; una sola promoción activa por vuelo.
- [ ] Modificar crea una nueva fila y desactiva la anterior; el historial muestra porcentaje, autor, fecha y estado.
- [ ] Eliminar una promoción es lógico y no afecta tiquetes vendidos ni el historial.
- [ ] Solo vuelos `programado` con salida futura; `precio_efectivo` se recalcula en búsqueda, detalle y carrito.
- [ ] Un correo real por promoción creada a suscriptores activos; ningún correo por editar o desactivar.
- [ ] Los tiquetes ya vendidos conservan `tiquete.precio`.

**HU41 · Consultar mensajes (bandeja)**
- [ ] La bandeja muestra mensajes de todos los clientes; «Sin responder» es la vista por defecto.
- [ ] `sin_responder=true` excluye chats con entrada de administrador o `Respuesta` heredada.
- [ ] Los filtros por motivo, estado y búsqueda son combinables y funcionan con paginación.
- [ ] Cambiar cualquier filtro cierra el hilo abierto y lleva la vista a la lista.
- [ ] Estadísticas coherentes con la bandeja: totales por estado, sin responder y respondidos.

**HU42 · Responder mensaje**
- [ ] El administrador puede escribir varias veces mientras el chat esté abierto, con `id_administrador` en cada entrada.
- [ ] El cierre es definitivo: después no se pueden añadir entradas y el hilo queda en solo lectura.
- [ ] El cliente ve las respuestas con el nombre del administrador y la fecha.
- [ ] El administrador no inicia conversaciones; el alias heredado sigue devolviendo `409 mensaje_ya_respondido` cuando corresponda.
- [ ] `root` no accede y un cliente ajeno recibe 404.

**HU43 · Consultar recomendaciones**
- [ ] Solo `cliente` con sesión; admin, root y visitantes no ven el módulo ni pueden llamar a la API.
- [ ] El peso de compras y búsquedas es exactamente 50/50 sobre pares origen–destino.
- [ ] Solo se recomiendan rutas con vuelo `programado` y salida futura; se excluyen cancelados, sucedidos y realizados.
- [ ] Sin escalas ni combinaciones de tramos.
- [ ] Si no hay historial, se muestra «Populares» con etiqueta explícita.
- [ ] Visible al iniciar sesión y responde en ≤ 3 s con los datos de prueba.

**HU44 · Consultar vuelos mediante chatbot**
- [ ] Solo `cliente` con sesión; el historial de la conversación vive únicamente durante la sesión.
- [ ] El bot devuelve vuelos reales reutilizando el servicio de búsqueda, sin mocks.
- [ ] Solo ofrece vuelos directos entre ciudades permitidas.
- [ ] Si la ruta no es válida, corrige e informa las ciudades disponibles en vez de devolver cero resultados.
- [ ] Muestra código, ruta, salida, llegada, duración y precio efectivo, con enlace al detalle.

**HU45 · Orientación de búsqueda mediante chatbot**
- [ ] Explica los filtros de búsqueda (origen, destino, fecha, duración, precio, clase) y el orden.
- [ ] **No ejecuta la búsqueda** por el cliente: guía y enlaza al buscador con los valores ya comprendidos.
- [ ] La respuesta es clara en móvil y escritorio.

**HU46 · Orientación de compra mediante chatbot**
- [ ] Explica los pasos de selección de vuelo, clase, viajero, carrito y pago con billetera.
- [ ] **No ejecuta la compra** ni toca el módulo financiero.
- [ ] Enlaza al flujo normal de compra y advierte que el chatbot es solo apoyo informativo.

**Definición de terminado común**
- [ ] Commit en `master` tras suites completas en verde (Pytest/Vitest); sin PR.
- [ ] Endpoint visible y probado en `/docs`; contrato actualizado en `frontend/docs/CONTRATO_SPRINT4.md`.
- [ ] Pantalla probada en web y móvil con la **API real**, PostgreSQL real y SMTP real.
- [ ] Sin contraseñas, tokens ni datos personales del chat en logs ni en el repositorio.
- [ ] Datos existentes conservados; `/catalogos/ciudades`, `EXT-*`, `lugar_nacimiento` y la geografía ya publicada intactos.

---

## 11. Hitos de sincronización

```text
Etapa 1  Panel administrativo: noticias y promociones
   B2: B2-22 → B2-23          F2: F2-20 → F2-21

   🏁 Hito A: CRUD real de noticias y promociones con correo e historial

Etapa 2  Cliente: recomendación y chatbot
   B1: B1-26 → B1-27 → B1-28 → B1-29
   F1: F1-24 → F1-25

   🏁 Hito B: recomendaciones 50/50 y chatbot funcional con API real

Etapa 3  Bandeja avanzada y cierre formal de HU41/HU42
   B2: B2-24                  F2: F2-22
   F2: F2-23 (contrato)

   🏁 Hito C: bandeja con paginación, búsqueda y estadísticas sin regresiones

Etapa 4  QA cruzado, corrección, ensayo, demo y publicación
   Todos: B1-30, B2-25, F1-26, F2-23 + checklist de la sección 10
   Push directo a origin/master y apagado de servicios
```

**Bloqueos cruzados a vigilar**

| Quién espera | A quién | Qué |
|--------------|---------|-----|
| F2 (F2-21) | B2 (B2-23) | Contrato del historial de promociones y del correo al crear |
| F2 (F2-22) | B2 (B2-24) | Parámetros nuevos de la bandeja sin romper filtros/hilos actuales |
| F1 (F1-25) | B1 (B1-28, B1-29) | Nombres de ciudades, corrección de ruta y contrato del chatbot |
| B1 (B1-26) | B2 | Servicio de búsqueda y catálogo de ciudades ya estables |
| Todos | B2 (B2-22) | Columnas de auditoría de `noticia` disponibles antes de probar edición |

**Rutina sugerida:** daily corto de 10 minutos, integración front-back apenas exista cada endpoint, y publicación directa a `master` cuando la suite completa esté en verde.

---

## 12. Verificación y pruebas

**Línea base que debe mantenerse y superarse:**

- Backend: **463/463** tests en verde antes del cierre del Sprint 3; la corrida final con el caso nuevo de «Sin responder» debe quedar en verde.
- Frontend: **614/614** tests en verde; `npm run lint` limpio.
- `npm run build` con `VITE_API_URL=http://127.0.0.1:8001`.

**Verificación adicional del sprint:**

1. `/openapi.json` publica todos los endpoints nuevos y el enum de motivos del chat sigue con los 8 valores del Sprint 3.
2. Levantar servicios reales:
   - `docker start aerotiquetes-postgres`
   - uvicorn en `backend` sobre `127.0.0.1:8001`
   - Vite en `localhost:5173`
3. Demostrar los siete pasos de la sección 1 contra la base real, sin mocks.
4. Verificar que el correo de noticia y el correo de promoción llegan realmente por SMTP y que el enlace de cancelación funciona.
5. Verificar que editar una promoción no cambia `tiquete.precio` y que la edición de noticia no dispara correo.
6. Verificar que recomendaciones y chatbot responden 403 para visitante, administrador y root, y que el bot no expone compra transaccional.
7. Al terminar, apagar uvicorn, Vite y el contenedor `aerotiquetes-postgres`; confirmar que los puertos `8001` y `5173` quedan libres.

---

## 13. Fuera de alcance

- **HU24 · Gestionar roles**, por instrucción del equipo.
- Reabrir el alcance de HU25–HU38 ya cerrado en el Sprint 3 (solo corrección de defectos).
- Integración con LLM externo, NLP de pago o servicios de IA ajenos al repositorio.
- Ejecutar compras, reservas o pagos desde el chatbot; integración transaccional con el módulo financiero dentro del chat.
- Vuelos con escalas o recomendaciones por combinación de tramos.
- Persistencia del historial del chatbot en base de datos o envío de correos desde el chat.
- Cambios en la geografía de facturación ya publicada: `/catalogos/ciudades` sigue siendo el catálogo, `/ciudades` devuelve 37, `EXT-*` permanece desactivado y Colombia conserva 32 departamentos.
- Borrado físico de datos reales sin autorización.
- Creación de PR; el flujo acordado es commit directo y push a `master`.

---

## 14. Cierre

Con este plan quedan cerradas las 8 historias de la Iteración 4 (HU39–HU46), las 12 decisiones de la sección 5 y la continuidad del producto hasta el último módulo del SRS. El primer paso es la publicación del commit pendiente del Sprint 3 en `master`; después se inicia la Etapa 1 con el contrato de noticias y promociones (B2-22/B2-23 y F2-20/F2-21), que desbloquea el panel administrativo y deja la bandeja avanzada para la Etapa 3.
