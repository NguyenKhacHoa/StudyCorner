from __future__ import annotations

import logging
import random
import re
from datetime import datetime, timezone
from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from app.core.auth import AuthenticatedUser, get_current_user
from app.core.supabase_client import get_supabase_admin_client
from app.routers.quiz_sharing_and_tools import generate_share_code, has_quiz_read_access
from app.services.grading_service import normalize_for_exact_match

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/battles", tags=["battles"])

BattleStatus = Literal["waiting", "in_progress", "finished"]
LIVE_BATTLE_QUESTION_TYPES: tuple[str, ...] = (
    "single_choice",
    "multiple_choice",
    "true_false",
    "short_answer",
)


def _normalize_requested_battle_types(raw_types: list[str] | None) -> set[str]:
    if not raw_types:
        return set(LIVE_BATTLE_QUESTION_TYPES)
    normalized: set[str] = set()
    for item in raw_types:
        val = item.strip().lower()
        if val == "multi_select":
            val = "multiple_choice"
        if val in LIVE_BATTLE_QUESTION_TYPES:
            normalized.add(val)
    return normalized


def _levenshtein_le_one(a: str, b: str) -> bool:
    """Kiểm tra nhanh khoảng cách chỉnh sửa <= 1 ký tự cho từ khóa dài >= 6."""
    if a == b:
        return True
    la, lb = len(a), len(b)
    if abs(la - lb) > 1:
        return False
    if la == lb:
        diffs = sum(1 for ca, cb in zip(a, b) if ca != cb)
        return diffs <= 1
    shorter, longer = (a, b) if la < lb else (b, a)
    i = j = diffs = 0
    while i < len(shorter) and j < len(longer):
        if shorter[i] == longer[j]:
            i += 1
            j += 1
        else:
            diffs += 1
            if diffs > 1:
                return False
            j += 1
    return True


def grade_battle_answer(
    *,
    question_type: str,
    selected_answer: str | list[str],
    correct_answers: list[str],
) -> bool:
    """
    Chấm điểm tức thì Tầng 1 cho Đấu trường Live (tốn 0 request Gemini):
    - single_choice / true_false: so khớp 1 đáp án.
    - multiple_choice (multi_select): so khớp tập hợp không phân biệt thứ tự.
    - short_answer: chuẩn hóa hoa/thường, dấu câu, khoảng trắng thừa, tách `;`/`|`,
      chấp nhận sai lệch <= 1 ký tự với đáp án dài >= 6 ký tự.
    """
    if question_type == "multiple_choice":
        if isinstance(selected_answer, list):
            selected_set = {s.strip() for s in selected_answer if s.strip()}
        else:
            selected_set = {s.strip() for s in selected_answer.split(",") if s.strip()}
        expected_set = {a.strip() for a in correct_answers if a.strip()}
        return bool(expected_set) and selected_set == expected_set

    raw_user = (
        selected_answer[0] if isinstance(selected_answer, list) and selected_answer else
        selected_answer if isinstance(selected_answer, str) else ""
    ).strip()

    if question_type == "short_answer":
        norm_user = normalize_for_exact_match(raw_user)
        if not norm_user:
            return False
        candidates: list[str] = []
        for ans in correct_answers:
            candidates.append(ans)
            for part in re.split(r"[;|]", ans):
                if part.strip():
                    candidates.append(part.strip())
        for cand in candidates:
            norm_cand = normalize_for_exact_match(cand)
            if not norm_cand:
                continue
            if norm_user == norm_cand:
                return True
            if len(norm_cand) >= 6 and _levenshtein_le_one(norm_user, norm_cand):
                return True
        return False

    # single_choice / true_false
    return raw_user in [a.strip() for a in correct_answers if a.strip()]


def _api_error(status_code: int, code: str, message: str) -> HTTPException:
    return HTTPException(
        status_code=status_code,
        detail={"error": {"code": code, "message": message, "details": {}}},
    )


def _parse_iso_dt(value: Any) -> datetime | None:
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    if isinstance(value, str) and value.strip():
        try:
            dt = datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
            return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
        except ValueError:
            return None
    return None


