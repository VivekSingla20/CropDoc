# CropDoc Farmer App + ML Integration (ready-to-copy)

This package contains the farmer-facing React app patched to call the actual CropDoc ML predictor through a FastAPI endpoint. It also includes a new backend router file. It does **not** overwrite the team's existing backend files.

## 1. Copy into your repository

Copy the `farmer-app` folder from this package into the CropDoc repository root, replacing your current `farmer-app` folder when prompted. The backend route file is under `backend/app/routes/farmer_prediction.py`; copy that file and the empty `__init__.py` into the matching backend path.

## 2. Connect the router in your existing FastAPI app

Find the file where your FastAPI `app = FastAPI(...)` is defined. Add these two lines (adjust import path only if your app package structure differs):

```python
from app.routes.farmer_prediction import router as farmer_prediction_router
app.include_router(farmer_prediction_router)
```

Do not replace your existing main.py/app.py. Add these lines alongside its existing routers.

## 3. Set your trained checkpoint path

In PowerShell, from the repository root, set the actual checkpoint file path (replace the placeholder):

```powershell
$env:CROPDOC_CHECKPOINT="C:\full\path\to\your\trained\checkpoint.pth"
```

The predictor loads this checkpoint when the first prediction is requested. Ensure the checkpoint file exists and is the model your project trained/exported.

## 4. Backend dependencies

Activate your backend environment and ensure the backend requirements include the project's ML dependencies plus `python-multipart` (required for uploaded files). Install if missing:

```powershell
pip install python-multipart
```

## 5. Run the backend

From the repository root (use your project's existing FastAPI run command), commonly:

```powershell
cd backend
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

If your entrypoint is not `app.main:app`, use the existing correct entrypoint. Check `http://localhost:8000/docs` for `POST /farmer/predict`.

## 6. Run the farmer app

```powershell
cd farmer-app
npm install
npm run dev
```

The app calls `http://localhost:8000/farmer/predict` by default. For a different backend address, create `farmer-app/.env` with:

```env
VITE_CROPDOC_API_URL=http://localhost:8000
```

## 7. Mobile testing

If the app/backend are on your laptop but the phone is on the same Wi-Fi, `localhost` on the phone points to the phone itself. Set the frontend API URL to your laptop's LAN IP (for example `http://192.168.x.x:8000`), run Vite with `npm run dev -- --host 0.0.0.0`, and run backend with `--host 0.0.0.0`. You may need to allow these ports through Windows Firewall and configure FastAPI CORS for the Vite LAN origin.

## Notes

- The demo random predictor is no longer used in the Detect page.
- The app displays the ML result, model confidence, Top predictions, Grad-CAM image, and model warnings when returned.
- Existing treatment text is educational and may not cover every class returned by the model; unknown classes fall back to the app's existing Early Blight guidance. Verify all disease mappings before using this as agronomic advice.
- The app and backend integration are packaged, but a full run/build was not verified in this environment because the original repository's backend entrypoint, checkpoint file, and local dependencies are not available here.
