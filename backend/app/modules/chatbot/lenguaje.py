"""Lectura del español para el chatbot (B1-28): ciudades, fechas, precios y palabras clave.

Todo es determinista (D7): normalizacion de texto, coincidencia exacta o casi exacta con el catalogo `ciudad`
y expresiones regulares. No hay modelos de lenguaje ni servicios externos.
"""
import re
import unicodedata
from dataclasses import dataclass, field
from datetime import date, timedelta
from difflib import SequenceMatcher

# Apodos y escrituras comunes que no son el nombre del catalogo (clave ya normalizada).
ALIAS_CIUDADES = {
    "medallo": "MDE", "bogota dc": "BOG", "bogota d c": "BOG", "santiago de cali": "CLO",
    "nueva york": "NYC", "new york": "NYC", "ny": "NYC", "baires": "BUE", "bs as": "BUE",
    "cucuta": "CUC", "san andres islas": "ADZ", "isla de san andres": "ADZ",
}

MESES = {
    "enero": 1, "febrero": 2, "marzo": 3, "abril": 4, "mayo": 5, "junio": 6, "julio": 7,
    "agosto": 8, "septiembre": 9, "setiembre": 9, "octubre": 10, "noviembre": 11, "diciembre": 12,
}

NOMBRES_MESES = ("enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre",
                 "noviembre", "diciembre")

# Palabras que pueden seguir a «a / de / desde ...» sin ser una ciudad (para no confundirlas con una ciudad desconocida).
NO_CIUDAD = {
    "hoy", "manana", "pasado", "el", "la", "los", "las", "un", "una", "mi", "mis", "tu", "primera", "economica",
    "clase", "ida", "vuelta", "las", "esta", "ese", "esa", "este", "semana", "mes", "fin", "tarde", "noche",
    "ahi", "alli", "aqui", "donde", "cuando", "como", "que", "cual", "cuanto", "precio", "menos", "mas", "tiquete",
    "vuelo", "vuelos", "pasaje", "pasajes", "boleto", "boletos", "viajar", "viaje", "volar", "ir", "salir", "mi",
    "lunes", "martes", "miercoles", "jueves", "viernes", "sabado", "domingo", "mil", "millon", "millones", "cop",
    "pesos", "persona", "personas", "mejor", "barato", "rapido", "corto", "directo", "ya", "ahora", "pronto",
    *MESES,
}


def normalizar(texto: str) -> str:
    """Minusculas, sin tildes ni signos; palabras separadas por un espacio."""
    t = unicodedata.normalize("NFKD", texto)
    t = "".join(c for c in t if not unicodedata.combining(c)).lower()
    return " ".join(re.sub(r"[^a-z0-9]+", " ", t).split())


@dataclass
class Ciudad:
    codigo: str
    nombre: str
    pais: str
    capital: bool
    grupo: str | None  # "colombia" | "exterior" | None
    clave: str = field(init=False)

    def __post_init__(self):
        self.clave = normalizar(self.nombre)


@dataclass
class Mencion:
    ciudad: Ciudad
    inicio: int  # indice de palabra (en el texto normalizado)
    fin: int  # exclusivo
    rol: str | None = None  # "origen" | "destino" | None


_ORIGEN = {"desde", "de", "saliendo", "salgo", "salir", "parto"}
_DESTINO = {"a", "hacia", "para", "hasta", "rumbo", "destino", "ir", "voy", "llegar", "llegando"}


def _similitud(a: str, b: str) -> float:
    return SequenceMatcher(None, a, b).ratio()


