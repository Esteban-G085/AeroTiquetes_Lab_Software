"""
Logica de tiquetes del Sprint 3 (B1-19 a B1-24; HU27, HU28, HU34-HU38).

* Consulta de un tiquete y mapa de sillas (HU36, HU37).
* Cambio de silla: UNA vez, solo antes del check-in (D3, D4).
* Check-in con sesion y check-in rapido (HU34, HU35, HU38): ventana desde 24 h hasta 1 h antes de la salida.
  El check-in no es un estado nuevo (D2): se sabe por `tiquete.checkin_en`.
* Decision por tiquete de un vuelo cancelado: reubicar o reintegrar (HU27, HU28), una sola vez.

Concurrencia: cada cambio importante es un `UPDATE ... WHERE` atomico (la silla solo se toma si sigue
`DISPONIBLE`, el check-in solo si `checkin_en IS NULL`, el cambio solo si `cambios_silla = 0`, la decision
solo si sigue `pendiente`), y la base de datos tiene restricciones unicas (silla por vuelo, un pasabordo
vigente por tiquete). Asi dos peticiones simultaneas no duplican sillas, cambios, pasabordos ni reintegros.
Todo error de negocio hace `rollback` de lo escrito: nada queda a medias.
"""
import logging
import random
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

from fastapi import status
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.modules.compras import service as compras
from app.modules.compras.models import (
    ESTADOS_ACTIVOS,
    ClaseTiquete,
    DecisionCancelacion,
    EstadoTiquete,
    Pasabordo,
    Tiquete,
)
from app.modules.financiero import service as financiero
from app.modules.financiero.models import TipoMovimiento
from app.modules.tiquetes import pdf
from app.modules.vuelos.models import Asiento, ClaseAsiento, EstadoAsiento, EstadoVuelo, Vuelo

logger = logging.getLogger("aerotiquetes.tiquetes")

CHECKIN_ABRE_ANTES = timedelta(hours=24)
CHECKIN_CIERRA_ANTES = timedelta(hours=1)
MAX_CAMBIOS_SILLA = 1

_BOGOTA = ZoneInfo("America/Bogota")
_azar = random.SystemRandom()
_ALFABETO = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
CARPETA_PASABORDOS = Path(__file__).resolve().parents[3] / "storage" / "pasabordos"


def _ahora() -> datetime:
    return datetime.now(timezone.utc)


def _error(mensaje: str, codigo: str, http: int = status.HTTP_409_CONFLICT, fields: dict | None = None) -> AppError:
    return AppError(mensaje, status_code=http, code=codigo, fields=fields)


def _texto_fecha(fecha: datetime) -> str:
    return fecha.astimezone(_BOGOTA).strftime("%d/%m/%Y %H:%M")


# =========================================================================
# Consulta (HU36)
# =========================================================================

def tiquete_del_cliente(db: Session, id_cliente: int, id_tiquete: int) -> Tiquete:
    """El tiquete si es del cliente; 404 si no existe o es de otro (no se revela cual de los dos)."""
    t = db.get(Tiquete, id_tiquete)
    if t is None or t.id_cliente != id_cliente:
        raise _error("No encontramos este tiquete.", "tiquete_no_encontrado", status.HTTP_404_NOT_FOUND)
    return t


def _tiquete_o_404(db: Session, id_tiquete: int) -> Tiquete:
    t = db.get(Tiquete, id_tiquete)
    if t is None:
        raise _error("El tiquete no existe.", "tiquete_no_encontrado", status.HTTP_404_NOT_FOUND)
    return t


# =========================================================================
# Mapa de sillas (HU37)
# =========================================================================

def _filas_con_espacio_extra(filas_primera: set[int], filas_economica: set[int]) -> set[int]:
    """Espacio extra para piernas (D5, atributo visual calculado): toda primera, la primera fila de
    economica y las filas de salida de emergencia (10.a y 22.a fila de economica)."""
    extra = set(filas_primera)
    if filas_economica:
        inicio = min(filas_economica)
        extra |= {f for f in (inicio, inicio + 9, inicio + 21) if f in filas_economica}
    return extra


