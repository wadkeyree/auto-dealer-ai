from alembic import op

revision = "016"
down_revision = "015"


def upgrade():
    op.execute("""
    CREATE TABLE provider_limits (
        dealer_id uuid PRIMARY KEY REFERENCES dealerships ON DELETE CASCADE,
        version int NOT NULL,
        ai int CHECK(ai>=0),
        market int CHECK(market>=0)
    );
    GRANT SELECT,INSERT,UPDATE ON provider_limits TO dealer_runtime;
    ALTER TABLE provider_limits ENABLE ROW LEVEL SECURITY;
    CREATE POLICY show_limits ON provider_limits FOR SELECT TO dealer_runtime
      USING (dealer_id IN (SELECT dealer_id FROM memberships));
    CREATE POLICY owner_limits ON provider_limits TO dealer_runtime
      USING (dealer_id IN (SELECT dealer_id FROM memberships WHERE access='owner'));
    """)


def downgrade():
    op.execute("DROP TABLE provider_limits")
