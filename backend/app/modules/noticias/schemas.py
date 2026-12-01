"""Contratos de Noticias y suscripciones (Sprint 2, B2-15)."""
from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from typing import Literal


class CiudadNoticia(BaseModel):
    ciudad: str
    codigo: str


class NoticiaOut(BaseModel):
    id: int
    tipo: str
    titulo: str | None = None
    contenido: str | None = None
    # Una noticia manual del administrador no tiene vuelo asociado (B2-15 / HU11).
    vuelo_id: int | None = None
    origen: CiudadNoticia
    destino: CiudadNoticia
    salida: datetime
    salida_zona: str
    precio: int
    moneda: str = "COP"
    imagen_url: str | None = None
    publicada_en: datetime
    vigente_hasta: datetime
    descuento_pct: int | None = None
    precio_original: int | None = None


class PaginaNoticias(BaseModel):
    total: int
    pagina: int
    tamano: int
    items: list[NoticiaOut]


class NoticiaCrear(BaseModel):
    """Cuerpo de `POST /admin/noticias`. El administrador crea una noticia manualmente."""
    id_vuelo: int | None = Field(None, description="Vuelo al que esta vinculada la noticia (opcional).")
    tipo: str = Field("vuelo", max_length=20, description="Tipo de noticia.")
    titulo: str | None = Field(None, max_length=200, description="Titulo de la noticia.")
    contenido: str | None = Field(None, max_length=10000, description="Contenido/cuerpo de la noticia.")
    imagen_url: str | None = Field(None, max_length=500, description="URL de la imagen alusiva.")
    vigente_hasta: datetime | None = Field(None, description="Fecha hasta la que esta vigente (si se omite, 8 dias desde ahora).")

    @field_validator("tipo", "titulo", "contenido", "imagen_url", mode="before")
    @classmethod
    def limpiar_texto(cls, valor):
        if isinstance(valor, str):
            valor = valor.strip()
            if not valor:
                raise ValueError("No puede estar vacío; use null para un campo opcional.")
        return valor

    @field_validator("vigente_hasta")
    @classmethod
    def validar_zona(cls, valor):
        if valor is not None and valor.utcoffset() is None:
            raise ValueError("Se requiere zona horaria.")
        return valor


class SuscripcionOut(BaseModel):
    suscrito: bool
    correo: str | None = None


class CancelarPorToken(BaseModel):
    token: str = Field(min_length=10, max_length=64, description="El `token` del enlace del correo.")


class SuscripcionCrear(BaseModel):
    correo: EmailStr


class NoticiaEditar(NoticiaCrear):
    model_config = ConfigDict(extra="forbid")

class NoticiaGestionOut(NoticiaOut):
    estado: Literal["vigente", "vencida", "eliminada"]
    vigente_hasta_efectiva: datetime
    eliminada_en: datetime | None = None
    creado_por: int | None = None
    actualizado_en: datetime | None = None
    actualizado_por: int | None = None

class PaginaNoticiasGestion(BaseModel):
    total: int
    pagina: int
    tamano: int
    items: list[NoticiaGestionOut]
