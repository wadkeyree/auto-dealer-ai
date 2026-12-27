from alembic import op

revision = "008"
down_revision = "007"


def upgrade():
    op.execute("""
    CREATE TABLE deals (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      dealer_id uuid NOT NULL, vehicle_id uuid NOT NULL, lead_id uuid NOT NULL,
      status text NOT NULL DEFAULT 'Draft' CHECK(status IN ('Draft','Reserved','Completed','Canceled')),
      snapshot jsonb NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      changed_at timestamptz NOT NULL DEFAULT now(),
      FOREIGN KEY(dealer_id,vehicle_id) REFERENCES inventory ON DELETE CASCADE,
      FOREIGN KEY(dealer_id,lead_id) REFERENCES leads ON DELETE CASCADE
    );
    CREATE UNIQUE INDEX committed_vehicle ON deals(dealer_id,vehicle_id)
      WHERE status IN ('Reserved','Completed');
    CREATE UNIQUE INDEX committed_lead ON deals(dealer_id,lead_id)
      WHERE status IN ('Reserved','Completed');
    ALTER TABLE deals ENABLE ROW LEVEL SECURITY;
    GRANT SELECT,INSERT,UPDATE(status,changed_at) ON deals TO dealer_runtime;
    CREATE POLICY read_deals ON deals FOR SELECT TO dealer_runtime
      USING (dealer_id IN (SELECT dealer_id FROM memberships));
    CREATE POLICY write_deals ON deals FOR INSERT TO dealer_runtime
      WITH CHECK (status='Draft' AND dealer_id IN (SELECT dealer_id FROM memberships WHERE access!='viewer'));
    CREATE POLICY transition_deals ON deals FOR UPDATE TO dealer_runtime
      USING (status IN ('Draft','Reserved') AND dealer_id IN (SELECT dealer_id FROM memberships WHERE access!='viewer'))
      WITH CHECK (dealer_id IN (SELECT dealer_id FROM memberships WHERE access!='viewer'));
    """)


def downgrade():
    op.execute("DROP TABLE deals")
