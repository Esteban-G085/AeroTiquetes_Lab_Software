"""HU43 (Sprint 4, B1-26): `GET /recomendaciones` — 50 % compras / 50 % busquedas, solo vuelos programados y futuros,
sin historial = «Populares» etiquetado, y solo para el cliente con sesion."""
from datetime import timedelta

import pytest
from sqlalchemy import select

from app.modules.vuelos.models import EstadoVuelo, Promocion
from tests.conftest import auth_headers, recargar
from tests.test_compras import _cuerpo, _item, _otro_cliente, _token, _viajero, _vuelo
from tests.test_contrato_vuelos import token_admin  # noqa: F401


@pytest.fixture()
def cab(client):
    return auth_headers(_token(client))


@pytest.fixture()
def con_saldo(client, cab):
    recargar(client, cab, 20_000_000)
    return cab


def _buscar(client, headers, origen, destino, veces=1):
    for _ in range(veces):
        assert client.get("/vuelos", params={"origen": origen, "destino": destino}, headers=headers).status_code == 200


def _comprar(client, headers, vuelo, viajeros=None):
    resp = client.post("/compras", json=_cuerpo(_item(vuelo, viajeros)), headers=headers)
    assert resp.status_code == 201, resp.text


def _recomendar(client, headers, **params):
    resp = client.get("/recomendaciones", params=params, headers=headers)
    assert resp.status_code == 200, resp.text
    return resp.json()


def _rutas(cuerpo):
    return [(i["vuelo"]["origen"]["codigo"], i["vuelo"]["destino"]["codigo"]) for i in cuerpo["items"]]


# ----------------------------------------------------------------------------------------------- permisos
def test_solo_el_cliente_con_sesion_ve_recomendaciones(client, token_admin):
    assert client.get("/recomendaciones").status_code == 401  # visitante: sin sesion
    resp = client.get("/recomendaciones", headers=auth_headers(token_admin))
    assert resp.status_code == 403 and resp.json()["error"]["code"] == "permiso_denegado"
    from app.core.config import get_settings
    from tests.conftest import login

    root = login(client, get_settings().ROOT_ID, get_settings().ROOT_PASSWORD)
    assert client.get("/recomendaciones", headers=auth_headers(root)).status_code == 403


def test_el_limite_se_valida(client, cab):
    assert client.get("/recomendaciones", params={"limite": 0}, headers=cab).status_code == 422
    assert client.get("/recomendaciones", params={"limite": 13}, headers=cab).status_code == 422


# ----------------------------------------------------------------------------------------------- sin historial
def test_sin_historial_muestra_populares_etiquetados(client, cab, db_session):
    _vuelo(db_session, "BOG", "MDE")
    _vuelo(db_session, "BOG", "CLO", en=timedelta(days=4))
    cuerpo = _recomendar(client, cab)
    assert cuerpo["tipo"] == "populares" and cuerpo["etiqueta"] == "Rutas populares"
    assert "historial" in cuerpo["mensaje"]
    assert sorted(_rutas(cuerpo)) == [("BOG", "CLO"), ("BOG", "MDE")]
    assert all(i["puntaje"] == 0 and i["compras"] == 0 and i["busquedas"] == 0 for i in cuerpo["items"])


def test_las_rutas_populares_se_ordenan_por_compras_de_todos(client, con_saldo, db_session):
    a = _vuelo(db_session, "BOG", "MDE")
    b = _vuelo(db_session, "BOG", "CLO", en=timedelta(days=4))
    otro = _otro_cliente(client)
    recargar(client, otro, 5_000_000)
    _comprar(client, otro, b, [_viajero(7)])  # otro cliente compra BOG->CLO
    nuevo = auth_headers(_token(client, dni="2000000003", usuario="nuevo", correo="nuevo@example.com"))
    cuerpo = _recomendar(client, nuevo)
    assert cuerpo["tipo"] == "populares"
    assert _rutas(cuerpo)[0] == ("BOG", "CLO") and a.id != b.id


def test_sin_vuelos_programados_la_lista_va_vacia(client, cab):
    cuerpo = _recomendar(client, cab)
    assert cuerpo["tipo"] == "populares" and cuerpo["items"] == []


# ----------------------------------------------------------------------------------------------- 50 / 50
def test_el_peso_es_exactamente_50_compras_y_50_busquedas(client, con_saldo, db_session):
    a = _vuelo(db_session, "BOG", "MDE")
    b = _vuelo(db_session, "BOG", "CLO", en=timedelta(days=4))
    _comprar(client, con_saldo, a)  # compras: A = 1
    _buscar(client, con_saldo, "BOG", "MDE")  # busquedas: A = 1, B = 3
    _buscar(client, con_saldo, "BOG", "CLO", veces=3)
    cuerpo = _recomendar(client, con_saldo)
    assert cuerpo["tipo"] == "personalizada" and cuerpo["etiqueta"] == "Recomendados para ti"
    por_ruta = {r: i for r, i in zip(_rutas(cuerpo), cuerpo["items"])}
    # A: 0.5 * 1/1 + 0.5 * 1/4 = 0.625   B: 0.5 * 0 + 0.5 * 3/4 = 0.375
    assert por_ruta[("BOG", "MDE")]["puntaje"] == 0.625 and por_ruta[("BOG", "CLO")]["puntaje"] == 0.375
    assert _rutas(cuerpo) == [("BOG", "MDE"), ("BOG", "CLO")]
    assert por_ruta[("BOG", "MDE")]["motivo"] == "Por tus compras y búsquedas"
    assert por_ruta[("BOG", "CLO")]["motivo"] == "Buscaste esta ruta"
    assert por_ruta[("BOG", "MDE")]["compras"] == 1 and por_ruta[("BOG", "CLO")]["busquedas"] == 3
    assert a.id == por_ruta[("BOG", "MDE")]["vuelo"]["id"] and b.id == por_ruta[("BOG", "CLO")]["vuelo"]["id"]


