"""HU34-HU38 y HU26-HU28 (Sprint 3, B1-19 a B1-25): tiquete, mapa de sillas, cambio unico de silla, check-in con
sesion y rapido, pasabordo en PDF, y la decision por tiquete de un vuelo cancelado (reubicar o reintegrar).

Reutiliza los ayudantes de `test_compras` (vuelos, viajeros, clientes) y los fixtures de administrador de `test_contrato_vuelos`.
"""
from datetime import timedelta

import pytest
from sqlalchemy import func, select

from app.modules.compras.models import Compra, EstadoTiquete, Pasabordo, Tiquete
from app.modules.financiero.models import MovimientoBilletera, TipoMovimiento
from app.modules.vuelos.models import Asiento, ClaseAsiento, EstadoAsiento, Vuelo
from tests.conftest import auth_headers, recargar
from tests.test_compras import _cuerpo, _cupos, _item, _otro_cliente, _saldo, _token, _viajero, _vuelo
from tests.test_contrato_vuelos import token_admin  # noqa: F401


# ------------------------------------------------------------------------- ayudas
@pytest.fixture()
def adm(token_admin):
    return auth_headers(token_admin)


@pytest.fixture()
def cab(client):
    return auth_headers(_token(client))


@pytest.fixture()
def con_saldo(client, cab):
    recargar(client, cab, 20_000_000)
    return cab


@pytest.fixture()
def lejano(db_session):
    """Sale en 3 dias: el check-in todavia no abre."""
    return _vuelo(db_session)


@pytest.fixture()
def proximo(db_session):
    """Sale en 5 horas: dentro de la ventana de check-in (24 h -> 1 h antes)."""
    return _vuelo(db_session, en=timedelta(hours=5))


def _comprar(client, headers, vuelo, viajeros=None, **extra) -> list[dict]:
    resp = client.post("/compras", json=_cuerpo(_item(vuelo, viajeros, **extra)), headers=headers)
    assert resp.status_code == 201, resp.text
    return resp.json()["tiquetes"]


def _un_tiquete(client, headers, vuelo, n=1, **extra) -> dict:
    return _comprar(client, headers, vuelo, [_viajero(n)], **extra)[0]


def _asiento_libre(db, vuelo, clase=ClaseAsiento.ECONOMICA, excepto=()) -> Asiento:
    db.expire_all()
    return db.scalars(
        select(Asiento)
        .where(Asiento.id_vuelo == vuelo.id, Asiento.clase == clase, Asiento.estado == EstadoAsiento.DISPONIBLE, Asiento.id.notin_(excepto or [0]))
        .order_by(Asiento.fila, Asiento.columna)
    ).first()


def _asiento_de(db, id_tiquete) -> Asiento | None:
    db.expire_all()
    return db.scalar(select(Asiento).where(Asiento.id_tiquete == id_tiquete))


# ============================================================================ HU36: consultar tiquete
def test_consultar_tiquete_trae_checkin_cambios_decision_y_pasabordo(client, con_saldo, lejano):
    t = _un_tiquete(client, con_saldo, lejano)
    resp = client.get(f"/tiquetes/{t['id']}", headers=con_saldo)
    assert resp.status_code == 200, resp.text
    cuerpo = resp.json()
    assert cuerpo["id"] == t["id"] and cuerpo["estado"] == "comprado" and cuerpo["clase"] == "economica"
    assert cuerpo["checkin_en"] is None and cuerpo["cambios_silla"] == 0
    assert cuerpo["decision_cancelacion"] is None and cuerpo["pasabordo"] is None
    assert cuerpo["vuelo"]["codigo"] == lejano.codigo and cuerpo["vuelo"]["estado"] == "programado"
    assert {"documento", "nombres", "apellidos", "correo", "fecha_nacimiento", "genero", "telefono",
            "nombre_contacto", "telefono_contacto"} <= set(cuerpo["viajero"])
    assert cuerpo["numero_silla"] == t["numero_silla"] and cuerpo["precio"] == 200_000


def test_el_historial_refleja_checkin_y_pasabordo(client, con_saldo, proximo):
    t = _un_tiquete(client, con_saldo, proximo)
    assert client.post(f"/tiquetes/{t['id']}/check-in", headers=con_saldo).status_code == 200
    item = client.get("/mi-historial", headers=con_saldo).json()["items"][0]["tiquetes"][0]
    assert item["checkin_en"] is not None and item["pasabordo"]["vigente"] is True
    assert item["decision_cancelacion"] is None and item["cambios_silla"] == 0


def test_un_tiquete_ajeno_o_inexistente_da_404_y_exige_sesion_de_cliente(client, con_saldo, adm, lejano):
    t = _un_tiquete(client, con_saldo, lejano)
    otro = _otro_cliente(client)
    for ruta in (f"/tiquetes/{t['id']}", f"/tiquetes/{t['id']}/asientos", "/tiquetes/99999"):
        assert client.get(ruta, headers=otro).status_code == 404, ruta
    assert client.patch(f"/tiquetes/{t['id']}/silla", json={"asiento_id": 1}, headers=otro).status_code == 404
    assert client.post(f"/tiquetes/{t['id']}/check-in", headers=otro).status_code == 404
    assert client.get(f"/tiquetes/{t['id']}/pasabordo", headers=otro).status_code == 404
    assert client.get(f"/tiquetes/{t['id']}").status_code == 401
    assert client.get(f"/tiquetes/{t['id']}", headers=adm).status_code == 403


