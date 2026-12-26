from alembic import op

revision = "001"
down_revision = None


def upgrade():
    op.execute("""
    CREATE ROLE dealer_runtime NOLOGIN NOSUPERUSER NOBYPASSRLS;
    GRANT dealer_runtime TO CURRENT_USER;
    CREATE TABLE dealerships (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        name text NOT NULL
    );
    CREATE TABLE memberships (
        dealer_id uuid REFERENCES dealerships NOT NULL,
        subject text NOT NULL,
        access text NOT NULL CHECK (access IN ('owner','buyer','viewer')),
        PRIMARY KEY (dealer_id, subject)
    );
    CREATE TABLE vehicles (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        dealer_id uuid REFERENCES dealerships NOT NULL,
        vin text NOT NULL CHECK (vin ~ '^[A-HJ-NPR-Z0-9]{17}$'),
        UNIQUE (dealer_id, vin), UNIQUE (dealer_id, id)
    );
    CREATE TABLE evaluations (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        dealer_id uuid NOT NULL,
        vehicle_id uuid NOT NULL,
        actor text NOT NULL,
        inputs jsonb NOT NULL,
        result jsonb NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        FOREIGN KEY (dealer_id, vehicle_id) REFERENCES vehicles(dealer_id, id)
    );
    CREATE INDEX evaluation_recent ON evaluations(dealer_id, created_at DESC);
    GRANT SELECT ON dealerships, memberships, vehicles, evaluations TO dealer_runtime;
    GRANT INSERT ON vehicles, evaluations TO dealer_runtime;
    ALTER TABLE memberships ENABLE ROW LEVEL SECURITY;
    CREATE POLICY own ON memberships FOR SELECT TO dealer_runtime
        USING (subject = current_setting('app.subject', true));
    """)
    for table in ("dealerships", "vehicles", "evaluations"):
        key = "id" if table == "dealerships" else "dealer_id"
        op.execute(f"""
        ALTER TABLE {table} ENABLE ROW LEVEL SECURITY;
        CREATE POLICY visible ON {table} FOR SELECT TO dealer_runtime
          USING ({key} IN (SELECT dealer_id FROM memberships));
        """)
        if table != "dealerships":
            actor = "AND actor = current_setting('app.subject', true)" if table == "evaluations" else ""
            op.execute(f"""
            CREATE POLICY writable ON {table} FOR INSERT TO dealer_runtime
              WITH CHECK (dealer_id IN (SELECT dealer_id FROM memberships
                WHERE access IN ('owner','buyer')) {actor});
            """)


def downgrade():
    op.execute("DROP TABLE evaluations, vehicles, memberships, dealerships; DROP ROLE dealer_runtime")
