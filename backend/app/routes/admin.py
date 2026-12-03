import logging
from pathlib import Path
import sys
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from app.db import get_db

BACKEND_DIR = str(Path(__file__).resolve().parent.parent.parent)
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from reset_dataset import perform_dataset_reset

router = APIRouter(prefix="/admin", tags=["Admin"])

@router.post("/reset-dataset")
async def reset_dataset(db: Session = Depends(get_db)):
    """
    DANGEROUS: Deletes all existing data and resets to 1000/5000/13000 baseline.
    Used for production calibration.
    """
    try:
        logging.info("Starting production dataset reset...")
        result = await perform_dataset_reset(db)
        return {
            "message": "Dataset Reset Successfully",
            "stats": result
        }
    except Exception as e:
        logging.error(f"Failed to reset dataset: {e}")
        raise HTTPException(status_code=500, detail=str(e))
