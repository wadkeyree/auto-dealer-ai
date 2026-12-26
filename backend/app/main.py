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