# ============================================================================ HU37: mapa de sillas
def test_el_mapa_tiene_150_sillas_nacional_y_250_internacional_con_estados_visuales(client, db_session, con_saldo, lejano):
    mio = _un_tiquete(client, con_saldo, lejano, 1)
    otro = _otro_cliente(client)
    comprado_ajeno = client.post("/compras", json=_cuerpo(_item(lejano, [_viajero(5)])), headers=_recargado(client, otro))
    assert comprado_ajeno.status_code == 201, comprado_ajeno.text
    reservado = client.post("/reservas", json=_cuerpo(_item(lejano, [_viajero(6)])), headers=_token_nuevo(client)).json()["tiquetes"][0]

    resp = client.get(f"/tiquetes/{mio['id']}/asientos", headers=con_saldo)
    assert resp.status_code == 200, resp.text
    mapa = resp.json()
    assert len(mapa) == 150 and len({a["id"] for a in mapa}) == 150
    por_numero = {a["numero"]: a for a in mapa}
    assert por_numero[mio["numero_silla"]]["estado_visual"] == "mia"
    assert sum(a["estado_visual"] == "mia" for a in mapa) == 1
    assert por_numero[comprado_ajeno.json()["tiquetes"][0]["numero_silla"]]["estado_visual"] == "no_disponible"
    assert por_numero[reservado["numero_silla"]]["estado_visual"] == "reservada"
    assert sum(a["estado_visual"] == "disponible" for a in mapa) == 147
    assert {a["columna"] for a in mapa} == set("ABCDEF")
    primera = [a for a in mapa if a["clase"] == "primera"]
    assert len(primera) == 25 and all(a["espacio_extra"] for a in primera)
    assert not any(a["seleccionable"] for a in primera)  # el tiquete es economica
    assert all(a["seleccionable"] for a in mapa if a["estado_visual"] == "disponible" and a["clase"] == "economica")

    internacional = _vuelo(db_session, "BOG", "MIA")
    t = _un_tiquete(client, con_saldo, internacional, 9)
    assert len(client.get(f"/tiquetes/{t['id']}/asientos", headers=con_saldo).json()) == 250


def _token_nuevo(client):
    """Cliente adicional con saldo (cada llamada crea uno distinto)."""
    n = len(client.app.state.__dict__.setdefault("_n", [])) + 3
    client.app.state._n.append(n)
    h = auth_headers(_token(client, dni=f"30000{n:05d}", usuario=f"extra{n}", correo=f"extra{n}@example.com"))
    recargar(client, h, 5_000_000)
    return h


def _recargado(client, headers):
    recargar(client, headers, 5_000_000)
    return headers


# ============================================================================ HU37: cambio unico de silla
def test_cambiar_la_silla_una_vez_libera_la_anterior_y_toma_la_nueva(client, db_session, con_saldo, lejano):
    t = _un_tiquete(client, con_saldo, lejano)
    vieja = _asiento_de(db_session, t["id"])
    nueva = _asiento_libre(db_session, lejano, excepto=[vieja.id])
    resp = client.patch(f"/tiquetes/{t['id']}/silla", json={"asiento_id": nueva.id}, headers=con_saldo)
    assert resp.status_code == 200, resp.text
    assert resp.json()["numero_silla"] == nueva.numero and resp.json()["cambios_silla"] == 1
    assert _asiento_de(db_session, t["id"]).id == nueva.id
    db_session.expire_all()
    assert db_session.get(Asiento, vieja.id).estado == EstadoAsiento.DISPONIBLE and db_session.get(Asiento, vieja.id).id_tiquete is None

    otra = _asiento_libre(db_session, lejano, excepto=[vieja.id, nueva.id])
    segundo = client.patch(f"/tiquetes/{t['id']}/silla", json={"asiento_id": otra.id}, headers=con_saldo)
    assert segundo.status_code == 409 and segundo.json()["error"]["code"] == "cambio_silla_agotado"
    assert client.get(f"/tiquetes/{t['id']}", headers=con_saldo).json()["numero_silla"] == nueva.numero


def test_la_silla_de_otro_la_de_otra_clase_o_la_propia_se_rechazan_sin_gastar_el_cambio(client, db_session, con_saldo, lejano):
    t = _un_tiquete(client, con_saldo, lejano, 1)
    ocupada = _asiento_de(db_session, _un_tiquete(client, con_saldo, lejano, 2)["id"])
    primera = _asiento_libre(db_session, lejano, ClaseAsiento.PRIMERA)
    propia = _asiento_de(db_session, t["id"])
    ajena = _asiento_libre(db_session, _vuelo(db_session, "MDE", "CLO"))

    def cambiar(id_asiento):
        return client.patch(f"/tiquetes/{t['id']}/silla", json={"asiento_id": id_asiento}, headers=con_saldo)

    r = cambiar(ocupada.id)
    assert r.status_code == 409 and r.json()["error"]["code"] == "asiento_no_disponible"
    r = cambiar(primera.id)
    assert r.status_code == 422 and r.json()["error"]["code"] == "asiento_clase_invalida"
    r = cambiar(propia.id)
    assert r.status_code == 422 and r.json()["error"]["code"] == "misma_silla"
    r = cambiar(ajena.id)
    assert r.status_code == 404 and r.json()["error"]["code"] == "asiento_no_encontrado"
    assert cambiar(0).status_code == 404
    assert client.patch(f"/tiquetes/{t['id']}/silla", json={}, headers=con_saldo).status_code == 422
    assert client.get(f"/tiquetes/{t['id']}", headers=con_saldo).json()["cambios_silla"] == 0  # ningun intento gasto el cambio


