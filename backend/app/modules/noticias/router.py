"""
Noticias de vuelos y suscripcion (HU11, Sprint 2, B2-15).

* Publico: listar noticias vigentes y ver una.
* Cliente: ver, activar y cancelar su suscripcion.
* Publico (enlace del correo): cancelar la suscripcion con el token.

Contrato: `frontend/docs/CONTRATO_ADMIN_VUELOS_NOTICIAS.md`.
"""
from typing import Annotated, Literal
from fastapi import APIRouter, BackgroundTasks, Depends, File, Query, UploadFile, status

from app.core.deps import DbSession, require_roles
from app.core.errors import AppError
from app.modules.noticias import service
from app.modules.noticias.schemas import (
    CancelarPorToken,
    NoticiaCrear, NoticiaEditar, NoticiaGestionOut, PaginaNoticiasGestion,
    NoticiaOut,
    PaginaNoticias,
    SuscripcionCrear,
    SuscripcionOut,
)

router = APIRouter(tags=["Noticias"])

# Solo clientes (el modulo `noticias` se verifica en el frontend).
_SOLO_CLIENTE = Depends(require_roles("cliente"))


def _estado(sus, cliente_correo: str | None = None) -> SuscripcionOut:
    return SuscripcionOut(
        suscrito=sus is not None,
        correo=(sus.correo if sus is not None else cliente_correo),
    )


@router.get("/noticias", response_model=PaginaNoticias)
def listar_noticias(
    db: DbSession,
    pagina: int = Query(1, ge=1),
    tamano: int = Query(service.TAMANO_PAGINA, ge=1, le=service.TAMANO_MAXIMO),
):
    """Noticias vigentes (publico), la mas reciente primero.

    Una noticia se muestra mientras su vuelo siga `programado` con salida futura y no hayan pasado
    8 dias desde que se publico. `tamano` permite paginar (maximo 100).
    """
    total, noticias = service.listar_noticias(db, pagina, tamano)
    items = []
    for n in noticias:
        datos = service.noticia_a_schema(n, n.vuelo)
        items.append(NoticiaOut(**datos))
    return PaginaNoticias(total=total, pagina=pagina, tamano=tamano, items=items)


# Las rutas de /noticias/suscripcion van ANTES de /noticias/{id}, para que "suscripcion" no se lea como un id.
@router.get("/noticias/suscripcion", response_model=SuscripcionOut)
def mi_suscripcion(db: DbSession, cliente=_SOLO_CLIENTE):
    """Si el cliente autenticado esta suscrito a las noticias."""
    sus = service.estado_suscripcion(db, cliente.id)
    return _estado(sus, cliente.correo)


@router.put("/noticias/suscripcion", response_model=SuscripcionOut)
def suscribirme(payload: SuscripcionCrear, db: DbSession, cliente=_SOLO_CLIENTE):
    """Suscribe al cliente: recibira por correo cada noticia nueva. Si ya esta suscrito no cambia nada."""
    return _estado(service.suscribir(db, cliente.id, payload.correo), cliente.correo)


@router.delete("/noticias/suscripcion", status_code=status.HTTP_204_NO_CONTENT)
def cancelar_mi_suscripcion(db: DbSession, cliente=_SOLO_CLIENTE):
    """Cancela la suscripcion del cliente autenticado (si no estaba suscrito responde igual)."""
    service.cancelar_suscripcion(db, cliente.id)
    return None


@router.post("/noticias/suscripcion/cancelar", response_model=SuscripcionOut)
def cancelar_con_token(datos: CancelarPorToken, db: DbSession):
    """Cancela la suscripcion desde el enlace del correo, sin iniciar sesion (publico).

    El front abre `/cancelar-suscripcion?token=...` y llama a esta ruta. 404 `token_invalido` si el token no existe.
    """
    service.cancelar_por_token(db, datos.token)
    return SuscripcionOut(suscrito=False, correo=None)


@router.get("/noticias/{id}", response_model=NoticiaOut)
def consultar_noticia(id: int, db: DbSession):
    """Una noticia vigente (publico). 404 si no existe o ya no se muestra."""
    noticia = service.obtener_noticia(db, id)
    if noticia is None:
        raise AppError("La noticia no existe.", status_code=status.HTTP_404_NOT_FOUND, code="noticia_no_encontrada")
    datos = service.noticia_a_schema(noticia, noticia.vuelo)
    return NoticiaOut(**datos)


