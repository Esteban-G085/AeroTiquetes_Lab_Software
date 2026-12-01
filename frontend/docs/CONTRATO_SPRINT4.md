# Contrato Frontend (F1/F2) ⇄ Backend (B1/B2) — Sprint 4 · parte de B1

**Qué cubre:** `GET /recomendaciones` (HU43) y `POST /chatbot/mensajes` (HU44, HU45, HU46). Se suma a `CONTRATO_SPRINT3.md`; lo que no se menciona aquí no cambió.
**Quién puede usarlos:** solo el rol `cliente`. Sin sesión → **401** (`no_autenticado`); administrador o root → **403** (`permiso_denegado`). El front muestra ambos servicios solo a clientes con sesión.
Convenciones de siempre: JWT en `Authorization: Bearer`; `snake_case`; fechas ISO 8601 en UTC; errores `{ "error": { "code", "message", "fields" } }`.

---
## 1. Recomendaciones — `GET /recomendaciones?limite=6`  (HU43)
`limite`: entero 1–12 (por defecto 6); fuera de rango → 422.

```json
{
  "tipo": "personalizada",
  "etiqueta": "Recomendados para ti",
  "mensaje": null,
  "items": [
    { "vuelo": { …VueloOut… },
      "puntaje": 0.625, "compras": 1, "busquedas": 1,
      "motivo": "Por tus compras y búsquedas" }
  ]
}
```
* `tipo`: `personalizada` | `populares`. **Con `populares` la pantalla debe decirlo** (usar `etiqueta` = «Rutas populares» y `mensaje`); no presentarlo como personal.
* `populares` aparece cuando el cliente no tiene historial útil (sin compras ni búsquedas con origen y destino) o cuando nada de su historial tiene hoy un vuelo programado. Ahí `puntaje`, `compras` y `busquedas` son 0 y las rutas van ordenadas por compras de todos los clientes.
* `vuelo` es el **próximo vuelo programado de la ruta** (solo `programado`, salida futura), con `precio_efectivo` y `promocion` vigente, igual que en el buscador. `items` puede venir vacío si no hay vuelos programados.
* `puntaje` (0–1) = 0.5 · compras de la ruta / compras totales + 0.5 · búsquedas de la ruta / búsquedas totales. Una compra con varios tiquetes cuenta una vez. Una búsqueda cuenta solo si trae **origen y destino**.
* `motivo`: texto corto listo para mostrar: «Por tus compras y búsquedas», «Ya compraste esta ruta», «Buscaste esta ruta» y, en `populares`, «Ruta popular».
* Enlace sugerido de cada tarjeta: `/vuelos/{vuelo.id}`.

## 2. Chatbot — `POST /chatbot/mensajes`  (HU44, HU45, HU46)
Motor **determinista** (reglas en español; sin modelos de lenguaje ni servicios externos). **No guarda nada**: ni historial, ni búsquedas, ni logs, ni correos. El historial vive solo en la sesión del front y se reenvía en cada petición (opcional).

**Petición**
```json
{ "mensaje": "vuelos de bogota a medellin menos de 250 mil",
  "historial": [ { "rol": "usuario", "texto": "quiero ir a medellin" }, { "rol": "bot", "texto": "¿Desde dónde?" } ] }
```
* `mensaje`: 1–500 caracteres (se recortan espacios). `historial`: hasta 20 turnos (`rol`: `usuario` | `bot`, `texto` ≤ 2000). El bot relee los últimos 6 mensajes del **usuario** para completar origen, destino, fecha, precio o clase que falten.
* Validación fallida → 422 con `error.code = "validacion"`.

