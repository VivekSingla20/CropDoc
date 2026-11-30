"""FastAPI application entry point.

Run it with:

    cd backend
    uvicorn app.main:app --reload --port 8000

Interactive API docs: http://localhost:8000/docs

After ``npm run build`` in ``frontend/``, the same server also serves the React
app at http://localhost:8000 (see ``mount_frontend``).
"""

from __future__ import annotations

import logging
import time
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from .core.config import settings
from .db.mongo import database 
from .routers import auth, chat, dashboard, health, learning, outbreaks, plots, predict, spray, treatments, weather
from .routes.farmer_prediction import router as farmer_prediction_router
from .routers.history import feedback_router, router as history_router
from .services.inference import model_manager
from .services.knowledge import get_knowledge_base
from .services.inference import model_manager
from .services.knowledge import get_knowledge_base

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)-7s | %(name)s | %(message)s",
    datefmt="%H:%M:%S",
)
logger = logging.getLogger("cropdoc")
# DEBUG applies to this app's own "cropdoc.*" loggers only; pymongo at DEBUG logs every command.
logger.setLevel(logging.DEBUG if settings.debug else logging.INFO)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Start-up and shut-down: database, knowledge base, model."""
    logger.info("Starting %s v%s (%s)", settings.app_name, settings.app_version, settings.environment)

    if settings.is_production and settings.secret_key.startswith("change-me"):
        raise RuntimeError(
            "SECRET_KEY is still the default value. Set a long random SECRET_KEY before "
            "running in production."
        )

    await database.connect()

    try:
        knowledge = get_knowledge_base()
        logger.info("Knowledge base: %d diseases across %d crops", len(knowledge.diseases), len(knowledge.crops()))
    except FileNotFoundError:
        logger.exception("Treatment knowledge base could not be loaded")

    Path(settings.upload_dir).mkdir(parents=True, exist_ok=True)

    # Model loading is blocking (torch import + weights); never fatal.
    model_manager.load()
    if not model_manager.is_ready:
        logger.warning("API is running WITHOUT a detection model. /api/predict will return 503.")

    yield

    model_manager.unload()
    await database.close()
    logger.info("Shutdown complete.")


app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    description=(
        "AI-powered crop disease detection, severity estimation, treatment recommendation "
        "and weather-based spread prediction.\n\n"
        "Built for the 7th-semester minor project, CSE, UIET, Panjab University."
    ),
    lifespan=lifespan,
    docs_url="/docs",
    redoc_url="/redoc",
    openapi_url="/openapi.json",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def add_timing_header(request: Request, call_next):
    """Surface server-side latency - handy when demonstrating inference speed."""
    started = time.perf_counter()
    response = await call_next(request)
    response.headers["X-Process-Time-Ms"] = f"{(time.perf_counter() - started) * 1000:.1f}"
    return response


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    """Return validation problems in a shape the React form code can display."""
    errors = [
        {
            "field": ".".join(str(part) for part in error.get("loc", []) if part not in ("body", "query")),
            "message": error.get("msg", "Invalid value"),
        }
        for error in exc.errors()
    ]
    return JSONResponse(
        status_code=422,
        content={"detail": "Please check the highlighted fields.", "errors": errors},
    )


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    """Log the stack trace but never leak internals to the client."""
    logger.exception("Unhandled error on %s %s", request.method, request.url.path)
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={"detail": "An unexpected server error occurred. Please try again."},
    )


# -- routes --------------------------------------------------------------------------------
prefix = settings.api_prefix
app.include_router(health.router, prefix=prefix)
app.include_router(auth.router, prefix=prefix)
app.include_router(predict.router, prefix=prefix)
app.include_router(weather.router, prefix=prefix)
app.include_router(history_router, prefix=prefix)
app.include_router(feedback_router, prefix=prefix)
app.include_router(dashboard.router, prefix=prefix)
app.include_router(treatments.router, prefix=prefix)
app.include_router(plots.router, prefix=prefix)
app.include_router(plots.assign_router, prefix=prefix)
app.include_router(outbreaks.router, prefix=prefix)
app.include_router(spray.router, prefix=prefix)
app.include_router(learning.router, prefix=prefix)
app.include_router(farmer_prediction_router, prefix=prefix)
app.include_router(chat.router, prefix=prefix)


@app.get(prefix, tags=["system"], summary="API index")
async def api_index() -> dict:
    return {
        "app": settings.app_name,
        "version": settings.app_version,
        "docs": "/docs",
        "health": f"{prefix}/health",
        "endpoints": {
            "detect": f"POST {prefix}/predict",
            "detect_batch": f"POST {prefix}/predict/batch",
            "classes": f"GET {prefix}/predict/classes",
            "model": f"GET {prefix}/model",
            "treatments": f"GET {prefix}/treatments",
            "weather": f"GET {prefix}/weather",
            "spread_risk": f"GET {prefix}/weather/risk",
            "history": f"GET {prefix}/history",
            "dashboard": f"GET {prefix}/dashboard",
            "feedback": f"POST {prefix}/feedback",
            "fields": f"GET {prefix}/plots",
            "outbreak_map": f"GET {prefix}/outbreaks/map",
            "outbreak_alerts": f"GET {prefix}/outbreaks/alerts",
            "spray_plan": f"POST {prefix}/spray/plan",
            "review_queue": f"GET {prefix}/learning/review-queue",
            "chatbot": f"POST {prefix}/chat",
            "register": f"POST {prefix}/auth/register",
            "login": f"POST {prefix}/auth/login",
        },
    }


def mount_frontend(application: FastAPI, dist_dir: str | Path) -> bool:
    """Serve the built single-page app; unknown non-API paths fall back to index.html.

    Must run after every API router is included, because the catch-all route
    would otherwise shadow them.
    """
    dist = Path(dist_dir).resolve()
    index = dist / "index.html"
    if not index.is_file():
        return False

    if (dist / "assets").is_dir():
        application.mount("/assets", StaticFiles(directory=dist / "assets"), name="frontend-assets")

    api_root = settings.api_prefix.strip("/")

    @application.get("/{full_path:path}", include_in_schema=False)
    async def single_page_app(full_path: str):
        if api_root and (full_path == api_root or full_path.startswith(f"{api_root}/")):
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not found.")
        candidate = (dist / full_path).resolve()
        if full_path and candidate.is_relative_to(dist) and candidate.is_file():
            return FileResponse(candidate)
        # Client-side routes (/history, /treatments/...) are resolved by React Router.
        return FileResponse(index, headers={"Cache-Control": "no-cache"})

    logger.info("Serving the frontend build from %s", dist)
    return True


if not (settings.serve_frontend and mount_frontend(app, settings.frontend_dist_dir)):
    app.add_api_route("/", api_index, methods=["GET"], tags=["system"], summary="API index")
