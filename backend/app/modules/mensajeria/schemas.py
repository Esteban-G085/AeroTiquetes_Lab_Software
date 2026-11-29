"""
Schemas de Mensajeria (Sprint 3, HU32 y HU33). Contrato: `frontend/docs/CONTRATO_SPRINT3.md` §6.

Muro asincrono cliente -> administradores (no es un chat en tiempo real). El administrador no inicia
mensajes: solo responde. Las tablas `mensaje` y `respuesta` existen desde la migracion `007_noticias`.
"""
from datetime import datetime

from pydantic import BaseModel, Field, field_validator

ASUNTO_MIN, ASUNTO_MAX = 5, 120
CONTENIDO_MIN, CONTENIDO_MAX = 10, 1000
RESPUESTA_MIN, RESPUESTA_MAX = 5, 1000


def _limpio(valor: str) -> str:
    return " ".join(valor.split()) if "\n" not in valor else "\n".join(" ".join(l.split()) for l in valor.strip().splitlines())


class MensajeIn(BaseModel):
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


class Persona(BaseModel):
    nombre: str


class RespuestaOut(BaseModel):
    contenido: str
    creada_en: datetime
    administrador: Persona | None = Field(None, description="Quien respondio (null si esa cuenta de administrador ya no existe).")


class MensajeOut(BaseModel):
    id: int
    asunto: str
    contenido: str
    creado_en: datetime
    autor: Persona
    respuesta: RespuestaOut | None = Field(None, description="null = sin respuesta todavia.")
