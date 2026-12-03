import os
from pathlib import Path
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker, Session
from typing import Generator

BACKEND_DIR = Path(__file__).resolve().parent.parent
DEFAULT_SQLITE_URL = f"sqlite:///{(BACKEND_DIR / 'lrac.db').as_posix()}"

# Database URL from environment or local SQLite fallback in backend/lrac.db
# Vercel provides POSTGRES_URL, others often use DATABASE_URL
SQLALCHEMY_DATABASE_URL = (
    os.getenv("POSTGRES_URL")
    or os.getenv("DATABASE_URL")
    or DEFAULT_SQLITE_URL
)

# SQLAlchemy requires postgresql:// instead of postgres:// (which Vercel/Heroku often provide)
if SQLALCHEMY_DATABASE_URL.startswith("postgres://"):
    SQLALCHEMY_DATABASE_URL = SQLALCHEMY_DATABASE_URL.replace("postgres://", "postgresql://", 1)

IS_SQLITE = SQLALCHEMY_DATABASE_URL.startswith("sqlite")

# Adjust connect_args for SQLite (needed for multi-threading)
connect_args = {"check_same_thread": False} if IS_SQLITE else {}

engine = create_engine(
    SQLALCHEMY_DATABASE_URL, connect_args=connect_args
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
