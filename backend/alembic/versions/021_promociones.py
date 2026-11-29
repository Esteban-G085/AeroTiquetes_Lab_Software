"""Promociones sobre vuelos (Sprint 3, HU25).

Una promocion es un descuento porcentual (1-100) sobre un vuelo programado. Solo puede haber UNA activa
por vuelo (indice unico parcial); al aplicar otra, la anterior se desactiva sin borrarse. No se toca
`vuelo.costo` ni los tiquetes ya vendidos.

Revision ID: 021_promociones
Revises: 020_geografia_por_pais
Create Date: 2026-11-25
"""
import sqlalchemy as sa
from alembic import op

revision: str = "021_promociones"
down_revision: str | None = "020_geografia_por_pais"
branch_labels: str | None = None
depends_on: str | None = None


def upgrade() -> None:
    op.create_table(
        "promocion",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("id_vuelo", sa.Integer(), nullable=False),
        sa.Column("id_administrador", sa.Integer(), nullable=True),
        sa.Column("porcentaje", sa.Integer(), nullable=False),
        sa.Column("creada_en", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("activa", sa.Boolean(), server_default=sa.true(), nullable=False),
        sa.CheckConstraint("porcentaje >= 1 AND porcentaje <= 100", name="ck_promocion_porcentaje"),
        sa.ForeignKeyConstraint(["id_vuelo"], ["vuelo.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["id_administrador"], ["administrador.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_promocion_id_vuelo"), "promocion", ["id_vuelo"], unique=False)
    op.create_index(
        "uq_promocion_vuelo_activa",
        "promocion",
        ["id_vuelo"],
        unique=True,
        postgresql_where=sa.text("activa"),
        sqlite_where=sa.text("activa"),
    )


def downgrade() -> None:
    op.drop_index("uq_promocion_vuelo_activa", table_name="promocion")
    op.drop_index(op.f("ix_promocion_id_vuelo"), table_name="promocion")
    op.drop_table("promocion")