def mapa_asientos(db: Session, t: Tiquete) -> list[dict]:
    """Todos los asientos del vuelo del tiquete (150 nacional / 250 internacional) con su estado visual."""
    filas = db.execute(
        select(
            Asiento.id, Asiento.numero, Asiento.fila, Asiento.columna, Asiento.clase, Asiento.estado,
            Asiento.id_tiquete, Tiquete.estado,
        )
        .outerjoin(Tiquete, Tiquete.id == Asiento.id_tiquete)
        .where(Asiento.id_vuelo == t.id_vuelo)
        .order_by(Asiento.fila, Asiento.columna)
    ).all()
    extra = _filas_con_espacio_extra(
        {f.fila for f in filas if f.clase == ClaseAsiento.PRIMERA},
        {f.fila for f in filas if f.clase == ClaseAsiento.ECONOMICA},
    )
    mapa = []
    for id_, numero, fila, columna, clase, estado, id_tiq, estado_tiq in filas:
        if id_tiq == t.id:
            visual = "mia"
        elif estado == EstadoAsiento.DISPONIBLE:
            visual = "disponible"
        elif estado == EstadoAsiento.OCUPADO and estado_tiq == EstadoTiquete.RESERVADO:
            visual = "reservada"
        else:
            visual = "no_disponible"
        mapa.append(
            dict(
                id=id_, numero=numero, fila=fila, columna=columna, clase=clase, estado_visual=visual,
                espacio_extra=fila in extra, seleccionable=visual == "disponible" and clase.value == t.clase.value,
            )
        )
    return mapa


# =========================================================================
# Cambio de silla (HU37, HU38)
# =========================================================================

def _exigir_silla_modificable(t: Tiquete, ahora: datetime) -> None:
    if t.estado not in ESTADOS_ACTIVOS:
        raise _error("El tiquete ya no esta activo: no se puede cambiar la silla.", "tiquete_no_activo")
    if t.vuelo.estado != EstadoVuelo.PROGRAMADO or t.vuelo.salida_utc <= ahora:
        raise _error(f"El vuelo {t.vuelo.codigo} ya no esta disponible.", "vuelo_no_disponible")
    if t.checkin_en is not None:
        raise _error("Ya hiciste el check-in: la silla quedo bloqueada y no se puede cambiar.", "checkin_realizado")
    if t.cambios_silla >= MAX_CAMBIOS_SILLA:
        raise _error("Ya cambiaste tu silla una vez: no se puede cambiar de nuevo.", "cambio_silla_agotado")


def _mover_a_silla(db: Session, t: Tiquete, id_asiento: int) -> None:
    """Pasa el tiquete a otra silla libre de su clase y consume el cambio unico. NO hace commit ni rollback:
    quien llama descarta todo si lanza un error. Cada paso es un UPDATE atomico."""
    nuevo = db.get(Asiento, id_asiento)
    if nuevo is None or nuevo.id_vuelo != t.id_vuelo:
        raise _error(
            "Esa silla no existe en este vuelo.", "asiento_no_encontrado", status.HTTP_404_NOT_FOUND,
            {"asiento_id": "No existe en este vuelo."},
        )
    if nuevo.numero == t.numero_silla:
        raise _error(
            "Ya tienes esa silla.", "misma_silla", status.HTTP_422_UNPROCESSABLE_ENTITY,
            {"asiento_id": "Es tu silla actual."},
        )
    if nuevo.clase.value != t.clase.value:
        raise _error(
            f"La silla {nuevo.numero} es de clase {nuevo.clase.value}: tu tiquete es de {t.clase.value}.",
            "asiento_clase_invalida", status.HTTP_422_UNPROCESSABLE_ENTITY, {"asiento_id": "Es de otra clase."},
        )

    # 1) la silla nueva solo se toma si sigue libre
    tomada = db.execute(
        update(Asiento)
        .where(Asiento.id == nuevo.id, Asiento.estado == EstadoAsiento.DISPONIBLE)
        .values(estado=EstadoAsiento.OCUPADO, id_tiquete=t.id)
    )
    if tomada.rowcount != 1:
        raise _error(f"La silla {nuevo.numero} ya no esta disponible.", "asiento_no_disponible", fields={"asiento_id": "Ocupada."})
    # 2) el cambio unico solo se consume si nadie lo uso ni hizo el check-in mientras tanto
    consumido = db.execute(
        update(Tiquete)
        .where(
            Tiquete.id == t.id, Tiquete.cambios_silla < MAX_CAMBIOS_SILLA, Tiquete.checkin_en.is_(None),
            Tiquete.estado.in_(ESTADOS_ACTIVOS),
        )
        .values(cambios_silla=Tiquete.cambios_silla + 1, numero_silla=nuevo.numero)
    )
    if consumido.rowcount != 1:
        raise _error("La silla ya no se puede cambiar (cambio usado o check-in hecho).", "cambio_silla_agotado")
    # 3) se libera la silla anterior
    db.execute(
        update(Asiento)
        .where(Asiento.id_tiquete == t.id, Asiento.id != nuevo.id)
        .values(estado=EstadoAsiento.DISPONIBLE, id_tiquete=None)
    )
    db.flush()


