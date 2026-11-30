"""HU25-HU25b (promociones) y HU32-HU33 (mensajeria) del Sprint 3.

Promocion: descuento entero 1-100 sobre la tarifa vigente de un vuelo programado; una sola activa por vuelo; el precio
efectivo se ve en busqueda, detalle, filtro de precio, compra y tiquete, sin tocar `costo` ni lo ya vendido.
"""
from datetime import timedelta

import pytest
from sqlalchemy import func, select

from app.core.config import get_settings
from app.modules.noticias.models import Mensaje, MensajeEntrada, MotivoChat, Respuesta
from app.modules.vuelos.models import Promocion, Vuelo, aplicar_descuento
from tests.conftest import auth_headers, login, recargar
from tests.test_compras import _cuerpo, _item, _otro_cliente, _saldo, _token, _viajero, _vuelo
from tests.test_contrato_vuelos import token_admin  # noqa: F401


@pytest.fixture()
def adm(token_admin):
    return auth_headers(token_admin)


@pytest.fixture()
def cab(client):
    return auth_headers(_token(client))


@pytest.fixture()
def v(db_session):
    return _vuelo(db_session, costo=200_000)


def _promo(client, adm, vuelo, porcentaje):
    return client.post(f"/admin/vuelos/{vuelo.id}/promocion", json={"porcentaje": porcentaje}, headers=adm)


# ============================================================================ calculo
def test_aplicar_descuento_redondea_al_peso_mas_cercano():
    assert aplicar_descuento(200_000, 25) == 150_000
    assert aplicar_descuento(200_000, 100) == 0
    assert aplicar_descuento(333, 10) == 300       # 299.7 -> 300
    assert aplicar_descuento(1_001, 50) == 501     # 500.5 -> 501
    assert aplicar_descuento(200_000, 1) == 198_000


# ============================================================================ aplicar / quitar
def test_aplicar_promocion_devuelve_la_promocion_y_no_cambia_el_costo_base(client, db_session, adm, v):
    r = _promo(client, adm, v, 30)
    assert r.status_code == 201, r.text
    cuerpo = r.json()
    assert cuerpo["porcentaje"] == 30 and cuerpo["activa"] is True and cuerpo["id_vuelo"] == v.id and cuerpo["id"] and cuerpo["creada_en"]
    db_session.expire_all()
    vuelo = db_session.get(Vuelo, v.id)
    assert vuelo.costo == 200_000
    assert db_session.scalars(select(Promocion)).one().id_administrador is not None  # queda quien la aplico


@pytest.mark.parametrize("valor", [0, -5, 101, 1000])
def test_el_porcentaje_debe_estar_entre_1_y_100(client, adm, v, valor):
    r = _promo(client, adm, v, valor)
    assert r.status_code == 422 and r.json()["error"]["code"] == "validacion"
    assert "porcentaje" in str(r.json()["error"]["fields"])


@pytest.mark.parametrize("valor", [1, 100])
def test_los_extremos_1_y_100_se_aceptan(client, adm, v, valor):
    assert _promo(client, adm, v, valor).status_code == 201


def test_el_porcentaje_debe_ser_entero_y_obligatorio(client, adm, v):
    assert client.post(f"/admin/vuelos/{v.id}/promocion", json={"porcentaje": 12.5}, headers=adm).status_code == 422
    assert client.post(f"/admin/vuelos/{v.id}/promocion", json={"porcentaje": "mucho"}, headers=adm).status_code == 422
    assert client.post(f"/admin/vuelos/{v.id}/promocion", json={}, headers=adm).status_code == 422


def test_una_nueva_promocion_reemplaza_la_activa_sin_borrar_la_anterior(client, db_session, adm, v):
    _promo(client, adm, v, 10)
    _promo(client, adm, v, 40)
    db_session.expire_all()
    todas = db_session.scalars(select(Promocion).where(Promocion.id_vuelo == v.id).order_by(Promocion.id)).all()
    assert [(p.porcentaje, p.activa) for p in todas] == [(10, False), (40, True)]
    assert client.get(f"/vuelos/{v.id}").json()["promocion"] == {"porcentaje": 40}