def encontrar_ciudades(texto: str, catalogo: list[Ciudad]) -> list[Mencion]:
    """Ciudades nombradas, en orden de aparicion y sin solaparse.

    Acepta el nombre (sin tildes, tolerando un error de escritura si el nombre tiene 6+ letras), un apodo
    de `ALIAS_CIUDADES` o el codigo escrito en MAYUSCULAS (BOG). Asigna `rol` mirando la palabra que precede.
    """
    palabras = normalizar(texto).split()
    por_clave = {c.clave: c for c in catalogo}
    por_codigo = {c.codigo: c for c in catalogo}
    candidatas: list[tuple[float, int, int, Ciudad]] = []  # (calidad, inicio, fin, ciudad)

    for ciudad in catalogo:
        k = len(ciudad.clave.split())
        for i in range(len(palabras) - k + 1):
            ventana = " ".join(palabras[i : i + k])
            if ventana == ciudad.clave:
                candidatas.append((1.0, i, i + k, ciudad))
            elif len(ciudad.clave) >= 6 and _similitud(ventana, ciudad.clave) >= 0.88:
                candidatas.append((_similitud(ventana, ciudad.clave), i, i + k, ciudad))
    for alias, codigo in ALIAS_CIUDADES.items():
        k = len(alias.split())
        ciudad = por_codigo.get(codigo)
        if ciudad is None:
            continue
        for i in range(len(palabras) - k + 1):
            if " ".join(palabras[i : i + k]) == alias:
                candidatas.append((1.0, i, i + k, ciudad))
    # Codigos del catalogo escritos en MAYUSCULAS, como en el buscador («BOG»).
    for token in re.findall(r"\b[A-Z]{3}\b", texto):
        ciudad = por_codigo.get(token)
        if ciudad is not None and token.lower() in palabras:
            i = palabras.index(token.lower())
            candidatas.append((1.0, i, i + 1, ciudad))

    # Elegir sin solapar: primero las de mayor calidad y mas largas.
    candidatas.sort(key=lambda c: (-c[0], -(c[2] - c[1]), c[1]))
    elegidas: list[Mencion] = []
    ocupadas: set[int] = set()
    for _, i, f, ciudad in candidatas:
        rango = set(range(i, f))
        if rango & ocupadas or any(m.ciudad.codigo == ciudad.codigo for m in elegidas):
            continue
        ocupadas |= rango
        elegidas.append(Mencion(ciudad, i, f))
    elegidas.sort(key=lambda m: m.inicio)

    for n, m in enumerate(elegidas):
        previa = palabras[m.inicio - 1] if m.inicio > 0 else ""
        previa2 = palabras[m.inicio - 2] if m.inicio > 1 else ""
        if previa in _DESTINO or (previa2 in _DESTINO and previa in {"a", "la", "el"}):
            m.rol = "destino"
        elif previa in _ORIGEN:
            m.rol = "origen"
    # «Bogota Medellin» / «de Bogota a Medellin» sin marcas claras: primera = origen, segunda = destino.
    if len(elegidas) >= 2:
        if elegidas[0].rol is None and elegidas[1].rol in (None, "destino"):
            elegidas[0].rol = "origen"
        if elegidas[1].rol is None and elegidas[0].rol == "origen":
            elegidas[1].rol = "destino"
    return elegidas


def ciudad_desconocida(texto: str, catalogo: list[Ciudad]) -> str | None:
    """Nombre tras «a / hacia / hasta / desde / para» que no es ciudad del catalogo ni palabra comun.

    Con «a» se exige mayuscula inicial («a Tokio») para no confundir «a bajo costo». Sirve para avisar
    «no tengo vuelos a Tokio» en lugar de ignorar el destino.
    """
    conocidas = {c.clave for c in catalogo} | set(ALIAS_CIUDADES)
    codigos = {c.codigo for c in catalogo}
    for m in re.finditer(
        r"\b(a|hacia|hasta|desde|para)\s+([A-Za-zÁÉÍÓÚÜáéíóúüÑñ]{3,}(?:\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+){0,2})", texto
    ):
        marca, nombre = m[1], m[2]
        primera = nombre.split()[0]
        if primera in codigos:  # codigo escrito en mayusculas («a MDE»)
            continue
        if marca == "a" and not primera[0].isupper():
            continue
        clave = normalizar(nombre)
        if clave.split()[0] in NO_CIUDAD or any(clave.startswith(c) for c in conocidas):
            continue
        if any(similar >= 0.88 for similar in (_similitud(clave, c) for c in conocidas if len(c) >= 6)):
            continue
        return nombre
    return None


