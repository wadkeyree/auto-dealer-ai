from alembic import op

revision = "004"
down_revision = "003"


def upgrade():
    op.execute("""
    CREATE TABLE price_checks (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      dealer_id uuid NOT NULL REFERENCES dealerships ON DELETE CASCADE,
      actor text NOT NULL DEFAULT current_setting('app.subject'),
      vin text NOT NULL, miles integer NOT NULL, zip text NOT NULL,
      price bigint, provider text NOT NULL DEFAULT 'MarketCheck',
      created_at timestamptz NOT NULL DEFAULT clock_timestamp()
    );
    CREATE INDEX checks_by_dealer ON price_checks (dealer_id,created_at);
    ALTER TABLE price_checks ENABLE ROW LEVEL SECURITY;
    GRANT SELECT, INSERT ON price_checks TO dealer_runtime;
    CREATE POLICY check_read ON price_checks FOR SELECT TO dealer_runtime
      USING (dealer_id IN (SELECT dealer_id FROM memberships));
    CREATE POLICY check_write ON price_checks FOR INSERT TO dealer_runtime
      WITH CHECK (dealer_id IN (SELECT dealer_id FROM memberships WHERE access IN ('owner','buyer'))
                  AND actor=current_setting('app.subject'));
    """)


def downgrade():
    op.execute("DROP TABLE price_checks")
