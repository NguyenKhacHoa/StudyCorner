from __future__ import annotations

import json
from types import SimpleNamespace
from typing import Any

import pytest

from app.services.gemini_client import (
    GeminiClient,
    GeminiRateLimitError,
    GeminiSchemaError,
)


class _FakeHttpError(Exception):
    def __init__(self, code: int, message: str) -> None:
        super().__init__(message)
        self.code = code


def _valid_extraction_json() -> str:
    return json.dumps(
        {
            "detected_subject": "Toán học",
            "detected_title": "Đề kiểm tra Giải tích",
            "questions": [
                {
                    "order_index": 1,
                    "question_type": "single_choice",
                    "stem": "Tính đạo hàm của $f(x) = x^2$.",
                    "options": [
                        {"id": "A", "label": "A", "content": "$2x$"},
                        {"id": "B", "label": "B", "content": "$x$"},
                    ],
                    "correct_answers": ["A"],
                    "source_page": 1,
                    "confidence_level": "high",
                    "needs_review": False,
                    "review_reason": None,
                }
            ],
        },
        ensure_ascii=False,
    )


def _make_response(text: str, prompt_tokens: int = 120, candidates_tokens: int = 80) -> Any:
    return SimpleNamespace(
        text=text,
        usage_metadata=SimpleNamespace(
            prompt_token_count=prompt_tokens,
            candidates_token_count=candidates_tokens,
            total_token_count=prompt_tokens + candidates_tokens,
        ),
    )


class _StubModels:
    def __init__(self, side_effects: list[Any]) -> None:
        self._side_effects = list(side_effects)
        self.calls: list[dict[str, Any]] = []

    def generate_content(self, **kwargs: Any) -> Any:
        self.calls.append(kwargs)
        item = self._side_effects.pop(0)
        if isinstance(item, Exception):
            raise item
        return item


def _make_stub_client(side_effects: list[Any]) -> tuple[GeminiClient, _StubModels, list[float]]:
    models = _StubModels(side_effects)
    sdk_client = SimpleNamespace(models=models)
    sleeps: list[float] = []
    client = GeminiClient(
        api_key="test-key",
        model="gemini-test-model",
        client=sdk_client,
        base_backoff_seconds=1.0,
        sleep_fn=sleeps.append,
    )
    return client, models, sleeps


def test_gemini_client_valid_json_and_token_logging(caplog: pytest.LogCaptureFixture) -> None:
    client, models, sleeps = _make_stub_client([_make_response(_valid_extraction_json(), 150, 90)])

    with caplog.at_level("INFO"):
        resp = client.extract_questions(prompt_text="Bóc tách đề", job_id="job-1", chunk_label="1/1")

    assert resp.model_used == "gemini-test-model"
    assert resp.prompt_tokens == 150
    assert resp.candidates_tokens == 90
    assert resp.total_tokens == 240
    assert len(resp.result.questions) == 1
    assert len(models.calls) == 1
    assert sleeps == []
    assert "prompt_tokens=150" in caplog.text
    assert "candidates_tokens=90" in caplog.text

    # Đảm bảo response_schema gửi lên Gemini không chứa additionalProperties (tránh lỗi 400 INVALID_ARGUMENT)
    sent_schema = models.calls[0]["config"].response_schema
    schema_json = json.dumps(sent_schema.model_json_schema())
    assert "additionalProperties" not in schema_json


def test_gemini_client_retries_invalid_schema_and_recovers() -> None:
    invalid_json = json.dumps({"questions": [{"order_index": 0}]})
    client, models, _ = _make_stub_client(
        [
            _make_response(invalid_json, 100, 40),
            _make_response(_valid_extraction_json(), 130, 70),
        ]
    )

    resp = client.extract_questions(prompt_text="Bóc tách đề", job_id="job-2")
    assert len(models.calls) == 2
    assert resp.prompt_tokens == 230
    assert resp.candidates_tokens == 110
    assert len(resp.result.questions) == 1


def test_gemini_client_fails_after_two_schema_retries() -> None:
    bad = _make_response("{not-valid-json", 50, 10)
    client, models, _ = _make_stub_client([bad, bad, bad])

    with pytest.raises(GeminiSchemaError):
        client.extract_questions(prompt_text="Bóc tách đề", job_id="job-3")

    assert len(models.calls) == 3


def test_gemini_client_429_exponential_backoff_recovers() -> None:
    client, models, sleeps = _make_stub_client(
        [
            _FakeHttpError(429, "Rate limit"),
            _FakeHttpError(503, "Service unavailable"),
            _make_response(_valid_extraction_json(), 110, 60),
        ]
    )

    resp = client.extract_questions(prompt_text="Bóc tách đề", job_id="job-4")
    assert len(models.calls) == 3
    assert sleeps == [1.0, 2.0]
    assert resp.total_tokens == 170


def test_gemini_client_429_exhausts_three_retries() -> None:
    err = _FakeHttpError(429, "Too many requests")
    client, models, sleeps = _make_stub_client([err, err, err, err])

    with pytest.raises(GeminiRateLimitError):
        client.extract_questions(prompt_text="Bóc tách đề", job_id="job-5")

    assert len(models.calls) == 4
    assert sleeps == [1.0, 2.0, 4.0]
