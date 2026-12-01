"""
Lógica de Mensajería (HU32, HU33). `mensaje` es el hilo y `mensaje_entrada` cada intervención;
el cliente y el administrador pueden escribir varias veces hasta que el administrador cierra el chat.
`respuesta` y `MensajeOut.respuesta` se mantienen como contrato heredado.
"""
from datetime import datetime, timezone

from fastapi import status
from sqlalchemy import select, func, or_, and_, case
from sqlalchemy.orm import Session, aliased

from app.core.errors import AppError
from app.modules.mensajeria.schemas import (
    ConversacionOut,
    EntradaOut,
    EstadoChat,
    LadoEntrada,
    MensajeOut,
    MotivoChat,
    Persona,
    RespuestaOut,
)
from app.modules.noticias.models import Mensaje, MensajeEntrada, Respuesta
from app.modules.usuarios.models import Administrador, Usuario


def _nombre(usuario: Usuario | None, administrador: Administrador | None = None) -> str | None:
    if usuario is None:
        return None
    nombre = " ".join(filter(None, [usuario.nombres, usuario.apellidos]))
    if not nombre and administrador is not None:
        nombre = administrador.nombre_invitacion
    return nombre or usuario.usuario or "Usuario"


def _personas(db: Session, ids: set[int]) -> tuple[dict[int, Usuario], dict[int, Administrador]]:
    if not ids:
        return {}, {}
    usuarios = {u.id: u for u in db.scalars(select(Usuario).where(Usuario.id.in_(ids)))}
    admins = {a.id: a for a in db.scalars(select(Administrador).where(Administrador.id.in_(ids)))}
    return usuarios, admins


def _nombre_de(usuarios: dict[int, Usuario], admins: dict[int, Administrador], id_usuario: int | None) -> str | None:
    if id_usuario is None:
        return None
    return _nombre(usuarios.get(id_usuario), admins.get(id_usuario))


def _entradas_de(db: Session, ids: list[int]) -> dict[int, list[MensajeEntrada]]:
    if not ids:
        return {}
    filas = list(
        db.scalars(
            select(MensajeEntrada)
            .where(MensajeEntrada.id_mensaje.in_(ids))
            .order_by(MensajeEntrada.creado_en, MensajeEntrada.id)
        )
    )
    salida: dict[int, list[MensajeEntrada]] = {}
    for entrada in filas:
        salida.setdefault(entrada.id_mensaje, []).append(entrada)
    return salida


def _salida_entradas(
    entradas: list[MensajeEntrada], usuarios: dict[int, Usuario], admins: dict[int, Administrador]
) -> list[EntradaOut]:
    salida = []
    for e in entradas:
        nombre = _nombre_de(usuarios, admins, e.id_administrador) if e.lado == LadoEntrada.ADMINISTRADOR else None
        salida.append(
            EntradaOut(
                id=e.id, lado=e.lado, contenido=e.contenido, creado_en=e.creado_en,
                administrador=Persona(nombre=nombre) if nombre else None,
            )
        )
    return salida


def _resumen_entradas(db: Session, ids: list[int]):
    e = MensajeEntrada
    orden = (e.creado_en, e.id)
    ventana = select(
        e,
        func.count(e.id).over(partition_by=e.id_mensaje).label("total"),
        func.row_number().over(partition_by=e.id_mensaje,
                               order_by=(e.creado_en.desc(), e.id.desc())).label("ultima"),
        func.row_number().over(partition_by=e.id_mensaje,
                               order_by=(case((e.lado == LadoEntrada.ADMINISTRADOR, 0), else_=1),
                                         *orden)).label("primera_admin"),
    ).where(e.id_mensaje.in_(ids)).subquery()
    entrada = aliased(e, ventana)
    filas = db.execute(select(entrada, ventana.c.total).where(
        or_(ventana.c.ultima == 1,
            and_(ventana.c.primera_admin == 1, entrada.lado == LadoEntrada.ADMINISTRADOR))
    ).order_by(entrada.creado_en, entrada.id))
    por_mensaje, totales = {}, {}
    for fila, total in filas:
        por_mensaje.setdefault(fila.id_mensaje, []).append(fila)
        totales[fila.id_mensaje] = total
    return por_mensaje, totales


