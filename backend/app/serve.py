"""Run with uvicorn app.serve:app."""
from app.production import app, dependencies

dependencies()