def test_dos_tiquetes_no_pueden_quedarse_la_misma_silla(client, db_session, con_saldo, lejano):
    """Simula la carrera: la segunda peticion ve la silla ya tomada y su cambio unico no se consume."""
    a = _un_tiquete(client, con_saldo, lejano, 1)
    b = _un_tiquete(client, con_saldo, lejano, 2)
    objetivo = _asiento_libre(db_session, lejano)
    assert client.patch(f"/tiquetes/{a['id']}/silla", json={"asiento_id": objetivo.id}, headers=con_saldo).status_code == 200
    r = client.patch(f"/tiquetes/{b['id']}/silla", json={"asiento_id": objetivo.id}, headers=con_saldo)
    assert r.status_code == 409
    assert client.get(f"/tiquetes/{b['id']}", headers=con_saldo).json()["cambios_silla"] == 0
    db_session.expire_all()
    assert db_session.scalar(select(func.count()).select_from(Tiquete).where(Tiquete.id_vuelo == lejano.id, Tiquete.numero_silla == objetivo.numero)) == 1


def test_una_reserva_tambien_puede_cambiar_de_silla_pero_no_un_tiquete_cancelado(client, db_session, con_saldo, lejano):
    reserva = client.post("/reservas", json=_cuerpo(_item(lejano)), headers=con_saldo).json()
    t = reserva["tiquetes"][0]
    nueva = _asiento_libre(db_session, lejano)
    assert client.patch(f"/tiquetes/{t['id']}/silla", json={"asiento_id": nueva.id}, headers=con_saldo).status_code == 200
    client.post(f"/reservas/{reserva['id']}/cancelar", headers=con_saldo)
    otra = _asiento_libre(db_session, lejano)
    r = client.patch(f"/tiquetes/{t['id']}/silla", json={"asiento_id": otra.id}, headers=con_saldo)
    assert r.status_code == 409 and r.json()["error"]["code"] == "tiquete_no_activo"


# ============================================================================ HU34: check-in con sesion
def test_checkin_dentro_de_la_ventana_genera_pasabordo_pdf_y_lo_envia_por_correo(client, con_saldo, proximo, correos):
    t = _un_tiquete(client, con_saldo, proximo)
    antes = len(correos)
    resp = client.post(f"/tiquetes/{t['id']}/check-in", headers=con_saldo)
    assert resp.status_code == 200, resp.text
    cuerpo = resp.json()
    assert cuerpo["tiquete"]["estado"] == "comprado"  # D2: el check-in no cambia el estado
    assert cuerpo["tiquete"]["checkin_en"] is not None
    assert cuerpo["pasabordo"]["codigo"].startswith("PB-") and cuerpo["pasabordo"]["vigente"] is True

    nuevos = [c for c in correos[antes:] if "pasabordo" in c["asunto"].lower()]
    assert nuevos, [c["asunto"] for c in correos[antes:]]
    adjuntos = nuevos[0]["adjuntos"]
    assert adjuntos[0][0].startswith("pasabordo-") and adjuntos[0][2] == "application/pdf" and adjuntos[0][1][:5] == b"%PDF-"
    assert t["codigo_reserva"] in nuevos[0]["cuerpo"]

    pdf = client.get(f"/tiquetes/{t['id']}/pasabordo", headers=con_saldo)
    assert pdf.status_code == 200 and pdf.headers["content-type"] == "application/pdf"
    assert pdf.content[:5] == b"%PDF-" and "pasabordo-PB-" in pdf.headers["content-disposition"]


def test_checkin_fuera_de_la_ventana_se_rechaza(client, db_session, con_saldo, lejano):
    antes = _un_tiquete(client, con_saldo, lejano, 1)
    r = client.post(f"/tiquetes/{antes['id']}/check-in", headers=con_saldo)
    assert r.status_code == 409 and r.json()["error"]["code"] == "fuera_de_ventana_checkin"
    assert "24 horas" in r.json()["error"]["message"]

    tarde = _un_tiquete(client, con_saldo, _vuelo(db_session, "MDE", "CLO", en=timedelta(hours=3)), 2)
    # el vuelo ya esta a 3 h: dentro; se acerca a 30 min (cerrado) moviendo la salida
    vuelo = db_session.get(Tiquete, tarde["id"]).vuelo
    vuelo.salida_utc = vuelo.salida_utc - timedelta(hours=2, minutes=30)
    db_session.commit()
    r = client.post(f"/tiquetes/{tarde['id']}/check-in", headers=con_saldo)
    assert r.status_code == 409 and "1 hora" in r.json()["error"]["message"]
    assert client.get(f"/tiquetes/{antes['id']}", headers=con_saldo).json()["checkin_en"] is None


def test_la_ventana_incluye_exactamente_24_horas_y_1_hora_antes(client, db_session, con_saldo):
    for horas, ok in ((23.9, True), (1.2, True), (24.5, False), (0.5, False)):
        vuelo = _vuelo(db_session, en=timedelta(hours=horas))
        t = _un_tiquete(client, con_saldo, vuelo, int(horas * 10))
        r = client.post(f"/tiquetes/{t['id']}/check-in", headers=con_saldo)
        assert (r.status_code == 200) == ok, (horas, r.text)


def test_solo_los_tiquetes_comprados_hacen_checkin(client, con_saldo, proximo):
    reserva = client.post("/reservas", json=_cuerpo(_item(proximo)), headers=con_saldo).json()
    t = reserva["tiquetes"][0]
    r = client.post(f"/tiquetes/{t['id']}/check-in", headers=con_saldo)
    assert r.status_code == 409 and r.json()["error"]["code"] == "tiquete_no_comprado"
    pagada = client.post(f"/reservas/{reserva['id']}/comprar", headers=con_saldo)
    assert pagada.status_code == 201
    assert client.post(f"/tiquetes/{t['id']}/check-in", headers=con_saldo).status_code == 200