def _armar(db: Session, mensajes: list[Mensaje]) -> list[MensajeOut]:
    """Vista heredada de cada hilo: conserva `respuesta` y añade datos del chat."""
    if not mensajes:
        return []
    ids = [m.id for m in mensajes]
    por_mensaje, totales = _resumen_entradas(db, ids)
    ids_personas = {m.id_cliente for m in mensajes}
    for filas in por_mensaje.values():
        ids_personas.update(e.id_administrador for e in filas if e.id_administrador)
    usuarios, admins = _personas(db, ids_personas)

    # Mensajes creados antes de la migración 023 que aún no tengan entradas migradas.
    legado: dict[int, Respuesta] = {}
    for r in db.scalars(select(Respuesta).where(Respuesta.id_mensaje.in_(ids)).order_by(Respuesta.id)):
        legado.setdefault(r.id_mensaje, r)
        if r.id_administrador:
            ids_personas.add(r.id_administrador)
    if ids_personas - usuarios.keys() - admins.keys():
        usuarios, admins = _personas(db, ids_personas)

    salida = []
    for m in mensajes:
        entradas = por_mensaje.get(m.id, [])
        outs = _salida_entradas(entradas, usuarios, admins)
        entrada_admin = next((o for o in outs if o.lado == LadoEntrada.ADMINISTRADOR), None)
        primera_admin = (
            RespuestaOut(
                contenido=entrada_admin.contenido, creada_en=entrada_admin.creado_en,
                administrador=entrada_admin.administrador,
            )
            if entrada_admin is not None else None
        )
        if primera_admin is None and m.id in legado:
            r = legado[m.id]
            nombre = _nombre_de(usuarios, admins, r.id_administrador)
            primera_admin = RespuestaOut(
                contenido=r.contenido, creada_en=r.creada_en,
                administrador=Persona(nombre=nombre) if nombre else None,
            )
        salida.append(
            MensajeOut(
                id=m.id, motivo=m.motivo, asunto=m.asunto, contenido=m.contenido, creado_en=m.creado_en,
                autor=Persona(nombre=_nombre(usuarios.get(m.id_cliente)) or "Cliente"),
                respuesta=primera_admin, estado=m.estado, cerrado_en=m.cerrado_en,
                ultima_entrada=outs[-1] if outs else None, total_entradas=totales.get(m.id, 0),
                sin_respuesta_admin=primera_admin is None,
            )
        )
    return salida


def publicar(db: Session, id_cliente: int, asunto: str, contenido: str, motivo: MotivoChat = MotivoChat.OTRO) -> MensajeOut:
    """HU32: abre un hilo visible para todos los administradores, con la primera entrada del cliente."""
    mensaje = Mensaje(id_cliente=id_cliente, motivo=motivo, asunto=asunto, contenido=contenido, estado=EstadoChat.ABIERTO)
    db.add(mensaje)
    db.flush()
    db.add(MensajeEntrada(id_mensaje=mensaje.id, lado=LadoEntrada.CLIENTE, contenido=contenido))
    db.commit()
    db.refresh(mensaje)
    return _armar(db, [mensaje])[0]


def _filtrar(consulta, motivo: MotivoChat | None, estado: EstadoChat | None):
    if motivo is not None:
        consulta = consulta.where(Mensaje.motivo == motivo)
    if estado is not None:
        consulta = consulta.where(Mensaje.estado == estado)
    return consulta


