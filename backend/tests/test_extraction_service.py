import io

from PIL import Image

from app.schemas.quiz import ExtractionResultSchema
from app.services.extraction_service import merge_and_normalize_results
from app.services.parsers.image_parser import normalize_image_bytes


def test_merge_and_normalize_results_renumbers_and_flags_needs_review() -> None:
    chunk_1 = ExtractionResultSchema.model_validate(
        {
            "detected_subject": "Toán học",
            "detected_title": "Đề ôn tập",
            "questions": [
                {
                    "order_index": 1,
                    "question_type": "single_choice",
                    "stem": "Câu chuẩn",
                    "options": [
                        {"id": "A", "label": "A", "content": "1"},
                        {"id": "B", "label": "B", "content": "2"},
                    ],
                    "correct_answers": ["A"],
                    "source_page": 1,
                    "confidence_level": "high",
                    "needs_review": False,
                },
                {
                    "order_index": 2,
                    "question_type": "single_choice",
                    "stem": "Câu confidence thấp",
                    "options": [
                        {"id": "A", "label": "A", "content": "1"},
                        {"id": "B", "label": "B", "content": "2"},
                    ],
                    "correct_answers": ["B"],
                    "source_page": 2,
                    "confidence_level": "low",
                    "needs_review": False,
                },
            ],
        }
    )

    chunk_2 = ExtractionResultSchema.model_validate(
        {
            "detected_subject": None,
            "detected_title": None,
            "questions": [
                {
                    "order_index": 1,
                    "question_type": "single_choice",
                    "stem": "Câu thiếu lựa chọn và thiếu đáp án",
                    "options": [{"id": "A", "label": "A", "content": "Chỉ 1 lựa chọn"}],
                    "correct_answers": [],
                    "source_page": 6,
                    "confidence_level": "medium",
                    "needs_review": True,
                }
            ],
        }
    )

    merged = merge_and_normalize_results([chunk_1, chunk_2])
    assert merged.detected_subject == "Toán học"
    assert [q.order_index for q in merged.questions] == [1, 2, 3]
    assert merged.questions[0].needs_review is False
    assert merged.questions[1].needs_review is True
    assert merged.questions[2].needs_review is True


def test_normalize_image_bytes_resizes_and_outputs_webp() -> None:
    large = Image.new("RGBA", (3000, 1500), color=(255, 0, 0, 128))
    buf = io.BytesIO()
    large.save(buf, format="PNG")

    normalized = normalize_image_bytes(buf.getvalue(), max_dimension=1024, output_format="WEBP")
    assert normalized.mime_type == "image/webp"
    assert normalized.width == 1024
    assert normalized.height == 512
    assert normalized.data[:4] == b"RIFF"
    assert normalized.data[8:12] == b"WEBP"
