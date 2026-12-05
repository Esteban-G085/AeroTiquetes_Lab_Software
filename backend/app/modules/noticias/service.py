"""
Noticias y suscripciones (Sprint 2, B2-15; HU11).

* Al programar un vuelo se crea su noticia (gancho `ALPROGRAMAR_VUELO`, dentro de la misma transaccion)
  y, ya guardado el vuelo, se avisa por correo a los suscriptores (`TRAS_PROGRAMAR_VUELO`, en segundo plano).
   Las noticias manuales (`POST /admin/noticias`) avisan con el mismo servicio al publicarse.
* Una noticia se muestra mientras el vuelo siga `programado` con salida futura y no hayan pasado
  `DIAS_PUBLICADA` dias desde que se publico: la regla se calcula al consultar, no se guarda.
* Cada correo lleva un enlace para cancelar la suscripcion sin iniciar sesion (token propio del cliente).
"""
import html
import logging
import os
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from fastapi import status
from sqlalchemy import and_, exists, func, or_, select
from sqlalchemy.orm import Session, lazyload

from app.core import email as email_module  # se llama como atributo: la suite de pruebas reemplaza `_enviar`
from app.core import storage
from app.core.config import get_settings
from app.core.db import session_scope
from app.core.errors import AppError
from app.modules.noticias.models import Noticia, Suscripcion
from app.modules.usuarios.models import Usuario
from app.modules.vuelos import service as vuelos_service
from app.modules.vuelos.models import EstadoVuelo, Vuelo

logger = logging.getLogger("aerotiquetes.noticias")

DIAS_PUBLICADA = 8
TAMANO_PAGINA = 50
TAMANO_MAXIMO = 100


# ---------------------------------------------------------------------------
# Noticias
# ---------------------------------------------------------------------------
def _pesos(valor: int) -> str:
    return "$" + f"{valor:,}".replace(",", ".")


def _redactar(vuelo: Vuelo) -> tuple[str, str]:
    """Titulo y contenido de la noticia, con la salida en la hora local de la ciudad de origen."""
    salida = vuelo.salida_utc.astimezone(ZoneInfo(vuelo.origen.zona_horaria))
    titulo = f"Nuevo vuelo {vuelo.origen.nombre} → {vuelo.destino.nombre}"
    contenido = (
        f"Ya puedes reservar el vuelo {vuelo.codigo} de {vuelo.origen.nombre} a {vuelo.destino.nombre}. "
        f"Sale el {salida:%d/%m/%Y} a las {salida:%H:%M} (hora de {vuelo.origen.nombre}) "
        f"y dura {vuelo.duracion_min // 60} h {vuelo.duracion_min % 60:02d} min. "
        f"Precio por persona: {_pesos(vuelo.costo)}."
    )
    return titulo, contenido


# ---------------------------------------------------------------------------
# Imagen de la noticia
# ---------------------------------------------------------------------------
def _detectar_formato_imagen(contenido: bytes) -> str | None:
    """Extension segun los magic bytes; no se confia en el content_type del cliente."""
    if contenido.startswith(b"\xff\xd8\xff"):
        return ".jpg"
    if contenido.startswith(b"\x89PNG\r\n\x1a\n"):
        return ".png"
    return None


def _url_imagen(ruta: str | None) -> str | None:
    """Convierte lo guardado en `imagen_url` en algo usable por <img>.

    - URL absoluta (enlaces antiguos): se devuelve tal cual.
    - Ruta local (`static/noticias/x.png`): se devuelve como `/static/...`.
    - Ruta local absoluta (configuracion de pruebas): se conserva tal cual.
    - Clave de Supabase (`bucket/noticias/x.png`): se firma bajo demanda.
    """
    if not ruta:
        return None
    limpia = ruta.replace("\\", "/").strip()
    if limpia.startswith(("http://", "https://", "data:", "blob:")):
        return ruta
    settings = get_settings()
    es_absoluta = os.path.isabs(limpia)
    if settings.supabase_configurado and not es_absoluta and not limpia.startswith(("static/", "/static/")):
        return storage.url_firmada(limpia.lstrip("/"))
    if es_absoluta:
        return limpia
    return f"/{limpia.lstrip('/')}"


