"""Chatbot de vuelos (HU44-HU46). Solo `cliente` con sesion (D5); administrador y root reciben 403.

Sin estado: el historial viaja en cada peticion (opcional) y nada se guarda ni se registra en logs (D6).
El bot no ejecuta compras ni pagos.
"""
from fastapi import APIRouter, Depends

from app.core.deps import DbSession, require_roles
from app.modules.chatbot import service
from app.modules.chatbot.schemas import ChatbotMensajeIn, ChatbotMensajeOut

router = APIRouter(tags=["Chatbot"])


@router.post("/chatbot/mensajes", response_model=ChatbotMensajeOut)
def enviar_mensaje(datos: ChatbotMensajeIn, db: DbSession, cliente=Depends(require_roles("cliente"))):
    """Responde un mensaje del cliente: consulta vuelos reales, corrige rutas y orienta sobre busqueda y compra."""
    return service.responder(db, datos.mensaje, datos.historial)