def mis_mensajes(
    db: Session, id_cliente: int, motivo: MotivoChat | None = None, estado: EstadoChat | None = None
) -> list[MensajeOut]:
    consulta = _filtrar(select(Mensaje).where(Mensaje.id_cliente == id_cliente), motivo, estado)
    consulta = consulta.order_by(Mensaje.creado_en.desc(), Mensaje.id.desc())
    return _armar(db, list(db.scalars(consulta)))


def _sin_respuesta_admin():
    return and_(
        ~select(MensajeEntrada.id).where(MensajeEntrada.id_mensaje == Mensaje.id,
                                         MensajeEntrada.lado == LadoEntrada.ADMINISTRADOR).exists(),
        ~select(Respuesta.id).where(Respuesta.id_mensaje == Mensaje.id).exists(),
    )


def _consulta_bandeja(sin_responder=False, motivo=None, estado=None, q=None):
    consulta = _filtrar(select(Mensaje), motivo, estado)
    if sin_responder:
        consulta = consulta.where(_sin_respuesta_admin())
    q = q.strip() if q else None
    if q:
        consulta = consulta.where(or_(Mensaje.asunto.icontains(q, autoescape=True),
                                      Mensaje.contenido.icontains(q, autoescape=True)))
    return consulta


def todos_los_mensajes(db, sin_responder=False, motivo=None, estado=None, q=None, pagina=None, tamano=None):
    consulta = _consulta_bandeja(sin_responder,motivo,estado,q)
    orden = consulta.order_by(Mensaje.creado_en.desc(),Mensaje.id.desc())
    if pagina is None and tamano is None:
        return _armar(db,list(db.scalars(orden)))
    pagina,tamano = pagina or 1,tamano or 50
    total = db.scalar(select(func.count()).select_from(consulta.subquery())) or 0
    return dict(total=total,pagina=pagina,tamano=tamano,items=_armar(db,list(db.scalars(orden.offset((pagina-1)*tamano).limit(tamano)))))


def estadisticas(db: Session):
    # Una única instantánea SQL, incluyendo respuestas del contrato antiguo.
    total, abiertos, cerrados, sin = db.execute(select(
        func.count(Mensaje.id),
        func.count(case((Mensaje.estado == EstadoChat.ABIERTO, 1))),
        func.count(case((Mensaje.estado == EstadoChat.CERRADO, 1))),
        func.count(case((_sin_respuesta_admin(), 1))),
    ).select_from(Mensaje)).one()
    return dict(total=total, abiertos=abiertos, cerrados=cerrados,
                sin_responder=sin, respondidos=total-sin)


def conversacion(db: Session, id_mensaje: int, id_cliente: int | None = None) -> ConversacionOut:
    """Hilo completo. Si lo pide un cliente, solo puede ver el suyo."""
    mensaje = db.get(Mensaje, id_mensaje)
    if mensaje is None or (id_cliente is not None and mensaje.id_cliente != id_cliente):
        raise AppError("El chat no existe.", status_code=status.HTTP_404_NOT_FOUND, code="mensaje_no_encontrado")
    filas = _entradas_de(db, [mensaje.id]).get(mensaje.id, [])
    ids = {mensaje.id_cliente, mensaje.cerrado_por}
    ids.update(e.id_administrador for e in filas if e.id_administrador)
    usuarios, admins = _personas(db, ids - {None})
    if filas:
        entradas = _salida_entradas(filas, usuarios, admins)
    else:
        # Mensajes anteriores al chat: el contenido vive solo en `mensaje`.
        entradas = [EntradaOut(
            id=0, lado=LadoEntrada.CLIENTE, contenido=mensaje.contenido, creado_en=mensaje.creado_en, administrador=None,
        )]
    return ConversacionOut(
        id=mensaje.id, motivo=mensaje.motivo, asunto=mensaje.asunto, estado=mensaje.estado,
        creado_en=mensaje.creado_en, cerrado_en=mensaje.cerrado_en,
        autor=Persona(nombre=_nombre(usuarios.get(mensaje.id_cliente)) or "Cliente"),
        cerrado_por=(
            Persona(nombre=nombre) if (nombre := _nombre_de(usuarios, admins, mensaje.cerrado_por)) else None
        ),
        entradas=entradas,
    )


