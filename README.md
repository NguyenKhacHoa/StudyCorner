# StudyCorner

Ứng dụng web luyện thi & ôn tập thông minh cho phép tải lên tài liệu đề thi (`.pdf`, `.docx`, ảnh `.png`/`.jpg`/`.webp`), tự động bóc tách thành bộ câu hỏi bằng **Google Gemini API** (`google-genai`), duyệt/chỉnh sửa các câu hỏi cần kiểm tra (`needs_review`), và làm bài theo 2 chế độ **Practice Mode** & **Exam Mode** (chấm điểm server-side, giải thích AI on-demand có DB cache, tổng hợp câu hay sai).

---

## 1. Kiến trúc & Tech Stack

- **Frontend (`frontend/`)**: Next.js 16 (App Router, TypeScript `strict: true`), Tailwind CSS v4, TanStack Query v5, Zod, `react-markdown` + `remark-math` + `rehype-katex`, Vitest.
- **Backend (`backend/`)**: Python 3.12+, FastAPI, Pydantic v2, `google-genai`, `PyMuPDF`, `python-docx`, `Pillow`, `supabase`, Pytest.
- **Database & Storage (`supabase/migrations/`)**: Supabase PostgreSQL (RLS bật trên toàn bộ 6 bảng) + Private Storage Buckets (`study-documents`, `question-images`) truy cập qua Signed URL ngắn hạn.
- **Tài liệu nguồn**: [docs/RULES.md](docs/RULES.md) · [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · [docs/SCHEMA.md](docs/SCHEMA.md) · [docs/PROGRESS.md](docs/PROGRESS.md).

---

## 2. Cấu hình Biến Môi Trường (`.env`)

> **Quy tắc bảo mật bắt buộc**: `GEMINI_API_KEY` và `SUPABASE_SERVICE_ROLE_KEY` **CHỈ** được khai báo ở `backend/.env`, tuyệt đối không đưa sang `frontend/.env.local`.

### 2.1. Backend (`backend/.env`)
Sao chép từ mẫu:
```powershell
Copy-Item backend\.env.example backend\.env
```
Điền đầy đủ các giá trị thật trong `backend/.env`:
```env
GEMINI_API_KEY=your-real-gemini-api-key
GEMINI_MODEL=gemini-2.5-flash

SUPABASE_URL=https://your-project-ref.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key
SUPABASE_JWT_SECRET=your-supabase-jwt-secret

STORAGE_BUCKET_DOCUMENTS=study-documents
STORAGE_BUCKET_IMAGES=question-images
SIGNED_URL_TTL_SECONDS=600

MAX_FILE_SIZE_MB=20
MAX_PDF_PAGES=50
PDF_CHUNK_SIZE=5
DAILY_PAGE_QUOTA=100
ALLOWED_ORIGINS=http://localhost:3000
```

### 2.2. Frontend (`frontend/.env.local`)
Sao chép từ mẫu:
```powershell
Copy-Item frontend\.env.example frontend\.env.local
```
Điền các biến công khai:
```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-key
NEXT_PUBLIC_API_BASE_URL=http://localhost:8000
```

---

## 3. Chạy Migration Supabase

Chạy lần lượt các file SQL trong thư mục `supabase/migrations/` (từ `001` đến `011`) qua **Supabase Dashboard → SQL Editor** hoặc **Supabase CLI**:

1. `001_init_schema.sql` — 6 bảng lõi (`profiles`, `quizzes`, `extraction_jobs`, `questions`, `attempts`, `attempt_answers`), RLS & Private Storage Buckets.
2. `002_profile_trigger.sql` — `study_goal` và trigger tự tạo profile khi đăng ký.
3. `003_extraction_pipeline.sql` & `003_admin_role_and_oauth.sql` — Pipeline bóc tách AI, vai trò `admin`, Google OAuth metadata và `public.is_admin()`.
4. `004_quota_20_and_admin_unlimited.sql` — Hạn mức 20 tệp/ngày và miễn giới hạn cho Admin.
5. `005_long_answer_question_type.sql` — Hỗ trợ loại câu hỏi `long_answer`.
6. `006_scenario_and_subquestions.sql` — Hỗ trợ tình huống (`context_text`), ý con (`sub_questions`) và `review_reason`.
7. `007_hybrid_grading_columns.sql` — Chấm điểm 2 tầng (`grading_status`, `ai_feedback`, `sub_results`).
8. `008_security_hardening.sql`, `009_function_search_path_hardening.sql`, `010_fix_service_role_trigger_check.sql` — Khóa chặt RLS, chống nâng quyền, chống sửa điểm và cố định `search_path`.
9. `011_public_quizzes_community.sql` — Công khai bộ đề & Thư viện cộng đồng (`published_at`, `author_name`, RLS public read).

Nếu dùng Supabase CLI:
```powershell
supabase db push
```

---

## 4. Chạy Local trên Windows PowerShell

### 4.0. Chạy nhanh cả Backend + Frontend bằng 1 lệnh (Khuyên dùng)
Sau khi cài đặt dependencies ở `backend/.venv` và `frontend/node_modules`:
```powershell
.\dev.ps1
```
*(hoặc `node dev.mjs`)* — tự động dọn cổng `8000`/`3000` cũ, hiển thị log `[BE]` và `[FE]` chung 1 terminal, bấm `Ctrl + C` để tắt sạch cả hai.

### 4.1. Khởi chạy Backend (FastAPI)
```powershell
Push-Location backend
python -m venv .venv
.\.venv\Scripts\pip.exe install -e ".[dev]"
.\.venv\Scripts\uvicorn.exe app.main:app --host 0.0.0.0 --port 8000 --reload
Pop-Location
```
Kiểm tra health: `http://localhost:8000/health`

### 4.2. Khởi chạy Frontend (Next.js 16)
Mở terminal PowerShell thứ hai:
```powershell
Push-Location frontend
npm install
npm run dev
Pop-Location
```
Truy cập ứng dụng tại: `http://localhost:3000`

---

## 5. Chạy bằng Docker Compose

Sau khi đã tạo `backend/.env` và `frontend/.env.local`:
```powershell
docker compose up --build
```
- Frontend: `http://localhost:3000`
- Backend API: `http://localhost:8000/docs`

---

## 6. Script Dọn Dẹp File Tồn Đọng (Cron / CLI)

Script `backend/scripts/cleanup_stale_jobs.py` tìm các `extraction_jobs` có trạng thái `failed` hoặc `pending` quá 24 giờ, xóa tệp tương ứng trong bucket `study-documents` và đánh dấu `CLEANED_UP`.

Chạy thử (không xóa thật):
```powershell
Push-Location backend
.\.venv\Scripts\python.exe scripts\cleanup_stale_jobs.py --hours 24 --dry-run
Pop-Location
```

Chạy thật (có thể đặt lịch Task Scheduler / cron mỗi ngày):
```powershell
Push-Location backend
.\.venv\Scripts\python.exe scripts\cleanup_stale_jobs.py --hours 24
Pop-Location
```

---

## 7. Chạy Cổng Kiểm Tra (Tests & Typecheck)

### Backend (Pytest)
```powershell
Push-Location backend
.\.venv\Scripts\pytest.exe -v
Pop-Location
```

### Frontend (TypeScript + Vitest)
```powershell
Push-Location frontend
npx tsc --noEmit
npx vitest run
Pop-Location
```
