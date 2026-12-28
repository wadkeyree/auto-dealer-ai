from alembic import op

revision = "012"
down_revision = "011"


def upgrade():
    op.execute("""
    CREATE TABLE showroom (
      dealer_id uuid NOT NULL, vehicle_id uuid NOT NULL,
      id uuid UNIQUE NOT NULL DEFAULT gen_random_uuid(),
      PRIMARY KEY(dealer_id,vehicle_id),
      card jsonb NOT NULL,
      FOREIGN KEY(dealer_id,vehicle_id) REFERENCES inventory ON DELETE CASCADE
    );
    CREATE TABLE inquiries (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      dealer_id uuid NOT NULL, vehicle_id uuid NOT NULL,
      submitted timestamptz NOT NULL DEFAULT now(),
      contact jsonb NOT NULL, note text NOT NULL,
      FOREIGN KEY(dealer_id,vehicle_id) REFERENCES inventory ON DELETE CASCADE
    );
    ALTER TABLE showroom ENABLE ROW LEVEL SECURITY;
    ALTER TABLE inquiries ENABLE ROW LEVEL SECURITY;
    GRANT SELECT,INSERT,DELETE ON showroom,inquiries TO dealer_runtime;
    CREATE POLICY public_cards ON showroom FOR SELECT TO dealer_runtime
      USING (current_setting('app.subject')='public:catalog'
        OR dealer_id IN (SELECT dealer_id FROM memberships WHERE access='owner'));
    CREATE POLICY publish ON showroom FOR INSERT TO dealer_runtime
      WITH CHECK (dealer_id IN (SELECT dealer_id FROM memberships WHERE access='owner'));
    CREATE POLICY withdraw ON showroom FOR DELETE TO dealer_runtime
      USING (dealer_id IN (SELECT dealer_id FROM memberships WHERE access!='viewer'));
    CREATE POLICY inbox ON inquiries FOR SELECT TO dealer_runtime
      USING (dealer_id IN (SELECT dealer_id FROM memberships WHERE access='owner'));
    CREATE POLICY process ON inquiries FOR DELETE TO dealer_runtime
      USING (dealer_id IN (SELECT dealer_id FROM memberships WHERE access='owner'));
    CREATE POLICY contact ON inquiries FOR INSERT TO dealer_runtime
      WITH CHECK (current_setting('app.subject')='public:catalog' AND EXISTS (
        SELECT FROM showroom s WHERE s.dealer_id=inquiries.dealer_id
        AND s.vehicle_id=inquiries.vehicle_id));
    CREATE FUNCTION hide_listing() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
    SET search_path=pg_catalog,public,pg_temp AS $$
    BEGIN
      DELETE FROM showroom WHERE dealer_id=NEW.dealer_id AND vehicle_id=NEW.vehicle_id;
      RETURN NEW;
    END $$;
    CREATE TRIGGER hide_committed AFTER UPDATE OF status ON deals
      FOR EACH ROW WHEN (NEW.status IN ('Reserved','Completed')) EXECUTE FUNCTION hide_listing();
    CREATE TRIGGER hide_reopened AFTER INSERT ON vehicle_work
      FOR EACH ROW WHEN (NEW.entry->>'kind'='reopen') EXECUTE FUNCTION hide_listing();
    """)


def downgrade():
    op.execute("""
    DROP TRIGGER hide_committed ON deals;
    DROP TRIGGER hide_reopened ON vehicle_work;
    DROP FUNCTION hide_listing();
    DROP TABLE inquiries,showroom;
    """)
