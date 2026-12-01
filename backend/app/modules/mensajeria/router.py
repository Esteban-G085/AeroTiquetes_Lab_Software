"""
Mensajería (HU32, HU33). Chat de soporte asíncrono con motivos predefinidos.

    POST /mensajes                          cliente abre un chat                         HU32
    GET  /mensajes/mios                     cliente: sus chats (filtrables)              HU33
    GET  /mensajes/{id}                     cliente (dueño) o admin: hilo completo
    POST /mensajes/{id}/entradas            cliente añade una entrada                    HU32
    GET  /admin/mensajes                    admin: bandeja (filtrable)                   D9
    POST /admin/mensajes/{id}/entradas      admin responde (varias veces)                D9 / HU33
    POST /admin/mensajes/{id}/cerrar        admin cierra el chat en cualquier momento
    POST /admin/mensajes/{id}/respuesta     alias heredado (una sola respuesta)
"""
from fastapi import APIRouter, Depends, Query, status

from app.core.deps import DbSession, require_roles
from app.modules.mensajeria import service
from app.modules.mensajeria.schemas import (
    ConversacionOut, PaginaMensajes, BandejaStats,
    EntradaIn,
    EstadoChat,
    MensajeIn,
    MensajeOut,
    MotivoChat,
    RespuestaIn,
)

router = APIRouter(tags=["Mensajeria"])

_cliente = Depends(require_roles("cliente"))
_admin = Depends(require_roles("administrador"))
_lector = Depends(require_roles("cliente", "administrador"))


@router.post("/mensajes", response_model=MensajeOut, status_code=status.HTTP_201_CREATED)
def publicar_mensaje(datos: MensajeIn, db: DbSession, cliente=_cliente):
    """Abre un chat con motivo, asunto y contenido (10-1000). Visible para todos los administradores."""
    return service.publicar(db, cliente.id, datos.asunto, datos.contenido, datos.motivo)


@router.get("/mensajes/mios", response_model=list[MensajeOut])
def mis_mensajes(
    db: DbSession, cliente=_cliente,
    motivo: MotivoChat | None = None, estado: EstadoChat | None = None,
):
    """Solo los propios, con motivo/estado/última entrada. Se puede filtrar por motivo y estado."""
    return service.mis_mensajes(db, cliente.id, motivo, estado)


@router.get("/mensajes/{id_mensaje}", response_model=ConversacionOut)
def ver_chat(id_mensaje: int, db: DbSession, usuario=_lector):
    """Hilo completo: el cliente solo el suyo (404 si es ajeno) y cualquier administrador puede abrirlo."""
    id_cliente = usuario.id if getattr(usuario.rol, "value", usuario.rol) == "cliente" else None
    return service.conversacion(db, id_mensaje, id_cliente)


@router.post("/mensajes/{id_mensaje}/entradas", response_model=ConversacionOut, status_code=status.HTTP_201_CREATED)
def escribir_cliente(id_mensaje: int, datos: EntradaIn, db: DbSession, cliente=_cliente):
    """El cliente añade una entrada al chat abierto; 409 `chat_cerrado` si ya está cerrado."""
    return service.agregar_entrada_cliente(db, id_mensaje, cliente.id, datos.contenido)


@router.get("/admin/mensajes", response_model=list[MensajeOut] | PaginaMensajes)
def listar_mensajes(
    db: DbSession, admin=_admin, sin_responder: bool | None = Query(None),
    q: str | None = Query(None,max_length=200), pagina: int | None = Query(None,ge=1), tamano: int | None = Query(None,ge=1,le=100),
    motivo: MotivoChat | None = None, estado: EstadoChat | None = None,
):
    """Sin paginación: lista heredada. Con pagina/tamano: objeto paginado, sin responder por defecto.

    Para mostrar todos los mensajes en la vista paginada, enviar sin_responder=false explícitamente.
    Las estadísticas son globales; la búsqueda incluye asunto y contenido inicial.
    """
    paginado = pagina is not None or tamano is not None
    filtro = sin_responder if sin_responder is not None else paginado
    return service.todos_los_mensajes(db, filtro, motivo, estado, q, pagina, tamano)


@router.post("/admin/mensajes/{id_mensaje}/entradas", response_model=ConversacionOut, status_code=status.HTTP_201_CREATED)
def escribir_admin(id_mensaje: int, datos: EntradaIn, db: DbSession, admin=_admin):
    """El administrador puede responder varias veces mientras el chat siga abierto."""
    return service.agregar_entrada_admin(db, id_mensaje, admin.id, datos.contenido)


@router.post("/admin/mensajes/{id_mensaje}/cerrar", response_model=ConversacionOut)
def cerrar_chat(id_mensaje: int, db: DbSession, admin=_admin):
    """Cierra el chat en cualquier momento: queda en solo lectura y no se puede reabrir."""
    return service.cerrar(db, id_mensaje, admin.id)


@router.post("/admin/mensajes/{id_mensaje}/respuesta", response_model=MensajeOut)
def responder_mensaje(id_mensaje: int, datos: RespuestaIn, db: DbSession, admin=_admin):
    """Alias heredado: una sola respuesta por mensaje (5-1000 caracteres)."""
    return service.responder(db, id_mensaje, admin.id, datos.contenido)


@router.get("/admin/mensajes/estadisticas",response_model=BandejaStats)
def estadisticas(db:DbSession,admin=_admin):
    return service.estadisticas(db)
