# StudyCorner — Hợp Đồng JSON Schema & Thiết Kế Cơ Sở Dữ Liệu (`SCHEMA.md`)

> **Single Source of Truth** cho toàn bộ cấu trúc dữ liệu giữa **Backend (Pydantic v2)**, **Google Gemini API (Structured Outputs)**, **Frontend (Zod / TypeScript)** và **Supabase PostgreSQL**.  
> Mọi thay đổi schema phải được cập nhật tại tài liệu này trước khi chỉnh sửa code.

---

## Phần 1: Các Enum & Kiểu Dữ Liệu Dùng Chung

| Tên Enum | Giá trị hợp lệ | Ý nghĩa |
| --- | --- | --- |
| `QuizMode` | `"practice"` \| `"exam"` | Chế độ luyện tập (xem đáp án ngay) hoặc thi thử (ẩn đáp án đến khi nộp) |
| `QuestionType` | `"single_choice"` \| `"multiple_choice"` \| `"true_false"` \| `"short_answer"` | Loại câu hỏi |
| `ConfidenceLevel` | `"high"` \| `"medium"` \| `"low"` | Mức độ tự tin của Gemini khi bóc tách câu hỏi |
| `ExtractionStatus` | `"queued"` \| `"processing"` \| `"completed"` \| `"failed"` | Trạng thái job bóc tách tài liệu |
| `SourceFileType` | `"pdf"` \| `"docx"` \| `"image"` | Loại file đầu vào sau khi xác thực MIME thật |

### Quy ước cho `options` và `correct_answers` (JSONB)

1. **`options`** (JSONB array trên bảng `questions`):
   - Với `single_choice`, `multiple_choice`, `true_false`: mảng các đối tượng `{ "id": string, "label": string, "content": string }`.
     - Ví dụ:
       ```json
       [
         { "id": "A", "label": "A", "content": "$x = 2$" },
         { "id": "B", "label": "B", "content": "$x = -2$" },
         { "id": "C", "label": "C", "content": "$x = 4$" },
         { "id": "D", "label": "D", "content": "Vô nghiệm" }
       ]
       ```
   - Với `short_answer`: mảng rỗng `[]`.

2. **`correct_answers`** (JSONB array of strings trên bảng `questions`):
   - Với `single_choice` / `true_false`: mảng đúng 1 phần tử chứa `option.id`, ví dụ `["A"]`.
   - Với `multiple_choice`: mảng 1 hoặc nhiều `option.id`, ví dụ `["A", "C"]`.
   - Với `short_answer`: mảng các đáp án văn bản chấp nhận được (so khớp chuẩn hóa trim + lowercase), ví dụ `["42", "bốn mươi hai"]`.
   - Trường hợp tài liệu gốc **không có bảng đáp án**: `correct_answers` là `[]` và hệ thống **BẮT BUỘC** đặt `needs_review = true`, `confidence_level = "low"`.

---

## Phần 2: Hợp Đồng JSON Schema (Gemini API ↔ Backend ↔ Frontend)

