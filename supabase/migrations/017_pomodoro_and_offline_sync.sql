-- Migration 017: Đồng hồ Pomodoro (study_focus_sessions) & Idempotent Offline Sync (sync_processed_events)

CREATE TABLE IF NOT EXISTS public.study_focus_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    quiz_id UUID NULL REFERENCES public.quizzes(id) ON DELETE SET NULL,
    duration_minutes INTEGER NOT NULL CHECK (duration_minutes BETWEEN 1 AND 180),
    mode TEXT NOT NULL DEFAULT 'pomodoro' CHECK (mode IN ('pomodoro', 'custom')),
    client_event_id VARCHAR(64) NULL,
    completed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, client_event_id)
);

CREATE INDEX IF NOT EXISTS idx_study_focus_sessions_user_completed
    ON public.study_focus_sessions (user_id, completed_at DESC);

CREATE TABLE IF NOT EXISTS public.sync_processed_events (
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    client_event_id VARCHAR(64) NOT NULL,
    event_type TEXT NOT NULL CHECK (event_type IN ('flashcard_review', 'focus_session', 'annotation')),
    processed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, client_event_id)
);

CREATE INDEX IF NOT EXISTS idx_sync_processed_events_processed
    ON public.sync_processed_events (processed_at DESC);

ALTER TABLE public.study_focus_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sync_processed_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS study_focus_sessions_own ON public.study_focus_sessions;
CREATE POLICY study_focus_sessions_own
    ON public.study_focus_sessions
    FOR ALL
    TO authenticated
    USING (user_id = auth.uid())
    WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS sync_processed_events_own ON public.sync_processed_events;
CREATE POLICY sync_processed_events_own
    ON public.sync_processed_events
    FOR ALL
    TO authenticated
    USING (user_id = auth.uid())
    WITH CHECK (user_id = auth.uid());

GRANT ALL ON TABLE public.study_focus_sessions TO service_role;
GRANT ALL ON TABLE public.sync_processed_events TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.study_focus_sessions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.sync_processed_events TO authenticated;
