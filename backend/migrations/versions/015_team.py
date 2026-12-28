from alembic import op

revision = "015"
down_revision = "014"


def upgrade():
    op.execute("""
    CREATE FUNCTION staff(d uuid) RETURNS TABLE(person text,permission text)
    LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
      SELECT subject, access FROM memberships WHERE dealer_id=d AND access <> 'owner'
        AND EXISTS (SELECT FROM memberships WHERE dealer_id=d AND access='owner'
                    AND subject=current_setting('app.subject'))
      ORDER BY subject
    $$;
    CREATE FUNCTION change_staff(d uuid, person text, prior text, requested text)
    RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
    SET search_path=pg_catalog,public,pg_temp AS $$
    BEGIN
      IF NOT EXISTS (SELECT FROM memberships WHERE dealer_id=d AND access='owner'
                     AND subject=current_setting('app.subject')) THEN RETURN false; END IF;
      IF requested='remove' THEN
        DELETE FROM memberships WHERE dealer_id=d AND subject=person AND access=prior
          AND access<>'owner';
      ELSIF requested IN ('buyer','viewer') THEN
        UPDATE memberships SET access=requested WHERE dealer_id=d AND subject=person
          AND access=prior AND access<>'owner' AND access<>requested;
      ELSE RETURN false;
      END IF;
      RETURN FOUND;
    END $$;
    REVOKE ALL ON FUNCTION staff(uuid),change_staff(uuid,text,text,text) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION staff(uuid),change_staff(uuid,text,text,text) TO dealer_runtime;
    ALTER TABLE invitations ENABLE ROW LEVEL SECURITY;
    GRANT SELECT,DELETE ON invitations TO dealer_runtime;
    CREATE POLICY owner_invites ON invitations TO dealer_runtime
      USING (dealer_id IN (SELECT dealer_id FROM memberships WHERE access='owner'));
    """)


def downgrade():
    op.execute("""
    DROP POLICY owner_invites ON invitations;
    REVOKE SELECT,DELETE ON invitations FROM dealer_runtime;
    ALTER TABLE invitations DISABLE ROW LEVEL SECURITY;
    DROP FUNCTION staff(uuid),change_staff(uuid,text,text,text);
    """)
