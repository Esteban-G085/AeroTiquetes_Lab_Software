"""Chatbot de vuelos (HU44-HU46): motor determinista de intenciones, sin servicios externos (D7).

Que hace: consultar vuelos reales (reutiliza `vuelos.service.buscar_vuelos`, el mismo servicio de `GET /vuelos`),
corregir rutas que no existen, y explicar como buscar y como comprar. Que NO hace: ejecutar compras, reservas ni
pagos, tocar la billetera, ni guardar la conversacion (D6: el historial vive solo en el front durante la sesion;
aqui nada se persiste ni se escribe en logs).

Flujo: leer lo dicho (ciudades, fecha, precio, clase) -> completar lo que falte con los turnos previos ->
decidir la intencion -> armar la respuesta con datos reales.
"""
import re
from dataclasses import dataclass
from datetime import date, datetime, timezone
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.chatbot import lenguaje as L
from app.modules.chatbot.schemas import ChatbotMensajeOut, CiudadChat, EnlaceChat, TurnoChat
from app.modules.vuelos import service as vuelos_service
from app.modules.vuelos.models import EstadoVuelo, Vuelo
from app.modules.vuelos.schemas import ClaseVuelo, OrdenVuelos, PaginaVuelos, vuelo_con_promocion

MAX_VUELOS = 5
TURNOS_PREVIOS = 6  # cuantos mensajes anteriores del cliente se releen para completar datos
TZ_COLOMBIA = ZoneInfo("America/Bogota")
_DIAS = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"]
_MESES_ABR = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]

SUGERENCIAS_BASE = [
    "¿Qué vuelos hay disponibles?",
    "¿Cómo busco un vuelo?",
    "¿Cómo compro un tiquete?",
    "¿Qué ciudades tienen vuelos?",
]
AVISO_APOYO = "Recuerda: soy un apoyo informativo; la compra y el pago los haces tú en la página."


# ---------------------------------------------------------------------------------------------------------------
# Catalogo y rutas
# ---------------------------------------------------------------------------------------------------------------
def _catalogo(db: Session) -> list[L.Ciudad]:
    return [
        L.Ciudad(c.codigo, c.nombre, c.pais, bool(c.es_capital_departamento),
                 c.grupo_internacional.value if c.grupo_internacional is not None else None)
        for c in vuelos_service.listar_ciudades(db)
    ]


def ruta_valida(o: L.Ciudad, d: L.Ciudad) -> tuple[bool, str]:
    """Misma regla que la programacion de vuelos (D5): nacional entre capitales; internacional entre una ciudad
    del grupo `colombia` y una del `exterior`."""
    if o.codigo == d.codigo:
        return False, "el origen y el destino deben ser distintos"
    if o.capital and d.capital:
        return True, ""
    if {o.grupo, d.grupo} == {"colombia", "exterior"}:
        return True, ""
    return False, "no operamos esa ruta"


def permitidas_desde(ciudad: L.Ciudad, catalogo: list[L.Ciudad]) -> list[L.Ciudad]:
    return [c for c in catalogo if c.codigo != ciudad.codigo and ruta_valida(ciudad, c)[0]]


def _ciudades_out(ciudades: list[L.Ciudad]) -> list[CiudadChat]:
    return [CiudadChat(codigo=c.codigo, nombre=c.nombre, pais=c.pais) for c in ciudades]


def _nombres(ciudades: list[L.Ciudad]) -> str:
    return ", ".join(c.nombre for c in ciudades)


# ---------------------------------------------------------------------------------------------------------------
# Lo que dijo el cliente
# ---------------------------------------------------------------------------------------------------------------
@dataclass
class Datos:
    origen: L.Ciudad | None = None
    destino: L.Ciudad | None = None
    fecha: date | str | None = None  # date, o "invalida"
    precio_max: int | None = None
    clase: str | None = None
    orden: str | None = None
    desconocida: str | None = None  # ciudad pedida que no esta en el catalogo
    codigo_vuelo: str | None = None
    hubo_ciudad: bool = False  # el mensaje actual nombro alguna ciudad


