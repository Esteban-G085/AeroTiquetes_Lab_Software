# Sprint 3 — Integración B1 + F1 y cambios en código de otros

Autor: B1 (Jhon Felipe Loaiza Restrepo). Base: repositorio `AeroTiquetes_Lab_Software` (hasta Sprint 2) + entrega de F1 del Sprint 3 (`aerotiquetes-frontend-sprint3`) + prototipo 3D `index.html`.

## 1. Qué se hizo
**Backend (B1 + lo que faltaba de B2, HU25–28 y HU32–38).** Migraciones `021_promociones` y `022_checkin_pasabordo`; módulos `tiquetes` (consultar, sillas, cambio de silla, check-in, check-in rápido, pasabordo PDF con QR, afectados, alternativas, reubicar, reintegrar) y `mensajeria`; promociones y cancelación de vuelo con `{vuelo, afectados}`; PDF adjunto en la bandeja de correo. Detalle de rutas: `backend/README.md` y `frontend/docs/CONTRATO_SPRINT3.md`.

**Frontend.** Se fusionó el Sprint 3 de F1 con el repositorio actual y se adaptó a las formas reales de la API. La reubicación/cambio de silla usa la **cabina 3D del `index.html`** (`features/tiquetes/cabina/` + `components/Cabina3D.jsx`) con datos reales: 150 sillas nacional / 250 internacional, vistas Exterior · Cabina · Mi silla · Corte, tarjeta de silla y confirmación. `three` 0.170.0 se carga con `import()` solo al abrir el mapa (chunk aparte de 144 kB gzip). Si el navegador no soporta WebGL, o el usuario pulsa «Ver mapa simple» (teclado / lector de pantalla), se muestra el mapa 2D de F1.

## 2. Verificación
| Qué | Resultado |
|---|---|
| Backend `pytest` | pasa completo (línea base 368 → 439+) |
| Migraciones | `021` y `022` suben/bajan en PostgreSQL 16 y quedan encadenadas tras `020` |
| Frontend `vitest` | 552 pruebas pasan (línea base 438) |
| `eslint src` | sin errores · `npm run build` correcto |
| Prueba de punta a punta (API real + PostgreSQL + SMTP + Chromium) | compra · cambio de silla en 3D (6E→6B y luego bloqueado) · check-in con sesión (PDF descargado y correo con adjunto) · check-in rápido (PDF) · promoción 20 % · cancelar vuelo → afectados → reintegrar y reubicar · mensajería cliente→admin |

Nota: en el entorno de pruebas el correo se recibió en un servidor SMTP local de captura; con tu `.env` (Gmail) el flujo es el mismo.

## 3. Cambios en código de compañeros (todos mínimos y justificados)
**Backend (B2 / otros)**
1. `vuelos`: `cancelar_vuelo` ya no reintegra automáticamente (D7 del plan); marca los tiquetes `pendiente`. `test_financiero.py` se reescribió para ese comportamiento.
2. `vuelos/schemas.py` / `router.py`: promoción y cancelación con `causa` (además de `motivo`, compatible con Sprint 2) y respuesta `{vuelo, afectados}`; `VueloOut` agrega `costo_efectivo`, `costo_primera_efectivo`, `promocion`.
3. `compras`: la compra ya no deja elegir silla (se asigna y se cambia después, HU37); `Tiquete` agrega `checkin_en`, `cambios_silla`, `decision_cancelacion`, `id_vuelo_cancelado`; cancelar una compra se bloquea tras el check-in (D12).
4. `core/email.py` + bandeja de salida: soporte de adjuntos (PDF).
5. `vuelos/seeds.py` (`asegurar_ciudades`): **corrección de un error previo** — en una base nueva de PostgreSQL las ciudades del exterior (MAD, LON, NYC, BUE, MIA) quedaban sin `grupo_internacional` porque el catálogo de facturación las crea primero; así no se podía programar ningún vuelo internacional. Ahora el arranque completa el grupo si falta.

**Frontend (F1 / otros)**
6. `vuelos/`: se reemplazó `VuelosTabla.jsx` y su página/prueba por `components/VuelosTable.jsx` y `pages/VuelosAdminPage.jsx` (agregan promoción, ver afectados, precio con descuento); se agregó `adaptadores.js`. `vuelos.css`: en escritorio las acciones de la tabla van en dos columnas para que no se corte.
7. `vuelos/pages/AfectadosPage.jsx`, `CancelarVueloPage.jsx`: contrato real (`causa`, `{vuelo, afectados}`); el texto del reintegro aclara que se acredita a **quien compró**.
8. `tiquetes/rules.js` (`tiqueteDe`): normaliza `vuelo.salida_utc/llegada_utc` → `salida/llegada/*_zona`, que las pantallas de F1 esperaban (sin esto la fecha salía «—» y el check-in aparecía «cerrado»). `tiquetes/api.js`: lo aplica y agrega `descargarPasabordoRapido`.
9. `tiquetes/pages/CheckinRapidoPage.jsx` + `FlujoCheckin.jsx`: botón «Descargar pasabordo» también en el check-in rápido (respuesta a la pregunta 5 de F1). La prueba de F1 que afirmaba «sin sesión no hay descarga» se actualizó.
10. `tiquetes/components/MapaAsientos.jsx`, `PanelMapa.jsx`, `FlujoCheckin.jsx`, `pages/TiquetePage.jsx`: se integró `Cabina3D` con el mapa 2D como alternativa.
11. `utils/precio.js` y `compra/*`: precio efectivo por clase (`precioParaClase = precioEfectivo`); `ResumenViaje` muestra la nota de promoción; `HistorialCard`, `TiqueteDetalleModal`, `RegresoSelector` leen los campos nuevos.
12. Documentos: `CHANGELOG`, `README`, `DISENO`, `MOCKUPS`, `CONTRATO_SPRINT3.md` (respuestas a las 11 preguntas de F1).

## 4. Desviaciones respecto al plan (para que las conozcan B2 y F1)
- Sin FK `pasabordo_id` en `Tiquete`: la relación es 1–N con índice único parcial `uq_pasabordo_tiquete_vigente` (un solo pasabordo vigente por tiquete).
- `Tiquete.id_vuelo_cancelado` (extra): conserva de qué vuelo cancelado viene la decisión pendiente, también después de reubicar.
- `causa` es el campo oficial y `motivo` quedó como detalle libre.
- `POST /check-in/rapido/pasabordo` es público (código de reserva + documento), no estaba en el plan.
- El reintegro va a la billetera de quien compró.
- El PDF mide 600×270 pt (se alargó 20 pt para que el pie no se superponga con las horas).
- En la cabina 3D, `window.__cabina3d` existe solo en desarrollo (`import.meta.env.DEV`) para pruebas con navegador; en producción no se expone.
- HU24 (gestión de roles) sigue eliminada, tal como se pidió.

## 5. Cómo correrlo
```powershell
cd backend
.\.venv\Scripts\Activate.ps1
alembic upgrade head          # aplica 021 y 022
uvicorn app.main:app --reload
# en otra terminal
cd frontend
npm install                   # instala three 0.170.0
npm run dev
```
La contraseña SMTP va solo en `backend/.env` (no se sube al repositorio).
