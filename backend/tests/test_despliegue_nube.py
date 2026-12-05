"""Configuracion de nube: Brevo, Supabase Storage y URLs de imagen.

Todo se prueba con mocks: no se abre ninguna conexion real ni se envia correo.
"""
import base64

import pytest

from app.core import email, storage
from app.core.config import Settings, get_settings
from app.modules.usuarios.schemas import url_imagen

# conftest reemplaza `_enviar` por un stub global antes de cada prueba; se guarda
# el real al importar el modulo (la coleccion ocurre antes de ese fixture).
_ENVIAR_REAL = email._enviar


# ---------------------------------------------------------------------------
# Configuracion
# ---------------------------------------------------------------------------

def _settings(**kwargs) -> Settings:
    return Settings(_env_file=None, **kwargs)


def test_normaliza_database_url_de_supabase():
    s = _settings(DATABASE_URL="postgres://u:p@host:5432/db")
    assert s.DATABASE_URL == "postgresql+psycopg://u:p@host:5432/db"

    s2 = _settings(DATABASE_URL="postgresql://u:p@host:5432/db")
    assert s2.DATABASE_URL == "postgresql+psycopg://u:p@host:5432/db"


def test_produccion_exige_brevo():
    s = _settings(
        APP_ENV="produccion",
        EMAIL_PROVIDER="smtp",
        JWT_SECRET="un-secreto-largo",
        ROOT_PASSWORD="otro-secreto",
    )
    with pytest.raises(RuntimeError, match="Brevo"):
        s.validar_correo()


def test_brevo_exige_api_key_y_remitente():
    s = _settings(APP_ENV="desarrollo", EMAIL_PROVIDER="brevo")
    with pytest.raises(RuntimeError, match="BREVO_API_KEY"):
        s.validar_correo()

    completo = _settings(
        APP_ENV="desarrollo",
        EMAIL_PROVIDER="brevo",
        BREVO_API_KEY="clave",
        EMAIL_FROM="no-responder@aerotiquetes.com",
    )
    completo.validar_correo()  # no lanza


def test_storage_incompleto_falla_al_arrancar():
    s = _settings(APP_ENV="desarrollo", SUPABASE_URL="https://proj.supabase.co")
    with pytest.raises(RuntimeError, match="SUPABASE_SERVICE_ROLE_KEY"):
        s.validar_storage()

    completo = _settings(
        APP_ENV="desarrollo",
        SUPABASE_URL="https://proj.supabase.co",
        SUPABASE_SERVICE_ROLE_KEY="service-key",
    )
    completo.validar_storage()  # no lanza


def test_produccion_exige_supabase_storage():
    s = _settings(
        APP_ENV="produccion",
        JWT_SECRET="un-secreto-largo",
        ROOT_PASSWORD="otro-secreto",
    )
    with pytest.raises(RuntimeError, match="SUPABASE_URL"):
        s.validar_storage()


# ---------------------------------------------------------------------------
# Dobles de httpx (sin red)
# ---------------------------------------------------------------------------

class _Respuesta:
    def __init__(self, status_code: int, payload: dict | None = None):
        self.status_code = status_code
        self._payload = payload or {}

    def json(self):
        return self._payload


class _ClienteFalso:
    llamadas: list[tuple[str, dict]] = []
    respuesta = _Respuesta(200)

    def __init__(self, *args, **kwargs):
        pass

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False

    def post(self, url, **kwargs):
        type(self).llamadas.append((url, kwargs))
        return type(self).respuesta


@pytest.fixture()
def cliente_http(monkeypatch):
    _ClienteFalso.llamadas = []
    _ClienteFalso.respuesta = _Respuesta(200)
    monkeypatch.setattr(storage.httpx, "Client", _ClienteFalso)
    return _ClienteFalso