def _agregar(db: Session, mensaje: Mensaje, lado: LadoEntrada, id_actor: int, contenido: str) -> None:
    if mensaje.estado == EstadoChat.CERRADO:
        raise AppError("Este chat está cerrado.", status_code=status.HTTP_409_CONFLICT, code="chat_cerrado")
    db.add(
        MensajeEntrada(
            id_mensaje=mensaje.id, lado=lado, contenido=contenido,
            id_administrador=id_actor if lado == LadoEntrada.ADMINISTRADOR else None,
        )
    )
    db.commit()


def agregar_entrada_cliente(db: Session, id_mensaje: int, id_cliente: int, contenido: str) -> ConversacionOut:
    mensaje = db.get(Mensaje, id_mensaje, with_for_update=True)
    if mensaje is None or mensaje.id_cliente != id_cliente:
        raise AppError("El chat no existe.", status_code=status.HTTP_404_NOT_FOUND, code="mensaje_no_encontrado")
    _agregar(db, mensaje, LadoEntrada.CLIENTE, id_cliente, contenido)
    return conversacion(db, id_mensaje)


def agregar_entrada_admin(db: Session, id_mensaje: int, id_admin: int, contenido: str) -> ConversacionOut:
    mensaje = db.get(Mensaje, id_mensaje, with_for_update=True)
    if mensaje is None:
        raise AppError("El chat no existe.", status_code=status.HTTP_404_NOT_FOUND, code="mensaje_no_encontrado")
    _agregar(db, mensaje, LadoEntrada.ADMINISTRADOR, id_admin, contenido)
    return conversacion(db, id_mensaje)


def responder(db: Session, id_mensaje: int, id_administrador: int, contenido: str) -> MensajeOut:
    """Contrato heredado: una sola respuesta; las nuevas entradas van por `/entradas`."""
    mensaje = db.get(Mensaje, id_mensaje, with_for_update=True)
    if mensaje is None:
        raise AppError("El mensaje no existe.", status_code=status.HTTP_404_NOT_FOUND, code="mensaje_no_encontrado")
    ya = db.scalar(
        select(MensajeEntrada.id).where(
            MensajeEntrada.id_mensaje == id_mensaje, MensajeEntrada.lado == LadoEntrada.ADMINISTRADOR
        )
    ) or db.scalar(select(Respuesta.id).where(Respuesta.id_mensaje == id_mensaje))
    if ya is not None:
        db.rollback()
        raise AppError(
            "Este mensaje ya fue respondido por otro administrador.", status_code=status.HTTP_409_CONFLICT,
            code="mensaje_ya_respondido",
        )
    _agregar(db, mensaje, LadoEntrada.ADMINISTRADOR, id_administrador, contenido)
    return _armar(db, [db.get(Mensaje, id_mensaje)])[0]


def cerrar(db: Session, id_mensaje: int, id_admin: int) -> ConversacionOut:
    """El administrador cierra el chat en cualquier momento; queda en solo lectura sin reabrir."""
    mensaje = db.get(Mensaje, id_mensaje, with_for_update=True)
    if mensaje is None:
        raise AppError("El chat no existe.", status_code=status.HTTP_404_NOT_FOUND, code="mensaje_no_encontrado")
    if mensaje.estado == EstadoChat.CERRADO:
        raise AppError("Este chat ya está cerrado.", status_code=status.HTTP_409_CONFLICT, code="chat_ya_cerrado")
    mensaje.estado = EstadoChat.CERRADO
    mensaje.cerrado_en = datetime.now(timezone.utc)
    mensaje.cerrado_por = id_admin
    db.commit()
    return conversacion(db, id_mensaje)
