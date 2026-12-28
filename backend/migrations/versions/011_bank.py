from alembic import op

revision = "011"
down_revision = "010"


def upgrade():
    op.execute("""
    CREATE TABLE bank_lines (
      dealer_id uuid NOT NULL REFERENCES dealerships ON DELETE CASCADE,
      id uuid NOT NULL DEFAULT gen_random_uuid(), PRIMARY KEY(dealer_id,id),
      reference text NOT NULL, UNIQUE(dealer_id,reference),
      day date NOT NULL, description text NOT NULL, cents bigint NOT NULL CHECK(cents<>0),
      entry_id uuid, UNIQUE(dealer_id,entry_id),
      FOREIGN KEY(dealer_id,entry_id) REFERENCES cash_entries ON DELETE CASCADE
    );
    ALTER TABLE bank_lines ENABLE ROW LEVEL SECURITY;
    GRANT SELECT,INSERT,UPDATE(entry_id),DELETE ON bank_lines TO dealer_runtime;
    CREATE POLICY owner_bank ON bank_lines TO dealer_runtime
      USING (dealer_id IN (SELECT dealer_id FROM memberships WHERE access='owner'));
    """)


def downgrade():
    op.execute("DROP TABLE bank_lines")
