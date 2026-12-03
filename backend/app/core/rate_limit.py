"""Limitador de tasa simple en memoria para endpoints sensibles (A1/M7).

Almacena marcas de tiempo por clave (IP o identificador) y rechaza peticiones
que superen el umbral dentro de la ventana de tiempo. No persiste entre
reinicios: es un disuasorio contra fuerza bruta, no un sistema de cuota exacto.

Solo se aplica en producción (`APP_ENV=produccion`); en desarrollo y pruebas no
filtra, para no interferir con la suite ni con el desarrollo local.
"""
import time
from collections import defaultdict
from threading import Lock

from app.core.config import get_settings
from app.core.errors import AppError
from fastapi import status

settings = get_settings()


class _Ventana:
    """Ventana deslizante de marcas de tiempo para una clave."""

    def __init__(self) -> None:
        self._marcas: list[float] = []
        self._lock = Lock()

    def intento(self, ahora: float, ventana_seg: int, max_intentos: int) -> bool:
        """Registra un intento y devuelve True si esta dentro del limite."""
        with self._lock:
            # Elimina marcas fuera de la ventana.
            self._marcas = [m for m in self._marcas if ahora - m < ventana_seg]
            if len(self._marcas) >= max_intentos:
                return False
            self._marcas.append(ahora)
            return True


class RateLimiter:
    """Controla el numero de peticiones por clave en una ventana de tiempo."""

    def __init__(self, max_intentos: int, ventana_seg: int) -> None:
        self.max_intentos = max_intentos
        self.ventana_seg = ventana_seg
        self._ventanas: dict[str, _Ventana] = defaultdict(_Ventana)
        self._lock = Lock()

    def __call__(self, clave: str) -> None:
        # Fuera de produccion no se aplica (evita bloquear la suite de pruebas y el
        # desarrollo local; en produccion un balanceador de carga puede sumarse al
        # disuasorio de fuerza bruta).
        if not settings.es_produccion:
            return
        ahora = time.time()
        with self._lock:
            ventana = self._ventanas[clave]
        if not ventana.intento(ahora, self.ventana_seg, self.max_intentos):
            raise AppError(
                "Demasiadas peticiones. Espera un momento e intenta de nuevo.",
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                code="limite_tasa_excedido",
            )


# Login: 5 intentos por minuto por IP (fuerza bruta de credenciales).
rate_limite_login = RateLimiter(max_intentos=5, ventana_seg=60)

# Check-in rapido publico: 20 peticiones por minuto por IP (evita scraping / fuerza bruta
# sobre codigos de reserva y documentos).
rate_limite_checkin_rapido = RateLimiter(max_intentos=20, ventana_seg=60)
