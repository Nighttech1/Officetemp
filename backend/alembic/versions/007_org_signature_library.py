"""Create private company libraries. Legacy shared data has no verified owner."""

import sqlalchemy as sa
from alembic import op

revision = "007_org_signature_library"
down_revision = "006_marketing_email"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "organization_signature_libraries",
        sa.Column("organization_id", sa.Uuid(), sa.ForeignKey("organizations.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("library", sa.JSON(), nullable=False),
        sa.Column("revision", sa.Integer(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("organization_signature_libraries")