def _transaccion(db: Session, funcion):
    """Ejecuta `funcion()` y confirma; ante cualquier error descarta todo lo escrito."""
    try:
        resultado = funcion()
        db.commit()
        return resultado
    except IntegrityError as exc:
        db.rollback()
        detalle = str(exc.orig)
        if "uq_tiquete_vuelo_silla" in detalle or "uq_asiento" in detalle:
            raise _error("Esa silla ya no esta disponible. Elige otra.", "asiento_no_disponible") from exc
        if "uq_tiquete_vuelo_documento_activo" in detalle:
            raise _error("Ese viajero ya tiene un tiquete en el vuelo.", "viajero_duplicado_en_vuelo") from exc
        if "uq_pasabordo_tiquete_vigente" in detalle or "pasabordo.codigo" in detalle:
            raise _error("El check-in ya se hizo.", "checkin_ya_realizado") from exc
        raise _error("Otra operacion modifico los mismos datos al mismo tiempo. Intenta de nuevo.", "conflicto_concurrencia") from exc
    except Exception:
        db.rollback()
        raise


def cambiar_silla(db: Session, id_cliente: int, id_tiquete: int, id_asiento: int) -> Tiquete:
    """PATCH /tiquetes/{id}/silla (HU37): un solo cambio y solo antes del check-in."""
    t = tiquete_del_cliente(db, id_cliente, id_tiquete)
    ahora = _ahora()
    _exigir_silla_modificable(t, ahora)
    _transaccion(db, lambda: _mover_a_silla(db, t, id_asiento))
    db.refresh(t)
    return t


# =========================================================================
# Check-in (HU34, HU35, HU38)
# =========================================================================

def _exigir_checkin_posible(t: Tiquete, ahora: datetime) -> None:
    if t.estado == EstadoTiquete.RESERVADO:
        raise _error("Solo los tiquetes comprados hacen check-in: paga tu reserva primero.", "tiquete_no_comprado")
    if t.estado != EstadoTiquete.COMPRADO:
        raise _error("Este tiquete esta cancelado o vencido: no se puede hacer check-in.", "tiquete_no_activo")
    if t.vuelo.estado != EstadoVuelo.PROGRAMADO:
        raise _error(f"El vuelo {t.vuelo.codigo} fue cancelado o ya salio: no se puede hacer check-in.", "vuelo_no_disponible")
    if t.checkin_en is not None:
        raise _error("Ya hiciste el check-in de este tiquete.", "checkin_ya_realizado")
    abre = t.vuelo.salida_utc - CHECKIN_ABRE_ANTES
    cierra = t.vuelo.salida_utc - CHECKIN_CIERRA_ANTES
    if ahora < abre:
        raise _error(
            f"El check-in abre 24 horas antes de la salida: desde el {_texto_fecha(abre)} (hora de Colombia).",
            "fuera_de_ventana_checkin",
        )
    if ahora > cierra:
        raise _error(
            "El check-in cerro 1 hora antes de la salida del vuelo.", "fuera_de_ventana_checkin",
        )