def _borrar_archivo_guardado(ruta: str | None) -> None:
    """Borra el archivo anterior (local o Supabase) sin bloquear la operacion."""
    if not ruta:
        return
    limpia = ruta.replace("\\", "/").strip()
    if limpia.startswith(("http://", "https://", "data:", "blob:")):
        return
    settings = get_settings()
    # Las claves de Supabase son relativas (`bucket/noticias/x.png`); una ruta
    # absoluta siempre es un archivo local, aunque Supabase este configurado.
    es_clave_supabase = (
        settings.supabase_configurado
        and not os.path.isabs(limpia)
        and not limpia.startswith(("static/", "/static/"))
    )
    if es_clave_supabase:
        storage.eliminar_imagen(limpia.lstrip("/"))
        return
    try:
        os.remove(limpia)
    except OSError:
        logger.warning("No se pudo borrar el archivo de imagen %s", limpia)


def guardar_imagen_noticia(
    db: Session,
    noticia: Noticia,
    contenido: bytes,
    *,
    id_administrador: int | None = None,
) -> Noticia:
    """Guarda la imagen de una noticia (JPG/PNG <= 2 MB) y actualiza `imagen_url`.

    En produccion usa Supabase Storage; en desarrollo, `static/noticias`. El
    archivo anterior se borra best-effort despues de guardar el nuevo.
    """
    settings = get_settings()
    extension = _detectar_formato_imagen(contenido or b"")
    if extension is None:
        raise AppError(
            "La imagen de la noticia debe ser JPG o PNG.",
            code="imagen_invalida",
            fields={"imagen": "Formato no soportado o archivo corrupto."},
        )
    if len(contenido) > settings.MAX_IMAGE_SIZE_BYTES:
        raise AppError(
            "La imagen de la noticia no puede superar 2 MB.",
            code="imagen_invalida",
            fields={"imagen": "Archivo demasiado grande."},
        )

    nombre_archivo = f"{uuid.uuid4().hex}{extension}"
    content_type = "image/jpeg" if extension == ".jpg" else "image/png"

    if settings.supabase_configurado:
        try:
            ruta = storage.subir_imagen(contenido, f"noticias/{nombre_archivo}", content_type)
        except storage.StorageError as exc:
            raise AppError(
                "No se pudo guardar la imagen de la noticia. Intenta de nuevo en unos minutos.",
                status_code=status.HTTP_502_BAD_GATEWAY,
                code="imagen_no_disponible",
                fields={"imagen": "El almacenamiento no esta disponible."},
            ) from exc
    else:
        os.makedirs(settings.NOTICIAS_DIR, exist_ok=True)
        archivo = os.path.join(settings.NOTICIAS_DIR, nombre_archivo)
        with open(archivo, "wb") as f:
            f.write(contenido)
        # En Windows os.path.join usa '\\'; se guarda con '/' para que
        # /static/noticias/... funcione en cualquier sistema.
        ruta = archivo.replace("\\", "/")

    anterior = noticia.imagen_url
    noticia.imagen_url = ruta
    noticia.actualizado_en = datetime.now(timezone.utc)
    noticia.actualizado_por = id_administrador
    try:
        db.commit()
        db.refresh(noticia)
    except Exception:
        db.rollback()
        _borrar_archivo_guardado(ruta)
        raise

    if anterior and anterior != ruta:
        _borrar_archivo_guardado(anterior)
    return noticia


def quitar_imagen_noticia(db: Session, noticia: Noticia, *, id_administrador: int | None = None) -> Noticia:
    """Quita la imagen de una noticia y borra el archivo anterior (best-effort)."""
    anterior = noticia.imagen_url
    if anterior is None:
        return noticia
    noticia.imagen_url = None
    noticia.actualizado_en = datetime.now(timezone.utc)
    noticia.actualizado_por = id_administrador
    try:
        db.commit()
        db.refresh(noticia)
    except Exception:
        db.rollback()
        raise
    _borrar_archivo_guardado(anterior)
    return noticia


def noticia_de_vuelo(db: Session, id_vuelo: int) -> Noticia | None:
    """Noticia automatica (vigente o no) asociada a un vuelo."""
    return db.scalar(
        select(Noticia)
        .where(Noticia.id_vuelo == id_vuelo, Noticia.eliminada_en.is_(None))
        .order_by(Noticia.id)
    )


def noticia_editable(db: Session, id_noticia: int) -> Noticia | None:
    """Una noticia existente y no eliminada, para operaciones del administrador."""
    noticia = _bloquear_noticia(db, id_noticia)
    if noticia is None or noticia.eliminada_en is not None:
        return None
    return noticia


