import csv
import io
import uuid
from sqlalchemy.orm import Session
from app.models.schema import Log, Contract
from app.helpers import utc_now_iso, safe_int


class LogService:

    async def upload_logs_csv(self, csv_content: str, db: Session):
        f = io.StringIO(csv_content)
        reader = csv.DictReader(f)

        # Map active content_id -> contract_id for logs that omit contract_id
        content_to_contract = {
            c.content_id: c.contract_id
            for c in db.query(Contract).filter(Contract.is_deleted == 0).all()
            if c.content_id
        }

        count = 0
        for row in reader:
            content_id = (row.get("content_id") or "").strip() or None
            contract_id = (row.get("contract_id") or "").strip() or content_to_contract.get(content_id)
            play_id = (row.get("play_id") or "").strip() or f"P_{uuid.uuid4().hex[:10]}"

            log_obj = Log(
                play_id=play_id,
                content_id=content_id,
                contract_id=contract_id,
                timestamp=(row.get("timestamp") or "").strip() or utc_now_iso(),
                country=(row.get("country") or "Unknown").strip(),
                plays=safe_int(row.get("plays")),
                user_type=(row.get("user_type") or "Standard").strip(),
                device=(row.get("device") or "Unknown").strip(),
            )
            db.merge(log_obj)
            count += 1

        if count:
            db.commit()

        return {"status": "success", "count": count}

    def get_logs_by_contract(self, db: Session, contract_id: str):
        return db.query(Log).filter(Log.contract_id == contract_id).all()