def test_quitar_la_promocion_la_desactiva_y_el_precio_vuelve_al_base(client, db_session, adm, v):
    _promo(client, adm, v, 50)
    assert client.get(f"/vuelos/{v.id}").json()["costo_efectivo"] == 100_000
    assert client.delete(f"/admin/vuelos/{v.id}/promocion", headers=adm).status_code == 204
    detalle = client.get(f"/vuelos/{v.id}").json()
    assert detalle["promocion"] is None and detalle["costo_efectivo"] == 200_000
    db_session.expire_all()
    assert db_session.scalar(select(func.count()).select_from(Promocion)) == 1  # no se borra
    again = client.delete(f"/admin/vuelos/{v.id}/promocion", headers=adm)
    assert again.status_code == 404 and again.json()["error"]["code"] == "promocion_no_encontrada"
    assert _promo(client, adm, v, 20).status_code == 201  # se puede volver a promocionar


def test_no_se_promociona_un_vuelo_cancelado_pasado_o_inexistente(client, db_session, adm):
    cancelado = _vuelo(db_session)
    assert client.patch(f"/admin/vuelos/{cancelado.id}/cancelar", json={"causa": "clima"}, headers=adm).status_code == 200
    r = _promo(client, adm, cancelado, 10)
    assert r.status_code == 409 and r.json()["error"]["code"] == "promocion_no_aplicable"
    pasado = _vuelo(db_session, en=timedelta(hours=-3))
    assert _promo(client, adm, pasado, 10).status_code == 409
    r = client.post("/admin/vuelos/99999/promocion", json={"porcentaje": 10}, headers=adm)
    assert r.status_code == 404
    assert client.delete("/admin/vuelos/99999/promocion", headers=adm).status_code == 404


def test_solo_el_administrador_aplica_o_quita_promociones(client, cab, v):
    for metodo in ("post", "delete"):
        kwargs = {"json": {"porcentaje": 10}} if metodo == "post" else {}
        assert getattr(client, metodo)(f"/admin/vuelos/{v.id}/promocion", headers=cab, **kwargs).status_code == 403
        assert getattr(client, metodo)(f"/admin/vuelos/{v.id}/promocion", **kwargs).status_code == 401


def test_cancelar_el_vuelo_con_promocion_sigue_mostrando_el_descuento_aplicado_antes(client, adm, v):
    _promo(client, adm, v, 20)
    out = client.patch(f"/admin/vuelos/{v.id}/cancelar", json={"causa": "clima"}, headers=adm).json()
    assert out["vuelo"]["estado"] == "cancelado" and out["vuelo"]["costo"] == 200_000


# ============================================================================ precio efectivo visible
def test_busqueda_detalle_y_admin_muestran_el_precio_efectivo_por_clase(client, adm, v):
    _promo(client, adm, v, 25)
    detalle = client.get(f"/vuelos/{v.id}").json()
    assert detalle["costo"] == 200_000 and detalle["costo_efectivo"] == 150_000 and detalle["promocion"] == {"porcentaje": 25}
    assert detalle["costo_primera"] >= 200_000  # tarifa base de primera, sin descuento
    assert detalle["costo_primera_efectivo"] == aplicar_descuento(detalle["costo_primera"], 25)

    eco = client.get("/vuelos", params={"clase": "economica"}).json()["items"][0]
    assert eco["precio_efectivo"] == 150_000
    primera = client.get("/vuelos", params={"clase": "primera"}).json()["items"][0]
    assert primera["precio_efectivo"] == detalle["costo_primera_efectivo"]
    assert client.get(f"/admin/vuelos/{v.id}", headers=adm).json()["costo_efectivo"] == 150_000
    assert client.get("/admin/vuelos", headers=adm).json()["items"][0]["promocion"] == {"porcentaje": 25}


def test_un_vuelo_sin_promocion_tiene_precio_efectivo_igual_al_base(client, v):
    d = client.get(f"/vuelos/{v.id}").json()
    assert d["promocion"] is None and d["costo_efectivo"] == d["costo"] and d["costo_primera_efectivo"] == d["costo_primera"]