def publicar_noticia(db: Session, vuelo: Vuelo, publicada_en: datetime | None = None) -> Noticia:
    """Crea la noticia del vuelo (no hace commit: lo hace quien programa el vuelo)."""
    publicada = publicada_en or datetime.now(timezone.utc)
    titulo, contenido = _redactar(vuelo)
    noticia = Noticia(
        id_vuelo=vuelo.id,
        tipo="vuelo",
        creado_por=vuelo.id_administrador,
        actualizado_en=publicada,
        titulo=titulo,
        contenido=contenido,
        publicada_en=publicada,
        vigente_hasta=publicada + timedelta(days=DIAS_PUBLICADA),
    )
    db.add(noticia)
    db.flush()
    return noticia


def crear_noticia_manual(
    db: Session,
    *,
    id_vuelo: int | None = None,
    tipo: str = "vuelo",
    titulo: str | None = None,
    contenido: str | None = None,
    imagen_url: str | None = None,
    vigente_hasta: datetime | None = None,
    id_administrador: int | None = None,
) -> Noticia:
    """Crea una noticia manualmente (administrador). No hace commit: lo hace quien llama."""
    publicada = datetime.now(timezone.utc)
    validar_noticia(db, id_vuelo, vigente_hasta, publicada)
    noticia = Noticia(
        creado_por=id_administrador, actualizado_en=publicada,
        id_vuelo=id_vuelo,
        tipo=tipo,
        titulo=titulo,
        contenido=contenido,
        imagen_url=imagen_url,
        publicada_en=publicada,
        vigente_hasta=vigente_hasta or (publicada + timedelta(days=DIAS_PUBLICADA)),
    )
    db.add(noticia)
    db.flush()
    return noticia


def publicar_noticias_faltantes(db: Session) -> int:
    """Crea la noticia de los vuelos `programado` futuros que no la tienen (por ejemplo, los de los seeds)."""
    ahora = datetime.now(timezone.utc)
    # `NOT IN` con una subconsulta que contiene NULL (noticias manuales sin vuelo)
    # devuelve UNKNOWN para todas las filas y no publica ninguna noticia.
    # EXISTS correlacionado ignora esos NULL y ademas es mas rapido.
    sin_noticia = ~exists(select(Noticia.id).where(Noticia.id_vuelo == Vuelo.id))
    vuelos = db.scalars(
        select(Vuelo)
        .where(
            Vuelo.estado == EstadoVuelo.PROGRAMADO,
            Vuelo.salida_utc > ahora,
            Vuelo.fecha_programacion > ahora - timedelta(days=DIAS_PUBLICADA),
            sin_noticia,
        )
        .order_by(Vuelo.id)
    ).unique()
    creadas = [publicar_noticia(db, v) for v in vuelos]
    db.commit()
    return len(creadas)


def _visibles(ahora: datetime) -> list:
    """Condiciones de vigencia.

    Las noticias de vuelo se rigen por su vuelo (programado y con salida futura); las noticias manuales
    (`id_vuelo` nulo) se rigen solo por `vigente_hasta`. En ambos casos se retiran a los DIAS_PUBLICADA.
    """
    return [
        Noticia.eliminada_en.is_(None),
        Noticia.publicada_en >= ahora - timedelta(days=DIAS_PUBLICADA),
        Noticia.vigente_hasta > ahora,
        or_(
            Noticia.id_vuelo.is_(None),
            and_(Vuelo.estado == EstadoVuelo.PROGRAMADO, Vuelo.salida_utc > ahora),
        ),
    ]


def listar_noticias(
    db: Session, pagina: int = 1, tamano: int = TAMANO_PAGINA, ahora: datetime | None = None
) -> tuple[int, list[Noticia]]:
    """Noticias vigentes, la mas reciente primero, paginadas."""
    ahora = ahora or datetime.now(timezone.utc)
    base = select(Noticia).outerjoin(Vuelo, Vuelo.id == Noticia.id_vuelo).where(*_visibles(ahora))
    total = db.scalar(select(func.count()).select_from(base.subquery())) or 0
    filas = db.scalars(
        base.order_by(Noticia.publicada_en.desc(), Noticia.id.desc())
        .limit(tamano)
        .offset((pagina - 1) * tamano)
    ).unique()
    return total, list(filas)