def _codigo_pasabordo(db: Session) -> str:
    while True:
        codigo = "PB-" + "".join(_azar.choice(_ALFABETO) for _ in range(6))
        if db.scalar(select(Pasabordo.id).where(Pasabordo.codigo == codigo)) is None:
            return codigo


def _guardar_copia_pdf(pasabordo: Pasabordo) -> None:
    """Copia en disco del PDF (registro). La descarga y el correo lo regeneran, asi que si falla no importa."""
    try:
        CARPETA_PASABORDOS.mkdir(parents=True, exist_ok=True)
        archivo = CARPETA_PASABORDOS / f"{pasabordo.codigo}.pdf"
        archivo.write_bytes(pdf.generar_pasabordo(pasabordo))
        pasabordo.ruta_pdf = f"pasabordos/{archivo.name}"
    except Exception:  # pragma: no cover
        logger.exception("No se pudo guardar la copia del pasabordo %s", pasabordo.codigo)


def hacer_checkin(db: Session, t: Tiquete, id_asiento: int | None = None) -> Pasabordo:
    """Check-in de un tiquete (sesion o rapido): valida, opcionalmente cambia la silla, marca `checkin_en`
    y crea el pasabordo, todo en una transaccion. Elegir una silla distinta cuenta como el cambio unico (HU38)."""
    ahora = _ahora()
    _exigir_checkin_posible(t, ahora)
    id_tiquete = t.id

    def _hacer() -> Pasabordo:
        if id_asiento is not None:
            actual = db.scalar(select(Asiento.id).where(Asiento.id_tiquete == id_tiquete))
            if actual != id_asiento:
                _exigir_silla_modificable(t, ahora)
                _mover_a_silla(db, t, id_asiento)
        marcado = db.execute(
            update(Tiquete)
            .where(Tiquete.id == id_tiquete, Tiquete.checkin_en.is_(None), Tiquete.estado == EstadoTiquete.COMPRADO)
            .values(checkin_en=ahora)
        )
        if marcado.rowcount != 1:
            raise _error("Ya hiciste el check-in de este tiquete.", "checkin_ya_realizado")
        pasabordo = Pasabordo(codigo=_codigo_pasabordo(db), id_tiquete=id_tiquete, generado_en=ahora)
        db.add(pasabordo)
        db.flush()
        db.expire(t)
        _guardar_copia_pdf(pasabordo)
        return pasabordo

    pasabordo = _transaccion(db, _hacer)
    db.refresh(t)
    return pasabordo


def pasabordo_vigente(db: Session, t: Tiquete) -> Pasabordo:
    """El pasabordo vigente del tiquete (para descargarlo): 404 si no hizo check-in, 409 si esta anulado."""
    p = t.pasabordo
    if p is None:
        raise _error("Este tiquete aun no tiene pasabordo: haz el check-in primero.", "pasabordo_no_encontrado", status.HTTP_404_NOT_FOUND)
    if p.anulado_en is not None:
        raise _error(
            "El pasabordo fue anulado (el vuelo cambio o se cancelo). Haz el check-in de nuevo.", "pasabordo_anulado",
        )
    return p


# ---- check-in rapido (sin sesion) ----

