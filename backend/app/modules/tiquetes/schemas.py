"""
Schemas de Tiquetes, sillas, check-in y decisiones por cancelacion de vuelo (Sprint 3).

Contrato para el front: `frontend/docs/CONTRATO_SPRINT3.md`. `TiqueteOut` vive en `compras.schemas`
(es el mismo de la compra y el historial, ampliado con check-in, cambios de silla, decision y pasabordo).
"""
import re
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator

from app.modules.compras.models import ClaseTiquete, DecisionCancelacion, EstadoTiquete
from app.modules.compras.schemas import PasabordoOut, TiqueteOut
from app.modules.vuelos.models import ClaseAsiento
from app.modules.vuelos.schemas import CiudadVuelo, VueloOut

EstadoVisual = Literal["disponible", "no_disponible", "reservada", "mia"]


def normalizar_documento(valor: str) -> str:
    """Quita espacios, puntos y guiones y pasa a mayusculas (D5 / HU35): '1.234 567-890' == '1234567890'."""
    return re.sub(r"[\s.\-]", "", valor).upper()


def normalizar_codigo(valor: str) -> str:
    return re.sub(r"\s", "", valor).upper()


# ---------------------------------------------------------------------------
# Mapa y silla
# ---------------------------------------------------------------------------
class AsientoMapaOut(BaseModel):
    id: int = Field(description="Es el `asiento_id` que se envia al cambiar silla o hacer check-in.")
    numero: str = Field(description="Lo que ve el usuario, ej. `12A`.")
    fila: int
    columna: str = Field(description="A-F (3 + pasillo + 3).")
    clase: ClaseAsiento
    estado_visual: EstadoVisual = Field(
        description="`disponible`, `no_disponible`, `reservada` (retenida por una reserva sin pagar) o `mia` (la silla de este tiquete)."
    )
    espacio_extra: bool = Field(description="Atributo visual calculado (D5): espacio extra para piernas. No es un estado.")
    seleccionable: bool = Field(description="Libre y de la misma clase del tiquete: se puede elegir.")


class CambioSillaIn(BaseModel):
    asiento_id: int


class CheckInIn(BaseModel):
    asiento_id: int | None = Field(None, description="Opcional: elegir otra silla en el mismo paso (cuenta como el unico cambio).")


class CheckInOut(BaseModel):
    tiquete: TiqueteOut
    pasabordo: PasabordoOut


# ---------------------------------------------------------------------------
# Check-in rapido (publico)
# ---------------------------------------------------------------------------
class RapidoIn(BaseModel):
    codigo_reserva: str = Field(min_length=4, max_length=20)
    documento: str = Field(min_length=3, max_length=40)

    @field_validator("codigo_reserva")
    @classmethod
    def _codigo(cls, v: str) -> str:
        return normalizar_codigo(v)

    @field_validator("documento")
    @classmethod
    def _documento(cls, v: str) -> str:
        return normalizar_documento(v)


class RapidoConfirmarIn(RapidoIn):
    asiento_id: int | None = None


# ---------------------------------------------------------------------------
# Administrador: cancelacion de vuelo, reubicacion y reintegro
# ---------------------------------------------------------------------------
class ViajeroAfectado(BaseModel):
    nombres: str
    apellidos: str
    documento: str


class AfectadoOut(BaseModel):
    id: int = Field(description="Id del tiquete: es el que se envia a reubicar o reintegrar.")
    codigo_reserva: str
    estado: EstadoTiquete
    clase: ClaseTiquete
    precio: int
    decision_cancelacion: DecisionCancelacion | None
    checkin_en: datetime | None = None
    numero_silla: str | None = None
    vuelo_actual: str | None = Field(None, description="Codigo del vuelo en el que esta hoy el tiquete (el nuevo, si fue reubicado).")
    viajero: ViajeroAfectado


class AlternativaOut(BaseModel):
    id_vuelo: int
    codigo: str
    origen: CiudadVuelo
    destino: CiudadVuelo
    salida_utc: datetime
    llegada_utc: datetime
    precio: int = Field(description="Tarifa vigente de la clase del tiquete (igual a lo pagado).")
    moneda: str = "COP"
    cupos_disponibles: int = Field(description="Cupos libres en la clase del tiquete.")


class ReubicarIn(BaseModel):
    id_vuelo: int


def afectado_de(t) -> AfectadoOut:
    """AfectadoOut a partir de un modelo `Tiquete`."""
    return AfectadoOut(
        id=t.id, codigo_reserva=t.codigo_reserva, estado=t.estado, clase=t.clase, precio=t.precio,
        decision_cancelacion=t.decision_cancelacion, checkin_en=t.checkin_en, numero_silla=t.numero_silla,
        vuelo_actual=t.vuelo.codigo if t.id_vuelo != t.id_vuelo_cancelado else None,
        viajero=ViajeroAfectado(nombres=t.viajero.nombres, apellidos=t.viajero.apellidos, documento=t.viajero.documento),
    )


class CancelacionVueloOut(BaseModel):
    """Respuesta de `PATCH /admin/vuelos/{id}/cancelar` (D7): el vuelo y los tiquetes con decision pendiente."""

    vuelo: VueloOut
    afectados: list[AfectadoOut]
