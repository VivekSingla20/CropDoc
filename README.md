# CropDoc – Smart Crop Disease Detection & Treatment Recommendation

Take a photo of a sick leaf and get the disease name, how serious it is, what to spray, and whether the
coming weather will spread it.

7th-semester Minor Project · CSE Department · UIET, Panjab University, Chandigarh
Team: Swati (UE233104), Shivam (UE233093), Vivek (UE233115)

Full description of the project: [docs/PROJECT_OVERVIEW.md](docs/PROJECT_OVERVIEW.md)

| Folder | Contents |
|---|---|
| `frontend/` | Website – React, Vite, Tailwind CSS |
| `backend/` | Server – FastAPI, MongoDB, treatment knowledge base, weather risk, PDF/CSV reports |
| `ml/` | Python package `cropdoc` – training, prediction, Grad-CAM heat map, severity |
| `docs/` | Project overview |

## What you need

- **Python 3.13** (3.11 and 3.12 also work). Very new Python versions may not have PyTorch builds yet.
- **Node.js 18 or newer** (with npm)
- **Git**
- **MongoDB Community Server** – optional. Without it the app keeps data in memory, and the data is lost
  when the server stops.

## Setup on a new laptop

The commands are for Windows PowerShell. Differences for macOS/Linux are shown in the comments.

**1. Download the code**

```powershell
git clone https://github.com/VivekSingla20/CropDoc.git
cd CropDoc
```

**2. Python environment (server and AI)**

```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1          # macOS/Linux: source .venv/bin/activate
python -m pip install --upgrade pip
pip install torch torchvision --index-url https://download.pytorch.org/whl/cpu
pip install -r ml/requirements.txt -r backend/requirements.txt
pip install -e ml
```

- If PowerShell refuses to run `Activate.ps1`, run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once.
- The `torch` line installs the CPU-only build, which is all the app needs. To train on an NVIDIA graphics
  card, use the install command from https://pytorch.org/get-started/locally/ instead.

**3. Website**

```powershell
cd frontend
npm ci
npm run build
cd ..
```

**4. Settings (optional – the app runs without this step)**

```powershell
Copy-Item backend\.env.example backend\.env      # macOS/Linux: cp backend/.env.example backend/.env
```

Then edit `backend/.env`:

- `OPENWEATHER_API_KEY` – free key from https://openweathermap.org/api. Weather and spread risk need it.
- `SECRET_KEY` – a long random string, for example from
  `python -c "import secrets; print(secrets.token_urlsafe(48))"`.
- `MONGODB_URI` / `MONGODB_DB` – only if MongoDB is not at `mongodb://localhost:27017`.

**5. Start the app**

```powershell
cd backend
python -m uvicorn app.main:app --port 8000
```

Open http://localhost:8000 (API documentation: http://localhost:8000/docs). Every laptop starts with an
empty database, so register a new account to save scans.

For live editing of the website, keep the server running, run `npm run dev` in `frontend/` in a second
terminal, and open http://localhost:5173.

**6. Run the tests**

```powershell
cd backend
python -m pytest
cd ..\ml
python -m pytest
```

## The detection model

Only the small **demo model** is committed (`ml/runs/demo/best.pt` – 8 classes, trained on
computer-drawn leaves). It is suitable for the sample pictures in `ml/data/demo/test/<class>/`,
not for real leaf photos.

To train a 38-class model on CPU, download PlantVillage (about 3 GB, not in the repository).
Skip the clone and sparse-checkout steps if you already have `data\plantvillage_raw\raw\color`.
The quick recipe caps training at 140 images per class to shorten the run. Validation and test
are not capped, and photos linked by the dataset's leaf map stay in the same split.

```powershell
cd ml
git clone --depth 1 --filter=blob:none --sparse https://github.com/spMohanty/PlantVillage-Dataset.git data\plantvillage_raw
git -C data\plantvillage_raw sparse-checkout set raw/color
python scripts\prepare_dataset.py --source data\plantvillage_raw\raw\color --output data\PlantVillage_quick --leaf-map data\plantvillage_raw\leaf-map.json --max-train-per-class 140 --link
python -m cropdoc.train --config configs\efficientnet_b0_cpu_quick.yaml
```

Prepare the dataset only once per output directory. For higher accuracy, train on all training
images (about 1.5 hours on the tested Ryzen 7 5700U, including evaluation):

```powershell
python scripts\prepare_dataset.py --source data\plantvillage_raw\raw\color --output data\PlantVillage_full --leaf-map data\plantvillage_raw\leaf-map.json --link
python -m cropdoc.train --config configs\efficientnet_b0_cpu.yaml --data-root data/PlantVillage_full --image-size 128 --epochs 4
```

Both commands use the same seed, so their validation and test splits are identical and the scores
can be compared directly. Use `configs\efficientnet_b0.yaml` for the full NVIDIA GPU schedule.

