"""
Mensajeria (HU32, HU33; D9).

    POST /mensajes                       cliente publica un mensaje a los administradores   HU32
    GET  /mensajes/mios                  cliente consulta sus mensajes y respuestas         HU33
    GET  /admin/mensajes                 administrador: todos los mensajes (lista minima)   D9
    POST /admin/mensajes/{id}/respuesta  administrador responde (queda su id)               D9 / HU33
"""
from fastapi import APIRouter, Depends, Query, status

from app.core.deps import DbSession, require_roles
from app.modules.mensajeria import service
from app.modules.mensajeria.schemas import MensajeIn, MensajeOut, RespuestaIn

router = APIRouter(tags=["Mensajeria"])

_cliente = Depends(require_roles("cliente"))
_admin = Depends(require_roles("administrador"))


@router.post("/mensajes", response_model=MensajeOut, status_code=status.HTTP_201_CREATED)
def publicar_mensaje(datos: MensajeIn, db: DbSession, cliente=_cliente):
    """Publica un mensaje (asunto 5-120, contenido 10-1000 caracteres). Lo ven todos los administradores."""
    return service.publicar(db, cliente.id, datos.asunto, datos.contenido)


@router.get("/mensajes/mios", response_model=list[MensajeOut])
def mis_mensajes(db: DbSession, cliente=_cliente):
    """Mis mensajes (solo los propios), con la respuesta y el administrador que respondio, o `respuesta: null`."""
    return service.mis_mensajes(db, cliente.id)


@router.get("/admin/mensajes", response_model=list[MensajeOut])
def listar_mensajes(db: DbSession, admin=_admin, sin_responder: bool = Query(False)):
    """Todos los mensajes de los clientes (lista minima, la bandeja completa es de la Iteracion 4)."""
    return service.todos_los_mensajes(db, sin_responder)


@router.post("/admin/mensajes/{id_mensaje}/respuesta", response_model=MensajeOut)
def responder_mensaje(id_mensaje: int, datos: RespuestaIn, db: DbSession, admin=_admin):
    """Responde un mensaje (5-1000 caracteres). Guarda el administrador que respondio. 409 si ya tiene respuesta."""
    return service.responder(db, id_mensaje, admin.id, datos.contenido)