def calculate_battle_points(
    *,
    is_correct: bool,
    time_taken_ms: int,
    time_limit_sec: int,
) -> int:
    """
    Tính điểm Đấu trường phía server (chống gian lận thời gian ở client):
    - Sai: 0 điểm.
    - Đúng: 500 điểm cơ bản + tối đa 500 điểm thưởng tốc độ (tổng 500..1000 điểm).
    """
    if not is_correct:
        return 0
    limit_ms = max(1000, time_limit_sec * 1000)
    clamped_ms = max(0, min(time_taken_ms, limit_ms))
    remaining_ratio = max(0.0, min(1.0, 1.0 - (clamped_ms / limit_ms)))
    return 500 + round(500 * remaining_ratio)


def _resolve_display_name(
    supabase: Any,
    user: AuthenticatedUser,
) -> str:
    try:
        prof_resp = (
            supabase.table("profiles")
            .select("display_name")
            .eq("id", str(user.user_id))
            .maybe_single()
            .execute()
        )
        prof = getattr(prof_resp, "data", None)
        if prof and str(prof.get("display_name") or "").strip():
            return str(prof["display_name"]).strip()[:60]
    except Exception as exc:
        logger.warning("Could not resolve profile display_name: %s", exc)
    if user.email and "@" in user.email:
        return user.email.split("@")[0][:40]
    return "Người chơi"


class CreateBattleRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    quiz_id: UUID
    question_count: int = Field(default=10, ge=1, le=50)
    time_per_question_sec: int = Field(default=20, ge=10, le=60)
    question_types: list[str] | None = None


class CreateBattleResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    room_id: UUID
    room_code: str
    quiz_id: UUID
    status: BattleStatus
    total_questions: int = Field(..., ge=1)
    time_per_question_sec: int = Field(..., ge=10, le=60)


class JoinBattleRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    room_code: str = Field(..., min_length=4, max_length=8)


class JoinBattleResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    room_id: UUID
    room_code: str
    quiz_id: UUID
    status: BattleStatus


class BattleParticipantItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    user_id: UUID
    display_name: str
    score: int = Field(..., ge=0)
    correct_count: int = Field(..., ge=0)
    is_host: bool = False


