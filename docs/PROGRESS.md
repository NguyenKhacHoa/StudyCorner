# StudyCorner — Nhật Ký Tiến Độ (`PROGRESS.md`)

> **QUY TẮC BẮT BUỘC (APPEND-ONLY)**:  
> File này **CHỈ ĐƯỢC APPEND** thêm mục mới vào cuối file. **TUYỆT ĐỐI CẤM** ghi đè, chỉnh sửa hoặc xóa các mục lịch sử trước đó.

---

## [2026-12-22] — Bước 0: Khởi tạo Bộ Tài Liệu Nền Tảng

### Mục tiêu
Thiết lập 4 file tài liệu nền tảng trong thư mục `docs/` làm Single Source of Truth trước khi bắt đầu code ứng dụng StudyCorner.

### Công việc đã thực hiện
- Tạo [docs/RULES.md](file:///c:/Code/StudyCorner/docs/RULES.md): Ghi đầy đủ Tech Stack chuẩn và 7 nhóm quy tắc bắt buộc (Spec-Driven & Minimal Diff, Append-Only Docs, Type & Schema Safety, Gemini API Key & Cost Safety, Security & RLS, UI/UX Anti-Conflict & Headless Pattern, Verification Gate).
- Tạo [docs/ARCHITECTURE.md](file:///c:/Code/StudyCorner/docs/ARCHITECTURE.md): Mô tả kiến trúc tổng thể (Next.js 16 + FastAPI + Supabase + Gemini), sơ đồ luồng Async Extraction + Polling, phân biệt Practice Mode vs Exam Mode, cấu trúc thư mục dự án và phân tách biến môi trường FE/BE.
- Tạo [docs/SCHEMA.md](file:///c:/Code/StudyCorner/docs/SCHEMA.md): Định nghĩa Single Source of Truth cho JSON Schema (Gemini Structured Output, Extraction Job, `QuestionForExam` vs `QuestionFull`, Attempt/Grading, On-Demand Explanation, Error format) và thiết kế chi tiết 6 bảng Supabase (`profiles`, `extraction_jobs`, `quizzes`, `questions`, `attempts`, `attempt_answers`) kèm RLS và Private Storage policy.
- Tạo [docs/PROGRESS.md](file:///c:/Code/StudyCorner/docs/PROGRESS.md): Khởi tạo nhật ký tiến độ theo quy tắc append-only.

### Trạng thái Verification
- **Đã verify**: Kiểm tra đầy đủ cấu trúc 4 file trong `docs/` khớp yêu cầu Bước 0. Chưa có mã nguồn ứng dụng ở bước này.
- **Chưa verify**: `npx tsc --noEmit`, `vitest run`, `pytest` (chưa áp dụng vì Bước 0 chỉ khởi tạo tài liệu, chưa tạo project FE/BE).

### Bước tiếp theo
- Chờ người dùng duyệt 4 file tài liệu nền tảng trước khi triển khai **Bước 1** (khởi tạo khung dự án, Supabase migrations & RLS, và bộ schema Pydantic/Zod).

---

## [2026-12-22] — Bước 1: Project Skeleton, DB Migration & Shared Schemas

### Mục tiêu
Khởi tạo cấu trúc monorepo (`frontend/`, `backend/`, `supabase/migrations/`, `docker-compose.yml`), cài đặt Single Source of Truth Schema giữa Pydantic v2 và Zod/TypeScript, và viết unit tests kiểm chứng hai đầu.

### Công việc đã thực hiện
- **Frontend (`frontend/`)**:
  - Khởi tạo Next.js 16 (App Router, TypeScript `strict: true`, `noUncheckedIndexedAccess: true`), Tailwind CSS v4, TanStack Query v5, Zod, Vitest, `react-markdown`, `remark-math`, `rehype-katex`, `katex`. Không cài thêm bất kỳ UI kit hay thư viện icon nào.
  - Tạo [frontend/src/styles/quiz-math.css](file:///c:/Code/StudyCorner/frontend/src/styles/quiz-math.css) cô lập KaTeX và nội dung đề thi bên trong `.quiz-math-content`, không ghi đè `:root` hay `@theme`.
  - Tạo [frontend/.env.example](file:///c:/Code/StudyCorner/frontend/.env.example) chỉ chứa biến `NEXT_PUBLIC_*` và [frontend/Dockerfile](file:///c:/Code/StudyCorner/frontend/Dockerfile).
- **Backend (`backend/`)**:
  - Khởi tạo FastAPI + Pydantic v2 (`pyproject.toml`, `app/main.py`, `app/core/config.py`) kèm `google-genai`, `PyMuPDF`, `python-docx`, `Pillow`, `supabase`, `pytest`, `httpx`.
  - Tạo [backend/.env.example](file:///c:/Code/StudyCorner/backend/.env.example) với `GEMINI_API_KEY`, `GEMINI_MODEL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `MAX_FILE_SIZE_MB`, `MAX_PDF_PAGES`, `DAILY_PAGE_QUOTA` và [backend/Dockerfile](file:///c:/Code/StudyCorner/backend/Dockerfile) (Python 3.12-slim).
- **Database & Infra**:
  - Tạo [supabase/migrations/001_init_schema.sql](file:///c:/Code/StudyCorner/supabase/migrations/001_init_schema.sql): đủ 6 bảng (`profiles`, `quizzes`, `extraction_jobs`, `questions`, `attempts`, `attempt_answers`), bật RLS + policy chi tiết cho từng bảng (bao gồm trigger bảo vệ cột quota trên `profiles` và chặn đọc trực tiếp `questions` của non-owner để bảo vệ Exam Mode), cùng 2 Private Storage Buckets (`study-documents`, `question-images`) với policy chỉ chủ sở hữu truy cập.
  - Tạo [docker-compose.yml](file:///c:/Code/StudyCorner/docker-compose.yml) chạy đồng bộ `frontend` và `backend`.
- **Single Source of Truth Schemas & Unit Tests**:
  - Backend: [backend/app/schemas/quiz.py](file:///c:/Code/StudyCorner/backend/app/schemas/quiz.py) (`QuestionOptionSchema`, `QuestionSchema`, `QuestionForExamSchema`, `ExtractionResultSchema`, `ExtractionJobStatus`) và [backend/tests/test_quiz_schema.py](file:///c:/Code/StudyCorner/backend/tests/test_quiz_schema.py).
  - Frontend: [frontend/src/types/quiz.schema.ts](file:///c:/Code/StudyCorner/frontend/src/types/quiz.schema.ts) (Zod + inferred TypeScript types khớp 100% Backend) và [frontend/src/types/quiz.schema.test.ts](file:///c:/Code/StudyCorner/frontend/src/types/quiz.schema.test.ts).

### Trạng thái Verification
- **Đã verify**:
  - Frontend: `npx tsc --noEmit` → **PASS** (0 lỗi).
  - Frontend: `npx vitest run` → **PASS** (`19 passed`, 0 failed).
  - Backend: `.\.venv\Scripts\pytest.exe -v` → **PASS** (`12 passed`, 0 failed; chạy trên Python 3.11.9 local, Docker target Python 3.12-slim).
- **Chưa verify**:
  - Thực thi `supabase/migrations/001_init_schema.sql` trên instance Supabase thật và chạy `docker compose up` (chưa có Supabase credentials & Docker daemon run trong bước skeleton này).

### Bước tiếp theo
- Chờ người dùng duyệt kết quả Bước 1 trước khi chuyển sang **Bước 2**.

---

## [2026-12-22] — Bước 2: Auth, Profile & Quota (Slice 1)

### Mục tiêu
Triển khai luồng xác thực người dùng, bảo vệ route bằng Supabase SSR Middleware, headless hooks quản lý Auth/Profile/Quota ngày, các trang giao diện tối giản (HTML semantic + Tailwind spacing cơ bản), và migration trigger tạo profile.

### Công việc đã thực hiện
- **Supabase SSR + Client + Middleware**:
  - Cài đặt `@supabase/supabase-js` và `@supabase/ssr` trong `frontend/`.
  - Tạo [config.ts](file:///c:/Code/StudyCorner/frontend/src/lib/supabase/config.ts), [client.ts](file:///c:/Code/StudyCorner/frontend/src/lib/supabase/client.ts), [server.ts](file:///c:/Code/StudyCorner/frontend/src/lib/supabase/server.ts), [middleware.ts](file:///c:/Code/StudyCorner/frontend/src/lib/supabase/middleware.ts), [src/middleware.ts](file:///c:/Code/StudyCorner/frontend/src/middleware.ts) bảo vệ các route `/dashboard`, `/upload`, `/quizzes`, `/editor`, `/study`, `/profile` và [auth/callback/route.ts](file:///c:/Code/StudyCorner/frontend/src/app/auth/callback/route.ts).
  - Bọc `QueryProvider` ([QueryProvider.tsx](file:///c:/Code/StudyCorner/frontend/src/components/providers/QueryProvider.tsx)) trong [layout.tsx](file:///c:/Code/StudyCorner/frontend/src/app/layout.tsx).
- **Zod Schemas & Headless Hooks**:
  - Tạo [auth.schema.ts](file:///c:/Code/StudyCorner/frontend/src/types/auth.schema.ts): `LoginFormSchema`, `RegisterFormSchema`, `ForgotPasswordFormSchema`, `ResetPasswordFormSchema`, `UpdateProfileFormSchema`, `ProfileRowSchema`, và `computeDailyQuota()`.
  - Tạo [useAuth.ts](file:///c:/Code/StudyCorner/frontend/src/hooks/useAuth.ts) (đăng ký, đăng nhập, đăng xuất, gửi email quên mật khẩu, đổi mật khẩu).
  - Tạo [useProfile.ts](file:///c:/Code/StudyCorner/frontend/src/hooks/useProfile.ts) (lấy/cập nhật `display_name`, `study_goal` và tính toán hạn mức file/trang trong ngày `dailyQuota`).
- **Trang tối giản (HTML semantic + Tailwind spacing cơ bản, không hardcode màu/theme)**:
  - [/login](file:///c:/Code/StudyCorner/frontend/src/app/login/page.tsx), [/register](file:///c:/Code/StudyCorner/frontend/src/app/register/page.tsx), [/forgot-password](file:///c:/Code/StudyCorner/frontend/src/app/forgot-password/page.tsx), [/reset-password](file:///c:/Code/StudyCorner/frontend/src/app/reset-password/page.tsx), [/profile](file:///c:/Code/StudyCorner/frontend/src/app/profile/page.tsx) (đủ trạng thái Loading, Empty, Error + nút Thử lại, và thanh `<progress>` hạn mức file/trang trong ngày).
- **SQL Migration**:
  - Tạo [002_profile_trigger.sql](file:///c:/Code/StudyCorner/supabase/migrations/002_profile_trigger.sql): bổ sung cột `study_goal` (idempotent) và trigger `on_auth_user_created` tự tạo dòng `profiles` khi user mới đăng ký.
- **Unit Tests**:
  - Tạo [auth.schema.test.ts](file:///c:/Code/StudyCorner/frontend/src/types/auth.schema.test.ts) (15 test cases cho Auth/Profile Zod validation, `computeDailyQuota`, và middleware route guards).

### Trạng thái Verification
- **Đã verify**:
  - Frontend: `npx tsc --noEmit` → **PASS** (0 lỗi).
  - Frontend: `npx vitest run` → **PASS** (`2 test files`, `34 passed`, 0 failed).
- **Chưa verify**:
  - Luồng đăng ký/đăng nhập/đặt lại mật khẩu và trigger `002_profile_trigger.sql` trên instance Supabase thật (chưa cấu hình `frontend/.env.local` với Supabase project credentials).
  - `pytest` ở `backend/` (Bước 2 không chỉnh sửa mã nguồn Backend).

### Bước tiếp theo
- Chờ người dùng duyệt kết quả Bước 2 trước khi sang **Bước 3**.

---

## [2026-12-22] — Bước 3: Document Upload & Gemini Extraction Pipeline (Slice 2)

### Mục tiêu
Xây dựng trọn bộ pipeline tải tài liệu (`.docx`, `.pdf`, ảnh) lên Supabase Private Storage, tiền xử lý (kiểm tra magic bytes/dung lượng/số trang/quota, giữ metadata định dạng Word, phân loại trang PDF text/scan + chunking 5 trang/lô, nén ảnh), gọi Gemini Structured Outputs có retry/backoff & log token trong `BackgroundTasks`, cùng headless hook polling và trang `/upload` tối giản đủ 4 trạng thái.

### Công việc đã thực hiện
- **Schema & Migration**:
  - Cập nhật changelog (append-only) tại [docs/SCHEMA.md](file:///c:/Code/StudyCorner/docs/SCHEMA.md) và mở rộng `ExtractionStatus` (`pending`, `review_ready`) đồng bộ ở [backend/app/schemas/quiz.py](file:///c:/Code/StudyCorner/backend/app/schemas/quiz.py) và [frontend/src/types/quiz.schema.ts](file:///c:/Code/StudyCorner/frontend/src/types/quiz.schema.ts).
  - Tạo migration [003_extraction_pipeline.sql](file:///c:/Code/StudyCorner/supabase/migrations/003_extraction_pipeline.sql): thêm cột `raw_extracted_json jsonb`, cập nhật CHECK constraint `status`, và bổ sung RLS policy `INSERT` / `DELETE` cho chủ sở hữu trên `extraction_jobs`.
- **Backend (`backend/`)**:
  - Tạo [gemini_client.py](file:///c:/Code/StudyCorner/backend/app/services/gemini_client.py): điểm gọi `google-genai` duy nhất đọc `GEMINI_API_KEY`/`GEMINI_MODEL` từ env, ép Structured Outputs theo `ExtractionResultSchema`, exponential backoff tối đa 3 lần cho lỗi `429`/`503`, retry tối đa 2 lần kèm feedback khi JSON sai schema, ghi log `prompt_tokens`/`candidates_tokens`/`total_tokens`.
  - Tạo bộ tiền xử lý `app/services/parsers/`:
    - [validator.py](file:///c:/Code/StudyCorner/backend/app/services/parsers/validator.py): kiểm tra MIME thật bằng magic bytes (bao gồm kiểm tra `word/document.xml` bên trong DOCX), giới hạn dung lượng, số trang tối đa và `daily_quota` (có tự reset theo ngày).
    - [docx_parser.py](file:///c:/Code/StudyCorner/backend/app/services/parsers/docx_parser.py): trích xuất text đoạn văn và bảng kèm thẻ định dạng `[BOLD]`, `[UNDERLINE]`, `[COLOR:#RRGGBB]`, `[HIGHLIGHT:...]`.
    - [pdf_parser.py](file:///c:/Code/StudyCorner/backend/app/services/parsers/pdf_parser.py): dùng `PyMuPDF` tách text rõ hoặc render trang scan/nhiều công thức sang PNG chuẩn hóa, chia lô mặc định 5 trang/lô.
    - [image_parser.py](file:///c:/Code/StudyCorner/backend/app/services/parsers/image_parser.py): dùng `Pillow` xoay đúng EXIF, chuẩn hóa kích thước và nén ảnh.
  - Tạo [supabase_client.py](file:///c:/Code/StudyCorner/backend/app/core/supabase_client.py), [auth.py](file:///c:/Code/StudyCorner/backend/app/core/auth.py) (xác thực Supabase JWT), [extraction_service.py](file:///c:/Code/StudyCorner/backend/app/services/extraction_service.py) (worker tải file bằng Signed URL, parse/chunk, gọi Gemini, gộp & đánh số lại câu hỏi, tự set `needs_review = true` nếu thiếu đáp án / dưới 2 lựa chọn / `confidence_level == "low"`, lưu `raw_extracted_json`, đổi trạng thái `review_ready`), và router [extraction.py](file:///c:/Code/StudyCorner/backend/app/routers/extraction.py) (`POST /api/extraction/jobs`, `GET /api/extraction/jobs/{job_id}`, `POST /api/extraction/jobs/{job_id}/retry`) gắn vào [main.py](file:///c:/Code/StudyCorner/backend/app/main.py).
- **Frontend (`frontend/`)**:
  - Tạo [image-compress.ts](file:///c:/Code/StudyCorner/frontend/src/lib/image-compress.ts): nén ảnh phía client sang `.webp` trước khi upload.
  - Tạo [extraction-utils.ts](file:///c:/Code/StudyCorner/frontend/src/lib/extraction-utils.ts) và headless hook [useExtractionJob.ts](file:///c:/Code/StudyCorner/frontend/src/hooks/useExtractionJob.ts): upload lên Supabase Private Storage, tạo record `extraction_jobs`, gọi `POST /api/extraction/jobs`, dùng TanStack Query polling `GET /api/extraction/jobs/{job_id}` đến khi `review_ready` hoặc `failed`, hỗ trợ Retry và xem/xóa lịch sử file đã upload.
  - Tạo trang tối giản [/upload](file:///c:/Code/StudyCorner/frontend/src/app/upload/page.tsx) đầy đủ 4 trạng thái (`Loading`, `Progress` hiển thị `%` và số trang, `Empty State`, `Error State` kèm nút `Thử lại`).
- **Unit Tests**:
  - Backend: [test_docx_parser.py](file:///c:/Code/StudyCorner/backend/tests/test_docx_parser.py), [test_pdf_parser.py](file:///c:/Code/StudyCorner/backend/tests/test_pdf_parser.py), [test_gemini_client.py](file:///c:/Code/StudyCorner/backend/tests/test_gemini_client.py), [test_validator.py](file:///c:/Code/StudyCorner/backend/tests/test_validator.py), [test_extraction_service.py](file:///c:/Code/StudyCorner/backend/tests/test_extraction_service.py).
  - Frontend: [useExtractionJob.test.ts](file:///c:/Code/StudyCorner/frontend/src/hooks/useExtractionJob.test.ts).

### Trạng thái Verification
- **Đã verify (bằng unit test & mock)**:
  - Backend `.\.venv\Scripts\pytest.exe -v` → **PASS** (`28 passed`, 0 failed):
    - Đã verify bằng dữ liệu thật in-memory: `docx_parser` (nhận diện `[BOLD]`, `[UNDERLINE]`, `[COLOR:#FF0000]`, bảng, chunking), `pdf_parser` (chunking 5 trang/lô và render trang scan sang PNG), `image_parser` (resize + nén WEBP), `validator` (chặn sai MIME / file zip giả / quá dung lượng / quá số trang / vượt `daily_quota`), và `merge_and_normalize_results` (gộp, đánh số lại, auto `needs_review`).
    - Đã verify bằng **mock** SDK client: `gemini_client` (JSON hợp lệ + log token, JSON sai schema retry tối đa 2 lần, lỗi `429`/`503` exponential backoff tối đa 3 lần).
  - Frontend `npx tsc --noEmit` → **PASS** (0 lỗi).
  - Frontend `npx vitest run` → **PASS** (`3 test files`, `45 passed`, 0 failed): đã verify validation file upload, chuẩn hóa tên tệp/đường dẫn storage, logic polling dừng ở `review_ready`/`failed`, Zod schema `ExtractionJobStatusSchema`/`ExtractionJobHistoryRowSchema`, và các hàm tiện ích nén ảnh `.webp`.
- **Chưa verify (cần môi trường thật)**:
  - Gọi **Gemini API thật** với `GEMINI_API_KEY` và `GEMINI_MODEL` thật để kiểm chứng độ chính xác bóc tách đề thi tiếng Việt/LaTeX, thời gian phản hồi và token tiêu thụ thực tế.
  - Chạy luồng E2E thật giữa Frontend `/upload` ↔ Supabase Private Storage (`study-documents`) + Postgres RLS (migration `003_extraction_pipeline.sql`) ↔ FastAPI `BackgroundTasks` (chưa cấu hình credentials Supabase và `GEMINI_API_KEY` thật trong môi trường local).

### Bước tiếp theo
- Chờ người dùng kiểm tra và cấu hình `GEMINI_API_KEY` + Supabase thật nếu muốn chạy test E2E, hoặc chuyển sang **Bước 4** (Màn hình Review/Editor câu hỏi `needs_review` & lưu Quiz).

---

## [2026-12-22] — Bước 4: Quiz Review & Editor (Slice 3)

### Mục tiêu
Xây dựng component hiển thị công thức toán học an toàn XSS (`MathContent`), headless hook `useQuizEditor` hỗ trợ duyệt bản nháp từ `extraction_jobs.raw_extracted_json` hoặc chỉnh sửa bộ đề đã có (`quizzes` + `questions`), upload ảnh minh họa nén `.webp` vào Private Storage `question-images`, validate toàn bộ bằng Zod trước khi xuất bản, và trang `/editor/[id]` đủ 4 trạng thái.

### Công việc đã thực hiện
- **Component Toán học an toàn XSS**:
  - Tạo [MathContent.tsx](file:///c:/Code/StudyCorner/frontend/src/components/MathContent.tsx): sử dụng `react-markdown` + `remark-math` + `rehype-katex` (`throwOnError: false`), cô lập hoàn toàn trong `.quiz-math-content` và tuyệt đối không dùng `dangerouslySetInnerHTML`.
- **Headless Logic & Validation**:
  - Tạo [quiz-editor-utils.ts](file:///c:/Code/StudyCorner/frontend/src/lib/quiz-editor-utils.ts): các hàm thuần bất biến cho CRUD câu hỏi (`addNewQuestion`, `updateQuestionItem`, `duplicateQuestion`, `deleteQuestion`, `moveQuestion`, `reorderQuestions`), sửa/thêm/xóa lựa chọn & đổi đáp án đúng (hỗ trợ cả 1 đáp án và nhiều đáp án, `true_false`, `short_answer`), lọc `all` vs `needs_review` (`needs_review` / `confidence_level === 'low'` / thiếu đáp án / `< 2` lựa chọn), tạo storage path chuẩn cho `question-images`, và `validateBeforePublish()` validate toàn bộ metadata + từng câu hỏi bằng Zod (`QuizMetadataFormSchema`, `QuestionSchema`) kèm cảnh báo xác nhận nếu còn câu chưa chọn đáp án đúng.
  - Tạo [useQuizEditor.ts](file:///c:/Code/StudyCorner/frontend/src/hooks/useQuizEditor.ts): load dữ liệu từ `quizzes` + `questions` hoặc bản nháp `extraction_jobs.raw_extracted_json`, ký Signed URL xem trước ảnh minh họa, upload/xóa ảnh minh họa nén `.webp` vào bucket `question-images`, quản lý metadata bộ đề (`title`, `description`, `subject_tag`, `default_time_limit`, `mode_default`), và `publishQuiz()` ghi vào `quizzes` + `questions`.
- **Trang Biên tập `/editor/[id]`**:
  - Tạo [page.tsx](file:///c:/Code/StudyCorner/frontend/src/app/editor/[id]/page.tsx): giao diện tối giản tách bạch UI và logic hook, xem trước LaTeX trực tiếp qua `<MathContent />`, bộ lọc nhanh `Tất cả` / `Cần kiểm tra`, đầy đủ 4 trạng thái (`Loading`, `Progress` khi tải ảnh/xuất bản, `Empty State`, `Error State` kèm nút `Thử lại`).
- **Unit Tests**:
  - Tạo [useQuizEditor.test.ts](file:///c:/Code/StudyCorner/frontend/src/hooks/useQuizEditor.test.ts) (8 test suites phủ CRUD & đổi thứ tự câu hỏi, sửa lựa chọn & đáp án 1/nhiều, lọc câu cần kiểm tra, storage path `question-images`, và validate Zod trước khi publish).

### Trạng thái Verification
- **Đã verify**:
  - Frontend `npx tsc --noEmit` → **PASS** (0 lỗi).
  - Frontend `npx vitest run` → **PASS** (`4 test files`, `53 passed`, 0 failed).
- **Chưa verify**:
  - Lưu bộ đề (`publishQuiz`) và upload/xem trước Signed URL ảnh minh họa vào bucket `question-images` trên instance Supabase thật (chưa cấu hình credentials Supabase thật trong môi trường local).
  - `pytest` ở `backend/` (Bước 4 chỉ chỉnh sửa mã nguồn Frontend).

### Bước tiếp theo
- Chờ người dùng kiểm tra kết quả Bước 4 trước khi sang **Bước 5** (Màn hình làm bài Practice Mode & Exam Mode + chấm điểm Backend + giải thích AI on-demand có cache).

---

## [2026-12-22] — Bước 5: Library, Quiz Player, AI Explanation & Analytics (Slice 4)

### Mục tiêu
Triển khai luồng làm bài hoàn chỉnh (Practice Mode vs Exam Mode chống lộ đáp án, chấm điểm phía server, giải thích đáp án AI on-demand có DB cache), thư viện bộ đề `/quizzes`, màn hình làm bài `/study/[quizId]` (có autosave `localStorage`, đồng hồ đếm ngược tự nộp bài, ôn lại câu sai), và trang lịch sử/thống kê câu hay sai `/history`.

### Công việc đã thực hiện
- **Backend (`backend/`)**:
  - Bổ sung `generate_explanation()` vào [gemini_client.py](file:///c:/Code/StudyCorner/backend/app/services/gemini_client.py) (có backoff retry và log token).
  - Tạo [grading_service.py](file:///c:/Code/StudyCorner/backend/app/services/grading_service.py): chấm điểm phía server cho `single_choice`, `multiple_choice` (khớp tập hợp tuyệt đối không phụ thuộc thứ tự), `true_false`, và `short_answer` (chuẩn hóa trim/lowercase).
  - Tạo [quiz_actions.py](file:///c:/Code/StudyCorner/backend/app/routers/quiz_actions.py) và gắn vào [main.py](file:///c:/Code/StudyCorner/backend/app/main.py):
    - `POST /api/quizzes/{quiz_id}/start`: khởi tạo `attempts`; nếu `mode == "exam"`, lọc chặt qua `QuestionForExamSchema` (loại bỏ hoàn toàn `correct_answers` và `explanation`).
    - `POST /api/attempts/{attempt_id}/submit`: chấm điểm phía server, upsert `attempt_answers`, cập nhật `attempts` (`score`, `correct_count`, `submitted_at`) và trả về chi tiết đúng/sai.
    - `POST /api/questions/{question_id}/explain`: kiểm tra bảo vệ Exam Mode đang làm dở, kiểm tra DB cache `questions.explanation` trước (cache hit trả ngay không gọi Gemini), cache miss mới gọi `gemini_client.generate_explanation()`, lưu DB rồi trả về.
- **Frontend (`frontend/`)**:
  - Cập nhật [middleware.ts](file:///c:/Code/StudyCorner/frontend/src/middleware.ts) và [lib/supabase/middleware.ts](file:///c:/Code/StudyCorner/frontend/src/lib/supabase/middleware.ts) bảo vệ thêm route `/history`.
  - Tạo [quiz-player-utils.ts](file:///c:/Code/StudyCorner/frontend/src/lib/quiz-player-utils.ts): Zod schemas, thuật toán trộn Fisher-Yates (`shuffleArray`, `prepareSessionQuestions`), lưu/khôi phục/xóa autosave `localStorage`, tổng hợp câu hay sai (`aggregateWeakQuestions`), và `buildRetryWrongUrl`.
  - Tạo headless hooks: [useQuizLibrary.ts](file:///c:/Code/StudyCorner/frontend/src/hooks/useQuizLibrary.ts), [useQuizTimer.ts](file:///c:/Code/StudyCorner/frontend/src/hooks/useQuizTimer.ts) (đếm ngược đồng bộ theo `started_at`, tự nộp bài khi hết giờ), [useQuizPlayer.ts](file:///c:/Code/StudyCorner/frontend/src/hooks/useQuizPlayer.ts), và [useStudyAnalytics.ts](file:///c:/Code/StudyCorner/frontend/src/hooks/useStudyAnalytics.ts).
  - Tạo các trang tách bạch UI và logic: [/quizzes](file:///c:/Code/StudyCorner/frontend/src/app/quizzes/page.tsx), [/study/[quizId]](file:///c:/Code/StudyCorner/frontend/src/app/study/[quizId]/page.tsx), và [/history](file:///c:/Code/StudyCorner/frontend/src/app/history/page.tsx).
- **Unit Tests**:
  - Backend: [test_quiz_actions.py](file:///c:/Code/StudyCorner/backend/tests/test_quiz_actions.py) (chấm điểm 1 đáp án & nhiều đáp án & tự luận, xác nhận `Exam Mode` không trả `correct_answers`/`explanation`, test submit server-side, và test cache hit/miss của `/explain`).
  - Frontend: [useQuizPlayer.test.ts](file:///c:/Code/StudyCorner/frontend/src/hooks/useQuizPlayer.test.ts) (thuật toán trộn câu/đáp án, autosave `localStorage`, tổng hợp lọc câu sai & retry URL, tính toán timer).

### Trạng thái Verification
- **Đã verify**:
  - Backend: `.\.venv\Scripts\pytest.exe -v` → **PASS** (`32 passed`, 0 failed).
  - Frontend: `npx tsc --noEmit` → **PASS** (0 lỗi).
  - Frontend: `npx vitest run` → **PASS** (`5 test files`, `60 passed`, 0 failed).
- **Chưa verify**:
  - Chạy luồng E2E thật giữa Frontend (`/quizzes`, `/study/[quizId]`, `/history`) ↔ Supabase Postgres/RLS ↔ FastAPI Backend & `GEMINI_API_KEY` thật cho nút Giải thích AI (chưa cấu hình credentials Supabase & Gemini thật trong môi trường local).

### Bước tiếp theo
- Chờ người dùng kiểm tra Bước 5 hoặc tiến hành cấu hình biến môi trường thật (`.env` / `.env.local`) để test E2E toàn bộ ứng dụng StudyCorner.

---

## [2026-12-22] — Bước 6: Áp Dụng Thiết Kế UI/UX Hoàn Chỉnh Cho StudyCorner

### Mục tiêu
Áp dụng hệ thống thiết kế từ skill `ui-ux` (Clean Flat, nền trang `#f4f4f6`, card `#ffffff`, viền đường tóc 1px, màu nhấn ngành Giáo dục Xanh dương `#2563eb`, font Inter tối ưu dấu tiếng Việt, thanh cuộn tự ẩn 4px) đồng bộ và responsive (desktop + mobile) cho toàn bộ các trang của StudyCorner mà không chỉnh sửa bất kỳ logic nghiệp vụ nào trong `hooks/`, `lib/`, `types/`, `backend/` hay CSS cô lập `.quiz-math-content`.

### Công việc đã thực hiện
- **Design System & Layout chung**:
  - Cập nhật [globals.css](file:///c:/Code/StudyCorner/frontend/src/app/globals.css): nạp bộ token màu/viền/ring/shadow/autohide scrollbar từ `ui-ux` skill và map `@theme inline` cho Tailwind v4, giữ nguyên `@import "../styles/quiz-math.css"` không đụng `.quiz-math-content`.
  - Cập nhật [layout.tsx](file:///c:/Code/StudyCorner/frontend/src/app/layout.tsx): nạp font `Inter` (`latin`, `vietnamese`) qua `next/font/google` và bọc toàn app bằng `AppShell`.
  - Tạo [Icons.tsx](file:///c:/Code/StudyCorner/frontend/src/components/ui/Icons.tsx) (SVG thuần đồng bộ nét `1.75`, không cài thêm thư viện icon ngoài) và [AppShell.tsx](file:///c:/Code/StudyCorner/frontend/src/components/layout/AppShell.tsx) (Sidebar trắng không `border-r` cho desktop, hiển thị Quota hôm nay & User menu ghim đáy; Header + Bottom Tab Bar 4 mục cho mobile; tách layout riêng cho các trang Auth).
- **Thiết kế lại toàn bộ trang (giữ nguyên 100% logic hooks & đủ 4 trạng thái UI)**:
  - Trang chủ & Auth/Profile: [page.tsx](file:///c:/Code/StudyCorner/frontend/src/app/page.tsx), [/login](file:///c:/Code/StudyCorner/frontend/src/app/login/page.tsx), [/register](file:///c:/Code/StudyCorner/frontend/src/app/register/page.tsx), [/forgot-password](file:///c:/Code/StudyCorner/frontend/src/app/forgot-password/page.tsx), [/reset-password](file:///c:/Code/StudyCorner/frontend/src/app/reset-password/page.tsx), [/profile](file:///c:/Code/StudyCorner/frontend/src/app/profile/page.tsx).
  - Upload & Tiến trình: [/upload](file:///c:/Code/StudyCorner/frontend/src/app/upload/page.tsx) (dropzone theo chuẩn `file-upload.md`, thanh tiến độ `h-1` chỉ hiện khi đang xử lý, tên tệp cắt giữa giữ đuôi).
  - Duyệt & Chỉnh sửa đề: [/editor/[id]](file:///c:/Code/StudyCorner/frontend/src/app/editor/[id]/page.tsx) (làm nổi bật câu `needs_review` / `confidence_level === "low"` bằng viền & badge hổ phách `amber`, xem trước LaTeX trực tiếp).
  - Thư viện, Làm bài & Lịch sử: [/quizzes](file:///c:/Code/StudyCorner/frontend/src/app/quizzes/page.tsx) (lưới card responsive 1–3 cột), [/study/[quizId]](file:///c:/Code/StudyCorner/frontend/src/app/study/[quizId]/page.tsx) (layout 2 cột desktop với bảng điều hướng câu hỏi 5 cột, đồng hồ đếm ngược Exam Mode, khung giải thích AI nổi bật), và [/history](file:///c:/Code/StudyCorner/frontend/src/app/history/page.tsx) (câu hay sai kèm nút ôn nhanh + lịch sử điểm số).

### Trạng thái Verification
- **Đã verify**:
  - Frontend `npx tsc --noEmit` → **PASS** (0 lỗi).
  - Frontend `npx vitest run` → **PASS** (`5 test files`, `60 passed`, 0 failed).
  - Đã tuân thủ tuyệt đối quy tắc chống xung đột: không sửa file nào trong `frontend/src/hooks/`, `frontend/src/lib/`, `frontend/src/types/`, `frontend/src/styles/quiz-math.css`, và `backend/`; không cài thêm package UI kit nào.
- **Chưa verify**:
  - Kiểm thử hiển thị trực quan trên trình duyệt thật (desktop 1440px & mobile 375px) cùng dữ liệu Supabase/Gemini thật.

---

## [2026-12-22] — Bước 7: Cleanup Job & Final MVP Audit

### Mục tiêu
Hoàn thiện script dọn dẹp tài nguyên tồn đọng cho Private Storage, rà soát bảo mật/chất lượng toàn dự án, viết tài liệu chạy local/Docker (`README.md`), và chạy cổng kiểm tra cuối cùng cho bản MVP StudyCorner.

### Công việc đã thực hiện
- **Cleanup Script & Unit Tests**:
  - Tạo [cleanup_stale_jobs.py](file:///c:/Code/StudyCorner/backend/scripts/cleanup_stale_jobs.py) (chạy được qua CLI hoặc cron với `--hours 24` và `--dry-run`): tìm các `extraction_jobs` trạng thái `failed` hoặc `pending` quá 24 giờ chưa dọn dẹp, xóa tệp tương ứng trên Supabase Private Storage bucket `study-documents`, và đánh dấu `current_step = "CLEANED_UP"` kèm `error_code = "STALE_JOB_EXPIRED"` nếu chưa có.
  - Tạo [test_cleanup_stale_jobs.py](file:///c:/Code/StudyCorner/backend/tests/test_cleanup_stale_jobs.py): kiểm chứng chỉ xóa job `failed`/`pending` quá hạn, bỏ qua job mới/< 24h, job `completed`, job đã `CLEANED_UP`, và kiểm chứng chế độ `--dry-run`.
- **Rà soát Bảo mật & Chất lượng Toàn Dự Án (Audit Results)**:
  - **Không lộ khóa bí mật sang Frontend**: Quét toàn bộ `frontend/src` và `frontend/.env.example` → **0** lần xuất hiện `GEMINI_API_KEY` hay `SUPABASE_SERVICE_ROLE_KEY` trong mã nguồn (chỉ có dòng cảnh báo chú thích trong `.env.example`).
  - **Type Safety & Chống XSS**: Quét toàn bộ `frontend/src/**/*.{ts,tsx}` → **0** sử dụng `any`, `@ts-ignore`, `@ts-expect-error`, `as unknown as`, hay `dangerouslySetInnerHTML`.
  - **Row Level Security (RLS)**: Xác nhận toàn bộ **6/6 bảng** trong [001_init_schema.sql](file:///c:/Code/StudyCorner/supabase/migrations/001_init_schema.sql) (`profiles`, `quizzes`, `extraction_jobs`, `questions`, `attempts`, `attempt_answers`) đều đã bật `ENABLE ROW LEVEL SECURITY` cùng các policy sở hữu và bảo vệ `Exam Mode`.
- **Tài liệu Hướng dẫn**:
  - Tạo [README.md](file:///c:/Code/StudyCorner/README.md): hướng dẫn cấu hình `.env` (`GEMINI_API_KEY`, `GEMINI_MODEL`, Supabase), chạy 3 migration SQL, chạy local trên Windows PowerShell, chạy bằng Docker Compose, chạy script dọn dẹp cron/CLI và chạy test suite.

### Tổng kết Trạng thái MVP StudyCorner
- **Đã verify tự động (PASS 100%)**:
  - Backend: `.\.venv\Scripts\pytest.exe -v` → **PASS (`34 passed`, 0 failed)** — bao gồm Pydantic schemas, `docx_parser`, `pdf_parser`, `image_parser`, `validator`, `gemini_client` (mock valid/invalid schema/429 backoff), `grading_service`, `quiz_actions` (Exam Mode không lộ đáp án, submit chấm server-side, `/explain` DB cache hit/miss), và `cleanup_stale_jobs`.
  - Frontend: `npx tsc --noEmit` → **PASS (0 lỗi)**.
  - Frontend: `npx vitest run` → **PASS (`5 test files`, `60 passed`, 0 failed)** — bao gồm Zod schemas, Auth/Profile/Quota, Upload/Polling/Image compress, Quiz Editor CRUD/Filter/Publish validation, Quiz Player Shuffle/Autosave/Timer/Weak Questions.
  - Security Audit: không lộ secret sang FE, không có `any`/`@ts-ignore`/`dangerouslySetInnerHTML`, 6/6 bảng bật RLS, `.quiz-math-content` cô lập nguyên vẹn.
- **Danh sách đầu mục cần test thủ công với `GEMINI_API_KEY` & Supabase thật**:
  1. Chạy 3 migration SQL (`001`, `002`, `003`) trên project Supabase thật và xác nhận 2 Private Buckets (`study-documents`, `question-images`) đã được tạo.
  2. Điền `backend/.env` (gồm `GEMINI_API_KEY` và `GEMINI_MODEL` thật) & `frontend/.env.local`, khởi chạy local hoặc `docker compose up --build`.
  3. Test luồng Auth (`/register` → kiểm tra trigger tự tạo `profiles` → `/login` → `/profile` sửa tên/mục tiêu và kiểm tra thanh Quota).
  4. Test luồng Upload & Bóc tách thật tại `/upload` với 3 định dạng thật: đề `.docx` có đáp án in đậm/tô đỏ, đề `.pdf` nhiều trang (gồm trang scan/công thức toán), và ảnh chụp đề thi → kiểm tra tiến độ polling, token log ở Backend, và dữ liệu `raw_extracted_json`.
  5. Test duyệt & xuất bản đề tại `/editor/[id]`: lọc câu `needs_review`, xem trước KaTeX, upload ảnh minh họa nén `.webp` vào `question-images`, bấm xuất bản bộ đề.
  6. Test làm bài tại `/study/[quizId]`: kiểm tra Network tab ở `Exam Mode` xác nhận không chứa `correct_answers`/`explanation`, reload trang để xác nhận khôi phục autosave `localStorage`, nộp bài, bấm **Giải thích bằng AI** lần 1 (`cached: false`) và lần 2 (`cached: true`), và bấm **Ôn lại câu sai** từ `/study/[quizId]` & `/history`.
  7. Chạy thử `python scripts/cleanup_stale_jobs.py --hours 24 --dry-run` đối với dữ liệu thật trên Supabase.

---

## [2026-12-22] — Bổ sung: Google OAuth (PKCE) & Role Admin

### Mục tiêu
Bổ sung đăng nhập bằng Google OAuth (PKCE) và hệ thống phân quyền `role = 'user' | 'admin'` xuyên suốt Database RLS (chống đệ quy & chống tự nâng quyền), Backend API quản trị, Middleware bảo vệ route `/admin`, và trang `/admin` 3 tab.

### Công việc đã thực hiện
- **Database & Schema**:
  - Tạo migration [003_admin_role_and_oauth.sql](file:///c:/Code/StudyCorner/supabase/migrations/003_admin_role_and_oauth.sql): thêm cột `profiles.role` (`user`/`admin`), tạo hàm `public.is_admin()` (`SECURITY DEFINER`, `search_path = public`), cập nhật RLS cho `profiles`, `extraction_jobs`, `quizzes`, `questions`, `attempts`, cập nhật trigger `protect_profile_quota_columns()` + policy `WITH CHECK` chặn tuyệt đối user thường tự nâng quyền `role`, và cập nhật `handle_new_user()` lấy `full_name` & `avatar_url`/`picture` từ Google OAuth metadata.
  - Cập nhật bổ sung vào [docs/SCHEMA.md](file:///c:/Code/StudyCorner/docs/SCHEMA.md).
- **Backend (`backend/`)**:
  - Thêm dependency `require_admin` vào [auth.py](file:///c:/Code/StudyCorner/backend/app/core/auth.py) (trả `403 FORBIDDEN` nếu `profiles.role != 'admin'`).
  - Tạo [admin.py](file:///c:/Code/StudyCorner/backend/app/routers/admin.py) gắn vào [main.py](file:///c:/Code/StudyCorner/backend/app/main.py): `GET /api/admin/overview`, `GET /api/admin/users` (phân trang & tìm kiếm), `PATCH /api/admin/users/{user_id}` (điều chỉnh `daily_page_quota`/`role`, chặn tự hạ quyền), `GET /api/admin/jobs` (lọc trạng thái), `POST /api/admin/jobs/cleanup`.
- **Frontend (`frontend/`)**:
  - Google OAuth PKCE: bổ sung `signInWithGoogle()` trong [useAuth.ts](file:///c:/Code/StudyCorner/frontend/src/hooks/useAuth.ts), cập nhật [auth/callback/route.ts](file:///c:/Code/StudyCorner/frontend/src/app/auth/callback/route.ts) (đổi code lấy session và redirect `/quizzes`), thêm nút **"Tiếp tục với Google"** tại [/login](file:///c:/Code/StudyCorner/frontend/src/app/login/page.tsx) và [/register](file:///c:/Code/StudyCorner/frontend/src/app/register/page.tsx).
  - Role Admin & `/admin`: cập nhật [auth.schema.ts](file:///c:/Code/StudyCorner/frontend/src/types/auth.schema.ts) & [useProfile.ts](file:///c:/Code/StudyCorner/frontend/src/hooks/useProfile.ts) (`role`, `isAdmin`); bảo vệ `/admin` tại [lib/supabase/middleware.ts](file:///c:/Code/StudyCorner/frontend/src/lib/supabase/middleware.ts) & [middleware.ts](file:///c:/Code/StudyCorner/frontend/src/middleware.ts) (chưa đăng nhập → `/login`, không phải admin → `/quizzes`); chỉ hiện mục **"Quản trị (Admin)"** trong [AppShell.tsx](file:///c:/Code/StudyCorner/frontend/src/components/layout/AppShell.tsx) khi `isAdmin === true`; tạo [admin.schema.ts](file:///c:/Code/StudyCorner/frontend/src/types/admin.schema.ts), [useAdminDashboard.ts](file:///c:/Code/StudyCorner/frontend/src/hooks/useAdminDashboard.ts), và trang [/admin](file:///c:/Code/StudyCorner/frontend/src/app/admin/page.tsx) (3 tab: Tổng quan, Người dùng & Hạn mức, Giám sát Job AI; đủ 4 trạng thái).
- **Unit Tests**:
  - Backend: [test_admin_router.py](file:///c:/Code/StudyCorner/backend/tests/test_admin_router.py).
  - Frontend: [admin.schema.test.ts](file:///c:/Code/StudyCorner/frontend/src/types/admin.schema.test.ts).

### Trạng thái Verification
- **Đã verify**:
  - Backend: `.\.venv\Scripts\pytest.exe -v` → **PASS** (`36 passed`, 0 failed).
  - Frontend: `npx tsc --noEmit` → **PASS** (0 lỗi).
  - Frontend: `npx vitest run` → **PASS** (`6 test files`, `65 passed`, 0 failed).
- **Chưa verify**:
  - Thực thi `003_admin_role_and_oauth.sql` trên Supabase thật, cấu hình Google OAuth Provider trong Supabase Dashboard (Authorized Redirect URI: `.../auth/v1/callback` và `${origin}/auth/callback`), và gán `role = 'admin'` cho tài khoản quản trị đầu tiên qua SQL Editor.

---

## [2026-12-22] — Cập nhật UI Auth (`PasswordInput`), Hiển thị Role & Hoàn thiện Chức năng Admin

### Mục tiêu
Bổ sung component `PasswordInput` hiện/ẩn mật khẩu cho toàn bộ form Auth/Profile, hiển thị rõ Badge phân biệt vai trò (`Admin` / `Quản trị viên` vs `Học viên`) trên Sidebar và `/profile`, và hoàn thiện trọn bộ chức năng Admin (Backend + Frontend 4 tab).

### Công việc đã thực hiện
- **UI Auth & PasswordInput**:
  - Tạo [PasswordInput.tsx](file:///c:/Code/StudyCorner/frontend/src/components/ui/PasswordInput.tsx) kèm icon `IconEye`/`IconEyeOff` ([Icons.tsx](file:///c:/Code/StudyCorner/frontend/src/components/ui/Icons.tsx)), chuyển đổi `password` ↔ `text` có `aria-label` tiếng Việt rõ ràng.
  - Áp dụng `PasswordInput` cho tất cả ô mật khẩu tại [/login](file:///c:/Code/StudyCorner/frontend/src/app/login/page.tsx), [/register](file:///c:/Code/StudyCorner/frontend/src/app/register/page.tsx), [/reset-password](file:///c:/Code/StudyCorner/frontend/src/app/reset-password/page.tsx), và form Đổi mật khẩu mới trong [/profile](file:///c:/Code/StudyCorner/frontend/src/app/profile/page.tsx).
  - Đảm bảo nút **"Tiếp tục với Google"** hoạt động qua Supabase OAuth PKCE (`/auth/callback`) ở cả `/login` và `/register`.
- **Hiển thị Role tại Sidebar & `/profile`**:
  - Cập nhật [AppShell.tsx](file:///c:/Code/StudyCorner/frontend/src/components/layout/AppShell.tsx): hiển thị tên người dùng (hoặc email) kèm Badge `Admin` (màu nhấn primary) / `Học viên` (màu trung tính), và chỉ hiện mục **"Quản trị hệ thống"** (`/admin`) khi `isAdmin === true`.
  - Cập nhật [/profile](file:///c:/Code/StudyCorner/frontend/src/app/profile/page.tsx): hiển thị Badge `Quản trị viên` / `Học viên` ngay tiêu đề trang.
- **Hoàn thiện Chức năng Admin (Backend & Frontend 4 Tab)**:
  - Nâng cấp [admin.py](file:///c:/Code/StudyCorner/backend/app/routers/admin.py): bổ sung `total_attempts` & `jobs_review_ready` cho `GET /api/admin/overview`; lọc `role` cho `GET /api/admin/users`; hỗ trợ `reset_daily_usage` cho `PATCH /api/admin/users/{user_id}` (chặn admin tự hạ quyền); thêm `POST /api/admin/jobs/{job_id}/retry`, `GET /api/admin/quizzes`, và `DELETE /api/admin/quizzes/{quiz_id}`.
  - Nâng cấp [admin.schema.ts](file:///c:/Code/StudyCorner/frontend/src/types/admin.schema.ts), [useAdminDashboard.ts](file:///c:/Code/StudyCorner/frontend/src/hooks/useAdminDashboard.ts), và [/admin](file:///c:/Code/StudyCorner/frontend/src/app/admin/page.tsx) đầy đủ 4 tab (**Tổng quan** kèm thanh tỉ lệ trạng thái Job AI, **Người dùng & Hạn mức** kèm lọc role & nút Reset hôm nay, **Giám sát Job AI** kèm nút Thử lại từng job & Dọn rác >24h, và **Quản lý Bộ đề** kèm modal xác nhận xóa).
- **Unit Tests**:
  - Cập nhật [test_admin_router.py](file:///c:/Code/StudyCorner/backend/tests/test_admin_router.py) và [admin.schema.test.ts](file:///c:/Code/StudyCorner/frontend/src/types/admin.schema.test.ts).

### Trạng thái Verification
- **Đã verify**:
  - Backend: `.\.venv\Scripts\pytest.exe -v` → **PASS** (`36 passed`, 0 failed).
  - Frontend: `npx tsc --noEmit` → **PASS** (0 lỗi).
  - Frontend: `npx vitest run` → **PASS** (`6 test files`, `66 passed`, 0 failed).
- **Chưa verify**:
  - Kiểm thử trực quan trên trình duyệt thật với Supabase & `GEMINI_API_KEY` thật (tạo/xóa bộ đề vi phạm, chạy lại job AI thật từ `/admin`, đổi mật khẩu trong `/profile` và đăng nhập Google OAuth thật).

---

## [2026-12-22] — Sửa lỗi kết nối Admin API, Tăng Quota 20 tệp/ngày (Admin miễn giới hạn) & Siết logic Google OAuth

### Mục tiêu
Khắc phục nguyên nhân `Failed to fetch` khi gọi Admin API (hỗ trợ cả `FRONTEND_URL` & `NEXT_PUBLIC_API_URL`), nâng hạn mức mặc định lên **20 tệp/ngày** (giữ 100 trang/ngày) và miễn giới hạn quota cho Admin, đồng thời siết chặt logic tài khoản Google OAuth (chặn đăng ký trùng email Google và ẩn/chặn đổi mật khẩu với tài khoản Google-only).

### Công việc đã thực hiện
- **Kết nối Admin API & CORS**:
  - Cập nhật [config.py](file:///c:/Code/StudyCorner/backend/app/core/config.py): bổ sung đọc `FRONTEND_URL` kết hợp `ALLOWED_ORIGINS` + `http://localhost:3000` / `http://127.0.0.1:3000` cho `CORSMiddleware` (`allow_credentials=True`, `allow_methods=["*"]`, `allow_headers=["*"]`).
  - Cập nhật `getApiBaseUrl()` tại [extraction-utils.ts](file:///c:/Code/StudyCorner/frontend/src/lib/extraction-utils.ts): đọc ưu tiên `NEXT_PUBLIC_API_URL`, fallback sang `NEXT_PUBLIC_API_BASE_URL` rồi `http://localhost:8000`.
- **Quota 20 tệp/ngày & Miễn giới hạn cho Admin**:
  - Tạo migration [004_quota_20_and_admin_unlimited.sql](file:///c:/Code/StudyCorner/supabase/migrations/004_quota_20_and_admin_unlimited.sql): nâng mặc định `daily_extraction_limit` từ `5` lên `20` cho bảng `profiles` và các tài khoản user hiện có.
  - Cập nhật [validator.py](file:///c:/Code/StudyCorner/backend/app/services/parsers/validator.py) & [admin.py](file:///c:/Code/StudyCorner/backend/app/routers/admin.py): `check_daily_quota()` bỏ qua giới hạn tệp/trang khi `profile.role == "admin"` và mặc định `20` tệp/ngày cho user thường.
  - Cập nhật [auth.schema.ts](file:///c:/Code/StudyCorner/frontend/src/types/auth.schema.ts), [AppShell.tsx](file:///c:/Code/StudyCorner/frontend/src/components/layout/AppShell.tsx), và [/profile](file:///c:/Code/StudyCorner/frontend/src/app/profile/page.tsx): hiển thị **"Không giới hạn (Admin)"** khi `isAdmin` / `isUnlimited`.
- **Siết logic Google OAuth**:
  - Thêm `detectAuthProviders()` (`isOAuthOnly`, `authMethodLabel`) và `isDuplicateEmailSignUpResult()` tại [auth.schema.ts](file:///c:/Code/StudyCorner/frontend/src/types/auth.schema.ts).
  - Cập nhật [useAuth.ts](file:///c:/Code/StudyCorner/frontend/src/hooks/useAuth.ts): trả về `isOAuthOnly`, `authMethodLabel`, `changePassword`; chặn đăng ký trùng email khi `data.user.identities.length === 0` hoặc lỗi email đã tồn tại; chặn `changePassword`/`updatePassword` khi `isOAuthOnly === true`.
  - Cập nhật [/profile](file:///c:/Code/StudyCorner/frontend/src/app/profile/page.tsx): hiển thị badge phương thức đăng nhập (`Google` / `Email & Mật khẩu`) và ẩn hoàn toàn form Đổi mật khẩu với tài khoản Google-only, thay bằng thông báo hướng dẫn.
- **Unit Tests**:
  - Cập nhật [test_validator.py](file:///c:/Code/StudyCorner/backend/tests/test_validator.py), [test_admin_router.py](file:///c:/Code/StudyCorner/backend/tests/test_admin_router.py), và [auth.schema.test.ts](file:///c:/Code/StudyCorner/frontend/src/types/auth.schema.test.ts).

### Trạng thái Verification
- **Đã verify**:
  - Backend: `.\.venv\Scripts\pytest.exe -v` → **PASS** (`38 passed`, 0 failed).
  - Frontend: `npx tsc --noEmit` → **PASS** (0 lỗi).
  - Frontend: `npx vitest run` → **PASS** (`6 test files`, `69 passed`, 0 failed).
- **Chưa verify**:
  - Chạy migration `004_quota_20_and_admin_unlimited.sql` và kiểm thử trực tiếp trên trình duyệt với Supabase & Backend đang chạy local.

---

## [2026-12-22] — Sửa lỗi `ModuleNotFoundError: No module named 'scripts'` ở Backend

### Công việc đã thực hiện
- Di chuyển logic cốt lõi (`CleanupSummary`, `cleanup_stale_jobs`, `CLEANED_MARKER`, `STALE_STATUSES`) vào service nội bộ [cleanup_service.py](file:///c:/Code/StudyCorner/backend/app/services/cleanup_service.py).
- Cập nhật [admin.py](file:///c:/Code/StudyCorner/backend/app/routers/admin.py) import trực tiếp từ `app.services.cleanup_service`.
- Giữ [cleanup_stale_jobs.py](file:///c:/Code/StudyCorner/backend/scripts/cleanup_stale_jobs.py) làm CLI wrapper mỏng gọi `app.services.cleanup_service` để chạy qua cron/CLI.
- Cập nhật [test_cleanup_stale_jobs.py](file:///c:/Code/StudyCorner/backend/tests/test_cleanup_stale_jobs.py) import từ `app.services.cleanup_service`.

### Trạng thái Verification
- **Đã verify**: Backend `.\.venv\Scripts\pytest.exe -v` → **PASS** (`38 passed`, 0 failed).
- **Chưa verify**: Frontend tests (không chỉnh sửa mã nguồn Frontend).

---

## [2026-12-22] — Sửa lỗi 401 "Phiên đăng nhập không hợp lệ hoặc đã hết hạn" khi gọi Backend API

### Nguyên nhân & Công việc đã thực hiện
- **Backend** ([auth.py](file:///c:/Code/StudyCorner/backend/app/core/auth.py)):
  - Chuẩn hóa `verify_supabase_token()` xác thực trực tiếp qua `supabase_client.auth.get_user(token)` (bằng `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY`), bỏ phụ thuộc cứng vào decode `HS256` với `SUPABASE_JWT_SECRET` (vốn gây lỗi khi Supabase ký token bằng `ES256`/ECC).
  - Ghi log rõ nguyên nhân (`alg`/`kid`, loại lỗi, thông điệp — tuyệt đối không in raw token) để dễ theo dõi qua `docker compose logs backend`.
  - Toàn bộ router (`/api/extraction/*`, `/api/quizzes/*`, `/api/attempts/*`, `/api/questions/*`, `/api/admin/*`) dùng chung một dependency `get_current_user`.
- **Frontend**:
  - Tạo [api-client.ts](file:///c:/Code/StudyCorner/frontend/src/lib/api-client.ts) (`fetchWithSupabaseAuth`): tự lấy `access_token` mới nhất từ `supabase.auth.getSession()`; nếu thiếu token hoặc Backend trả `401`, tự động gọi `supabase.auth.refreshSession()` và retry đúng 1 lần trước khi trả lỗi.
  - Áp dụng `fetchWithSupabaseAuth` đồng nhất cho [useExtractionJob.ts](file:///c:/Code/StudyCorner/frontend/src/hooks/useExtractionJob.ts), [useAdminDashboard.ts](file:///c:/Code/StudyCorner/frontend/src/hooks/useAdminDashboard.ts), và [useQuizPlayer.ts](file:///c:/Code/StudyCorner/frontend/src/hooks/useQuizPlayer.ts).
- **Unit Tests**:
  - Thêm [test_auth.py](file:///c:/Code/StudyCorner/backend/tests/test_auth.py) (token hợp lệ, thiếu token, token rỗng, token sai và xác nhận không lộ raw token trong log).
  - Thêm [api-client.test.ts](file:///c:/Code/StudyCorner/frontend/src/lib/api-client.test.ts) (gửi token hiện tại, refresh khi thiếu session, retry 1 lần khi 401, báo lỗi khi refresh thất bại).

### Trạng thái Verification
- **Đã verify**:
  - Backend: `.\.venv\Scripts\pytest.exe -v` → **PASS** (`41 passed`, 0 failed).
  - Frontend: `npx tsc --noEmit` → **PASS** (0 lỗi).
  - Frontend: `npx vitest run` → **PASS** (`7 test files`, `73 passed`, 0 failed).
- **Chưa verify**:
  - Kiểm thử trực tiếp với container `docker compose up --build` và token Supabase thật.

---

## [2026-12-22] — Sửa lỗi gốc 401 `Invalid path specified in request URL` & Bổ sung Unit Test Cấu hình/Xung đột

### Nguyên nhân gốc (Root Cause)
- Từ `docker compose logs backend`: `AuthApiError: Invalid path specified in request URL` xảy ra do biến `SUPABASE_URL` trong `backend/.env` có chứa hậu tố `/rest/v1/` (`https://...supabase.co/rest/v1/`), khiến SDK gọi sai endpoint thành `.../rest/v1/auth/v1/user`.

### Công việc đã thực hiện
- Thêm hàm chuẩn hóa `normalize_supabase_url()` tự động loại bỏ hậu tố `/rest/v1`, `/auth/v1`, `/storage/v1`, dấu `/` thừa và dấu ngoặc kép ở cả [config.py](file:///c:/Code/StudyCorner/backend/app/core/config.py) và [config.ts](file:///c:/Code/StudyCorner/frontend/src/lib/supabase/config.ts).
- Chuẩn hóa `SUPABASE_URL` trong `backend/.env` và recreate container `studycorner-backend` để áp dụng ngay.
- Thêm unit tests cấu hình & xử lý xung đột biến môi trường tại [test_config_and_conflicts.py](file:///c:/Code/StudyCorner/backend/tests/test_config_and_conflicts.py) và [config.test.ts](file:///c:/Code/StudyCorner/frontend/src/lib/supabase/config.test.ts).

### Trạng thái Verification
- **Đã verify**:
  - Backend: `.\.venv\Scripts\pytest.exe -v` → **PASS** (`43 passed`, 0 failed).
  - Frontend: `npx tsc --noEmit` → **PASS** (0 lỗi).
  - Frontend: `npx vitest run` → **PASS** (`8 test files`, `75 passed`, 0 failed).
  - Docker: `studycorner-backend` đã recreate và khởi chạy với `SUPABASE_URL` chuẩn.


---

## Tối ưu UI/UX — Biên tập bộ đề (`/editor/[id]`) & Thư viện bộ đề (`/quizzes`) (2026-12-22)

### Thay đổi đã thực hiện (chỉ tầng giao diện, giữ nguyên hooks/lib/types/backend)
- **`frontend/src/components/ui/Icons.tsx`**: Bổ sung các icon phẳng đồng bộ (`IconChevronUp`, `IconChevronDown`, `IconCopy`, `IconMessageSquare`).
- **`frontend/src/app/editor/[id]/page.tsx`**:
  - **Xem trước LaTeX thông minh:** Mặc định ẩn khung xem trước với văn bản thường (hết lặp chữ 2 lần trên câu hỏi và 4 đáp án); tự động hiện khi phát hiện cú pháp `$...$` / `$$...$$` hoặc khi người dùng bấm bật nút `Xem LaTeX`.
  - **Bỏ card lồng card ở đáp án:** Chuyển danh sách lựa chọn A/B/C/D sang dạng hàng gọn, đáp án đúng nhấn nhẹ bằng nền xanh nhạt + nhãn `Đúng`.
  - **Thu gọn trường phụ:** Ảnh minh họa & Giải thích đáp án khi đang trống được thu gọn thành nút nhẹ ở chân thẻ (`Thêm ảnh`, `Thêm giải thích`); chỉ mở khung nhập khi có dữ liệu hoặc khi người dùng bấm thêm.
  - **Header 1 hàng, Thu gọn/Mở rộng & Sticky Toolbar:** Gom tiêu đề từng câu về 1 hàng gọn (ẩn nhãn `Tin cậy: high` gây nhiễu, đổi nút lên/xuống/nhân bản thành icon gọn), hỗ trợ thu gọn từng câu hoặc `Thu gọn tất cả` để rà nhanh bộ đề dài, bổ sung thanh công cụ dính (sticky bar) luôn giữ sẵn bộ lọc `Tất cả / Cần kiểm tra`, `Thêm câu` và `Xuất bản bộ đề`. Cho phép thu gọn khối `Thông tin bộ đề`.
- **`frontend/src/app/quizzes/page.tsx`**:
  - Thay 2 `<select>` gốc bằng nút sắp xếp dạng segmented (`Mới nhất` / `Nhiều câu nhất`) và hàng chip lọc môn học ngang gọn gàng.
  - Tinh giản badge trên thẻ bộ đề để nổi bật tiêu đề, số câu hỏi và nút `Làm bài`.

### Cổng kiểm tra
- **Đã verify:**
  - `npx tsc --noEmit` (frontend): **0 lỗi**.
  - `npx vitest run --pool=threads --maxWorkers=1`: **8/8 files, 75/75 tests passed**.
- **Chưa verify:** Kiểm tra hiển thị trực quan trên trình duyệt thực tế với các bộ đề dài & công thức LaTeX phức tạp (người dùng reload `http://localhost:3000/editor/[id]` và `http://localhost:3000/quizzes` để xem trực tiếp).


---

## Bổ sung "Xóa hết giải thích" & phân loại câu hỏi "Trả lời dài" (`long_answer`) (2026-12-23)

### Thay đổi đã thực hiện
- **Database Migration:** Tạo [005_long_answer_question_type.sql](file:///c:/Code/StudyCorner/supabase/migrations/005_long_answer_question_type.sql) mở rộng ràng buộc `CHECK` của cột `public.questions.question_type` thêm `'long_answer'`.
- **Backend (`backend/`):**
  - `app/schemas/quiz.py`, `app/services/extraction_service.py`, `app/services/grading_service.py`: Hỗ trợ đầy đủ loại `long_answer` (không yêu cầu `options`, chấm chuẩn hóa văn bản).
  - `app/services/gemini_client.py`: Cập nhật system instruction phân biệt rõ `short_answer` (trả lời ngắn) vs `long_answer` (trả lời dài/tự luận) và nhắc AI không tự điền bản dịch nghĩa đơn thuần vào `explanation`.
- **Frontend (`frontend/`):**
  - `src/types/quiz.schema.ts`, `src/lib/quiz-editor-utils.ts`, `src/hooks/useQuizEditor.ts`, `src/lib/quiz-player-utils.ts`, `src/hooks/useQuizPlayer.ts`: Hỗ trợ `long_answer` (chuyển qua lại giữa `Trả lời ngắn` ↔ `Trả lời dài` giữ nguyên nội dung đáp án đã có) và hàm `clearAllExplanations()` + đếm `explanationCount`.
  - `src/app/editor/[id]/page.tsx`: Thêm nút **Xóa hết giải thích (N)** (có xác nhận 2 bước ngay trên sticky toolbar), hiển thị rõ 5 phân loại (`Trắc nghiệm (1 đáp án)`, `Trắc nghiệm (nhiều đáp án)`, `Đúng / Sai`, `Trả lời ngắn`, `Trả lời dài`), và khung `<textarea>` riêng cho `Trả lời dài`.
  - `src/app/study/[quizId]/page.tsx`: Render khung `<textarea>` nhiều dòng khi làm câu `long_answer`.
- **Tests:** Bổ sung unit test cho `long_answer` và `clearAllQuestionExplanations` trong `frontend/src/hooks/useQuizEditor.test.ts` và `backend/tests/test_quiz_actions.py`.

### Cổng kiểm tra
- **Đã verify:**
  - `pytest` (backend): **43 passed, 0 failed**.
  - `npx tsc --noEmit` (frontend): **0 lỗi**.
  - `npx vitest run --pool=threads --maxWorkers=1`: **8/8 files, 76/76 tests passed**.
- **Chưa verify:** Chạy migration `005_long_answer_question_type.sql` trên Supabase Dashboard SQL Editor của bạn trước khi xuất bản bộ đề có câu `long_answer`.


---

## Bổ sung Lưu nháp (`Save Draft` + `Ctrl+S`) & sửa bỏ tích `Cần kiểm tra lại` (2026-12-23)

### Thay đổi đã thực hiện
- **`frontend/src/lib/quiz-editor-utils.ts`**:
  - Thêm `setQuestionReviewStatus()`: khi người dùng bỏ tích `Cần kiểm tra lại`, tự động nâng `confidence_level` từ `low` → `high` và xóa `review_reason` để khung cảnh báo vàng, nhãn `Tin cậy thấp` và ghi chú kiểm tra biến mất ngay (nếu câu đã đủ lựa chọn và đáp án).
  - Thêm bộ hàm lưu/khôi phục/xóa bản nháp cục bộ (`saveEditorDraft`, `loadEditorDraft`, `clearEditorDraft`) vào `localStorage`.
- **`frontend/src/hooks/useQuizEditor.ts`**:
  - Tự động khôi phục bản nháp đã lưu khi reload/F5, cảnh báo `beforeunload` nếu còn thay đổi chưa lưu, cung cấp `saveDraft()`, `discardLocalDraft()`, `toggleNeedsReview()`, và tự xóa bản nháp tạm sau khi `publishQuiz` thành công.
- **`frontend/src/app/editor/[id]/page.tsx`**:
  - Thêm nút **Lưu nháp** (kèm phím tắt `Ctrl+S` / `Cmd+S`) trên sticky toolbar và footer, hiển thị giờ lưu gần nhất + nút **Khôi phục bản gốc** nếu đang dùng bản nháp.
  - Hiển thị chú thích ngắn ngay cạnh ô `Cần kiểm tra lại` nếu câu vẫn đang thiếu đáp án hoặc dưới 2 lựa chọn.
- **`frontend/src/hooks/useQuizEditor.test.ts`**: Thêm 2 unit test cho `setQuestionReviewStatus` và `saveEditorDraft`/`loadEditorDraft`/`clearEditorDraft`.

### Cổng kiểm tra
- **Đã verify:**
  - `npx tsc --noEmit`: **0 lỗi**.
  - `npx vitest run --pool=threads --maxWorkers=1`: **8/8 files, 78/78 tests passed**.
- **Chưa verify:** Test thực tế bấm **Lưu nháp** (`Ctrl+S`), bấm F5 và bỏ tích `Cần kiểm tra lại` trên trình duyệt.


---

## Sửa lỗi `Failed to fetch` khi bấm "Bắt đầu làm bài" (`postgrest-py v2` `.insert()/.update().single()`) (2026-12-23)

### Nguyên nhân gốc
- Phiên bản `postgrest-py 2.34.3` trong `backend/.venv` KHÔNG hỗ trợ gọi `.single()` sau `.insert(...)` hay `.update(...).eq(...)` (`SyncQueryRequestBuilder` / `SyncFilterRequestBuilder` không có thuộc tính `single`).
- Khi bấm **Bắt đầu làm bài** (`POST /api/quizzes/{quiz_id}/start`), lệnh `.insert(...).select("id, started_at").single().execute()` ném `AttributeError` chưa bắt lỗi → trình duyệt không nhận được CORS header trên 500 và báo `Failed to fetch`.
- Tương tự tại 4 điểm `.update(...).select(...).single()` trong `extraction.py` và `admin.py`.

### Thay đổi đã thực hiện
- Loại bỏ `.select(...).single()` sau `.insert()`/`.update()` và chuẩn hóa đọc phần tử đầu tiên của `response.data` (`list[dict]`) tại:
  - `backend/app/routers/quiz_actions.py` (`start_quiz_attempt`)
  - `backend/app/routers/extraction.py` (`create_extraction_job`, `retry_extraction_job`)
  - `backend/app/routers/admin.py` (`update_admin_user`, `admin_retry_job`)
- Tạo bộ unit test mô phỏng chặt `postgrest-py v2` (`backend/tests/test_postgrest_sdk_compat.py`) chặn tuyệt đối `.single()` trên `insert`/`update`/`upsert` và kiểm tra xuyên suốt `start` (kèm `long_answer` & CORS header), `submit`, `extraction retry`, `admin patch user`, `admin retry job`.

### Cổng kiểm tra
- **Đã verify:**
  - `pytest` (backend): **45 passed, 0 failed** (bao gồm `test_postgrest_sdk_compat.py`).
  - `npx tsc --noEmit` (frontend): **0 lỗi**.
  - `npx vitest run --pool=threads --maxWorkers=1`: **8/8 files, 78/78 tests passed**.
  - Live `OPTIONS /api/quizzes/.../start` trên `http://localhost:8000`: verified CORS `200`.
- **Chưa verify:** Bấm **Bắt đầu làm bài** trực tiếp trên trình duyệt `http://localhost:3000/study/...` với bộ đề 88 câu vừa xuất bản.


---

## Cấu hình Next.js Same-Origin API Proxy khắc phục triệt để `Failed to fetch` (IPv6 `::1` & CORS trên Windows) (2026-12-23)

### Nguyên nhân gốc
- Trên Windows, trình duyệt phân giải `http://localhost:8000` sang IPv6 `[::1]:8000` trong khi `uvicorn --host 127.0.0.1` chỉ lắng nghe IPv4 (`http://[::1]:8000/health` timeout), khiến `fetch` ném `TypeError: Failed to fetch` ngay từ trình duyệt.

### Thay đổi đã thực hiện
- **`frontend/next.config.ts`**: Thêm `rewrites()` tự động chuyển tiếp `/api/:path*` → `http://127.0.0.1:8000/api/:path*` (cùng origin với Frontend, không còn lỗi IPv6 hay CORS).
- **`frontend/src/lib/extraction-utils.ts`**: `getApiBaseUrl()` trả về chuỗi rỗng `""` (same-origin) khi chạy trên trình duyệt với URL local (`localhost`/`127.0.0.1`), và giữ nguyên URL khi trỏ domain production.
- **`frontend/.env.local`**: Đổi `NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:8000`.
- **`frontend/src/lib/api-client.test.ts` & `frontend/src/lib/supabase/config.test.ts`**: Bổ sung unit test cho `getApiBaseUrl()` chế độ browser same-origin vs remote HTTPS.

### Cổng kiểm tra
- **Đã verify:**
  - `pytest` (backend): **45 passed, 0 failed**.
  - Test trực tiếp `POST /api/quizzes/227eaeb2-b3b0-4a60-8f6e-5694138c7f80/start` với Supabase thật (88 câu): **201 Created**.
  - Test proxy thật `POST http://localhost:3000/api/quizzes/227eaeb2-b3b0-4a60-8f6e-5694138c7f80/start` → chuyển tiếp thành công sang FastAPI (`401` khi thiếu token).
  - `npx tsc --noEmit`: **0 lỗi**; `npx vitest run --pool=threads --maxWorkers=1`: **8/8 files, 79/79 tests passed**.
- **Chưa verify:** Bấm F5 và nhấn **Bắt đầu làm bài** trực tiếp trên trình duyệt của bạn.


---

## Sửa lỗi HTTP 431 (Request Header Fields Too Large) khi gọi FastAPI / Next.js (2026-12-23)

### Thay đổi đã thực hiện
- **`frontend/src/lib/api-client.ts`**: Đặt tường minh `credentials: "omit"` trong `fetchWithSupabaseAuth` (điểm gọi FastAPI duy nhất của toàn bộ Frontend, bao gồm `useQuizPlayer`, `useExtractionJob`, `useAdminDashboard`) để không gửi kèm toàn bộ cookie `localhost` sang API khi đã xác thực bằng `Authorization: Bearer <token>`.
- **`frontend/src/hooks/useQuizPlayer.ts`**: Xác nhận `POST /api/quizzes/{quiz_id}/start` gửi toàn bộ cấu hình (`mode`, `time_limit_seconds`, `question_ids`) qua JSON `body`, không đưa dữ liệu lớn vào query string hay header.
- **`frontend/package.json`**: Cập nhật script `dev` và `start` chạy `node --max-http-header-size=32768 ./node_modules/next/dist/bin/next ...` (tương thích cả Windows và Linux/Docker mà không cần cài thêm package).
- **`docker-compose.yml`**: Thêm `NODE_OPTIONS=--max-http-header-size=32768` cho service `frontend`.
- **`frontend/src/lib/api-client.test.ts`**: Bổ sung assertion xác nhận `credentials === "omit"` luôn được truyền vào `fetch`.

### Cổng kiểm tra
- **Đã verify:**
  - `npx tsc --noEmit` (frontend): **0 lỗi**.
  - `npx vitest run --pool=threads --maxWorkers=1`: **8/8 files, 79/79 tests passed**.
  - Đã khởi chạy lại Next.js dev server local với `NODE_OPTIONS="--max-old-space-size=1024 --max-http-header-size=32768"`.
- **Chưa verify:** Bấm F5 trên trình duyệt và nhấn **Bắt đầu làm bài** để xác nhận hết HTTP 431 trong phiên Supabase SSR thực tế.


---

## Tích hợp Bộ lọc Loại câu hỏi khi Cấu hình lượt làm bài (`/study/[quizId]`) (2026-12-23)

### Thay đổi đã thực hiện
- **Dùng chung nhãn `QuestionType` (`frontend/src/types/quiz.schema.ts`):**
  - Chuẩn hóa `ALL_QUESTION_TYPES`, `QUESTION_TYPE_LABELS` (5 loại khớp 100% DB/BE/FE: `single_choice`, `multiple_choice`, `true_false`, `short_answer`, `long_answer`) và `isOptionBasedQuestionType()`, tái sử dụng chung ở `/editor/[id]` và `/study/[quizId]`.
- **Backend (`backend/app/routers/quiz_actions.py`):**
  - Mở rộng `StartQuizRequest` thêm `question_types: list[QuestionType] | None = None`, `shuffle_questions: bool = False`, `shuffle_options: bool = False`, `question_limit: int | None = None`.
  - Lọc theo `question_type IN question_types` trước (trả `400` nếu mảng rỗng hoặc không có câu hỏi phù hợp), sau đó mới trộn câu hỏi, cắt theo `question_limit`, trộn đáp án (chỉ áp dụng cho câu có options), lưu đúng `total_questions` vào bảng `attempts` và vẫn giữ nguyên bảo mật ẩn `correct_answers` + `explanation` ở `Exam Mode`.
- **Frontend (`frontend/src/lib/quiz-player-utils.ts`, `frontend/src/hooks/useQuizPlayer.ts`, `frontend/src/app/study/[quizId]/page.tsx`):**
  - Đếm số câu theo từng loại (`questionTypeCounts`), mặc định chọn tất cả loại có `count > 0`, hỗ trợ `toggleQuestionType()` và `selectAllQuestionTypes()`.
  - Tính `availableQuestionCount`, tự hạ `questionLimit` nếu vượt quá `availableQuestionCount`, tự tắt & disable tùy chọn **Trộn thứ tự đáp án** khi chỉ chọn tự luận (`short_answer`/`long_answer`), và chặn nút **Bắt đầu làm bài** kèm cảnh báo khi chưa chọn loại nào.
  - Gửi `question_types`, `shuffle_questions`, `shuffle_options`, `question_limit` qua JSON body của `POST /api/quizzes/{quiz_id}/start`.
- **Tests:**
  - `backend/tests/test_quiz_actions.py`: Test lọc 1 loại (`long_answer`), kết hợp 2 loại + `question_limit`, loại có 0 câu trả `400`, và `Exam Mode` ẩn đáp án.
  - `frontend/src/hooks/useQuizPlayer.test.ts`: Test đếm loại câu, hạ `questionLimit`, tắt `shuffleOptions` cho tự luận, chặn start khi rỗng.

### Cổng kiểm tra
- **Đã verify:**
  - `pytest` (backend): **46 passed, 0 failed**.
  - `npx tsc --noEmit` (frontend): **0 lỗi**.
  - `npx vitest run --pool=threads --maxWorkers=1`: **8/8 files, 80/80 tests passed**.
- **Chưa verify:** Test giao diện chọn loại câu hỏi trực tiếp trên trình duyệt `http://localhost:3000/study/[quizId]`.


---

## Sửa 3 lỗi UX & Logic: Lịch sử rác, Layout 2 cột `/study/[quizId]`, Ẩn hoàn toàn Đổi mật khẩu Google (2026-12-23)

### Thay đổi đã thực hiện
1. **Lọc rác lịch sử làm bài & dọn `in_progress` trống:**
   - `frontend/src/hooks/useStudyAnalytics.ts`: Lấy kèm `attempt_answers(id)`, lọc bỏ hoàn toàn các lượt `in_progress` có `0` câu trả lời (`filterValidHistoryAttempts`), chỉ giữ lượt `submitted` hoặc `in_progress` đã trả lời ít nhất 1 câu; bổ sung `deleteAttempt()` gọi `DELETE /api/attempts/{attempt_id}`.
   - `frontend/src/app/history/page.tsx`: Với lượt `in_progress` hợp lệ, hiển thị số câu đã trả lời kèm 2 nút **Tiếp tục làm** và **Xóa lượt này**.
   - `backend/app/routers/quiz_actions.py`: Thêm endpoint `DELETE /api/attempts/{attempt_id}` (chỉ chủ sở hữu được xóa).
   - `backend/app/services/cleanup_service.py`: Thêm `cleanup_empty_in_progress_attempts()` xóa các bản ghi `attempts` trạng thái `in_progress` có 0 câu trả lời quá 1 giờ.
2. **Bố cục 2 cột cân đối cho `/study/[quizId]` & căn giữa toàn app:**
   - `frontend/src/hooks/useQuizPlayer.ts`: Lấy thêm `submitted_attempts_count` và `best_score` cho bộ đề.
   - `frontend/src/app/study/[quizId]/page.tsx`: Chuyển toàn bộ các phase sang `mx-auto w-full max-w-6xl`, thiết kế màn hình cấu hình dạng 2 cột (`lg:grid-cols-12`): cột trái là **Cấu hình lượt làm bài**, cột phải là **Thông tin & Thống kê bộ đề** (tổng câu, số lần đã làm, điểm cao nhất, thanh phân bổ theo từng loại câu hỏi, nút nhanh **Chỉnh sửa bộ đề**).
   - Đã rà soát `/profile`, `/history`, `/upload`, `/quizzes`, `/editor/[id]`, `/admin` đều đã căn giữa (`mx-auto`).
3. **Ẩn hoàn toàn card Đổi mật khẩu cho tài khoản Google:**
   - `frontend/src/types/auth.schema.ts` & `frontend/src/hooks/useAuth.ts`: `detectAuthProviders()` kiểm tra đầy đủ `identities`, `app_metadata.provider` và `app_metadata.providers`, trả về `authProvider` và `canChangePassword` (chỉ `true` khi có `email` và không phải phiên Google).
   - `frontend/src/app/profile/page.tsx`: Khi `!canChangePassword`, ẩn hoàn toàn card/tiêu đề **Đổi mật khẩu**, thay bằng thẻ thông tin gọn của Google và hiển thị rõ badge phương thức đăng nhập (`Google` / `Email & Mật khẩu`).

### Cổng kiểm tra
- **Đã verify:**
  - `pytest` (backend): **47 passed, 0 failed**.
  - `npx tsc --noEmit` (frontend): **0 lỗi**.
  - `npx vitest run --pool=threads --maxWorkers=1`: **8/8 files, 81/81 tests passed**.
- **Chưa verify:** Kiểm tra trực quan 3 trang `/history`, `/study/[quizId]` và `/profile` trên trình duyệt thực tế.


---

## Hỗ trợ đầy đủ Câu tự luận có Tình huống (`Scenario` + `sub_questions`) & Guardrail chống tách nhầm (2026-12-23)

### Thay đổi đã thực hiện
1. **Database Migration:** Tạo `supabase/migrations/006_scenario_and_subquestions.sql` bổ sung `context_text`, `sub_questions` (`jsonb DEFAULT '[]'`), và `review_reason` vào `public.questions` (giữ nguyên RLS & dữ liệu cũ).
2. **Schema chuẩn (BE & FE):**
   - `backend/app/schemas/quiz.py` & `frontend/src/types/quiz.schema.ts`: Thêm `SubQuestionSchema`, `SubQuestionForExamSchema`, `context_text`, `sub_questions`, `review_reason` khớp 100%.
3. **Pipeline bóc tách, Guardrail & Bảo mật Exam Mode (`backend/`):**
   - `docx_parser.py` & `pdf_parser.py`: Giữ nguyên tiêu đề phần (`PART I/II/III`, `ESSAY`, `Scenario`), tránh cắt chunk ngang giữa Scenario và các ý `a), b), c), d)`, gắn `current_section` cho từng chunk.
   - `gemini_client.py`: Siết prompt cấm tuyệt đối tách ý con `a), b), c), d)` thành nhiều `short_answer` rời rạc, buộc gom thành 01 câu `long_answer` có `context_text` nguyên văn + `sub_questions`.
   - `extraction_service.py`: Thêm Deterministic Guardrail tự gắn `needs_review = True`, `confidence_level = "low"` và `review_reason` cho các câu mồ côi bắt đầu bằng `a)/b)/c)/d)` hoặc chứa cụm phụ thuộc ngữ cảnh mà thiếu `context_text`, cũng như ý con thiếu `answer`.
   - `quiz_actions.py` & `grading_service.py`: `Exam Mode` tại `/start` loại bỏ sạch `sub_questions[*].answer` và `translation`; chỉ trả lại đầy đủ sau khi nộp bài (`/submit`).
4. **Editor & Quiz Player (`frontend/`):**
   - `quiz-editor-utils.ts`, `useQuizEditor.ts`, `editor/[id]/page.tsx`: Hiển thị rõ `review_reason`, hỗ trợ sửa `context_text`, thêm/sửa/xóa `sub_questions`, và tính năng **Gộp thành 1 câu Tự luận (Merge)** từ các câu bị tách nhầm.
   - `quiz-player-utils.ts`, `useQuizPlayer.ts`, `study/[quizId]/page.tsx`: Hiển thị khung **Tình huống (Scenario)** an toàn bằng `MathContent`, ô nhập riêng cho từng ý con `a, b, c, d`, và đối chiếu câu trả lời của người học với đáp án mẫu + bản dịch sau khi xem đáp án / nộp bài.

### Cổng kiểm tra
- **Đã verify:**
  - `pytest` (backend, gồm `tests/test_scenario_and_subquestions.py`): **50 passed, 0 failed**.
  - `npx tsc --noEmit` (frontend): **0 lỗi**.
  - `npx vitest run --pool=threads --maxWorkers=1`: **8/8 files, 83/83 tests passed**.
- **Chưa verify:** Chạy migration `006_scenario_and_subquestions.sql` trên Supabase Dashboard SQL Editor của bạn và test bóc tách 1 đề Essay thật với `GEMINI_API_KEY`.


---

## Siết chặt quy tắc `context_text` (Scenario) & `sub_questions` chỉ cho `long_answer` (2026-12-23)

### Thay đổi đã thực hiện
1. **Backend (`gemini_client.py` & `extraction_service.py`):**
   - Siết prompt Gemini: `context_text` và `sub_questions` chỉ dùng cho `long_answer` (và là tùy chọn), cấm tuyệt đối nhét tiêu đề chương/bài học (`Lecture 07 – ISO 9000`, `Chapter 2`, `Part II`, `Step 1 – ...`) vào `context_text`.
   - Thêm sanitizer hậu xử lý `sanitize_question_scenario_fields()` & `is_heading_only_context()`: ép `context_text = None` và `sub_questions = []` với mọi câu không phải `long_answer`; tự xóa các dòng tiêu đề ngắn bị nhầm thành Scenario; giữ nguyên câu `long_answer` thông thường không có Scenario ở trạng thái hợp lệ (`needs_review = False`).
2. **Frontend Editor (`quiz-editor-utils.ts` & `editor/[id]/page.tsx`):**
   - Ẩn hoàn toàn khung Scenario và `sub_questions` với mọi câu không phải `long_answer` (`shouldShowScenarioEditor`, `shouldShowSubQuestionsEditor`); khi đổi từ `long_answer` sang loại khác sẽ tự xóa `context_text` & `sub_questions` (và `validateBeforePublish` không gửi chúng lên DB).
   - Với `long_answer`: chỉ hiện khung Scenario khi có dữ liệu hoặc khi user bấm **Thêm tình huống** ở thanh công cụ chân thẻ (kèm nút **Xóa tình huống** để gỡ nhanh); chỉ hiện khung `sub_questions` khi có ít nhất 1 ý con hoặc khi bấm **Thêm ý con**.
3. **Frontend Player (`study/[quizId]/page.tsx`):**
   - Chỉ render khối **Tình huống (Scenario)** khi `question_type === "long_answer"` và `context_text` khác rỗng; câu `long_answer` không có `sub_questions` hiển thị 1 ô textarea trả lời dài gọn gàng.

### Cổng kiểm tra
- **Đã verify:**
  - `pytest` (backend, gồm test sanitizer mới trong `tests/test_scenario_and_subquestions.py`): **51 passed, 0 failed**.
  - `npx tsc --noEmit` (frontend): **0 lỗi**.
  - `npx vitest run --pool=threads --maxWorkers=1` (gồm test mới trong `src/hooks/useQuizEditor.test.ts`): **8/8 files, 84/84 tests passed**.
- **Chưa verify:** Test bóc tách lại đề có tiêu đề `Lecture ...` với `GEMINI_API_KEY` thật và kiểm tra trực quan trên trình duyệt.


---

## Đồng bộ Single Source of Truth `getQuestionValidationState` & sửa báo nhầm "Thiếu đáp án" ở Editor (2026-12-23)

### Thay đổi đã thực hiện
1. **Single Source of Truth (`frontend/src/lib/quiz-editor-utils.ts`):**
   - Viết `getQuestionValidationState(question)` trả về `{ status: 'valid' | 'needs_review' | 'missing_answer', missingFields: string[], message?: string }`:
     - Trắc nghiệm (`single_choice`/`multiple_choice`/`true_false`): thiếu `< 2` lựa chọn hoặc chưa chọn đáp án khớp option ID → `missing_answer`.
     - `short_answer` & `long_answer` không có ý con: kiểm tra `correct_answers` có text khác rỗng.
     - `long_answer` có `sub_questions`: **không** kiểm tra `correct_answers` bên ngoài; chỉ báo `missing_answer` nếu có ý con trống `answer` (kèm `missingFields` là các nhãn ý bị thiếu, ví dụ `['b']`).
   - Đồng bộ `needsQuestionReview()` và `validateBeforePublish()` dùng chung `getQuestionValidationState()`.
2. **Đồng bộ 100% Mục lục, Card câu hỏi & Highlight ô thiếu (`frontend/src/app/editor/[id]/page.tsx`):**
   - Mục lục bên phải, viền/badge trên Card và nút Xuất bản đều dùng chung `getQuestionValidationState(q)` — hết lệch trạng thái giữa Mục lục và Card.
   - Khi `status === 'missing_answer'`, Card hiện banner lý do cụ thể (`Thiếu đáp án: Thiếu đáp án ở ý b` / `Chưa nhập đáp án mẫu`...) và **tô viền đỏ trực tiếp vào đúng ô input bị thiếu** (ô đáp án ý con trống, ô đáp án mẫu, hoặc khối lựa chọn A/B/C/D).
3. **Backend (`backend/app/services/extraction_service.py` & `backend/tests/test_scenario_and_subquestions.py`):**
   - Đã kiểm tra và thêm unit test xác nhận `merge_and_normalize_results()` giữ `needs_review = False` cho `long_answer` có `correct_answers = []` khi tất cả `sub_questions[*].answer` đều đã có nội dung.

### Cổng kiểm tra
- **Đã verify:**
  - `pytest` (backend): **52 passed, 0 failed**.
  - `npx tsc --noEmit` (frontend): **0 lỗi**.
  - `npx vitest run --pool=threads --maxWorkers=1`: **8/8 files, 85/85 tests passed**.
- **Chưa verify:** Kiểm tra trực quan trên trình duyệt tại `http://localhost:3000/editor/[id]` với câu tự luận có `sub_questions`.


---

## Sửa chấm điểm `short_answer` (chuẩn hóa dấu câu, bỏ tách `;`) & thêm Diff Highlight (`AnswerDiffView`) (2026-12-23)

### Thay đổi đã thực hiện
1. **Bỏ bẫy tách đáp án bằng dấu `;` ở Editor (`frontend/src/app/editor/[id]/page.tsx`):**
   - Chuyển ô đáp án của `short_answer` sang danh sách từng đáp án riêng biệt kèm nút **Thêm đáp án chấp nhận khác** (giữ nguyên hoàn toàn dấu `;` nằm bên trong câu đáp án).
2. **Nâng cấp chấm điểm `short_answer` ở Backend (`backend/app/services/grading_service.py`):**
   - Bổ sung `normalize_short_answer(text)`: chuẩn hóa Unicode (`NFKC`), bỏ dấu câu mở đầu/kết thúc vô nghĩa (`:`, `-`, `.`, `;`, `•`), gom khoảng trắng thừa và chuyển về chữ thường trước khi so sánh với `correct_answers`.
3. **Thêm Diff Highlight bôi đỏ chỗ sai (`frontend/src/lib/answer-diff.ts`, `frontend/src/components/AnswerDiffView.tsx`, `frontend/src/app/study/[quizId]/page.tsx`):**
   - Tạo thuật toán LCS diff thuần TypeScript (không cài thêm thư viện, không dùng `dangerouslySetInnerHTML`): bôi nền đỏ + chữ đỏ phần sai/dư ở câu trả lời của người học, và bôi nền xanh lá phần thiếu/khác ở đáp án mẫu cho các câu `short_answer` / `long_answer` bị chấm `Sai` (giữ nguyên hiển thị mặc định nếu bỏ trống `(Chưa trả lời)`).

### Cổng kiểm tra
- **Đã verify:**
  - `pytest` (backend, kèm test `normalize_short_answer` & dấu `;` trong `tests/test_quiz_actions.py`): **52 passed, 0 failed**.
  - `npx tsc --noEmit` (frontend): **0 lỗi**.
  - `npx vitest run --pool=threads --maxWorkers=1` (kèm `src/lib/answer-diff.test.ts`): **9/9 files, 87/87 tests passed**.
- **Chưa verify:** Test nộp bài `short_answer` trực tiếp trên trình duyệt `http://localhost:3000/study/[quizId]` để xem trực quan phần Diff Highlight.


---

## Chấm điểm Hybrid 2 tầng (Chặt yêu cầu, Thoáng dấu câu) & Tô màu 4 trạng thái kết quả (2026-12-23)

### Thay đổi đã thực hiện
1. **Database Migration & Shared Schemas:**
   - Tạo `supabase/migrations/007_hybrid_grading_columns.sql` bổ sung `grading_status`, `ai_feedback`, `sub_results` vào `public.attempt_answers`.
   - Đồng bộ `GradingStatus` & `SubQuestionGradeResult` ở `backend/app/schemas/quiz.py`, `frontend/src/types/quiz.schema.ts`, `frontend/src/lib/quiz-player-utils.ts` và `docs/SCHEMA.md`.
2. **Backend Hybrid 2-Tier Grading (`backend/app/services/grading_service.py`, `gemini_client.py`, `quiz_actions.py`):**
   - **Tầng 1 (`normalize_for_exact_match`):** Chuẩn hóa Unicode `NFKC`, chữ thường, loại bỏ toàn bộ dấu câu (`.,;:!?-()"'...`) và gom khoảng trắng. Khớp mẫu → `exact_match`, `is_correct = True`, `ai_feedback = None` (0 lượt gọi Gemini).
   - **Tầng 2 (`GeminiClient.grade_open_answers_batch`):** Gom tất cả câu tự luận & ý con chưa khớp Tầng 1 vào **01 request batch duy nhất** với rubric chấm chặt (`semantic_match` = đạt đủ yêu cầu → `is_correct = True`; `partial` = thiếu ý → `is_correct = False`, 0 điểm; `incorrect` = sai/lạc đề → `is_correct = False`).
   - **Fallback an toàn:** Khi Gemini lỗi/hết quota, so khớp từ khóa (bỏ dấu câu & stopwords) ở ngưỡng `>= 0.85` → `semantic_match`, ngược lại `incorrect`.
   - **Chấm câu tự luận có `sub_questions`:** Chấm từng ý `a, b, c, d` lưu vào `sub_results`; câu lớn chỉ `is_correct = True` khi tất cả ý con đều đạt, nếu có ý đúng ý sai → `partial` (`is_correct = False`, 0 điểm).
3. **Frontend 4-Color Results UI & Diff (`frontend/src/lib/answer-diff.ts`, `AnswerDiffView.tsx`, `study/[quizId]/page.tsx`):**
   - Phân biệt 4 trạng thái bằng màu sắc & badge rõ ràng: **Xanh lá** (`Đúng (Khớp mẫu)`), **Xanh dương** (`Đúng (Đạt yêu cầu)`), **Vàng cam** (`Thiếu ý (0 điểm)`), **Đỏ** (`Sai (0 điểm)`).
   - Bổ sung **Thanh tổng quan câu hỏi** tô màu từng ô số câu kèm legend sau khi nộp bài, nâng cấp `AnswerDiffView` (tô xanh nhẹ phần diễn đạt khác với `semantic_match`, tô đỏ/xanh với `partial`/`incorrect`, kèm `ai_feedback`), và hiển thị badge màu + `ai_feedback` riêng cho từng ý con `a, b, c, d`.

### Cổng kiểm tra
- **Đã verify:**
  - `pytest` (backend, gồm `tests/test_hybrid_grading.py`): **55 passed, 0 failed**.
  - `npx tsc --noEmit` (frontend): **0 lỗi**.
  - `npx vitest run --pool=threads --maxWorkers=1` (gồm test mới ở `src/lib/answer-diff.test.ts`): **9/9 files, 88/88 tests passed**.
- **Chưa verify:** Chạy migration `007_hybrid_grading_columns.sql` trên Supabase Dashboard SQL Editor của bạn và test nộp bài tự luận với `GEMINI_API_KEY` thật.


---

## Tối ưu bố cục toàn màn hình khi làm bài & Popup cảnh báo trước khi nộp bài (`/study/[quizId]`) (2026-12-23)

### Thay đổi đã thực hiện
1. **Bố cục toàn màn hình trạng thái đang làm bài (`frontend/src/app/study/[quizId]/page.tsx`):**
   - Khung ngoài dùng `min-h-[calc(100vh-4rem)] max-w-6xl mx-auto flex flex-col gap-5 py-4` để trải đều chiều cao màn hình desktop.
   - **Top Bar sticky:** hiển thị tên bộ đề, badge chế độ (`Luyện tập` / `Thi thử`), tiến độ `Đã làm X/Y câu` + thanh progress bar, đồng hồ đếm ngược (Exam Mode) và nút **Nộp bài**.
   - **Main Grid 12 cột (`lg:grid-cols-12 items-stretch`):**
     - Cột trái (`lg:col-span-8`): Card câu hỏi `flex flex-col justify-between min-h-[460px]` có khung nhập liệu rộng rãi cho `short_answer` (`rows={3}`), `long_answer` (`rows={6}`), `sub_questions` (`rows={4}`) và thanh chân card cố định (**Câu trước**, **Kiểm tra đáp án** + **Giải thích AI** ở Practice Mode, **Câu tiếp theo** hoặc **Nộp bài** ở câu cuối).
     - Cột phải (`lg:col-span-4`): Bảng **Danh sách câu hỏi** (`lg:sticky lg:top-20`) phân biệt 4 trạng thái (`Đang xem`, `Đã làm đủ`, `Đang làm dở`, `Chưa làm`), thống kê nhanh và nút **Nộp bài**.
2. **Popup (Modal) cảnh báo trước khi nộp bài (`frontend/src/lib/quiz-player-utils.ts`, `useQuizPlayer.ts`, `study/[quizId]/page.tsx`):**
   - Thêm `getQuestionCompletionState()` & `computeIncompleteQuestions()` nhận diện chính xác câu trắc nghiệm bỏ trống, câu trả lời ngắn chỉ toàn dấu cách, và câu `long_answer` có `sub_questions` mới làm dở một vài ý.
   - Thêm `isSubmitModalOpen`, `openSubmitModal`, `closeSubmitModal`, `confirmSubmit`, `jumpToQuestionFromModal` (hỗ trợ phím `Esc` và focus nút ưu tiên); khi đồng hồ Exam Mode về `00:00` gọi thẳng `confirmSubmit()` để tự động nộp không bị kẹt bởi modal.
   - Modal hiển thị danh sách chip các câu chưa hoàn thành (kèm nhãn ý con bị thiếu) — bấm vào số câu sẽ đóng modal và nhảy thẳng tới câu đó.

### Cổng kiểm tra
- **Đã verify:**
  - `npx tsc --noEmit` (frontend): **0 lỗi**.
  - `npx vitest run --pool=threads --maxWorkers=1` (gồm test mới trong `src/hooks/useQuizPlayer.test.ts`): **9/9 files, 89/89 tests passed**.
- **Chưa verify:** Kiểm tra trực quan bố cục toàn màn hình và popup cảnh báo nộp bài trên trình duyệt `http://localhost:3000/study/[quizId]`.


---

## Sửa bóc nhầm tên bộ đề (`PART I...`) & tinh chỉnh giao diện màn hình làm bài (`/study/[quizId]`) (2026-12-23)

### Thay đổi đã thực hiện
1. **Chống AI lấy nhầm tiêu đề phần con làm tên bộ đề (`backend/`):**
   - `backend/app/services/gemini_client.py`: Cập nhật system instruction bắt buộc lấy tiêu đề chung ở đầu tài liệu làm `detected_title`, cấm lấy tiêu đề phần con (`PART I...`, `Section A`, `Short-Answer Questions`...).
   - `backend/app/services/extraction_service.py`: Thêm `sanitize_detected_title()`, `is_section_heading_title()`, `extract_first_valid_title_line()`, `clean_filename_to_title()` tự động fallback sang dòng tiêu đề đầu tiên hợp lệ của tài liệu hoặc tên file đã làm sạch.
2. **Tinh chỉnh giao diện làm bài (`frontend/src/app/study/[quizId]/page.tsx`):**
   - **Badge bộ lọc trên Top Bar:** Khi người học lọc theo loại câu hỏi (ví dụ chỉ `Trả lời ngắn`), hiển thị badge `Lọc: Trả lời ngắn` ngay cạnh tên bộ đề.
   - **Bỏ lặp nút `Nộp bài` trên desktop:** Ẩn nút `Nộp bài` ở Top Bar trên desktop (`lg:hidden`), giữ đúng **01 nút `Nộp bài`** duy nhất ở cột phải trên desktop.
   - **Đồng bộ `Đánh dấu xem lại`:** Hiển thị badge cờ màu tím (`bg-violet-600`) nổi bật ở góc trên phải của ô số câu hỏi trong lưới mà không đè màu trạng thái làm bài, và bổ sung mục **Đánh dấu xem lại** vào phần chú thích (legend).
   - **Bỏ khoảng trắng thừa trong Card câu hỏi:** Đổi grid từ `items-stretch` → `items-start`, bỏ `min-h-[460px]` và `mt-auto`, dùng khoảng cách tự nhiên `mt-6 pt-5 border-t`.

### Cổng kiểm tra
- **Đã verify:**
  - `pytest` (backend, kèm test `sanitize_detected_title` trong `tests/test_scenario_and_subquestions.py`): **56 passed, 0 failed**.
  - `npx tsc --noEmit` (frontend): **0 lỗi**.
  - `npx vitest run --pool=threads --maxWorkers=1` (gồm test mới trong `src/hooks/useQuizPlayer.test.ts`): **9/9 files, 90/90 tests passed**.
- **Chưa verify:** Kiểm tra trực quan trên trình duyệt tại `http://localhost:3000/study/[quizId]` và test bóc tách 1 file đề mới với `GEMINI_API_KEY` thật.


---

## Kiểm toán Bảo mật (Security Audit) & Vá lỗ hổng toàn diện (2026-12-23)

### Các lỗ hổng đã phát hiện & đã vá triệt để
1. **Database & RLS (`supabase/migrations/008_security_hardening.sql`):**
   - **Phát hiện:** `attempts_update_own` và `attempt_answers_update_own` cho phép user tự `UPDATE` trực tiếp `score`, `is_correct`, `grading_status` từ trình duyệt qua Supabase Client; trigger `profiles` trước đó vẫn cho admin sửa trực tiếp từ browser thay vì khóa tuyệt đối cho `service_role`.
   - **Đã vá:** Thu hồi quyền của role `anon` trên toàn bộ 6 bảng; khóa cứng trigger `BEFORE UPDATE` trên `public.profiles` (chỉ `service_role` mới được sửa `role` và các cột quota); xóa policy `INSERT`/`UPDATE` trực tiếp của `authenticated` trên `attempts`/`attempt_answers` và thêm trigger chống sửa `score`, `correct_count`, `status`, `submitted_at`, `is_correct`, `grading_status`, `ai_feedback`, `sub_results` ngoài `service_role`.
2. **Backend Rate Limit, Zip-Bomb, CORS & Error Sanitization (`backend/`):**
   - **Phát hiện:** Chưa có rate limit trên `/explain`, `/extraction/jobs`, `/submit`; `validator.py` chưa kiểm tra tổng dung lượng giải nén của `.docx` (nguy cơ Zip bomb); chưa có global exception handler chặn rò rỉ stack trace.
   - **Đã vá:**
     - Tạo `backend/app/core/rate_limit.py` (sliding-window thread-safe): giới hạn `/explain` (15/phút/user), `/extraction/jobs` & `/retry` (5/phút/user), `/submit` (15/phút/user) → trả `429 Too Many Requests`.
     - Bổ sung chặn Zip bomb `.docx` (tối đa 100 MB giải nén, tối đa 1000 entry, trả `413`) và mã `413` cho file vượt 20 MB tại `validator.py`.
     - Chặn wildcard `*` trong `cors_origins` (`config.py`) và thêm global exception handler trả JSON lỗi chung (`main.py`).
     - Xác nhận 100% endpoint thao tác tài nguyên đều kiểm tra ownership (`owner_id` / `user_id == current_user.user_id`) hoặc `require_admin`.
3. **Chống Prompt Injection khi chấm điểm (`grading_service.py`, `gemini_client.py`):**
   - Giới hạn độ dài (`short_answer <= 1000` ký tự, `long_answer` / ý con `<= 3000` ký tự), lọc thẻ giả `</student_answer>`, bọc bài làm trong `<student_answer>...</student_answer>` và thêm chỉ thị cứng chống Prompt Injection vào `GRADING_SYSTEM_INSTRUCTION`.
4. **Bảo mật Frontend (`MathContent.tsx`, `next.config.ts`):**
   - Xác nhận không rò rỉ `GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY` hay dùng `dangerouslySetInnerHTML` trong `frontend/src/`.
   - Bật tường minh `trust: false, strict: false, throwOnError: false` cho `rehype-katex` trong `MathContent.tsx` chống Stored XSS qua LaTeX.
   - Thêm Security Headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`) vào `frontend/next.config.ts`.

### Cổng kiểm tra bảo mật
- **Đã verify:**
  - `pytest` (backend, gồm 5 bộ test bảo mật mới trong `backend/tests/test_security.py`): **61 passed, 0 failed**.
  - `npx tsc --noEmit` (frontend): **0 lỗi**.
  - `npx vitest run --pool=threads --maxWorkers=1`: **9/9 files, 90/90 tests passed**.
- **Chưa verify:** Chạy migration `008_security_hardening.sql` trên Supabase Dashboard SQL Editor của bạn để kích hoạt các trigger & RLS mới trên DB production.


---

## Kiểm toán & Chống SQL Injection / PostgREST Filter Injection Toàn Diện (2026-12-23)

### 1. Kết quả rà soát toàn bộ codebase
- **PostgREST Filters (`.or()`, `.filter()`, `.ilike()`, `.like()`, `.textSearch()`):** Không phát hiện lệnh gọi PostgREST filter ghép chuỗi thô nào ở cả `backend/app/` lẫn `frontend/src/`. Tuy nhiên đã bổ sung lớp phòng thủ chiều sâu (defense-in-depth) bằng hàm làm sạch dùng chung cho cả Backend và Frontend.
- **Strict Input Validation (FastAPI `UUID` & `Literal` allowlist):** Xác nhận 100% path/body ID (`quiz_id`, `job_id`, `question_id`, `attempt_id`, `user_id`) đều khai báo kiểu `UUID` chuẩn và mọi tham số lọc (`role`, `status`, `mode`, `question_types`) đều dùng `Literal` allowlist (chặn payload độc hại ngay bằng `422 Unprocessable Entity`).
- **Raw SQL & PostgreSQL Functions (`supabase/migrations/*.sql` & `backend/`):**
  - `backend/app/`: 0 truy vấn raw SQL ghép chuỗi.
  - `supabase/migrations/`: 100% hàm `SECURITY DEFINER` đã có `SET search_path = public`; 100% câu `EXECUTE` động (`003_extraction_pipeline.sql`, `005_long_answer_question_type.sql`) đều dùng `format('... %I', constraint_name)`.
  - Đã bổ sung migration `supabase/migrations/009_function_search_path_hardening.sql` cố định `SET search_path = public` cho hàm trigger `public.set_updated_at()`.

### 2. Các thay đổi đã triển khai
- **Backend:**
  - Tạo `backend/app/core/sanitize.py` với `sanitize_postgrest_search(keyword, max_length=100)` — cắt giới hạn 100 ký tự, loại bỏ ký tự điều khiển cú pháp PostgREST (`,`, `(`, `)`, `.`, `"`, `'`, `\`, `%`, `_`, `*`, `;`) và SQL comment (`--`, `/*`, `*/`).
  - Tích hợp `sanitize_postgrest_search` vào tìm kiếm người dùng & bộ đề trong `backend/app/routers/admin.py`.
- **Frontend:**
  - Tạo `frontend/src/lib/sanitize.ts` với `sanitizePostgrestSearch(keyword, maxLength=100)`.
  - Tích hợp `sanitizePostgrestSearch` vào `frontend/src/hooks/useAdminDashboard.ts` và `frontend/src/hooks/useQuizLibrary.ts`.
- **Database Migration:**
  - Tạo `supabase/migrations/009_function_search_path_hardening.sql`.
- **Security Tests:**
  - Bổ sung 3 unit/integration test vào `backend/tests/test_security.py` kiểm chứng payload `' OR 1=1 --`, `test%,role.eq.admin`, `a),id.neq.0` và chặn UUID/Enum SQLi trả `422`.
  - Tạo `frontend/src/lib/sanitize.test.ts` kiểm chứng `sanitizePostgrestSearch`.

### 3. Cổng kiểm tra (Verification)
- **Đã verify:**
  - Backend `pytest`: **64 passed, 0 failed**.
  - Frontend `npx tsc --noEmit`: **0 errors**.
  - Frontend `npx vitest run --pool=threads --maxWorkers=1`: **10 test files, 92 passed, 0 failed**.
- **Chưa verify:**
  - Chạy migration `supabase/migrations/009_function_search_path_hardening.sql` trên Supabase Dashboard SQL Editor thật.


---

## Sửa Triệt Để Tiêu Đề Bộ Đề, Badge Lọc (Kể Cả Sau F5) & Tinh Chỉnh UX Làm Bài (2026-12-23)

### 1. Backend
- **`docx_parser.py` & `pdf_parser.py`:** Trích xuất riêng `document_header_lines` (tối đa 5 dòng chữ khác rỗng đầu tài liệu trước `PART I` / `PHẦN I` / `SECTION 1` / `CHAPTER` / câu hỏi đánh số).
- **`extraction_service.py`:** Nâng cấp `sanitize_detected_title` bắt thêm `^(part|phần|section|chương|chapter)\s+[ivxlcdm\d]+` và tiêu đề chỉ chứa loại câu hỏi; tự động ghép gọn tối đa 2 dòng đầu hợp lệ từ `document_header_lines` (VD: `"SOFTWARE PROCESS AND QUALITY MANAGEMENT - EXAM REVIEW GUIDE"`), fallback về `file_title` đã làm sạch nếu không có header.
- **`quiz_actions.py`:** Bổ sung `quiz_total_questions` và `selected_question_types` vào phản hồi `POST /api/quizzes/{quiz_id}/start`.

### 2. Frontend
- **`quiz-player-utils.ts` & `useQuizPlayer.ts`:**
  - Lưu kèm `quiz_total_questions` và `selected_question_types` vào `AutosaveState` (`localStorage`) để giữ nguyên badge lọc ngay cả khi người dùng tải lại trang (F5).
  - Thêm helper `computeActiveFilterLabel` và `canCheckPracticeAnswer` (disable nút `Kiểm tra đáp án` khi câu `short_answer`/`long_answer` chưa nhập nội dung).
- **`/study/[quizId]` (`page.tsx`):**
  - Top Bar hiển thị rõ badge `Lọc: ...` ngay cạnh badge chế độ (kể cả sau reload).
  - Cân lại khung ngoài `max-w-7xl py-6 lg:py-8`, bổ sung dải gợi ý phím tắt (`← / →` chuyển câu, `Ctrl + Enter` kiểm tra đáp án) + số câu đánh dấu xem lại + trạng thái tự lưu tiến độ ngay dưới Card câu hỏi.
  - Đồng bộ icon `Đánh dấu xem lại` (màu tím + cờ) giữa nút trong card và bảng chú thích bên phải.
  - Disable nút `Kiểm tra đáp án` khi ô trả lời ngắn/dài còn trống; giữ `Giải thích AI` luôn bấm được.
- **`AppShell.tsx`:** Bỏ chữ `Admin` lặp thừa ở khung `Hạn mức hôm nay` (chỉ giữ `Không giới hạn` trong khung hạn mức và badge `Admin` ở dòng tài khoản).

### 3. Cổng kiểm tra (Verification)
- **Đã verify:**
  - Backend `pytest`: **65 passed, 0 failed** (gồm test `docx_parser` + `sanitize_detected_title` ghép 2 dòng header & fallback tên file).
  - Frontend `npx tsc --noEmit`: **0 errors**.
  - Frontend `npx vitest run --pool=threads --maxWorkers=1`: **10 test files, 94 passed, 0 failed** (gồm test `computeActiveFilterLabel` sau F5 reload và `canCheckPracticeAnswer` disable khi rỗng).
- **Chưa verify:**
  - Chưa test upload thủ công một file `.docx` thật với `GEMINI_API_KEY` trực tiếp trên trình duyệt sau khi cập nhật.


---

## Sửa Layout Trang Chủ, Thiết Kế Lại Trang Lịch Sử & Ẩn Triệt Để Đổi Mật Khẩu Google OAuth (2026-12-23)

### 1. Trang chủ (`frontend/src/app/page.tsx`)
- Căn giữa bằng `mx-auto w-full max-w-6xl px-4 py-8 sm:px-6` và mở rộng lưới 3 thẻ chức năng chính (`grid-cols-1 gap-6 md:grid-cols-3`).
- Bổ sung thanh thống kê học tập nhanh (4 thẻ) và khối **Bộ đề gần đây & Tiếp tục ôn tập** (hiển thị lượt làm gần nhất, nút ôn câu hay sai, danh sách bộ đề gần đây kèm lối tắt `Làm bài` / `Sửa`).

### 2. Trang Lịch sử & Câu hay sai (`frontend/src/app/history/page.tsx` & `useStudyAnalytics.ts`)
- Cân lại khung ngoài `mx-auto w-full max-w-6xl`, thêm thanh thống kê nhanh 4 thẻ (`Tổng lượt đã làm`, `Điểm trung bình`, `Tổng số câu hay sai`, `Tỷ lệ hoàn thành`).
- Tách 2 Tab rõ ràng (`Lịch sử các lần làm bài` dạng bảng gọn đầy đủ thông tin + `Câu hay sai (X)`).
- Trong Tab `Câu hay sai`: bổ sung tìm kiếm & bộ lọc mức độ (`Tất cả`, `Sai ≥ 2 lần`, `Sai ≥ 3 lần`), gom nhóm theo bộ đề dạng **Collapsible Accordion** (mặc định mở nhóm đầu tiên, nút `Ôn X câu sai` nằm ngay trên thanh tiêu đề nhóm, không lặp tên bộ đề ở từng câu, hỗ trợ `Xem thêm` mỗi 10 câu).

### 3. Ẩn triệt để Đổi mật khẩu cho phiên Google OAuth (`auth.schema.ts`, `useAuth.ts`, `/profile`)
- Bổ sung `decodeJwtAmrMethods(accessToken)` giải mã payload JWT `access_token` đọc mảng `amr` (`oauth` vs `password`).
- Xử lý triệt để trường hợp tài khoản bị auto-link có cả `email` và `google` (`providers: ['email', 'google']`, `provider: 'email'`) nhưng phiên hiện tại đăng nhập bằng Google (`amr = oauth`) → `isOAuthSession = true`, `canChangePassword = false`, `authMethodLabel = "Google OAuth"`.
- Trên `/profile`: ẩn hoàn toàn card `Đổi mật khẩu` khi `!canChangePassword` và hiển thị thông báo bảo mật Google cùng badge `Đăng nhập: Google OAuth`.

### 4. Cổng kiểm tra (Verification)
- **Đã verify:**
  - Frontend `npx tsc --noEmit`: **0 errors**.
  - Frontend `npx vitest run --pool=threads --maxWorkers=1`: **11 test files, 98 passed, 0 failed** (gồm test JWT `amr` cho tài khoản auto-link trong `auth.schema.test.ts` và test gom nhóm Accordion + 2 Tab trong `useStudyAnalytics.test.ts`).
- **Chưa verify:**
  - Kiểm tra thủ công trực tiếp trên trình duyệt với tài khoản Google OAuth auto-link thật.


---

## Tính Năng Công Khai Bộ Đề (Public Quizzes) & Thư Viện Cộng Đồng (2026-12-23)

### 1. Database Migration (`supabase/migrations/011_public_quizzes_community.sql`)
- Bổ sung `published_at TIMESTAMPTZ NULL`, `author_name TEXT NULL` (cùng `is_public BOOLEAN NOT NULL DEFAULT false` và partial index `idx_quizzes_public_published`) cho bảng `public.quizzes` nhằm hiển thị tên tác giả mà không cần expose bảng `profiles` hay email.
- Cập nhật RLS `SELECT` cho `authenticated` trên `public.quizzes` và `public.questions` cho phép đọc khi `owner_id = auth.uid() OR is_public = true OR public.is_admin()`, đồng thời giữ nghiêm ngặt `INSERT / UPDATE / DELETE` chỉ dành cho `owner_id = auth.uid()`.

### 2. Backend (`backend/app/routers/`)
- **`quiz_actions.py`:**
  - `GET /api/quizzes/public`: trả danh sách bộ đề `is_public = true` có hỗ trợ tìm kiếm qua `sanitize_postgrest_search`, lọc môn học, phân trang, kèm `author_name`, `question_count`, `subject_tag` — tuyệt đối không trả email tác giả.
  - `PATCH /api/quizzes/{quiz_id}/visibility`: xác minh chủ sở hữu (hoặc Admin khi tắt `is_public = false`); khi bật công khai kiểm tra bộ đề có >= 1 câu hỏi và không thiếu đáp án (trả `400` nếu thiếu), tự gán `published_at = now()` và `author_name` từ `profiles.display_name` (fallback `"Thành viên StudyCorner"`).
  - Xác nhận `/start`, `/submit`, `/explain` hỗ trợ user khác làm bài trên bộ đề `is_public = true` trong khi vẫn ẩn đáp án ở `Exam Mode`.
- **`admin.py`:** Thêm `PATCH /api/admin/quizzes/{quiz_id}/unpublish` cho phép Admin gỡ công khai bộ đề vi phạm.

### 3. Frontend (`frontend/`)
- **`/quizzes` (`useQuizLibrary.ts` & `quizzes/page.tsx`):**
  - Tách 2 Tab rõ ràng: **`Bộ đề của tôi`** | **`Thư viện cộng đồng`**.
  - Ở `Bộ đề của tôi`: hiển thị badge `Công khai` / `Riêng tư` và nút chuyển trạng thái ngay trên từng thẻ bộ đề.
  - Ở `Thư viện cộng đồng`: tìm kiếm theo tên/môn học/tác giả, hiển thị tên tác giả và nút **`Làm bài ngay`** (ẩn nút `Sửa`/`Xóa` nếu không phải chủ sở hữu).
- **`/editor/[id]` (`useQuizEditor.ts` & `editor/[id]/page.tsx`):** Bổ sung nút bật/tắt `Đang công khai` / `Riêng tư · Công khai` ngay trên header khi chỉnh sửa bộ đề.
- **`/admin` (`useAdminDashboard.ts` & `admin/page.tsx`):** Thêm cột `Trạng thái` (`Công khai` / `Riêng tư`) và nút **`Gỡ công khai`** cho Admin.

### 4. Cổng kiểm tra (Verification)
- **Đã verify:**
  - Backend `pytest` (gồm `backend/tests/test_public_quizzes.py`): **66 passed, 0 failed** (kiểm chứng User A công khai → User B `/start` & `/submit` thành công, chặn User B tắt công khai `403`, chặn bộ đề rỗng/thiếu đáp án `400`, không lộ `email`, Admin gỡ công khai `200`).
  - Frontend `npx tsc --noEmit`: **0 errors**.
  - Frontend `npx vitest run --pool=threads --maxWorkers=1` (gồm `frontend/src/hooks/useQuizLibrary.test.ts`): **12 test files, 101 passed, 0 failed**.
- **Chưa verify:**
  - Chạy migration `supabase/migrations/011_public_quizzes_community.sql` trên Supabase Dashboard SQL Editor thật.


---

## Tối Ưu UX Màn Hình Làm Bài (`/study/[quizId]`) (2026-12-26)

### 1. Nút điều hướng & Nút Lưu câu trả lời (`study/[quizId]/page.tsx`, `useQuizPlayer.ts`)
- Đổi nút **`Câu tiếp theo`** sang style nổi bật chính (`bg-blue-600 hover:bg-blue-700 text-white font-semibold px-5 py-2.5 shadow-sm`, kèm `→`) và **`Câu trước`** sang style phụ tương phản rõ (`bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 font-medium px-4 py-2.5`, kèm `←`).
- Bổ sung nút **`Lưu câu trả lời`** riêng cho `short_answer` và `long_answer` với trạng thái `Chưa lưu` (vàng cam nổi bật) và `Đã lưu` (xanh lá); đồng bộ `saved_answers` trong `localStorage` autosave và vẫn tự động gom nội dung đang gõ khi nộp bài để không mất bài.

### 2. Phím tắt bàn phím an toàn (`resolveStudyKeyboardShortcut`)
- `←` / `→` chỉ chuyển câu khi KHÔNG focus trong `<input>` / `<textarea>`.
- `Alt + ←` / `Alt + →` chuyển câu mọi lúc kể cả khi đang gõ; `Esc` thoát focus (`blur`) khỏi ô nhập liệu.
- `1`–`4` / `A`–`D` chọn nhanh đáp án trắc nghiệm theo thứ tự hiển thị (khi không focus ô nhập); `Ctrl/Cmd + Enter` lưu câu trả lời (và chấm ngay ở Practice Mode); `F` bật/tắt cờ `Đánh dấu xem lại`.
- Cập nhật thanh gợi ý phím tắt bên dưới card câu hỏi khớp đầy đủ.

### 3. Chuẩn hóa màu sắc & trạng thái Question Navigator
- Trắc nghiệm (`single_choice`, `multiple_choice`, `true_false`): chỉ có 2 trạng thái `Chưa làm` (trắng `bg-white border-slate-200`) và `Đã làm đủ` (xanh lá `bg-emerald-50 border-emerald-500`), không bao giờ có `Đang làm dở`.
- `short_answer` & `long_answer`: chưa gõ → `Chưa làm`; đã gõ nhưng chưa bấm `Lưu` / sửa lại chữ / thiếu ý con → `Đang làm dở` (vàng cam `bg-amber-50 border-amber-400`); đã điền đủ và đã bấm `Lưu` (hoặc `Kiểm tra đáp án`) → `Đã làm đủ` (xanh lá).
- `Đang xem`: giữ nguyên màu nền trạng thái thực tế và bọc viền nổi `ring-2 ring-blue-600 ring-offset-2`; `Đánh dấu xem lại`: cờ tím góc phải trên đồng bộ legend.

### 4. Sửa lỗi đảo đáp án bị đảo luôn chữ A, B, C, D (`quiz-player-utils.ts`)
- Bổ sung `stripOptionPrefix(text)` (xóa `A.`, `B)`, `c:`, `D -` ở đầu nội dung) và `formatDisplayOptions(options, { shuffle, seed })` với PRNG deterministic (`createSeededRng`) ổn định theo `attempt_id + question_id`.
- Nhãn hiển thị luôn cố định `A, B, C, D` từ trên xuống, đồng thời giữ nguyên `id` (`original_key`) để chấm điểm và ánh xạ đáp án đúng khi xem kết quả.

### 5. Cổng kiểm tra (Verification)
- **Đã verify:**
  - Frontend `npx tsc --noEmit`: **0 errors**.
  - Frontend `npx vitest run --pool=threads --maxWorkers=1`: **12 test files, 104 passed, 0 failed** (gồm 3 test mới trong `useQuizPlayer.test.ts` cho `stripOptionPrefix` + seeded shuffle A–D, trạng thái dirty/saved `short_answer` vs `multiple_choice`, và `resolveStudyKeyboardShortcut`).
- **Chưa verify:**
  - Kiểm tra thủ công phím tắt và trải nghiệm màu sắc trực tiếp trên trình duyệt.


---

## Giai Đoạn V2 (Đợt 1) — Tạo Câu Hỏi Từ Lý Thuyết, Flashcard & Spaced Repetition SM-2 (2026-12-26)

### 1. Database Migration (`supabase/migrations/012_flashcard_reviews.sql`)
- Tạo bảng `public.flashcard_reviews` (`ease_factor`, `interval_days`, `repetitions`, `next_review_at`, `last_reviewed_at`, `UNIQUE(user_id, question_id)`).
- Bật RLS nghiêm ngặt theo `user_id = auth.uid()`, thu hồi quyền `anon`, bổ sung 2 index `(user_id, next_review_at)` và `(user_id, quiz_id)`.

### 2. Backend (`backend/`)
- **Tạo câu hỏi từ lý thuyết (`extraction.py`, `extraction_service.py`, `gemini_client.py`):**
  - Mở rộng `POST /api/extraction/jobs` nhận thêm `mode` (`extract_exam` | `generate_from_theory`), `question_count` (10–40), `question_types` (`multiple_choice`, `short_answer`, `long_answer`), `difficulty` (`easy` | `medium` | `hard`).
  - Thêm `THEORY_GENERATION_SYSTEM_INSTRUCTION` chuyên biệt sinh câu hỏi kèm đáp án mẫu và giải thích ngắn theo `ExtractionResultSchema`, giữ nguyên rate limit, kiểm tra quota và magic bytes.
- **Spaced Repetition SM-2 (`sm2_service.py`, `flashcards.py`, `main.py`):**
  - `GET /api/flashcards/due` (lọc tùy chọn theo `quiz_id`, hỗ trợ cả bộ đề của mình và `is_public = true`, cô lập hoàn toàn dữ liệu review theo `current_user.user_id`).
  - `POST /api/flashcards/review`: tính SM-2 cho 4 mức `again` / `hard` / `good` / `easy` (`ease_factor >= 1.30`) và upsert vào `flashcard_reviews`.

### 3. Frontend (`frontend/`)
- **Trang `/upload`:** Bổ sung bộ chuyển đổi 2 chế độ **Bóc tách đề thi có sẵn** vs **Tạo câu hỏi từ lý thuyết** cùng form cấu hình số lượng câu (10/20/30), loại câu hỏi và độ khó.
- **Flashcard & Spaced Repetition (`FlashcardPlayer.tsx`, `useFlashcards.ts`, `/study/[quizId]/flashcards`, `/flashcards/due`):**
  - Giao diện lật thẻ hỗ trợ KaTeX, tùy chọn ẩn/hiện đáp án gợi ý cho MCQ, phím tắt `Space` lật thẻ và `1`–`4` đánh giá mức nhớ kèm nhãn thời gian dự kiến.
- **Trang chủ (`/`) & Thư viện (`/quizzes`):** Bổ sung banner **`Cần ôn hôm nay (X thẻ Flashcard)`** dẫn tới `/flashcards/due` và nút **`Flashcard`** cạnh `Làm bài` ở cả *Bộ đề của tôi* và *Thư viện cộng đồng*.

### 4. Cổng kiểm tra (Verification)
- **Đã verify:**
  - Backend `pytest` (gồm `backend/tests/test_v2_flashcards_and_theory.py`): **69 passed, 0 failed**.
  - Frontend `npx tsc --noEmit`: **0 errors**.
  - Frontend `npx vitest run --pool=threads --maxWorkers=1` (gồm `frontend/src/lib/flashcard-utils.test.ts`): **13 test files, 107 passed, 0 failed**.
  - Đã cập nhật `docs/SCHEMA.md` và append kết quả vào `docs/PROGRESS.md`.
- **Chưa verify:**
  - Chạy migration `supabase/migrations/012_flashcard_reviews.sql` trên Supabase Dashboard SQL Editor và test sinh câu hỏi từ file lý thuyết thật bằng `GEMINI_API_KEY`.


---

## Tái Cấu Trúc UX/IA — Sidebar Gọn, Thẻ Bộ Đề Tối Giản & Trang Hub `/quizzes/[id]` (2026-12-26)

### 1. Sidebar gọn gàng (`AppShell.tsx`)
- Đưa nút CTA chính **`+ Tạo bộ đề`** (`/upload`) lên đầu Sidebar.
- Khóa gọn 3 mục điều hướng chính (`Trang chủ`, `Thư viện bộ đề`, `Lịch sử & Câu sai`) và nhóm dưới cùng tách bằng đường kẻ mảnh (`Hồ sơ & Hạn mức`, `Quản trị hệ thống` cho Admin, box hạn mức, user menu).

### 2. Tối giản thẻ bộ đề ở Thư viện (`frontend/src/app/quizzes/page.tsx`)
- Gỡ bỏ hàng nút chật chội khỏi bề mặt thẻ ở cả 2 tab *Bộ đề của tôi* và *Thư viện cộng đồng*.
- Mỗi thẻ chỉ giữ 4 thông tin cốt lõi (badge môn học + trạng thái + menu `•••`, tên bộ đề `line-clamp-2`, số câu hỏi/tác giả, hiệu ứng hover); bấm toàn bộ thẻ mở `/quizzes/[id]`, bấm `•••` gọi `e.stopPropagation()` mở menu thao tác tương ứng chủ sở hữu hoặc người xem cộng đồng.

### 3. Trang Trung tâm Chi tiết bộ đề (`useQuizDetail.ts` & `frontend/src/app/quizzes/[id]/page.tsx`)
- Breadcrumb `Thư viện bộ đề / <Tên bộ đề>`, thông tin bộ đề, cụm thao tác góc phải chỉ hiện cho chủ sở hữu (`Chia sẻ` mở modal bật/tắt Công khai + copy link, menu `•••` chứa `Chỉnh sửa câu hỏi` và `Xóa bộ đề` kèm confirm modal).
- 3 thẻ chế độ học lớn (`Luyện tập`, `Thi thử`, `Flashcard` kèm badge số thẻ cần ôn nếu > 0).
- 2 Tab bên dưới: `Danh sách câu hỏi (N)` (công tắc `Hiện đáp án mẫu` mặc định tắt) và `Lịch sử làm bộ đề này`.

### 4. Tinh gọn Trang chủ (`frontend/src/app/page.tsx`) & Điều hướng ngược nhất quán
- Trang chủ tập trung "Vào là học ngay": banner ưu tiên `Cần ôn hôm nay: X thẻ` (`/flashcards/due`), thanh hành động nhanh (`Tạo bộ đề mới`, `Ôn câu hay sai`), thống kê nhanh và lưới 3–6 bộ đề gần đây click mở `/quizzes/[id]`.
- Đồng bộ nút `Quay lại` trên `/study/[quizId]`, `/study/[quizId]/flashcards` và `/editor/[id]` trỏ về `/quizzes/[id]`.

### 5. Cổng kiểm tra (Verification)
- **Đã verify:**
  - Frontend `npx tsc --noEmit`: **0 errors**.
  - Frontend `npx vitest run --pool=threads --maxWorkers=1`: **14 test files, 109 passed, 0 failed** (gồm `useQuizDetail.test.ts` và `useQuizLibrary.test.ts`).
- **Chưa verify:**
  - Kiểm tra trải nghiệm click/điều hướng trực tiếp trên trình duyệt.


---

## Chuyển Trang Chi Tiết Bộ Đề (`/quizzes/[id]`) Sang Bố Cục 2 Cột Sticky (2026-12-26)

### 1. Bố cục 2 cột thoáng mắt (`frontend/src/app/quizzes/[id]/page.tsx`)
- Mở rộng container `w-full max-w-7xl mx-auto px-4 sm:px-6 py-6`, đặt Breadcrumb gọn ngay trên lưới 2 cột `grid-cols-1 lg:grid-cols-[360px_minmax(0,1fr)] gap-6 lg:gap-8 items-start`.
- Để toàn trang cuộn tự nhiên theo cửa sổ trình duyệt, không có thanh cuộn lồng nhau.
- **Cột trái (`lg:sticky lg:top-6 space-y-4`):** Card thông tin bộ đề (môn học, trạng thái, tiêu đề `text-xl font-bold`, metadata, nút `Chia sẻ` + menu `•••` chỉ hiện cho chủ sở hữu) và khối 3 chế độ học (`Luyện tập`, `Thi thử`, `Flashcard` kèm badge số thẻ cần ôn) xếp dọc dạng list-card gọn gàng không bóp chữ.
- **Cột phải (`min-w-0 space-y-4`):** Thanh điều khiển 2 Tab (`Danh sách câu hỏi (N)`, `Lịch sử làm bộ đề này (M)`) + công tắc `Hiện đáp án mẫu` (mặc định tắt); bổ sung ô tìm kiếm nhanh nội dung câu hỏi & bộ lọc theo loại câu hỏi (`Tất cả`, `Trắc nghiệm`, `Trả lời ngắn`, `Tự luận`) kèm hiển thị `Đang hiện X / N câu` và nút `Xóa bộ lọc`.

### 2. Helper & Cổng kiểm tra (Verification)
- Bổ sung `filterQuizDetailQuestions` và `getAvailableDetailTypeFilters` trong `frontend/src/hooks/useQuizDetail.ts`.
- **Đã verify:**
  - Frontend `npx tsc --noEmit`: **0 errors**.
  - Frontend `npx vitest run --pool=threads --maxWorkers=1` (gồm `useQuizDetail.test.ts`): **14 test files, 110 passed, 0 failed**.
- **Chưa verify:**
  - Kiểm tra cuộn sticky và tìm kiếm trực tiếp trên trình duyệt desktop/mobile.


---

## Nâng Cấp Sinh Đề Từ Lý Thuyết (Auto/Custom, Bloom, Chunking) & Thiết Kế Lại `/upload` 2 Cột (2026-12-26)

### 1. Đồng bộ loại câu hỏi (`SUPPORTED_QUESTION_TYPES`)
- Xuất hằng số dùng chung `SUPPORTED_QUESTION_TYPES` (5 loại chuẩn của hệ thống: `single_choice`, `multiple_choice`, `true_false`, `short_answer`, `long_answer` kèm `label`, `shortDescription`) tại `backend/app/schemas/quiz.py` và `frontend/src/types/quiz.schema.ts`.

### 2. Backend (`extraction.py` & `extraction_service.py`)
- Bổ sung `question_count_mode` (`"auto"` mặc định | `"custom"` với `5..100`, trả `422` nếu ngoài khoảng hoặc thiếu khi `custom`), và `difficulty` chuẩn **Thang tư duy Bloom** (`mixed`, `easy`, `medium`, `hard`).
- Thêm `estimate_auto_question_count` (~4 câu/trang hoặc ~1 câu/120 từ, kẹp `[8, 60]`), `split_text_for_theory_chunks` & `allocate_chunk_question_targets` (tự động chia cụm <= 25 câu/lần gọi khi tổng câu > 30), và `deduplicate_stems` trong `merge_and_normalize_results` để loại câu trùng lặp.
- Thêm `build_theory_generation_prompt` tiêm tiêu chí Bloom chi tiết cho đủ 4 mức (`mixed`, `easy`, `medium`, `hard`).

### 3. Frontend (`quiz.schema.ts`, `useExtractionJob.ts`, `/upload/page.tsx`)
- Thiết kế lại `/upload` theo bố cục 2 cột `max-w-7xl`, `lg:grid-cols-[minmax(0,1fr)_380px]`:
  - **Cột trái:** 2 thẻ chọn chế độ gọn + khối cấu hình xếp 3 hàng ngang rõ ràng (`Số lượng câu hỏi` Tự động / Tùy chỉnh 5–100 + preset `15`/`30`/`50`; `Loại câu hỏi` từ `SUPPORTED_QUESTION_TYPES` + `Chọn tất cả`; `Độ khó Bloom` + dòng mô tả tiêu chí ngay bên dưới) + vùng kéo thả file & nút CTA chính (`Bóc tách đề thi` / `Tạo bộ câu hỏi`).
  - **Cột phải (`lg:sticky lg:top-6`):** Thẻ tóm tắt **Hạn mức hôm nay** và Card **Lịch sử tài liệu đã tải lên** kèm nút `Duyệt đề`, `Xóa`, `Làm mới`.

### 4. Cổng kiểm tra (Verification)
- **Đã verify:**
  - Backend `pytest` (`test_v2_flashcards_and_theory.py`): **71 passed, 0 failed**.
  - Frontend `npx tsc --noEmit`: **0 errors**.
  - Frontend `npx vitest run --pool=threads --maxWorkers=1` (`useExtractionJob.test.ts`): **14 test files, 112 passed, 0 failed**.
- **Chưa verify:**
  - Test chạy sinh câu hỏi thật từ tài liệu lý thuyết dài (> 30 câu) bằng `GEMINI_API_KEY` trực tiếp.


---

## V2 (Đợt 1/3) — Cache Giải Thích AI, Cheat Sheet Lý Thuyết & Ghi Chú / Đánh Dấu Câu Tủ (2026-12-26)

### 1. Database Migration (`supabase/migrations/013_ai_cache_cheatsheet_annotations.sql`)
- Thêm `ai_explanation`, `ai_explanation_updated_at` vào `public.questions` và `cheat_sheet_md` vào `public.quizzes`.
- Tạo bảng `public.user_question_annotations` (`is_bookmarked`, `note <= 2000 ký tự`, `UNIQUE (user_id, question_id)`), bật RLS chỉ cho `user_id = auth.uid()`, cấp quyền tường minh `GRANT ALL TO service_role` và `GRANT SELECT, INSERT, UPDATE, DELETE TO authenticated`.

### 2. Backend FastAPI (Android/Kotlin-ready Pydantic schemas)
- **AI Explanation Cache & Free Tier (`config.py`, `gemini_client.py`, `quiz_actions.py`):**
  - Chuẩn hóa model mặc định `gemini-3.5-flash-lite` (đọc từ `GEMINI_MODEL`), exponential backoff retry cho lỗi `429 / 503`.
  - `POST /api/questions/{question_id}/explain` (hỗ trợ `?force_refresh=true`): đọc cache từ `ai_explanation` trước — cache hit trả ngay `cached=True`, tốn **0 request Gemini** và **không trừ rate limit AI**.
- **Cheat Sheet (`gemini_client.py`, `extraction.py`, `extraction_service.py`, `quiz_actions.py`):**
  - Thêm `generate_cheat_sheet: bool = True` cho luồng `generate_from_theory`.
  - Thêm `POST /api/quizzes/{quiz_id}/cheat-sheet` cho chủ sở hữu tạo/tạo lại Cheat Sheet Markdown + KaTeX và lưu vào `quizzes.cheat_sheet_md`.
- **Ghi chú & Đánh dấu câu tủ (`annotations.py`, `quiz_actions.py`, `main.py`):**
  - `GET /api/quizzes/{quiz_id}/annotations`, `PUT /api/questions/{question_id}/annotation`, `GET /api/bookmarks`.
  - Bổ sung `bookmarked_only: bool = False` cho `POST /api/quizzes/{quiz_id}/start`.

### 3. Frontend
- **`useAnnotations.ts` & `QuestionAnnotationControls.tsx`:** Nút Ngôi sao (`Đánh dấu câu tủ`) và khung `Ghi chú cá nhân` tích hợp đồng bộ tại `/quizzes/[id]`, `/study/[quizId]` và `FlashcardPlayer`.
- **`/quizzes/[id]`:** Bổ sung Tab thứ 3 **`Tóm tắt (Cheat Sheet)`** (hiện nút `Tạo tóm tắt bằng AI` cho chủ sở hữu khi chưa có), chip lọc `Câu tủ (X)` và lối tắt `Chỉ làm câu tủ`.
- **`/study/[quizId]` & `/upload`:** Hiển thị nhãn **`Đã lưu sẵn`** khi giải thích AI đọc từ cache DB; thêm tùy chọn `Chỉ làm câu tủ` khi cấu hình bài làm; thêm checkbox mặc định bật `Tạo kèm bảng tóm tắt ý chính (Cheat Sheet)` ở `/upload`.

### 4. Cổng kiểm tra (Verification)
- **Đã verify:**
  - Backend `pytest` (`test_v2_ai_cache_cheatsheet_annotations.py` + `test_security.py`): **74 passed, 0 failed**.
  - Frontend `npx tsc --noEmit`: **0 errors**.
  - Frontend `npx vitest run --pool=threads --maxWorkers=1` (`useAnnotations.test.ts`): **15 test files, 114 passed, 0 failed**.
  - Đã cập nhật `docs/SCHEMA.md` và append kết quả vào `docs/PROGRESS.md`.
- **Chưa verify:**
  - Chạy migration `supabase/migrations/013_ai_cache_cheatsheet_annotations.sql` trên Supabase Dashboard SQL Editor thật.


---

## Đợt 2/3 — Chia sẻ qua mã/link nhóm, Trộn nhiều bộ đề (Exam Mixer) & Xuất dữ liệu (.docx / PDF / CSV)

### Những gì đã hoàn thành
1. **Database Migration:** Tạo `supabase/migrations/014_share_groups_mixer_export.sql` bổ sung `visibility` (`private`/`unlisted`/`public`), `share_code` trên `public.quizzes`, tạo bảng `public.quiz_access_grants` kèm RLS & `GRANT`, và cập nhật RLS `SELECT` cho `quizzes`/`questions`.
2. **Backend (`backend/`):**
   - `app/services/export_service.py`: xuất `.docx` (`python-docx`), `.pdf` (Unicode tiếng Việt qua `pymupdf.Story`), và `.csv` (UTF-8 BOM định dạng `Question,Answer,Explanation,Tags` cho Anki/Excel).
   - `app/routers/quiz_sharing_and_tools.py` & `app/routers/quiz_actions.py`:
     - Cập nhật `PATCH /api/quizzes/{quiz_id}/visibility` hỗ trợ 3 mức hiển thị và tự sinh `share_code` 6 ký tự dễ đọc.
     - `POST /api/quizzes/{quiz_id}/share-code/regenerate` (chủ sở hữu tạo lại mã).
     - `POST /api/quizzes/join` xác thực mã `unlisted`/`public`, lưu `quiz_access_grants`, trả `quiz_id`.
     - `POST /api/quizzes/mix` kiểm tra quyền đọc toàn bộ nguồn, rút ngẫu nhiên không trùng, tạo bộ đề mới gắn nhãn `"Đề tổng hợp"`.
     - `GET /api/quizzes/{quiz_id}/export?format=docx|pdf|csv&include_answers=true|false`.
3. **Frontend (`frontend/`):**
   - `src/lib/api-client.ts`: thêm `fetchBlobWithSupabaseAuth` (`credentials: "omit"`, Bearer token + 401 refresh retry).
   - `src/hooks/useQuizDetail.ts` & `src/app/quizzes/[id]/page.tsx`: nâng cấp Modal Chia sẻ 3 chế độ (hiển thị mã 6 ký tự cỡ lớn, Copy mã, Copy link mời `/join?code=...`, Tạo lại mã) và thêm Modal Xuất bộ đề (`.docx` / PDF / CSV + tùy chọn kèm đáp án & giải thích).
   - `src/app/join/page.tsx`: trang `/join` tự động xử lý `?code=...` và nhập mã thủ công.
   - `src/hooks/useQuizLibrary.ts` & `src/app/quizzes/page.tsx`: thêm nút & modal **Nhập mã bộ đề** và **Trộn đề thi** (Exam Mixer).

### Kết quả Cổng kiểm tra (Đã verify)
- Backend Pytest (`backend/tests/test_v2_sharing_mixer_export.py` + toàn bộ suite): **78 passed**.
- Frontend TypeScript (`npx tsc --noEmit`): **0 errors**.
- Frontend Vitest (`npx vitest run --pool=threads --maxWorkers=1`): **16 test files / 118 tests passed**.
- Chưa verify thực tế trên trình duyệt với Supabase cloud sau khi chạy migration `014_share_groups_mixer_export.sql`.


---

## Đợt 3/3 — Dashboard Thống Kê Tiến Độ Học Tập & Quản Trị Hệ Thống Nâng Cao

### Những gì đã hoàn thành
1. **Database Migration:** Tạo `supabase/migrations/015_ai_usage_logs.sql` định nghĩa bảng `public.ai_usage_logs` kèm index `(created_at DESC)`, `(user_id, created_at DESC)`, RLS chỉ Admin đọc được và `GRANT` cho `service_role` / `authenticated`.
2. **Backend (`backend/`):**
   - `app/services/ai_usage_logger.py` & `app/services/gemini_client.py`: tự động ghi log nhẹ (`try/except`, non-blocking) mỗi khi gọi Gemini thật (`extract_exam`, `generate_theory`, `grade_batch`, `explain`, `cheat_sheet`, ghi nhận `success`/`rate_limited`/`error` và token).
   - `app/routers/analytics.py` (`GET /api/analytics/overview`): tính `streak_days` (UTC+7 theo ngày làm bài + ôn Flashcard), `total_attempts`, `avg_score`, `total_questions_answered`, `due_flashcards_count`, `bookmarked_count`, `score_trend` (14 ngày gần nhất) và `subject_breakdown` (xếp môn yếu nhất lên đầu).
   - `app/services/cleanup_service.py` & `app/routers/admin.py`:
     - `GET /api/admin/analytics`: thống kê user hoạt động 7 ngày, lượt gọi Gemini hôm nay / 7 ngày, số lỗi `429`, phân bổ bộ đề (`public`/`unlisted`/`private`), biểu đồ 7 ngày và Top 5 tài khoản dùng AI hôm nay.
     - `GET /api/admin/cleanup/preview` & `POST /api/admin/cleanup/run`: quét thử và dọn dẹp an toàn các lượt `in_progress` > 30 ngày và job upload lỗi/rác > 14 ngày kèm file tạm trên Storage.
3. **Frontend (`frontend/`):**
   - `src/hooks/useUserAnalyticsOverview.ts` & `src/app/page.tsx`: nâng cấp Trang chủ thành Dashboard học tập (`max-w-7xl mx-auto`) với Banner ưu tiên + Streak, 4 thẻ chỉ số nhanh, biểu đồ SVG điểm 14 ngày gần nhất, thanh tiến độ tỷ lệ đúng theo môn (cảnh báo đỏ/cam cho môn < 60%), và lưới Bộ đề gần đây.
   - `src/types/admin.schema.ts`, `src/hooks/useAdminDashboard.ts`, `src/app/admin/page.tsx`: tái cấu trúc trang `/admin` thành 3 tab rõ ràng (**Tổng quan & Hạn mức AI** | **Người dùng & Bộ đề** | **Dọn dẹp hệ thống**) kèm thanh cảnh báo Free Tier, biểu đồ 7 ngày, bảng top AI users, nút Quét dữ liệu rác và Modal xác nhận trước khi Dọn dẹp ngay.

### Kết quả Cổng kiểm tra (Đã verify)
- Backend Pytest (`backend/tests/test_v2_analytics_and_admin.py` + toàn bộ suite): **83 passed**.
- Frontend TypeScript (`npx tsc --noEmit`): **0 errors**.
- Frontend Vitest (`npx vitest run --pool=threads --maxWorkers=1`): **17 test files / 121 tests passed**.
- Chưa verify thực tế trên trình duyệt với Supabase cloud sau khi chạy migration `015_ai_usage_logs.sql`.


---

## Học nhóm tương tác thật — Live Quiz Battle & Mẹo nhớ cộng đồng (Mnemonics)

### Những gì đã hoàn thành
1. **Database Migration:** Tạo `supabase/migrations/016_live_battle_and_mnemonics.sql` gồm 5 bảng (`battle_rooms`, `battle_participants`, `battle_answers`, `question_mnemonics`, `mnemonic_upvotes`), RLS, `GRANT` đầy đủ và bật Supabase Realtime publication cho `battle_rooms` & `battle_participants`.
2. **Backend (`backend/`):**
   - `app/routers/battles.py`: `POST /api/battles`, `POST /api/battles/join`, `GET /api/battles/{room_code}` (ẩn tuyệt đối `correct_answers`/`explanation` khi đang thi), `POST /api/battles/{room_code}/start`, `POST /api/battles/{room_code}/next` (chỉ host, trả 403 với user khác), `POST /api/battles/{room_code}/answer` (tự tính `time_taken_ms` từ `question_started_at`, cộng 500–1000 điểm khi đúng, chặn nộp trùng 409).
   - `app/routers/mnemonics.py`: `GET /api/questions/{question_id}/mnemonics`, `POST /api/questions/{question_id}/mnemonics` (chỉ bộ đề `public`/`unlisted`), `POST /api/mnemonics/{mnemonic_id}/upvote` (toggle upvote + đồng bộ `upvotes_count`), `DELETE /api/mnemonics/{mnemonic_id}` (chỉ tác giả hoặc Admin).
3. **Frontend (`frontend/`):**
   - `src/hooks/useBattleRoom.ts` & `src/app/battle/[roomCode]/page.tsx`: subscribe Supabase Realtime (`postgres_changes` + fallback polling), đầy đủ 3 trạng thái **Sảnh chờ** (mã 6 ký tự lớn, Copy mã/link, nút Bắt đầu chỉ hiện cho Host), **Đang thi** (đếm ngược mượt, KaTeX, 4 ô đáp án, bảng xếp hạng mini, nút chuyển câu cho Host) và **Bảng vàng** (Top 3 Podium + bảng xếp hạng đầy đủ).
   - `src/hooks/useMnemonics.ts` & `src/components/CommunityMnemonicsBox.tsx`: tích hợp gọn cạnh Ghi chú cá nhân tại `/quizzes/[id]`, mặt sau Flashcard (`FlashcardPlayer.tsx`), và `/study/[quizId]` sau khi xem đáp án.
   - Tích hợp nút **Đấu trường nhóm** trong `/quizzes/[id]` và chuyển đổi 2 tab `Mã bộ đề` / `Mã phòng đấu` trong `/join` và modal Nhập mã ở `/quizzes`.

### Kết quả Cổng kiểm tra (Đã verify)
- Backend Pytest (`backend/tests/test_v2_battle_and_mnemonics.py` + toàn bộ suite): **86 passed**.
- Frontend TypeScript (`npx tsc --noEmit`): **0 errors**.
- Frontend Vitest (`npx vitest run --pool=threads --maxWorkers=1`): **18 test files / 123 tests passed**.
- Chưa verify thực tế Realtime đa tab trên trình duyệt sau khi chạy migration `016_live_battle_and_mnemonics.sql` trên Supabase cloud.


---

## Đồng hồ Pomodoro & Lưu nháp Offline (Offline-First Cache)

### Những gì đã hoàn thành
1. **Database Migration:** Tạo `supabase/migrations/017_pomodoro_and_offline_sync.sql` định nghĩa `study_focus_sessions` (`UNIQUE (user_id, client_event_id)`) và `sync_processed_events` kèm RLS, index và `GRANT`.
2. **Backend (`backend/`):**
   - `app/routers/focus.py`: `POST /api/focus/sessions` idempotent theo `(user_id, client_event_id)`.
   - `app/routers/analytics.py`: bổ sung `focus_minutes_today`, `focus_minutes_7d`, `focus_minutes_total` vào `GET /api/analytics/overview` và tính ngày hoàn thành Pomodoro vào `streak_days`.
   - `app/routers/sync.py`: `GET /api/quizzes/{quiz_id}/offline-bundle` (trả trọn gói metadata + `cheat_sheet_md` + câu hỏi + `ai_explanation` + SM-2 reviews + annotations, kiểm tra quyền truy cập) và `POST /api/sync/batch` (đồng bộ idempotent `flashcard_reviews` theo `reviewed_at ASC` + `focus_sessions` + `annotations`, trả `synced_count`, `skipped_duplicates`, `processed_event_ids`).
3. **Frontend (`frontend/`):**
   - `src/lib/offlineDb.ts`: lớp IndexedDB SSR-safe (2 store `quiz_bundles` và `sync_queue`), hỗ trợ `downloadOfflineQuizBundle` và `flushOfflineSyncQueue`.
   - `src/components/PomodoroWidget.tsx`: pill đếm ngược gọn (`🍅 25:00`) tích hợp ở header `/study/[quizId]` và `FlashcardPlayer.tsx`, chọn preset `25/5`, `50/10`, `15/3`, tự lưu `POST /api/focus/sessions` hoặc xếp hàng offline khi mất mạng.
   - `src/components/OfflineSyncBanner.tsx` (mount trong `AppShell.tsx`): hiển thị thanh thông báo chế độ Offline + số thao tác chờ đồng bộ, tự động flush `POST /api/sync/batch` khi có mạng trở lại.
   - Tích hợp nút **Lưu học Offline** / **Sẵn sàng Offline** trong `/quizzes/[id]`, fallback đọc Flashcard từ IndexedDB và xếp hàng review khi offline trong `useFlashcards.ts`, và thêm thẻ **Giờ tập trung** trên Dashboard `/`.

### Kết quả Cổng kiểm tra (Đã verify)
- Backend Pytest (`backend/tests/test_v2_pomodoro_and_offline_sync.py` + toàn bộ suite): **89 passed**.
- Frontend TypeScript (`npx tsc --noEmit`): **0 errors**.
- Frontend Vitest (`npx vitest run --pool=threads --maxWorkers=1`): **19 test files / 125 tests passed**.
- Chưa verify thực tế trên trình duyệt khi bật chế độ Offline trong DevTools sau khi chạy migration `017_pomodoro_and_offline_sync.sql` trên Supabase cloud.


---

## Đa ngôn ngữ (i18next: VI / EN) & Theme (Light / Dark / System)

### Những gì đã hoàn thành
1. **Hệ thống Theme (`next-themes` + Tailwind v4 Dark Mode):**
   - Cài đặt `next-themes`, bật `@custom-variant dark (&:where(.dark, .dark *));` và bổ sung bộ token `.dark` đầy đủ tương phản cao trong `frontend/src/app/globals.css` (giữ nguyên cô lập `.quiz-math-content`).
   - Bọc `ThemeProvider` (`attribute="class"`, `defaultTheme="system"`, `enableSystem`, `disableTransitionOnChange`) trong `frontend/src/app/layout.tsx` (kèm `suppressHydrationWarning` trên `<html>`).
2. **Hệ thống Đa ngôn ngữ (`i18next` + `react-i18next`):**
   - Tạo `frontend/src/locales/vi.json` (mặc định) và `frontend/src/locales/en.json` khớp 100% cấu trúc key trên 12 nhóm (`common`, `nav`, `dashboard`, `library`, `quizDetail`, `upload`, `study`, `flashcards`, `battle`, `history`, `profile`, `admin`).
   - Tạo `frontend/src/lib/i18n.ts` và `I18nProvider` lưu lựa chọn vào `localStorage` (`studycorner_lang`) và tự đồng bộ `document.documentElement.lang`.
   - Áp dụng `useTranslation()` và điều chỉnh độ tương phản Dark Mode trên Sidebar (`AppShell.tsx`), Trang chủ Dashboard (`/`), Thư viện (`/quizzes`), Chi tiết bộ đề (`/quizzes/[id]`), Hồ sơ (`/profile`) và Quản trị (`/admin`).
3. **Bộ chuyển đổi gọn gàng:**
   - Tạo `frontend/src/components/PreferencesControls.tsx`: `SidebarPreferencesBar` (segmented pill `VI | EN` + nút xoay vòng `Sáng / Tối / Theo hệ thống`) đặt tại chân Sidebar ngay trên thẻ user, và `ProfilePreferencesCard` đồng bộ trong trang `/profile`.

### Kết quả Cổng kiểm tra (Đã verify)
- Frontend TypeScript (`npx tsc --noEmit`): **0 errors**.
- Frontend Vitest (`npx vitest run --pool=threads --maxWorkers=1`): **20 test files / 128 tests passed** (bao gồm `src/lib/i18n-and-theme.test.ts` kiểm tra 100% key parity giữa `vi.json` & `en.json`, đổi ngôn ngữ lưu `localStorage`, và xoay vòng Theme).
- Chưa verify trực quan Dark Mode / đổi ngôn ngữ trên trình duyệt thực tế.


---

## Mở rộng Đấu trường Live (`battle`) — Hỗ trợ Đúng/Sai, Nhiều đáp án & Trả lời ngắn

### Những gì đã hoàn thành
1. **Backend (`backend/app/routers/battles.py`):**
   - Mở rộng `POST /api/battles` nhận tham số tùy chọn `question_types` (hỗ trợ `single_choice`, `multiple_choice` / `multi_select`, `true_false`, `short_answer`; tự động loại trừ `long_answer`), trả `400` nếu không có câu hỏi phù hợp.
   - Mở rộng `POST /api/battles/{room_code}/answer` nhận `selected_answer: str | list[str]` và chấm điểm tức thì Tầng 1 (0 request AI):
     - `multiple_choice` (`multi_select`): so khớp tập hợp không phân biệt thứ tự.
     - `short_answer`: tái sử dụng `normalize_for_exact_match` (bỏ hoa/thường, dấu câu, khoảng trắng thừa; tách phương án bởi `;` hoặc `|`; chấp nhận sai lệch <= 1 ký tự với đáp án dài >= 6 ký tự).
   - Giữ nguyên ẩn đáp án ở `GET /api/battles/{room_code}` và công thức tính điểm tốc độ `500–1000` phía server.
2. **Frontend (`frontend/`):**
   - `src/app/quizzes/[id]/page.tsx`: bật nút **Đấu trường nhóm** khi bộ đề có ít nhất 1 câu hỗ trợ live, thêm chip chọn loại câu kèm số lượng và tự gợi ý `25s` khi có `short_answer`.
   - `src/app/battle/[roomCode]/page.tsx`: render riêng giao diện theo từng loại (`single_choice`/`true_false` bấm 1 chạm; `multiple_choice` chọn nhiều ô + nút **Gửi đáp án**; `short_answer` ô nhập lớn auto-focus + nhấn `Enter` gửi nhanh), áp dụng đầy đủ `useTranslation()` (`vi.json`/`en.json`) và `dark:`.

### Kết quả Cổng kiểm tra (Đã verify)
- Backend Pytest (`backend/tests/test_v2_battle_and_mnemonics.py` + toàn bộ suite): **90 passed**.
- Frontend TypeScript (`npx tsc --noEmit`): **0 errors**.
- Frontend Vitest (`npx vitest run --pool=threads --maxWorkers=1`): **20 test files / 129 tests passed**.
- Chưa verify thực tế Realtime trên trình duyệt với các loại câu mới.


---

## Chuẩn hóa i18n 100% toàn dự án (`vi.json` & `en.json`) & Guardrail khóa chặt tương lai

### Những gì đã hoàn thành
1. **Luật bắt buộc (`docs/RULES.md`):** Bổ sung mục **8. Quy tắc Đa ngôn ngữ (i18n) — Bắt buộc** cấm tuyệt đối hardcode chuỗi UI trong `frontend/src/app` và `frontend/src/components`, yêu cầu mọi text đặt trong `vi.json` & `en.json`, giữ nguyên không dịch dữ liệu người dùng tạo.
2. **Type-Safety cho `i18next`:** Tạo `frontend/src/types/i18next.d.ts` khai báo `CustomTypeOptions` ánh xạ trực tiếp `resources` từ `vi.json` để `npx tsc --noEmit` bắt lỗi key sai ngay lúc biên dịch.
3. **Di chuyển 100% chuỗi UI toàn dự án (31/31 file `.tsx` — giảm từ 870 dòng hardcode xuống 0):**
   - Toàn bộ trang: `/`, `/quizzes`, `/quizzes/[id]`, `/upload`, `/study/[quizId]`, `/study/[quizId]/flashcards`, `/flashcards/due`, `/battle/[roomCode]`, `/editor/[id]`, `/history`, `/join`, `/profile`, `/admin`, `/login`, `/register`, `/forgot-password`, `/reset-password`.
   - Toàn bộ component: `AppShell`, `FlashcardPlayer`, `PomodoroWidget`, `OfflineSyncBanner`, `QuestionAnnotationControls`, `CommunityMnemonicsBox`, `AnswerDiffView`, `PreferencesControls`, `PasswordInput`.
   - Gom sạch vào 22 namespace đồng bộ 100% trong `frontend/src/locales/vi.json` và `frontend/src/locales/en.json`.
4. **Cổng kiểm tra tự động khóa chặt (`frontend/src/lib/__tests__/i18n.integrity.test.ts`):**
   - Kiểm tra đệ quy 100% key parity, không giá trị rỗng, và khớp toàn bộ biến interpolation `{{...}}` giữa `vi.json` và `en.json`.
   - Quét tự động toàn bộ `.tsx` trong `frontend/src/app` và `frontend/src/components` — **FAIL** ngay nếu có bất kỳ chuỗi có dấu tiếng Việt nào bị hardcode.
   - Kiểm chứng chuyển đổi ngôn ngữ sang tiếng Anh trên các nhãn chính của `/quizzes/[id]`.

### Kết quả Cổng kiểm tra (Đã verify)
- Frontend TypeScript (`npx tsc --noEmit` với strict `i18next.d.ts`): **0 errors**.
- Frontend Vitest (`npx vitest run --pool=threads --maxWorkers=1`): **21 test files / 132 tests passed** (**0 file vi phạm hardcode tiếng Việt**).
- Chưa verify trực quan chuyển đổi VI ↔ EN từng trang trực tiếp trên trình duyệt.


---

## Cấu hình SEO cơ bản cho Next.js App Router (`robots.ts`, `sitemap.ts`, `metadata` & OpenGraph)

### Những gì đã hoàn thành
1. **Biến môi trường & helper SEO dùng chung:**
   - Tạo `frontend/src/lib/seo.ts`: xuất `DEFAULT_SITE_URL` (`https://studycorner-zeta.vercel.app`), `getSiteUrl()` (loại bỏ dấu `/` thừa ở cuối và fallback an toàn), `getGoogleSiteVerification()`, cùng hằng số `SITE_NAME`, `SITE_TITLE_DEFAULT`, `SITE_TITLE_TEMPLATE`, `SITE_DESCRIPTION` (148 ký tự, ASCII/English để giữ `i18n.integrity.test.ts` xanh 100%).
   - Cập nhật `frontend/.env.example`: bổ sung `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_API_URL`, và ghi chú `# NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION`.
2. **Metadata & OpenGraph Image:**
   - Cập nhật `frontend/src/app/layout.tsx`: cấu hình `metadataBase`, `title` (`default` + `template`), `description`, `applicationName`, `alternates.canonical`, `openGraph` (`locale: "vi_VN"`), `twitter` (`summary_large_image`), `robots` (`index: true, follow: true`), và `verification.google` có điều kiện khi biến env tồn tại.
   - Tạo `frontend/src/app/opengraph-image.tsx`: dùng `ImageResponse` (`next/og`, `1200x630`, PNG) thiết kế tối giản với logo, tên **StudyCorner**, tagline ngắn và 3 pill tính năng (`AI Exam Extraction`, `SM-2 Flashcards`, `Live Group Battle`).
3. **Robots & Sitemap:**
   - Tạo `frontend/src/app/robots.ts`: cho phép `/`, `/login`, `/register`, `/quizzes`; chặn `/admin`, `/profile`, `/history`, `/upload`, `/editor`, `/study`, `/battle`, `/flashcards`, `/join`, `/api`; trỏ `sitemap` tới `${siteUrl}/sitemap.xml`.
   - Tạo `frontend/src/app/sitemap.ts`: trả về các URL công khai tĩnh (`/` priority `1.0`, `/quizzes` priority `0.8`, `/login` priority `0.5`) — đảm bảo không bao giờ làm fail bước build trên Vercel khi Render đang ngủ.

### Kết quả Cổng kiểm tra (Đã verify)
- Frontend TypeScript (`npx tsc --noEmit`): **0 errors**.
- Frontend Vitest (`npx vitest run --pool=threads --maxWorkers=1`): **22 test files / 136 tests passed** (bao gồm `src/lib/__tests__/seo.test.ts` và `src/lib/__tests__/i18n.integrity.test.ts`).
- Frontend Production Build (`npm run build`): **thành công** (18/18 static pages, bao gồm `/robots.txt`, `/sitemap.xml`, `/opengraph-image`).
- Chưa verify thực tế preview ảnh OpenGraph trên Zalo/Facebook/Discord và Google Search Console sau khi đẩy code lên Vercel.


---

## Chống AI tự tick đáp án (Hướng B: `auto_solve_missing_answers` + Guardrail hậu xử lý + Lọc màu xám đậm DOCX)

### Những gì đã hoàn thành
1. **Lọc màu xám đậm trung tính trong DOCX (`backend/app/services/parsers/docx_parser.py`):**
   - Thêm `_is_neutral_dark_color(hex_color)` (`max(r,g,b) <= 95` và `max-min <= 30`) để bỏ qua màu văn bản thường như `#000000`, `#1F2937`, `#222222`, `#333333` — tránh gắn nhầm thẻ `[COLOR:#...]` khiến AI hiểu nhầm là đáp án được đánh dấu. Vẫn giữ nguyên các màu nhấn thực sự như `#FF0000`, `#2563EB`, `#008000`.
2. **Siết Prompt Gemini & tách chế độ (`backend/app/services/gemini_client.py`):**
   - Siết chặt `EXTRACTION_SYSTEM_INSTRUCTION` (mặc định tắt tự giải): cấm tuyệt đối AI tự giải bằng kiến thức riêng khi tài liệu không có đáp án/dấu hiệu nổi bật khác biệt giữa các lựa chọn.
   - Bổ sung `EXTRACTION_AUTO_SOLVE_SYSTEM_INSTRUCTION`: chỉ dùng khi `auto_solve_missing_answers = True`, cho phép AI điền đáp án gợi ý nhưng bắt buộc đặt `needs_review = true`, `confidence_level = "medium"/"low"` và `review_reason = "Đáp án do AI tự giải gợi ý — vui lòng kiểm tra lại."`.
   - Sửa telemetry `ai_usage_logs` để chế độ auto-solve trong bóc tách đề vẫn ghi nhận `action = "extract_exam"`.
3. **Guardrail hậu xử lý & API (`backend/app/services/extraction_service.py`, `backend/app/routers/extraction.py`):**
   - Thêm `auto_solve_missing_answers: bool = False` vào `StartExtractionJobRequest` và `TheoryGenerationOptions`.
   - Thêm `document_has_explicit_answer_signals(raw_text)` (kiểm tra từ khóa `Answer:`/`Đáp án:`/`Key:`, dấu `✓`/`*`, bảng đáp án, hoặc định dạng nội dung khác biệt giữa các lựa chọn; an toàn giữ nguyên kết quả Vision khi `raw_text` rỗng/PDF scan thuần).
   - Cập nhật `merge_and_normalize_results(...)`: khi đề không có dấu hiệu đáp án rõ ràng, nếu `auto_solve_missing_answers = False` → xóa sạch đáp án AI tự bịa (`correct_answers = []`, `sub_questions[].answer = ""`) và ép `needs_review = True`, `confidence_level = "low"`; nếu `True` → giữ đáp án gợi ý nhưng ép `needs_review = True` và hạ `confidence_level` tối đa `"medium"`.
   - Sửa đọc PDF toàn trang khi kiểm tra `document_has_explicit_answer_signals` (thay vì chỉ 3 trang đầu) để không xóa nhầm bảng đáp án nằm ở cuối đề.
4. **Checkbox tùy chọn trên Frontend `/upload` (`useExtractionJob.ts`, `upload/page.tsx`, `vi.json`, `en.json`):**
   - Thêm toggle `upload.autoSolveLabel` (mặc định **tắt**) trong chế độ `extract_exam`, truyền `auto_solve_missing_answers` sang Backend, tuân thủ 100% chuẩn i18n và Dark Mode.

### Kết quả Cổng kiểm tra (Đã verify — Toàn bộ dự án)
- Backend Pytest (`backend/tests/test_auto_solve_and_guardrail.py` + toàn bộ suite): **95 passed** (đã tự phát hiện & sửa 3 lỗi nhỏ về ngưỡng màu `#1F2937`, nhận diện style bọc toàn dòng `[BOLD]A. ...[/BOLD]` và mock `get_supabase_admin_client` trong test).
- Frontend TypeScript (`npx tsc --noEmit`): **0 errors**.
- Frontend Vitest (`npx vitest run --pool=threads --maxWorkers=1`): **22 test files / 136 tests passed** (bao gồm `i18n.integrity.test.ts` — 0 vi phạm hardcode tiếng Việt, và `seo.test.ts`).
- Frontend Production Build (`npm run build`): **thành công** (18/18 static pages).
- Chưa verify E2E trực tiếp trên trình duyệt với file Word không có đáp án thật gọi Gemini API.
