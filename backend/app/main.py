from app.acquisition import router
from fastapi import FastAPI, Depends
from app.auth import throttle

app = FastAPI(
    title="Auto Dealer AI",
    description="AI-powered dealership operating platform",
    version="0.1.0",
)

@app.get("/health")
async def health():
    return {
        "status": "healthy",
        "application": "auto-dealer-ai",
        "version": "0.1.0",
    }

@app.get("/")
async def root():
    return {
        "message": "Welcome to Auto Dealer AI",
        "docs": "/docs",
    }

app.include_router(router, dependencies=[Depends(throttle)])

from app.workflows import router as workflows
app.include_router(workflows, dependencies=[Depends(throttle)])

from app.merchandising import router as merchandising
app.include_router(merchandising, dependencies=[Depends(throttle)])

from app.crm import router as crm
app.include_router(crm, dependencies=[Depends(throttle)])

from app.sales import router as sales
app.include_router(sales, dependencies=[Depends(throttle)])

from app.books import router as books
app.include_router(books, dependencies=[Depends(throttle)])

from app.bank import router as bank
app.include_router(bank, dependencies=[Depends(throttle)])

from app import catalog
app.include_router(catalog.router, dependencies=[Depends(throttle)])
app.include_router(catalog.public)

from app.titles import router as titles
app.include_router(titles, dependencies=[Depends(throttle)])


@app.middleware("http")
async def prevent_caching(request, call_next):
    response = await call_next(request)
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "private, no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
    return response

from app.operations import router as operations
app.include_router(operations, dependencies=[Depends(throttle)])