The full-data run in this repository trained on 37,905 images and scored **99.18% accuracy,
99.96% top-3 accuracy, and 98.83% macro-F1** on its 8,137-image held-out test set. The trainer
saves `best.pt` and held-out scores in `metrics.json` under `ml/runs/efficientnet_b0/`.
Restart the backend to load it. If `backend\.env` pins `MODEL_CHECKPOINT` to the demo, remove
that override or set it to `..\ml\runs\efficientnet_b0\best.pt`. Check `/api/model` for 38 classes
and the expected checkpoint path.

PlantVillage consists of controlled photographs. Its held-out scores do not establish accuracy on
field photos. Check performance on representative field images before relying on predictions.
Training outputs stay local unless you explicitly add them to Git.

## Not included in this repository

- `backend/.env` – private settings; create it from `backend/.env.example`.
- The PlantVillage dataset – see above.
- Uploaded leaf photos and database contents. The demo account mentioned in the project overview exists
  only on the original laptop.
- `reference repo/` – an outside project that was used only as a guide.

## Innovation features

Five features turn CropDoc from a photo classifier into a crop-health system that a single-photo
app (Google Lens, a chatbot) cannot copy, because each one needs either many farmers, repeat
visits, statistics about the model itself, or the farmer's own field data.

| Feature | Where | What it does |
|---|---|---|
| **Trustworthy AI (conformal prediction)** | Detect result, "How sure is the model?" | Instead of a bare score, the model returns a *prediction set* that contains the true disease with a guaranteed probability (split-conformal prediction, calibrated on held-out photos; the level, e.g. 99 %, is picked automatically from the model's accuracy). One item means confident, several mean "one of these", *Lower certainty* means no disease clears the bar so the best guess is shown for confirmation, and an energy-score out-of-distribution flag means "not a disease I know" and the treatment plan is withheld (on screen and in the PDF report). |
| **Active learning loop** | Dashboard, "Help the model learn" | Uncertain scans are queued for the farmer to confirm or correct, most uncertain first. Maintainers listed in `ADMIN_EMAILS` can download the labelled photos (`/api/learning/export.zip`) to retrain. |
| **Treatment tracking** | Fields page | File repeat scans of a field and log each spray. CropDoc compares the damaged leaf area before and after the spray and says *Improving / Contained / Not working / Too early*, suggests products with a different active ingredient when a spray fails, and the next rescan date. **Remind me** puts that date in the phone's calendar (`.ics` file). |
| **Community outbreak early warning** | Outbreaks page and every Detect result | Confident, geotagged diagnoses from all farmers are clustered (5 km). Two or more farms reporting the same disease form an outbreak on the map; "Check my farm" scores nearby pressure (distance, recency, severity) blended with the local weather risk. Every located diagnosis also shows whether other farms within 25 km reported the same disease in the last 14 days, with a one-tap **Warn neighbours on WhatsApp** message. Positions are rounded to ~2 km and a farmer's own scans never count in their own alerts. |
| **Spray calculator** | Below every treatment plan | Grams/ml per knapsack tank and for the whole field (acre, hectare or kanal), the spray calendar, total cost, an "is it worth spraying?" benefit-cost verdict, and a harvest-safety lock that swaps or drops any round that would break a product's pre-harvest interval. **Add to my calendar** downloads every round (with the mix per tank) and a rescan reminder as an `.ics` file. |

### Chatbot (English / Hindi / Punjabi)

A floating **CropDoc Assistant** appears on the Detect result, saved scan, Disease Library, Fields, Outbreaks,
Weather and Dashboard pages (not on sign-in, profile or the history list). It answers in the language chosen in
the chat header (EN / हिं / ਪੰ), understands Hinglish crop names (*tamatar*, *makka*), and has voice input and
read-aloud where the browser supports it.

- **Grounded, not free-form.** It only uses `treatments.json` plus the signed-in farmer's own scan or field, so
  doses and waiting periods come from the knowledge base. It will not give treatment for a photo the trust layer
  marked *not recognised* or *uncertain*, and never diagnoses from symptoms typed in words.
- **Works without a key.** With no `ANTHROPIC_API_KEY` it answers straight from the knowledge base
  (headings are translated; product names and advice text stay in English). Set the key in `backend/.env` to get
  natural answers fully in Hindi or Punjabi (`CHAT_MODEL` defaults to `claude-haiku-5-5`). If the API is down it
  falls back to knowledge-base mode automatically.
- API: `POST /api/chat`, `GET /api/chat/status`. Rate-limited per user/IP (`CHAT_RATE_LIMIT_PER_MINUTE`).
- Code: `backend/app/services/chat.py`, `backend/app/routers/chat.py`, `frontend/src/components/ChatWidget.jsx`,
  tests in `backend/tests/test_chat.py`.

### Calibrate the model (once per trained model)

```powershell
cd ml
python -m cropdoc.calibrate --checkpoint runs\efficientnet_b0\best.pt
```

This writes `calibration.json` next to `best.pt` (a few minutes on CPU; add `--max-per-class 60`
for a quicker run on a subset). Re-run it after every retraining. Restart the backend. Without the file the app
still works and labels its uncertainty as "uncalibrated".

The outbreak map loads its background tiles from OpenStreetMap, so it needs an internet connection
in the browser.