# --- Fechas ---------------------------------------------------------------------------------------------------
def leer_fecha(texto: str, hoy: date) -> date | None | str:
    """Fecha pedida: `date`, o `"invalida"` si es imposible (30 de febrero), o None si no hay.

    Entiende «hoy», «mañana», «pasado mañana», `2026-12-15`, `15/12/2026`, `15/12`, `15 de diciembre` y
    `15 de diciembre de 2026`. Sin año usa el proximo 15 de diciembre que no haya pasado.
    """
    t = normalizar(texto)
    if re.search(r"\bpasado manana\b", t):
        return hoy + timedelta(days=2)
    if re.search(r"\bmanana\b", t):
        return hoy + timedelta(days=1)
    if re.search(r"\bhoy\b", t):
        return hoy
    m = re.search(r"\b(20\d{2}) (\d{1,2}) (\d{1,2})\b", t)  # 2026-12-15 (normalizado: separadores = espacio)
    if m:
        return _fecha(int(m[1]), int(m[2]), int(m[3]))
    m = re.search(r"\b(\d{1,2}) de (" + "|".join(MESES) + r")(?: de (20\d{2}))?\b", t)
    if m:
        return _con_anio(int(m[1]), MESES[m[2]], int(m[3]) if m[3] else None, hoy)
    m = re.search(r"\b(\d{1,2}) (\d{1,2}) (20\d{2})\b", t)  # 15/12/2026
    if m:
        return _fecha(int(m[3]), int(m[2]), int(m[1]))
    m = re.search(r"(?<!\d)(\d{1,2})/(\d{1,2})(?!\d|/)", texto)  # 15/12
    if m and int(m[2]) <= 12 and int(m[1]) <= 31:
        return _con_anio(int(m[1]), int(m[2]), None, hoy)
    return None


def _fecha(anio: int, mes: int, dia: int):
    try:
        return date(anio, mes, dia)
    except ValueError:
        return "invalida"


def _con_anio(dia: int, mes: int, anio: int | None, hoy: date):
    if anio is not None:
        return _fecha(anio, mes, dia)
    candidata = _fecha(hoy.year, mes, dia)
    if candidata == "invalida":
        return candidata
    if candidata < hoy:
        return _fecha(hoy.year + 1, mes, dia)
    return candidata


# --- Precio, clase, orden ------------------------------------------------------------------------------------
_TOPE = r"(?:menos de|maximo|hasta|no mas de|por debajo de|presupuesto de|tope de|max)"


def leer_precio_maximo(texto: str) -> int | None:
    """Tope de precio en COP: «menos de 500000», «maximo 500.000», «hasta 600 mil», «no mas de 1 millon»."""
    t = texto.lower()
    t = unicodedata.normalize("NFKD", t)
    t = "".join(c for c in t if not unicodedata.combining(c))
    m = re.search(_TOPE + r"\s*\$?\s*(\d[\d.,]*)\s*(mil|k|millon(?:es)?)?", t)
    if not m:
        return None
    numero = m[1].replace(".", "").replace(",", "")
    if not numero.isdigit():
        return None
    valor = int(numero)
    unidad = m[2] or ""
    if unidad in {"mil", "k"}:
        valor *= 1000
    elif unidad.startswith("millon"):
        valor *= 1_000_000
    return valor if 0 < valor < 10**10 else None


def leer_clase(texto: str) -> str | None:
    t = normalizar(texto)
    if re.search(r"\bprimera\b", t):
        return "primera"
    if re.search(r"\b(economica|turista|economico)\b", t):
        return "economica"
    return None


def leer_orden(texto: str) -> str | None:
    t = normalizar(texto)
    if re.search(r"\b(barato|baratos|economico|mas barato|menor precio|menos costoso)\b", t) and "clase" not in t:
        return "precio_asc"
    if re.search(r"\b(rapido|rapidos|mas corto|menor duracion|menos tiempo)\b", t):
        return "duracion_asc"
    return None


def tiene(texto: str, *patrones: str) -> bool:
    """True si alguna expresion (sobre el texto normalizado) aparece como palabra/frase."""
    t = normalizar(texto)
    return any(re.search(p, t) for p in patrones)
