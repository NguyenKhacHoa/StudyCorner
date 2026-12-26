# StudyCorner — Bộ Quy Tắc Bắt Buộc Cho AI Agent (`RULES.md`)

> **Tài liệu nền tảng (Source of Truth)** cho mọi phiên làm việc với dự án **StudyCorner**.  
> Mọi AI Agent và lập trình viên **BẮT BUỘC** đọc kỹ tài liệu này trước khi viết hoặc sửa bất kỳ dòng code nào.

---

## 0. Tech Stack Chuẩn (Cố định)

| Tầng | Công nghệ bắt buộc | Ghi chú |
| --- | --- | --- |
| **Frontend** | Next.js 16 (App Router, TypeScript `strict: true`), Tailwind CSS, TanStack Query, Zod, Vitest | Render đề thi & toán học: `react-markdown` + `remark-math` + `rehype-katex` |
| **UI / UX** | Sử dụng thư viện / skill UI/UX bên ngoài của người dùng | **CẤM** tự ý cài `shadcn/ui`, `Radix UI`, `MUI`, `Chakra UI`, `Ant Design` hoặc cài thêm thư viện icon thứ hai |
| **Backend** | Python 3.12+, FastAPI, Pydantic v2, PyMuPDF (`fitz`), `python-docx`, `Pillow`, Google Gen AI SDK (`google-genai`), Pytest | Không dùng SDK `google-generativeai` đã deprecated |
| **Infra & DB** | Supabase (PostgreSQL + Auth + Private Storage), FastAPI `BackgroundTasks` (MVP), Docker Compose | Toàn bộ bảng phải bật RLS |

---

## 1. Spec-Driven & Minimal Diff

1. **Đọc Spec trước khi hành động**: Trước khi viết hoặc sửa code, BẮT BUỘC đọc:
   - `docs/RULES.md`
   - `docs/ARCHITECTURE.md`
   - `docs/SCHEMA.md`
2. **Minimal Diff**: Chỉ chỉnh sửa đúng các file thuộc phạm vi task hiện tại.
3. **Cấm tự ý mở rộng phạm vi**:
   - Không refactor lan man các module không liên quan.
   - Không tự ý cài thêm package/dependency mới (FE hoặc BE) khi chưa hỏi và được người dùng phê duyệt.
   - Không tự ý thay đổi contract JSON hoặc cấu trúc DB khi chưa cập nhật `docs/SCHEMA.md` trước.

---

## 2. Append-Only Documentation

1. Khi cập nhật `docs/PROGRESS.md` hoặc bất kỳ file `.md` tài liệu nào mang tính lịch sử/nhật ký:
   - **CHỈ ĐƯỢC APPEND (nối thêm vào cuối)**.
   - **CẤM** ghi đè, rút gọn hoặc xóa lịch sử cũ.
2. Mọi thay đổi kiến trúc hoặc schema sau này phải ghi chú rõ phiên bản / ngày cập nhật (changelog) thay vì âm thầm xóa thông tin cũ.

---

## 3. Type & Schema Safety

1. **TypeScript (Frontend)**:
   - Bật `strict: true` trong `tsconfig.json`.
   - **CẤM** sử dụng `any`, `as unknown as`, `// @ts-ignore`, `// @ts-expect-error` (trừ trường hợp cực kỳ đặc biệt đã được người dùng đồng ý bằng văn bản).
   - Mọi dữ liệu nhận từ API Backend hoặc form người dùng phải được validate bằng **Zod** theo đúng `docs/SCHEMA.md`.
2. **Python (Backend)**:
   - Mọi request, response, cấu trúc dữ liệu gửi/nhận từ Gemini API phải được khai báo và validate bằng **Pydantic v2** (`BaseModel`, `Field`, `ConfigDict`).
   - Sử dụng type hints đầy đủ cho mọi hàm, method và biến cấu hình.
3. **Cấm nuốt lỗi (Error Swallowing)**:
   - **CẤM** `except: pass`, `except Exception: pass`, hoặc `catch (e) {}` rỗng.
   - Mọi exception phải được log có ngữ cảnh (job_id, user_id, bước xử lý) và ánh xạ sang mã lỗi / HTTP status rõ ràng.

---

## 4. Gemini API Key & Cost Safety

1. **Bảo mật API Key**:
   - `GEMINI_API_KEY` **CHỈ** được lưu trong file `.env` của Backend.
   - **TUYỆT ĐỐI KHÔNG** để `GEMINI_API_KEY` xuất hiện ở Frontend, client bundle, log, hay biến môi trường có tiền tố `NEXT_PUBLIC_`.
