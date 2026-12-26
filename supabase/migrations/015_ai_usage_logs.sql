-- Migration 015: Bảng theo dõi lượt gọi Gemini AI toàn hệ thống (ai_usage_logs)

CREATE TABLE IF NOT EXISTS public.ai_usage_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NULL REFERENCES auth.users(id) ON DELETE SET NULL,
    action TEXT NOT NULL CHECK (action IN ('extract_exam', 'generate_theory', 'grade_batch', 'explain', 'cheat_sheet')),
    model_name TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('success', 'rate_limited', 'error')),
    input_tokens INTEGER NULL,
    output_tokens INTEGER NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ai_usage_logs_created_at
    ON public.ai_usage_logs (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ai_usage_logs_user_created
    ON public.ai_usage_logs (user_id, created_at DESC);

ALTER TABLE public.ai_usage_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ai_usage_logs_select_admin ON public.ai_usage_logs;
CREATE POLICY ai_usage_logs_select_admin
    ON public.ai_usage_logs
    FOR SELECT
    TO authenticated
    USING (public.is_admin());

GRANT ALL ON TABLE public.ai_usage_logs TO service_role;
GRANT SELECT ON TABLE public.ai_usage_logs TO authenticated;
