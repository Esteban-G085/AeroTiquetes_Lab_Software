"""HU25 — promociones: contrato HTTP, detalle y búsqueda (B2-17).

Integrado con el contrato canónico de B1/F1: los casos de compra/reserva con descuento viven en
`test_sprint3_promociones_mensajes.py`; aquí se conservan las pruebas del panel B2 y sus aliases.
"""
import pytest
from sqlalchemy import select

from app.modules.vuelos.models import Promocion, aplicar_descuento
from tests.conftest import auth_headers
from tests.test_contrato_vuelos import _agregar_vuelo, token_admin, token_cliente  # noqa: F401


@pytest.fixture()
def vuelo(client, db_session):
    return _agregar_vuelo(
        db_session, "BOG", "MDE", dias=3, costo=200_000, costo_primera=400_000
    )


def aplicar(client, token_admin, vuelo, porcentaje):
    return client.post(
        f"/admin/vuelos/{vuelo.id}/promocion",
        headers=auth_headers(token_admin),
        json={"porcentaje": porcentaje},
    )


@pytest.mark.parametrize(
    "base,porcentaje,esperado",
    [(101, 50, 51), (200000, 25, 150000), (400000, 100, 0), (200000, 0, 200000)],
)
def test_redondeo(base, porcentaje, esperado):
    assert aplicar_descuento(base, porcentaje) == esperado


@pytest.mark.parametrize("porcentaje", [0, 101, -1, 12.5, "mucho"])
def test_porcentaje_invalido(client, token_admin, vuelo, porcentaje):
    respuesta = aplicar(client, token_admin, vuelo, porcentaje)
    assert respuesta.status_code == 422, respuesta.text
    assert respuesta.json()["error"]["code"] == "validacion"


def test_booleano_se_interpreta_como_entero(client, token_admin, vuelo):
    # Pydantic convierte `True` en `1`, que es un porcentaje válido (1 %) según el contrato.
    respuesta = aplicar(client, token_admin, vuelo, True)
    assert respuesta.status_code == 201, respuesta.text
    assert respuesta.json()["porcentaje"] == 1


def test_roles(client, token_cliente, vuelo):
    ruta = f"/admin/vuelos/{vuelo.id}/promocion"
    for metodo in ("POST", "DELETE"):
        datos = {"json": {"porcentaje": 20}} if metodo == "POST" else {}
        assert client.request(metodo, ruta, **datos).status_code == 401
        assert client.request(metodo, ruta, headers=auth_headers(token_cliente), **datos).status_code == 403


def test_historial_y_detalle(client, db_session, token_admin, vuelo):
    assert aplicar(client, token_admin, vuelo, 20).status_code == 201
    assert aplicar(client, token_admin, vuelo, 50).status_code == 201

    detalle = client.get(f"/vuelos/{vuelo.id}").json()
    assert detalle["costo"] == 200_000
    assert detalle["costo_primera"] == 400_000
    assert detalle["precio_efectivo"] == 100_000
    assert detalle["precio_efectivo_economica"] == 100_000
    assert detalle["precio_efectivo_primera"] == 200_000
    assert detalle["promocion_porcentaje"] == 50

    db_session.expire_all()
    filas = db_session.scalars(
        select(Promocion).where(Promocion.id_vuelo == vuelo.id)
    ).all()
    assert len(filas) == 2
    assert sum(p.activa for p in filas) == 1

    ruta = f"/admin/vuelos/{vuelo.id}/promocion"
    assert client.delete(ruta, headers=auth_headers(token_admin)).status_code == 204
    segunda = client.delete(ruta, headers=auth_headers(token_admin))
    assert segunda.status_code == 404
    assert segunda.json()["error"]["code"] == "promocion_no_encontrada"
    final = client.get(f"/vuelos/{vuelo.id}").json()
    assert final["precio_efectivo"] == 200_000
    assert final["promocion_porcentaje"] == 0


def test_vuelo_pasado(client, db_session, token_admin):
    vuelo = _agregar_vuelo(
        db_session, "BOG", "MDE", dias=-1, costo=200_000, costo_primera=400_000
    )
    respuesta = aplicar(client, token_admin, vuelo, 20)
    assert respuesta.status_code == 409, respuesta.text
    assert respuesta.json()["error"]["code"] == "promocion_no_aplicable"


def test_busqueda_usa_precio_efectivo(client, db_session, token_admin, vuelo):
    otro = _agregar_vuelo(
        db_session, "BOG", "MDE", dias=4, costo=150_000, costo_primera=300_000
    )
    assert aplicar(client, token_admin, vuelo, 75).status_code == 201

    respuesta = client.get(
        "/vuelos", params={"clase": "primera", "precioMax": 200000, "orden": "precio_asc"}
    )
    assert respuesta.status_code == 200, respuesta.text
    assert [v["id"] for v in respuesta.json()["items"]] == [vuelo.id]

    respuesta = client.get("/vuelos", params={"orden": "precio_asc"})
    assert [v["id"] for v in respuesta.json()["items"]][:2] == [vuelo.id, otro.id]


def test_promocion_no_toca_el_costo_base(client, db_session, token_admin, vuelo):
    assert aplicar(client, token_admin, vuelo, 100).status_code == 201
    db_session.expire_all()
    actual = db_session.get(type(vuelo), vuelo.id)
    assert actual.costo == 200_000
    assert actual.costo_primera == 400_000