def test_el_filtro_y_el_orden_por_precio_usan_el_precio_con_descuento(client, db_session, adm):
    barato = _vuelo(db_session, "BOG", "MDE", costo=100_000)
    promocionado = _vuelo(db_session, "BOG", "MDE", en=timedelta(days=4), costo=200_000)  # con 60 % -> 80 000
    _promo(client, adm, promocionado, 60)

    def buscar(**p):
        return [i["id"] for i in client.get("/vuelos", params=dict(origen="BOG", destino="MDE", **p)).json()["items"]]

    assert buscar(orden="precio_asc") == [promocionado.id, barato.id]
    assert buscar(precioMax=90_000) == [promocionado.id]
    assert buscar(precioMin=90_000) == [barato.id]
    assert buscar(precioMin=150_000) == []  # su costo base (200 000) ya no cuenta


# ============================================================================ compra
def test_la_compra_cobra_el_precio_efectivo_y_el_tiquete_lo_guarda(client, db_session, cab, adm, v):
    recargar(client, cab, 1_000_000)
    _promo(client, adm, v, 25)
    r = client.post("/compras", json=_cuerpo(_item(v, [_viajero(1), _viajero(2)])), headers=cab)
    assert r.status_code == 201, r.text
    assert r.json()["total"] == 300_000 and [t["precio"] for t in r.json()["tiquetes"]] == [150_000, 150_000]
    assert _saldo(client, cab) == 700_000


def test_la_reserva_se_paga_al_precio_vigente_de_cuando_se_pago_y_el_ya_comprado_no_cambia(client, db_session, cab, adm, v):
    recargar(client, cab, 1_000_000)
    antes = client.post("/compras", json=_cuerpo(_item(v, [_viajero(1)])), headers=cab).json()["tiquetes"][0]
    _promo(client, adm, v, 50)
    despues = client.post("/compras", json=_cuerpo(_item(v, [_viajero(2)])), headers=cab).json()["tiquetes"][0]
    assert (antes["precio"], despues["precio"]) == (200_000, 100_000)
    assert client.get(f"/tiquetes/{antes['id']}", headers=cab).json()["precio"] == 200_000


def test_promocion_del_100_por_ciento_hace_el_viaje_gratis_pero_registra_el_tiquete(client, cab, adm, v):
    recargar(client, cab, 500_000)
    _promo(client, adm, v, 100)
    r = client.post("/compras", json=_cuerpo(_item(v, [_viajero(1)])), headers=cab)
    assert r.status_code == 201, r.text
    assert r.json()["tiquetes"][0]["precio"] == 0 and _saldo(client, cab) == 500_000


def test_cancelar_una_compra_reintegra_lo_que_se_pago_no_el_precio_base(client, cab, adm, v):
    recargar(client, cab, 1_000_000)
    _promo(client, adm, v, 50)
    compra = client.post("/compras", json=_cuerpo(_item(v, [_viajero(1)])), headers=cab).json()
    assert _saldo(client, cab) == 900_000
    assert client.post(f"/compras/{compra['id']}/cancelar", headers=cab).status_code == 200
    assert _saldo(client, cab) == 1_000_000      # devuelve lo pagado (100 000), no el costo base (200 000)


# ============================================================================ mensajeria
MENSAJE = {"asunto": "Duda sobre mi equipaje", "contenido": "Quiero saber cuantos kilos puedo llevar en mi vuelo."}


def test_el_cliente_publica_y_ve_su_mensaje_sin_respuesta(client, cab):
    r = client.post("/mensajes", json=MENSAJE, headers=cab)
    assert r.status_code == 201, r.text
    assert r.json()["asunto"] == MENSAJE["asunto"] and r.json()["respuesta"] is None and r.json()["autor"]["nombre"] == "Ana Gomez"
    mios = client.get("/mensajes/mios", headers=cab).json()
    assert [m["id"] for m in mios] == [r.json()["id"]] and mios[0]["respuesta"] is None


@pytest.mark.parametrize(
    "asunto,contenido",
    [("abc", "contenido suficiente"), ("a" * 121, "contenido suficiente"), ("asunto valido", "corto"),
     ("asunto valido", "x" * 1001), ("     ", "contenido suficiente"), ("asunto valido", "          ")],
)
def test_los_limites_de_asunto_y_contenido(client, cab, asunto, contenido):
    r = client.post("/mensajes", json={"asunto": asunto, "contenido": contenido}, headers=cab)
    assert r.status_code == 422 and r.json()["error"]["code"] == "validacion"
    assert client.get("/mensajes/mios", headers=cab).json() == []


