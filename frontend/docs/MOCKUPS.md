# Mockups de las historias y decisiones de diseño

> **Actualización (oct-2026):** el aspecto visual fue rediseñado por completo (ver `DISENO.md`). Los mockups de este documento
> quedan como referencia de **funciones y estructura**, no de estilo.

Imágenes en `docs/mockups/` (extraídas de `Historias_de_Usuario.docx`).

**Solo se extrajeron imágenes de HU1, HU2, HU3, HU4, HU23 y HU24 (la HU24 se retiró en el Sprint 2).** Para las historias de vuelos (HU5, HU18 y
HU19) no hay imagen en `docs/mockups/`: su referencia visual es `DISENO.md` y las correcciones que se acordaron con
el PO están en `Plan_Sprint_1.md` §10.3 (tabla "Diferencias" al final de este documento).

| HU | Pantalla | Ruta | Layout | Estado |
|----|----------|------|--------|--------|
| 1 | Iniciar sesión | `/login` | `bare` | ✅ F1-03 |
| 2 | Gestionar perfil | `/perfil` | `bare` | ✅ F1-05 |
| 3 | Cambiar contraseña | `/perfil/password` | `bare` (mismo marco del perfil) | ✅ F1-06 |
| 4 | Registro de cliente | `/registro` | `bare` | ✅ F1-04 |
| 23 | Gestionar administradores | `/root/administradores` | con barra | ✅ F1-07 |
| 23 | Completar registro del administrador (sin mockup propio) | `/completar-registro?token=` | `bare` | ✅ F1-07 |
| ~~24~~ | ~~Gestionar roles~~ | ~~`/root/roles`~~ | — | ❌ retirada en el Sprint 2 (malentendido) |
| 5 | Buscar vuelos · detalle del vuelo (**sin mockup**) | `/` · `/vuelos/:id` | con barra | ✅ F2-02…F2-04 |
| 18 | Programar vuelo (**sin mockup**) | `/admin/vuelos/nuevo` | con barra | ✅ F2-05 |
| 19 | Consultar vuelo (**sin mockup**) | `/admin/vuelos` · `/admin/vuelos/:id` | con barra | ✅ F2-06 |

Ver `DISENO.md` §5 para las pantallas de vuelos y sus piezas.

## Diferencias entre mockup y plan (decididas aquí; informar al PO)
| Historia | Mockup | Se implementó | Motivo |
|----------|--------|---------------|--------|
| HU1 | Campo "Escribe un correo electrónico" | "Escribe tu usuario o correo electrónico" | D1: el root entra con su Id y el login acepta usuario o correo |
| HU1 | Enlace "¿Olvidó su contraseña?" | Oculto | D9: fuera de alcance |
| HU4 (móvil) | La foto de perfil se solapa con "Nombres" | Sin solape | Defecto del dibujo |
| HU4 | Etiqueta "DNI"; subtítulo "Registrarse como Usuario" | "Documento (DNI)"; "Registrarse como cliente" | Claridad y coherencia con el rol |
| HU4 | Sin ayuda en contraseña ni enlace a login | Pista "Mín. 8, con letras y números" y enlace "¿Ya tienes cuenta?" | Sin barra superior no habría forma de volver al login |
| HU4 | Campo "género" sin opciones | Femenino / Masculino / Otro | Enum por confirmar con B1 |
| HU23 | HU23 usa barra con ☰ | Barra con ☰ | El root necesita el menú para moverse entre paneles |
| HU2 | Solo dos campos: "cambio de correo" y "cambio de contraseña" | Además, sección "Datos personales" (lectura) que se edita con el lápiz junto al nombre | La HU dice "consultar y editar el perfil"; el lápiz del mockup no tenía otra función |
| HU2 | Botones Cancelar / Guardar cambios siempre visibles | Aparecen solo al editar | Evita botones sin efecto |
| HU2 | Un campo de correo editable | Correo de solo lectura + botón "Cambiar correo" (diálogo con correo nuevo + contraseña actual) | D8: el correo cambia solo tras verificar un enlace |
| HU2 | — | Root: solo Id y contraseña | Observación de la HU |
| HU3 | Dos campos: actual y nueva | Se agrega "Confirmar nueva contraseña" | D9: sin "olvidé mi contraseña", un error de tecleo dejaría al usuario sin acceso |
| HU23 | Solo estado "ACTIVO" (texto blanco sobre verde) | Se agrega `PENDIENTE` (ámbar) y el texto de las insignias es oscuro | D6 define el estado pendiente; el blanco sobre el verde claro no cumple contraste |
| HU23 | Sin pantalla de primer ingreso | `/completar-registro` reutiliza la tarjeta del registro (HU4) con el correo bloqueado y el nombre precargado | F1-07: "reutiliza los campos del registro de cliente" |
| HU5 | Incluye filtro de **Aerolínea** | Sin filtro de aerolínea | `Plan_Sprint_1.md` §10.3 · D14: los filtros son origen, destino, fecha, precio, duración y clase |
| HU18 | Incluye **Aerolínea**, **Número de vuelo** y **Asientos disponibles**; sin **Duración** | Solo fecha, hora, origen, destino, duración y costo; el resto lo genera el backend | `Plan_Sprint_1.md` §10.3: el código, la llegada y los cupos no se digitan. La imagen alusiva queda para la Iteración 2 |
| HU19 | Tabla con "Guardar vuelo" y "Cancelar"; cupos 180 en un vuelo internacional | Solo lectura (código, estado, llegada, cupos por clase y fecha de programación); cupos 125/25 nacional y 200/50 internacional | `Plan_Sprint_1.md` §10.3 · D13 |


