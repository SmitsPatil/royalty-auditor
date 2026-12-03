from datetime import datetime, timezone
from sqlalchemy import func
from sqlalchemy.orm import Session
from app.models.schema import AuditResult, Contract


def utc_now_iso() -> str:
    """Return a naive UTC ISO-8601 timestamp string for SQLite/Postgres parity."""
    return datetime.now(timezone.utc).replace(tzinfo=None).isoformat()


def safe_float(val, default: float = 0.0) -> float:
    """Convert CSV/JSON values to float safely when blank or None."""
    if val is None or val == "":
        return default
    return float(val)


def safe_int(val, default: int = 0) -> int:
    """Convert CSV/JSON values to int safely when blank or None."""
    if val is None or val == "":
        return default
    return int(float(val))


def latest_active_audit_query(db: Session, category: str | None = None):
    """Return an AuditResult query restricted to latest result per active contract."""
    latest_ids_sub = (
        db.query(
            AuditResult.contract_id,
            func.max(AuditResult.id).label("latest_id"),
        )
        .group_by(AuditResult.contract_id)
        .subquery()
    )
    query = (
        db.query(AuditResult)
        .join(latest_ids_sub, AuditResult.id == latest_ids_sub.c.latest_id)
        .join(Contract, AuditResult.contract_id == Contract.contract_id)
        .filter(Contract.is_deleted == 0)
    )
    if category:
        query = query.filter(AuditResult.content_id.ilike(f"{category}%"))
    return query
