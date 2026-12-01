"""HU44-HU46 (Sprint 4, B1-28/B1-29): chatbot determinista `POST /chatbot/mensajes` y lector de español."""
from datetime import date, timedelta

import pytest
from sqlalchemy import func, select

from app.modules.chatbot import lenguaje as L
from app.modules.compras.models import Compra, Reserva, Tiquete
from app.modules.financiero.models import Billetera
from app.modules.noticias.models import Mensaje
from app.modules.vuelos.models import Busqueda, Ciudad
from tests.conftest import auth_headers, recargar
from tests.test_compras import _token, _vuelo
from tests.test_contrato_vuelos import token_admin  # noqa: F401


@pytest.fixture()
def cab(client):
    return auth_headers(_token(client))


def _decir(client, headers, mensaje, historial=None):
    resp = client.post("/chatbot/mensajes", json={"mensaje": mensaje, "historial": historial or []}, headers=headers)
    assert resp.status_code == 200, resp.text
    return resp.json()


def _codigos(cuerpo):
    return [(v["origen"]["codigo"], v["destino"]["codigo"]) for v in cuerpo["vuelos"]]


@pytest.fixture()
def vuelos(db_session):
    return {
        "MDE1": _vuelo(db_session, "BOG", "MDE"),
        "MDE2": _vuelo(db_session, "BOG", "MDE", en=timedelta(days=5), costo=120_000),
        "CLO": _vuelo(db_session, "BOG", "CLO", en=timedelta(days=4)),
        "MAD": _vuelo(db_session, "BOG", "MAD", en=timedelta(days=6)),
    }


# ------------------------------------------------------------------------------------------------- permisos y forma
def test_solo_el_cliente_con_sesion_usa_el_chatbot(client, token_admin):
    assert client.post("/chatbot/mensajes", json={"mensaje": "hola"}).status_code == 401
    resp = client.post("/chatbot/mensajes", json={"mensaje": "hola"}, headers=auth_headers(token_admin))
    assert resp.status_code == 403 and resp.json()["error"]["code"] == "permiso_denegado"


@pytest.mark.parametrize(
    "cuerpo",
    [
        {}, {"mensaje": ""}, {"mensaje": "   "}, {"mensaje": "a" * 501},
        {"mensaje": "hola", "historial": [{"rol": "otro", "texto": "x"}]},
        {"mensaje": "hola", "historial": [{"rol": "bot", "texto": "x"}] * 21},
    ],
)
def test_mensajes_invalidos_dan_422_con_formato_unificado(client, cab, cuerpo):
    resp = client.post("/chatbot/mensajes", json=cuerpo, headers=cab)
    assert resp.status_code == 422 and resp.json()["error"]["code"] == "validacion"


# ------------------------------------------------------------------------------------------------- HU44: consulta de vuelos
def test_busca_vuelos_reales_de_una_ruta(client, cab, vuelos):
    r = _decir(client, cab, "vuelos de bogota a medellin")
    assert r["intencion"] == "buscar_vuelos" and _codigos(r) == [("BOG", "MDE")] * 2
    assert [v["id"] for v in r["vuelos"]] == [vuelos["MDE1"].id, vuelos["MDE2"].id]  # los mas proximos primero
    assert all(v["estado"] == "programado" for v in r["vuelos"])
    assert vuelos["MDE1"].codigo in r["respuesta"] and "$200.000" in r["respuesta"]
    assert {e["ruta"] for e in r["enlaces"]} >= {f"/vuelos/{vuelos['MDE1'].id}"}


def test_tolera_errores_de_escritura_apodos_y_codigos(client, cab, vuelos):
    for texto in ("quiero volar de Bogta a Medelin", "vuelos de BOG a MDE", "vuelos de bogotá a medellín por favor"):
        r = _decir(client, cab, texto)
        assert r["intencion"] == "buscar_vuelos" and len(r["vuelos"]) == 2, texto
    assert _decir(client, cab, "vuelos de medallo a bogota")["respuesta"].startswith("No encontré vuelos programados desde Medellín")


def test_el_precio_maximo_filtra_y_muestra_el_precio_efectivo(client, cab, vuelos, token_admin):
    assert [v["id"] for v in _decir(client, cab, "vuelos de BOG a MDE menos de 150 mil")["vuelos"]] == [vuelos["MDE2"].id]
    resp = client.post(
        f"/admin/vuelos/{vuelos['MDE1'].id}/promocion", json={"porcentaje": 50}, headers=auth_headers(token_admin)
    )
    assert resp.status_code in (200, 201), resp.text
    r = _decir(client, cab, "vuelos de bogota a medellin menos de 150 mil")
    assert {v["id"] for v in r["vuelos"]} == {vuelos["MDE1"].id, vuelos["MDE2"].id}
    promo = next(v for v in r["vuelos"] if v["id"] == vuelos["MDE1"].id)
    assert promo["precio_efectivo"] == 100_000 and "$100.000" in r["respuesta"]


