from fastapi import FastAPI, Depends

from app import (
    acquisition, bank, books, catalog, compliance, crm, merchandising,
    operations, opportunities, sales, team, titles, usage, workflows,
)
from app.auth import throttle

app = FastAPI(
    title="Auto Dealer AI",
    description="AI-powered dealership operating platform",
    version="0.1.0",
)


@app.get("/health")
async def health():
    return {"status": "healthy", "application": "auto-dealer-ai", "version": app.version}


@app.get("/")
async def root():
    return {"message": "Welcome to Auto Dealer AI", "docs": "/docs"}


for module in (
    acquisition, workflows, merchandising, crm, sales, books, bank, catalog,
    titles, operations, team, usage, compliance, opportunities,
):
    app.include_router(module.router, dependencies=[Depends(throttle)])
app.include_router(catalog.public)


@app.middleware("http")
async def prevent_caching(request, call_next):
    response = await call_next(request)
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "private, no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
    return response
