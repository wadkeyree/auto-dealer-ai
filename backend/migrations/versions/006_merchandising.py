from alembic import op

revision = "006"
down_revision = "005"


def upgrade():
    op.execute("""
    CREATE TABLE vehicle_assets (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      dealer_id uuid NOT NULL, vehicle_id uuid NOT NULL,
      kind text NOT NULL CHECK(kind IN ('photo','document')),
      category text NOT NULL, name text NOT NULL,
      position int NOT NULL, content bytea NOT NULL, preview bytea,
      created_at timestamptz NOT NULL DEFAULT now(),
      FOREIGN KEY(dealer_id,vehicle_id) REFERENCES inventory ON DELETE CASCADE
    );
    CREATE INDEX asset_inventory ON vehicle_assets(dealer_id,vehicle_id,kind,position);
    CREATE TABLE listing_drafts (
      dealer_id uuid NOT NULL, vehicle_id uuid NOT NULL, revision integer NOT NULL,
      draft jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY(dealer_id,vehicle_id,revision),
      FOREIGN KEY(dealer_id,vehicle_id) REFERENCES inventory ON DELETE CASCADE
    );
    GRANT SELECT,INSERT ON listing_drafts,vehicle_assets TO dealer_runtime;
    GRANT UPDATE(position),DELETE ON vehicle_assets TO dealer_runtime;
    """)
    for table in ("vehicle_assets", "listing_drafts"):
        op.execute(f"""
        ALTER TABLE {table} ENABLE ROW LEVEL SECURITY;
        CREATE POLICY visible ON {table} FOR SELECT TO dealer_runtime
          USING (dealer_id IN (SELECT dealer_id FROM memberships));
        CREATE POLICY manage ON {table} TO dealer_runtime
          USING (dealer_id IN (SELECT dealer_id FROM memberships WHERE access IN ('buyer','owner')));
        """)


def downgrade():
    op.execute("DROP TABLE listing_drafts, vehicle_assets")