**Respuesta (siempre 200 si el mensaje es válido)**
```json
{ "intencion": "buscar_vuelos",
  "respuesta": "Encontré 2 vuelos desde Bogotá hacia Medellín …\n• AT-0001 · Bogotá → Medellín · sale jue 3 dic 16:04 (hora de Bogotá) · 1 h 00 min · $200.000",
  "vuelos": [ { …VueloOut… } ],
  "sugerencias": [ "Vuelos de Bogotá a Cali" ],
  "enlaces": [ { "texto": "Ver detalle de AT-0001", "ruta": "/vuelos/1" } ],
  "ciudades": [ { "codigo": "BOG", "nombre": "Bogotá", "pais": "Colombia" } ] }
```
* `respuesta`: texto plano con saltos de línea (`\n`); mostrarlo con `white-space: pre-line`.
* `vuelos`: **vuelos reales** programados y futuros, máximo 5, los más próximos primero, con `precio_efectivo`. Nunca inventa datos.
* `sugerencias`: frases cortas para pintar como botones; al pulsarlas, enviarlas como un mensaje más.
* `enlaces`: rutas internas de la aplicación (`/vuelos/:id`, `/comprar/:vueloId`, `/carrito`, `/billetera`, `/?origen=BOG&destino=MDE&fecha=…&clase=…&precioMax=…`) hacia el flujo normal.
* `ciudades`: solo con `ruta_invalida`, `ciudad_desconocida` y `ciudades_disponibles`.

**`intencion`** (el front puede usarla para iconos; lo demás es texto)

| Valor | Cuándo |
|---|---|
| `saludo` · `despedida` · `ayuda` | cortesía y qué puede hacer el bot |
| `buscar_vuelos` | hay ruta, origen o destino; consulta real con fecha/precio/clase si se dieron |
| `vuelos_disponibles` | «vuelos disponibles» sin más datos |
| `ruta_invalida` | la ruta no existe: ni nacional entre capitales de departamento ni internacional entre Colombia y exterior; propone alternativas válidas (`ciudades`, `sugerencias`) |
| `ciudad_desconocida` | ciudad que no está en el catálogo; lista las disponibles |
| `pedir_datos` | falta o está mal un dato (fecha imposible o pasada) |
| `ciudades_disponibles` | «¿qué ciudades hay?» |
| `orientacion_busqueda` · `orientacion_compra` | guía paso a paso (HU46) |
| `compra_no_permitida` | le pidieron comprar/reservar/pagar: el bot **no lo hace**, explica cómo hacerlo |
| `no_entendido` | no reconoció la frase; sugiere ejemplos |

**Reglas de negocio que cumple**
* Corrige errores de escritura (Bogta, Medelin), tildes, apodos (Medallo, Nueva York, Baires) y códigos en MAYÚSCULAS (BOG).
* Fechas: «hoy», «mañana», «5 de diciembre», `2026-12-05`, `3/12`. Sin año se toma la próxima ocurrencia. Si no hay vuelos ese día, muestra los próximos disponibles y lo dice.
* Nunca ejecuta compras, reservas ni pagos; no toca billetera ni tarjetas.

## 3. Ajustes a lo ya existente
* `Noticia` (modelo y migración `025_iteracion4`): columnas de auditoría `creado_por`, `actualizado_en`, `actualizado_por` (las llena B2 en HU39). **No cambia ninguna respuesta de la API** de B1.
* Índices nuevos (rendimiento, sin cambio de contrato): `vuelo(estado, salida_utc, id_origen, id_destino)`, `busqueda(id_cliente, creada_en)`, `compra(id_cliente, pagada_en)`, `mensaje(estado, creado_en)`, `noticia(publicada_en, eliminada_en)`, `promocion(id_vuelo, activa)`.

## 4. Diferencias con el plan (para que el front no se sorprenda)
* **Visitante → 401, no 403**: sin sesión el backend responde 401 (comportamiento de toda la API); 403 es para administrador/root.
* Campos de salida adicionales y opcionales respecto al plan: `enlaces`, `ciudades`, `sugerencias` (chatbot) y `tipo`/`etiqueta`/`mensaje` (recomendaciones).