@pytest.fixture()
def supabase(monkeypatch):
    from app.modules.usuarios import service as usuarios_service

    s = get_settings()
    monkeypatch.setattr(s, "SUPABASE_URL", "https://proj.supabase.co")
    monkeypatch.setattr(s, "SUPABASE_SERVICE_ROLE_KEY", "service-key")
    monkeypatch.setattr(s, "SUPABASE_BUCKET", "perfiles")
    monkeypatch.setattr(s, "SUPABASE_SIGNED_URL_TTL", 3600)
    # El servicio captura `settings` al importar; si otra prueba limpio la cache,
    # hay que apuntarlo a la instancia que estamos configurando.
    monkeypatch.setattr(usuarios_service, "settings", s)
    storage.limpiar_cache()
    yield s
    storage.limpiar_cache()


# ---------------------------------------------------------------------------
# Storage
# ---------------------------------------------------------------------------

def test_subir_imagen_usa_el_bucket_privado(supabase, cliente_http):
    clave = storage.subir_imagen(b"PNG", "abc.png", "image/png")

    assert clave == "perfiles/abc.png"
    url, kwargs = cliente_http.llamadas[0]
    assert url == "https://proj.supabase.co/storage/v1/object/perfiles/abc.png"
    assert kwargs["headers"]["apikey"] == "service-key"
    assert kwargs["headers"]["x-upsert"] == "false"
    assert kwargs["content"] == b"PNG"


def test_subir_imagen_propaga_error_de_storage(supabase, cliente_http):
    cliente_http.respuesta = _Respuesta(500)
    with pytest.raises(storage.StorageError):
        storage.subir_imagen(b"PNG", "abc.png", "image/png")


def test_url_firmada_se_cachea(supabase, cliente_http):
    cliente_http.respuesta = _Respuesta(
        200, {"signedURL": "/object/sign/perfiles/abc.png?token=firma"}
    )

    primera = storage.url_firmada("perfiles/abc.png")
    segunda = storage.url_firmada("perfiles/abc.png")

    assert primera == segunda == (
        "https://proj.supabase.co/storage/v1/object/sign/perfiles/abc.png?token=firma"
    )
    # La segunda llamada sale de cache: una sola peticion HTTP.
    assert len(cliente_http.llamadas) == 1
    assert cliente_http.llamadas[0][1]["json"] == {"expiresIn": 3600}


def test_url_firmada_no_duplica_storage_v1(supabase, cliente_http):
    cliente_http.respuesta = _Respuesta(
        200,
        {
            "signedURL": (
                "/storage/v1/object/sign/perfiles/abc.png?token=firma"
            )
        },
    )

    assert storage.url_firmada("perfiles/abc.png") == (
        "https://proj.supabase.co/storage/v1/object/sign/perfiles/abc.png?token=firma"
    )


def test_url_firmada_acepta_url_absoluta(supabase, cliente_http):
    absoluta = "https://cdn.example.com/perfiles/abc.png?token=firma"
    cliente_http.respuesta = _Respuesta(200, {"signedURL": absoluta})

    assert storage.url_firmada("perfiles/abc.png") == absoluta


def test_url_firmada_devuelve_none_si_falla(supabase, cliente_http):
    cliente_http.respuesta = _Respuesta(401)
    assert storage.url_firmada("perfiles/abc.png") is None


# ---------------------------------------------------------------------------
# url_imagen
# ---------------------------------------------------------------------------

def test_url_imagen_compatibilidad_y_firma(supabase, cliente_http):
    cliente_http.respuesta = _Respuesta(
        200, {"signedURL": "/object/sign/perfiles/abc.png?token=firma"}
    )

    assert url_imagen("static/perfiles/a.png") == "/static/perfiles/a.png"
    assert url_imagen("static\\perfiles\\a.png") == "/static/perfiles/a.png"
    assert url_imagen("https://cdn.example.com/a.png") == "https://cdn.example.com/a.png"
    assert url_imagen("perfiles/abc.png") == (
        "https://proj.supabase.co/storage/v1/object/sign/perfiles/abc.png?token=firma"
    )