---

# Sprint 2 — Compra, reserva e historial, billetera

Mockups de referencia: `Historias_de_Usuario.docx`. Las HU del plan (6–14) se numeran distinto en ese documento (7–17, 20–22 y 29–30).

| HU (documento) | HU del plan | Pantalla | Ruta | Estado |
|---|---|---|---|---|
| 6, 7, 8 | 6–7 | Reservar o comprar | `/comprar/:vueloId` | ✅ F1-11 |
| 9, 10 | 7 | Mi carrito + compra confirmada | `/carrito` | ✅ F1-12 |
| 11, 12, 13 | 8 | Cancelar reserva / compra | `/mis-viajes` | ✅ F1-13 |
| 14 | 9 | Mis viajes (historial) | `/mis-viajes` | ✅ F1-14 |
| 15, 16, 17 | 10 | Mi billetera (saldo y tarjetas) | `/billetera` | ✅ F1-15 |

## Diferencias entre mockup y plan/SRS (decididas aquí; informar al PO)
| Historia | Mockup | Se implementó | Motivo |
|---|---|---|---|
| 8 | Tarifa + «impuestos y tasas», «cargos» e «intereses de la entidad bancaria» | Precio × viajeros = total, sin conceptos aparte | El SRS fija un costo único por persona y un pago sin banco real; mostrar cargos inexistentes sería engañoso |
| 8 | «Número de reservas» y «Comprar» | Cantidad de viajeros (máx. 5 menos los que ya tiene) y dos acciones: «Agregar al carrito» y «Reservar sin pagar» | Cada viajero requiere sus 9 datos |
| 7 | Adultos 2, 3… solo con nombres, apellidos, nacimiento, género, teléfono, correo | Los 9 datos obligatorios por viajero | SRS Compra RF06 |
| 9–10 | «Mi carrito» como panel lateral | Página `/carrito` con resumen y pago | Espacio para revisar viajeros y total; accesible en móvil |
| 10 | «Silla: A006» | Se elige silla en el mapa y se muestra `numero_silla` (`"12A"`) | Se mantuvo y arregló la selección; check-in sigue en la Iteración 3 |
| 12 | «Confirmar reserva» | «Pagar reserva» | Evita confundir con «reserva ya creada»; depende de una pregunta abierta (contrato, 8) |
| 14 | Dos columnas Compras / Reservas | Pestañas con filtro Todas / Activas / Canceladas | Mejor en móvil |
| 15–17 | Logos de bancos | Tarjeta genérica «Crédito / Débito» con •••• últimos 4 | No se validan bancos y los logos son marcas de terceros |
| 15 | Solo «Depositar» | Solo «Agregar saldo» (se retiró «Establecer saldo») | Decisión: solo recargas, por riesgo de fraude; ver preguntas 1 y 2 del contrato |
| 29 | Tarjetas con viñetas | Tarjeta con imagen/portada, ruta, fecha, precio y «Reservar o comprar» | SRS Noticias RF03 |
| 20 | Campos **no editables** (aerolínea/código, origen, destino) y **editables** (fecha, hora, costo) | Editables: fecha, hora, **origen, destino, duración** y costo | El plan nuevo (B2-12, F2-11) pide todos los campos; **contradice el mockup y el SRS RF09** → pregunta 5 del contrato |
| 20 | Aviso «Solo se puede editar un vuelo que aún no haya sucedido, no tenga tiquetes vendidos…» | El formulario se bloquea con esa explicación según `estado` y `tiquetes_vendidos` | HU20 |
| 21 | Opciones «Sin tiquetes / Causa de fuerza mayor» | Campo «Causa de fuerza mayor» (obligatorio si hay tiquetes vendidos) + confirmación | HU21; equivalente más claro |
| 22 | Total, nacionales, internacionales; búsqueda por número de vuelo; filtros; botones «Cancelar / Guardar vuelo» | Todo menos los botones (es un histórico de solo lectura) + filtro por estado | HU22: «consultar» |


