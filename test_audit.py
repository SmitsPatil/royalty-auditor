import asyncio
import os
import sys

# Ensure backend directory is on sys.path so `app.*` imports resolve cleanly
BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "backend"))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app.db import SessionLocal, init_db
from app.models.schema import AuditResult, Contract
from app.services.audit_service import AuditService


async def main():
    init_db()
    db = SessionLocal()
    try:
        svc = AuditService()

        count = db.query(Contract).filter(Contract.is_deleted == 0).count()
        print(f"Contracts in DB: {count}")

        if count == 0:
            print("No contracts found. Skipping full audit run (seed DB first via backend/reset_dataset.py).")
            return

        print("Running audit across active contracts...")
        result = await svc.run_audit(db)
        print(f"Audit summary: {result['summary']}")

        res_count = db.query(AuditResult).count()
        print(f"Audit Results in DB: {res_count}")
    finally:
        db.close()


if __name__ == "__main__":
    asyncio.run(main())