# --------------------------------------------------------------------------- administrador: crear noticia
@router.post(
    "/admin/noticias",
    response_model=NoticiaGestionOut,
    status_code=status.HTTP_201_CREATED,
)
def crear_noticia_admin(payload: NoticiaCrear, db: DbSession, background_tasks: BackgroundTasks, admin=Depends(require_roles("administrador"))):
    """Crea una noticia manualmente (solo administrador) y avisa a los suscriptores en segundo plano."""
    noticia = service.crear_noticia_manual(
        db,
        id_vuelo=payload.id_vuelo,
        tipo=payload.tipo,
        titulo=payload.titulo,
        contenido=payload.contenido,
        imagen_url=payload.imagen_url,
        vigente_hasta=payload.vigente_hasta,
        id_administrador=admin.id,
    )
    db.commit()
    db.refresh(noticia)
    background_tasks.add_task(service.notificar_suscriptores_de_noticia, noticia.id)
    return service.gestion_schema(noticia)


@router.delete(
    "/admin/noticias/{id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def eliminar_noticia_admin(id: int, db: DbSession, admin=Depends(require_roles("administrador"))):
    """Borrado logico de una noticia (HU11, solo administrador).

    La noticia deja de aparecer en la lista, el detalle y los correos a
    suscriptores, pero la fila se conserva para que no se vuelva a publicar
    sola la noticia asociada a un vuelo. 404 si el id no existe; 204 si ya
    estaba eliminada (idempotente).
    """
    if not service.eliminar_noticia(db, id, admin.id):
        raise AppError("La noticia no existe.", status_code=status.HTTP_404_NOT_FOUND, code="noticia_no_encontrada")
    return None


@router.get("/admin/noticias", response_model=PaginaNoticiasGestion)
def listar_admin(db: DbSession, admin=Depends(require_roles("administrador")), pagina: int=Query(1,ge=1), tamano: int=Query(50,ge=1,le=100), estado: Literal["todos","vigente","vencida","eliminada"]="todos", q: str=Query("",max_length=200)):
    return service.listar_admin(db,pagina,tamano,estado,q.strip())

@router.put("/admin/noticias/{id}", response_model=NoticiaGestionOut)
def editar_admin(id: int, datos: NoticiaEditar, db: DbSession, admin=Depends(require_roles("administrador"))):
    return service.editar_noticia(db,id,datos,admin.id)


def _contenido_imagen(imagen: UploadFile) -> bytes:
    contenido = imagen.file.read()
    imagen.file.seek(0)
    return contenido


def _noticia_no_encontrada() -> AppError:
    return AppError(
        "La noticia no existe.",
        status_code=status.HTTP_404_NOT_FOUND,
        code="noticia_no_encontrada",
    )


@router.post("/admin/noticias/{id}/imagen", response_model=NoticiaGestionOut)
def subir_imagen_admin(
    id: int,
    imagen: Annotated[UploadFile, File()],
    db: DbSession,
    admin=Depends(require_roles("administrador")),
):
    """Sube o reemplaza la imagen de una noticia (multipart, campo `imagen`).

    Acepta JPG/PNG de hasta 2 MB. La imagen anterior se reemplaza y se borra
    best-effort del almacenamiento.
    """
    noticia = service.noticia_editable(db, id)
    if noticia is None:
        raise _noticia_no_encontrada()
    service.guardar_imagen_noticia(db, noticia, _contenido_imagen(imagen), id_administrador=admin.id)
    return service.gestion_schema(noticia)


@router.delete("/admin/noticias/{id}/imagen", status_code=status.HTTP_204_NO_CONTENT)
def eliminar_imagen_admin(id: int, db: DbSession, admin=Depends(require_roles("administrador"))):
    """Quita la imagen de una noticia (idempotente: 204 aunque no tuviera)."""
    noticia = service.noticia_editable(db, id)
    if noticia is None:
        raise _noticia_no_encontrada()
    service.quitar_imagen_noticia(db, noticia, id_administrador=admin.id)
    return None


@router.post("/admin/vuelos/{id}/noticia/imagen", response_model=NoticiaGestionOut)
def subir_imagen_de_vuelo(
    id: int,
    imagen: Annotated[UploadFile, File()],
    db: DbSession,
    admin=Depends(require_roles("administrador")),
):
    """Sube o reemplaza la imagen de la noticia automatica de un vuelo.

    La noticia se crea al programar el vuelo; esta ruta evita que el front tenga
    que conocer su id despues de `POST /admin/vuelos`.
    """
    noticia = service.noticia_de_vuelo(db, id)
    if noticia is None:
        raise AppError(
            "El vuelo no tiene una noticia asociada.",
            status_code=status.HTTP_404_NOT_FOUND,
            code="noticia_no_encontrada",
        )
    service.guardar_imagen_noticia(db, noticia, _contenido_imagen(imagen), id_administrador=admin.id)
    return service.gestion_schema(noticia)
