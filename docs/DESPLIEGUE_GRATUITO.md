# Despliegue gratuito (Vercel + Render + Supabase + Brevo)

Guía para publicar AeroTiquetes durante un semestre sin costo:

| Pieza | Servicio | Plan |
|---|---|---|
| Frontend (React/Vite) | Vercel | Hobby |
| Backend (FastAPI) | Render | Free Web Service |
| PostgreSQL | Supabase | Free |
| Imágenes de perfil | Supabase Storage | Free (bucket privado) |
| Correo | Brevo | Free (300 correos/día) |

El repositorio ya incluye `render.yaml` (backend) y `frontend/vercel.json` (rewrites de React Router).

> **Regla de oro:** ningún secreto se escribe en el repositorio. Todo va en el panel de Render,
> Vercel o en `backend/.env` local (ignorado por Git).

---

## 1. Supabase: base de datos y Storage

1. Crea un proyecto en <https://supabase.com>. Guarda la contraseña de la base.
2. **Conexión de la base:** *Project Settings → Database → Connection string*.
   - Recomendado: **Session pooler** (puerto `5432`).
   - También sirve el **Transaction pooler** (`6543`): el backend ya desactiva las sentencias
     preparadas (`prepare_threshold=None`) para que funcione con PgBouncer.
   - Copia la URL. Puedes pegarla tal cual (`postgresql://...`): el backend la normaliza a
     `postgresql+psycopg://...` automáticamente.
3. **Bucket de fotos:** *Storage → New bucket* → nombre `perfiles` → **Private**.
   No lo hagas público: el backend firma las URLs al vuelo con la service role key.
   No hace falta crear políticas RLS para el backend (la service role las omite), pero nunca
   expongas esa clave en el navegador.
4. *Project Settings → API*: copia `Project URL` y `service_role key`.

> El plan Free de Supabase pausa el proyecto tras un periodo de inactividad. Si la API no
> responde, entra al panel de Supabase y reactívalo; luego renderiza/redeploya si hace falta.

---

## 2. Brevo: correo por API

1. Crea una cuenta en <https://www.brevo.com>.
2. Verifica el remitente en *Senders & IP → Senders* (correo y dominio). Sin un remitente
   verificado la API rechaza los envíos.
3. *SMTP & API → API Keys*: crea una clave y cópiala. **No** se usa para el frontend.
4. Guarda el remitente verificado: será `EMAIL_FROM`.

El backend envía HTML y adjunta el PDF del pasabordo en Base64. Los reintentos siguen usando la
tabla `notificacion_pendiente`; un fallo de Brevo no tumba la compra.

---

## 3. Render: backend

1. Sube el repositorio a GitHub (rama `master` para el despliegue).
2. En Render: *New → Blueprint* y selecciona el repo. Render lee `render.yaml`.
3. Completa las variables marcadas como `sync: false`:

| Variable | Valor |
|---|---|
| `DATABASE_URL` | Connection string de Supabase |
| `ROOT_PASSWORD` | Contraseña fuerte para el usuario root |
| `BREVO_API_KEY` | API key de Brevo |
| `EMAIL_FROM` | Remitente verificado en Brevo |
| `SUPABASE_URL` | `https://<proyecto>.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | Service role key |
| `FRONTEND_URL` | URL de Vercel, p. ej. `https://aerotiquetes.vercel.app` |
| `CORS_ORIGINS` | JSON exacto, p. ej. `["https://aerotiquetes.vercel.app"]` |

`JWT_SECRET` lo genera Render. `APP_ENV=produccion` activa las validaciones estrictas:
Brevo obligatorio, Supabase Storage obligatorio (`SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY`),
secretos de ejemplo prohibidos y CORS sin comodines locales.

4. El arranque ejecuta `alembic upgrade head` y luego Uvicorn (`0.0.0.0:$PORT`). Las migraciones
   existentes no se modifican; `upgrade head` es idempotente.
   > **Importante (migración `027_tarjeta_solo_ultimos4_y_marca`):** si despliegas sobre una base
   > de datos con tarjetas previas, esta migración infiere la marca, conserva `ultimos4` y **elimina
   > permanentemente** la columna `numero` (el `downgrade` no puede recuperar los números
   > originales). Genera un respaldo y pruébala antes en un entorno de pruebas.