def _leer(texto: str, catalogo: list[L.Ciudad], hoy: date, previos: Datos | None = None) -> Datos:
    """Lee un mensaje y lo suma a lo dicho antes (lo nuevo reemplaza a lo anterior)."""
    d = Datos(**vars(previos)) if previos else Datos()
    d.desconocida = None
    d.codigo_vuelo = None
    d.hubo_ciudad = False

    menciones = L.encontrar_ciudades(texto, catalogo)
    d.hubo_ciudad = bool(menciones)
    for m in menciones:
        if m.rol == "origen":
            d.origen = m.ciudad
        elif m.rol == "destino":
            d.destino = m.ciudad
        elif len(menciones) == 1:
            # Una ciudad suelta: completa lo que falte; si no falta nada, es el destino.
            if d.destino is not None and d.origen is None and d.destino.codigo != m.ciudad.codigo:
                d.origen = m.ciudad
            elif d.origen is not None and d.destino is None and d.origen.codigo != m.ciudad.codigo:
                d.destino = m.ciudad
            else:
                d.destino = m.ciudad
    d.desconocida = L.ciudad_desconocida(texto, catalogo)

    fecha = L.leer_fecha(texto, hoy)
    if fecha is not None:
        d.fecha = fecha
    tope = L.leer_precio_maximo(texto)
    if tope is not None:
        d.precio_max = tope
    clase = L.leer_clase(texto)
    if clase is not None:
        d.clase = clase
    orden = L.leer_orden(texto)
    if orden is not None:
        d.orden = orden
    m = re.search(r"\bAT[- ]?(\d{1,5})\b", texto, flags=re.IGNORECASE)
    if m:
        d.codigo_vuelo = f"AT-{int(m[1]):04d}"
    return d


def _turnos_cliente(historial: list[TurnoChat]) -> list[str]:
    return [t.texto for t in historial if t.rol == "usuario"][-TURNOS_PREVIOS:]


# ---------------------------------------------------------------------------------------------------------------
# Formato de salida
# ---------------------------------------------------------------------------------------------------------------
def _cop(valor: int) -> str:
    return "$" + f"{valor:,}".replace(",", ".")


def _linea_vuelo(v) -> str:
    local = v.salida_utc.astimezone(ZoneInfo(v.origen.zona_horaria))
    cuando = f"{_DIAS[local.weekday()]} {local.day} {_MESES_ABR[local.month - 1]} {local:%H:%M}"
    horas, minutos = divmod(v.duracion_min, 60)
    duracion = f"{horas} h {minutos:02d} min" if horas else f"{minutos} min"
    precio = _cop(v.precio_efectivo)
    promo = f" (-{v.promocion.porcentaje} %)" if v.promocion is not None else ""
    return f"• {v.codigo} · {v.origen.nombre} → {v.destino.nombre} · sale {cuando} (hora de {v.origen.nombre}) · {duracion} · {precio}{promo}"


def _enlaces_vuelos(vuelos) -> list[EnlaceChat]:
    return [EnlaceChat(texto=f"Ver detalle de {v.codigo}", ruta=f"/vuelos/{v.id}") for v in vuelos]


def _ruta_buscador(d: Datos) -> str:
    q = []
    if d.origen:
        q.append(f"origen={d.origen.codigo}")
    if d.destino:
        q.append(f"destino={d.destino.codigo}")
    if isinstance(d.fecha, date):
        q.append(f"fecha={d.fecha.isoformat()}")
    if d.clase:
        q.append(f"clase={d.clase}")
    if d.precio_max:
        q.append(f"precioMax={d.precio_max}")
    return "/" + ("?" + "&".join(q) if q else "")


def _salida(intencion: str, respuesta: str, **extra) -> ChatbotMensajeOut:
    extra.setdefault("sugerencias", SUGERENCIAS_BASE[:])
    return ChatbotMensajeOut(intencion=intencion, respuesta=respuesta, **extra)