def test_el_checkin_no_se_repite_ni_duplica_el_pasabordo(client, db_session, con_saldo, proximo):
    t = _un_tiquete(client, con_saldo, proximo)
    assert client.post(f"/tiquetes/{t['id']}/check-in", headers=con_saldo).status_code == 200
    r = client.post(f"/tiquetes/{t['id']}/check-in", headers=con_saldo)
    assert r.status_code == 409 and r.json()["error"]["code"] == "checkin_ya_realizado"
    assert db_session.scalar(select(func.count()).select_from(Pasabordo).where(Pasabordo.id_tiquete == t["id"])) == 1


def test_el_indice_unico_impide_dos_pasabordos_vigentes(db_session, client, con_saldo, proximo):
    from sqlalchemy.exc import IntegrityError

    t = _un_tiquete(client, con_saldo, proximo)
    db_session.add_all([Pasabordo(codigo="PB-AAAAAA", id_tiquete=t["id"]), Pasabordo(codigo="PB-BBBBBB", id_tiquete=t["id"])])
    with pytest.raises(IntegrityError):
        db_session.commit()


def test_elegir_silla_dentro_del_checkin_cuenta_como_el_unico_cambio(client, db_session, con_saldo, proximo):
    t = _un_tiquete(client, con_saldo, proximo)
    nueva = _asiento_libre(db_session, proximo)
    r = client.post(f"/tiquetes/{t['id']}/check-in", json={"asiento_id": nueva.id}, headers=con_saldo)
    assert r.status_code == 200, r.text
    assert r.json()["tiquete"]["numero_silla"] == nueva.numero and r.json()["tiquete"]["cambios_silla"] == 1
    # D3: despues del check-in la silla es inmutable
    otra = _asiento_libre(db_session, proximo)
    c = client.patch(f"/tiquetes/{t['id']}/silla", json={"asiento_id": otra.id}, headers=con_saldo)
    assert c.status_code == 409 and c.json()["error"]["code"] == "checkin_realizado"


def test_checkin_con_cambio_ya_usado_no_se_registra_y_con_la_misma_silla_si(client, db_session, con_saldo, proximo):
    t = _un_tiquete(client, con_saldo, proximo)
    primera = _asiento_libre(db_session, proximo)
    assert client.patch(f"/tiquetes/{t['id']}/silla", json={"asiento_id": primera.id}, headers=con_saldo).status_code == 200
    otra = _asiento_libre(db_session, proximo)
    r = client.post(f"/tiquetes/{t['id']}/check-in", json={"asiento_id": otra.id}, headers=con_saldo)
    assert r.status_code == 409 and r.json()["error"]["code"] == "cambio_silla_agotado"
    assert client.get(f"/tiquetes/{t['id']}", headers=con_saldo).json()["checkin_en"] is None  # nada quedo a medias
    assert db_session.scalar(select(func.count()).select_from(Pasabordo)) == 0
    ok = client.post(f"/tiquetes/{t['id']}/check-in", json={"asiento_id": primera.id}, headers=con_saldo)  # conserva la suya
    assert ok.status_code == 200 and ok.json()["tiquete"]["numero_silla"] == primera.numero


def test_despues_del_checkin_no_se_puede_cancelar_la_compra(client, db_session, con_saldo, proximo):
    t = _un_tiquete(client, con_saldo, proximo)
    compra = client.get("/mi-historial", headers=con_saldo).json()["items"][0]
    assert client.post(f"/tiquetes/{t['id']}/check-in", headers=con_saldo).status_code == 200
    r = client.post(f"/compras/{compra['id']}/cancelar", headers=con_saldo)
    assert r.status_code == 409 and r.json()["error"]["code"] == "checkin_realizado"
    assert _saldo(client, con_saldo) == 20_000_000 - 200_000


def test_el_pasabordo_no_se_descarga_sin_checkin(client, con_saldo, proximo):
    t = _un_tiquete(client, con_saldo, proximo)
    r = client.get(f"/tiquetes/{t['id']}/pasabordo", headers=con_saldo)
    assert r.status_code == 404 and r.json()["error"]["code"] == "pasabordo_no_encontrado"


def test_si_el_correo_falla_el_checkin_igual_queda_hecho_y_el_pdf_se_reintenta(client, db_session, con_saldo, proximo, correos, monkeypatch):
    from app.core import email as email_module
    from app.modules.notificaciones import service as bandeja
    from app.modules.notificaciones.models import NotificacionPendiente

    t = _un_tiquete(client, con_saldo, proximo)
    original = email_module._enviar

    def _caido(*args, **kwargs):
        raise email_module.CorreoError("SMTP caido")

    monkeypatch.setattr(email_module, "_enviar", _caido)
    assert client.post(f"/tiquetes/{t['id']}/check-in", headers=con_saldo).status_code == 200
    db_session.expire_all()
    pendiente = db_session.scalars(select(NotificacionPendiente).where(NotificacionPendiente.tipo == "pasabordo")).first()
    assert pendiente is not None and pendiente.estado == "pendiente" and pendiente.id_pasabordo is not None

    monkeypatch.setattr(email_module, "_enviar", original)
    pendiente.proximo_intento_en = pendiente.proximo_intento_en - timedelta(hours=1)
    db_session.commit()
    antes = len(correos)
    assert bandeja.enviar_pendientes(db_session) >= 1
    assert correos[antes]["adjuntos"][0][1][:5] == b"%PDF-"


# ============================================================================ HU35 / HU38: check-in rapido
def _rapido(t, **cambios) -> dict:
    return dict({"codigo_reserva": t["codigo_reserva"], "documento": t["viajero"]["documento"]}, **cambios)


