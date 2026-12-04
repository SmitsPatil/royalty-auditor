import importlib.util
import os
import tempfile
from pathlib import Path
from typing import Generator
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse
from fastapi import HTTPException
from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session, sessionmaker

BACKEND_DIR = Path(__file__).resolve().parent.parent
IS_VERCEL = bool(os.getenv("VERCEL") or os.getenv("VERCEL_ENV")) or not os.access(BACKEND_DIR, os.W_OK)
SQLITE_PATH = (Path(tempfile.gettempdir()) / "lrac.db") if IS_VERCEL else (BACKEND_DIR / "lrac.db")
DEFAULT_SQLITE_URL = f"sqlite:///{SQLITE_PATH.as_posix()}"

# Unsupported query params injected by some managed Postgres/Prisma/Neon URLs
_UNSUPPORTED_PG_PARAMS = {"pgbouncer", "connection_limit", "pool_timeout", "schema", "supa", "channel_binding"}
_HAS_PSYCOPG3 = importlib.util.find_spec("psycopg") is not None


def _sanitize_database_url(raw_url: str) -> str:
    url = raw_url.strip()
    if url.startswith("postgres://"):
        url = url.replace("postgres://", "postgresql://", 1)
    elif url.startswith("postgres+"):
        url = "postgresql+" + url[len("postgres+"):]
    if url.startswith("postgresql://") and _HAS_PSYCOPG3:
        url = url.replace("postgresql://", "postgresql+psycopg://", 1)
    elif url.startswith("postgresql+psycopg://") and not _HAS_PSYCOPG3:
        url = url.replace("postgresql+psycopg://", "postgresql+psycopg2://", 1)
    if url.startswith("postgresql"):
        parsed = urlparse(url)
        if parsed.query:
            filtered = [
                (k, v)
                for k, v in parse_qsl(parsed.query, keep_blank_values=True)
                if k.lower() not in _UNSUPPORTED_PG_PARAMS
            ]
            url = urlunparse(parsed._replace(query=urlencode(filtered)))
    return url


# Database URL from environment or SQLite fallback (/tmp/lrac.db on Vercel, backend/lrac.db locally)
RAW_DATABASE_URL = (
    os.getenv("POSTGRES_URL")
    or os.getenv("DATABASE_URL")
    or os.getenv("POSTGRES_URL_NON_POOLING")
    or DEFAULT_SQLITE_URL
)
SQLALCHEMY_DATABASE_URL = _sanitize_database_url(RAW_DATABASE_URL)
IS_SQLITE = SQLALCHEMY_DATABASE_URL.startswith("sqlite")

connect_args = {"check_same_thread": False} if IS_SQLITE else {"connect_timeout": 10}

engine = create_engine(
    SQLALCHEMY_DATABASE_URL,
    connect_args=connect_args,
    pool_pre_ping=True,
)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

_db_initialized = False
_db_init_error: str | None = None


def init_db(raise_on_error: bool = True) -> None:
    """Ensure all schema tables exist and enable SQLite WAL mode when local."""
    global _db_initialized, _db_init_error
    if _db_initialized:
        return
    try:
        from app.models.schema import Base
        Base.metadata.create_all(bind=engine)
        if IS_SQLITE:
            with engine.connect() as conn:
                conn.execute(text("PRAGMA journal_mode=WAL;"))
                conn.commit()
        _db_initialized = True
        _db_init_error = None
    except Exception as exc:
        _db_init_error = f"{type(exc).__name__}: {exc}"
        if raise_on_error:
            raise


def get_db_init_error() -> str | None:
    return _db_init_error


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency — lazily ensures schema exists and yields a SQLAlchemy Session."""
    if not _db_initialized:
        try:
            init_db(raise_on_error=True)
        except Exception as exc:
            raise HTTPException(status_code=500, detail=f"Database initialization failed: {type(exc).__name__}: {exc}")
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
