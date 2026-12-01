"""
Modelos SQLAlchemy de Ciudades y Vuelos (B2-02).

Tablas (seccion 9 del plan, ajustada al contrato de F2 en `frontend/docs/CONTRATO_VUELOS.md`):

    ciudad   catalogo en la base de datos, no en el codigo (RNF13)
    vuelo    un vuelo programado por un administrador

Decisiones a tener en cuenta:

* `ciudad.codigo` es obligatorio y unico (3 letras). El plan lo marca como opcional, pero el
  contrato de F2 lo usa como clave estable: es lo que viaja en origen/destino.
* Fechas en UTC (`FechaUTC`, seccion 5.3). La hora local se calcula con la `zona_horaria` de la ciudad.
* `vuelo.codigo` es el consecutivo `AT-####` generado por el sistema (D3); se deriva del `id`
  (ver `service.crear_vuelo`), asi dos programaciones simultaneas nunca repiten codigo.
* `vuelo.id_administrador` es OPCIONAL y se pone en NULL si el administrador se elimina
  (HU23 permite eliminar administradores). Con la FK obligatoria, eliminar a un admin que
  hubiera programado vuelos fallaria en PostgreSQL. Los vuelos de ejemplo tampoco tienen admin.
* Sin aerolinea, numero manual, `es_directo` ni asientos libres (D3). La tabla `silla` se crea
  en la Iteracion 2; `cupos_*` guardan la disponibilidad actual por clase (D4).
"""
import enum
from datetime import date, datetime, timezone

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    Enum,
    ForeignKey,
    Index,
    Integer,
    String,
    UniqueConstraint,
    false,
    func,
    text,
    true,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.db import Base
from app.core.tipos import FechaUTC

# La FK `vuelo.id_administrador` apunta a `administrador`: esa tabla debe estar en los mismos
# metadatos sin importar en que orden se importen los modulos.
from app.modules.usuarios import models as _usuarios_models  # noqa: F401


class TipoVuelo(str, enum.Enum):
    NACIONAL = "nacional"
    INTERNACIONAL = "internacional"


class EstadoVuelo(str, enum.Enum):
    """D16: el enum incluye los 4 estados desde la migracion inicial."""

    PROGRAMADO = "programado"
    SUCEDIDO = "sucedido"
    REALIZADO = "realizado"
    CANCELADO = "cancelado"


class GrupoInternacional(str, enum.Enum):
    """D5: un vuelo internacional une una ciudad de cada grupo, en cualquier sentido."""

    COLOMBIA = "colombia"
    EXTERIOR = "exterior"


# Capacidad automatica por tipo (D4): (economica, primera). Nacional 150, internacional 250.
CUPOS_POR_TIPO: dict[TipoVuelo, tuple[int, int]] = {
    TipoVuelo.NACIONAL: (125, 25),
    TipoVuelo.INTERNACIONAL: (200, 50),
}


def aplicar_descuento(precio: int, porcentaje: int) -> int:
    """Precio con descuento, en pesos enteros (redondea medio hacia arriba). 100 % -> 0."""
    return (precio * (100 - porcentaje) + 50) // 100


def codigo_para(id_vuelo: int) -> str:
    """Codigo consecutivo visible: AT-0001, AT-0002, ... (D3)."""
    return f"AT-{id_vuelo:04d}"


class Ciudad(Base):
    __tablename__ = "ciudad"

    id: Mapped[int] = mapped_column(primary_key=True)
    codigo: Mapped[str] = mapped_column(String(3), unique=True, nullable=False)
    nombre: Mapped[str] = mapped_column(String(100), nullable=False)
    pais: Mapped[str] = mapped_column(String(100), nullable=False)
    # Ubicacion de facturacion: la ciudad pertenece a un departamento (o region del exterior).
    #nullable=True para no romper las 37 ciudades ya existentes; el backfill las completa.
    id_departamento: Mapped[int | None] = mapped_column(
        ForeignKey("departamento.id", ondelete="SET NULL"), nullable=True, index=True
    )
    zona_horaria: Mapped[str] = mapped_column(String(64), nullable=False)  # IANA, ej. America/Bogota
    es_capital_departamento: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=false()
    )
    grupo_internacional: Mapped[GrupoInternacional | None] = mapped_column(
        Enum(GrupoInternacional, name="grupo_internacional"), nullable=True
    )
    # Ciudades que solo existen para la direccion de facturacion: no deben
    # aparecer en los selects de origen/destino de vuelos.
    solo_facturacion: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=false()
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<Ciudad {self.codigo} {self.nombre!r}>"


