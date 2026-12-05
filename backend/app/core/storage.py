"""
Almacenamiento de imagenes (perfil y noticias).

Dos modos, elegidos por configuracion:

- **Supabase Storage** (`SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY`): bucket
  privado. La clave de servicio nunca sale del backend; al navegador solo se le
  entrega una URL firmada temporal, cacheada en memoria para no firmar en cada
  request.
- **Disco local** (sin Supabase): el comportamiento de desarrollo de siempre
  (`static/perfiles/...`, servido por `/static`).

La base de datos guarda la clave del objeto (`perfiles/<uuid>.png`) o, en las
fotos antiguas, la ruta local (`static/perfiles/<uuid>.png`). `url_imagen`
distingue ambos casos.
"""
import logging
import threading
import time

import httpx

from app.core.config import get_settings

logger = logging.getLogger("aerotiquetes.storage")

# Margen para renovar la firma antes de que caduque (segundos).
_MARGEN_RENOVACION = 120

_lock = threading.Lock()
_cache_firmas: dict[str, tuple[str, float]] = {}


class StorageError(Exception):
    """No se pudo subir la imagen al almacenamiento configurado."""


def es_clave_supabase(ruta: str) -> bool:
    """True si la ruta guardada apunta a un objeto de Supabase (no a `/static`)."""
    limpia = (ruta or "").replace("\\", "/").lstrip("/")
    return bool(limpia) and not limpia.startswith("static/")


def _base(settings) -> str:
    return (settings.SUPABASE_URL or "").strip().rstrip("/")


def _cabeceras(settings) -> dict[str, str]:
    clave = (settings.SUPABASE_SERVICE_ROLE_KEY or "").strip()
    return {"Authorization": f"Bearer {clave}", "apikey": clave}


def subir_imagen(contenido: bytes, nombre_archivo: str, content_type: str) -> str:
    """Sube un objeto al bucket y devuelve la clave guardada en la base.

    Lanza `StorageError` si Supabase esta configurado y la subida falla: es
    preferible un error claro a guardar una ruta que nunca se podra mostrar.
    """
    settings = get_settings()
    bucket = (settings.SUPABASE_BUCKET or "").strip()
    url = f"{_base(settings)}/storage/v1/object/{bucket}/{nombre_archivo}"
    cabeceras = {
        **_cabeceras(settings),
        "Content-Type": content_type,
        "x-upsert": "false",
    }
    try:
        with httpx.Client(timeout=20) as client:
            respuesta = client.post(url, content=contenido, headers=cabeceras)
    except httpx.HTTPError as exc:
        logger.error("Supabase Storage no respondio al subir la imagen: %s", exc.__class__.__name__)
        raise StorageError("No se pudo subir la imagen de perfil.") from exc
    if respuesta.status_code >= 400:
        logger.error("Supabase Storage rechazo la subida (HTTP %s)", respuesta.status_code)
        raise StorageError("No se pudo subir la imagen de perfil.")
    return f"{bucket}/{nombre_archivo}"


def eliminar_imagen(clave: str) -> None:
    """Borra un objeto del bucket privado. Best-effort: registra y no lanza.

    Se usa al reemplazar o quitar una imagen para no dejar objetos huerfanos.
    Si Supabase no esta configurado no hace nada (el disco local lo limpia el
    servicio de noticias).
    """
    settings = get_settings()
    if not settings.supabase_configurado:
        return

    bucket, _, ruta = (clave or "").replace("\\", "/").lstrip("/").partition("/")
    if not bucket or not ruta:
        return

    url = f"{_base(settings)}/storage/v1/object/{bucket}/{ruta}"
    try:
        with httpx.Client(timeout=15) as client:
            respuesta = client.delete(url, headers=_cabeceras(settings))
    except httpx.HTTPError as exc:
        logger.warning("No se pudo borrar la imagen de Storage: %s", exc.__class__.__name__)
        return
    if respuesta.status_code >= 400 and respuesta.status_code != 404:
        logger.warning("Supabase rechazo el borrado de %s (HTTP %s)", clave, respuesta.status_code)


def _url_firmada_completa(base: str, firmada: str) -> str:
    """Completa la ruta relativa que devuelve Supabase.

    La API de Storage responde `signedURL` relativo a `/storage/v1`
    (p. ej. `/object/sign/bucket/x.png?token=...`). Algunas versiones ya
    incluyen `/storage/v1`; en ese caso no se duplica el prefijo.
    """
    if firmada.startswith(("http://", "https://")):
        return firmada
    ruta = f"/{firmada.lstrip('/')}"
    if ruta.startswith("/storage/v1/"):
        return f"{base}{ruta}"
    if ruta.startswith("/object/"):
        return f"{base}/storage/v1{ruta}"
    return f"{base}{ruta}"


def url_firmada(clave: str) -> str | None:
    """Devuelve una URL firmada para un objeto del bucket privado.

    Usa cache en memoria; si Supabase no esta configurado o la firma falla,
    devuelve `None` para que el serializador decida (no tumba el request).
    """
    settings = get_settings()
    if not settings.supabase_configurado:
        return None

    ttl = max(int(settings.SUPABASE_SIGNED_URL_TTL or 3600), 60)
    ahora = time.monotonic()
    with _lock:
        cacheada = _cache_firmas.get(clave)
        if cacheada and cacheada[1] > ahora:
            return cacheada[0]

    bucket, _, ruta = (clave or "").replace("\\", "/").lstrip("/").partition("/")
    if not bucket or not ruta:
        logger.warning("Clave de Storage invalida: %r", clave)
        return None

    url = f"{_base(settings)}/storage/v1/object/sign/{bucket}/{ruta}"
    try:
        with httpx.Client(timeout=15) as client:
            respuesta = client.post(
                url,
                json={"expiresIn": ttl},
                headers={**_cabeceras(settings), "Content-Type": "application/json"},
            )
    except httpx.HTTPError as exc:
        logger.warning("No se pudo firmar la URL de %s: %s", clave, exc.__class__.__name__)
        return None
    if respuesta.status_code >= 400:
        logger.warning("Supabase rechazo la firma de %s (HTTP %s)", clave, respuesta.status_code)
        return None
    try:
        firmada = respuesta.json().get("signedURL")
    except ValueError:
        firmada = None
    if not firmada:
        logger.warning("Supabase no devolvio signedURL para %s", clave)
        return None

    completa = _url_firmada_completa(_base(settings), firmada)

    with _lock:
        _cache_firmas[clave] = (completa, ahora + max(ttl - _MARGEN_RENOVACION, 30))
    return completa


def limpiar_cache() -> None:
    """Util para pruebas: olvida las firmas emitidas."""
    with _lock:
        _cache_firmas.clear()