# ---------------------------------------------------------------------------------------------------------------
# Guias (HU45 y HU46): solo explican y enlazan; nunca ejecutan
# ---------------------------------------------------------------------------------------------------------------
def guia_busqueda(d: Datos | None = None) -> ChatbotMensajeOut:
    texto = (
        "Así buscas vuelos en la página (en el buscador del inicio):\n"
        "1. Elige el origen y el destino (puedes dejar uno en «Cualquiera»).\n"
        "2. Indica la fecha de salida (se toma el día completo, en hora de Colombia).\n"
        "3. Si quieres, filtra por precio mínimo y máximo (COP) y por duración mínima y máxima (en minutos).\n"
        "4. Elige la clase (económica o primera): no oculta vuelos, solo muestra la tarifa de esa clase.\n"
        "5. Ordena por fecha, precio o duración y pulsa «Buscar».\n"
        "Solo aparecen vuelos programados que aún no han salido; los que no tienen cupo se muestran, pero no se pueden reservar.\n"
        "Yo no hago la búsqueda por ti desde aquí, pero puedo mostrarte vuelos disponibles si me dices origen, destino o fecha."
    )
    ruta = _ruta_buscador(d) if d else "/"
    return _salida(
        "orientacion_busqueda", texto,
        enlaces=[EnlaceChat(texto="Ir al buscador de vuelos", ruta=ruta)],
        sugerencias=["Vuelos de Bogotá a Medellín", "¿Cómo compro un tiquete?", "¿Qué ciudades tienen vuelos?"],
    )


def guia_compra(intencion: str = "orientacion_compra", prefijo: str = "", vuelo: Vuelo | None = None) -> ChatbotMensajeOut:
    texto = (
        prefijo
        + "Así compras un tiquete en la página:\n"
        "1. Busca un vuelo y abre su detalle.\n"
        "2. Pulsa «Reservar o comprar» y elige la clase (económica o primera).\n"
        "3. Escribe los datos de cada viajero (hasta 5 por vuelo). Si quieres, agrega el vuelo de regreso.\n"
        "4. Revisa el carrito con el total (ya con las promociones vigentes).\n"
        "5. Paga con tu billetera. Si no tienes saldo, agrégalo antes en «Mi billetera» con una tarjeta.\n"
        "Si prefieres, reserva sin pagar: la reserva retiene los cupos 24 horas. La silla la eliges después, en «Mis viajes», "
        "y el check-in se abre 24 horas antes del vuelo.\n"
        + AVISO_APOYO
    )
    enlaces = [EnlaceChat(texto="Ir al buscador de vuelos", ruta="/"),
               EnlaceChat(texto="Ver mi carrito", ruta="/carrito"),
               EnlaceChat(texto="Ir a mi billetera", ruta="/billetera")]
    if vuelo is not None:
        enlaces.insert(0, EnlaceChat(texto=f"Reservar o comprar {vuelo.codigo}", ruta=f"/comprar/{vuelo.id}"))
    return _salida(intencion, texto, enlaces=enlaces,
                   sugerencias=["¿Cómo busco un vuelo?", "¿Qué vuelos hay disponibles?"])


# ---------------------------------------------------------------------------------------------------------------
# Consulta de vuelos (HU44)
# ---------------------------------------------------------------------------------------------------------------
def _consultar(db: Session, d: Datos, *, con_fecha: bool = True):
    clase = ClaseVuelo(d.clase) if d.clase else None
    orden = OrdenVuelos(d.orden) if d.orden else OrdenVuelos.FECHA_ASC
    total, vuelos = vuelos_service.buscar_vuelos(
        db,
        origen=d.origen.codigo if d.origen else None,
        destino=d.destino.codigo if d.destino else None,
        fecha=d.fecha if con_fecha and isinstance(d.fecha, date) else None,
        precio_max=d.precio_max,
        clase=clase,
        orden=orden,
        pagina=1,
    )
    pagina = PaginaVuelos.armar(total, vuelos, 1, vuelos_service.TAMANO_PAGINA, clase=clase)
    return total, pagina.items[:MAX_VUELOS]