class BattleQuestionOption(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str
    label: str
    content: str


class BattleQuestionPublic(BaseModel):
    """Câu hỏi Đấu trường — TUYỆT ĐỐI KHÔNG chứa correct_answers hay explanation."""

    model_config = ConfigDict(extra="forbid")

    id: UUID
    stem: str
    question_type: str
    options: list[BattleQuestionOption]


class BattleRoomStateResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    room_id: UUID
    room_code: str
    quiz_id: UUID
    quiz_title: str
    host_user_id: UUID
    is_host: bool
    status: BattleStatus
    current_question_index: int = Field(..., ge=0)
    total_questions: int = Field(..., ge=0)
    time_per_question_sec: int = Field(..., ge=10, le=60)
    question_started_at: str | None = None
    participants: list[BattleParticipantItem]
    current_question: BattleQuestionPublic | None = None
    has_answered_current: bool = False
    answered_count_current: int = Field(default=0, ge=0)


class BattleAnswerRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question_id: UUID
    selected_answer: str | list[str]


class BattleAnswerResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question_id: UUID
    selected_answer: str | list[str]
    is_correct: bool
    points_earned: int = Field(..., ge=0)
    total_score: int = Field(..., ge=0)
    correct_count: int = Field(..., ge=0)
    time_taken_ms: int = Field(..., ge=0)
    correct_answers: list[str]


def _normalize_room_code(code: str) -> str:
    normalized = code.strip().upper()
    if not re.fullmatch(r"[A-Z0-9]{4,8}", normalized):
        raise _api_error(404, "ROOM_NOT_FOUND", "Không tìm thấy phòng đấu với mã này.")
    return normalized


def _build_room_state(
    supabase: Any,
    room: dict[str, Any],
    current_user: AuthenticatedUser,
) -> BattleRoomStateResponse:
    room_id_str = str(room["id"])
    quiz_id_str = str(room["quiz_id"])
    host_id_str = str(room["host_user_id"])

    quiz_resp = (
        supabase.table("quizzes")
        .select("id, title")
        .eq("id", quiz_id_str)
        .maybe_single()
        .execute()
    )
    quiz = getattr(quiz_resp, "data", None) or {}

    participants_resp = (
        supabase.table("battle_participants")
        .select("user_id, display_name, score, correct_count, joined_at")
        .eq("room_id", room_id_str)
        .execute()
    )
    raw_participants: list[dict[str, Any]] = list(
        getattr(participants_resp, "data", None) or []
    )
    raw_participants.sort(
        key=lambda p: (
            -int(p.get("score") or 0),
            -int(p.get("correct_count") or 0),
            str(p.get("joined_at") or ""),
        )
    )

    participants = [
        BattleParticipantItem(
            user_id=UUID(str(p["user_id"])),
            display_name=str(p.get("display_name") or "Người chơi"),
            score=int(p.get("score") or 0),
            correct_count=int(p.get("correct_count") or 0),
            is_host=str(p["user_id"]) == host_id_str,
        )
        for p in raw_participants
    ]

    question_ids: list[str] = [str(qid) for qid in (room.get("question_ids") or [])]
    status: BattleStatus = room["status"]
    current_idx = int(room.get("current_question_index") or 0)
    current_question: BattleQuestionPublic | None = None
    has_answered_current = False
    answered_count_current = 0

    if status == "in_progress" and 0 <= current_idx < len(question_ids):
        current_qid = question_ids[current_idx]
        q_resp = (
            supabase.table("questions")
            .select("id, stem, question_type, options")
            .eq("id", current_qid)
            .maybe_single()
            .execute()
        )
        q_row = getattr(q_resp, "data", None)
        if q_row:
            opts = [
                BattleQuestionOption(
                    id=str(o.get("id") or ""),
                    label=str(o.get("label") or o.get("id") or ""),
                    content=str(o.get("content") or ""),
                )
                for o in (q_row.get("options") or [])
                if isinstance(o, dict)
            ]
            current_question = BattleQuestionPublic(
                id=UUID(str(q_row["id"])),
                stem=str(q_row.get("stem") or ""),
                question_type=str(q_row.get("question_type") or "single_choice"),
                options=opts,
            )

        ans_resp = (
            supabase.table("battle_answers")
            .select("user_id")
            .eq("room_id", room_id_str)
            .eq("question_id", current_qid)
            .execute()
        )
        ans_rows = list(getattr(ans_resp, "data", None) or [])
        answered_count_current = len(ans_rows)
        has_answered_current = any(
            str(a.get("user_id")) == str(current_user.user_id) for a in ans_rows
        )

    return BattleRoomStateResponse(
        room_id=UUID(room_id_str),
        room_code=str(room["room_code"]),
        quiz_id=UUID(quiz_id_str),
        quiz_title=str(quiz.get("title") or "Đấu trường StudyCorner"),
        host_user_id=UUID(host_id_str),
        is_host=str(current_user.user_id) == host_id_str,
        status=status,
        current_question_index=current_idx,
        total_questions=len(question_ids),
        time_per_question_sec=int(room.get("time_per_question_sec") or 20),
        question_started_at=(
            str(room["question_started_at"])
            if room.get("question_started_at")
            else None
        ),
        participants=participants,
        current_question=current_question,
        has_answered_current=has_answered_current,
        answered_count_current=answered_count_current,
    )


@router.post("", response_model=CreateBattleResponse, status_code=201)
def create_battle_room(
    payload: CreateBattleRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
    supabase: Any = Depends(get_supabase_admin_client),
) -> CreateBattleResponse:
    """Tạo phòng Đấu trường ôn tập mới từ bộ đề có câu trắc nghiệm."""
    quiz_resp = (
        supabase.table("quizzes")
        .select("id, owner_id, is_public, visibility")
        .eq("id", str(payload.quiz_id))
        .maybe_single()
        .execute()
    )
    quiz = getattr(quiz_resp, "data", None)
    if not quiz:
        raise _api_error(404, "NOT_FOUND", "Không tìm thấy bộ đề.")
    if not has_quiz_read_access(supabase, quiz, current_user.user_id):
        raise _api_error(403, "FORBIDDEN", "Bạn không có quyền tạo phòng từ bộ đề này.")

    allowed_types = _normalize_requested_battle_types(payload.question_types)
    if not allowed_types:
        raise _api_error(
            400,
            "NO_SUPPORTED_QUESTION_TYPES",
            "Vui lòng chọn ít nhất một loại câu hỏi hỗ trợ Đấu trường Live (trắc nghiệm, đúng/sai, nhiều đáp án hoặc trả lời ngắn).",
        )

    q_resp = (
        supabase.table("questions")
        .select("id, question_type, options, correct_answers")
        .eq("quiz_id", str(payload.quiz_id))
        .execute()
    )
    raw_questions: list[dict[str, Any]] = list(getattr(q_resp, "data", None) or [])
    eligible_pool: list[dict[str, Any]] = []
    for q in raw_questions:
        q_type = str(q.get("question_type") or "")
        if q_type not in allowed_types:
            continue
        answers = q.get("correct_answers")
        if not isinstance(answers, list) or not any(str(a).strip() for a in answers):
            continue
        if q_type == "short_answer":
            eligible_pool.append(q)
        else:
            opts = q.get("options")
            if isinstance(opts, list) and len(opts) >= 2:
                eligible_pool.append(q)

    if not eligible_pool:
        raise _api_error(
            400,
            "NO_ELIGIBLE_QUESTIONS",
            "Bộ đề này không có câu hỏi hợp lệ nào thuộc các loại đã chọn cho Đấu trường Live.",
        )

    random.shuffle(eligible_pool)
    selected_ids = [str(q["id"]) for q in eligible_pool[: payload.question_count]]
    room_code = generate_share_code(6)

    insert_resp = (
        supabase.table("battle_rooms")
        .insert(
            {
                "room_code": room_code,
                "quiz_id": str(payload.quiz_id),
                "host_user_id": str(current_user.user_id),
                "status": "waiting",
                "question_ids": selected_ids,
                "current_question_index": 0,
                "time_per_question_sec": payload.time_per_question_sec,
            }
        )
        .execute()
    )
    raw_room = getattr(insert_resp, "data", None)
    room = (
        raw_room[0]
        if isinstance(raw_room, list) and raw_room
        else raw_room
        if isinstance(raw_room, dict)
        else None
    )
    if not room or not room.get("id"):
        raise _api_error(500, "INTERNAL_ERROR", "Không thể khởi tạo phòng đấu.")

    display_name = _resolve_display_name(supabase, current_user)
    supabase.table("battle_participants").upsert(
        {
            "room_id": str(room["id"]),
            "user_id": str(current_user.user_id),
            "display_name": display_name,
            "score": 0,
            "correct_count": 0,
        },
        on_conflict="room_id,user_id",
    ).execute()

    return CreateBattleResponse(
        room_id=UUID(str(room["id"])),
        room_code=room_code,
        quiz_id=payload.quiz_id,
        status="waiting",
        total_questions=len(selected_ids),
        time_per_question_sec=payload.time_per_question_sec,
    )


@router.post("/join", response_model=JoinBattleResponse)
def join_battle_room(
    payload: JoinBattleRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
    supabase: Any = Depends(get_supabase_admin_client),
) -> JoinBattleResponse:
    """Tham gia phòng Đấu trường qua mã 6 ký tự."""
    code = _normalize_room_code(payload.room_code)
    room_resp = (
        supabase.table("battle_rooms")
        .select("*")
        .eq("room_code", code)
        .maybe_single()
        .execute()
    )
    room = getattr(room_resp, "data", None)
    if not room:
        raise _api_error(404, "ROOM_NOT_FOUND", "Không tìm thấy phòng đấu với mã này.")

    room_id_str = str(room["id"])
    existing_resp = (
        supabase.table("battle_participants")
        .select("user_id")
        .eq("room_id", room_id_str)
        .eq("user_id", str(current_user.user_id))
        .maybe_single()
        .execute()
    )
    already_joined = bool(getattr(existing_resp, "data", None))

    if not already_joined and room.get("status") != "waiting":
        raise _api_error(
            400,
            "ROOM_ALREADY_STARTED",
            "Trận đấu đã bắt đầu hoặc đã kết thúc, không thể vào thêm.",
        )

    if not already_joined:
        display_name = _resolve_display_name(supabase, current_user)
        supabase.table("battle_participants").upsert(
            {
                "room_id": room_id_str,
                "user_id": str(current_user.user_id),
                "display_name": display_name,
                "score": 0,
                "correct_count": 0,
            },
            on_conflict="room_id,user_id",
        ).execute()

    return JoinBattleResponse(
        room_id=UUID(room_id_str),
        room_code=code,
        quiz_id=UUID(str(room["quiz_id"])),
        status=room["status"],
    )


@router.get("/{room_code}", response_model=BattleRoomStateResponse)
def get_battle_room_state(
    room_code: str,
    current_user: AuthenticatedUser = Depends(get_current_user),
    supabase: Any = Depends(get_supabase_admin_client),
) -> BattleRoomStateResponse:
    """Lấy trạng thái phòng, bảng xếp hạng và câu hỏi hiện tại (ẩn đáp án đúng)."""
    code = _normalize_room_code(room_code)
    room_resp = (
        supabase.table("battle_rooms")
        .select("*")
        .eq("room_code", code)
        .maybe_single()
        .execute()
    )
    room = getattr(room_resp, "data", None)
    if not room:
        raise _api_error(404, "ROOM_NOT_FOUND", "Không tìm thấy phòng đấu.")

    state = _build_room_state(supabase, room, current_user)
    is_member = state.is_host or any(
        p.user_id == current_user.user_id for p in state.participants
    )
    if not is_member:
        raise _api_error(403, "FORBIDDEN", "Bạn chưa tham gia phòng đấu này.")
    return state


@router.post("/{room_code}/start", response_model=BattleRoomStateResponse)
def start_battle_room(
    room_code: str,
    current_user: AuthenticatedUser = Depends(get_current_user),
    supabase: Any = Depends(get_supabase_admin_client),
) -> BattleRoomStateResponse:
    """Host bắt đầu trận đấu."""
    code = _normalize_room_code(room_code)
    room_resp = (
        supabase.table("battle_rooms")
        .select("*")
        .eq("room_code", code)
        .maybe_single()
        .execute()
    )
    room = getattr(room_resp, "data", None)
    if not room:
        raise _api_error(404, "ROOM_NOT_FOUND", "Không tìm thấy phòng đấu.")
    if str(room["host_user_id"]) != str(current_user.user_id):
        raise _api_error(403, "FORBIDDEN", "Chỉ chủ phòng mới có quyền bắt đầu trận đấu.")
    if room.get("status") != "waiting":
        raise _api_error(400, "INVALID_STATE", "Phòng đấu không ở trạng thái chờ.")

    now_iso = datetime.now(timezone.utc).isoformat()
    supabase.table("battle_rooms").update(
        {
            "status": "in_progress",
            "current_question_index": 0,
            "question_started_at": now_iso,
        }
    ).eq("id", str(room["id"])).execute()

    updated = {
        **room,
        "status": "in_progress",
        "current_question_index": 0,
        "question_started_at": now_iso,
    }
    return _build_room_state(supabase, updated, current_user)


@router.post("/{room_code}/next", response_model=BattleRoomStateResponse)
def next_battle_question(
    room_code: str,
    current_user: AuthenticatedUser = Depends(get_current_user),
    supabase: Any = Depends(get_supabase_admin_client),
) -> BattleRoomStateResponse:
    """Host chuyển sang câu hỏi tiếp theo hoặc kết thúc trận đấu."""
    code = _normalize_room_code(room_code)
    room_resp = (
        supabase.table("battle_rooms")
        .select("*")
        .eq("room_code", code)
        .maybe_single()
        .execute()
    )
    room = getattr(room_resp, "data", None)
    if not room:
        raise _api_error(404, "ROOM_NOT_FOUND", "Không tìm thấy phòng đấu.")
    if str(room["host_user_id"]) != str(current_user.user_id):
        raise _api_error(403, "FORBIDDEN", "Chỉ chủ phòng mới có quyền chuyển câu hỏi.")
    if room.get("status") != "in_progress":
        raise _api_error(400, "INVALID_STATE", "Trận đấu hiện không diễn ra.")

    question_ids = list(room.get("question_ids") or [])
    next_idx = int(room.get("current_question_index") or 0) + 1
    now_iso = datetime.now(timezone.utc).isoformat()

    if next_idx >= len(question_ids):
        patch = {"status": "finished"}
    else:
        patch = {
            "current_question_index": next_idx,
            "question_started_at": now_iso,
        }

    supabase.table("battle_rooms").update(patch).eq("id", str(room["id"])).execute()
    updated = {**room, **patch}
    return _build_room_state(supabase, updated, current_user)


@router.post("/{room_code}/answer", response_model=BattleAnswerResponse)
def submit_battle_answer(
    room_code: str,
    payload: BattleAnswerRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
    supabase: Any = Depends(get_supabase_admin_client),
) -> BattleAnswerResponse:
    """Nộp đáp án cho câu hiện tại; server tự tính time_taken_ms và điểm 500–1000."""
    code = _normalize_room_code(room_code)
    room_resp = (
        supabase.table("battle_rooms")
        .select("*")
        .eq("room_code", code)
        .maybe_single()
        .execute()
    )
    room = getattr(room_resp, "data", None)
    if not room:
        raise _api_error(404, "ROOM_NOT_FOUND", "Không tìm thấy phòng đấu.")
    if room.get("status") != "in_progress":
        raise _api_error(400, "INVALID_STATE", "Trận đấu chưa bắt đầu hoặc đã kết thúc.")

    room_id_str = str(room["id"])
    user_id_str = str(current_user.user_id)

    part_resp = (
        supabase.table("battle_participants")
        .select("user_id, score, correct_count")
        .eq("room_id", room_id_str)
        .eq("user_id", user_id_str)
        .maybe_single()
        .execute()
    )
    participant = getattr(part_resp, "data", None)
    if not participant:
        raise _api_error(403, "FORBIDDEN", "Bạn không thuộc phòng đấu này.")

    question_ids = [str(qid) for qid in (room.get("question_ids") or [])]
    current_idx = int(room.get("current_question_index") or 0)
    if not (0 <= current_idx < len(question_ids)) or question_ids[current_idx] != str(
        payload.question_id
    ):
        raise _api_error(400, "STALE_QUESTION", "Câu hỏi này không còn là câu đang diễn ra.")

    dup_resp = (
        supabase.table("battle_answers")
        .select("id")
        .eq("room_id", room_id_str)
        .eq("user_id", user_id_str)
        .eq("question_id", str(payload.question_id))
        .maybe_single()
        .execute()
    )
    if getattr(dup_resp, "data", None):
        raise _api_error(409, "ALREADY_ANSWERED", "Bạn đã trả lời câu hỏi này rồi.")

    q_resp = (
        supabase.table("questions")
        .select("id, question_type, correct_answers")
        .eq("id", str(payload.question_id))
        .maybe_single()
        .execute()
    )
    question = getattr(q_resp, "data", None)
    if not question:
        raise _api_error(404, "NOT_FOUND", "Không tìm thấy câu hỏi.")

    q_type = str(question.get("question_type") or "single_choice")
    correct_answers = [str(a) for a in (question.get("correct_answers") or [])]

    if isinstance(payload.selected_answer, list):
        cleaned_list = [s.strip() for s in payload.selected_answer if s.strip()]
        if not cleaned_list:
            raise _api_error(400, "EMPTY_ANSWER", "Vui lòng chọn ít nhất một đáp án.")
        stored_answer = ",".join(sorted(cleaned_list))
        response_selected: str | list[str] = cleaned_list
    else:
        cleaned_str = payload.selected_answer.strip()
        if not cleaned_str:
            raise _api_error(400, "EMPTY_ANSWER", "Vui lòng nhập hoặc chọn đáp án.")
        stored_answer = cleaned_str[:500]
        response_selected = cleaned_str

    is_correct = grade_battle_answer(
        question_type=q_type,
        selected_answer=response_selected,
        correct_answers=correct_answers,
    )

    started_dt = _parse_iso_dt(room.get("question_started_at"))
    now_dt = datetime.now(timezone.utc)
    time_limit_sec = int(room.get("time_per_question_sec") or 20)
    if started_dt is not None:
        raw_ms = int((now_dt - started_dt).total_seconds() * 1000)
        time_taken_ms = max(0, min(raw_ms, time_limit_sec * 1000))
    else:
        time_taken_ms = 0

    points = calculate_battle_points(
        is_correct=is_correct,
        time_taken_ms=time_taken_ms,
        time_limit_sec=time_limit_sec,
    )

    supabase.table("battle_answers").insert(
        {
            "room_id": room_id_str,
            "user_id": user_id_str,
            "question_id": str(payload.question_id),
            "selected_answer": stored_answer,
            "is_correct": is_correct,
            "time_taken_ms": time_taken_ms,
            "points_earned": points,
        }
    ).execute()

    new_score = int(participant.get("score") or 0) + points
    new_correct = int(participant.get("correct_count") or 0) + (1 if is_correct else 0)
    supabase.table("battle_participants").update(
        {
            "score": new_score,
            "correct_count": new_correct,
        }
    ).eq("room_id", room_id_str).eq("user_id", user_id_str).execute()

    return BattleAnswerResponse(
        question_id=payload.question_id,
        selected_answer=response_selected,
        is_correct=is_correct,
        points_earned=points,
        total_score=new_score,
        correct_count=new_correct,
        time_taken_ms=time_taken_ms,
        correct_answers=correct_answers,
    )