def localizar_tiquete_rapido(
    db: Session, codigo_reserva: str, documento: str, id_cliente: int | None = None
) -> Tiquete:
    """Tiquete que corresponde a codigo de reserva + documento (ya normalizados).

    Un codigo puede tener dos tiquetes (ida y regreso). Se elige el comprado que aun no hizo check-in y sale
    primero (preferencia: el que esta dentro de la ventana). 404 igual para "no existe" y "no coinciden":
    no se revela cual de los dos datos fallo.

    Con `id_cliente` (sesion iniciada), si el codigo y el documento no coinciden se busca el tiquete entre los
    del propio cliente: quien compro para otra persona puede no recordar el documento del viajero y, aun asi,
    debe ver el motivo real (ventana, cancelacion, check-in hecho) en vez de un falso "no encontrado". Un
    cliente distinto sigue recibiendo el mismo 404: no se revela nada que no sea suyo."""
    ahora = _ahora()
    candidatos = list(
        db.scalars(select(Tiquete).where(Tiquete.codigo_reserva == codigo_reserva, Tiquete.documento == documento))
    )
    if not candidatos and id_cliente is not None:
        candidatos = list(
            db.scalars(
                select(Tiquete).where(Tiquete.codigo_reserva == codigo_reserva, Tiquete.id_cliente == id_cliente)
            )
        )
    if not candidatos:
        raise _error(
            "No encontramos un tiquete con ese codigo de reserva y ese documento.", "tiquete_no_encontrado",
            status.HTTP_404_NOT_FOUND,
        )
    vigentes = [
        t for t in candidatos
        if t.estado == EstadoTiquete.COMPRADO and t.vuelo.estado == EstadoVuelo.PROGRAMADO and t.vuelo.salida_utc > ahora
    ]
    if not vigentes:
        t = candidatos[0]
        _exigir_checkin_posible(t, ahora)  # lanza el motivo exacto (reservado, cancelado, vuelo cancelado...)
        raise _error("Este tiquete ya no admite check-in.", "tiquete_no_activo")  # pragma: no cover
    pendientes = sorted((t for t in vigentes if t.checkin_en is None), key=lambda x: x.vuelo.salida_utc)
    en_ventana = [
        t for t in pendientes
        if t.vuelo.salida_utc - CHECKIN_ABRE_ANTES <= ahora <= t.vuelo.salida_utc - CHECKIN_CIERRA_ANTES
    ]
    if en_ventana:
        return en_ventana[0]
    if pendientes:
        return pendientes[0]
    return sorted(vigentes, key=lambda x: x.vuelo.salida_utc)[0]


# =========================================================================
# Administrador: afectados, alternativas, reubicar y reintegrar (HU26-HU28)
# =========================================================================

def afectados_de_vuelo(db: Session, id_vuelo: int) -> list[Tiquete]:
    """Tiquetes del vuelo que estaban activos al cancelarlo (pendientes y ya resueltos), por id."""
    if db.get(Vuelo, id_vuelo) is None:
        raise _error("El vuelo no existe.", "vuelo_no_encontrado", status.HTTP_404_NOT_FOUND)
    return list(db.scalars(select(Tiquete).where(Tiquete.id_vuelo_cancelado == id_vuelo).order_by(Tiquete.id)))


def alternativas_de_vuelo(db: Session, id_vuelo: int, id_tiquete: int | None = None) -> list[tuple[Vuelo, int, int]]:
    """Vuelos a los que se puede mover un pasajero del vuelo cancelado `id_vuelo` (HU27, D8).

    Mismo destino, `programado`, salida futura, cupo en la clase y el MISMO valor pagado. Con `id_tiquete` se
    compara con `tiquete.precio` y su clase; sin el, con la tarifa economica del vuelo cancelado.
    Devuelve (vuelo, precio, cupos disponibles en la clase)."""
    cancelado = db.get(Vuelo, id_vuelo)
    if cancelado is None:
        raise _error("El vuelo no existe.", "vuelo_no_encontrado", status.HTTP_404_NOT_FOUND)
    primera, precio = False, cancelado.costo
    if id_tiquete is not None:
        t = _tiquete_o_404(db, id_tiquete)
        if t.id_vuelo_cancelado != id_vuelo and t.id_vuelo != id_vuelo:
            raise _error("Ese tiquete no pertenece a este vuelo.", "tiquete_no_encontrado", status.HTTP_404_NOT_FOUND)
        primera, precio = t.clase == ClaseTiquete.PRIMERA, t.precio
    ahora = _ahora()
    vuelos = db.scalars(
        select(Vuelo)
        .where(
            Vuelo.id_destino == cancelado.id_destino, Vuelo.id != id_vuelo,
            Vuelo.estado == EstadoVuelo.PROGRAMADO, Vuelo.salida_utc > ahora,
        )
        .order_by(Vuelo.salida_utc, Vuelo.id)
    ).unique()
    resultado = []
    for v in vuelos:
        cupos = v.cupos_primera if primera else v.cupos_economica
        if cupos > 0 and v.tarifa_efectiva(primera, ahora) == precio:
            resultado.append((v, precio, cupos))
    return resultado


