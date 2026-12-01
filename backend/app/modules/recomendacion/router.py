"""Recomendaciones de vuelos (HU43). Solo `cliente` con sesion (D5/D10: administrador y root reciben 403)."""
from fastapi import APIRouter, Depends, Query

from app.core.deps import DbSession, require_roles
from app.modules.recomendacion import service
from app.modules.recomendacion.schemas import RecomendacionOut

router = APIRouter(tags=["Recomendaciones"])


@router.get("/recomendaciones", response_model=RecomendacionOut)
def consultar_recomendaciones(
    db: DbSession,
    limite: int = Query(service.LIMITE_POR_DEFECTO, ge=1, le=service.LIMITE_MAXIMO),
    cliente=Depends(require_roles("cliente")),
):
    """Rutas sugeridas para el cliente: 50 % sus compras y 50 % sus busquedas (ver `service.py`).

    Solo vuelos `programado` con salida futura y sin escalas. Sin historial util devuelve `tipo: populares`.
    """
    return service.recomendar(db, cliente.id, limite=limite)
