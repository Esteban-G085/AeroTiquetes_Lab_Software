"""HU32/HU33 — mensajería cliente → administradores (B2-20).

La bandeja completa del administrador (HU41) y la respuesta avanzada (HU42) quedan
para la Iteración 4; aquí se cubre la acción mínima de respuesta.
"""
import pytest

from tests.conftest import auth_headers, datos_registro_cliente, login
from tests.test_contrato_vuelos import token_admin, token_cliente  # noqa: F401


@pytest.fixture()
def otro_cliente(client):
    datos = datos_registro_cliente(
        dni="2000000099",
        correo="otro.cliente@example.com",
        usuario="otrocliente",
        password="clavesegura123",
    )
    assert client.post("/auth/registro", data=datos).status_code == 201
    return auth_headers(login(client, datos["usuario"], datos["password"]))


def publicar(client, cab, **over):
    datos = {"asunto": "Consulta sobre mi vuelo", "contenido": "Hola, necesito ayuda."}
    datos.update(over)
    return client.post("/mensajes", headers=cab, json=datos)


def test_publicar_y_listar_solo_propios(client, token_cliente, otro_cliente):
    creado = publicar(client, auth_headers(token_cliente))
    assert creado.status_code == 201, creado.text
    cuerpo = creado.json()
    assert cuerpo["estado"] == "sin_respuesta"
    assert cuerpo["respuestas"] == []

    mios = client.get("/mensajes/mios", headers=auth_headers(token_cliente))
    assert mios.status_code == 200
    assert [m["id"] for m in mios.json()] == [cuerpo["id"]]

    ajenos = client.get("/mensajes/mios", headers=otro_cliente)
    assert ajenos.status_code == 200
    assert ajenos.json() == []


def test_bandeja_del_administrador(client, token_cliente, token_admin, otro_cliente):
    id_mensaje = publicar(client, auth_headers(token_cliente)).json()["id"]
    bandeja = client.get("/admin/mensajes", headers=auth_headers(token_admin))
    assert bandeja.status_code == 200, bandeja.text
    assert [m["id"] for m in bandeja.json()] == [id_mensaje]
    assert bandeja.json()[0]["estado"] == "sin_respuesta"
    assert bandeja.json()[0]["cliente"]

    sin_token = client.get("/admin/mensajes")
    assert sin_token.status_code == 401
    como_cliente = client.get("/admin/mensajes", headers=auth_headers(token_cliente))
    assert como_cliente.status_code == 403


def test_respuesta_del_administrador(client, token_cliente, token_admin, otro_cliente):
    id_mensaje = publicar(client, auth_headers(token_cliente)).json()["id"]
    cab_cliente = auth_headers(token_cliente)
    cab_admin = auth_headers(token_admin)

    respuesta = client.post(
        f"/admin/mensajes/{id_mensaje}/respuesta",
        headers=cab_cliente,
        json={"contenido": "No debería poder responder."},
    )
    assert respuesta.status_code == 403

    sin_token = client.post(
        f"/admin/mensajes/{id_mensaje}/respuesta",
        json={"contenido": "Sin sesión."},
    )
    assert sin_token.status_code == 401

    respuesta = client.post(
        f"/admin/mensajes/{id_mensaje}/respuesta",
        headers=cab_admin,
        json={"contenido": "Hemos revisado tu caso."},
    )
    assert respuesta.status_code == 201, respuesta.text
    assert respuesta.json()["id_administrador"] is not None
    assert respuesta.json()["administrador"]

    mios = client.get("/mensajes/mios", headers=cab_cliente).json()
    assert mios[0]["estado"] == "respondido"
    assert mios[0]["respuestas"][0]["contenido"] == "Hemos revisado tu caso."
    assert mios[0]["respuestas"][0]["administrador"] == respuesta.json()["administrador"]


@pytest.mark.parametrize(
    "datos,campo",
    [
        ({"asunto": "", "contenido": "Texto"}, "asunto"),
        ({"asunto": "x" * 151, "contenido": "Texto"}, "asunto"),
        ({"asunto": "Asunto", "contenido": ""}, "contenido"),
        ({"asunto": "Asunto", "contenido": "x" * 5001}, "contenido"),
    ],
)
def test_longitudes(client, token_cliente, datos, campo):
    respuesta = publicar(client, auth_headers(token_cliente), **datos)
    assert respuesta.status_code == 422
    assert campo in respuesta.json()["error"]["fields"]


def test_responder_mensaje_inexistente(client, token_admin):
    respuesta = client.post(
        "/admin/mensajes/999999/respuesta",
        headers=auth_headers(token_admin),
        json={"contenido": "Respuesta"},
    )
    assert respuesta.status_code == 404
    assert respuesta.json()["error"]["code"] == "mensaje_no_encontrado"
