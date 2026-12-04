import os
import tempfile
from pathlib import Path
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker, Session
from typing import Generator

IS_VERCEL = os.getenv("VERCEL") == "1"
BACKEND_DIR = Path(__file__).resolve().parent.parent
SQLITE_PATH = (Path(tempfile.gettempdir()) / "lrac.db") if IS_VERCEL else (BACKEND_DIR / "lrac.db")
DEFAULT_SQLITE_URL = f"sqlite:///{SQLITE_PATH.as_posix()}"

# Database URL from environment or SQLite fallback (/tmp/lrac.db on Vercel, backend/lrac.db locally)
# Vercel/Neon provides POSTGRES_URL or DATABASE_URL
SQLALCHEMY_DATABASE_URL = (
    os.getenv("POSTGRES_URL")
    or os.getenv("DATABASE_URL")
    or os.getenv("POSTGRES_URL_NON_POOLING")
    or DEFAULT_SQLITE_URL
)

# SQLAlchemy requires postgresql:// instead of postgres:// (which Vercel/Heroku often provide)
if SQLALCHEMY_DATABASE_URL.startswith("postgres://"):
    SQLALCHEMY_DATABASE_URL = SQLALCHEMY_DATABASE_URL.replace("postgres://", "postgresql://", 1)

IS_SQLITE = SQLALCHEMY_DATABASE_URL.startswith("sqlite")

# Adjust connect_args for SQLite (needed for multi-threading)
connect_args = {"check_same_thread": False} if IS_SQLITE else {}

engine = create_engine(
    SQLALCHEMY_DATABASE_URL,
    connect_args=connect_args,
    pool_pre_ping=True,
)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def init_db() -> None:
    """Ensure all schema tables exist and enable SQLite WAL mode when local."""
    from app.models.schema import Base
    Base.metadata.create_all(bind=engine)
    if IS_SQLITE:
        with engine.connect() as conn:
            conn.execute(text("PRAGMA journal_mode=WAL;"))
            conn.commit()


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency — returns a SQLAlchemy Session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
