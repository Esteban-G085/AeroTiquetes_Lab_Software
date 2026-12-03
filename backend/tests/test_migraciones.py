"""
Migraciones de Alembic (B2-02): se aplican, se revierten y coinciden con los modelos.

Corren sobre una base SQLite temporal (como el resto de la suite). La verificacion contra PostgreSQL
real (enums, timestamptz, ON DELETE SET NULL) se hace a mano con `alembic upgrade head`.
"""
from pathlib import Path

import pytest
from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.config import Config
from alembic.runtime.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy import create_engine, inspect, text

from app.core.config import get_settings
from app.core.db import Base

BACKEND = Path(__file__).resolve().parent.parent
TABLAS_DE_VUELOS = {"ciudad", "vuelo", "busqueda"}


def _config() -> Config:
    cfg = Config(str(BACKEND / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND / "alembic"))
    return cfg


@pytest.fixture()
def url_temporal(tmp_path, monkeypatch):
    """Apunta Alembic (que lee DATABASE_URL de la configuracion) a una base temporal."""
    url = f"sqlite:///{tmp_path / 'migraciones.db'}"
    monkeypatch.setenv("DATABASE_URL", url)
    get_settings.cache_clear()
    yield url
    monkeypatch.undo()
    get_settings.cache_clear()


def test_hay_una_sola_cabeza_y_la_cadena_es_completa():
    """Seccion 5.4 del plan: sin `multiple heads`."""
    script = ScriptDirectory.from_config(_config())
    heads = script.get_heads()
    assert len(heads) == 1, f"Se esperaba una sola cabeza, se encontraron: {heads}"
    cadena = [r.revision for r in script.walk_revisions()][::-1]
    esperado = [
        "001_usuarios", "002_roles", "003_ciudades", "004_vuelos", "005_busquedas", "006_paises",
        "007_noticias", "008_compras_financiero", "020_geografia_por_pais", "021_promociones", "022_checkin_pasabordo",
        "025_iteracion4",
    ]
    for rev in esperado:
        assert rev in cadena, f"Revision {rev} no encontrada en la cadena: {cadena}"


def test_upgrade_head_crea_las_tablas_e_indices(url_temporal):
    command.upgrade(_config(), "head")
    inspector = inspect(create_engine(url_temporal))
    assert TABLAS_DE_VUELOS <= set(inspector.get_table_names())

    columnas = {c["name"] for c in inspector.get_columns("vuelo")}
    assert columnas == {
        "id", "codigo", "id_origen", "id_destino", "tipo", "salida_utc", "duracion_min", "llegada_utc",
        "costo", "costo_primera", "estado", "cupos_primera", "cupos_economica", "fecha_programacion",
        "id_administrador",
    }
    indices = {i["name"] for i in inspector.get_indexes("vuelo")}
    assert {"ix_vuelo_id_origen", "ix_vuelo_id_destino", "ix_vuelo_salida_utc"} <= indices

    destinos_fk = {fk["referred_table"] for fk in inspector.get_foreign_keys("vuelo")}
    assert destinos_fk == {"ciudad", "administrador"}

    columnas_busqueda = {c["name"] for c in inspector.get_columns("busqueda")}
    assert columnas_busqueda == {"id", "id_cliente", "id_origen", "id_destino", "fecha_salida", "creada_en"}
    assert "ix_busqueda_id_cliente" in {i["name"] for i in inspector.get_indexes("busqueda")}


def test_las_migraciones_coinciden_con_los_modelos(url_temporal):
    """Si alguien cambia un modelo (de cualquier modulo) sin crear su migracion, esta prueba lo detecta."""
    command.upgrade(_config(), "head")
    with create_engine(url_temporal).connect() as conexion:
        diferencias = compare_metadata(MigrationContext.configure(conexion), Base.metadata)
    assert diferencias == []


def test_downgrade_a_la_002_quita_las_tablas_de_vuelos_y_se_puede_volver_a_subir(url_temporal):
    cfg = _config()
    command.upgrade(cfg, "head")
    command.downgrade(cfg, "002_roles")
    tablas = set(inspect(create_engine(url_temporal)).get_table_names())
    assert not (TABLAS_DE_VUELOS & tablas)
    assert {"usuario", "administrador", "rol", "rol_modulo"} <= tablas  # 002 sigue existiendo al bajar a ella

    command.upgrade(cfg, "head")
    assert TABLAS_DE_VUELOS <= set(inspect(create_engine(url_temporal)).get_table_names())


def test_downgrade_hasta_el_inicio_deja_la_base_vacia(url_temporal):
    cfg = _config()
    command.upgrade(cfg, "head")
    command.downgrade(cfg, "base")
    assert set(inspect(create_engine(url_temporal)).get_table_names()) <= {"alembic_version"}