def _exigir_pendiente(t: Tiquete) -> None:
    if t.decision_cancelacion is None:
        raise _error("Este tiquete no pertenece a un vuelo cancelado.", "tiquete_sin_cancelacion")
    if t.decision_cancelacion != DecisionCancelacion.PENDIENTE:
        raise _error(
            f"Este tiquete ya fue {t.decision_cancelacion.value}: no se puede decidir de nuevo.", "decision_ya_tomada",
        )
    if t.estado not in ESTADOS_ACTIVOS:
        raise _error("El tiquete ya no esta activo (cancelado o vencido).", "tiquete_no_activo")


def reubicar(db: Session, id_tiquete: int, id_vuelo_nuevo: int) -> Tiquete:
    """HU27: pasa el tiquete a otro vuelo conservando codigo de reserva, clase y precio; libera la silla vieja,
    asigna una libre al azar en el vuelo nuevo y anula el pasabordo. No consume el cambio unico de silla (D4)."""
    t = _tiquete_o_404(db, id_tiquete)
    _exigir_pendiente(t)
    ahora = _ahora()
    cancelado = db.get(Vuelo, t.id_vuelo_cancelado) if t.id_vuelo_cancelado else t.vuelo
    nuevo = db.get(Vuelo, id_vuelo_nuevo)
    if nuevo is None:
        raise _error("El vuelo elegido no existe.", "vuelo_no_encontrado", status.HTTP_404_NOT_FOUND, {"id_vuelo": "No existe."})
    if nuevo.id == t.id_vuelo or nuevo.estado != EstadoVuelo.PROGRAMADO or nuevo.salida_utc <= ahora:
        raise _error(
            f"El vuelo {nuevo.codigo} no esta disponible (cancelado, ya salio o es el mismo vuelo).", "vuelo_no_disponible",
            fields={"id_vuelo": "No esta disponible."},
        )
    if nuevo.id_destino != cancelado.id_destino:
        raise _error(
            "El vuelo alternativo debe ir al mismo destino.", "alternativa_invalida",
            status.HTTP_422_UNPROCESSABLE_ENTITY, {"id_vuelo": "Otro destino."},
        )
    primera = t.clase == ClaseTiquete.PRIMERA
    if nuevo.tarifa_efectiva(primera, ahora) != t.precio:
        raise _error(
            "El vuelo alternativo debe tener el mismo valor que pagó el pasajero.", "alternativa_invalida",
            status.HTTP_422_UNPROCESSABLE_ENTITY, {"id_vuelo": "No tiene el mismo valor pagado."},
        )
    en_nuevo = db.scalar(
        select(Tiquete.id).where(
            Tiquete.id_vuelo == nuevo.id, Tiquete.documento == t.documento, Tiquete.estado.in_(ESTADOS_ACTIVOS)
        )
    )
    if en_nuevo is not None:
        raise _error(
            f"El pasajero ya tiene un tiquete en el vuelo {nuevo.codigo}.", "viajero_duplicado_en_vuelo",
            fields={"id_vuelo": "El pasajero ya esta en ese vuelo."},
        )
    id_nuevo, clase_asiento = nuevo.id, ClaseAsiento(t.clase.value)

    def _mover() -> None:
        # La decision es la compuerta: solo UN intento puede pasar de pendiente a reubicado.
        gana = db.execute(
            update(Tiquete)
            .where(
                Tiquete.id == t.id, Tiquete.decision_cancelacion == DecisionCancelacion.PENDIENTE,
                Tiquete.estado.in_(ESTADOS_ACTIVOS),
            )
            .values(decision_cancelacion=DecisionCancelacion.REUBICADO)
        )
        if gana.rowcount != 1:
            raise _error("Este tiquete ya fue resuelto.", "decision_ya_tomada")
        compras._tomar_cupos(db, nuevo, t.clase, 1)
        libres = list(
            db.scalars(
                select(Asiento).where(
                    Asiento.id_vuelo == id_nuevo, Asiento.estado == EstadoAsiento.DISPONIBLE, Asiento.clase == clase_asiento
                )
            )
        )
        _azar.shuffle(libres)
        asiento = None
        for candidato in libres[:5]:
            tomada = db.execute(
                update(Asiento)
                .where(Asiento.id == candidato.id, Asiento.estado == EstadoAsiento.DISPONIBLE)
                .values(estado=EstadoAsiento.OCUPADO, id_tiquete=t.id)
            )
            if tomada.rowcount == 1:
                asiento = candidato
                break
        if asiento is None:
            raise _error(f"No quedan sillas libres en {t.clase.value} para {nuevo.codigo}.", "sin_cupos")
        # silla vieja libre (el vuelo cancelado la tenia ocupada hasta ahora)
        db.execute(
            update(Asiento)
            .where(Asiento.id_tiquete == t.id, Asiento.id != asiento.id)
            .values(estado=EstadoAsiento.DISPONIBLE, id_tiquete=None)
        )
        db.execute(
            update(Tiquete)
            .where(Tiquete.id == t.id)
            .values(id_vuelo=id_nuevo, numero_silla=asiento.numero, checkin_en=None)
        )
        db.execute(
            update(Pasabordo).where(Pasabordo.id_tiquete == t.id, Pasabordo.anulado_en.is_(None)).values(anulado_en=ahora)
        )
        db.flush()

    _transaccion(db, _mover)
    db.expire_all()
    return db.get(Tiquete, id_tiquete)


