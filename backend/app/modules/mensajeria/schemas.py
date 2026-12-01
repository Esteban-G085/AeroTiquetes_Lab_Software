"""
Schemas de Mensajería (HU32, HU33; chat de soporte).

`mensaje` es la cabecera del hilo y `mensaje_entrada` guarda cada intervención. Se conservan
`MensajeOut.respuesta` y `POST /admin/mensajes/{id}/respuesta` como contrato heredado; el chat nuevo
usa `entradas`, `estado` y motivos predefinidos.
"""
from datetime import datetime
from enum import Enum

from pydantic import BaseModel, Field, field_validator

from app.modules.noticias.models import EstadoChat, LadoEntrada, MotivoChat

ASUNTO_MIN, ASUNTO_MAX = 5, 120
CONTENIDO_MIN, CONTENIDO_MAX = 10, 1000
RESPUESTA_MIN, RESPUESTA_MAX = 5, 1000
ENTRADA_MIN, ENTRADA_MAX = 1, 1000


def _limpio(valor: str) -> str:
    return " ".join(valor.split()) if "\n" not in valor else "\n".join(" ".join(l.split()) for l in valor.strip().splitlines())


class MensajeIn(BaseModel):
    motivo: MotivoChat = MotivoChat.OTRO  # compatible con clientes que aún no envían motivo
    asunto: str = Field(min_length=ASUNTO_MIN, max_length=ASUNTO_MAX)
    contenido: str = Field(min_length=CONTENIDO_MIN, max_length=CONTENIDO_MAX)

    @field_validator("asunto", "contenido")
    @classmethod
    def _sin_espacios_sobrantes(cls, v: str) -> str:
        v = _limpio(v)
        if not v:
            raise ValueError("Es obligatorio.")
        return v

    @field_validator("asunto")
    @classmethod
    def _largo_asunto(cls, v: str) -> str:
        if not ASUNTO_MIN <= len(v) <= ASUNTO_MAX:
            raise ValueError(f"Debe tener entre {ASUNTO_MIN} y {ASUNTO_MAX} caracteres.")
        return v

    @field_validator("contenido")
    @classmethod
    def _largo_contenido(cls, v: str) -> str:
        if not CONTENIDO_MIN <= len(v) <= CONTENIDO_MAX:
            raise ValueError(f"Debe tener entre {CONTENIDO_MIN} y {CONTENIDO_MAX} caracteres.")
        return v


class RespuestaIn(BaseModel):
    contenido: str = Field(min_length=RESPUESTA_MIN, max_length=RESPUESTA_MAX)

    @field_validator("contenido")
    @classmethod
    def _limpiar(cls, v: str) -> str:
        v = _limpio(v)
        if len(v) < RESPUESTA_MIN:
            raise ValueError(f"Debe tener al menos {RESPUESTA_MIN} caracteres.")
        return v


class EntradaIn(BaseModel):
    contenido: str = Field(min_length=ENTRADA_MIN, max_length=ENTRADA_MAX)

    @field_validator("contenido")
    @classmethod
    def _limpiar(cls, v: str) -> str:
        v = _limpio(v)
        if not ENTRADA_MIN <= len(v) <= ENTRADA_MAX:
            raise ValueError(f"Debe tener entre {ENTRADA_MIN} y {ENTRADA_MAX} caracteres.")
        return v


class Persona(BaseModel):
    nombre: str


class RespuestaOut(BaseModel):
    contenido: str
    creada_en: datetime
    administrador: Persona | None = Field(None, description="Quien respondio (null si esa cuenta ya no existe).")


class EntradaOut(BaseModel):
    id: int
    lado: LadoEntrada
    contenido: str
    creado_en: datetime
    administrador: Persona | None = None


class MensajeOut(BaseModel):
    """Contrato heredado (un mensaje con su respuesta), ampliado con los datos del chat."""

    id: int
    motivo: MotivoChat = MotivoChat.OTRO
    asunto: str
    contenido: str
    creado_en: datetime
    autor: Persona
    respuesta: RespuestaOut | None = None
    estado: EstadoChat = EstadoChat.ABIERTO
    cerrado_en: datetime | None = None
    ultima_entrada: EntradaOut | None = None
    total_entradas: int = 0
    sin_respuesta_admin: bool = True


class ConversacionOut(BaseModel):
    id: int
    motivo: MotivoChat
    asunto: str
    estado: EstadoChat
    creado_en: datetime
    cerrado_en: datetime | None = None
    autor: Persona
    cerrado_por: Persona | None = None
    entradas: list[EntradaOut] = Field(default_factory=list)


class FiltrosChat(str, Enum):
    """Valores que aceptan los filtros de estado (`abierto`, `cerrado`, `todos`)."""

    ABIERTOS = "abierto"
    CERRADOS = "cerrado"
    TODOS = "todos"


class PaginaMensajes(BaseModel):
    total: int
    pagina: int
    tamano: int
    items: list[MensajeOut]

class BandejaStats(BaseModel):
    total: int
    abiertos: int
    cerrados: int
    sin_responder: int
    respondidos: int