def obtener_noticia(db: Session, id_noticia: int, ahora: datetime | None = None) -> Noticia | None:
    """Una noticia vigente; None si no existe o ya no se muestra."""
    ahora = ahora or datetime.now(timezone.utc)
    consulta = (
        select(Noticia)
        .outerjoin(Vuelo, Vuelo.id == Noticia.id_vuelo)
        .where(Noticia.id == id_noticia, *_visibles(ahora))
    )
    return db.scalars(consulta).unique().first()


def listar_vigentes(db: Session, ahora: datetime | None = None) -> list[Noticia]:
    """Devuelve las noticias vigentes (con o sin vuelo, dentro de su plazo de publicacion)."""
    ahora = ahora or datetime.now(timezone.utc)
    consulta = (
        select(Noticia)
        .outerjoin(Vuelo, Vuelo.id == Noticia.id_vuelo)
        .where(*_visibles(ahora))
        .order_by(Noticia.publicada_en.desc(), Noticia.id.desc())
    )
    return list(db.scalars(consulta).unique())


def eliminar_noticia(db: Session, id_noticia: int, id_administrador: int | None = None) -> bool:
    """Borrado logico de una noticia (solo administrador, ver router).

    Devuelve True si la noticia existia (incluso si ya estaba eliminada) y False
    si el id no corresponde a ninguna noticia, para que el router responda 404.
    La fila se conserva: asi `publicar_noticias_faltantes` no regenera la
    noticia automatica del vuelo al reiniciar o en el ciclo de 60 s.
    """
    noticia = _bloquear_noticia(db, id_noticia)
    if noticia is None:
        db.rollback()
        return False
    if noticia.eliminada_en is None:
        noticia.eliminada_en = datetime.now(timezone.utc)
        noticia.actualizado_en = noticia.eliminada_en
        noticia.actualizado_por = id_administrador
        db.commit()
    else:
        db.rollback()
    return True


# ---------------------------------------------------------------------------
# Suscripciones
# ---------------------------------------------------------------------------
def _nuevo_token() -> str:
    return secrets.token_urlsafe(32)  # 43 caracteres


def _de_cliente(db: Session, id_cliente: int) -> Suscripcion | None:
    return db.scalar(select(Suscripcion).where(Suscripcion.id_cliente == id_cliente))


def estado_suscripcion(db: Session, id_cliente: int) -> Suscripcion | None:
    """La suscripcion activa del cliente, o None."""
    sus = _de_cliente(db, id_cliente)
    return sus if sus is not None and sus.activa else None


def suscribir(db: Session, id_cliente: int, correo: str) -> Suscripcion:
    """Suscribe al cliente con un correo. Si ya lo esta no cambia nada; si se habia dado de baja, se reactiva."""
    correo = correo.strip().lower()
    sus = _de_cliente(db, id_cliente)
    if sus is None:
        sus = Suscripcion(
            id_cliente=id_cliente, correo=correo, activa=True, token_cancelacion=_nuevo_token()
        )
        db.add(sus)
    elif not sus.activa:
        sus.activa = True
        sus.cancelada_en = None
        sus.creada_en = datetime.now(timezone.utc)
        sus.token_cancelacion = _nuevo_token()
    sus.correo = correo
    db.commit()
    db.refresh(sus)
    return sus


def _dar_de_baja(db: Session, sus: Suscripcion | None) -> None:
    if sus is not None and sus.activa:
        sus.activa = False
        sus.cancelada_en = datetime.now(timezone.utc)
        db.commit()


def cancelar_suscripcion(db: Session, id_cliente: int) -> None:
    """Cancela la suscripcion del cliente autenticado. Es idempotente."""
    _dar_de_baja(db, _de_cliente(db, id_cliente))


def cancelar_por_token(db: Session, token: str) -> None:
    """Cancela desde el enlace del correo (sin sesion). Token desconocido: 404 `token_invalido`.

    Si ya estaba cancelada responde igual (el enlace se puede abrir dos veces).
    """
    sus = db.scalar(select(Suscripcion).where(Suscripcion.token_cancelacion == token))
    if sus is None:
        raise AppError("El enlace de cancelacion no es valido.", status_code=404, code="token_invalido")
    _dar_de_baja(db, sus)