def test_validar_normaliza_codigo_y_documento_y_no_revela_cual_fallo(client, con_saldo, proximo):
    t = _un_tiquete(client, con_saldo, proximo)
    doc = t["viajero"]["documento"]
    flojo = dict(codigo_reserva=f" {t['codigo_reserva'][:4].lower()} {t['codigo_reserva'][4:].lower()} ", documento=f"{doc[:3]}.{doc[3:6]}-{doc[6:]} ")
    r = client.post("/check-in/rapido/validar", json=flojo)  # publico: sin sesion
    assert r.status_code == 200, r.text
    assert r.json()["id"] == t["id"]

    malo_doc = client.post("/check-in/rapido/validar", json=_rapido(t, documento="999999999"))
    malo_cod = client.post("/check-in/rapido/validar", json=_rapido(t, codigo_reserva="ZZZZZZZZ"))
    assert malo_doc.status_code == malo_cod.status_code == 404
    assert malo_doc.json()["error"] == malo_cod.json()["error"]  # mismo mensaje: no se sabe cual dato fallo
    assert client.post("/check-in/rapido/validar", json={"codigo_reserva": "AB"}).status_code == 422


def test_validar_con_sesion_reconoce_el_tiquete_del_dueno_aunque_el_documento_no_coincida(client, con_saldo, proximo):
    t = _un_tiquete(client, con_saldo, proximo)
    q = _rapido(t, documento="999999999")
    # Sin sesion el codigo ajeno y el documento equivocado siguen siendo el mismo 404 (no se revela nada).
    assert client.post("/check-in/rapido/validar", json=q).status_code == 404
    # El dueno con sesion puede validar solo con el codigo: vera el motivo real (aqui, la ventana ya abierta).
    r = client.post("/check-in/rapido/validar", json=q, headers=con_saldo)
    assert r.status_code == 200, r.text
    assert r.json()["id"] == t["id"]
    assert client.get("/check-in/rapido/asientos", params=q, headers=con_saldo).status_code == 200
    # Otro cliente autenticado no puede usar el codigo ajeno.
    assert client.post("/check-in/rapido/validar", json=q, headers=_otro_cliente(client)).status_code == 404


def test_rapido_rechaza_reservas_sin_pagar_y_tiquetes_cancelados(client, con_saldo, proximo):
    reserva = client.post("/reservas", json=_cuerpo(_item(proximo)), headers=con_saldo).json()
    t = reserva["tiquetes"][0]
    r = client.post("/check-in/rapido/validar", json=_rapido(t))
    assert r.status_code == 409 and r.json()["error"]["code"] == "tiquete_no_comprado"
    client.post(f"/reservas/{reserva['id']}/cancelar", headers=con_saldo)
    r = client.post("/check-in/rapido/validar", json=_rapido(t))
    assert r.status_code == 409 and r.json()["error"]["code"] == "tiquete_no_activo"


def test_rapido_completo_sin_sesion_con_silla_y_pasabordo(client, db_session, con_saldo, proximo, correos):
    t = _un_tiquete(client, con_saldo, proximo)
    q = {"codigo_reserva": t["codigo_reserva"], "documento": t["viajero"]["documento"]}
    mapa = client.get("/check-in/rapido/asientos", params=q)
    assert mapa.status_code == 200 and len(mapa.json()) == 150
    assert sum(a["estado_visual"] == "mia" for a in mapa.json()) == 1
    elegida = next(a for a in mapa.json() if a["seleccionable"])
    assert client.get("/check-in/rapido/asientos", params=dict(q, documento="999999")).status_code == 404

    antes = len(correos)
    r = client.post("/check-in/rapido/confirmar", json=dict(q, asiento_id=elegida["id"]))
    assert r.status_code == 200, r.text
    assert r.json()["tiquete"]["numero_silla"] == elegida["numero"] and r.json()["tiquete"]["cambios_silla"] == 1
    para = [c for c in correos[antes:] if c["destinatario"] == t["viajero"]["correo"] and c["adjuntos"]]
    assert para and para[0]["adjuntos"][0][1][:5] == b"%PDF-"

    pdf = client.post("/check-in/rapido/pasabordo", json=q)
    assert pdf.status_code == 200 and pdf.content[:5] == b"%PDF-"
    otra = client.post("/check-in/rapido/confirmar", json=q)
    assert otra.status_code == 409 and otra.json()["error"]["code"] == "checkin_ya_realizado"


def test_rapido_aplica_las_mismas_reglas_de_ventana_y_el_pdf_exige_checkin(client, con_saldo, lejano):
    t = _un_tiquete(client, con_saldo, lejano)
    r = client.post("/check-in/rapido/confirmar", json=_rapido(t))
    assert r.status_code == 409 and r.json()["error"]["code"] == "fuera_de_ventana_checkin"
    assert client.post("/check-in/rapido/pasabordo", json=_rapido(t)).status_code == 404


def test_rapido_en_un_trayecto_completo_elige_el_tramo_que_corresponde(client, db_session, con_saldo):
    ida = _vuelo(db_session, en=timedelta(hours=5))
    vuelta = _vuelo(db_session, "MDE", "BOG", en=timedelta(days=4))
    resp = client.post("/compras", json=_cuerpo(_item(ida, trayecto="completo", vuelo_regreso_id=vuelta.id)), headers=con_saldo)
    assert resp.status_code == 201, resp.text
    ti, tv = resp.json()["tiquetes"]
    assert ti["codigo_reserva"] == tv["codigo_reserva"]
    q = dict(codigo_reserva=ti["codigo_reserva"], documento=ti["viajero"]["documento"])
    assert client.post("/check-in/rapido/validar", json=q).json()["id"] == ti["id"]
    assert client.post("/check-in/rapido/confirmar", json=q).status_code == 200
    # ya hizo el de ida: el siguiente es el de regreso, que aun no abre
    assert client.post("/check-in/rapido/validar", json=q).json()["id"] == tv["id"]
    r = client.post("/check-in/rapido/confirmar", json=q)
    assert r.status_code == 409 and r.json()["error"]["code"] == "fuera_de_ventana_checkin"


