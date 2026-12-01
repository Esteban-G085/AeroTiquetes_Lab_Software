"""Esquemas de `POST /chatbot/mensajes` (HU44-HU46). Contrato: `frontend/docs/CONTRATO_SPRINT4.md`."""
from typing import Literal

from pydantic import BaseModel, Field, field_validator

from app.modules.vuelos.schemas import VueloOut

MENSAJE_MAX = 500
HISTORIAL_MAX = 20


class TurnoChat(BaseModel):
    """Un turno previo de la conversacion. El front lo guarda solo en la sesion (D6)."""

    rol: Literal["usuario", "bot"]
    texto: str = Field(max_length=2000)


class ChatbotMensajeIn(BaseModel):
    mensaje: str = Field(description=f"Lo que escribe el cliente (1-{MENSAJE_MAX} caracteres).")
    historial: list[TurnoChat] = Field(
        default_factory=list, max_length=HISTORIAL_MAX,
        description="Turnos anteriores de la sesion (opcional). Sirve para completar origen/destino/fecha dichos antes.",
    )

    @field_validator("mensaje")
    @classmethod
    def _mensaje_valido(cls, v: str) -> str:
        v = " ".join(v.split())
        if not v:
            raise ValueError("Escribe un mensaje.")
        if len(v) > MENSAJE_MAX:
            raise ValueError(f"El mensaje no puede superar {MENSAJE_MAX} caracteres.")
        return v


class EnlaceChat(BaseModel):
    texto: str
    ruta: str = Field(description="Ruta de la aplicacion web (con query si aplica), p. ej. `/vuelos/12`.")


class CiudadChat(BaseModel):
    codigo: str
    nombre: str
    pais: str


class ChatbotMensajeOut(BaseModel):
    intencion: str = Field(
        description="saludo | ayuda | buscar_vuelos | vuelos_disponibles | ruta_invalida | ciudad_desconocida | "
        "pedir_datos | ciudades_disponibles | orientacion_busqueda | orientacion_compra | compra_no_permitida | "
        "despedida | no_entendido"
    )
    respuesta: str
    vuelos: list[VueloOut] = Field(default_factory=list, description="Vuelos reales (maximo 5), con `precio_efectivo`.")
    sugerencias: list[str] = Field(default_factory=list, description="Frases cortas que el widget muestra como botones.")
    enlaces: list[EnlaceChat] = Field(default_factory=list, description="Enlaces al flujo normal (buscador, detalle, compra).")
    ciudades: list[CiudadChat] = Field(default_factory=list, description="Ciudades disponibles cuando la ruta pedida no es valida.")
