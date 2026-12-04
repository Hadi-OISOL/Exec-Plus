"""Use case: Lets self-service accounts confirm their email and resume profile questions.

What it does: Adds local_accounts.email_verified_at (existing accounts are backfilled as
verified so nobody is locked out), one hashed expiring verification token per account and
user_profiles.resume_at; additive, every existing row is kept.
"""

import sqlalchemy as sa
from alembic import op

revision = "0036"
down_revision = "0035"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("local_accounts", sa.Column("email_verified_at", sa.DateTime(timezone=True)))
    op.execute("UPDATE local_accounts SET email_verified_at = CURRENT_TIMESTAMP")
    op.create_table(
        "account_email_verifications",
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id"), primary_key=True),
        sa.Column("code_hash", sa.String(64), nullable=False, unique=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.add_column("user_profiles", sa.Column("resume_at", sa.String(40)))


def downgrade() -> None:
    op.drop_column("user_profiles", "resume_at")
    op.drop_table("account_email_verifications")
    op.drop_column("local_accounts", "email_verified_at")