2. **Không hardcode tên model**:
   - Đọc tên model từ biến môi trường `GEMINI_MODEL` (có thể tách thêm `GEMINI_EXPLAIN_MODEL` nếu cần, fallback về `GEMINI_MODEL`).
3. **Kiểm tra đầu vào nghiêm ngặt trước khi gọi Gemini**:
   - Kiểm tra **MIME type thật** (magic bytes / file signature), không chỉ tin phần mở rộng tên file (`.pdf`, `.docx`, `.png`, `.jpg`, `.webp`).
   - Kiểm tra **dung lượng tối đa** (ví dụ: PDF/DOCX/Image tối đa theo cấu hình `MAX_UPLOAD_SIZE_MB`, mặc định `20 MB`) và **số trang tối đa** (`MAX_PDF_PAGES`, mặc định `50` trang) trước khi xử lý.
   - Kiểm tra **quota ngày** của user trên bảng `profiles` trước khi tạo job bóc tách.
4. **Chunking & Xử lý bất đồng bộ**:
   - File PDF nhiều trang **BẮT BUỘC** được chia nhỏ theo từng nhóm trang (chunking, ví dụ 3–5 trang/chunk) trước khi gửi lên Gemini.
   - Luồng bóc tách chạy bất đồng bộ qua FastAPI `BackgroundTasks`, trả ngay `job_id` về Frontend và theo dõi tiến độ qua cơ chế **polling**.
5. **Retry & Resilience**:
   - Xử lý lỗi `429` (Rate Limit) và `503` (Service Unavailable) bằng **exponential backoff** (tối đa **3 lần** retry).
   - Khi Gemini trả về JSON sai schema hoặc không parse được Pydantic: retry kèm feedback lỗi schema tối đa **2 lần** trước khi đánh dấu chunk/job thất bại hoặc cần review.
6. **Kiểm soát chi phí & Caching**:
   - Ghi log đầy đủ số token tiêu thụ (`prompt_tokens`, `candidates_tokens`, `total_tokens`) và số trang đã xử lý vào `extraction_jobs` / structured logs.
   - Tính năng **giải thích đáp án bằng AI** chỉ được gọi **on-demand** khi người dùng bấm nút yêu cầu, và kết quả **BẮT BUỘC** phải được cache lưu vào cột `questions.explanation` để các lần xem sau không gọi lại Gemini.

---

## 5. Security & RLS (Supabase)

1. **Row Level Security (RLS)**:
   - **BẬT RLS** cho **TẤT CẢ** các bảng trong Supabase: `profiles`, `extraction_jobs`, `quizzes`, `questions`, `attempts`, `attempt_answers`.
   - Không có bảng nào được phép tắt RLS hoặc dùng policy mở toang `USING (true)` cho dữ liệu riêng tư.
2. **Private Storage & Signed URL**:
   - Mọi file người dùng upload (`.docx`, `.pdf`, ảnh đề thi, ảnh cắt từ câu hỏi) lưu trong **Private Storage Bucket** (không public bucket).
   - Chỉ truy cập file thông qua **Signed URL ngắn hạn** (ví dụ TTL 300–900 giây) được cấp phát sau khi xác thực quyền sở hữu hoặc quyền truy cập quiz.
3. **Bảo vệ đáp án ở chế độ `Exam Mode`**:
   - Khi người dùng đang làm bài ở chế độ `exam` (`mode = 'exam'`), API trả câu hỏi về Frontend **TUYỆT ĐỐI CẤM** chứa trường `correct_answers` (và không trả `explanation`) trước khi người dùng nộp bài (`submitted_at IS NOT NULL`).
   - Việc chấm điểm bài thi ở `Exam Mode` phải thực hiện ở **Backend**, không chấm ở client.

---

## 6. UI/UX Anti-Conflict & Frontend Architecture

1. **Không xung đột với bộ UI/UX bên ngoài**:
   - **CẤM** tự ý cài `shadcn/ui`, `Radix UI`, `MUI`, `Chakra UI`, `Ant Design` hay bất kỳ thư viện icon thứ hai nào.
   - **CẤM** ghi đè hoặc sửa đổi CSS variables (`:root`, `@theme`) hay `tailwind.config` do bộ UI/UX bên ngoài của người dùng thiết lập.
