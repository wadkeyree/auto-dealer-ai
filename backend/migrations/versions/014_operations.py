from alembic import op

revision = "014"
down_revision = "013"


def upgrade():
    op.execute("""
    CREATE TABLE operation_rules (
      dealer_id uuid PRIMARY KEY REFERENCES dealerships ON DELETE CASCADE,
      version int NOT NULL, enabled jsonb NOT NULL
    );
    ALTER TABLE operation_rules ENABLE ROW LEVEL SECURITY;
    GRANT SELECT,INSERT,UPDATE(version,enabled) ON operation_rules TO dealer_runtime;
    CREATE POLICY configure ON operation_rules TO dealer_runtime
      USING (dealer_id IN (SELECT dealer_id FROM memberships WHERE access='owner'));
    """)


def downgrade():
    op.execute("DROP TABLE operation_rules")