class Vuelo(Base):
    __tablename__ = "vuelo"
    __table_args__ = (
        CheckConstraint("id_origen <> id_destino", name="ck_vuelo_origen_distinto_destino"),
        CheckConstraint("duracion_min > 0", name="ck_vuelo_duracion_positiva"),
        CheckConstraint("costo > 0", name="ck_vuelo_costo_positivo"),
        CheckConstraint("cupos_primera >= 0 AND cupos_economica >= 0", name="ck_vuelo_cupos_no_negativos"),
        CheckConstraint("costo_primera >= 0", name="ck_vuelo_costo_primera_no_negativo"),
        # Sprint 4: busqueda, recomendaciones y chatbot filtran por estado + salida futura + ruta.
        Index("ix_vuelo_estado_salida_ruta", "estado", "salida_utc", "id_origen", "id_destino"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    codigo: Mapped[str] = mapped_column(String(20), unique=True, nullable=False)

    # Indices en origen, destino y fecha: la busqueda debe responder en <= 3 s (RNF01).
    id_origen: Mapped[int] = mapped_column(ForeignKey("ciudad.id"), nullable=False, index=True)
    id_destino: Mapped[int] = mapped_column(ForeignKey("ciudad.id"), nullable=False, index=True)
    tipo: Mapped[TipoVuelo] = mapped_column(Enum(TipoVuelo, name="tipo_vuelo"), nullable=False)

    salida_utc: Mapped[datetime] = mapped_column(FechaUTC, nullable=False, index=True)
    duracion_min: Mapped[int] = mapped_column(Integer, nullable=False)
    llegada_utc: Mapped[datetime] = mapped_column(FechaUTC, nullable=False)  # salida + duracion (D15)

    costo: Mapped[int] = mapped_column(Integer, nullable=False)  # COP por persona, clase economica
    costo_primera: Mapped[int] = mapped_column(Integer, nullable=False)  # COP por persona, clase primera
    estado: Mapped[EstadoVuelo] = mapped_column(
        Enum(EstadoVuelo, name="estado_vuelo"), nullable=False, default=EstadoVuelo.PROGRAMADO
    )
    cupos_primera: Mapped[int] = mapped_column(Integer, nullable=False)
    cupos_economica: Mapped[int] = mapped_column(Integer, nullable=False)

    fecha_programacion: Mapped[datetime] = mapped_column(FechaUTC, nullable=False, server_default=func.now())
    id_administrador: Mapped[int | None] = mapped_column(
        ForeignKey("administrador.id", ondelete="SET NULL"), nullable=True
    )

    promociones: Mapped[list["Promocion"]] = relationship(
        "Promocion", primaryjoin="and_(Vuelo.id == Promocion.id_vuelo, Promocion.activa == True)",
        viewonly=True, lazy="selectin"
    )

    origen: Mapped[Ciudad] = relationship(foreign_keys=[id_origen], lazy="joined")
    destino: Mapped[Ciudad] = relationship(foreign_keys=[id_destino], lazy="joined")

    # ---- Promocion (Sprint 3, HU25 / D6): no modifica `costo`, solo el precio que se cobra ----
    def porcentaje_promocion(self, ahora: datetime | None = None) -> int:
        """Descuento vigente (0 si no hay): una promocion activa vale hasta la salida del vuelo."""
        ahora = ahora or datetime.now(timezone.utc)
        if self.estado != EstadoVuelo.PROGRAMADO or self.salida_utc is None or self.salida_utc <= ahora:
            return 0
        return next((p.porcentaje for p in self.promociones if p.activa), 0)

    def tarifa_efectiva(self, primera: bool, ahora: datetime | None = None) -> int:
        """Lo que se cobra hoy por persona en la clase indicada (tarifa con descuento si hay promocion)."""
        base = self.costo_primera if primera else self.costo
        return aplicar_descuento(base, self.porcentaje_promocion(ahora))

    @property
    def promocion(self) -> dict | None:
        porcentaje = self.porcentaje_promocion()
        return {"porcentaje": porcentaje} if porcentaje else None

    @property
    def costo_efectivo(self) -> int:
        return self.tarifa_efectiva(False)

    @property
    def costo_primera_efectivo(self) -> int:
        return self.tarifa_efectiva(True)

    def __repr__(self) -> str:  # pragma: no cover
        return f"<Vuelo {self.codigo} {self.estado}>"


class Promocion(Base):
    """Descuento porcentual sobre un vuelo programado (HU25, Sprint 3).

    Una sola promocion ACTIVA por vuelo (indice unico parcial): al aplicar otra, la anterior pasa a
    `activa = False` sin borrarse. Vale hasta `vuelo.salida_utc`; no toca `vuelo.costo` ni los tiquetes ya
    vendidos (el tiquete guarda lo que se pago en `tiquete.precio`).
    """

    __tablename__ = "promocion"
    __table_args__ = (
        CheckConstraint("porcentaje >= 1 AND porcentaje <= 100", name="ck_promocion_porcentaje"),
        Index(
            "uq_promocion_vuelo_activa",
            "id_vuelo",
            unique=True,
            postgresql_where=text("activa"),
            sqlite_where=text("activa"),
        ),
        Index("ix_promocion_vuelo_activa", "id_vuelo", "activa"),  # Sprint 4: historial por vuelo
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    id_vuelo: Mapped[int] = mapped_column(ForeignKey("vuelo.id", ondelete="CASCADE"), nullable=False, index=True)
    # NULL si el administrador se elimina (HU23), igual que `vuelo.id_administrador`.
    id_administrador: Mapped[int | None] = mapped_column(
        ForeignKey("administrador.id", ondelete="SET NULL"), nullable=True
    )
    porcentaje: Mapped[int] = mapped_column(Integer, nullable=False)
    creada_en: Mapped[datetime] = mapped_column(FechaUTC, nullable=False, server_default=func.now())
    activa: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default=true())


class Busqueda(Base):
    """Historial de busquedas de un cliente autenticado (B2-11, `005_busquedas`).

    Lo necesita el modulo de Recomendacion (Iteracion 4) y no se puede reconstruir despues.
    Guarda lo que el cliente busco: origen, destino y fecha de salida (cualquiera puede faltar).
    Vive aqui, junto a `Ciudad`, para que los metadatos de Alembic y de las pruebas la incluyan.
    """

    __tablename__ = "busqueda"
    # Sprint 4 (HU43): las recomendaciones leen las busquedas de un cliente por orden de fecha.
    __table_args__ = (Index("ix_busqueda_cliente_creada", "id_cliente", "creada_en"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    id_cliente: Mapped[int] = mapped_column(ForeignKey("cliente.id", ondelete="CASCADE"), nullable=False, index=True)
    id_origen: Mapped[int | None] = mapped_column(ForeignKey("ciudad.id", ondelete="SET NULL"), nullable=True)
    id_destino: Mapped[int | None] = mapped_column(ForeignKey("ciudad.id", ondelete="SET NULL"), nullable=True)
    fecha_salida: Mapped[date | None] = mapped_column(Date, nullable=True)  # dia buscado, en hora de Colombia
    creada_en: Mapped[datetime] = mapped_column(FechaUTC, nullable=False, server_default=func.now())

    origen: Mapped[Ciudad | None] = relationship(foreign_keys=[id_origen], lazy="joined")
    destino: Mapped[Ciudad | None] = relationship(foreign_keys=[id_destino], lazy="joined")


class ClaseAsiento(str, enum.Enum):
    ECONOMICA = "economica"
    PRIMERA = "primera"


class EstadoAsiento(str, enum.Enum):
    DISPONIBLE = "disponible"
    OCUPADO = "ocupado"
    BLOQUEADO = "bloqueado"


class Asiento(Base):
    """Asiento individual de un vuelo. El cliente elige su silla al comprar/reservar."""

    __tablename__ = "asiento"

    id: Mapped[int] = mapped_column(primary_key=True)
    id_vuelo: Mapped[int] = mapped_column(
        ForeignKey("vuelo.id", ondelete="CASCADE"), nullable=False, index=True
    )
    numero: Mapped[str] = mapped_column(String(5), nullable=False)  # ej. "12A", "05F"
    fila: Mapped[int] = mapped_column(Integer, nullable=False)
    columna: Mapped[str] = mapped_column(String(1), nullable=False)  # "A", "B", ...
    clase: Mapped[ClaseAsiento] = mapped_column(
        Enum(ClaseAsiento, name="clase_asiento"), nullable=False
    )
    estado: Mapped[EstadoAsiento] = mapped_column(
        Enum(EstadoAsiento, name="estado_asiento"),
        nullable=False,
        default=EstadoAsiento.DISPONIBLE,
        server_default="disponible",
        index=True,
    )
    id_tiquete: Mapped[int | None] = mapped_column(
        ForeignKey("tiquete.id", ondelete="SET NULL"), nullable=True
    )

    vuelo: Mapped["Vuelo"] = relationship(
        foreign_keys=[id_vuelo], lazy="joined"
    )

    __table_args__ = (
        CheckConstraint(
            "fila > 0", name="ck_asiento_fila_positiva"
        ),
        UniqueConstraint("id_vuelo", "numero", name="uq_asiento_vuelo_numero"),
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<Asiento {self.numero} {self.clase.value} {self.estado.value}>"
