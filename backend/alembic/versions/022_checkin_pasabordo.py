"""Check-in, pasabordo, cambio unico de silla y decision por cancelacion de vuelo (Sprint 3).

Columnas nuevas en `tiquete` (sin borrar ni reescribir datos existentes):

    checkin_en            instante del check-in (UTC); NULL = sin check-in. No hay estado nuevo (D2).
    cambios_silla         0 por defecto; la silla al azar de la compra NO cuenta (D4).
    decision_cancelacion  pendiente / reubicado / reintegrado; NULL si el vuelo no se cancelo (D7).
    id_vuelo_cancelado    vuelo cancelado del que viene el tiquete (aunque despues se reubique).

Tabla nueva `pasabordo` (uno vigente por tiquete) y `notificacion_pendiente.id_pasabordo`, para que un
reintento de la bandeja de correos vuelva a adjuntar el PDF.

Revision ID: 022_checkin_pasabordo
Revises: 021_promociones
Create Date: 2026-11-25
"""
import sqlalchemy as sa
from alembic import op

revision: str = "022_checkin_pasabordo"
down_revision: str | None = "021_promociones"
branch_labels: str | None = None
depends_on: str | None = None

_DECISION = sa.Enum("PENDIENTE", "REUBICADO", "REINTEGRADO", name="decision_cancelacion")


def upgrade() -> None:
    _DECISION.create(op.get_bind(), checkfirst=True)  # en PostgreSQL add_column no crea el tipo solo

    with op.batch_alter_table("tiquete") as batch:
        batch.add_column(sa.Column("checkin_en", sa.DateTime(timezone=True), nullable=True))
        batch.add_column(sa.Column("cambios_silla", sa.Integer(), server_default="0", nullable=False))
        batch.add_column(sa.Column("decision_cancelacion", _DECISION, nullable=True))
        batch.add_column(sa.Column("id_vuelo_cancelado", sa.Integer(), nullable=True))
        batch.create_foreign_key("fk_tiquete_id_vuelo_cancelado", "vuelo", ["id_vuelo_cancelado"], ["id"], ondelete="SET NULL")
        batch.create_index("ix_tiquete_id_vuelo_cancelado", ["id_vuelo_cancelado"], unique=False)

    op.create_table(
        "pasabordo",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("codigo", sa.String(length=12), nullable=False),
        sa.Column("id_tiquete", sa.Integer(), nullable=False),
        sa.Column("generado_en", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("ruta_pdf", sa.String(length=255), nullable=True),
        sa.Column("anulado_en", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["id_tiquete"], ["tiquete.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("codigo"),
    )
    op.create_index(op.f("ix_pasabordo_id_tiquete"), "pasabordo", ["id_tiquete"], unique=False)
    op.create_index(
        "uq_pasabordo_tiquete_vigente",
        "pasabordo",
        ["id_tiquete"],
        unique=True,
        postgresql_where=sa.text("anulado_en IS NULL"),
        sqlite_where=sa.text("anulado_en IS NULL"),
    )

    op.add_column("notificacion_pendiente", sa.Column("id_pasabordo", sa.Integer(), nullable=True))


def downgrade() -> None:
    op.drop_column("notificacion_pendiente", "id_pasabordo")
    op.drop_index("uq_pasabordo_tiquete_vigente", table_name="pasabordo")
    op.drop_index(op.f("ix_pasabordo_id_tiquete"), table_name="pasabordo")
    op.drop_table("pasabordo")
    with op.batch_alter_table("tiquete") as batch:
        batch.drop_index("ix_tiquete_id_vuelo_cancelado")
        batch.drop_constraint("fk_tiquete_id_vuelo_cancelado", type_="foreignkey")
        batch.drop_column("id_vuelo_cancelado")
        batch.drop_column("decision_cancelacion")
        batch.drop_column("cambios_silla")
        batch.drop_column("checkin_en")
    _DECISION.drop(op.get_bind(), checkfirst=True)
