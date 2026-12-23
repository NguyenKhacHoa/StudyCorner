# StudyCorner — Kiến Trúc Hệ Thống & Cấu Trúc Thư Mục (`ARCHITECTURE.md`)

> Tài liệu mô tả kiến trúc tổng thể, luồng dữ liệu chính và cấu trúc thư mục chuẩn của dự án **StudyCorner**.

---

## 1. Tổng Quan Kiến Trúc

**StudyCorner** là ứng dụng web học tập cho phép người dùng tải lên tài liệu đề thi/ôn tập (`.docx`, `.pdf`, và hình ảnh `.png`/`.jpg`/`.webp`), tự động bóc tách thành bộ câu hỏi trắc nghiệm/tự luận ngắn bằng **Google Gemini API** (`google-genai`), chỉnh sửa/duyệt lại các câu hỏi có độ tin cậy thấp, và luyện tập theo hai chế độ **Practice Mode** và **Exam Mode**.

```mermaid
flowchart LR
    U[User Browser] -->|HTTPS + Supabase JWT| FE[Next.js 16 Frontend]
    FE -->|Auth & Direct Read/Signed URL| SB[(Supabase: Auth / Postgres RLS / Private Storage)]
    FE -->|REST API + Bearer JWT| BE[FastAPI Backend]
    BE -->|Verify JWT & Query/Write| SB
    BE -->|BackgroundTasks: Parse & Chunk| PARSER[PyMuPDF / python-docx / Pillow]
    PARSER -->|Chunks + Structured Schema| GEMINI[Google Gemini API]
    GEMINI -->|Validated JSON| BE
```

### Nguyên tắc phân tách trách nhiệm
1. **Frontend (`frontend/`)**:
   - Next.js 16 (App Router, TypeScript strict).
   - Quản lý Auth session qua Supabase Auth.
   - Gọi FastAPI Backend cho các thao tác nghiệp vụ nhạy cảm: upload & khởi tạo job bóc tách, polling job, lấy đề ở `Exam Mode` (đã lọc bỏ đáp án), nộp bài & chấm điểm, gọi AI giải thích đáp án on-demand.
   - Validate mọi API payload bằng **Zod**.
   - Áp dụng **Headless Pattern**: toàn bộ logic nằm ở `src/hooks/` và `src/lib/`, component UI thuần hiển thị để tránh xung đột với hệ thống UI/UX bên ngoài của người dùng.
2. **Backend (`backend/`)**:
   - Python 3.12+ & FastAPI.
   - Xác thực JWT từ Supabase trên mọi endpoint cần đăng nhập.
   - Kiểm tra MIME thật, kích thước file, số trang tối đa và quota ngày của user.
   - Tách văn bản / render trang ảnh bằng PyMuPDF (`fitz`), `python-docx`, `Pillow`.
   - Chia chunk PDF và gọi `google-genai` trong `BackgroundTasks` (MVP) kèm retry/backoff và log token.
   - Lưu file gốc & ảnh cắt câu hỏi vào **Supabase Private Storage**, chỉ phát hành **Signed URL ngắn hạn**.
3. **Database & Storage (Supabase)**:
   - PostgreSQL với **RLS bật trên toàn bộ bảng**.
   - Private Storage Bucket (`studycorner-uploads`) lưu file nguồn và hình ảnh đính kèm câu hỏi.

---

## 2. Luồng Nghiệp Vụ Chính (Core Flows)

### 2.1. Luồng Upload & Bóc Tách Tài Liệu (Async Job + Polling)
```mermaid
sequenceDiagram
    participant U as User (FE)
    participant BE as FastAPI Backend
    participant ST as Supabase Private Storage
    participant DB as Supabase Postgres
    participant AI as Gemini API

    U->>BE: POST /api/v1/extractions (file)
    BE->>BE: Check JWT, daily quota, real MIME, max size, max pages
    BE->>ST: Upload file to private bucket
    BE->>DB: Insert extraction_jobs (status=queued)
    BE-->>U: 202 Accepted { job_id, status: "queued" }
    BE->>BE: BackgroundTasks: parse & chunk (3-5 pages/chunk)
    loop For each chunk
        BE->>AI: Call GEMINI_MODEL with Structured Output Schema
        Note over BE,AI: Retry 429/503 (max 3, exp backoff)<br/>Retry invalid JSON schema (max 2)
        BE->>DB: Update progress_percent, processed_pages, token usage
    end
    BE->>DB: Create draft quiz + questions (flag low confidence as needs_review=true)
    BE->>DB: Update extraction_jobs (status=completed, quiz_id)
    loop Polling (TanStack Query)
        U->>BE: GET /api/v1/extractions/{job_id}
        BE-->>U: { status, progress_percent, current_step, quiz_id }
    end
```

