"""Iteración 4: auditoría de noticias e índices de consulta (recomendaciones, chatbot, bandeja).

- `noticia`: `creado_por`, `actualizado_en`, `actualizado_por` (HU39 / D2). Backfill: `creado_por` = administrador
  del vuelo vinculado (si lo hay) y `actualizado_en` = `publicada_en`.
- Índices compuestos (se crean solo si faltan):
    busqueda(id_cliente, creada_en)        compra(id_cliente, pagada_en)
    vuelo(estado, salida_utc, id_origen, id_destino)
    noticia(publicada_en, eliminada_en)    mensaje(estado, creado_en)    promocion(id_vuelo, activa)
  El plan los nombra con `creada_en` también para `compra`; la columna real de esa tabla es `pagada_en`.

No borra ni cambia datos existentes. No edita las migraciones 023 y 024.

Revision ID: 025_iteracion4
Revises: 024_chat_indice_cerrado_por
Create Date: 2026-11-30
"""
import sqlalchemy as sa
from alembic import op

revision: str = "025_iteracion4"
down_revision: str | None = "024_chat_indice_cerrado_por"
branch_labels: str | None = None
depends_on: str | None = None

_INDICES = [
    ("ix_busqueda_cliente_creada", "busqueda", ["id_cliente", "creada_en"]),
    ("ix_compra_cliente_pagada", "compra", ["id_cliente", "pagada_en"]),
    ("ix_vuelo_estado_salida_ruta", "vuelo", ["estado", "salida_utc", "id_origen", "id_destino"]),
    ("ix_noticia_publicada_eliminada", "noticia", ["publicada_en", "eliminada_en"]),
    ("ix_mensaje_estado_creado", "mensaje", ["estado", "creado_en"]),
    ("ix_promocion_vuelo_activa", "promocion", ["id_vuelo", "activa"]),
]


def _existentes(tabla: str) -> set[str]:
    return {i["name"] for i in sa.inspect(op.get_bind()).get_indexes(tabla)}


def upgrade() -> None:
    with op.batch_alter_table("noticia") as batch:
        batch.add_column(sa.Column("creado_por", sa.Integer(), nullable=True))
        batch.add_column(sa.Column("actualizado_en", sa.DateTime(timezone=True), nullable=True))
        batch.add_column(sa.Column("actualizado_por", sa.Integer(), nullable=True))
        batch.create_foreign_key("fk_noticia_creado_por", "administrador", ["creado_por"], ["id"], ondelete="SET NULL")
        batch.create_foreign_key(
            "fk_noticia_actualizado_por", "administrador", ["actualizado_por"], ["id"], ondelete="SET NULL"
        )
        batch.create_index(op.f("ix_noticia_creado_por"), ["creado_por"], unique=False)
        batch.create_index(op.f("ix_noticia_actualizado_por"), ["actualizado_por"], unique=False)

    # Backfill (misma sentencia en PostgreSQL y SQLite).
    op.execute(
        "UPDATE noticia SET creado_por = (SELECT vuelo.id_administrador FROM vuelo WHERE vuelo.id = noticia.id_vuelo) "
        "WHERE id_vuelo IS NOT NULL"
    )
    op.execute("UPDATE noticia SET actualizado_en = publicada_en")

    for nombre, tabla, columnas in _INDICES:
        if nombre not in _existentes(tabla):
            op.create_index(nombre, tabla, columnas, unique=False)


def downgrade() -> None:
    for nombre, tabla, _ in reversed(_INDICES):
        if nombre in _existentes(tabla):
            op.drop_index(nombre, table_name=tabla)

    with op.batch_alter_table("noticia") as batch:
        batch.drop_index(op.f("ix_noticia_actualizado_por"))
        batch.drop_index(op.f("ix_noticia_creado_por"))
        batch.drop_constraint("fk_noticia_actualizado_por", type_="foreignkey")
        batch.drop_constraint("fk_noticia_creado_por", type_="foreignkey")
        batch.drop_column("actualizado_por")
        batch.drop_column("actualizado_en")
        batch.drop_column("creado_por")