def _descripcion(d: Datos) -> str:
    partes = []
    if d.origen:
        partes.append(f"desde {d.origen.nombre}")
    if d.destino:
        partes.append(f"hacia {d.destino.nombre}")
    if isinstance(d.fecha, date):
        partes.append(f"el {d.fecha.day} de {L.NOMBRES_MESES[d.fecha.month - 1]} de {d.fecha.year}")
    if d.precio_max:
        partes.append(f"hasta {_cop(d.precio_max)}")
    if d.clase == "primera":
        partes.append("en primera clase")
    return " ".join(partes)


def _ruta_invalida(d: Datos, catalogo: list[L.Ciudad], motivo: str) -> ChatbotMensajeOut:
    o, dest = d.origen, d.destino
    permitidas = permitidas_desde(o, catalogo)
    texto = (
        f"No hay vuelos entre {o.nombre} y {dest.nombre}: {motivo}.\n"
        "Solo operamos vuelos nacionales entre capitales de departamento y vuelos internacionales entre "
        f"{_nombres([c for c in catalogo if c.grupo == 'colombia'])} y {_nombres([c for c in catalogo if c.grupo == 'exterior'])}.\n"
    )
    if permitidas:
        texto += f"Desde {o.nombre} puedes viajar a: {_nombres(permitidas)}."
    sugerencias = [f"Vuelos de {o.nombre} a {c.nombre}" for c in permitidas[:3]]
    return _salida("ruta_invalida", texto, ciudades=_ciudades_out(permitidas), sugerencias=sugerencias or SUGERENCIAS_BASE[:])


def _buscar(db: Session, d: Datos, catalogo: list[L.Ciudad], hoy: date) -> ChatbotMensajeOut:
    if d.desconocida:
        todas = [c for c in catalogo]
        return _salida(
            "ciudad_desconocida",
            f"No tengo vuelos con «{d.desconocida}»: esa ciudad no está entre las disponibles.\n"
            f"Estas son las ciudades con vuelos: {_nombres(todas)}.",
            ciudades=_ciudades_out(todas),
            sugerencias=["Vuelos de Bogotá a Medellín", "¿Qué vuelos hay disponibles?"],
        )
    if d.fecha == "invalida":
        return _salida("pedir_datos", "Esa fecha no existe. Dime el día con el formato 15 de diciembre o 2026-12-15.")
    if isinstance(d.fecha, date) and d.fecha < hoy:
        return _salida("pedir_datos", "Esa fecha ya pasó. Dime una fecha de hoy en adelante (por ejemplo «mañana» o «15 de diciembre»).")

    if d.origen and d.destino:
        ok, motivo = ruta_valida(d.origen, d.destino)
        if not ok:
            return _ruta_invalida(d, catalogo, motivo)

    total, vuelos = _consultar(db, d)
    intencion = "buscar_vuelos" if (d.origen or d.destino) else "vuelos_disponibles"
    descr = _descripcion(d)
    ruta = EnlaceChat(texto="Ver todos en el buscador", ruta=_ruta_buscador(d))

    if vuelos:
        cabecera = f"Encontré {total} vuelo{'s' if total != 1 else ''}"
        if descr:
            cabecera += f" {descr}"
        cabecera += f" (te muestro {'el' if len(vuelos) == 1 else 'los ' + str(len(vuelos))} más próximo{'s' if len(vuelos) != 1 else ''}):" if total > len(vuelos) or len(vuelos) > 1 else ":"
        texto = cabecera + "\n" + "\n".join(_linea_vuelo(v) for v in vuelos)
        if not (d.origen and d.destino):
            faltante = "el origen" if d.destino and not d.origen else "el destino"
            texto += f"\nSi me dices también {faltante}, afino la búsqueda."
        texto += "\nPara reservar o comprar, abre el vuelo y sigue el flujo normal."
        return _salida(intencion, texto, vuelos=vuelos, enlaces=_enlaces_vuelos(vuelos) + [ruta],
                       sugerencias=["¿Cómo compro un tiquete?", "Solo primera clase", "El más barato"])

    # Sin resultados: si fue por la fecha, mostrar los proximos de la misma ruta.
    if isinstance(d.fecha, date):
        total2, otros = _consultar(db, d, con_fecha=False)
        if otros:
            texto = (f"No hay vuelos {descr}. Estos son los próximos disponibles sin esa fecha:\n"
                     + "\n".join(_linea_vuelo(v) for v in otros) + "\nPara reservar o comprar, abre el vuelo y sigue el flujo normal.")
            return _salida(intencion, texto, vuelos=otros, enlaces=_enlaces_vuelos(otros) + [ruta])
    return _salida(intencion, f"No encontré vuelos programados {descr or 'con esos datos'}. "
                              "Prueba con otra fecha, otra ruta o un precio mayor.", enlaces=[ruta])


