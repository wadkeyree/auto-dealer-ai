from alembic import op

revision = "005"
down_revision = "004"


def upgrade():
    op.execute("""
    CREATE TABLE vehicle_work (
        dealer_id uuid NOT NULL,
        vehicle_id uuid NOT NULL,
        revision integer NOT NULL CHECK (revision > 0),
        actor text NOT NULL DEFAULT current_setting('app.subject'),
        recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
        entry jsonb NOT NULL,
        report bytea CHECK(octet_length(report) <= 5242880),
        PRIMARY KEY (dealer_id, vehicle_id, revision),
        FOREIGN KEY (dealer_id, vehicle_id) REFERENCES inventory(dealer_id,vehicle_id) ON DELETE CASCADE
    );
    ALTER TABLE vehicle_work ENABLE ROW LEVEL SECURITY;
    GRANT SELECT, INSERT ON vehicle_work TO dealer_runtime;
    CREATE POLICY work_read ON vehicle_work FOR SELECT TO dealer_runtime
      USING (dealer_id IN (SELECT dealer_id FROM memberships));
    CREATE POLICY work_append ON vehicle_work FOR INSERT TO dealer_runtime
      WITH CHECK (actor=current_setting('app.subject') AND dealer_id IN
        (SELECT dealer_id FROM memberships WHERE access IN ('owner','buyer')));
    """)


def downgrade():
    op.execute("DROP TABLE vehicle_work")
