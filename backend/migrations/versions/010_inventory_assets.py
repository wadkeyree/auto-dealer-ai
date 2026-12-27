from alembic import op

revision = "010"
down_revision = "009"


def upgrade():
    op.execute("""
    ALTER TABLE cash_entries ADD COLUMN vehicle_id uuid,
      ADD FOREIGN KEY (dealer_id,vehicle_id) REFERENCES inventory ON DELETE CASCADE,
      ADD CHECK ((vehicle_id IS NOT NULL) =
        (category IN ('Inventory purchase','Inventory repairs','Inventory fees'))),
      ADD CHECK (vehicle_id IS NULL OR deal_id IS NULL);
    """)


def downgrade():
    op.execute("""
    DO $$ BEGIN
      IF EXISTS (SELECT FROM cash_entries WHERE vehicle_id IS NOT NULL) THEN
        RAISE EXCEPTION 'Cannot discard posted vehicle payments';
      END IF;
    END $$;
    ALTER TABLE cash_entries DROP COLUMN vehicle_id;
    """)
