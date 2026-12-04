import os
import sys
import traceback
from pathlib import Path

# Ensure backend directory is on sys.path (check both relative to file and CWD)
for candidate in [
    Path(__file__).resolve().parent.parent / "backend",
    Path(os.getcwd()) / "backend",
]:
    c_str = str(candidate)
    if c_str not in sys.path:
        sys.path.insert(0, c_str)

try:
    from app.main import app
except Exception as startup_exc:
    from fastapi import FastAPI
    from fastapi.responses import JSONResponse

    _err_msg = f"Serverless import failure ({type(startup_exc).__name__}): {startup_exc}"
    _tb = traceback.format_exc()
    app = FastAPI(title="LRAC API (Startup Error)")

    @app.api_route("/{full_path:path}", methods=["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"])
    async def startup_error_fallback(full_path: str):
        return JSONResponse(status_code=500, content={"detail": _err_msg, "traceback": _tb})
