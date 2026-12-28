from alembic import op

revision = "018"
down_revision = "017"


def upgrade():
    op.execute("""
    CREATE TABLE obligations (
        dealer_id uuid NOT NULL REFERENCES dealerships ON DELETE CASCADE,
        id uuid NOT NULL, PRIMARY KEY(dealer_id,id),
        kind text NOT NULL, jurisdiction text NOT NULL,
        label text NOT NULL, due date NOT NULL, assigned text NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        closed_at timestamptz, outcome text, evidence text
    );
    ALTER TABLE obligations ENABLE ROW LEVEL SECURITY;
    GRANT SELECT,INSERT,UPDATE(closed_at,outcome,evidence) ON obligations TO dealer_runtime;
    CREATE POLICY owner_obligations ON obligations TO dealer_runtime
      USING (dealer_id IN (SELECT dealer_id FROM memberships WHERE access='owner'));
    """)


def downgrade():
    op.execute("DROP TABLE obligations")