def test_foto_de_perfil_usa_supabase(client, supabase, cliente_http):
    from tests.conftest import auth_headers, datos_registro_cliente, login

    cliente_http.respuesta = _Respuesta(
        200, {"signedURL": "/object/sign/perfiles/foto.png?token=firma"}
    )
    datos = datos_registro_cliente()
    assert client.post("/auth/registro", data=datos).status_code == 201
    token = login(client, datos["usuario"], datos["password"])

    png = b"\x89PNG\r\n\x1a\n" + b"0" * 32
    resp = client.put(
        "/me",
        data={"nombres": "Ana"},
        files={"imagen": ("foto.png", png, "image/png")},
        headers=auth_headers(token),
    )

    assert resp.status_code == 200, resp.text
    url = resp.json()["imagen_url"]
    assert url.startswith("https://proj.supabase.co/storage/v1/object/sign/perfiles/")
    assert any("/storage/v1/object/perfiles/" in llamada[0] for llamada in cliente_http.llamadas)


def test_url_imagen_local_sin_supabase(monkeypatch):
    s = get_settings()
    monkeypatch.setattr(s, "SUPABASE_URL", None)
    monkeypatch.setattr(s, "SUPABASE_SERVICE_ROLE_KEY", None)
    assert url_imagen("static/perfiles/a.png") == "/static/perfiles/a.png"
    assert url_imagen(None) is None


# ---------------------------------------------------------------------------
# Correo con Brevo
# ---------------------------------------------------------------------------

def test_brevo_arma_payload_con_adjunto(monkeypatch):
    settings = _settings(
        EMAIL_PROVIDER="brevo",
        BREVO_API_KEY="clave-secreta",
        EMAIL_FROM="no-responder@aerotiquetes.com",
        EMAIL_FROM_NAME="AeroTiquetes",
    )
    monkeypatch.setattr(email, "_get_settings", lambda: settings)

    llamadas = []

    class ClienteBrevo(_ClienteFalso):
        def post(self, url, **kwargs):
            llamadas.append((url, kwargs))
            return _Respuesta(201)

    monkeypatch.setattr(email.httpx, "Client", ClienteBrevo)
    _ENVIAR_REAL(
        "cliente@example.com",
        "Tu pasabordo",
        "<p>Hola</p>",
        [("pasabordo.pdf", b"PDF-BYTES", "application/pdf")],
    )

    url, kwargs = llamadas[0]
    assert url == email.BREVO_API_URL
    payload = kwargs["json"]
    assert payload["sender"] == {
        "email": "no-responder@aerotiquetes.com",
        "name": "AeroTiquetes",
    }
    assert payload["to"] == [{"email": "cliente@example.com"}]
    assert payload["subject"] == "Tu pasabordo"
    assert payload["htmlContent"] == "<p>Hola</p>"
    assert payload["attachment"][0]["name"] == "pasabordo.pdf"
    assert payload["attachment"][0]["content"] == base64.b64encode(b"PDF-BYTES").decode("ascii")
    assert kwargs["headers"]["api-key"] == "clave-secreta"


def test_brevo_traduce_error_http_sin_filtrar_la_clave(monkeypatch):
    settings = _settings(
        EMAIL_PROVIDER="brevo",
        BREVO_API_KEY="super-secreta",
        EMAIL_FROM="no-responder@aerotiquetes.com",
    )
    monkeypatch.setattr(email, "_get_settings", lambda: settings)

    class ClienteBrevo(_ClienteFalso):
        def post(self, url, **kwargs):
            return _Respuesta(500, {"message": "boom"})

    monkeypatch.setattr(email.httpx, "Client", ClienteBrevo)

    with pytest.raises(email.CorreoError) as excinfo:
        _ENVIAR_REAL("cliente@example.com", "Asunto", "<p>Hola</p>")

    assert "super-secreta" not in str(excinfo.value)
    assert "500" in str(excinfo.value)