def test_los_limites_exactos_se_aceptan(client, cab):
    assert client.post("/mensajes", json={"asunto": "a" * 5, "contenido": "b" * 10}, headers=cab).status_code == 201
    assert client.post("/mensajes", json={"asunto": "a" * 120, "contenido": "b" * 1000}, headers=cab).status_code == 201


def test_los_espacios_sobrantes_se_limpian(client, cab):
    r = client.post("/mensajes", json={"asunto": "  Hola    mundo  ", "contenido": "  texto   con   espacios   de sobra  "}, headers=cab)
    assert r.json()["asunto"] == "Hola mundo" and r.json()["contenido"] == "texto con espacios de sobra"


def test_cada_cliente_ve_solo_sus_mensajes_y_el_administrador_todos(client, cab, adm):
    otro = _otro_cliente(client)
    client.post("/mensajes", json=MENSAJE, headers=cab)
    client.post("/mensajes", json={"asunto": "Otro asunto distinto", "contenido": "Contenido del otro cliente."}, headers=otro)
    assert len(client.get("/mensajes/mios", headers=cab).json()) == 1
    assert client.get("/mensajes/mios", headers=otro).json()[0]["asunto"] == "Otro asunto distinto"
    todos = client.get("/admin/mensajes", headers=adm).json()
    assert len(todos) == 2 and "Ana Gomez" in {m["autor"]["nombre"] for m in todos}


def test_el_administrador_responde_una_sola_vez_y_el_cliente_ve_quien_respondio(client, cab, adm):
    id_m = client.post("/mensajes", json=MENSAJE, headers=cab).json()["id"]
    r = client.post(f"/admin/mensajes/{id_m}/respuesta", json={"contenido": "Puedes llevar hasta 23 kg."}, headers=adm)
    assert r.status_code == 200, r.text
    assert r.json()["respuesta"]["contenido"] == "Puedes llevar hasta 23 kg." and r.json()["respuesta"]["administrador"]["nombre"]
    mio = client.get("/mensajes/mios", headers=cab).json()[0]
    assert mio["respuesta"]["contenido"] == "Puedes llevar hasta 23 kg." and mio["respuesta"]["creada_en"]

    otra = client.post(f"/admin/mensajes/{id_m}/respuesta", json={"contenido": "Segunda respuesta distinta"}, headers=adm)
    assert otra.status_code == 409 and otra.json()["error"]["code"] == "mensaje_ya_respondido"
    assert client.get("/mensajes/mios", headers=cab).json()[0]["respuesta"]["contenido"] == "Puedes llevar hasta 23 kg."


def test_filtrar_mensajes_sin_responder(client, cab, adm):
    a = client.post("/mensajes", json=MENSAJE, headers=cab).json()["id"]
    b = client.post("/mensajes", json={"asunto": "Segundo mensaje", "contenido": "Otro contenido bastante largo."}, headers=cab).json()["id"]
    client.post(f"/admin/mensajes/{a}/respuesta", json={"contenido": "Respondido"}, headers=adm)
    assert [m["id"] for m in client.get("/admin/mensajes", params={"sin_responder": "true"}, headers=adm).json()] == [b]
    assert len(client.get("/admin/mensajes", headers=adm).json()) == 2


def test_la_respuesta_valida_largo_y_existencia(client, cab, adm):
    id_m = client.post("/mensajes", json=MENSAJE, headers=cab).json()["id"]
    assert client.post(f"/admin/mensajes/{id_m}/respuesta", json={"contenido": "abc"}, headers=adm).status_code == 422
    assert client.post(f"/admin/mensajes/{id_m}/respuesta", json={"contenido": "x" * 1001}, headers=adm).status_code == 422
    r = client.post("/admin/mensajes/99999/respuesta", json={"contenido": "Hola, respuesta"}, headers=adm)
    assert r.status_code == 404
    assert client.get("/mensajes/mios", headers=cab).json()[0]["respuesta"] is None


def test_los_roles_de_mensajeria(client, cab, adm):
    id_m = client.post("/mensajes", json=MENSAJE, headers=cab).json()["id"]
    assert client.post("/mensajes", json=MENSAJE).status_code == 401
    assert client.get("/mensajes/mios").status_code == 401
    assert client.get("/admin/mensajes").status_code == 401
    assert client.post("/mensajes", json=MENSAJE, headers=adm).status_code == 403       # el administrador no inicia mensajes
    assert client.get("/mensajes/mios", headers=adm).status_code == 403
    assert client.get("/admin/mensajes", headers=cab).status_code == 403
    assert client.post(f"/admin/mensajes/{id_m}/respuesta", json={"contenido": "Hola, respuesta"}, headers=cab).status_code == 403