# ============================================================================ HU26-HU28: cancelacion, reubicar y reintegrar
def _cancelar(client, adm, vuelo, causa="clima"):
    r = client.patch(f"/admin/vuelos/{vuelo.id}/cancelar", json={"causa": causa}, headers=adm)
    assert r.status_code == 200, r.text
    return r.json()


def test_los_afectados_quedan_pendientes_y_las_alternativas_exigen_destino_y_valor(client, db_session, con_saldo, adm, lejano):
    t = _un_tiquete(client, con_saldo, lejano)
    igual = _vuelo(db_session, "BOG", "MDE", en=timedelta(days=5))                       # mismo destino y valor: sirve
    otro_origen = _vuelo(db_session, "CLO", "MDE", en=timedelta(days=6))                 # mismo destino y valor: sirve (el plan solo pide destino)
    caro = _vuelo(db_session, "BOG", "MDE", en=timedelta(days=5, hours=2), costo=300_000)
    otro_destino = _vuelo(db_session, "BOG", "CLO", en=timedelta(days=5))
    agotado = _vuelo(db_session, "BOG", "MDE", en=timedelta(days=5, hours=3))
    agotado.cupos_economica = 0
    pasado = _vuelo(db_session, "BOG", "MDE", en=timedelta(days=-1))
    db_session.commit()

    cancelacion = _cancelar(client, adm, lejano)
    assert [a["id"] for a in cancelacion["afectados"]] == [t["id"]]
    assert cancelacion["afectados"][0]["decision_cancelacion"] == "pendiente"
    assert cancelacion["afectados"][0]["viajero"]["documento"] == t["viajero"]["documento"]
    assert _saldo(client, con_saldo) == 20_000_000 - 200_000  # sin reintegro automatico

    alt = client.get(f"/admin/vuelos/{lejano.id}/alternativas", params={"tiquete_id": t["id"]}, headers=adm)
    assert alt.status_code == 200, alt.text
    assert [a["id_vuelo"] for a in alt.json()] == [igual.id, otro_origen.id]
    assert alt.json()[0]["precio"] == 200_000 and alt.json()[0]["cupos_disponibles"] > 0 and alt.json()[0]["moneda"] == "COP"
    ids_sin_tiquete = {a["id_vuelo"] for a in client.get(f"/admin/vuelos/{lejano.id}/alternativas", headers=adm).json()}
    assert ids_sin_tiquete == {igual.id, otro_origen.id}
    assert {caro.id, otro_destino.id, agotado.id, pasado.id}.isdisjoint(ids_sin_tiquete)
    assert client.get("/admin/vuelos/99999/alternativas", headers=adm).status_code == 404
    assert client.get(f"/admin/vuelos/{lejano.id}/alternativas", params={"tiquete_id": 99999}, headers=adm).status_code == 404


def test_reubicar_conserva_codigo_clase_y_precio_y_cambia_vuelo_y_silla(client, db_session, con_saldo, adm, lejano, correos):
    t = _un_tiquete(client, con_saldo, lejano)
    alterno = _vuelo(db_session, "BOG", "MDE", en=timedelta(days=5))
    silla_vieja = _asiento_de(db_session, t["id"])
    cupos_antes = _cupos(db_session, alterno)
    _cancelar(client, adm, lejano)

    antes = len(correos)
    r = client.post(f"/admin/tiquetes/{t['id']}/reubicar", json={"id_vuelo": alterno.id}, headers=adm)
    assert r.status_code == 200, r.text
    nuevo = r.json()
    assert nuevo["vuelo"]["codigo"] == alterno.codigo and nuevo["codigo_reserva"] == t["codigo_reserva"]
    assert nuevo["clase"] == "economica" and nuevo["precio"] == 200_000 and nuevo["estado"] == "comprado"
    assert nuevo["decision_cancelacion"] == "reubicado" and nuevo["cambios_silla"] == 0  # D4: no consume el cambio
    assert nuevo["numero_silla"] is not None and nuevo["checkin_en"] is None

    db_session.expire_all()
    assert db_session.get(Asiento, silla_vieja.id).estado == EstadoAsiento.DISPONIBLE
    asiento_nuevo = _asiento_de(db_session, t["id"])
    assert asiento_nuevo.id_vuelo == alterno.id and asiento_nuevo.numero == nuevo["numero_silla"]
    assert _cupos(db_session, alterno) == (cupos_antes[0], cupos_antes[1] - 1)
    correo = [c for c in correos[antes:] if "reubic" in c["asunto"].lower()]
    assert correo and alterno.codigo in correo[0]["cuerpo"] and t["codigo_reserva"] in correo[0]["cuerpo"]

    afectados = client.get(f"/admin/vuelos/{lejano.id}/afectados", headers=adm).json()
    assert [(a["id"], a["decision_cancelacion"], a["vuelo_actual"]) for a in afectados] == [(t["id"], "reubicado", alterno.codigo)]

    doble = client.post(f"/admin/tiquetes/{t['id']}/reubicar", json={"id_vuelo": alterno.id}, headers=adm)
    assert doble.status_code == 409 and doble.json()["error"]["code"] == "decision_ya_tomada"
    assert client.post(f"/admin/tiquetes/{t['id']}/reintegrar", headers=adm).status_code == 409
    assert _saldo(client, con_saldo) == 20_000_000 - 200_000