def test_busca_solo_con_destino_y_con_fecha(client, cab, vuelos):
    r = _decir(client, cab, "quiero ir a cali")
    assert _codigos(r) == [("BOG", "CLO")] and "origen" in r["respuesta"]
    fecha = vuelos["MDE2"].salida_utc.astimezone(__import__("zoneinfo").ZoneInfo("America/Bogota")).date()
    r = _decir(client, cab, f"vuelos de bogota a medellin el {fecha.isoformat()}")
    assert [v["id"] for v in r["vuelos"]] == [vuelos["MDE2"].id]


def test_si_no_hay_vuelos_en_la_fecha_ofrece_los_proximos(client, cab, vuelos):
    r = _decir(client, cab, "vuelos de bogota a cali el 15 de enero")
    assert r["intencion"] == "buscar_vuelos" and "No hay vuelos" in r["respuesta"] and len(r["vuelos"]) == 1
    r = _decir(client, cab, "vuelos de bogota a medellin el 30 de febrero")
    assert r["intencion"] == "pedir_datos" and r["vuelos"] == []


def test_el_historial_completa_los_datos_que_faltan(client, cab, vuelos):
    historial = [{"rol": "usuario", "texto": "quiero ir a medellin"}, {"rol": "bot", "texto": "¿Desde dónde?"}]
    r = _decir(client, cab, "desde bogota", historial)
    assert r["intencion"] == "buscar_vuelos" and "desde Bogotá hacia Medellín" in r["respuesta"]
    r = _decir(client, cab, "medellin", [{"rol": "usuario", "texto": "quiero un vuelo desde bogota"}])
    assert _codigos(r) == [("BOG", "MDE")] * 2
    sin = _decir(client, cab, "medellin")  # sin historial solo se sabe el destino
    assert "desde" not in sin["respuesta"].split(":")[0]


def test_muestra_como_maximo_cinco_vuelos(client, cab, db_session):
    for n in range(7):
        _vuelo(db_session, "BOG", "MDE", en=timedelta(days=2 + n))
    r = _decir(client, cab, "vuelos de bogota a medellin")
    assert len(r["vuelos"]) == 5 and "5 más próximos" in r["respuesta"]
    assert len(_decir(client, cab, "vuelos disponibles")["vuelos"]) <= 5


def test_no_muestra_vuelos_cancelados(client, cab, db_session):
    v = _vuelo(db_session, "BOG", "MDE")
    v.estado = "cancelado"
    db_session.commit()
    assert _decir(client, cab, "vuelos de bogota a medellin")["vuelos"] == []


def test_vuelos_disponibles_en_general(client, cab, vuelos):
    r = _decir(client, cab, "vuelos disponibles")
    assert r["intencion"] == "vuelos_disponibles" and len(r["vuelos"]) == 4


# ------------------------------------------------------------------------------------------------- HU45: correccion de rutas
def test_ruta_invalida_explica_y_lista_alternativas(client, cab, vuelos):
    r = _decir(client, cab, "vuelos de nueva york a madrid")
    assert r["intencion"] == "ruta_invalida" and r["vuelos"] == []
    assert "no operamos esa ruta" in r["respuesta"]
    # desde Nueva York solo se puede volar a las ciudades colombianas del grupo internacional
    assert {c["codigo"] for c in r["ciudades"]} == {"PEI", "BOG", "MDE", "CLO", "CTG"} and r["sugerencias"]
    assert _decir(client, cab, "vuelos de pereira a madrid")["intencion"] == "buscar_vuelos"  # internacional valida
    assert _decir(client, cab, "vuelos de madrid a buenos aires")["intencion"] == "ruta_invalida"


def test_ciudad_desconocida_lista_las_disponibles(client, cab, vuelos):
    r = _decir(client, cab, "vuelos de bogota a Narnia")
    assert r["intencion"] == "ciudad_desconocida" and "Narnia" in r["respuesta"]
    assert any(c["codigo"] == "MDE" for c in r["ciudades"]) and r["vuelos"] == []


def test_que_ciudades_hay(client, cab):
    r = _decir(client, cab, "que ciudades hay")
    assert r["intencion"] == "ciudades_disponibles" and "Bogotá" in r["respuesta"] and "Madrid" in r["respuesta"]


# ------------------------------------------------------------------------------------------------- HU46: guia
def test_guia_de_busqueda_y_de_compra(client, cab):
    busq = _decir(client, cab, "como filtro los vuelos por precio")
    assert busq["intencion"] == "orientacion_busqueda" and "buscador" in busq["respuesta"]
    assert any(e["ruta"].startswith("/") for e in busq["enlaces"])
    compra = _decir(client, cab, "cómo compro un tiquete?")
    assert compra["intencion"] == "orientacion_compra" and "billetera" in compra["respuesta"].lower()
    assert any(e["ruta"] == "/carrito" for e in compra["enlaces"])


