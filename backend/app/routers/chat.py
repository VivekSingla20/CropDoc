"""Chatbot endpoint: ask a question in English, Hindi or Punjabi.

Anyone may chat (like detection, no account is needed). When the caller is signed in
and passes ``scan_id`` / ``plot_id``, the answer also uses *their own* scan or field -
another farmer's ids are simply ignored.
"""

from __future__ import annotations

import logging
from typing import List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field

from ..core.config import settings
from ..core.security import get_optional_user_id
from ..db.mongo import Database, get_database
from ..db.repositories import PlotRepository, PredictionRepository
from ..services import chat as chat_service
from ..services.chat import ChatContext, ChatUnavailable
from ..services.knowledge import SEVERITY_ORDER, get_knowledge_base

logger = logging.getLogger("cropdoc.chat")
router = APIRouter(prefix="/chat", tags=["chatbot"])


class ChatTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(max_length=4000)


class ChatRequest(BaseModel):
    message: str = Field(min_length=1)
    language: str = Field(default="auto", description="en, hi, pa or auto")
    history: List[ChatTurn] = Field(default_factory=list, max_length=40)
    scan_id: Optional[str] = Field(default=None, max_length=64)
    plot_id: Optional[str] = Field(default=None, max_length=64)
    class_name: Optional[str] = Field(default=None, max_length=120, description="Disease the page is showing")
    severity_level: Optional[str] = Field(default=None, max_length=20)
    trust_verdict: Optional[Literal["confident", "ambiguous", "uncertain", "unknown"]] = None
    page: Optional[str] = Field(default=None, max_length=40)


class ChatResponse(BaseModel):
    reply: str
    language: str
    mode: Literal["llm", "knowledge_base"]
    class_name: Optional[str] = None
    label: Optional[str] = None
    suggestions: List[str] = Field(default_factory=list)


@router.get("/status", summary="Whether the chatbot uses a language model or the knowledge base only")
async def chat_status() -> dict:
    return {
        "enabled": settings.chat_enabled,
        "mode": "llm" if settings.chat_llm_enabled else "knowledge_base",
        "languages": list(chat_service.SUPPORTED_LANGUAGES),
        "max_message_chars": settings.chat_max_message_chars,
    }


@router.post("", response_model=ChatResponse, summary="Ask the CropDoc assistant")
async def chat(
    payload: ChatRequest,
    request: Request,
    user_id: Optional[str] = Depends(get_optional_user_id),
    database: Database = Depends(get_database),
) -> ChatResponse:
    if not settings.chat_enabled:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="The chatbot is switched off.")

    message = payload.message.strip()
    if not message:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Please type a question.")
    if len(message) > settings.chat_max_message_chars:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Please keep the question under {settings.chat_max_message_chars} characters.",
        )

    caller = user_id or (request.client.host if request.client else "anonymous")
    if not chat_service.rate_limiter.allow(caller, settings.chat_rate_limit_per_minute):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many questions in a minute. Please wait a little and try again.",
        )

    kb = get_knowledge_base()
    language = chat_service.resolve_language(payload.language, message)

    # -- the farmer's own context -----------------------------------------------------
    ctx = ChatContext(page=payload.page, client_verdict=payload.trust_verdict)
    if payload.severity_level in SEVERITY_ORDER:
        ctx.severity_level = payload.severity_level
    if payload.class_name and kb.has(payload.class_name):
        ctx.class_name = payload.class_name
    if user_id and payload.scan_id:
        ctx.scan = await PredictionRepository(database).get(payload.scan_id, user_id)  # own scans only
        if ctx.scan:
            ctx.class_name = ctx.class_name or ctx.scan.get("class_name")
            ctx.severity_level = ctx.severity_level or ctx.scan.get("severity_level")
    if user_id and payload.plot_id:
        ctx.plot = await PlotRepository(database).get(payload.plot_id, user_id)

    # A disease named in the question wins over the page's disease; otherwise use the page's.
    mentioned, candidates = chat_service.resolve_class(message, kb)
    class_name = mentioned or ctx.class_name
    if class_name:
        candidates = []
    if mentioned and mentioned != ctx.class_name:
        ctx.scan = None  # the scan describes a different disease
        ctx.severity_level = None
        ctx.client_verdict = None

    history = chat_service.clean_history([turn.model_dump() for turn in payload.history])
    reply: Optional[str] = None
    mode: Literal["llm", "knowledge_base"] = "knowledge_base"

    # An unrecognised photo is answered by fixed text, never by the model: no treatment advice.
    if settings.chat_llm_enabled and ctx.trust_verdict != "unknown":
        try:
            system_prompt = chat_service.build_system_prompt(kb, language, payload.language, class_name, ctx)
            reply = await chat_service.ask_llm(system_prompt, history, message)
            mode = "llm"
        except ChatUnavailable as exc:
            logger.warning("Language model unavailable, answering from the knowledge base: %s", exc)

    if reply is None:
        reply, _ = chat_service.kb_answer(kb, message, language, class_name, candidates, ctx)

    label = kb.display_names(class_name)["label"] if class_name else None
    return ChatResponse(
        reply=reply,
        language=language,
        mode=mode,
        class_name=class_name,
        label=label,
        suggestions=chat_service.SUGGESTIONS[language] if class_name else [],
    )
