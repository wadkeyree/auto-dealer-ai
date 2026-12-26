from alembic import op

revision = "003"
down_revision = "002"


def upgrade():
    op.execute("""
    CREATE TABLE dealer_terms (
        dealer_id uuid PRIMARY KEY REFERENCES dealerships ON DELETE CASCADE,
        terms jsonb NOT NULL
    );
    CREATE TABLE inventory (
        dealer_id uuid NOT NULL,
        vehicle_id uuid NOT NULL,
        evaluation_id uuid NOT NULL REFERENCES evaluations ON DELETE CASCADE,
        acquired_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY(dealer_id, vehicle_id),
        FOREIGN KEY(dealer_id, vehicle_id) REFERENCES vehicles(dealer_id, id)
    );
    GRANT SELECT, INSERT, UPDATE ON dealer_terms TO dealer_runtime;
    GRANT SELECT, INSERT ON inventory TO dealer_runtime;
    ALTER TABLE dealer_terms ENABLE ROW LEVEL SECURITY;
    ALTER TABLE inventory ENABLE ROW LEVEL SECURITY;
    CREATE POLICY terms_read ON dealer_terms FOR SELECT TO dealer_runtime
      USING (dealer_id IN (SELECT dealer_id FROM memberships));
    CREATE POLICY terms_owner ON dealer_terms TO dealer_runtime
      USING (dealer_id IN (SELECT dealer_id FROM memberships WHERE access='owner'));
    CREATE POLICY stock_read ON inventory FOR SELECT TO dealer_runtime
      USING (dealer_id IN (SELECT dealer_id FROM memberships));
    CREATE POLICY stock_add ON inventory FOR INSERT TO dealer_runtime
      WITH CHECK (dealer_id IN (SELECT dealer_id FROM memberships WHERE access IN ('owner','buyer'))
        AND EXISTS (SELECT FROM evaluations e WHERE e.id=inventory.evaluation_id
          AND e.dealer_id=inventory.dealer_id AND e.vehicle_id=inventory.vehicle_id));
    """)


def downgrade():
    op.execute("DROP TABLE inventory, dealer_terms")