def test_021_y_022_crean_promocion_y_pasabordo_y_se_pueden_bajar_y_subir(url_temporal):
    cfg = _config()
    command.upgrade(cfg, "head")
    inspector = inspect(create_engine(url_temporal))
    assert {"promocion", "pasabordo"} <= set(inspector.get_table_names())
    assert {"checkin_en", "cambios_silla", "decision_cancelacion", "id_vuelo_cancelado"} <= {c["name"] for c in inspector.get_columns("tiquete")}
    assert "id_pasabordo" in {c["name"] for c in inspector.get_columns("notificacion_pendiente")}
    assert {"uq_promocion_vuelo_activa"} <= {i["name"] for i in inspector.get_indexes("promocion")}
    assert {"uq_pasabordo_tiquete_vigente"} <= {i["name"] for i in inspector.get_indexes("pasabordo")}

    command.downgrade(cfg, "020_geografia_por_pais")
    inspector = inspect(create_engine(url_temporal))
    assert not ({"promocion", "pasabordo"} & set(inspector.get_table_names()))
    assert "checkin_en" not in {c["name"] for c in inspector.get_columns("tiquete")}

    command.upgrade(cfg, "head")
    assert {"promocion", "pasabordo"} <= set(inspect(create_engine(url_temporal)).get_table_names())


def test_025_agrega_auditoria_e_indices_hace_backfill_y_se_puede_bajar_y_subir(url_temporal):
    """Sprint 4 (B1-27): columnas de auditoria de noticia + indices compuestos; no pierde datos."""
    cfg = _config()
    command.upgrade(cfg, "024_chat_indice_cerrado_por")
    engine = create_engine(url_temporal)
    with engine.begin() as con:
        con.execute(text(
            "INSERT INTO noticia (tipo, titulo, publicada_en, vigente_hasta) "
            "VALUES ('general', 'Hola', '2026-11-01 10:00:00', '2026-12-01 10:00:00')"
        ))
    assert "creado_por" not in {c["name"] for c in inspect(engine).get_columns("noticia")}

    command.upgrade(cfg, "head")
    inspector = inspect(create_engine(url_temporal))
    assert {"creado_por", "actualizado_en", "actualizado_por"} <= {c["name"] for c in inspector.get_columns("noticia")}
    assert "ix_busqueda_cliente_creada" in {i["name"] for i in inspector.get_indexes("busqueda")}
    assert "ix_compra_cliente_pagada" in {i["name"] for i in inspector.get_indexes("compra")}
    assert "ix_vuelo_estado_salida_ruta" in {i["name"] for i in inspector.get_indexes("vuelo")}
    assert "ix_mensaje_estado_creado" in {i["name"] for i in inspector.get_indexes("mensaje")}
    with create_engine(url_temporal).connect() as con:
        fila = con.execute(text("SELECT titulo, creado_por, actualizado_en, publicada_en FROM noticia")).one()
    assert fila.titulo == "Hola" and fila.creado_por is None and fila.actualizado_en == fila.publicada_en

    command.downgrade(cfg, "024_chat_indice_cerrado_por")
    inspector = inspect(create_engine(url_temporal))
    assert "creado_por" not in {c["name"] for c in inspector.get_columns("noticia")}
    assert "ix_compra_cliente_pagada" not in {i["name"] for i in inspector.get_indexes("compra")}
    with create_engine(url_temporal).connect() as con:
        assert con.execute(text("SELECT titulo FROM noticia")).scalar_one() == "Hola"

    command.upgrade(cfg, "head")
    assert "actualizado_por" in {c["name"] for c in inspect(create_engine(url_temporal)).get_columns("noticia")}


def test_027_infere_marca_conserva_ultimos4_y_elimina_numero(url_temporal):
    """Migracion 027: infiere marca, usa 'Otra' si no se puede determinar y borra `numero`."""
    cfg = _config()
    command.upgrade(cfg, "e7b6e95c8062")
    engine = create_engine(url_temporal)
    with engine.begin() as con:
        con.execute(text(
            "INSERT INTO usuario (id, dni, nombres, apellidos, fecha_nacimiento, lugar_nacimiento, "
            "genero, correo, usuario, password_hash, rol) "
            "VALUES (1, '100', 'Ana', 'Gomez', '1995-01-01', 'Colombia', 'femenino', "
            "'ana@example.com', 'ana', 'hash', 'cliente')"
        ))
        con.execute(text("INSERT INTO cliente (id) VALUES (1)"))
        con.execute(text("INSERT INTO billetera (id, id_cliente, saldo) VALUES (1, 1, 0)"))
        con.execute(text(
            "INSERT INTO tarjeta (id, id_billetera, tipo, numero, ultimos4, titular, fecha_expiracion) VALUES "
            "(1, 1, 'CREDITO', '4111111111111111', '1111', 'Ana', '12/2029'), "
            "(2, 1, 'DEBITO', '9999000000002222', '2222', 'Ana', '12/2029')"
        ))

    command.upgrade(cfg, "head")
    inspector = inspect(create_engine(url_temporal))
    cols = {c["name"] for c in inspector.get_columns("tarjeta")}
    assert "marca" in cols and "ultimos4" in cols and "numero" not in cols

    with create_engine(url_temporal).connect() as con:
        filas = con.execute(text("SELECT id, marca, ultimos4 FROM tarjeta ORDER BY id")).fetchall()
    assert [(f.id, f.marca, f.ultimos4) for f in filas] == [
        (1, "Visa", "1111"),
        (2, "Otra", "2222"),
    ]

    command.downgrade(cfg, "e7b6e95c8062")
    cols_down = {c["name"] for c in inspect(create_engine(url_temporal)).get_columns("tarjeta")}
    assert "numero" in cols_down and "marca" not in cols_down
    command.upgrade(cfg, "head")
