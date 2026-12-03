import csv
import io
from datetime import datetime, timezone
from sqlalchemy.orm import Session
from app.models.schema import Contract
from app.helpers import safe_float, safe_int


class ContractService:

    async def upload_contracts_csv(self, csv_content: str, db: Session):
        f = io.StringIO(csv_content)
        reader = csv.DictReader(f)
        today = datetime.now(timezone.utc).strftime("%Y-%m-%d")

        count = 0
        for row in reader:
            contract_id = (row.get("contract_id") or "").strip()
            if not contract_id:
                continue

            contract_data = {
                "contract_id": contract_id,
                "content_id": (row.get("content_id") or "CID-UNKNOWN").strip(),
                "studio": (row.get("studio") or "Unknown").strip(),
                "royalty_rate": safe_float(row.get("royalty_rate")),
                "rate_per_play": safe_float(row.get("rate_per_play")),
                "tier_rate": safe_float(row.get("tier_rate")),
                "tier_threshold": safe_int(row.get("tier_threshold")),
                "territory": (row.get("territory") or "Global").strip(),
                "start_date": (row.get("start_date") or today).strip(),
                "end_date": (row.get("end_date") or "2099-12-31").strip(),
                "is_deleted": 0,
                "deleted_at": None,
                "auto_expunge_at": None,
            }
            db.merge(Contract(**contract_data))
            count += 1

        db.commit()
        return {"status": "success", "count": count}

    async def upload_contracts_json(self, contracts_data: list[dict], db: Session):
        """Processes cleaned data once confirmed in frontend preview."""
        today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        count = 0
        for row in contracts_data:
            contract_id = str(row.get("contract_id") or "").strip()
            if not contract_id:
                continue

            contract_row = {
                "contract_id": contract_id,
                "content_id": str(row.get("content_id") or "CID-UNKNOWN").strip(),
                "studio": str(row.get("studio") or "Unknown").strip(),
                "royalty_rate": safe_float(row.get("royalty_rate")),
                "rate_per_play": safe_float(row.get("rate_per_play")),
                "tier_rate": safe_float(row.get("tier_rate")),
                "tier_threshold": safe_int(row.get("tier_threshold")),
                "territory": str(row.get("territory") or "Global").strip(),
                "start_date": str(row.get("start_date") or today).strip(),
                "end_date": str(row.get("end_date") or "2099-12-31").strip(),
                "is_deleted": 0,
                "deleted_at": None,
                "auto_expunge_at": None,
            }
            db.merge(Contract(**contract_row))
            count += 1

        db.commit()
        return {"status": "success", "count": count}

    def get_all_active_contracts(self, db: Session):
        return db.query(Contract).filter(Contract.is_deleted == 0).all()

    def get_contract_by_content_id(self, db: Session, content_id: str):
        return db.query(Contract).filter(
            Contract.content_id == content_id, 
            Contract.is_deleted == 0
        ).first()
