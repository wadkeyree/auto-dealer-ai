from alembic import op

revision = "009"
down_revision = "008"


def upgrade():
    op.execute("""
    CREATE TABLE cash_entries (
      dealer_id uuid NOT NULL REFERENCES dealerships ON DELETE CASCADE,
      id uuid NOT NULL, PRIMARY KEY (dealer_id,id),
      posted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
      actor text NOT NULL DEFAULT current_setting('app.subject'),
      day date NOT NULL, category text NOT NULL, memo text NOT NULL,
      cents bigint NOT NULL CHECK(cents > 0),
      deal_id uuid, reverses uuid,
      UNIQUE(dealer_id,reverses),
      FOREIGN KEY(dealer_id,reverses) REFERENCES cash_entries(dealer_id,id)
    );
    ALTER TABLE cash_entries ENABLE ROW LEVEL SECURITY;
    GRANT SELECT, INSERT ON cash_entries TO dealer_runtime;
    CREATE POLICY owner_books ON cash_entries TO dealer_runtime
      USING (dealer_id IN (SELECT dealer_id FROM memberships WHERE access='owner'))
      WITH CHECK (actor=current_setting('app.subject') AND
                  dealer_id IN (SELECT dealer_id FROM memberships WHERE access='owner'));
    """)


def downgrade():
    op.execute("DROP TABLE cash_entries")
