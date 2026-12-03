from fastapi import APIRouter, Depends, HTTPException, File, UploadFile
from sqlalchemy.orm import Session
from sqlalchemy import or_
from app.models.schema import Contract, ContractVersion, AuditResult
from app.db import get_db
from app.helpers import utc_now_iso
from app.services.contract_service import ContractService
from app.services.audit_service import AuditService
from pydantic import BaseModel
from typing import Optional
from datetime import datetime, timedelta, timezone
import json

router = APIRouter(prefix="/contracts", tags=["Contracts"])
contract_service = ContractService()
audit_service = AuditService()

class ContractUpdateParams(BaseModel):
    content_id: Optional[str] = None
    studio: Optional[str] = None
    royalty_rate: Optional[float] = None
    rate_per_play: Optional[float] = None
    tier_rate: Optional[float] = None
    tier_threshold: Optional[int] = None
    territory: Optional[str] = None
    start_date: Optional[str] = None
    end_date: Optional[str] = None

class ContractCreateBatch(BaseModel):
    contracts: list[dict]

@router.post("/upload")
async def upload_contracts(file: UploadFile = File(...), db: Session = Depends(get_db)):
    """Raw CSV upload (Existing dataset logic)."""
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Only CSV files allowed")
    content = await file.read()
    try:
        return await contract_service.upload_contracts_csv(content.decode("utf-8-sig"), db)
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Failed to parse contracts CSV: {e}")

@router.post("/upload-batch")
async def upload_contracts_batch(payload: ContractCreateBatch, db: Session = Depends(get_db)):
    """JSON batch upload for frontend-validated contracts."""
    return await contract_service.upload_contracts_json(payload.contracts, db)

@router.get("")
async def get_contracts(q: str = None, skip: int = 0, limit: int = 100, db: Session = Depends(get_db)):
    """Return contracts stored in SQLite with pagination and search."""
    try:
        query = db.query(Contract).filter(Contract.is_deleted == 0)
        if q:
            query = query.filter(
                or_(
                    Contract.contract_id.ilike(f"%{q}%"),
                    Contract.content_id.ilike(f"%{q}%"),
                    Contract.studio.ilike(f"%{q}%")
                )
            )
        total = query.count()
        rows = query.offset(skip).limit(limit).all()
        return {
            "total": total,
            "data": [
                {
                    "contract_id":    r.contract_id,
                    "content_id":     r.content_id,
                    "studio":         r.studio,
                    "royalty_rate":   r.royalty_rate,
                    "rate_per_play":  r.rate_per_play,
                    "tier_rate":      r.tier_rate,
                    "tier_threshold": r.tier_threshold,
                    "territory":      r.territory,
                    "start_date":     r.start_date,
                    "end_date":       r.end_date,
                }
                for r in rows
            ]
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.get("/removed")
async def get_removed_contracts(db: Session = Depends(get_db)):
    """Lazy clean up on fetch, then return remaining deleted contracts."""
    now_str = utc_now_iso()
    expired_rows = db.query(Contract).filter(Contract.is_deleted == 1, Contract.auto_expunge_at < now_str).all()
    for r in expired_rows:
        db.delete(r)
    if expired_rows:
        db.commit()

    rows = db.query(Contract).filter(Contract.is_deleted == 1).order_by(Contract.deleted_at.desc()).all()
    return [{
        "contract_id": r.contract_id, 
        "content_id": r.content_id, 
        "deleted_at": r.deleted_at, 
        "auto_expunge_at": r.auto_expunge_at, 
        "studio": r.studio
    } for r in rows]

@router.put("/{contract_id}")
async def update_contract(contract_id: str, updates: ContractUpdateParams, db: Session = Depends(get_db)):
    contract = db.query(Contract).filter(Contract.contract_id == contract_id, Contract.is_deleted == 0).first()
    if not contract:
        raise HTTPException(404, "Contract not found")
    
    old_data = {
        "content_id": contract.content_id, "studio": contract.studio,
        "royalty_rate": contract.royalty_rate,
        "rate_per_play": contract.rate_per_play, "tier_rate": contract.tier_rate,
        "tier_threshold": contract.tier_threshold, "territory": contract.territory,
        "start_date": contract.start_date, "end_date": contract.end_date
    }
    cv = ContractVersion(contract_id=contract_id, modified_at=utc_now_iso(), previous_data=json.dumps(old_data))
    db.add(cv)

    update_dict = updates.model_dump(exclude_unset=True) if hasattr(updates, "model_dump") else updates.dict(exclude_unset=True)
    for k, v in update_dict.items():
        if v is not None:
            setattr(contract, k, v)
        
    db.commit()
    await audit_service.run_audit(db, filters={"contract_id": contract_id})
    return {"status": "success"}

@router.delete("/{contract_id}")
async def remove_contract(contract_id: str, retention_days: int = 30, db: Session = Depends(get_db)):
    contract = db.query(Contract).filter(Contract.contract_id == contract_id).first()
    if not contract: raise HTTPException(404, "Contract not found")
    
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    contract.is_deleted = 1
    contract.deleted_at = now.isoformat()
    contract.auto_expunge_at = (now + timedelta(days=retention_days)).isoformat()
    db.query(AuditResult).filter(AuditResult.contract_id == contract_id).delete(synchronize_session=False)
    db.commit()
    
    return {"status": "removed"}

@router.post("/{contract_id}/restore")
async def restore_contract(contract_id: str, db: Session = Depends(get_db)):
    contract = db.query(Contract).filter(Contract.contract_id == contract_id).first()
    if not contract: raise HTTPException(404, "Contract not found")
    
    contract.is_deleted = 0
    contract.deleted_at = None
    contract.auto_expunge_at = None
    db.commit()
    
    await audit_service.run_audit(db, filters={"contract_id": contract_id})
    return {"status": "restored"}
