from fastapi import FastAPI, Depends, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session
from app.db import get_db, init_db, IS_SQLITE, get_db_init_error
import os

from app.routes import payments, audit, contracts, logs, analytics, violations, pdf_contract, exports, admin, ai

# Attempt schema initialization on startup without crashing module import on transient DB errors
init_db(raise_on_error=False)

IS_VERCEL = bool(os.getenv("VERCEL") or os.getenv("VERCEL_ENV"))
app = FastAPI(
    title="Digital Licensing & Royalty Auditor",
    root_path="/api" if IS_VERCEL else ""
)


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    return JSONResponse(
        status_code=500,
        content={"detail": f"{type(exc).__name__}: {exc}"},
    )

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(contracts.router)
app.include_router(logs.router)
app.include_router(payments.router)
app.include_router(audit.router)
app.include_router(analytics.router)
app.include_router(violations.router)
app.include_router(pdf_contract.router)
app.include_router(exports.router)
app.include_router(admin.router)
app.include_router(ai.router)

@app.get("/health")
def health_check():
    return {
        "status": "ok",
        "service": "LRAC API",
        "version": "1.0.0",
        "db_dialect": "sqlite" if IS_SQLITE else "postgresql",
        "db_init_error": get_db_init_error(),
    }

@app.get("/")
def root():
    return {"message": "Digital Licensing & Royalty Auditor API", "status": "running"}


@app.get("/test-db")
def test_db(db: Session = Depends(get_db)):
    try:
        # Try to count contracts as a simple connectivity test
        from app.models.schema import Contract
        count = db.query(Contract).count()
        backend_name = "SQLite" if IS_SQLITE else "PostgreSQL"
        return {"status": f"{backend_name}/SQLAlchemy working", "contracts_count": count}
    except Exception as e:
        return {"error": str(e)}