### 2.2. Luồng Làm Bài: Practice Mode vs Exam Mode
- **Practice Mode (`mode = "practice"`)**:
  - Người dùng làm từng câu, có thể xem đáp án đúng ngay sau khi chọn, và bấm nút **"Giải thích bằng AI"** (on-demand).
  - Nếu `questions.explanation` đã có trong DB → trả ngay từ cache, **không gọi Gemini**.
  - Nếu `questions.explanation` là `null` → Backend gọi Gemini, lưu vào `questions.explanation`, rồi trả về Frontend.
- **Exam Mode (`mode = "exam"`)**:
  - Frontend khởi tạo lượt thi (`POST /api/v1/quizzes/{quiz_id}/attempts` với `mode: "exam"`).
  - Backend trả danh sách câu hỏi qua DTO `ExamQuestionPublic` — **TUYỆT ĐỐI KHÔNG** có `correct_answers` và `explanation`.
  - Timer chạy ở hook FE, đồng thời Backend kiểm tra `started_at` và `time_limit_seconds` khi nộp bài.
  - Khi nộp bài (`POST /api/v1/attempts/{attempt_id}/submit`), Backend chấm điểm toàn bộ câu trả lời, lưu vào `attempt_answers` & cập nhật `attempts` (`score`, `submitted_at`), sau đó mới trả kết quả chi tiết kèm `correct_answers` và `explanation` (nếu đã cache).

### 2.3. Chia Sẻ Quiz (`is_public` & `share_code`)
- Chủ sở hữu quiz có thể bật `is_public = true` để tạo/kích hoạt `share_code` duy nhất.
- Người dùng khác có thể truy cập làm bài thông qua `share_code` mà không có quyền sửa/xóa quiz gốc (được bảo vệ bởi RLS + Backend authorization).

---

## 3. Cấu Trúc Thư Mục Dự Án

