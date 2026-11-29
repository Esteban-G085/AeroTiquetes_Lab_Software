"""
Logica de Mensajeria (HU32, HU33; D9). El cliente publica mensajes y consulta los suyos con la respuesta; los
administradores ven todos los mensajes y responden. Una respuesta por mensaje (la gestion completa de
respuestas es de la Iteracion 4, HU41/HU42).
"""
from fastapi import status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.modules.mensajeria.schemas import MensajeOut, Persona, RespuestaOut
from app.modules.noticias.models import Mensaje, Respuesta
from app.modules.usuarios.models import Administrador, Usuario


def _nombre(usuario: Usuario | None, administrador: Administrador | None = None) -> str | None:
    if usuario is None:
        return None
    nombre = " ".join(filter(None, [usuario.nombres, usuario.apellidos]))
    if not nombre and administrador is not None:
        nombre = administrador.nombre_invitacion
    return nombre or usuario.usuario or "Usuario"


def _armar(db: Session, mensajes: list[Mensaje]) -> list[MensajeOut]:
    if not mensajes:
        return []
    ids = [m.id for m in mensajes]
    respuestas: dict[int, Respuesta] = {}
    for r in db.scalars(select(Respuesta).where(Respuesta.id_mensaje.in_(ids)).order_by(Respuesta.id)):
        respuestas.setdefault(r.id_mensaje, r)  # la primera es la oficial
    usuarios_ids = {m.id_cliente for m in mensajes} | {r.id_administrador for r in respuestas.values() if r.id_administrador}
    usuarios = {u.id: u for u in db.scalars(select(Usuario).where(Usuario.id.in_(usuarios_ids)))}
    admins = {a.id: a for a in db.scalars(select(Administrador).where(Administrador.id.in_(usuarios_ids)))}

    salida = []
    for m in mensajes:
        r = respuestas.get(m.id)
        respuesta = None
        if r is not None:
            nombre = _nombre(usuarios.get(r.id_administrador), admins.get(r.id_administrador)) if r.id_administrador else None
            respuesta = RespuestaOut(
                contenido=r.contenido, creada_en=r.creada_en, administrador=Persona(nombre=nombre) if nombre else None
            )
        salida.append(
            MensajeOut(
                id=m.id, asunto=m.asunto, contenido=m.contenido, creado_en=m.creado_en,
                autor=Persona(nombre=_nombre(usuarios.get(m.id_cliente)) or "Cliente"), respuesta=respuesta,
            )
        )
    return salida


def publicar(db: Session, id_cliente: int, asunto: str, contenido: str) -> MensajeOut:
    """HU32: el mensaje queda visible para todos los administradores."""
    mensaje = Mensaje(id_cliente=id_cliente, asunto=asunto, contenido=contenido)
    db.add(mensaje)
    db.commit()
    db.refresh(mensaje)
    return _armar(db, [mensaje])[0]


def mis_mensajes(db: Session, id_cliente: int) -> list[MensajeOut]:
    """HU33: solo los propios, el mas reciente primero, con su respuesta si existe."""
    mensajes = list(
        db.scalars(select(Mensaje).where(Mensaje.id_cliente == id_cliente).order_by(Mensaje.creado_en.desc(), Mensaje.id.desc()))
    )
    return _armar(db, mensajes)


def todos_los_mensajes(db: Session, sin_responder: bool = False) -> list[MensajeOut]:
    """Lista minima para administradores (D9): todos los mensajes, el mas reciente primero."""
    consulta = select(Mensaje).order_by(Mensaje.creado_en.desc(), Mensaje.id.desc())
    if sin_responder:
        consulta = consulta.where(~select(Respuesta.id).where(Respuesta.id_mensaje == Mensaje.id).exists())
    return _armar(db, list(db.scalars(consulta)))


def responder(db: Session, id_mensaje: int, id_administrador: int, contenido: str) -> MensajeOut:
    """D9: respuesta minima del administrador, guardada con su `id_administrador` (trazabilidad, RF15)."""
    mensaje = db.get(Mensaje, id_mensaje, with_for_update=True)  # serializa dos respuestas simultaneas
    if mensaje is None:
        raise AppError("El mensaje no existe.", status_code=status.HTTP_404_NOT_FOUND, code="mensaje_no_encontrado")
    ya = db.scalar(select(Respuesta.id).where(Respuesta.id_mensaje == id_mensaje))
    if ya is not None:
        db.rollback()
        raise AppError(
            "Este mensaje ya fue respondido por otro administrador.", status_code=status.HTTP_409_CONFLICT,
            code="mensaje_ya_respondido",
        )
    db.add(Respuesta(id_mensaje=id_mensaje, id_administrador=id_administrador, contenido=contenido))
    db.commit()
    return _armar(db, [db.get(Mensaje, id_mensaje)])[0]
