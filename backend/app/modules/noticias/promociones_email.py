"""Aviso SMTP a suscriptores activos únicamente al crear una promoción (HU40)."""
import html
from urllib.parse import urlencode
from zoneinfo import ZoneInfo

from sqlalchemy import select

from app.core import email as email_module
from app.core.config import get_settings
from app.core.db import session_scope
from app.modules.noticias.models import Suscripcion
from app.modules.noticias.service import logger
from app.modules.vuelos.models import Promocion, Vuelo, aplicar_descuento


def notificar_promocion(id_promocion: int) -> int:
    """Devuelve envíos aceptados por SMTP, no confirma recepción en el buzón."""
    try:
        with session_scope() as db:
            p = db.get(Promocion, id_promocion)
            if p is None:
                return 0
            v = db.get(Vuelo, p.id_vuelo)
            if v is None:
                return 0
            vuelo_id = v.id
            titulo = f"Promoción {p.porcentaje}% - {v.codigo}"
            ruta = f"{v.origen.nombre} → {v.destino.nombre}"
            salida = v.salida_utc.astimezone(ZoneInfo(v.origen.zona_horaria))
            precio = aplicar_descuento(v.costo, p.porcentaje)
            detalle = (f"{ruta}. Tarifa económica anunciada: ${precio:,} COP. "
                       f"Salida: {salida:%d/%m/%Y %H:%M %Z}. "
                       "Consulta el precio y la vigencia actuales antes de comprar; sujetos a disponibilidad.")
            destinatarios = db.execute(select(Suscripcion.correo, Suscripcion.token_cancelacion)
                                       .where(Suscripcion.activa.is_(True))).all()
        frontend = get_settings().FRONTEND_URL.rstrip("/")
        enviados = 0
        for correo, token in destinatarios:
            try:
                enlace = f"{frontend}/cancelar-suscripcion?{urlencode({'token': token})}"
                cuerpo = email_module._plantilla(
                    titulo=html.escape(titulo),
                    mensaje_html=(f'{html.escape(detalle)}<br><br>Recibes este correo por tu suscripción. '
                                  f'<a href="{html.escape(enlace, quote=True)}">Cancelar suscripción</a>'),
                    boton_texto="Consultar vuelo", boton_url=f"{frontend}/vuelos/{vuelo_id}")
                email_module._enviar(correo, titulo, cuerpo)
                enviados += 1
            except Exception:
                logger.warning("No se pudo enviar el aviso de promoción %s a un suscriptor", id_promocion)
        return enviados
    except Exception:
        logger.warning("No se pudo preparar el aviso de promoción %s", id_promocion)
        return 0
