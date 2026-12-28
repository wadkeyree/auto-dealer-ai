from alembic import op

revision = "017"
down_revision = "016"


def upgrade():
    op.execute("""
    CREATE TABLE trade_resales (
        dealer_id uuid NOT NULL REFERENCES dealerships ON DELETE CASCADE,
        purchase_id uuid PRIMARY KEY REFERENCES deals ON DELETE CASCADE,
        sale_id uuid UNIQUE NOT NULL REFERENCES deals ON DELETE CASCADE,
        CHECK(purchase_id<>sale_id)
    );
    GRANT SELECT, INSERT ON trade_resales TO dealer_runtime;
    ALTER TABLE trade_resales ENABLE ROW LEVEL SECURITY;
    CREATE POLICY owner_trades ON trade_resales TO dealer_runtime
      USING (dealer_id IN (SELECT dealer_id FROM memberships WHERE access='owner'))
      WITH CHECK (dealer_id IN (SELECT dealer_id FROM memberships WHERE access='owner')
        AND EXISTS (SELECT FROM deals p JOIN deals s ON s.dealer_id=p.dealer_id
          WHERE p.id=purchase_id AND s.id=sale_id AND p.dealer_id=trade_resales.dealer_id
          AND p.status='Completed' AND s.status='Completed'
          AND p.snapshot->'order'->>'trade_vin'=s.snapshot->>'vin'));
    """)


def downgrade():
    op.execute("""
    DO $$ BEGIN
      IF EXISTS (SELECT FROM trade_resales) THEN
        RAISE EXCEPTION 'Cannot discard trade resale links';
      END IF;
    END $$;
    DROP TABLE trade_resales;
    """)
