import os
import sys
from pathlib import Path

# Ensure backend directory is on sys.path so `from app.* import ...` resolves
backend_dir = str(Path(__file__).resolve().parent.parent / "backend")
if backend_dir not in sys.path:
    sys.path.insert(0, backend_dir)

try:
    from app.main import app
except Exception as startup_exc:
    from fastapi import FastAPI
    from fastapi.responses import JSONResponse

    _err_msg = f"Serverless import failure ({type(startup_exc).__name__}): {startup_exc}"
    app = FastAPI(title="LRAC API (Startup Error)")

    @app.api_route("/{full_path:path}", methods=["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"])
    async def startup_error_fallback(full_path: str):
        return JSONResponse(status_code=500, content={"detail": _err_msg})
