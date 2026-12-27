from alembic import op

revision = "007"
down_revision = "006"


def upgrade():
    op.execute("""
    CREATE TABLE customers (
        dealer_id uuid REFERENCES dealerships ON DELETE CASCADE,
        id uuid DEFAULT gen_random_uuid(),
        name text NOT NULL, email text NOT NULL, phone text NOT NULL,
        version int NOT NULL DEFAULT 1,
        PRIMARY KEY(dealer_id,id), CHECK(email<>'' OR phone<>'')
    );
    CREATE UNIQUE INDEX customer_mail ON customers(dealer_id,lower(email)) WHERE email<>'';
    CREATE UNIQUE INDEX customer_phone ON customers(dealer_id,phone) WHERE phone<>'';
    CREATE TABLE leads (
        dealer_id uuid, id uuid DEFAULT gen_random_uuid(), customer_id uuid NOT NULL,
        vehicle_id uuid, source text NOT NULL, stage text NOT NULL DEFAULT 'New',
        version int NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY(dealer_id,id),
        FOREIGN KEY(dealer_id,customer_id) REFERENCES customers ON DELETE CASCADE,
        FOREIGN KEY(dealer_id,vehicle_id) REFERENCES vehicles(dealer_id,id)
    );
    CREATE TABLE lead_events (
        dealer_id uuid, lead_id uuid, version int,
        actor text NOT NULL DEFAULT current_setting('app.subject'),
        created_at timestamptz NOT NULL DEFAULT now(),
        entry jsonb NOT NULL, PRIMARY KEY(dealer_id,lead_id,version),
        FOREIGN KEY(dealer_id,lead_id) REFERENCES leads ON DELETE CASCADE
    );
    GRANT SELECT,INSERT ON customers,leads,lead_events TO dealer_runtime;
    GRANT UPDATE(name,email,phone,version) ON customers TO dealer_runtime;
    GRANT UPDATE(stage,vehicle_id,version) ON leads TO dealer_runtime;
    """)
    for table in ("customers", "leads", "lead_events"):
        op.execute(f"""
        ALTER TABLE {table} ENABLE ROW LEVEL SECURITY;
        CREATE POLICY visible ON {table} FOR SELECT TO dealer_runtime
            USING(dealer_id IN (SELECT dealer_id FROM memberships));
        CREATE POLICY sales ON {table} TO dealer_runtime
            USING(dealer_id IN (SELECT dealer_id FROM memberships WHERE access IN ('owner','buyer')));
        """)


def downgrade():
    op.execute("DROP TABLE lead_events,leads,customers")