def test_muchas_busquedas_no_tapan_a_una_compra(client, con_saldo, db_session):
    _vuelo(db_session, "BOG", "MDE")
    _vuelo(db_session, "BOG", "CLO", en=timedelta(days=4))
    _comprar(client, con_saldo, _vuelo(db_session, "BOG", "CTG", en=timedelta(days=5)))
    _buscar(client, con_saldo, "BOG", "CLO", veces=10)
    cuerpo = _recomendar(client, con_saldo)
    puntajes = {r: i["puntaje"] for r, i in zip(_rutas(cuerpo), cuerpo["items"])}
    assert puntajes == {("BOG", "CTG"): 0.5, ("BOG", "CLO"): 0.5}  # cada fuente pesa la mitad


def test_una_compra_con_varios_tiquetes_cuenta_una_vez(client, con_saldo, db_session):
    a = _vuelo(db_session, "BOG", "MDE")
    b = _vuelo(db_session, "BOG", "CLO", en=timedelta(days=4))
    _comprar(client, con_saldo, a, [_viajero(1), _viajero(2), _viajero(3)])
    _comprar(client, con_saldo, b, [_viajero(4)])
    cuerpo = _recomendar(client, con_saldo)
    assert {i["compras"] for i in cuerpo["items"]} == {1}
    assert {i["puntaje"] for i in cuerpo["items"]} == {0.25}  # 0.5 * 1/2 compras totales; sin busquedas


def test_una_busqueda_sin_par_origen_destino_no_cuenta(client, con_saldo, db_session):
    _vuelo(db_session, "BOG", "MDE")
    client.get("/vuelos", params={"origen": "BOG"}, headers=con_saldo)  # solo origen
    client.get("/vuelos", params={"destino": "MDE"}, headers=con_saldo)  # solo destino
    cuerpo = _recomendar(client, con_saldo)
    assert cuerpo["tipo"] == "populares"


def test_cada_cliente_ve_su_propio_historial(client, con_saldo, db_session):
    _vuelo(db_session, "BOG", "MDE")
    _vuelo(db_session, "BOG", "CLO", en=timedelta(days=4))
    _buscar(client, con_saldo, "BOG", "CLO", veces=2)
    otro = _otro_cliente(client)
    assert _recomendar(client, otro)["tipo"] == "populares"
    assert _recomendar(client, con_saldo)["tipo"] == "personalizada"


# ----------------------------------------------------------------------------------------------- solo programados y futuros
def test_excluye_cancelados_realizados_y_pasados_y_muestra_el_proximo(client, con_saldo, db_session):
    cancelado = _vuelo(db_session, "BOG", "CTG", en=timedelta(days=2))
    cancelado.estado = EstadoVuelo.CANCELADO
    pasado = _vuelo(db_session, "BOG", "BAQ", en=timedelta(days=2))
    pasado.salida_utc = pasado.salida_utc - timedelta(days=5)
    pasado.llegada_utc = pasado.llegada_utc - timedelta(days=5)
    lejano = _vuelo(db_session, "BOG", "MDE", en=timedelta(days=9))
    cercano = _vuelo(db_session, "BOG", "MDE", en=timedelta(days=3))
    db_session.commit()
    for destino in ("CTG", "BAQ", "MDE"):
        _buscar(client, con_saldo, "BOG", destino)
    cuerpo = _recomendar(client, con_saldo)
    assert _rutas(cuerpo) == [("BOG", "MDE")]
    assert cuerpo["items"][0]["vuelo"]["id"] == cercano.id != lejano.id  # el proximo de la ruta
    assert cuerpo["items"][0]["vuelo"]["estado"] == "programado"


def test_si_nada_del_historial_tiene_vuelo_hoy_se_vuelve_a_populares(client, con_saldo, db_session):
    cancelado = _vuelo(db_session, "BOG", "CTG", en=timedelta(days=2))
    _vuelo(db_session, "BOG", "MDE")
    _buscar(client, con_saldo, "BOG", "CTG", veces=2)
    cancelado.estado = EstadoVuelo.CANCELADO
    db_session.commit()
    cuerpo = _recomendar(client, con_saldo)
    assert cuerpo["tipo"] == "populares" and _rutas(cuerpo) == [("BOG", "MDE")]


def test_muestra_el_precio_efectivo_con_la_promocion_y_respeta_el_limite(client, con_saldo, db_session, token_admin):
    v = _vuelo(db_session, "BOG", "MDE", costo=200_000)
    _buscar(client, con_saldo, "BOG", "MDE")
    resp = client.post(f"/admin/vuelos/{v.id}/promocion", json={"porcentaje": 25}, headers=auth_headers(token_admin))
    assert resp.status_code in (200, 201), resp.text
    item = _recomendar(client, con_saldo)["items"][0]
    assert item["vuelo"]["precio_efectivo"] == 150_000 and item["vuelo"]["promocion"]["porcentaje"] == 25
    for destino in ("CLO", "CTG", "BAQ"):
        _vuelo(db_session, "BOG", destino, en=timedelta(days=4))
        _buscar(client, con_saldo, "BOG", destino)
    assert len(_recomendar(client, con_saldo, limite=2)["items"]) == 2
    assert db_session.scalar(select(Promocion).where(Promocion.id_vuelo == v.id)) is not None