### 2.1. Schema Đầu Ra Từ Gemini API (Chunk Extraction Contract)
Backend truyền schema Pydantic v2 này vào `response_schema` của `google-genai` cho từng chunk trang/tài liệu.

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "GeminiChunkExtractionResult",
  "type": "object",
  "required": ["questions"],
  "additionalProperties": false,
  "properties": {
    "detected_subject": {
      "type": ["string", "null"],
      "description": "Môn học phát hiện được từ tiêu đề đề thi (nếu có)"
    },
    "detected_title": {
      "type": ["string", "null"],
      "description": "Tiêu đề đề thi phát hiện được (nếu có)"
    },
    "questions": {
      "type": "array",
      "items": {
        "type": "object",
        "required": [
          "order_index",
          "question_type",
          "stem",
          "options",
          "correct_answers",
          "source_page",
          "confidence_level",
          "needs_review"
        ],
        "additionalProperties": false,
        "properties": {
          "order_index": { "type": "integer", "minimum": 1 },
          "question_type": {
            "type": "string",
            "enum": ["single_choice", "multiple_choice", "true_false", "short_answer"]
          },
          "stem": {
            "type": "string",
            "minLength": 1,
            "description": "Nội dung câu hỏi dạng Markdown + LaTeX ($...$ hoặc $$...$$)"
          },
          "options": {
            "type": "array",
            "items": {
              "type": "object",
              "required": ["id", "label", "content"],
              "additionalProperties": false,
              "properties": {
                "id": { "type": "string", "minLength": 1 },
                "label": { "type": "string", "minLength": 1 },
                "content": { "type": "string", "minLength": 1 }
              }
            }
          },
          "correct_answers": {
            "type": "array",
            "items": { "type": "string" }
          },
          "source_page": {
            "type": ["integer", "null"],
            "minimum": 1
          },
          "confidence_level": {
            "type": "string",
            "enum": ["high", "medium", "low"]
          },
          "needs_review": {
            "type": "boolean",
            "description": "true nếu OCR mờ, thiếu đáp án, công thức nghi ngờ sai hoặc hình vẽ chưa tách rõ"
          },
          "review_reason": {
            "type": ["string", "null"],
            "description": "Lý do ngắn gọn cần người dùng kiểm tra lại (nếu needs_review = true)"
          }
        }
      }
    }
  }
}
```

### 2.2. API Contract: Extraction Job (Upload & Polling)

**Response `POST /api/v1/extractions` (HTTP 202) & `GET /api/v1/extractions/{job_id}` (HTTP 200)**:
```json
{
  "job_id": "uuid",
  "status": "queued | processing | completed | failed",
  "file_name": "de-thi-toan-12.pdf",
  "source_file_type": "pdf | docx | image",
  "total_pages": 12,
  "processed_pages": 8,
  "progress_percent": 67,
  "current_step": "Extracting chunk 2/3",
  "quiz_id": "uuid | null",
  "error_code": "string | null",
  "error_message": "string | null",
  "total_tokens_used": 4520,
  "created_at": "2026-12-22T12:00:00Z",
  "updated_at": "2026-12-22T12:00:15Z"
}
```

### 2.3. API Contract: Quiz & Question DTOs (Phân tách Exam Mode và Practice/Edit Mode)

> **QUY TẮC BẢO MẬT**:
> - `QuestionForExam` (**Exam Mode trước khi nộp bài**): **CẤM** có `correct_answers` và `explanation`.
> - `QuestionFull` (Edit Mode, Practice Mode, hoặc kết quả sau khi nộp bài): có đầy đủ `correct_answers` và `explanation`.

**`QuestionForExam` (dùng khi đang làm Exam Mode)**:
```json
{
  "id": "uuid",
  "order_index": 1,
  "question_type": "single_choice",
  "stem": "Tính đạo hàm của hàm số $f(x) = x^3$.",
  "options": [
    { "id": "A", "label": "A", "content": "$3x^2$" },
    { "id": "B", "label": "B", "content": "$x^2$" }
  ],
  "image_url": "https://signed-url-short-lived | null",
  "source_page": 1
}
```

**`QuestionFull` (dùng cho Editor, Practice Mode, hoặc Review sau nộp bài)**:
```json
{
  "id": "uuid",
  "quiz_id": "uuid",
  "order_index": 1,
  "question_type": "single_choice",
  "stem": "Tính đạo hàm của hàm số $f(x) = x^3$.",
  "options": [
    { "id": "A", "label": "A", "content": "$3x^2$" },
    { "id": "B", "label": "B", "content": "$x^2$" }
  ],
  "correct_answers": ["A"],
  "explanation": "Áp dụng công thức $(x^n)' = n x^{n-1}$ với $n = 3$ ta được $3x^2$. | null",
  "image_url": "https://signed-url-short-lived | null",
  "source_page": 1,
  "confidence_level": "high",
  "needs_review": false
}
```

**`QuizSummary` / `QuizDetail`**:
```json
{
  "id": "uuid",
  "owner_id": "uuid",
  "title": "Đề ôn tập Giải tích chương 1",
  "subject_tag": "Toán học",
  "description": "Tổng hợp 20 câu đạo hàm và cực trị",
  "default_time_limit": 1800,
  "mode_default": "practice",
  "is_public": false,
  "share_code": "SC-8X4K2M | null",
  "question_count": 20,
  "needs_review_count": 2,
  "created_at": "2026-12-22T12:00:00Z",
  "updated_at": "2026-12-22T12:05:00Z"
}
```

### 2.4. API Contract: Attempt & Submit Grading

**Request `POST /api/v1/attempts/{attempt_id}/submit`**:
```json
{
  "answers": [
    {
      "question_id": "uuid",
      "selected_answers": ["A"]
    }
  ]
}
```

**Response `POST /api/v1/attempts/{attempt_id}/submit`**:
```json
{
  "attempt_id": "uuid",
  "quiz_id": "uuid",
  "mode": "exam",
  "total_questions": 20,
  "correct_count": 17,
  "score": 85.0,
  "duration_seconds": 940,
  "submitted_at": "2026-12-22T12:20:00Z",
  "results": [
    {
      "question_id": "uuid",
      "selected_answers": ["A"],
      "correct_answers": ["A"],
      "is_correct": true,
      "explanation": "string | null"
    }
  ]
}
```

### 2.5. API Contract: On-Demand AI Explanation

**Request `POST /api/v1/questions/{question_id}/explain`**: (không cần body; xác thực quyền đọc câu hỏi + kiểm tra không đang làm Exam Mode chưa nộp).

**Response**:
```json
{
  "question_id": "uuid",
  "explanation": "Lời giải chi tiết dạng Markdown + LaTeX...",
  "cached": true
}
```

### 2.6. API Error Response Chuẩn
Mọi lỗi từ Backend đều trả về cùng một định dạng thống nhất để Frontend Zod parse và hiển thị Error State:
```json
{
  "error": {
    "code": "QUOTA_EXCEEDED | INVALID_MIME | FILE_TOO_LARGE | PAGE_LIMIT_EXCEEDED | UNAUTHORIZED | FORBIDDEN | NOT_FOUND | EXTRACTION_FAILED | INTERNAL_ERROR",
    "message": "Thông báo lỗi dễ hiểu cho người dùng",
    "details": {}
  }
}
```

---

## Phần 3: Thiết Kế Bảng Cơ Sở Dữ Liệu Supabase (PostgreSQL)

> **BẮT BUỘC**:
> - Toàn bộ 6 bảng bên dưới phải bật `ALTER TABLE <table_name> ENABLE ROW LEVEL SECURITY;`.
> - Sử dụng `uuid` (`gen_random_uuid()`) cho khóa chính và `timestamptz` (`now()`) cho mốc thời gian.

### 3.1. Sơ Đồ Quan Hệ (ERD)

```mermaid
erDiagram
    profiles ||--o{ extraction_jobs : creates
    profiles ||--o{ quizzes : owns
    profiles ||--o{ attempts : takes
    extraction_jobs ||--o| quizzes : produces
    quizzes ||--o{ questions : contains
    quizzes ||--o{ attempts : has
    attempts ||--o{ attempt_answers : records
    questions ||--o{ attempt_answers : answered_in
```

### 3.2. Chi Tiết 6 Bảng Supabase

#### 1. `profiles` (Thông tin người dùng & Quota ngày)
| Cột | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả |
| --- | --- | --- | --- |
| `id` | `uuid` | `PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE` | ID trùng khớp Supabase Auth |
| `display_name` | `text` | `NULL` | Tên hiển thị |
| `avatar_url` | `text` | `NULL` | Ảnh đại diện |
| `daily_extraction_limit` | `integer` | `NOT NULL DEFAULT 5` | Số lượt bóc tách tối đa mỗi ngày |
| `daily_extractions_used` | `integer` | `NOT NULL DEFAULT 0` | Số lượt đã dùng trong ngày hiện tại |
| `daily_pages_limit` | `integer` | `NOT NULL DEFAULT 100` | Số trang tối đa mỗi ngày |
| `daily_pages_used` | `integer` | `NOT NULL DEFAULT 0` | Số trang đã xử lý trong ngày |
| `quota_reset_date` | `date` | `NOT NULL DEFAULT CURRENT_DATE` | Ngày reset quota gần nhất |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` | Thời điểm tạo |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` | Thời điểm cập nhật |

- **RLS**: User chỉ `SELECT` và `UPDATE` (các trường profile cơ bản, không tự sửa limit/used) dòng có `id = auth.uid()`. Việc trừ quota thực hiện qua Backend (service role / RPC bảo mật).

#### 2. `extraction_jobs` (Quản lý tiến độ & log bóc tách tài liệu)
| Cột | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả |
| --- | --- | --- | --- |
| `id` | `uuid` | `PRIMARY KEY DEFAULT gen_random_uuid()` | `job_id` dùng cho polling |
| `user_id` | `uuid` | `NOT NULL REFERENCES profiles(id) ON DELETE CASCADE` | Người tạo job |
| `quiz_id` | `uuid` | `NULL REFERENCES quizzes(id) ON DELETE SET NULL` | Quiz được tạo sau khi bóc tách xong |
| `file_name` | `text` | `NOT NULL` | Tên file gốc |
| `storage_path` | `text` | `NOT NULL` | Đường dẫn trong Private Storage Bucket |
| `source_file_type` | `text` | `NOT NULL CHECK (source_file_type IN ('pdf','docx','image'))` | Loại file đã xác thực MIME |
| `mime_type` | `text` | `NOT NULL` | MIME type thật (magic bytes) |
| `file_size_bytes` | `bigint` | `NOT NULL` | Dung lượng file (bytes) |
| `status` | `text` | `NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','processing','completed','failed'))` | Trạng thái xử lý |
| `total_pages` | `integer` | `NOT NULL DEFAULT 1` | Tổng số trang |
| `processed_pages` | `integer` | `NOT NULL DEFAULT 0` | Số trang đã xử lý |
| `progress_percent` | `integer` | `NOT NULL DEFAULT 0 CHECK (progress_percent BETWEEN 0 AND 100)` | Phần trăm tiến độ |
| `current_step` | `text` | `NULL` | Mô tả bước hiện tại |
| `prompt_tokens` | `integer` | `NOT NULL DEFAULT 0` | Log số input token Gemini |
| `candidates_tokens` | `integer` | `NOT NULL DEFAULT 0` | Log số output token Gemini |
| `total_tokens` | `integer` | `NOT NULL DEFAULT 0` | Tổng token tiêu thụ |
| `model_used` | `text` | `NULL` | Giá trị `GEMINI_MODEL` thực tế đã dùng |
| `error_code` | `text` | `NULL` | Mã lỗi nếu thất bại |
| `error_message` | `text` | `NULL` | Thông điệp lỗi |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` | Thời điểm tạo |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` | Thời điểm cập nhật |

- **Index**: `(user_id, created_at DESC)`, `(status)`.
- **RLS**: User chỉ `SELECT` các job có `user_id = auth.uid()`. Ghi/cập nhật trạng thái qua Backend.

#### 3. `quizzes` (Bộ đề kiểm tra / ôn tập)
| Cột | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả |
| --- | --- | --- | --- |
| `id` | `uuid` | `PRIMARY KEY DEFAULT gen_random_uuid()` | ID bộ đề |
| `owner_id` | `uuid` | `NOT NULL REFERENCES profiles(id) ON DELETE CASCADE` | Chủ sở hữu |
| `title` | `text` | `NOT NULL` | Tên bộ đề |
| `subject_tag` | `text` | `NULL` | Nhãn môn học / chủ đề |
| `description` | `text` | `NULL` | Mô tả bộ đề |
| `default_time_limit` | `integer` | `NULL CHECK (default_time_limit IS NULL OR default_time_limit > 0)` | Thời gian làm bài mặc định (giây) |
| `mode_default` | `text` | `NOT NULL DEFAULT 'practice' CHECK (mode_default IN ('practice','exam'))` | Chế độ mặc định |
| `is_public` | `boolean` | `NOT NULL DEFAULT false` | Cho phép chia sẻ công khai qua link/code |
| `share_code` | `text` | `UNIQUE NULL` | Mã chia sẻ ngắn duy nhất |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` | Thời điểm tạo |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` | Thời điểm cập nhật |

- **Index**: `(owner_id, updated_at DESC)`, `UNIQUE (share_code) WHERE share_code IS NOT NULL`, `(subject_tag)`.
- **RLS**:
  - `SELECT`: `owner_id = auth.uid() OR is_public = true`.
  - `INSERT` / `UPDATE` / `DELETE`: chỉ `owner_id = auth.uid()`.

#### 4. `questions` (Câu hỏi trong bộ đề)
| Cột | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả |
| --- | --- | --- | --- |
| `id` | `uuid` | `PRIMARY KEY DEFAULT gen_random_uuid()` | ID câu hỏi |
| `quiz_id` | `uuid` | `NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE` | Thuộc bộ đề nào |
| `order_index` | `integer` | `NOT NULL` | Thứ tự câu hỏi trong đề |
| `question_type` | `text` | `NOT NULL CHECK (question_type IN ('single_choice','multiple_choice','true_false','short_answer'))` | Loại câu hỏi |
| `stem` | `text` | `NOT NULL` | Nội dung câu hỏi (Markdown + LaTeX) |
| `options` | `jsonb` | `NOT NULL DEFAULT '[]'::jsonb` | Danh sách lựa chọn `{id, label, content}` |
| `correct_answers` | `jsonb` | `NOT NULL DEFAULT '[]'::jsonb` | Mảng đáp án đúng (ẩn ở Exam Mode) |
| `explanation` | `text` | `NULL` | Cache lời giải thích AI (on-demand) hoặc do user nhập |
| `image_url` | `text` | `NULL` | Storage path nội bộ trong Private Bucket (Backend ký thành Signed URL khi trả API) |
| `source_page` | `integer` | `NULL` | Trang gốc trong tài liệu nguồn |
| `confidence_level` | `text` | `NOT NULL DEFAULT 'high' CHECK (confidence_level IN ('high','medium','low'))` | Độ tự tin của AI khi bóc tách |
| `needs_review` | `boolean` | `NOT NULL DEFAULT false` | Đánh dấu câu hỏi cần người dùng kiểm tra lại |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` | Thời điểm tạo |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` | Thời điểm cập nhật |

- **Index**: `(quiz_id, order_index)`.
- **RLS**:
  - `SELECT`: Chủ sở hữu quiz (`quizzes.owner_id = auth.uid()`) được đọc trực tiếp; với người dùng khác làm bài qua quiz public, **khuyến nghị đọc thông qua Backend API** để đảm bảo `Exam Mode` tuyệt đối không lộ `correct_answers`.
  - `INSERT` / `UPDATE` / `DELETE`: chỉ chủ sở hữu quiz (`EXISTS (SELECT 1 FROM quizzes q WHERE q.id = quiz_id AND q.owner_id = auth.uid())`).

#### 5. `attempts` (Lượt làm bài kiểm tra / ôn tập)
| Cột | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả |
| --- | --- | --- | --- |
| `id` | `uuid` | `PRIMARY KEY DEFAULT gen_random_uuid()` | ID lượt làm bài |
| `quiz_id` | `uuid` | `NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE` | Bộ đề được làm |
| `user_id` | `uuid` | `NOT NULL REFERENCES profiles(id) ON DELETE CASCADE` | Người làm bài |
| `mode` | `text` | `NOT NULL CHECK (mode IN ('practice','exam'))` | Chế độ làm bài |
| `status` | `text` | `NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress','submitted'))` | Trạng thái lượt làm |
| `time_limit_seconds` | `integer` | `NULL` | Giới hạn thời gian áp dụng cho lượt làm |
| `total_questions` | `integer` | `NOT NULL DEFAULT 0` | Tổng số câu hỏi |
| `correct_count` | `integer` | `NOT NULL DEFAULT 0` | Số câu đúng |
| `score` | `numeric(5,2)` | `NULL` | Điểm thang 0–100 (tính khi nộp bài) |
| `started_at` | `timestamptz` | `NOT NULL DEFAULT now()` | Thời điểm bắt đầu |
| `submitted_at` | `timestamptz` | `NULL` | Thời điểm nộp bài |

- **Index**: `(user_id, started_at DESC)`, `(quiz_id, user_id)`.
- **RLS**: User chỉ `SELECT` / `INSERT` / `UPDATE` các lượt làm bài của chính mình (`user_id = auth.uid()`).

#### 6. `attempt_answers` (Chi tiết câu trả lời của từng lượt làm bài)
| Cột | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả |
| --- | --- | --- | --- |
| `id` | `uuid` | `PRIMARY KEY DEFAULT gen_random_uuid()` | ID bản ghi trả lời |
| `attempt_id` | `uuid` | `NOT NULL REFERENCES attempts(id) ON DELETE CASCADE` | Thuộc lượt làm bài nào |
| `question_id` | `uuid` | `NOT NULL REFERENCES questions(id) ON DELETE CASCADE` | Câu hỏi tương ứng |
| `selected_answers` | `jsonb` | `NOT NULL DEFAULT '[]'::jsonb` | Mảng đáp án user đã chọn/nhập |
| `is_correct` | `boolean` | `NULL` | Kết quả chấm điểm (chỉ tính sau khi chấm) |
| `answered_at` | `timestamptz` | `NOT NULL DEFAULT now()` | Thời điểm trả lời |

- **Unique Constraint**: `UNIQUE (attempt_id, question_id)`.
- **Index**: `(attempt_id)`.
- **RLS**: User chỉ truy cập các dòng có `EXISTS (SELECT 1 FROM attempts a WHERE a.id = attempt_id AND a.user_id = auth.uid())`.

---

### 3.3. Supabase Private Storage Policy
- **Bucket name**: `studycorner-uploads` (`public = false`).
- **Cấu trúc path chuẩn**:
  - File gốc upload: `{user_id}/jobs/{job_id}/{sanitized_filename}`
  - Ảnh câu hỏi trích xuất: `{user_id}/quizzes/{quiz_id}/q-{question_id}.png`
- **Truy cập**: Mọi client truy cập ảnh/file **BẮT BUỘC** dùng Signed URL ngắn hạn (`SIGNED_URL_TTL_SECONDS`, mặc định 600 giây) do Backend cấp sau khi kiểm tra quyền.

---

## Changelog

### [2026-12-22] — Bước 3 (Slice 2: Document Upload & Gemini Extraction Pipeline)
- **`ExtractionStatus`**: Bổ sung trạng thái `"pending"` (khởi tạo job chờ worker chạy) và `"review_ready"` (đã bóc tách xong vào `raw_extracted_json`, sẵn sàng cho bước duyệt/chỉnh sửa) bên cạnh `"queued"`, `"processing"`, `"completed"`, `"failed"`.
- **Bảng `extraction_jobs`** (Migration `003_extraction_pipeline.sql`):
  - Thêm cột `raw_extracted_json jsonb NULL` lưu kết quả `ExtractionResultSchema` sau khi gộp và đánh số lại câu hỏi.
  - Cập nhật ràng buộc `status` cho phép `('pending', 'queued', 'processing', 'review_ready', 'completed', 'failed')`.
  - Bổ sung RLS policy `INSERT` và `DELETE` cho chủ sở hữu (`user_id = auth.uid()`) để Frontend có thể khởi tạo record job `pending` sau khi upload file vào Private Storage và xóa lịch sử tải lên của chính mình.
- **API Endpoints Slice 2**:
  - `POST /api/extraction/jobs` (nhận `job_id`, đẩy vào `BackgroundTasks`, trả `status = "pending"`).
  - `GET /api/extraction/jobs/{job_id}` (polling tiến độ `status`, `progress_percent`, `processed_pages`, `total_pages`, `error_message`).
  - `POST /api/extraction/jobs/{job_id}/retry` (chạy lại job bị `failed`).
- **`QuestionSchema`**: Câu hỏi trắc nghiệm có dưới 2 lựa chọn được phép tồn tại trong `raw_extracted_json` **chỉ khi** `needs_review = true` để người dùng bổ sung ở bước review.

### [2026-12-22] — Bổ sung Google OAuth & Role Admin (`003_admin_role_and_oauth.sql`)
- **Bảng `profiles`**:
  - Thêm cột `role text NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin'))`.
  - Tạo hàm helper `public.is_admin()` (`SECURITY DEFINER`, `search_path = public`) để kiểm tra quyền admin trong RLS không gây đệ quy vô hạn.
  - Cập nhật trigger `protect_profile_quota_columns()` và RLS policy `WITH CHECK` cấm tuyệt đối user thường tự nâng quyền `role` hoặc sửa quota.
  - Cập nhật trigger `handle_new_user()` hỗ trợ trích xuất `full_name` và `avatar_url`/`picture` từ Google OAuth `raw_user_meta_data`.
- **Admin API Endpoints** (yêu cầu `require_admin`, trả `403 FORBIDDEN` nếu `role != 'admin'`):
  - `GET /api/admin/overview`
  - `GET /api/admin/users` (phân trang `page`/`page_size` & tìm kiếm `search`)
  - `PATCH /api/admin/users/{user_id}` (cập nhật `daily_page_quota` / `daily_extraction_limit` / `role`)
  - `GET /api/admin/jobs` (lọc theo `status`) & `POST /api/admin/jobs/cleanup` (kích hoạt dọn rác job quá hạn).


---

## Cập nhật Schema — Câu tự luận có Tình huống (Scenario + Sub-questions) (2026-12-23)

- **Migration:** `supabase/migrations/006_scenario_and_subquestions.sql` (kế tiếp `005_long_answer_question_type.sql`).
- **Enum `QuestionType`:** `"single_choice" | "multiple_choice" | "true_false" | "short_answer" | "long_answer"`.
- **Các cột bổ sung trên bảng `public.questions`:**
  - `context_text TEXT NULL`: lưu nguyên văn đoạn tình huống / đề bài chung (`Scenario` + bản dịch nếu có).
  - `sub_questions JSONB NOT NULL DEFAULT '[]'::jsonb`: mảng `SubQuestionSchema` gồm `{ "label": string, "prompt": string, "answer": string, "translation": string | null }`.
  - `review_reason TEXT NULL`: lưu lý do cụ thể khi `needs_review = true`.
- **Bảo mật Exam Mode (`QuestionForExamSchema` / `SubQuestionForExamSchema`):**
  - Khi `mode == "exam"`, API `POST /api/quizzes/{quiz_id}/start` loại bỏ hoàn toàn `correct_answers`, `explanation`, và cả `answer` + `translation` trong từng phần tử của `sub_questions`.


---

## Cập nhật Schema — Chấm điểm Hybrid 2 tầng (`attempt_answers`) (2026-12-23)

- **Migration:** `supabase/migrations/007_hybrid_grading_columns.sql`.
- **Enum `GradingStatus`:** `"exact_match" | "semantic_match" | "partial" | "incorrect"`.
- **Các cột bổ sung trên bảng `public.attempt_answers`:**
  - `grading_status TEXT NULL`: `'exact_match' | 'semantic_match' | 'partial' | 'incorrect'`.
  - `ai_feedback TEXT NULL`: nhận xét ngắn gọn bằng tiếng Việt (tối đa 1–2 câu) giải thích lý do đạt yêu cầu hoặc thiếu ý nào.
  - `sub_results JSONB NULL`: mảng `SubQuestionGradeResult` gồm `{ "label": string, "is_correct": boolean, "grading_status": GradingStatus, "ai_feedback": string | null }`.


---

## Bổ Sung V2 — Bảng `public.flashcard_reviews` (Migration `012_flashcard_reviews.sql`)

Lưu tiến độ lặp lại ngắt quãng theo thuật toán **SM-2** cho từng cặp `(user_id, question_id)`:

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
| --- | --- | --- | --- |
| `id` | `uuid` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Khóa chính |
| `user_id` | `uuid` | `NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE` | Chủ sở hữu tiến độ ôn |
| `quiz_id` | `uuid` | `NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE` | Bộ đề chứa câu hỏi |
| `question_id` | `uuid` | `NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE` | Câu hỏi tương ứng |
| `ease_factor` | `numeric(4,2)` | `NOT NULL DEFAULT 2.50 CHECK (ease_factor >= 1.30)` | Hệ số dễ nhớ SM-2 |
| `interval_days` | `integer` | `NOT NULL DEFAULT 0 CHECK (interval_days >= 0)` | Số ngày tới lần ôn kế tiếp |
| `repetitions` | `integer` | `NOT NULL DEFAULT 0 CHECK (repetitions >= 0)` | Số lần nhớ liên tiếp |
| `next_review_at` | `timestamptz` | `NOT NULL DEFAULT now()` | Thời điểm đến hạn ôn tiếp theo |
| `last_reviewed_at` | `timestamptz` | `NULL` | Thời điểm ôn gần nhất |

- **Unique constraint:** `UNIQUE (user_id, question_id)`.
- **Indexes:** `(user_id, next_review_at)` và `(user_id, quiz_id)`.
- **RLS:** Bật chặt trên `public.flashcard_reviews`, `REVOKE ALL` từ `anon`; `authenticated` chỉ được `SELECT / INSERT / UPDATE / DELETE` các dòng có `user_id = auth.uid()`.


---

## Bổ Sung V2 Đợt 1/3 — AI Explanation Cache, Cheat Sheet & `public.user_question_annotations` (Migration `013_ai_cache_cheatsheet_annotations.sql`)

- **`public.questions`:** Bổ sung `ai_explanation TEXT NULL`, `ai_explanation_updated_at TIMESTAMPTZ NULL`.
- **`public.quizzes`:** Bổ sung `cheat_sheet_md TEXT NULL` (bảng tóm tắt ý chính Markdown + KaTeX).
- **`public.user_question_annotations`:**

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
| --- | --- | --- | --- |
| `id` | `uuid` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Khóa chính |
| `user_id` | `uuid` | `NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE` | Chủ sở hữu ghi chú/câu tủ |
| `quiz_id` | `uuid` | `NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE` | Bộ đề |
| `question_id` | `uuid` | `NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE` | Câu hỏi |
| `is_bookmarked` | `boolean` | `NOT NULL DEFAULT false` | Cờ đánh dấu câu tủ |
| `note` | `text` | `NULL CHECK (note IS NULL OR char_length(note) <= 2000)` | Ghi chú cá nhân |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` | Tự động cập nhật qua trigger |

- **Unique & Indexes:** `UNIQUE (user_id, question_id)`, `(user_id, quiz_id)`, partial index `(user_id, updated_at DESC) WHERE is_bookmarked = true`.
- **RLS & GRANT:** Bật RLS chỉ cho phép `user_id = auth.uid()`; `REVOKE ALL` từ `anon`; `GRANT ALL TO service_role`; `GRANT SELECT, INSERT, UPDATE, DELETE TO authenticated`.


---

## Bổ sung Đợt 2/3 — Chia sẻ nhóm (`visibility`, `share_code`, `quiz_access_grants`) — `014_share_groups_mixer_export.sql`

### Cột bổ sung trên `public.quizzes`
- `visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'unlisted', 'public'))` — đồng bộ từ `is_public = true` sang `'public'`, giữ tương thích ngược với cột `is_public`.
- `share_code VARCHAR(12) UNIQUE NULL` — mã mời 6 ký tự dễ đọc (loại bỏ `0/O/1/I`) được sinh tự động khi bật `unlisted` hoặc `public`.

### Bảng mới `public.quiz_access_grants`
Lưu quyền truy cập các bộ đề `unlisted`/`public` mà người dùng đã tham gia bằng mã hoặc link mời (`/join?code=...`):
- `user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE`
- `quiz_id UUID NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE`
- `granted_at TIMESTAMPTZ NOT NULL DEFAULT now()`
- `PRIMARY KEY (user_id, quiz_id)`
- **RLS & Grants:** Bật RLS (`user_id = auth.uid()`), `GRANT ALL TO service_role`, `GRANT SELECT, INSERT, DELETE TO authenticated`.
- **Cập nhật RLS `SELECT`** của `public.quizzes` và `public.questions`: cho phép truy cập nếu là chủ sở hữu, `is_public = true` (`visibility = 'public'`), HOẶC có bản ghi tương ứng trong `public.quiz_access_grants`.


---

## Bổ sung Đợt 3/3 — Theo dõi lượt gọi Gemini (`ai_usage_logs`) — `015_ai_usage_logs.sql`

### Bảng mới `public.ai_usage_logs`
Ghi nhận nhẹ mọi lượt gọi Gemini thật (không ghi khi trúng cache DB) để theo dõi ngưỡng Free Tier và top người dùng AI:
- `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
- `user_id UUID NULL REFERENCES auth.users(id) ON DELETE SET NULL`
- `action TEXT NOT NULL CHECK (action IN ('extract_exam', 'generate_theory', 'grade_batch', 'explain', 'cheat_sheet'))`
- `model_name TEXT NOT NULL`
- `status TEXT NOT NULL CHECK (status IN ('success', 'rate_limited', 'error'))`
- `input_tokens INTEGER NULL`
- `output_tokens INTEGER NULL`
- `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`
- **Indexes:** `(created_at DESC)`, `(user_id, created_at DESC)`.
- **RLS & Grants:** Bật RLS (`public.is_admin()`), `GRANT ALL TO service_role`, `GRANT SELECT TO authenticated`.


---

## Bổ sung Học nhóm tương tác — Live Quiz Battle & Mẹo nhớ cộng đồng (`016_live_battle_and_mnemonics.sql`)

### 1. Live Quiz Battle
- **`public.battle_rooms`**: `id`, `room_code VARCHAR(8) UNIQUE`, `quiz_id`, `host_user_id`, `status` (`waiting` | `in_progress` | `finished`), `question_ids JSONB`, `current_question_index`, `time_per_question_sec` (10–60s), `question_started_at`, `created_at`.
- **`public.battle_participants`**: `PRIMARY KEY (room_id, user_id)`, `display_name`, `score`, `correct_count`, `joined_at`.
- **`public.battle_answers`**: `id`, `room_id`, `user_id`, `question_id`, `selected_answer`, `is_correct`, `time_taken_ms`, `points_earned`, `created_at`, `UNIQUE (room_id, user_id, question_id)`.
- **Realtime:** Bật `supabase_realtime` publication cho `public.battle_rooms` và `public.battle_participants`.
- **RLS & Grants:** Bật RLS trên cả 3 bảng (người trong phòng hoặc host được `SELECT`; mọi ghi điểm/chuyển câu đi qua Backend `service_role`), `GRANT ALL` cho `service_role` và `GRANT SELECT, INSERT, UPDATE, DELETE` cho `authenticated`.

### 2. Mẹo nhớ cộng đồng (Mnemonics)
- **`public.question_mnemonics`**: `id`, `quiz_id`, `question_id`, `user_id`, `author_name`, `content` (3–500 ký tự), `upvotes_count`, `created_at`.
- **`public.mnemonic_upvotes`**: `PRIMARY KEY (mnemonic_id, user_id)`, `created_at`.
- **RLS & Grants:** Bật RLS (user có quyền xem bộ đề được `SELECT`; chỉ tác giả hoặc Admin được `DELETE`), `GRANT ALL` cho `service_role` và `GRANT SELECT, INSERT, UPDATE, DELETE` cho `authenticated`.


---

## Bổ sung Đồng hồ Pomodoro & Lưu nháp Offline (`017_pomodoro_and_offline_sync.sql`)

### 1. `public.study_focus_sessions`
- `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
- `user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE`
- `quiz_id UUID NULL REFERENCES public.quizzes(id) ON DELETE SET NULL`
- `duration_minutes INTEGER NOT NULL CHECK (duration_minutes BETWEEN 1 AND 180)`
- `mode TEXT NOT NULL DEFAULT 'pomodoro' CHECK (mode IN ('pomodoro', 'custom'))`
- `client_event_id VARCHAR(64) NULL` — chống ghi trùng khi đồng bộ offline (`UNIQUE (user_id, client_event_id)`).
- `completed_at TIMESTAMPTZ NOT NULL DEFAULT now()`
- Index: `(user_id, completed_at DESC)`.

### 2. `public.sync_processed_events`
- `PRIMARY KEY (user_id, client_event_id)`
- `event_type TEXT NOT NULL CHECK (event_type IN ('flashcard_review', 'focus_session', 'annotation'))`
- `processed_at TIMESTAMPTZ NOT NULL DEFAULT now()`
- Đảm bảo `POST /api/sync/batch` mang tính **idempotent** (không tính lặp SM-2 hoặc tạo trùng phiên Pomodoro khi mạng chập chờn).
- **RLS & Grants:** Bật RLS (`user_id = auth.uid()`), `GRANT ALL` cho `service_role` và `GRANT SELECT, INSERT, UPDATE, DELETE` cho `authenticated` trên cả 2 bảng.