def reintegrar(db: Session, id_tiquete: int) -> tuple[Tiquete, int]:
    """HU28: devuelve lo pagado a la billetera del comprador, UNA sola vez. Solo tiquetes comprados.
    Devuelve (tiquete, monto)."""
    t = _tiquete_o_404(db, id_tiquete)
    _exigir_pendiente(t)
    if t.estado != EstadoTiquete.COMPRADO:
        raise _error(
            "Solo se reintegran tiquetes comprados: una reserva no tiene dinero que devolver.", "tiquete_no_comprado",
        )
    ahora = _ahora()
    id_cliente, precio, id_compra, id_vuelo = t.id_cliente, t.precio, t.id_compra, t.id_vuelo_cancelado or t.id_vuelo
    billetera = financiero.obtener_o_crear_billetera(db, id_cliente)

    def _devolver() -> None:
        # Compuerta unica: solo UN intento pasa de pendiente a reintegrado, asi no se paga dos veces.
        gana = db.execute(
            update(Tiquete)
            .where(
                Tiquete.id == id_tiquete, Tiquete.decision_cancelacion == DecisionCancelacion.PENDIENTE,
                Tiquete.estado == EstadoTiquete.COMPRADO,
            )
            .values(decision_cancelacion=DecisionCancelacion.REINTEGRADO)
        )
        if gana.rowcount != 1:
            raise _error("Este tiquete ya fue resuelto.", "decision_ya_tomada")
        db.expire_all()
        cambiados = compras._liberar(
            db, [db.get(Tiquete, id_tiquete)], EstadoTiquete.COMPRADO, EstadoTiquete.CANCELADO, ahora, devolver_cupos=False
        )
        if len(cambiados) != 1:
            raise _error("Este tiquete ya fue resuelto.", "decision_ya_tomada")
        financiero.acreditar(
            db, billetera.id, precio, tipo=TipoMovimiento.REINTEGRO,
            referencia=f"cancelacion-vuelo:{id_vuelo}:tiquete:{id_tiquete}",
        )
        db.execute(
            update(Pasabordo).where(Pasabordo.id_tiquete == id_tiquete, Pasabordo.anulado_en.is_(None)).values(anulado_en=ahora)
        )
        if id_compra:
            compra = db.get(compras.Compra, id_compra)
            compra.estado = compras._estado_de_compra(compra)
        db.flush()

    _transaccion(db, _devolver)
    db.expire_all()
    return db.get(Tiquete, id_tiquete), precio