# ============================================================================ chat de soporte
CHAT = {**MENSAJE, "motivo": "equipaje"}


def test_los_enums_del_chat_usan_los_valores_de_la_migracion():
    # La migración 023 crea los tipos con valores en minúsculas; SQLAlchemy debe guardar los
    # `value` del Enum de Python, no los nombres en mayúsculas (fallaría en PostgreSQL).
    assert Mensaje.__table__.c.motivo.type.enums == [
        "consulta", "soporte_tecnico", "queja", "sugerencia", "facturacion", "cancelacion", "equipaje", "otro",
    ]
    assert Mensaje.__table__.c.estado.type.enums == ["abierto", "cerrado"]
    assert MensajeEntrada.__table__.c.lado.type.enums == ["cliente", "administrador"]


def test_abrir_chat_guarda_el_motivo_y_la_primera_entrada(client, cab):
    r = client.post("/mensajes", json=CHAT, headers=cab)
    assert r.status_code == 201, r.text
    cuerpo = r.json()
    assert cuerpo["motivo"] == "equipaje" and cuerpo["estado"] == "abierto" and cuerpo["sin_respuesta_admin"] is True
    assert cuerpo["total_entradas"] == 1 and cuerpo["ultima_entrada"]["lado"] == "cliente"
    hilo = client.get(f"/mensajes/{cuerpo['id']}", headers=cab).json()
    assert [e["lado"] for e in hilo["entradas"]] == ["cliente"]
    assert hilo["motivo"] == "equipaje" and hilo["cerrado_en"] is None


def test_un_mensaje_heredado_sin_entradas_muestra_el_contenido(client, cab, db_session):
    id_cliente = client.get("/me", headers=cab).json()["id"]
    antiguo = Mensaje(
        id_cliente=id_cliente, motivo=MotivoChat.OTRO, asunto="Mensaje antiguo",
        contenido="Contenido del mensaje anterior al chat",
    )
    db_session.add(antiguo)
    db_session.commit()
    r = client.get(f"/mensajes/{antiguo.id}", headers=cab)
    assert r.status_code == 200, r.text
    assert [e["contenido"] for e in r.json()["entradas"]] == ["Contenido del mensaje anterior al chat"]


def test_motivo_invalido_se_rechaza(client, cab):
    r = client.post("/mensajes", json={**CHAT, "motivo": "inventado"}, headers=cab)
    assert r.status_code == 422 and "motivo" in str(r.json()["error"]["fields"])


def test_cliente_y_administrador_escriben_varias_veces(client, cab, adm):
    id_m = client.post("/mensajes", json=CHAT, headers=cab).json()["id"]
    assert client.post(f"/mensajes/{id_m}/entradas", json={"contenido": "También tengo una maleta especial."}, headers=cab).status_code == 201
    r = client.post(f"/admin/mensajes/{id_m}/entradas", json={"contenido": "Cuéntanos qué llevas."}, headers=adm)
    assert r.status_code == 201, r.text
    assert client.post(f"/admin/mensajes/{id_m}/entradas", json={"contenido": "Recuerda el código de reserva."}, headers=adm).status_code == 201
    hilo = client.get(f"/mensajes/{id_m}", headers=cab).json()
    assert [e["lado"] for e in hilo["entradas"]] == ["cliente", "cliente", "administrador", "administrador"]
    assert all(e["administrador"] for e in hilo["entradas"] if e["lado"] == "administrador")
    mio = client.get("/mensajes/mios", headers=cab).json()[0]
    assert mio["total_entradas"] == 4 and mio["sin_respuesta_admin"] is False
    assert mio["ultima_entrada"]["contenido"] == "Recuerda el código de reserva."


