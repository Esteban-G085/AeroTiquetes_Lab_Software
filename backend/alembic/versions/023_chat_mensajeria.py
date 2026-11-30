"""Mensajería como chat: motivos predefinidos, hilo con entradas y cierre del administrador.

`mensaje` pasa a ser la cabecera del hilo (motivo, estado abierto/cerrado, quién lo cerró) y la nueva
tabla `mensaje_entrada` guarda todas las intervenciones (cliente o administrador). El contenido del
mensaje y las respuestas existentes se backfestean como entradas, sin perder historial.

Revision ID: 023_chat_mensajeria
Revises: 022_checkin_pasabordo
Create Date: 2026-11-29
"""
import sqlalchemy as sa
from alembic import op

revision: str = "023_chat_mensajeria"
down_revision: str | None = "022_checkin_pasabordo"
branch_labels: str | None = None
depends_on: str | None = None

_MOTIVO = sa.Enum(
    "consulta", "soporte_tecnico", "queja", "sugerencia", "facturacion", "cancelacion", "equipaje", "otro",
    name="motivo_chat",
)
_ESTADO = sa.Enum("abierto", "cerrado", name="estado_chat")
_LADO = sa.Enum("cliente", "administrador", name="lado_entrada")


def upgrade() -> None:
    # PostgreSQL: `add_column` no crea el tipo solo. `create_table` sí lo crea, por eso _LADO no va aquí.
    for enum in (_MOTIVO, _ESTADO):
        enum.create(op.get_bind(), checkfirst=True)

    with op.batch_alter_table("mensaje") as batch:
        batch.add_column(sa.Column("motivo", _MOTIVO, server_default="otro", nullable=False))
        batch.add_column(sa.Column("estado", _ESTADO, server_default="abierto", nullable=False))
        batch.add_column(sa.Column("cerrado_en", sa.DateTime(timezone=True), nullable=True))
        batch.add_column(sa.Column("cerrado_por", sa.Integer(), nullable=True))
        batch.create_foreign_key("fk_mensaje_cerrado_por", "administrador", ["cerrado_por"], ["id"], ondelete="SET NULL")

    op.create_table(
        "mensaje_entrada",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("id_mensaje", sa.Integer(), nullable=False),
        sa.Column("lado", _LADO, nullable=False),
        sa.Column("id_administrador", sa.Integer(), nullable=True),
        sa.Column("contenido", sa.Text(), nullable=False),
        sa.Column("creado_en", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["id_administrador"], ["administrador.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["id_mensaje"], ["mensaje.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_mensaje_entrada_id_mensaje"), "mensaje_entrada", ["id_mensaje"], unique=False)
    op.create_index(op.f("ix_mensaje_entrada_id_administrador"), "mensaje_entrada", ["id_administrador"], unique=False)

    # Histórico: el texto original del cliente y las respuestas ya dadas pasan a ser entradas del hilo.
    op.execute(
        "INSERT INTO mensaje_entrada (id_mensaje, lado, id_administrador, contenido, creado_en) "
        "SELECT id, 'cliente', NULL, contenido, creado_en FROM mensaje"
    )
    op.execute(
        "INSERT INTO mensaje_entrada (id_mensaje, lado, id_administrador, contenido, creado_en) "
        "SELECT id_mensaje, 'administrador', id_administrador, contenido, creada_en FROM respuesta"
    )


def downgrade() -> None:
    op.execute("DELETE FROM mensaje_entrada")
    op.drop_index(op.f("ix_mensaje_entrada_id_administrador"), table_name="mensaje_entrada")
    op.drop_index(op.f("ix_mensaje_entrada_id_mensaje"), table_name="mensaje_entrada")
    op.drop_table("mensaje_entrada")
    with op.batch_alter_table("mensaje") as batch:
        batch.drop_constraint("fk_mensaje_cerrado_por", type_="foreignkey")
        batch.drop_column("cerrado_por")
        batch.drop_column("cerrado_en")
        batch.drop_column("estado")
        batch.drop_column("motivo")
    for enum in (_LADO, _ESTADO, _MOTIVO):
        enum.drop(op.get_bind(), checkfirst=True)
