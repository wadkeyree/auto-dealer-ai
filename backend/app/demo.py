"""Create a local sample dealership for the interactive API docs."""
from sqlalchemy import text
from app.database import Settings, engine

if __name__ == "__main__":
    config = Settings()
    if config.environment != "local" or len(config.local_demo_token) < 32:
        raise SystemExit("Set ENVIRONMENT=local and a random LOCAL_DEMO_TOKEN first.")
    with engine().begin() as db:
        if not db.scalar(text("SELECT 1 FROM memberships WHERE subject='local:demo'")):
            db.execute(text("""
                WITH sample AS (
                    INSERT INTO dealerships(name) VALUES ('Austin Demo Motors') RETURNING id
                )
                INSERT INTO memberships SELECT id, 'local:demo', 'owner' FROM sample
            """))
