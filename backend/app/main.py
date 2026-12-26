import logging

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.core.config import settings
from app.routers.admin import router as admin_router
from app.routers.analytics import router as analytics_router
from app.routers.annotations import router as annotations_router
from app.routers.battles import router as battles_router
from app.routers.extraction import router as extraction_router
from app.routers.flashcards import router as flashcards_router
from app.routers.focus import router as focus_router
from app.routers.mnemonics import router as mnemonics_router
from app.routers.quiz_actions import router as quiz_actions_router
from app.routers.quiz_sharing_and_tools import router as sharing_tools_router
from app.routers.sync import router as sync_router

logger = logging.getLogger(__name__)

app = FastAPI(
    title="StudyCorner API",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    """Chặn rò rỉ stack trace Python hoặc chi tiết lỗi DB thô ra HTTP response."""
    logger.exception("Unhandled exception on %s %s", request.method, request.url.path)
    return JSONResponse(
        status_code=500,
        content={
            "error": {
                "code": "INTERNAL_ERROR",
                "message": "Đã xảy ra lỗi hệ thống. Vui lòng thử lại sau.",
                "details": {},
            }
        },
    )


app.include_router(extraction_router)
app.include_router(sharing_tools_router)
app.include_router(quiz_actions_router)
app.include_router(flashcards_router)
app.include_router(annotations_router)
app.include_router(analytics_router)
app.include_router(battles_router)
app.include_router(mnemonics_router)
app.include_router(focus_router)
app.include_router(sync_router)
app.include_router(admin_router)


@app.get("/health")
async def health_check() -> dict[str, str]:
    return {"status": "ok"}
