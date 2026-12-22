"""stage event app notes

Revision ID: 0002
Revises: 0001
Create Date: 2026-12-22 12:00:00.000000
"""

import sqlalchemy as sa
from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("stage_events", schema=None) as batch_op:
        batch_op.add_column(sa.Column("app_note", sa.String(length=200), nullable=True))
        batch_op.add_column(sa.Column("app_note_args", sa.JSON(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("stage_events", schema=None) as batch_op:
        batch_op.drop_column("app_note_args")
        batch_op.drop_column("app_note")