def test_reubicar_valida_destino_valor_cupo_y_que_el_vuelo_este_disponible(client, db_session, con_saldo, adm, lejano):
    t = _un_tiquete(client, con_saldo, lejano)
    otro_destino = _vuelo(db_session, "BOG", "CLO", en=timedelta(days=5))
    caro = _vuelo(db_session, "BOG", "MDE", en=timedelta(days=5), costo=300_000)
    lleno = _vuelo(db_session, "BOG", "MDE", en=timedelta(days=5, hours=1))
    lleno.cupos_economica = 0
    pasado = _vuelo(db_session, "BOG", "MDE", en=timedelta(days=-1))
    db_session.commit()
    ruta = f"/admin/tiquetes/{t['id']}/reubicar"

    sin_cancelar = client.post(ruta, json={"id_vuelo": caro.id}, headers=adm)
    assert sin_cancelar.status_code == 409 and sin_cancelar.json()["error"]["code"] == "tiquete_sin_cancelacion"
    _cancelar(client, adm, lejano)

    for vuelo, codigo, http in ((otro_destino, "alternativa_invalida", 422), (caro, "alternativa_invalida", 422),
                                (lleno, "sin_cupos", 409), (pasado, "vuelo_no_disponible", 409), (lejano, "vuelo_no_disponible", 409)):
        r = client.post(ruta, json={"id_vuelo": vuelo.id}, headers=adm)
        assert r.status_code == http and r.json()["error"]["code"] == codigo, (vuelo.codigo, r.text)
    assert client.post(ruta, json={"id_vuelo": 99999}, headers=adm).status_code == 404
    # ninguno de los intentos fallidos dejo el tiquete a medias
    t_db = client.get(f"/admin/vuelos/{lejano.id}/afectados", headers=adm).json()[0]
    assert t_db["decision_cancelacion"] == "pendiente" and t_db["vuelo_actual"] is None


def test_reubicar_a_alguien_que_ya_viaja_en_el_vuelo_nuevo_se_rechaza(client, db_session, con_saldo, adm, lejano):
    t = _un_tiquete(client, con_saldo, lejano)
    alterno = _vuelo(db_session, "BOG", "MDE", en=timedelta(days=5))
    _un_tiquete(client, con_saldo, alterno)  # mismo viajero (mismo documento) ya esta en el vuelo alterno
    _cancelar(client, adm, lejano)
    r = client.post(f"/admin/tiquetes/{t['id']}/reubicar", json={"id_vuelo": alterno.id}, headers=adm)
    assert r.status_code == 409 and r.json()["error"]["code"] == "viajero_duplicado_en_vuelo"


def test_el_mismo_valor_se_compara_con_lo_pagado_y_no_con_el_costo_base(client, db_session, con_saldo, adm):
    """D8: si el tiquete se compro con promocion, el vuelo alternativo debe costar lo mismo que se pago."""
    v = _vuelo(db_session, "BOG", "MDE", en=timedelta(days=3), costo=200_000)
    assert client.post(f"/admin/vuelos/{v.id}/promocion", json={"porcentaje": 25}, headers=adm).status_code == 201
    t = _un_tiquete(client, con_saldo, v)
    assert t["precio"] == 150_000
    sin_promo = _vuelo(db_session, "BOG", "MDE", en=timedelta(days=5), costo=200_000)       # cuesta 200 000: distinto
    con_promo = _vuelo(db_session, "BOG", "MDE", en=timedelta(days=6), costo=200_000)       # 150 000 efectivo: igual
    barato = _vuelo(db_session, "BOG", "MDE", en=timedelta(days=7), costo=150_000)          # 150 000 base: igual
    assert client.post(f"/admin/vuelos/{con_promo.id}/promocion", json={"porcentaje": 25}, headers=adm).status_code == 201
    _cancelar(client, adm, v)
    ids = {a["id_vuelo"] for a in client.get(f"/admin/vuelos/{v.id}/alternativas", params={"tiquete_id": t["id"]}, headers=adm).json()}
    assert ids == {con_promo.id, barato.id} and sin_promo.id not in ids
    r = client.post(f"/admin/tiquetes/{t['id']}/reubicar", json={"id_vuelo": sin_promo.id}, headers=adm)
    assert r.status_code == 422
    assert client.post(f"/admin/tiquetes/{t['id']}/reubicar", json={"id_vuelo": barato.id}, headers=adm).status_code == 200


def test_reintegrar_acredita_una_sola_vez_libera_la_silla_y_actualiza_la_compra(client, db_session, con_saldo, adm, lejano, correos):
    a, b = _comprar(client, con_saldo, lejano, [_viajero(1), _viajero(2)])
    antes_saldo = _saldo(client, con_saldo)
    silla = _asiento_de(db_session, a["id"])
    _cancelar(client, adm, lejano)

    antes = len(correos)
    r = client.post(f"/admin/tiquetes/{a['id']}/reintegrar", headers=adm)
    assert r.status_code == 200, r.text
    assert r.json()["estado"] == "cancelado" and r.json()["decision_cancelacion"] == "reintegrado" and r.json()["numero_silla"] is None
    assert _saldo(client, con_saldo) == antes_saldo + 200_000
    db_session.expire_all()
    assert db_session.get(Asiento, silla.id).estado == EstadoAsiento.DISPONIBLE
    movimiento = db_session.scalars(select(MovimientoBilletera).where(MovimientoBilletera.tipo == TipoMovimiento.REINTEGRO)).all()
    assert len(movimiento) == 1 and movimiento[0].monto == 200_000 and f"tiquete:{a['id']}" in movimiento[0].referencia
    compra = db_session.scalars(select(Compra)).one()
    assert compra.estado.value == "parcialmente_cancelada"
    assert [c for c in correos[antes:] if "reintegro" in c["asunto"].lower()]

    doble = client.post(f"/admin/tiquetes/{a['id']}/reintegrar", headers=adm)
    assert doble.status_code == 409 and doble.json()["error"]["code"] == "decision_ya_tomada"
    assert _saldo(client, con_saldo) == antes_saldo + 200_000  # no se pago dos veces
    assert client.post(f"/admin/tiquetes/{a['id']}/reubicar", json={"id_vuelo": 1}, headers=adm).status_code == 409

    assert client.post(f"/admin/tiquetes/{b['id']}/reintegrar", headers=adm).status_code == 200
    db_session.expire_all()
    assert db_session.scalars(select(Compra)).one().estado.value == "cancelada"
    assert _saldo(client, con_saldo) == antes_saldo + 400_000


