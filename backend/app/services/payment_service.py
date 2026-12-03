import csv
import io
import uuid
from sqlalchemy.orm import Session
from app.models.schema import Payment
from app.helpers import utc_now_iso, safe_float


class PaymentService:

    async def upload_payments_csv(self, csv_content: str, db: Session):
        f = io.StringIO(csv_content)
        reader = csv.DictReader(f)

        count = 0
        for row in reader:
            payment_id = (row.get("payment_id") or "").strip() or f"PAY_{uuid.uuid4().hex[:10]}"
            payment_obj = Payment(
                payment_id=payment_id,
                content_id=(row.get("content_id") or "").strip() or None,
                contract_id=(row.get("contract_id") or "").strip() or None,
                amount_paid=safe_float(row.get("amount_paid")),
                payment_date=(row.get("payment_date") or "").strip() or utc_now_iso()[:10],
            )
            db.merge(payment_obj)
            count += 1

        if count:
            db.commit()

        return {"status": "success", "count": count}

    def get_payments_by_contract(self, db: Session, contract_id: str):
        return db.query(Payment).filter(Payment.contract_id == contract_id).all()

    def get_payments_by_content(self, db: Session, content_id: str):
        return db.query(Payment).filter(Payment.content_id == content_id).all()
