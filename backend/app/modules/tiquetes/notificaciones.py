"""
Correos de check-in, reubicacion y reintegro (Sprint 3). Siguen el mismo patron que `compras.notificaciones`:
el correo se guarda en la bandeja de salida (con reintentos) y el primer intento corre en segundo plano.
Un problema de SMTP nunca deshace el check-in, la reubicacion ni el reintegro.
"""
import logging

from fastapi import BackgroundTasks
from sqlalchemy.orm import Session

from app.core import email
from app.modules.compras.models import Pasabordo, Tiquete
from app.modules.compras.notificaciones import _texto_fecha
from app.modules.notificaciones import service as bandeja

logger = logging.getLogger("aerotiquetes.tiquetes.notificaciones")


def _ruta(t: Tiquete) -> str:
    return f"{t.vuelo.origen.nombre} → {t.vuelo.destino.nombre}"


def _nombre(t: Tiquete) -> str:
    return f"{t.viajero.nombres} {t.viajero.apellidos}"


def _destinatarios(t: Tiquete, *extra: str | None) -> list[str]:
    vistos: dict[str, str] = {}
    for correo in (t.viajero.correo, *extra):
        if correo:
            vistos.setdefault(correo.strip().lower(), correo.strip())
    return list(vistos.values())


def _programar(db: Session, tareas: BackgroundTasks, *, tipo: str, destinatarios: list[str], asunto: str, cuerpo: str, id_pasabordo: int | None = None) -> None:
    ids: list[int] = []
    try:
        for destinatario in destinatarios:
            ids.append(
                bandeja.encolar(
                    db, tipo=tipo, destinatario=destinatario, asunto=asunto, cuerpo_html=cuerpo, id_pasabordo=id_pasabordo
                )
            )
        if ids:
            db.commit()
    except Exception:
        db.rollback()
        logger.exception("No se pudo encolar el correo '%s'", tipo)
        ids = []
    for id_fila in ids:
        tareas.add_task(bandeja.procesar, id_fila)


def programar_pasabordo(db: Session, tareas: BackgroundTasks, t: Tiquete, pasabordo: Pasabordo, correo_cliente: str | None = None) -> None:
    """PDF adjunto al viajero (y al cliente que hizo el check-in, si su correo es distinto)."""
    asunto, cuerpo = email.armar_pasabordo(
        nombre=_nombre(t), codigo_pasabordo=pasabordo.codigo, codigo_reserva=t.codigo_reserva, vuelo=t.vuelo.codigo,
        ruta=_ruta(t), salida=_texto_fecha(t.vuelo.salida_utc), silla=t.numero_silla or "—",
    )
    _programar(
        db, tareas, tipo="pasabordo", destinatarios=_destinatarios(t, correo_cliente), asunto=asunto, cuerpo=cuerpo,
        id_pasabordo=pasabordo.id,
    )


def programar_reubicacion(db: Session, tareas: BackgroundTasks, t: Tiquete, vuelo_anterior: str, correo_cliente: str | None) -> None:
    asunto, cuerpo = email.armar_reubicacion(
        nombre=_nombre(t), codigo_reserva=t.codigo_reserva, vuelo_anterior=vuelo_anterior, vuelo_nuevo=t.vuelo.codigo,
        ruta=_ruta(t), salida=_texto_fecha(t.vuelo.salida_utc), silla=t.numero_silla or "—",
    )
    _programar(db, tareas, tipo="reubicacion", destinatarios=_destinatarios(t, correo_cliente), asunto=asunto, cuerpo=cuerpo)


def programar_reintegro(db: Session, tareas: BackgroundTasks, t: Tiquete, vuelo: str, monto: int, correo_cliente: str | None) -> None:
    asunto, cuerpo = email.armar_reintegro_vuelo(
        nombre=_nombre(t), codigo_reserva=t.codigo_reserva, vuelo=vuelo, ruta=_ruta(t), monto=monto
    )
    # El dinero va a la billetera del cliente que compro: a el se le avisa (y al viajero si es otra persona).
    _programar(db, tareas, tipo="reintegro", destinatarios=_destinatarios(t, correo_cliente), asunto=asunto, cuerpo=cuerpo)