def _por_codigo(db: Session, codigo: str):
    vuelo = db.scalar(select(Vuelo).where(Vuelo.codigo == codigo))
    if vuelo is None or vuelo.estado != EstadoVuelo.PROGRAMADO or vuelo.salida_utc <= datetime.now(timezone.utc):
        return None
    return vuelo


# ---------------------------------------------------------------------------------------------------------------
# Intenciones
# ---------------------------------------------------------------------------------------------------------------
_EJECUTAR = (
    r"\b(comprame|comprame|reservame|compralo|reservalo|pagalo|pagame|hazlo|hazme la compra)\b",
    r"\b(compra|reserva|paga|cobra|cobrame)\b.*\b(por mi|en mi nombre|con mi billetera|con mi tarjeta|ahora mismo|ya)\b",
    r"\b(compra|reserva|paga|compre|reserve)\s+(el|ese|este|un|mi)\b.*\b(vuelo|tiquete|pasaje|at \d+)\b",
    r"\b(ejecuta|realiza|haz|procesa)\b.*\b(compra|pago|reserva)\b",
)
_COMPRA = (r"\b(compr\w*|reserv\w*|pag\w*|carrito|billetera|checkout|adquirir)\b",)
_PREGUNTA = (r"\b(como|pasos|proceso|donde|que necesito|que debo|explica\w*|ayuda|guia|puedo)\b",)
_BUSQUEDA = (r"\b(filtr\w*|ordenar|orden|buscador|busqueda|buscar|busco|buscas)\b",)
_VUELO = (r"\b(vuelo|vuelos|volar|viajar|viaje|tiquete|tiquetes|pasaje|pasajes|boleto|boletos|salidas?)\b",)
_CIUDADES = (r"\b(ciudades|destinos|rutas|a donde|adonde)\b",)
_SALUDO = (r"^(hola|buenas|buenos dias|buenas tardes|buenas noches|hey|saludos)\b",)
_DESPEDIDA = (r"\b(gracias|chao|adios|hasta luego|eso es todo|nos vemos)\b",)
_AYUDA = (r"\b(ayuda|ayudame|que puedes|que haces|opciones|menu|para que sirves)\b",)