def test_saludo_despedida_ayuda_y_no_entendido(client, cab):
    assert _decir(client, cab, "hola")["intencion"] == "saludo"
    assert _decir(client, cab, "buenas tardes")["intencion"] == "saludo"
    assert _decir(client, cab, "muchas gracias")["intencion"] == "despedida"
    assert _decir(client, cab, "que puedes hacer")["intencion"] == "ayuda"
    r = _decir(client, cab, "asdf qwer")
    assert r["intencion"] == "no_entendido" and r["sugerencias"]


# ------------------------------------------------------------------------------------------------- el bot no compra ni guarda
def test_el_bot_nunca_compra_ni_toca_el_saldo(client, cab, db_session, vuelos):
    recargar(client, cab, 1_000_000)
    saldo = db_session.scalar(select(Billetera.saldo))
    for texto in ("compra el vuelo 1", "reserva un vuelo a medellin por mi", "paga ya con mi billetera", "quiero pagar"):
        r = _decir(client, cab, texto)
        assert r["intencion"] in {"compra_no_permitida", "orientacion_compra"}, texto
    assert "No puedo comprar" in _decir(client, cab, "compra el vuelo 1")["respuesta"]
    db_session.expire_all()
    assert db_session.scalar(select(Billetera.saldo)) == saldo
    for modelo in (Compra, Reserva, Tiquete):
        assert db_session.scalar(select(func.count()).select_from(modelo)) == 0


def test_el_chatbot_no_guarda_nada(client, cab, db_session, vuelos):
    for texto in ("vuelos de bogota a medellin", "hola", "vuelos de bogota a Narnia"):
        _decir(client, cab, texto, [{"rol": "usuario", "texto": "antes"}])
    for modelo in (Busqueda, Mensaje):
        assert db_session.scalar(select(func.count()).select_from(modelo)) == 0


# ------------------------------------------------------------------------------------------------- lenguaje (unidad)
@pytest.fixture()
def catalogo(client, db_session):
    return [
        L.Ciudad(c.codigo, c.nombre, c.pais, c.es_capital_departamento, c.grupo_internacional)
        for c in db_session.scalars(select(Ciudad))
    ]


def test_normalizar_quita_tildes_y_signos():
    assert L.normalizar("¡Bogotá,  D.C.!") == "bogota d c"


def test_encontrar_ciudades_asigna_origen_y_destino(catalogo):
    m = L.encontrar_ciudades("Vuelos desde Cali hacia Medellin", catalogo)
    assert [(x.ciudad.codigo, x.rol) for x in m] == [("CLO", "origen"), ("MDE", "destino")]
    m = L.encontrar_ciudades("Bogota Cartagena", catalogo)
    assert [(x.ciudad.codigo, x.rol) for x in m] == [("BOG", "origen"), ("CTG", "destino")]
    assert L.encontrar_ciudades("de nueva york a baires", catalogo)[0].ciudad.codigo == "NYC"
    assert L.encontrar_ciudades("el bog esta lejos", catalogo) == []  # el codigo solo cuenta en MAYUSCULAS


def test_ciudad_desconocida_ignora_codigos_y_palabras_comunes(catalogo):
    assert L.ciudad_desconocida("vuelos a Narnia", catalogo) == "Narnia"
    assert L.ciudad_desconocida("vuelos a MDE", catalogo) is None
    assert L.ciudad_desconocida("vuelos a bajo costo para mañana", catalogo) is None


def test_leer_fecha():
    hoy = date(2026, 11, 30)
    assert L.leer_fecha("hoy", hoy) == hoy and L.leer_fecha("mañana", hoy) == date(2026, 12, 1)
    assert L.leer_fecha("el 5 de diciembre", hoy) == date(2026, 12, 5)
    assert L.leer_fecha("el 15 de enero", hoy) == date(2027, 1, 15)  # sin año: la proxima ocurrencia
    assert L.leer_fecha("2026-12-05", hoy) == date(2026, 12, 5)
    assert L.leer_fecha("el 30 de febrero", hoy) == "invalida"
    assert L.leer_fecha("sin fecha", hoy) is None


def test_leer_precio_clase_y_orden():
    assert L.leer_precio_maximo("menos de 150 mil") == 150_000
    assert L.leer_precio_maximo("hasta 1.200.000") == 1_200_000
    assert L.leer_precio_maximo("sin tope") is None
    assert L.leer_clase("en primera clase") == "primera" and L.leer_clase("economica") == "economica"