# ---------------------------------------------------------------------------
# Correo a suscriptores
# ---------------------------------------------------------------------------
def notificar_suscriptores_de_noticia(id_noticia: int) -> int:
    """Envia una noticia concreta a cada suscriptor activo. Devuelve cuantos correos intento enviar.

    Corre en segundo plano con su propia sesion y NUNCA lanza: un fallo de correo o de base de datos se
    registra y no afecta a quien publico la noticia.
    """
    try:
        with session_scope() as db:
            noticia = db.scalar(select(Noticia).where(Noticia.id == id_noticia, Noticia.eliminada_en.is_(None)))
            if noticia is None:
                return 0
            destinatarios = db.execute(
                select(Suscripcion.correo, Suscripcion.token_cancelacion)
                .where(Suscripcion.activa.is_(True), Suscripcion.correo.is_not(None))
            ).all()
            titulo = noticia.titulo or "Nuevo vuelo disponible"
            contenido = noticia.contenido or ""
    except Exception:
        logger.exception("No se pudo preparar el aviso de la noticia %s", id_noticia)
        return 0

    frontend = get_settings().FRONTEND_URL
    enviados = 0
    for correo, token in destinatarios:
        try:
            enlace = f"{frontend}/cancelar-suscripcion?token={token}"
            cuerpo = email_module._plantilla(
                titulo=html.escape(titulo),
                mensaje_html=(
                    f"{html.escape(contenido)} <br><br>"
                    f'<span style="font-size:12px;color:#666;">Recibes este correo porque te suscribiste a las '
                    f'noticias de AeroTiquetes. <a href="{enlace}">Cancelar suscripcion</a></span>'
                ),
                boton_texto="Ver noticias",
                boton_url=f"{frontend}/noticias",
            )
            email_module._enviar(correo, f"{titulo} - AeroTiquetes", cuerpo)
            enviados += 1
        except Exception:
            logger.exception("No se pudo avisar la noticia %s a un suscriptor", id_noticia)
    return enviados


def notificar_suscriptores(id_vuelo: int) -> int:
    """Avisa de la noticia automatica de un vuelo (gancho `TRAS_PROGRAMAR_VUELO`).

    Conserva la firma que espera quien programa vuelos y delega en la funcion
    comun. Si la noticia fue borrada logicamente no se envia nada.
    """
    try:
        with session_scope() as db:
            id_noticia = db.scalar(
                select(Noticia.id)
                .where(Noticia.id_vuelo == id_vuelo, Noticia.eliminada_en.is_(None))
                .order_by(Noticia.id)
            )
    except Exception:
        logger.exception("No se pudo buscar la noticia del vuelo %s", id_vuelo)
        return 0
    if id_noticia is None:
        return 0
    return notificar_suscriptores_de_noticia(id_noticia)


def noticia_a_schema(noticia: Noticia, vuelo: Vuelo | None = None) -> dict:
    """Construye un diccionario con los campos de NoticiaOut a partir de un Noticia y su Vuelo relacionado."""
    datos = {
        "id": noticia.id,
        "tipo": noticia.tipo,
        "titulo": noticia.titulo,
        "contenido": noticia.contenido,
    }
    if vuelo is not None:
        datos.update({
            "vuelo_id": noticia.id_vuelo,
            "origen": {"ciudad": vuelo.origen.nombre, "codigo": vuelo.origen.codigo},
            "destino": {"ciudad": vuelo.destino.nombre, "codigo": vuelo.destino.codigo},
            "salida": vuelo.salida_utc,
            "salida_zona": vuelo.origen.zona_horaria,
            "precio": vuelo.costo,
            "moneda": "COP",
        })
    else:
        datos.update({
            "vuelo_id": noticia.id_vuelo,
            "origen": {"ciudad": "", "codigo": ""},
            "destino": {"ciudad": "", "codigo": ""},
            "salida": noticia.publicada_en,
            "salida_zona": "America/Bogota",
            "precio": 0,
            "moneda": "COP",
        })
    datos.update({
        "imagen_url": _url_imagen(noticia.imagen_url),
        "publicada_en": noticia.publicada_en,
        "vigente_hasta": noticia.vigente_hasta,
        "descuento_pct": None,
        "precio_original": None,
    })
    return datos


# Alias para compatibilidad con el nombre usado en las pruebas.
publicar_faltantes = publicar_noticias_faltantes

# Se enganchan al programar un vuelo (ver `vuelos.service.ALPROGRAMAR_VUELO` y `TRAS_PROGRAMAR_VUELO`).
vuelos_service.ALPROGRAMAR_VUELO.append(publicar_noticia)
vuelos_service.TRAS_PROGRAMAR_VUELO.append(notificar_suscriptores)


