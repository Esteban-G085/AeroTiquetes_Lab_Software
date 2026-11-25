"""Promociones por vuelo (HU25)."""
import sqlalchemy as sa
from alembic import op

revision = "021_promociones"
down_revision = "020_geografia_por_pais"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "promocion",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("id_vuelo", sa.Integer(), sa.ForeignKey("vuelo.id", ondelete="CASCADE"), nullable=False),
        sa.Column("id_administrador", sa.Integer(), sa.ForeignKey("administrador.id", ondelete="SET NULL"), nullable=True),
        sa.Column("porcentaje", sa.Integer(), nullable=False),
        sa.Column("creada_en", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("activa", sa.Boolean(), server_default=sa.true(), nullable=False),
        sa.CheckConstraint("porcentaje BETWEEN 1 AND 100", name="ck_promocion_porcentaje"),
    )
    op.create_index("ix_promocion_id_vuelo", "promocion", ["id_vuelo"])
    op.create_index("uq_promocion_vuelo_activa", "promocion", ["id_vuelo"], unique=True,
                    postgresql_where=sa.text("activa"), sqlite_where=sa.text("activa"))


def downgrade():
    op.drop_index("uq_promocion_vuelo_activa", table_name="promocion")
    op.drop_index("ix_promocion_id_vuelo", table_name="promocion")
    op.drop_table("promocion")