def test_una_reserva_no_se_reintegra_pero_si_se_reubica(client, db_session, con_saldo, adm, lejano):
    reserva = client.post("/reservas", json=_cuerpo(_item(lejano)), headers=con_saldo).json()
    t = reserva["tiquetes"][0]
    alterno = _vuelo(db_session, "BOG", "MDE", en=timedelta(days=5))
    _cancelar(client, adm, lejano)
    r = client.post(f"/admin/tiquetes/{t['id']}/reintegrar", headers=adm)
    assert r.status_code == 409 and r.json()["error"]["code"] == "tiquete_no_comprado"
    assert _saldo(client, con_saldo) == 20_000_000
    assert client.post(f"/admin/tiquetes/{t['id']}/reubicar", json={"id_vuelo": alterno.id}, headers=adm).status_code == 200


def test_cancelar_el_vuelo_anula_el_pasabordo_y_el_cliente_no_puede_cancelar_la_compra(client, db_session, con_saldo, adm, proximo):
    t = _un_tiquete(client, con_saldo, proximo)
    assert client.post(f"/tiquetes/{t['id']}/check-in", headers=con_saldo).status_code == 200
    _cancelar(client, adm, proximo)  # D12: el administrador si puede cancelar despues del check-in

    visto = client.get(f"/tiquetes/{t['id']}", headers=con_saldo).json()
    assert visto["decision_cancelacion"] == "pendiente" and visto["checkin_en"] is None
    assert visto["pasabordo"]["anulado_en"] is not None and visto["pasabordo"]["vigente"] is False
    r = client.get(f"/tiquetes/{t['id']}/pasabordo", headers=con_saldo)
    assert r.status_code == 409 and r.json()["error"]["code"] == "pasabordo_anulado"
    compra = client.get("/mi-historial", headers=con_saldo).json()["items"][0]
    c = client.post(f"/compras/{compra['id']}/cancelar", headers=con_saldo)
    assert c.status_code == 409 and c.json()["error"]["code"] == "vuelo_cancelado_pendiente"
    assert _saldo(client, con_saldo) == 20_000_000 - 200_000
    c = client.post(f"/tiquetes/{t['id']}/check-in", headers=con_saldo)
    assert c.status_code == 409 and c.json()["error"]["code"] == "vuelo_no_disponible"


def test_reubicar_un_tiquete_con_checkin_anula_el_pasabordo_y_permite_repetir_el_checkin(client, db_session, con_saldo, adm, proximo):
    t = _un_tiquete(client, con_saldo, proximo)
    assert client.post(f"/tiquetes/{t['id']}/check-in", headers=con_saldo).status_code == 200
    alterno = _vuelo(db_session, "BOG", "MDE", en=timedelta(hours=8))
    _cancelar(client, adm, proximo)
    assert client.post(f"/admin/tiquetes/{t['id']}/reubicar", json={"id_vuelo": alterno.id}, headers=adm).status_code == 200

    visto = client.get(f"/tiquetes/{t['id']}", headers=con_saldo).json()
    assert visto["checkin_en"] is None and visto["pasabordo"]["vigente"] is False
    otra = client.post(f"/tiquetes/{t['id']}/check-in", headers=con_saldo)  # D10: el vuelo nuevo esta dentro de la ventana
    assert otra.status_code == 200 and otra.json()["pasabordo"]["vigente"] is True
    assert db_session.scalar(select(func.count()).select_from(Pasabordo).where(Pasabordo.id_tiquete == t["id"])) == 2
    assert db_session.scalar(select(func.count()).select_from(Pasabordo).where(Pasabordo.id_tiquete == t["id"], Pasabordo.anulado_en.is_(None))) == 1


def test_las_decisiones_de_cancelacion_son_solo_del_administrador(client, con_saldo, adm, lejano):
    t = _un_tiquete(client, con_saldo, lejano)
    _cancelar(client, adm, lejano)
    for metodo, ruta, cuerpo in (
        ("post", f"/admin/tiquetes/{t['id']}/reubicar", {"id_vuelo": 1}),
        ("post", f"/admin/tiquetes/{t['id']}/reintegrar", None),
        ("get", f"/admin/vuelos/{lejano.id}/afectados", None),
        ("get", f"/admin/vuelos/{lejano.id}/alternativas", None),
    ):
        assert getattr(client, metodo)(ruta, headers=con_saldo, **({"json": cuerpo} if cuerpo else {})).status_code == 403, ruta
        assert getattr(client, metodo)(ruta, **({"json": cuerpo} if cuerpo else {})).status_code == 401, ruta


def test_la_compra_con_promocion_cobra_el_precio_efectivo_y_no_toca_tiquetes_vendidos(client, db_session, con_saldo, adm, lejano):
    antes = _un_tiquete(client, con_saldo, lejano, 1)
    assert antes["precio"] == 200_000
    assert client.post(f"/admin/vuelos/{lejano.id}/promocion", json={"porcentaje": 50}, headers=adm).status_code == 201
    saldo = _saldo(client, con_saldo)
    despues = _un_tiquete(client, con_saldo, lejano, 2)
    assert despues["precio"] == 100_000 and _saldo(client, con_saldo) == saldo - 100_000
    assert client.get(f"/tiquetes/{antes['id']}", headers=con_saldo).json()["precio"] == 200_000  # el ya vendido no cambia
    assert db_session.get(Vuelo, lejano.id).costo == 200_000  # el costo base tampoco
