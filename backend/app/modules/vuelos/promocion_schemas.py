"""Contrato de promociones (HU25)."""
from datetime import datetime
from pydantic import BaseModel, ConfigDict, Field


class PromocionIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    porcentaje: int = Field(strict=True, ge=1, le=100)


class PromocionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    id_vuelo: int
    id_administrador: int | None
    porcentaje: int
    creada_en: datetime
    activa: bool
