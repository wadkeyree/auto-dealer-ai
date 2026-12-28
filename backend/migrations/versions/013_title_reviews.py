from alembic import op

revision = "013"
down_revision = "012"


def upgrade():
    op.execute("""
    CREATE TABLE title_reviews (
        dealer_id uuid NOT NULL, vehicle_id uuid NOT NULL, revision int NOT NULL,
        PRIMARY KEY(dealer_id,vehicle_id,revision),
        FOREIGN KEY(dealer_id,vehicle_id) REFERENCES inventory ON DELETE CASCADE,
        asset_id uuid NOT NULL, stage text NOT NULL, note text NOT NULL,
        actor text NOT NULL DEFAULT current_setting('app.subject'),
        reviewed_at timestamptz NOT NULL DEFAULT now()
    );
    GRANT SELECT,INSERT ON title_reviews TO dealer_runtime;
    ALTER TABLE title_reviews ENABLE ROW LEVEL SECURITY;
    CREATE POLICY read_titles ON title_reviews FOR SELECT TO dealer_runtime
      USING (dealer_id IN (SELECT dealer_id FROM memberships));
    CREATE POLICY review_titles ON title_reviews FOR INSERT TO dealer_runtime
      WITH CHECK (actor=current_setting('app.subject') AND dealer_id IN
        (SELECT dealer_id FROM memberships WHERE access='owner'
         OR (access='buyer' AND stage='Submitted')));
    """)


def downgrade():
    op.execute("DROP TABLE title_reviews")
