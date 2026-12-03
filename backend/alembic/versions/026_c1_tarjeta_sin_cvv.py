"""C1: tarjeta sin CVV ni número completo expuesto.

- Se agrega la columna `ultimos4` (últimos 4 dígitos) para unicidad y enmascarado.
- Se elimina la columna `codigo` (CVV) por seguridad.
- La columna `numero` se conserva para validación de Luhn y derivación de marca,
  pero nunca se devuelve en las respuestas de la API.
- La restricción de unicidad cambia de (id_billetera, numero) a (id_billetera, ultimos4).

Revision ID: 026_c1_tarjeta_sin_cvv
Revises: 025_iteracion4
Create Date: 2026-12-02
"""
import sqlalchemy as sa
from alembic import op

revision: str = "026_c1_tarjeta_sin_cvv"
down_revision: str | None = "025_iteracion4"
branch_labels: str | None = None
depends_on: str | None = None


def upgrade() -> None:
    # 1. Agregar columna ultimos4 (nullable inicialmente para rellenar datos existentes).
    op.add_column("tarjeta", sa.Column("ultimos4", sa.String(length=4), nullable=True))

    # 2. Rellenar ultimos4 desde los datos existentes (últimos 4 dígitos de numero).
    op.execute("UPDATE tarjeta SET ultimos4 = substr(numero, -4) WHERE ultimos4 IS NULL")

    # 3. Hacer ultimos4 NOT NULL y cambiar restricción de unicidad.
    #    batch_alter_table maneja la recreación de tabla en SQLite si es necesario.
    with op.batch_alter_table("tarjeta") as batch:
        batch.alter_column("ultimos4", nullable=False)
        # Restricción única por (id_billetera, ultimos4) en lugar de la anterior por (id_billetera, numero).
        batch.create_unique_constraint("uq_tarjeta_unica", ["id_billetera", "ultimos4"])
        try:
            batch.drop_constraint("uq_tarjeta_billetera_numero", type_="unique")
        except Exception:
            pass  # Puede no existir si ya fue eliminado previamente

    # 4. Eliminar columna codigo (CVV).
    with op.batch_alter_table("tarjeta") as batch:
        batch.drop_column("codigo")


def downgrade() -> None:
    # Revertir C1: devolver columna codigo y eliminar ultimos4 (rollback en desarrollo).
    # Todo en un solo batch_alter_table para que SQLite reconstruya la tabla correctamente.
    with op.batch_alter_table("tarjeta") as batch:
        try:
            batch.drop_constraint("uq_tarjeta_unica", type_="unique")
        except Exception:
            pass
        batch.create_unique_constraint("uq_tarjeta_billetera_numero", ["id_billetera", "numero"])
        batch.drop_column("ultimos4")
    op.add_column("tarjeta", sa.Column("codigo", sa.String(length=4), nullable=False))
