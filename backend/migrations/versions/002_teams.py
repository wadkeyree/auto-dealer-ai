from alembic import op

revision = "002"
down_revision = "001"


def upgrade():
    op.execute("""
    CREATE TABLE invitations (
      code uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      dealer_id uuid NOT NULL REFERENCES dealerships,
      access text NOT NULL CHECK(access IN ('buyer','viewer')),
      expires timestamptz NOT NULL DEFAULT now() + interval '24 hours'
    );
    CREATE TABLE activity (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      dealer_id uuid NOT NULL REFERENCES dealerships,
      actor text NOT NULL DEFAULT current_setting('app.subject'),
      event text NOT NULL,
      metadata jsonb NOT NULL DEFAULT '{}',
      created_at timestamptz NOT NULL DEFAULT now()
    );
    ALTER TABLE activity ENABLE ROW LEVEL SECURITY;
    GRANT SELECT, INSERT ON activity TO dealer_runtime;
    CREATE POLICY read_events ON activity FOR SELECT TO dealer_runtime USING
      (dealer_id IN (SELECT dealer_id FROM memberships WHERE access='owner'));
    CREATE POLICY log_events ON activity FOR INSERT TO dealer_runtime WITH CHECK
      (dealer_id IN (SELECT dealer_id FROM memberships) AND actor=current_setting('app.subject'));
    CREATE FUNCTION new_dealer(label text) RETURNS uuid LANGUAGE plpgsql
    SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
    DECLARE d uuid;
    BEGIN
      INSERT INTO dealerships(name) VALUES(label) RETURNING id INTO d;
      INSERT INTO memberships VALUES(d,current_setting('app.subject'),'owner');
      INSERT INTO activity(dealer_id,event) VALUES(d,'created');
      RETURN d;
    END $$;
    CREATE FUNCTION invite(d uuid, permission text) RETURNS uuid LANGUAGE plpgsql
    SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
    DECLARE invitation uuid;
    BEGIN
      IF EXISTS(SELECT FROM memberships WHERE dealer_id=d AND
          subject=current_setting('app.subject') AND access='owner') THEN
        INSERT INTO invitations(dealer_id,access) VALUES(d,permission) RETURNING code INTO invitation;
        INSERT INTO activity(dealer_id,event) VALUES(d,'invited:' || permission);
      END IF;
      RETURN invitation;
    END $$;
    CREATE FUNCTION redeem(ticket uuid) RETURNS uuid LANGUAGE plpgsql
    SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
    DECLARE i invitations;
    BEGIN
      DELETE FROM invitations WHERE code=ticket AND expires>now() RETURNING * INTO i;
      IF FOUND THEN
        INSERT INTO memberships VALUES(i.dealer_id,current_setting('app.subject'),i.access)
          ON CONFLICT DO NOTHING;
        INSERT INTO activity(dealer_id,event) VALUES(i.dealer_id,'joined');
      END IF;
      RETURN i.dealer_id;
    END $$;
    REVOKE ALL ON FUNCTION new_dealer(text), invite(uuid,text), redeem(uuid) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION new_dealer(text), invite(uuid,text), redeem(uuid) TO dealer_runtime;
    """)


def downgrade():
    op.execute("""
    DROP FUNCTION new_dealer(text), invite(uuid,text), redeem(uuid);
    DROP TABLE activity, invitations;
    """)