def validar_noticia(db, id_vuelo, vigencia, publicada):
    if id_vuelo is not None and db.get(Vuelo, id_vuelo) is None:
        raise AppError("El vuelo no existe.", status_code=404, code="vuelo_no_encontrado")
    if vigencia is not None and vigencia.utcoffset() is None:
        raise AppError("Vigencia inválida; requiere zona horaria.", status_code=422, code="validacion",
                       fields={"vigente_hasta": "Se requiere zona horaria."})


def _bloquear_noticia(db: Session, id_noticia: int) -> Noticia | None:
    # Evita FOR UPDATE sobre el OUTER JOIN de la relación vuelo.
    return db.scalar(select(Noticia).options(lazyload("*")).where(Noticia.id == id_noticia)
                     .with_for_update(of=Noticia).execution_options(populate_existing=True))

def gestion_schema(n, ahora=None):
    ahora = ahora or datetime.now(timezone.utc)
    efectiva = min(n.vigente_hasta, n.publicada_en + timedelta(days=DIAS_PUBLICADA))
    vuelo_valido = n.id_vuelo is None or (n.vuelo is not None and n.vuelo.estado == EstadoVuelo.PROGRAMADO
                                         and n.vuelo.salida_utc > ahora)
    if n.vuelo is not None:
        efectiva = min(efectiva, n.vuelo.salida_utc)
    vigente = (n.publicada_en >= ahora - timedelta(days=DIAS_PUBLICADA)
               and n.vigente_hasta > ahora and vuelo_valido)
    estado = "eliminada" if n.eliminada_en is not None else "vigente" if vigente else "vencida"
    return dict(noticia_a_schema(n, n.vuelo), eliminada_en=n.eliminada_en, creado_por=n.creado_por,
                actualizado_en=n.actualizado_en, actualizado_por=n.actualizado_por,
                estado=estado, vigente_hasta_efectiva=efectiva)

def listar_admin(db, pagina, tamano, estado, q):
    ahora = datetime.now(timezone.utc)
    base = select(Noticia).outerjoin(Vuelo, Vuelo.id == Noticia.id_vuelo)
    if estado == "vigente": base = base.where(*_visibles(ahora))
    elif estado == "eliminada": base = base.where(Noticia.eliminada_en.is_not(None))
    elif estado == "vencida": base = base.where(Noticia.eliminada_en.is_(None), ~and_(*_visibles(ahora)))
    q = q.strip() if q else None
    if q:
        base = base.where(or_(Noticia.titulo.icontains(q, autoescape=True), Noticia.contenido.icontains(q, autoescape=True)))
    total = db.scalar(select(func.count()).select_from(base.subquery())) or 0
    filas = db.scalars(base.order_by(Noticia.publicada_en.desc(), Noticia.id.desc()).offset((pagina-1)*tamano).limit(tamano)).unique()
    return dict(total=total, pagina=pagina, tamano=tamano, items=[gestion_schema(n, ahora) for n in filas])

def editar_noticia(db, id_noticia, datos, admin):
    try:
        n = _bloquear_noticia(db, id_noticia)
        if n is None or n.eliminada_en is not None:
            raise AppError("La noticia no existe.", status_code=404, code="noticia_no_encontrada")
        cambios = datos.model_dump(exclude_unset=True)
        for campo in ("tipo", "vigente_hasta"):
            if campo in cambios and cambios[campo] is None:
                raise AppError("Campo obligatorio.", status_code=422, code="validacion", fields={campo: "No puede ser nulo."})
        validar_noticia(db, cambios.get("id_vuelo", n.id_vuelo), cambios.get("vigente_hasta", n.vigente_hasta), n.publicada_en)
        if "vigente_hasta" in cambios and cambios["vigente_hasta"] != n.vigente_hasta:
            if not n.publicada_en <= cambios["vigente_hasta"] <= n.publicada_en + timedelta(days=DIAS_PUBLICADA):
                raise AppError("Vigencia fuera del período de publicación.", status_code=422, code="validacion",
                               fields={"vigente_hasta": "Debe estar entre la publicación y ocho días después."})
        # Si se cambia el vínculo, el generador heredado puede publicar la noticia del vuelo anterior
        # cuando corresponda. No se altera esa regla ni se inventan marcadores de persistencia.
        if cambios:
            for k, v in cambios.items():
                setattr(n, k, v)
            n.actualizado_en = datetime.now(timezone.utc)
            n.actualizado_por = admin
        db.commit()
        db.refresh(n)
        return gestion_schema(n)
    except Exception:
        db.rollback()
        raise

