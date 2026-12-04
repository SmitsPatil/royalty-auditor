from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.db import get_db
from app.services.nlq_service import NLQService, get_gemini_api_key

router = APIRouter(prefix="/ai", tags=["AI Intelligence"])
nlq_service = NLQService()


class NLQRequest(BaseModel):
    question: str


@router.get("/status")
async def get_ai_status():
    has_key = bool(get_gemini_api_key())
    return {
        "nlq_ready": True,
        "gemini_configured": has_key,
        "engine": "gemini+sql" if has_key else "sql-engine",
    }


@router.post("/nlq")
async def query_natural_language(payload: NLQRequest, db: Session = Depends(get_db)):
    try:
        return await nlq_service.answer_question(payload.question, db)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