2. **Headless Pattern (Tách bạch Logic và Giao diện)**:
   - Toàn bộ state nghiệp vụ, data fetching (TanStack Query), polling tiến độ job, đếm ngược timer, xáo trộn câu hỏi/đáp án (shuffle), và logic tính/chấm điểm (Practice Mode) phải nằm trong `src/hooks/` và `src/lib/`.
   - Các component UI chỉ nhận props (data + callbacks) để render, không chứa business logic phức tạp hoặc gọi `fetch` trực tiếp.
3. **Cô lập CSS Toán học & An toàn XSS**:
   - Toàn bộ nội dung Markdown + công thức KaTeX của đề thi/đáp án/giải thích phải được bọc và cô lập CSS trong class `.quiz-math-content`.
   - **CẤM** sử dụng `dangerouslySetInnerHTML`. Chỉ render nội dung qua `react-markdown` kết hợp `remark-math` và `rehype-katex`.
4. **4 Trạng thái bắt buộc cho mọi màn hình gọi API**:
   - `Loading`: trạng thái đang tải dữ liệu (skeleton / spinner).
   - `Progress`: trạng thái tiến độ chi tiết (phần trăm, bước hiện tại, số trang đã bóc tách) đối với các job bóc tách bất đồng bộ.
   - `Empty State`: trạng thái không có dữ liệu kèm hướng dẫn hành động tiếp theo (CTA).
   - `Error State`: trạng thái lỗi rõ ràng kèm nút **Thử lại (Retry)**.

---

## 7. Verification Gate (Cổng Kiểm Duyệt Bắt Buộc)

1. AI Agent **KHÔNG ĐƯỢC PHÉP** báo cáo hoàn thành task nếu chưa chạy và pass các lệnh kiểm tra tương ứng với phần code đã chạm vào:
   - **Frontend**: `npx tsc --noEmit` và `npx vitest run`
   - **Backend**: `pytest`
2. Trong mọi báo cáo kết quả cho người dùng, phải ghi rõ hai mục:
   - **Đã verify**: liệt kê lệnh đã chạy và kết quả pass.
   - **Chưa verify**: nêu rõ phần nào chưa chạy được (nếu có) và lý do cụ thể (ví dụ: chưa có biến môi trường Supabase/Gemini thật để chạy E2E).


---

## 8. Quy tắc Đa ngôn ngữ (i18n) — Bắt buộc

1. **Cấm hardcode chuỗi giao diện (UI text):**
   - Tuyệt đối KHÔNG viết trực tiếp chuỗi giao diện tiếng Việt/tiếng Anh trong bất kỳ file `.tsx` / `.ts` nào thuộc `frontend/src/app` và `frontend/src/components` (bao gồm tiêu đề, nút bấm, tab, badge, placeholder, tooltip, `aria-label`, toast, modal xác nhận, nhãn enum loại câu hỏi/trạng thái).
2. **Nguồn duy nhất (2 file JSON):**
   - Mọi chuỗi hiển thị giao diện BẮT BUỘC đặt trong đúng 2 file:
     - `frontend/src/locales/vi.json`
     - `frontend/src/locales/en.json`
3. **Đồng bộ & Interpolation:**
   - Khi thêm hoặc sửa bất kỳ tính năng nào trong tương lai, BẮT BUỘC cập nhật đồng thời đủ key ở cả `vi.json` và `en.json`, giữ khớp 100% biến interpolation (`{{count}}`, `{{name}}`...) thay vì nối chuỗi thủ công.
   - Mọi enum/hằng số UI (`SUPPORTED_QUESTION_TYPES`, `visibility`, `difficulty`, `mode`...) chỉ lưu `labelKey` / `descriptionKey` và dịch qua `t(...)` khi render.
4. **Phạm vi dịch:**
   - Chỉ dịch giao diện (UI), **KHÔNG dịch** dữ liệu do người dùng tạo (tên bộ đề, nội dung câu hỏi, đáp án, ghi chú cá nhân).
5. **Cổng kiểm tra tự động:**
   - `frontend/src/types/i18next.d.ts` khóa kiểu key `t(...)` ở bước `npx tsc --noEmit`.
   - `frontend/src/lib/__tests__/i18n.integrity.test.ts` tự động FAIL nếu `vi.json` / `en.json` lệch key/biến hoặc còn bất kỳ chuỗi có dấu tiếng Việt nào bị hardcode trong `frontend/src/app/**/*.tsx` và `frontend/src/components/**/*.tsx`.