def test_filtros_por_motivo_y_estado_en_bandeja_y_en_cliente(client, cab, adm):
    a = client.post("/mensajes", json=CHAT, headers=cab).json()["id"]
    b = client.post("/mensajes", json={**MENSAJE, "motivo": "facturacion"}, headers=cab).json()["id"]
    todos = client.get("/admin/mensajes", headers=adm).json()
    assert {m["id"] for m in todos} == {a, b}
    por_motivo = client.get("/admin/mensajes", params={"motivo": "equipaje"}, headers=adm).json()
    assert [m["id"] for m in por_motivo] == [a]
    assert [m["id"] for m in client.get("/mensajes/mios", params={"motivo": "facturacion"}, headers=cab).json()] == [b]
    assert len(client.get("/admin/mensajes", params={"estado": "abierto"}, headers=adm).json()) == 2
    assert client.post(f"/admin/mensajes/{a}/cerrar", headers=adm).status_code == 200
    assert [m["id"] for m in client.get("/admin/mensajes", params={"estado": "cerrado"}, headers=adm).json()] == [a]
    assert [m["id"] for m in client.get("/mensajes/mios", params={"estado": "cerrado"}, headers=cab).json()] == [a]


def test_admin_cierra_el_chat_en_cualquier_momento_y_queda_solo_lectura(client, cab, adm):
    id_m = client.post("/mensajes", json=CHAT, headers=cab).json()["id"]
    cerrado = client.post(f"/admin/mensajes/{id_m}/cerrar", headers=adm)
    assert cerrado.status_code == 200, cerrado.text
    assert cerrado.json()["estado"] == "cerrado" and cerrado.json()["cerrado_en"]
    assert cerrado.json()["cerrado_por"]["nombre"]
    assert client.post(f"/admin/mensajes/{id_m}/cerrar", headers=adm).json()["error"]["code"] == "chat_ya_cerrado"
    for metodo, url, json in (
        ("post", f"/mensajes/{id_m}/entradas", {"contenido": "Otra duda"}),
        ("post", f"/admin/mensajes/{id_m}/entradas", {"contenido": "Otra respuesta"}),
    ):
        r = getattr(client, metodo)(url, json=json, headers=cab if "admin" not in url else adm)
        assert r.status_code == 409 and r.json()["error"]["code"] == "chat_cerrado"
    hilo = client.get(f"/mensajes/{id_m}", headers=cab).json()
    assert len(hilo["entradas"]) == 1  # nadie pudo escribir después de cerrar


def test_sin_responder_incluye_respuestas_heredadas_y_excluye_ya_respondidos(client, cab, adm, db_session):
    id_cliente = client.get("/me", headers=cab).json()["id"]
    sin_responder = Mensaje(id_cliente=id_cliente, motivo=MotivoChat.OTRO, asunto="Sin respuesta aún",
                            contenido="Nadie me ha contestado todavía")
    respondido = Mensaje(id_cliente=id_cliente, motivo=MotivoChat.OTRO, asunto="Respondido en el contrato viejo",
                         contenido="Este sí tiene respuesta heredada")
    db_session.add_all([sin_responder, respondido])
    db_session.commit()
    db_session.add(Respuesta(id_mensaje=respondido.id, id_administrador=None, contenido="Respuesta anterior"))
    db_session.commit()
    pendientes = client.get("/admin/mensajes", params={"sin_responder": "true"}, headers=adm).json()
    ids = [m["id"] for m in pendientes]
    assert sin_responder.id in ids and respondido.id not in ids, ids
    assert all(m["sin_respuesta_admin"] for m in pendientes)


def test_el_administrador_abre_el_hilo_y_root_no(client, cab, adm):
    id_m = client.post("/mensajes", json=CHAT, headers=cab).json()["id"]
    r = client.get(f"/mensajes/{id_m}", headers=adm)
    assert r.status_code == 200, r.text
    assert r.json()["autor"]["nombre"] and [e["lado"] for e in r.json()["entradas"]] == ["cliente"]
    settings = get_settings()
    root = auth_headers(login(client, settings.ROOT_ID, settings.ROOT_PASSWORD))
    assert client.get(f"/mensajes/{id_m}", headers=root).status_code == 403


def test_un_cliente_no_ve_el_chat_de_otro(client, cab, adm):
    id_m = client.post("/mensajes", json=CHAT, headers=cab).json()["id"]
    otro = _otro_cliente(client)
    assert client.get(f"/mensajes/{id_m}", headers=otro).status_code == 404
    assert client.post(f"/mensajes/{id_m}/entradas", json={"contenido": "Cosa ajena"}, headers=otro).status_code == 404
    assert client.post(f"/admin/mensajes/{id_m}/cerrar", headers=cab).status_code == 403
