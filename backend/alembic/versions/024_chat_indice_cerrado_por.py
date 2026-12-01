"""Índice de `mensaje.cerrado_por` que faltó en la migración 023 (Sprint 3).

El modelo declara `index=True` en la FK a administrador; esta revisión deja la base
física a igual que `Base.metadata` (la prueba `test_las_migraciones_coinciden_con_los_modelos`).

Revision ID: 024_chat_indice_cerrado_por
Revises: 023_chat_mensajeria
Create Date: 2026-11-29
"""
from alembic import op

revision: str = "024_chat_indice_cerrado_por"
down_revision: str | None = "023_chat_mensajeria"
branch_labels: str | None = None
depends_on: str | None = None


def upgrade() -> None:
    op.create_index(op.f("ix_mensaje_cerrado_por"), "mensaje", ["cerrado_por"], unique=False)


def downgrade() -> None:
    op.drop_index(op.f("ix_mensaje_cerrado_por"), table_name="mensaje")