```text
StudyCorner/
├── docs/
│   ├── RULES.md                     # Quy tắc bắt buộc cho AI Agent
│   ├── ARCHITECTURE.md              # Kiến trúc hệ thống & cấu trúc thư mục
│   ├── SCHEMA.md                    # Single Source of Truth: JSON Schema + Supabase DB
│   └── PROGRESS.md                  # Nhật ký tiến độ (append-only)
├── docker-compose.yml               # Orchestration cho FE, BE (và cấu hình local dev)
├── .env.example                     # Biến môi trường mẫu ở mức root (nếu dùng compose)
│
├── frontend/                        # Next.js 16 (App Router, TypeScript strict)
│   ├── package.json
│   ├── tsconfig.json                # strict: true
│   ├── vitest.config.ts
│   ├── .env.local.example           # Chỉ chứa NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, NEXT_PUBLIC_API_BASE_URL
│   └── src/
│       ├── app/                     # Next.js App Router pages & layouts
│       │   ├── layout.tsx
│       │   ├── page.tsx
│       │   ├── (auth)/              # Login / Register / Callback
│       │   ├── dashboard/           # Danh sách quiz & lịch sử upload
│       │   ├── upload/              # Upload tài liệu + theo dõi tiến độ bóc tách
│       │   ├── quizzes/
│       │   │   └── [id]/
│       │   │       ├── edit/        # Chỉnh sửa & duyệt câu hỏi (needs_review)
│       │   │       └── play/        # Màn hình làm bài (Practice / Exam)
│       │   └── share/
│       │       └── [code]/          # Làm bài qua share_code
│       ├── components/              # Pure presentational UI (nhận props, không chứa business logic)
│       │   ├── common/              # AsyncStateWrapper (Loading/Progress/Empty/Error+Retry)
│       │   ├── math/                # MathMarkdownRenderer (bọc trong .quiz-math-content)
│       │   ├── upload/
│       │   ├── quiz-editor/
│       │   └── quiz-player/
│       ├── hooks/                   # Headless Logic Layer
│       │   ├── useExtractionJob.ts  # Upload + TanStack Query polling
│       │   ├── useQuizPlay.ts       # State làm bài, shuffle, điều hướng câu
│       │   ├── useExamTimer.ts      # Đồng hồ đếm ngược Exam Mode
│       │   ├── useExplanation.ts    # Gọi on-demand AI explanation
│       │   └── useQuizzes.ts        # CRUD quizzes & attempts
│       ├── lib/                     # Pure utilities, API client, Zod schemas
│       │   ├── schemas/             # Zod schemas khớp 1-1 với docs/SCHEMA.md
│       │   ├── api/                 # Typed fetch wrapper (gắn Supabase JWT)
│       │   ├── supabase/            # Supabase browser/server clients
│       │   └── quiz-utils.ts        # Shuffle deterministic/random, chấm điểm Practice Mode
│       └── styles/
│           └── quiz-math.css        # CSS cô lập cho .quiz-math-content & KaTeX (KHÔNG sửa :root/@theme)
│
├── backend/                         # Python 3.12+ FastAPI
│   ├── pyproject.toml
│   ├── Dockerfile
│   ├── .env.example                 # Chứa GEMINI_API_KEY, GEMINI_MODEL, SUPABASE_*, limits
│   ├── app/
│   │   ├── main.py                  # FastAPI app entrypoint, CORS, exception handlers
│   │   ├── core/
│   │   │   ├── config.py            # Pydantic Settings (đọc .env, không hardcode model)
│   │   │   ├── auth.py              # Verify Supabase JWT
│   │   │   └── logging.py           # Structured logging (token, pages, job_id)
│   │   ├── schemas/                 # Pydantic v2 models khớp 1-1 với docs/SCHEMA.md
│   │   │   ├── common.py
│   │   │   ├── extraction.py
│   │   │   ├── quiz.py
│   │   │   └── attempt.py
│   │   ├── services/
│   │   │   ├── file_validator.py    # Kiểm tra magic bytes MIME, max size, max pages
│   │   │   ├── document_parser.py   # PyMuPDF (fitz), python-docx, Pillow + chunking
│   │   │   ├── gemini_client.py     # google-genai wrapper + backoff (3x) + schema retry (2x)
│   │   │   ├── extraction_worker.py # BackgroundTasks pipeline
│   │   │   ├── storage_service.py   # Supabase Private Storage + Signed URL ngắn hạn
│   │   │   ├── grading_service.py   # Chấm điểm Exam Mode ở Backend
│   │   │   └── explanation_service.py # On-demand explanation + DB cache
│   │   ├── repositories/            # Tương tác Supabase/Postgres
│   │   └── api/
│   │       └── v1/
│   │           ├── router.py
│   │           ├── extractions.py
│   │           ├── quizzes.py
│   │           ├── questions.py
│   │           └── attempts.py
│   └── tests/                       # Pytest unit & integration tests
│       ├── conftest.py
│       ├── test_file_validator.py
│       ├── test_gemini_retry.py
│       ├── test_grading_service.py
│       └── test_exam_mode_security.py
│
└── supabase/
    └── migrations/                  # SQL migrations cho tables, indexes, triggers, RLS policies
```

---

## 4. Biến Môi Trường (Environment Variables)

### 4.1. Backend (`backend/.env`) — TUYỆT ĐỐI BÍ MẬT
| Biến | Mô tả |
| --- | --- |
| `GEMINI_API_KEY` | Khóa API Google Gemini (**chỉ tồn tại ở Backend**) |
| `GEMINI_MODEL` | Tên model Gemini (ví dụ `gemini-2.5-flash`), không hardcode trong code |
| `SUPABASE_URL` | URL project Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | Service role key cho tác vụ worker/server |
| `SUPABASE_JWT_SECRET` | Secret hoặc JWKS URL để xác thực JWT từ client |
| `SUPABASE_STORAGE_BUCKET` | Tên Private Storage Bucket (mặc định `studycorner-uploads`) |
| `SIGNED_URL_TTL_SECONDS` | Thời hạn Signed URL (mặc định `600`) |
| `MAX_UPLOAD_SIZE_MB` | Dung lượng tối đa file upload (mặc định `20`) |
| `MAX_PDF_PAGES` | Số trang PDF tối đa mỗi lần upload (mặc định `50`) |
| `PDF_CHUNK_SIZE` | Số trang mỗi chunk gửi Gemini (mặc định `4`) |
| `DAILY_EXTRACTION_QUOTA` | Quota số job hoặc số trang miễn phí mỗi ngày (mặc định cấu hình theo `profiles`) |
| `ALLOWED_ORIGINS` | Danh sách origin Frontend cho CORS |

### 4.2. Frontend (`frontend/.env.local`) — CHỈ CHỨA BIẾN PUBLIC
| Biến | Mô tả |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | URL project Supabase |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Anon key (bảo vệ bằng RLS) |
| `NEXT_PUBLIC_API_BASE_URL` | Base URL của FastAPI Backend (ví dụ `http://localhost:8000`) |

> **Cảnh báo**: Cấm khai báo bất kỳ khóa bí mật nào (`GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`) tại `frontend/`.
