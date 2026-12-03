"""
Schemas de Gestion financiera. Contrato: `frontend/docs/CONTRATO_COMPRAS.md`.
Dinero en COP, enteros (igual que `vuelo.costo`).
"""
import re
from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, computed_field, field_validator

from app.modules.financiero.models import TipoTarjeta

# Limite de seguridad para un saldo/monto simulado (evita desbordes y errores de digitacion).
# Igual que el tope que ya usa el formulario de la billetera.
MONTO_MAXIMO = 100_000_000

MARCAS_TARJETA = ("Visa", "Mastercard", "American Express", "Discover", "Otra")
MarcaTarjeta = Literal["Visa", "Mastercard", "American Express", "Discover", "Otra"]


class BilleteraOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    saldo: int = Field(description="Saldo disponible en COP.")


class AgregarSaldoRequest(BaseModel):
    monto: int = Field(gt=0, le=MONTO_MAXIMO, description="COP a sumar al saldo actual.")
    id_tarjeta: int = Field(
        gt=0, description="Id de una tarjeta registrada y vigente del cliente (sin CVV)."
    )


def _normalizar_vencimiento(v: str) -> str:
    """Acepta MM/AA o MM/AAAA y devuelve MM/AAAA. Rechaza meses invalidos y tarjetas vencidas."""
    m = re.fullmatch(r"(\d{2})/(\d{2}|\d{4})", v.strip())
    if not m:
        raise ValueError("Usa el formato MM/AA o MM/AAAA.")
    mes, anio = int(m.group(1)), int(m.group(2))
    if anio < 100:
        anio += 2000
    if not 1 <= mes <= 12:
        raise ValueError("El mes debe estar entre 01 y 12.")
    hoy = date.today()
    if (anio, mes) < (hoy.year, hoy.month):
        raise ValueError("La tarjeta esta vencida.")
    return f"{mes:02d}/{anio}"


class _TarjetaCampos(BaseModel):
    @field_validator("ultimos4", check_fields=False)
    @classmethod
    def _ultimos4(cls, v: str | None) -> str | None:
        if v is None:
            return v
        limpio = v.strip()
        if not re.fullmatch(r"\d{4}", limpio):
            raise ValueError("Los ultimos 4 digitos deben ser exactamente 4 numeros.")
        return limpio

    @field_validator("fecha_expiracion", check_fields=False)
    @classmethod
    def _vencimiento(cls, v: str | None) -> str | None:
        return None if v is None else _normalizar_vencimiento(v)

    @field_validator("titular", check_fields=False)
    @classmethod
    def _titular(cls, v: str | None) -> str | None:
        if v is not None and not v.strip():
            raise ValueError("El titular es obligatorio.")
        return None if v is None else " ".join(v.split())


class TarjetaCrear(_TarjetaCampos):
    """Registro de tarjeta de demostracion: nunca recibe numero completo ni CVV."""

    model_config = ConfigDict(extra="forbid")

    tipo: TipoTarjeta
    marca: MarcaTarjeta
    ultimos4: str = Field(description="Exactamente 4 digitos de los ultimos cuatro numeros.")
    titular: str = Field(min_length=1, max_length=150)
    fecha_expiracion: str = Field(description="MM/AA o MM/AAAA; no puede estar vencida.")


class TarjetaEditar(_TarjetaCampos):
    """Todos los campos son opcionales: solo se cambia lo que se envia."""

    model_config = ConfigDict(extra="forbid")

    tipo: TipoTarjeta | None = None
    marca: MarcaTarjeta | None = None
    ultimos4: str | None = None
    titular: str | None = Field(default=None, max_length=150)
    fecha_expiracion: str | None = None


class TarjetaOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    tipo: TipoTarjeta
    marca: str
    titular: str
    fecha_expiracion: str
    ultimos4: str

    @computed_field
    @property
    def numero_enmascarado(self) -> str:
        return f"**** **** **** {self.ultimos4}"


class ListaTarjetas(BaseModel):
    items: list[TarjetaOut]