def responder(db: Session, mensaje: str, historial: list[TurnoChat] | None = None, *, ahora: datetime | None = None) -> ChatbotMensajeOut:
    ahora = ahora or datetime.now(timezone.utc)
    hoy = ahora.astimezone(TZ_COLOMBIA).date()
    catalogo = _catalogo(db)

    previos = Datos()
    for texto in _turnos_cliente(historial or []):
        previos = _leer(texto, catalogo, hoy, previos)
    d = _leer(mensaje, catalogo, hoy, previos)
    actual = _leer(mensaje, catalogo, hoy)  # solo lo dicho ahora (para decidir la intencion)
    tiene_dato_de_busqueda = bool(
        actual.hubo_ciudad or actual.desconocida or actual.fecha is not None or actual.precio_max or actual.clase
        or actual.orden or actual.codigo_vuelo
    )
    corto = len(L.normalizar(mensaje).split()) <= 3

    # 1. Pide ejecutar una compra/reserva/pago: se niega y se guia.
    if L.tiene(mensaje, *_EJECUTAR):
        vuelo = _por_codigo(db, actual.codigo_vuelo) if actual.codigo_vuelo else None
        return guia_compra(
            "compra_no_permitida",
            "No puedo comprar, reservar ni pagar por ti: no toco tu billetera ni tus datos. "
            "Lo haces tú en la página, es rápido.\n",
            vuelo,
        )
    # 2. Saludo / despedida / ayuda cortos.
    if L.tiene(mensaje, *_SALUDO) and not tiene_dato_de_busqueda and corto:
        return _salida(
            "saludo",
            "¡Hola! Soy el asistente de AeroTiquetes. Puedo mostrarte vuelos disponibles, corregir rutas y explicarte "
            "cómo buscar y comprar. ¿Qué necesitas?",
        )
    if L.tiene(mensaje, *_DESPEDIDA) and not tiene_dato_de_busqueda:
        return _salida("despedida", "¡Con gusto! Si necesitas algo más, aquí estoy. ¡Buen viaje!", sugerencias=[])
    # 3. Orientacion de compra y de busqueda (solo guian, no actuan).
    if L.tiene(mensaje, *_COMPRA) and (not actual.hubo_ciudad or L.tiene(mensaje, *_PREGUNTA)):
        return guia_compra()
    if L.tiene(mensaje, *_BUSQUEDA) and L.tiene(mensaje, *_PREGUNTA + (r"\b(filtr\w*|ordenar|orden)\b",)) and not actual.hubo_ciudad:
        return guia_busqueda(d)
    # 4. Ciudades disponibles.
    if L.tiene(mensaje, *_CIUDADES) and not actual.hubo_ciudad:
        return _salida(
            "ciudades_disponibles",
            "Estas son las ciudades con vuelos:\n"
            f"• Nacionales (capitales de departamento): {_nombres([c for c in catalogo if c.capital])}.\n"
            f"• Internacionales: entre {_nombres([c for c in catalogo if c.grupo == 'colombia'])} y {_nombres([c for c in catalogo if c.grupo == 'exterior'])}.",
            ciudades=_ciudades_out(catalogo),
        )
    # 5. Vuelo por codigo.
    if actual.codigo_vuelo:
        vuelo = _por_codigo(db, actual.codigo_vuelo)
        if vuelo is None:
            return _salida("buscar_vuelos", f"No encontré el vuelo {actual.codigo_vuelo} entre los programados.")
        item = vuelo_con_promocion(vuelo)
        return _salida("buscar_vuelos", "Este es el vuelo que pides:\n" + _linea_vuelo(item),
                       vuelos=[item], enlaces=_enlaces_vuelos([item]))
    # 6. Consulta de vuelos.
    if tiene_dato_de_busqueda or L.tiene(mensaje, *_VUELO):
        return _buscar(db, d, catalogo, hoy)
    # 7. Ayuda o no entendido.
    if L.tiene(mensaje, *_AYUDA):
        return _salida("ayuda", "Puedo: 1) mostrarte vuelos reales (por ejemplo «vuelos de Bogotá a Medellín el 15 de diciembre»), "
                                "2) corregir rutas que no existen y listar ciudades, 3) explicarte cómo buscar y 4) cómo comprar. "
                                + AVISO_APOYO)
    return _salida("no_entendido", "No te entendí del todo. Puedes preguntarme por vuelos (por ejemplo «vuelos de Bogotá a Medellín mañana»), "
                                   "por las ciudades disponibles o por cómo buscar y comprar un tiquete.")
