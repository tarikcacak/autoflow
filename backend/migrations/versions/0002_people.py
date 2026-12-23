"""people, and who added and last changed each record

Revision ID: 0002
Revises: 0001
Create Date: 2026-12-23 10:00:00
"""

import sqlalchemy as sa
from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None

AUTHORED_TABLES = (
    "suppliers",
    "customers",
    "cars",
    "stage_events",
    "costs",
    "sales",
    "leads",
    "shipments",
    "documents",
)
AUTHOR_COLUMNS = ("created_by", "updated_by")


def _author_key(table: str, column: str) -> str:
    return op.f(f"fk_{table}_{column}_users")


def _add_authors(table: str) -> None:
    is_sqlite = op.get_context().dialect.name == "sqlite"
    for column in AUTHOR_COLUMNS:
        author = sa.ForeignKey("users.id", name=_author_key(table, column))
        op.add_column(table, sa.Column(column, sa.Integer(), author), inline_references=is_sqlite)


def _drop_authors(table: str) -> None:
    with op.batch_alter_table(table) as batch_op:
        for column in AUTHOR_COLUMNS:
            batch_op.drop_column(column)


def upgrade() -> None:
    op.create_table(
        "users",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.Column("is_sample", sa.Boolean(), nullable=False),
        sa.Column("auth_id", sa.String(length=100), nullable=False),
        sa.Column("email", sa.Text(), nullable=False),
        sa.Column("name", sa.Text(), nullable=True),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_users")),
        sa.UniqueConstraint("auth_id", name=op.f("uq_users_auth_id")),
    )
    for table in AUTHORED_TABLES:
        _add_authors(table)


def downgrade() -> None:
    for table in reversed(AUTHORED_TABLES):
        _drop_authors(table)
    op.drop_table("users")
