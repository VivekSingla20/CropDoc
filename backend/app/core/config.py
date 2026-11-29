"""Application settings, loaded from environment variables / .env."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Annotated, List

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]
PROJECT_ROOT = BACKEND_DIR.parent

#: Comma-separated in the environment. ``NoDecode`` stops pydantic-settings from
#: requiring JSON before ``_split_csv`` sees the raw string.
CsvList = Annotated[List[str], NoDecode]


def _anchor(path: str) -> str:
    """Resolve a relative path against backend/ rather than the launch directory."""
    if not path:
        return path
    candidate = Path(path).expanduser()
    return str(candidate if candidate.is_absolute() else (BACKEND_DIR / candidate).resolve())


class Settings(BaseSettings):
    """Every tunable knob in one place.

    Values come from (in order of precedence): environment variables, the
    ``.env`` file at the backend root, then these defaults.
    """

    model_config = SettingsConfigDict(
        env_file=str(BACKEND_DIR / ".env"),
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    # -- application -------------------------------------------------------------------
    app_name: str = "Smart Crop Disease Detection & Treatment Recommendation"
    app_version: str = "1.0.0"
    environment: str = "development"
    debug: bool = True
    api_prefix: str = "/api"

    # -- CORS --------------------------------------------------------------------------
    cors_origins: CsvList = Field(
        default=[
            "http://localhost:5173",
            "http://localhost:3000",
            "http://127.0.0.1:5173",
        ]
    )

    # -- security ----------------------------------------------------------------------
    #: MUST be overridden in production - the app refuses to start with the
    #: default value when environment == "production".
    secret_key: str = "change-me-in-production-use-a-long-random-string"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 60 * 24 * 7  # 7 days

    # -- database ----------------------------------------------------------------------
    mongodb_uri: str = "mongodb://localhost:27017"
    mongodb_db: str = "cropdoc"
    mongodb_timeout_ms: int = 3000
    #: When Mongo is unreachable, fall back to an in-process store so the demo
    #: still runs. Set to False to make a missing database a hard failure.
    allow_memory_fallback: bool = True

    # -- model -------------------------------------------------------------------------
    model_checkpoint: str = str(PROJECT_ROOT / "ml" / "runs" / "efficientnet_b0" / "best.pt")
    #: Tried in order if `model_checkpoint` does not exist.
    model_checkpoint_fallbacks: CsvList = Field(
        default=[
            str(PROJECT_ROOT / "ml" / "runs" / "resnet50" / "best.pt"),
            str(PROJECT_ROOT / "ml" / "runs" / "demo" / "best.pt"),
        ]
    )
    model_device: str = "auto"
    confidence_threshold: float = 0.55
    enable_tta: bool = False
    enable_gradcam: bool = True

    # -- optional YOLOv11 leaf detector -------------------------------------------------
    enable_detector: bool = False
    detector_weights: str = "yolo11n.pt"

    # -- chatbot -----------------------------------------------------------------------
    #: Without an API key the chatbot still works in "knowledge base" mode: it answers
    #: straight from treatments.json (no language model involved).
    chat_enabled: bool = True
    anthropic_api_key: str = ""
    anthropic_base_url: str = "https://api.anthropic.com"
    chat_model: str = "claude-haiku-5-5"
    chat_max_tokens: int = 700
    chat_timeout_seconds: float = 30.0
    chat_max_history: int = 10
    chat_max_message_chars: int = 1000
    #: Requests per minute per user (or per IP for guests); protects the API key.
    chat_rate_limit_per_minute: int = 20

    # -- uploads -----------------------------------------------------------------------
    upload_dir: str = str(BACKEND_DIR / "uploads")
    max_upload_mb: int = 10
    allowed_image_types: CsvList = Field(
        default=["image/jpeg", "image/png", "image/webp", "image/bmp"]
    )
    store_uploads: bool = True
    max_batch_images: int = 10

    # -- weather -----------------------------------------------------------------------
    openweather_api_key: str = ""
    openweather_base_url: str = "https://api.openweathermap.org/data/2.5"
    openweather_geo_url: str = "https://api.openweathermap.org/geo/1.0"
    weather_units: str = "metric"
    weather_cache_seconds: int = 600
    weather_timeout_seconds: float = 10.0

    # -- knowledge base ----------------------------------------------------------------
    treatments_path: str = str(BACKEND_DIR / "app" / "data" / "treatments.json")

    # -- model improvement -------------------------------------------------------------
    #: Accounts allowed to download farmer-labelled scans for retraining (comma-separated emails).
    admin_emails: CsvList = Field(default=[])

    # -- frontend ----------------------------------------------------------------------
    #: Serve the production React build (``npm run build``) from this API when it
    #: exists, so the whole app runs on one port. Development uses the Vite server.
    serve_frontend: bool = True
    frontend_dist_dir: str = str(PROJECT_ROOT / "frontend" / "dist")

    @field_validator("cors_origins", "allowed_image_types", "model_checkpoint_fallbacks", "admin_emails", mode="before")
    @classmethod
    def _split_csv(cls, value):
        """Accept a comma-separated string from the environment."""
        if isinstance(value, str):
            return [item.strip() for item in value.split(",") if item.strip()]
        return value

    @field_validator("model_checkpoint", "upload_dir", "treatments_path", "frontend_dist_dir")
    @classmethod
    def _anchor_path(cls, value: str) -> str:
        return _anchor(value)

    @field_validator("model_checkpoint_fallbacks")
    @classmethod
    def _anchor_paths(cls, value: List[str]) -> List[str]:
        return [_anchor(item) for item in value]

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_mb * 1024 * 1024

    @property
    def chat_llm_enabled(self) -> bool:
        return bool(self.anthropic_api_key.strip())

    @property
    def weather_enabled(self) -> bool:
        return bool(self.openweather_api_key.strip())

    @property
    def is_production(self) -> bool:
        return self.environment.lower() in {"production", "prod"}


@lru_cache
def get_settings() -> Settings:
    """Cached singleton so the .env file is parsed once."""
    return Settings()


settings = get_settings()
