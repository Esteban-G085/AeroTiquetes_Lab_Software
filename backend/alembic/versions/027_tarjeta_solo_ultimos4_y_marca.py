"""Tarjeta sin numero completo: agrega `marca` y elimina `numero`.

IMPORTANTE:
- Esta migracion elimina permanentemente los numeros completos almacenados en `tarjeta.numero`.
- Antes de ejecutarla sobre una base de datos con informacion existente, genera un respaldo
  y comprueba el resultado en un entorno de pruebas.
- `downgrade()` NO puede recuperar los numeros originales; solo restaura la columna `numero`
  como nullable sin datos ficticios y elimina `marca`.

Revision ID: 027_tarjeta_solo_ultimos4_y_marca
Revises: e7b6e95c8062
Create Date: 2026-12-02
"""
import re
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "027_tarjeta_solo_ultimos4_y_marca"
down_revision: Union[str, None] = "e7b6e95c8062"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _inferir_marca(numero: str | None) -> str:
    """Infiere la marca desde el numero antiguo cuando es posible; usa 'Otra' como generica."""
    digits = re.sub(r"\D", "", numero or "")
    if not digits:
        return "Otra"
    if digits.startswith("4"):
        return "Visa"
    if len(digits) >= 2 and 51 <= int(digits[:2]) <= 55:
        return "Mastercard"
    if len(digits) >= 4 and 2221 <= int(digits[:4]) <= 2720:
        return "Mastercard"
    if digits.startswith(("34", "37")):
        return "American Express"
    if digits.startswith("6011") or digits.startswith("65"):
        return "Discover"
    if len(digits) >= 3 and 644 <= int(digits[:3]) <= 649:
        return "Discover"
    return "Otra"


def upgrade() -> None:
    # 1. Agregar columna marca (nullable temporalmente para poblar registros antiguos).
    op.add_column("tarjeta", sa.Column("marca", sa.String(length=30), nullable=True))

    # 2. Inferir marca de los registros existentes cuando sea posible; 'Otra' si no.
    conn = op.get_bind()
    filas = conn.execute(sa.text("SELECT id, numero FROM tarjeta")).fetchall()
    for fila in filas:
        marca = _inferir_marca(fila[1])
        conn.execute(
            sa.text("UPDATE tarjeta SET marca = :marca WHERE id = :id"),
            {"marca": marca, "id": fila[0]},
        )

    # 3. Hacer marca NOT NULL y eliminar permanentemente la columna numero.
    with op.batch_alter_table("tarjeta") as batch:
        batch.alter_column("marca", existing_type=sa.String(length=30), nullable=False)
        batch.drop_column("numero")


def downgrade() -> None:
    # ADVERTENCIA: Los numeros completos originales fueron eliminados en upgrade()
    # y NO pueden recuperarse. Se restaura `numero` como nullable sin reconstruccion ficticia.
    with op.batch_alter_table("tarjeta") as batch:
        batch.add_column(sa.Column("numero", sa.String(length=19), nullable=True))
        batch.drop_column("marca")
