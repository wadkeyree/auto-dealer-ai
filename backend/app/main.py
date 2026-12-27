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
