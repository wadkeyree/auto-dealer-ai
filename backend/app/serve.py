"""Production entry point for uvicorn app.serve:app."""
import json
import logging
from time import monotonic
from uuid import uuid4

from app.production import app, dependencies

dependencies()
logger = logging.getLogger("uvicorn.error")


@app.middleware("http")
async def observe(request, call_next):
    started = monotonic()
    request_id = uuid4().hex
    status = 500
    try:
        response = await call_next(request)
        status = response.status_code
        response.headers["X-Request-ID"] = request_id
        return response
    finally:
        route = request.scope.get("route")
        logger.info(json.dumps(dict(
            request_id=request_id, route=getattr(route, "path", "unmatched"),
            method=request.method, status=status,
            duration_ms=round((monotonic()-started)*1000, 1),
        )))