5. Comprueba `https://<servicio>.onrender.com/salud` → `{"estado":"ok"}`.

> **Limitaciones de los planes gratuitos (sin disponibilidad 24/7 continua):**
> - **Render Free:** suspende servicios inactivos (~15 min sin tráfico). Al despertar los tiempos
>   de respuesta iniciales aumentan y **las tareas en segundo plano se detienen mientras el
>   servicio está suspendido** (liberación de reservas vencidas, reintentos de correo y
>   sincronización de estados).
> - **Supabase Free:** tiene límites de almacenamiento, transferencia y actividad (pausa el
>   proyecto tras inactividad prolongada).
> - **Brevo Free:** tiene límites diarios de envío (300 correos/día).
> No se promete disponibilidad continua ni funcionamiento 24/7.

---

## 4. Vercel: frontend

1. *Add New → Project* e importa el repositorio.
2. Configura:
   - **Root Directory:** `frontend`
   - **Framework Preset:** Vite
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
3. Variable de entorno (Production y Preview):
   - `VITE_API_URL = https://<servicio>.onrender.com`
4. Despliega. `frontend/vercel.json` reescribe todas las rutas a `index.html` para que React
   Router funcione al recargar o entrar directo a `/vuelos`, `/perfil`, etc.

> El build **falla a propósito** si `VITE_API_URL` no está definida: así se evita publicar un
> frontend que apunte a `localhost`.

---

## 5. CORS y enlaces de correo

En Render, `FRONTEND_URL` y `CORS_ORIGINS` deben coincidir **exactamente** con el dominio de
Vercel (incluye `https://` y sin barra final). Si usas dominios de preview de Vercel, agrégalos
también al arreglo JSON o usa el dominio de producción para la demo.

`FRONTEND_URL` también construye los enlaces de invitación y verificación de correo.

---

## 6. Verificación posterior al despliegue

1. `GET /salud` responde `ok`.
2. Login del root con `ROOT_ID` + `ROOT_PASSWORD` (visible en el panel de Render).
3. Crear un administrador: el correo debe llegar por Brevo.
4. Registro de un cliente con foto: la imagen debe verse (URL firmada de Supabase).
5. Billetera demo: registrar una tarjeta solo con tipo, marca, últimos 4 dígitos, titular y vencimiento; recargar saldo simulado.
6. Compra/reserva: llega el código por correo; el pasabordo adjunto abre bien.
7. Recargar una ruta interna del frontend en Vercel (no debe dar 404) y verificar en la consola del navegador que no hay errores de CORS.

---

## 7. Fotos antiguas (opcional, requiere decisión aparte)

Las filas antiguas guardan `static/perfiles/<archivo>`. Esas fotos solo existen en el disco local:
en Render no estarán. Para conservarlas hay que subirlas al bucket y actualizar
`usuario.imagen_perfil` a `perfiles/<archivo>`. Es una operación sobre datos existentes:

1. Haz un respaldo de la base antes de tocar nada.
2. Sube los archivos al bucket privado `perfiles`.
3. Actualiza solo las filas afectadas y verifica que `imagen_url` devuelva una URL firmada.

No se ejecuta automáticamente desde la aplicación.

---

## 8. Seguridad y mantenimiento

- Rota `BREVO_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `JWT_SECRET` y `ROOT_PASSWORD` si alguna
  se filtra. Ninguna se registra en logs.
- No hagas público el bucket `perfiles`.
- Mantén `APP_ENV=produccion` para que CORS y las validaciones sean estrictas.
- `render.yaml` no contiene valores sensibles: solo nombres de variables y `sync: false`.
- Si cambias de proveedor de correo en desarrollo, usa `EMAIL_PROVIDER=smtp`; en producción,
  el arranque rechaza cualquier proveedor distinto de `brevo`.
