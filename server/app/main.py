"""FastAPI entry point: JSON API under /api, the built web app everywhere else."""

from __future__ import annotations

import hmac
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from . import config
from .db import init_db
from .routers.api import router


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    yield


app = FastAPI(title="English Coach", version="0.1.0", lifespan=lifespan)


@app.middleware("http")
async def token_guard(request: Request, call_next):
    token = config.settings.app_token
    path = request.url.path
    if token and path.startswith("/api") and path != "/api/health":
        given = request.headers.get("authorization", "").removeprefix("Bearer ").strip()
        if not hmac.compare_digest(given, token):
            return JSONResponse({"detail": "Yetkisiz: APP_TOKEN gerekli"}, status_code=401)
    return await call_next(request)


app.include_router(router)

_static = config.settings.static_dir
if (_static / "index.html").exists():
    if (_static / "assets").exists():
        app.mount("/assets", StaticFiles(directory=_static / "assets"), name="assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    def spa(full_path: str):
        if full_path.startswith("api/"):
            return JSONResponse({"detail": "Not found"}, status_code=404)
        candidate = (_static / full_path).resolve()
        if full_path and candidate.is_file() and _static.resolve() in candidate.parents:
            return FileResponse(candidate)
        return FileResponse(_static / "index.html")
