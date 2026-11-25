"""Servicio de promociones HU25. Las escrituras son transaccionales."""
from datetime import datetime, timezone
from sqlalchemy import select, update
from sqlalchemy.orm import Session, lazyload
from app.core.errors import AppError
from app.modules.vuelos.models import Vuelo, EstadoVuelo, Promocion


def _bloquear_vuelo(db: Session, id_vuelo: int) -> Vuelo:
    vuelo = db.scalar(select(Vuelo).options(lazyload('*')).where(
        Vuelo.id == id_vuelo).with_for_update(of=Vuelo).execution_options(populate_existing=True))
    if vuelo is None:
        raise AppError('El vuelo no existe.', status_code=404, code='vuelo_no_encontrado')
    return vuelo


def aplicar_promocion(db: Session, id_vuelo: int, id_administrador: int,
                      porcentaje: int, *, ahora: datetime | None = None) -> Promocion:
    if type(porcentaje) is not int or not 1 <= porcentaje <= 100:
        raise AppError('Porcentaje inválido.', status_code=422, code='validacion',
                       fields={'porcentaje': 'Debe ser un entero entre 1 y 100.'})
    try:
        vuelo = _bloquear_vuelo(db, id_vuelo)
        instante = ahora or datetime.now(timezone.utc)
        if vuelo.estado != EstadoVuelo.PROGRAMADO or vuelo.salida_utc <= instante:
            raise AppError('Solo se permiten promociones en vuelos programados futuros.',
                           status_code=409, code='vuelo_no_promocionable')
        db.execute(update(Promocion).where(Promocion.id_vuelo == id_vuelo,
                   Promocion.activa.is_(True)).values(activa=False))
        promocion = Promocion(id_vuelo=id_vuelo, id_administrador=id_administrador,
                              porcentaje=porcentaje, creada_en=instante, activa=True)
        db.add(promocion)
        db.flush()
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(promocion)
    return promocion


def desactivar_promocion(db: Session, id_vuelo: int) -> bool:
    """Retiro idempotente: False si ya no había una promoción activa."""
    try:
        _bloquear_vuelo(db, id_vuelo)
        resultado = db.execute(update(Promocion).where(Promocion.id_vuelo == id_vuelo,
                               Promocion.activa.is_(True)).values(activa=False))
        cambio = bool(resultado.rowcount)
        db.commit()
        return cambio
    except Exception:
        db.rollback()
        raise


def promocion_vigente(db: Session, vuelo: Vuelo, *, ahora: datetime | None = None) -> Promocion | None:
    instante = ahora or datetime.now(timezone.utc)
    if vuelo.estado != EstadoVuelo.PROGRAMADO or vuelo.salida_utc <= instante:
        return None
    return db.scalar(select(Promocion).where(Promocion.id_vuelo == vuelo.id,
                                             Promocion.activa.is_(True)))


def calcular_precio(base: int, porcentaje: int = 0) -> int:
    """COP enteros, redondeo al peso más cercano (mitades hacia arriba)."""
    return (base * (100 - porcentaje) + 50) // 100


def precio_efectivo(db: Session, vuelo: Vuelo, clase: str = 'economica', *,
                    ahora: datetime | None = None) -> int:
    if clase not in ('economica', 'primera'):
        raise ValueError('Clase de vuelo inválida')
    base = vuelo.costo_primera if clase == 'primera' else vuelo.costo
    promocion = promocion_vigente(db, vuelo, ahora=ahora)
    return calcular_precio(base, promocion.porcentaje if promocion else 0)
