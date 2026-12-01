"""Esquemas de `GET /recomendaciones` (HU43). Contrato: `frontend/docs/CONTRATO_SPRINT4.md`."""
from typing import Literal

from pydantic import BaseModel, Field

from app.modules.vuelos.schemas import VueloOut


class RecomendacionItem(BaseModel):
    vuelo: VueloOut = Field(description="Proximo vuelo programado de la ruta, con `precio_efectivo` y promocion vigente.")
    puntaje: float = Field(description="0-1. Mitad por las compras de la ruta y mitad por las busquedas. 0 en «Populares».")
    compras: int = Field(description="Compras del cliente en esta ruta (una compra cuenta una vez, sin importar los tiquetes).")
    busquedas: int = Field(description="Busquedas del cliente con esta ruta (origen y destino).")
    motivo: str = Field(description="Texto corto para mostrar: por que se sugiere.")


class RecomendacionOut(BaseModel):
    tipo: Literal["personalizada", "populares"] = Field(
        description="`populares` cuando el cliente no tiene historial util: la pantalla debe decirlo, no presentarlo como personal."
    )
    etiqueta: str = Field(description="Titulo sugerido: «Recomendados para ti» o «Rutas populares».")
    mensaje: str | None = Field(None, description="Explicacion cuando `tipo` es `populares`.")
    items: list[RecomendacionItem]
