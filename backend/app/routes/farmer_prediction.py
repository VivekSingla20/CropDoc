from pathlib import Path
import os
import sys
from fastapi import APIRouter, File, HTTPException, UploadFile

router = APIRouter(prefix="/farmer", tags=["Farmer ML Prediction"])

# Resolve repository root from backend/app/routes/farmer_prediction.py
REPO_ROOT = Path(__file__).resolve().parents[3]
ML_DIR = REPO_ROOT / "ml"
if str(ML_DIR) not in sys.path:
    sys.path.insert(0, str(ML_DIR))

from cropdoc.predict import DiseasePredictor  # noqa: E402

CHECKPOINT = os.getenv("CROPDOC_CHECKPOINT")
predictor = None

def get_predictor():
    global predictor
    if predictor is None:
        if not CHECKPOINT:
            raise RuntimeError("Set CROPDOC_CHECKPOINT to your trained model checkpoint file.")
        predictor = DiseasePredictor(CHECKPOINT, device="auto", confidence_threshold=0.55, enable_tta=False)
    return predictor

@router.post("/predict")
async def predict_disease(file: UploadFile = File(...)):
    if not file.content_type or not file.content_type.startswith("image/"):
        raise HTTPException(status_code=400, detail="Please upload a valid image file.")
    try:
        payload = await file.read()
        if not payload:
            raise HTTPException(status_code=400, detail="Uploaded image is empty.")
        result = get_predictor().predict(payload, top_k=3, with_severity=True, with_gradcam=True, with_severity_overlay=True)
        return result.to_dict()
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Prediction failed: {exc}")
