"""Recomendaciones de vuelos (HU43, D4).

Regla: el puntaje de cada ruta (par origen-destino) es 50 % compras y 50 % busquedas del cliente.
Cada fuente se normaliza con su propio total, asi las busquedas (muchas) no tapan a las compras (pocas):

    puntaje(ruta) = 0.5 * compras(ruta) / total_compras + 0.5 * busquedas(ruta) / total_busquedas

Si una fuente esta vacia, su mitad vale 0 (el peso no se reparte a la otra: sigue siendo 50/50).

- Compras: cantidad de compras distintas del cliente con algun tiquete en la ruta (los tiquetes cancelados cuentan:
  el cliente ya mostro interes). Las reservas sin pagar no son compras.
- Busquedas: solo las que traen origen y destino (una ruta). Las de solo origen, solo destino o solo fecha no
  forman un par y no se usan.
- Solo se sugieren rutas con un vuelo `programado` y salida futura, sin escalas (todos los vuelos son directos).
  De cada ruta se muestra el proximo vuelo.
- Sin historial util (nada de lo que compro o busco tiene hoy un vuelo programado) se muestran las rutas mas
  populares, con `tipo = "populares"` para que la pantalla lo diga.
"""
from collections import defaultdict
from datetime import datetime, timezone

from sqlalchemy import func, select, tuple_
from sqlalchemy.orm import Session

from app.modules.compras.models import Tiquete
from app.modules.recomendacion.schemas import RecomendacionItem, RecomendacionOut
from app.modules.vuelos.models import Busqueda, EstadoVuelo, Vuelo
from app.modules.vuelos.schemas import vuelo_con_promocion

LIMITE_POR_DEFECTO = 6
LIMITE_MAXIMO = 12
PESO_COMPRAS = 0.5
PESO_BUSQUEDAS = 0.5

Ruta = tuple[int, int]  # (id_origen, id_destino)


def _compras_por_ruta(db: Session, id_cliente: int) -> dict[Ruta, int]:
    filas = db.execute(
        select(Vuelo.id_origen, Vuelo.id_destino, func.count(func.distinct(Tiquete.id_compra)))
        .join(Vuelo, Vuelo.id == Tiquete.id_vuelo)
        .where(Tiquete.id_cliente == id_cliente, Tiquete.id_compra.is_not(None))
        .group_by(Vuelo.id_origen, Vuelo.id_destino)
    )
    return {(o, d): n for o, d, n in filas}


def _busquedas_por_ruta(db: Session, id_cliente: int) -> dict[Ruta, int]:
    filas = db.execute(
        select(Busqueda.id_origen, Busqueda.id_destino, func.count(Busqueda.id))
        .where(Busqueda.id_cliente == id_cliente, Busqueda.id_origen.is_not(None), Busqueda.id_destino.is_not(None))
        .group_by(Busqueda.id_origen, Busqueda.id_destino)
    )
    return {(o, d): n for o, d, n in filas}


def _proximo_vuelo_por_ruta(db: Session, rutas: list[Ruta] | None, ahora: datetime) -> dict[Ruta, Vuelo]:
    """Vuelo `programado` mas cercano de cada ruta (de las pedidas, o de todas si `rutas` es None).

    Una funcion ventana deja solo el primero de cada ruta en la base de datos: asi no se cargan todos los vuelos
    futuros (decenas de miles) para quedarse con uno por ruta. Usa el indice `ix_vuelo_estado_salida_ruta`.
    """
    orden = func.row_number().over(
        partition_by=(Vuelo.id_origen, Vuelo.id_destino), order_by=(Vuelo.salida_utc, Vuelo.id)
    )
    candidatos = select(Vuelo.id.label("id"), orden.label("n")).where(
        Vuelo.estado == EstadoVuelo.PROGRAMADO, Vuelo.salida_utc > ahora
    )
    if rutas is not None:
        if not rutas:
            return {}
        candidatos = candidatos.where(tuple_(Vuelo.id_origen, Vuelo.id_destino).in_(rutas))
    primeros = candidatos.subquery()
    vuelos = db.scalars(select(Vuelo).join(primeros, primeros.c.id == Vuelo.id).where(primeros.c.n == 1)).unique()
    return {(v.id_origen, v.id_destino): v for v in vuelos}


def _motivo(compras: int, busquedas: int) -> str:
    if compras and busquedas:
        return "Por tus compras y búsquedas"
    return "Ya compraste esta ruta" if compras else "Buscaste esta ruta"


def _populares(db: Session, ahora: datetime, limite: int) -> list[Ruta]:
    proximos = _proximo_vuelo_por_ruta(db, None, ahora)
    if not proximos:
        return []
    ventas = {
        (o, d): n
        for o, d, n in db.execute(
            select(Vuelo.id_origen, Vuelo.id_destino, func.count(func.distinct(Tiquete.id_compra)))
            .join(Vuelo, Vuelo.id == Tiquete.id_vuelo)
            .where(Tiquete.id_compra.is_not(None))
            .group_by(Vuelo.id_origen, Vuelo.id_destino)
        )
    }
    orden = sorted(proximos, key=lambda r: (-ventas.get(r, 0), proximos[r].salida_utc, proximos[r].id))
    return orden[:limite]


def recomendar(
    db: Session, id_cliente: int, *, limite: int = LIMITE_POR_DEFECTO, ahora: datetime | None = None
) -> RecomendacionOut:
    ahora = ahora or datetime.now(timezone.utc)
    limite = max(1, min(limite, LIMITE_MAXIMO))

    compras = _compras_por_ruta(db, id_cliente)
    busquedas = _busquedas_por_ruta(db, id_cliente)
    total_compras = sum(compras.values())
    total_busquedas = sum(busquedas.values())

    puntajes: dict[Ruta, float] = defaultdict(float)
    for ruta, n in compras.items():
        puntajes[ruta] += PESO_COMPRAS * n / total_compras
    for ruta, n in busquedas.items():
        puntajes[ruta] += PESO_BUSQUEDAS * n / total_busquedas

    proximos = _proximo_vuelo_por_ruta(db, list(puntajes), ahora)
    ranking = sorted(
        (r for r in puntajes if r in proximos),
        key=lambda r: (-puntajes[r], proximos[r].salida_utc, proximos[r].id),
    )[:limite]

    if ranking:
        items = [
            RecomendacionItem(
                vuelo=vuelo_con_promocion(proximos[r], ahora=ahora),
                puntaje=round(puntajes[r], 4),
                compras=compras.get(r, 0),
                busquedas=busquedas.get(r, 0),
                motivo=_motivo(compras.get(r, 0), busquedas.get(r, 0)),
            )
            for r in ranking
        ]
        return RecomendacionOut(tipo="personalizada", etiqueta="Recomendados para ti", items=items)

    rutas = _populares(db, ahora, limite)
    proximos = _proximo_vuelo_por_ruta(db, rutas, ahora)
    items = [
        RecomendacionItem(
            vuelo=vuelo_con_promocion(proximos[r], ahora=ahora), puntaje=0.0, compras=0, busquedas=0,
            motivo="Ruta popular",
        )
        for r in rutas
        if r in proximos
    ]
    return RecomendacionOut(
        tipo="populares",
        etiqueta="Rutas populares",
        mensaje="Todavía no tenemos suficiente historial tuyo: estas son las rutas más populares con vuelos disponibles.",
        items=items,
    )