---

# Sprint 3 — Tiquete, sillas, check-in, promoción, cancelación y mensajería

Mockups de referencia: `Historias_de_Usuario.docx` (números del documento = números del plan para estas HU).

| HU | Pantalla | Ruta | Rol | Estado |
|---|---|---|---|---|
| 25 | Aplicar promoción (diálogo en la lista de vuelos) | `/admin/vuelos` | Administrador | ✅ F2-16 |
| 26 | Gestionar pasajeros afectados | `/admin/vuelos/:id/afectados` (tras `/cancelar`) | Administrador | ✅ F2-17 |
| 27 | Reubicar pasajero (diálogo) | `/admin/vuelos/:id/afectados` | Administrador | ✅ F2-17 |
| 28 | Reintegrar dinero (confirmación) | `/admin/vuelos/:id/afectados` | Administrador | ✅ F2-17 |
| 32 | Publicar mensaje (muro) | `/mensajes` | Cliente | ✅ F1-17 |
| 33 | Seguimiento de solicitudes; responder (mínimo) | `/mensajes` · `/admin/mensajes` | Cliente · Administrador | ✅ F1-17 · F2-18 |
| 34 | Realizar check-in (con sesión) | `/tiquetes/:id/check-in` | Cliente | ✅ F1-21 |
| 35 | Check-in rápido | `/check-in` | Visitante / cliente | ✅ F1-22 |
| 36 | Mi tiquete | `/tiquetes/:id` | Cliente | ✅ F1-18 |
| 37 | Seleccionar / cambiar silla | `/tiquetes/:id` | Cliente | ✅ F1-19/20 |
| 38 | Seleccionar silla en el check-in rápido | `/check-in` (paso «Silla») | Visitante | ✅ F1-22 |

## Diferencias entre mockup y plan/SRS (decididas aquí; informar al PO)
| HU | Mockup | Se implementó | Motivo |
|---|---|---|---|
| 25 | Pantalla con campos «Cupos disponibles» y «Vigencia» | Diálogo solo con el descuento (%) y la vista previa del precio | D6: la vigencia es la salida del vuelo y los cupos no se configuran; no se piden datos que el backend no usa |
| 26 | «Pasajeros afectados: 18» y lista con Reubicar / Reintegrar | Igual + resumen (afectados / pendientes / resueltos), filtro y estado por pasajero | HU26: «distingue pendientes y resueltos y bloquea decisiones duplicadas» |
| 27 | «Valor del tiquete $420.000» y «12 cupos disponibles» | Lista de alternativas, cada una con su precio (igual al pagado) y cupos | D8 |
| 28 | Muestra «+ $420.000» a la billetera | Confirmación con el monto, el titular y «una sola vez» | HU28 |
| 33 | Estado «Respondido / Pendiente» | «Respondido / Sin respuesta» + nombre del administrador y fecha | HU33: «el estado “sin respuesta” es claro» |
| 34 | Campo «Documento del viajero» editable | Datos del viajero tomados del tiquete (autocompletado, sin editar) | HU34: autocompletado desde la cuenta |
| 36 | Silla «34C», «filas» | Sillas numeradas | SRS: 150/250 sillas numeradas |
| 37 | Leyenda de 5 estados | + «Elegida» (la que se marcó antes de confirmar) | Distinguir la nueva elección de la actual |
| 38 | Stepper «Datos → Silla → Pasabordo» | Igual (paso «Tu tiquete» en lugar de «Datos») | Mismo flujo para ambos check-in |
