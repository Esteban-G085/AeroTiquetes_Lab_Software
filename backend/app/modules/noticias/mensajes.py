"""Mensajería cliente → administradores (HU32/HU33, B2-20).

La tabla `mensaje`/`respuesta` ya existe desde la migración `007_noticias`; aquí solo
se agregan los esquemas y servicios HTTP. La bandeja completa del administrador
(HU41) queda para la Iteración 4.
"""
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select

from app.core.errors import AppError
from app.modules.noticias.models import Mensaje, Respuesta
from app.modules.usuarios.models import Usuario


class RespuestaIn(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    contenido: str = Field(min_length=1, max_length=5000)


class MensajeIn(RespuestaIn):
    asunto: str = Field(min_length=1, max_length=150)


class RespuestaOut(BaseModel):
    id: int
    contenido: str
    creada_en: datetime
    id_administrador: int | None
    administrador: str | None


class MensajeOut(BaseModel):
    id: int
    asunto: str
    contenido: str
    creado_en: datetime
    respuestas: list[RespuestaOut]
    estado: str


class MensajeAdminOut(MensajeOut):
    """Bandeja mínima del administrador (la completa es HU41, Iteración 4)."""
    id_cliente: int
    cliente: str | None


def respuesta_out(db, respuesta: Respuesta) -> RespuestaOut:
    usuario = db.get(Usuario, respuesta.id_administrador) if respuesta.id_administrador else None
    nombre = " ".join(x for x in (usuario.nombres, usuario.apellidos) if x) if usuario else None
    return RespuestaOut(
        id=respuesta.id,
        contenido=respuesta.contenido,
        creada_en=respuesta.creada_en,
        id_administrador=respuesta.id_administrador,
        administrador=nombre,
    )


def mensaje_out(db, mensaje: Mensaje) -> MensajeOut:
    respuestas = [
        respuesta_out(db, r)
        for r in db.scalars(
            select(Respuesta)
            .where(Respuesta.id_mensaje == mensaje.id)
            .order_by(Respuesta.creada_en, Respuesta.id)
        )
    ]
    return MensajeOut(
        id=mensaje.id,
        asunto=mensaje.asunto,
        contenido=mensaje.contenido,
        creado_en=mensaje.creado_en,
        respuestas=respuestas,
        estado="respondido" if respuestas else "sin_respuesta",
    )


def publicar(db, id_cliente: int, datos: MensajeIn) -> MensajeOut:
    mensaje = Mensaje(id_cliente=id_cliente, **datos.model_dump())
    db.add(mensaje)
    db.commit()
    db.refresh(mensaje)
    return mensaje_out(db, mensaje)


def listar(db, id_cliente: int) -> list[MensajeOut]:
    mensajes = db.scalars(
        select(Mensaje)
        .where(Mensaje.id_cliente == id_cliente)
        .order_by(Mensaje.creado_en.desc(), Mensaje.id.desc())
    )
    return [mensaje_out(db, m) for m in mensajes]


def mensaje_admin_out(db, mensaje: Mensaje) -> MensajeAdminOut:
    usuario = db.get(Usuario, mensaje.id_cliente)
    nombre = None
    if usuario:
        nombre = " ".join(x for x in (usuario.nombres, usuario.apellidos) if x) or usuario.usuario
    return MensajeAdminOut(
        **mensaje_out(db, mensaje).model_dump(),
        id_cliente=mensaje.id_cliente,
        cliente=nombre,
    )


def listar_todos(db) -> list[MensajeAdminOut]:
    mensajes = db.scalars(
        select(Mensaje).order_by(Mensaje.creado_en.desc(), Mensaje.id.desc())
    )
    return [mensaje_admin_out(db, m) for m in mensajes]


def responder(db, id_mensaje: int, id_admin: int, datos: RespuestaIn) -> RespuestaOut:
    if db.get(Mensaje, id_mensaje) is None:
        raise AppError("Mensaje inexistente.", status_code=404, code="mensaje_no_encontrado")
    respuesta = Respuesta(
        id_mensaje=id_mensaje,
        id_administrador=id_admin,
        contenido=datos.contenido,
    )
    db.add(respuesta)
    db.commit()
    db.refresh(respuesta)
    return respuesta_out(db, respuesta)
