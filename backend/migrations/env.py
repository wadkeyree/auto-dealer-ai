from alembic import context
from app.database import Settings
from sqlalchemy import create_engine
import os

with create_engine(os.environ.get("MIGRATION_DATABASE_URL") or Settings().database_url).connect() as connection:
    context.configure(connection=connection)
    with context.begin_transaction():
        context.run_migrations()
