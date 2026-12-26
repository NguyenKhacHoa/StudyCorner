-- Migration 016: Học nhóm tương tác thật — Live Quiz Battle & Mẹo nhớ cộng đồng (Mnemonics)

-- ==========================================
-- 1. LIVE QUIZ BATTLE TABLES
-- ==========================================

CREATE TABLE IF NOT EXISTS public.battle_rooms (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    room_code VARCHAR(8) UNIQUE NOT NULL,
    quiz_id UUID NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE,
    host_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'in_progress', 'finished')),
    question_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
    current_question_index INTEGER NOT NULL DEFAULT 0,
    time_per_question_sec INTEGER NOT NULL DEFAULT 20 CHECK (time_per_question_sec BETWEEN 10 AND 60),
    question_started_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_battle_rooms_code ON public.battle_rooms (room_code);
CREATE INDEX IF NOT EXISTS idx_battle_rooms_quiz ON public.battle_rooms (quiz_id);

CREATE TABLE IF NOT EXISTS public.battle_participants (
    room_id UUID NOT NULL REFERENCES public.battle_rooms(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    display_name TEXT NOT NULL,
    score INTEGER NOT NULL DEFAULT 0,
    correct_count INTEGER NOT NULL DEFAULT 0,
    joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (room_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_battle_participants_room_score
    ON public.battle_participants (room_id, score DESC);

CREATE TABLE IF NOT EXISTS public.battle_answers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id UUID NOT NULL REFERENCES public.battle_rooms(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    question_id UUID NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
    selected_answer TEXT NOT NULL,
    is_correct BOOLEAN NOT NULL,
    time_taken_ms INTEGER NOT NULL,
    points_earned INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (room_id, user_id, question_id)
);

CREATE INDEX IF NOT EXISTS idx_battle_answers_room_question
    ON public.battle_answers (room_id, question_id);

-- ==========================================
-- 2. COMMUNITY MNEMONICS TABLES
-- ==========================================

CREATE TABLE IF NOT EXISTS public.question_mnemonics (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    quiz_id UUID NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE,
    question_id UUID NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    author_name TEXT NOT NULL,
    content TEXT NOT NULL CHECK (char_length(content) BETWEEN 3 AND 500),
    upvotes_count INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_question_mnemonics_question_upvotes
    ON public.question_mnemonics (question_id, upvotes_count DESC, created_at DESC);

CREATE TABLE IF NOT EXISTS public.mnemonic_upvotes (
    mnemonic_id UUID NOT NULL REFERENCES public.question_mnemonics(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (mnemonic_id, user_id)
);

-- ==========================================
-- 3. RLS & GRANTS (TRÁNH LỖI 42501)
-- ==========================================

ALTER TABLE public.battle_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.battle_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.battle_answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_mnemonics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mnemonic_upvotes ENABLE ROW LEVEL SECURITY;

-- Battle rooms: host hoặc người đã tham gia phòng được SELECT; ghi qua Backend service_role
DROP POLICY IF EXISTS battle_rooms_select_member ON public.battle_rooms;
CREATE POLICY battle_rooms_select_member
    ON public.battle_rooms
    FOR SELECT
    TO authenticated
    USING (
        host_user_id = auth.uid()
        OR EXISTS (
            SELECT 1 FROM public.battle_participants bp
            WHERE bp.room_id = battle_rooms.id AND bp.user_id = auth.uid()
        )
    );

DROP POLICY IF EXISTS battle_participants_select_member ON public.battle_participants;
CREATE POLICY battle_participants_select_member
    ON public.battle_participants
    FOR SELECT
    TO authenticated
    USING (
        user_id = auth.uid()
        OR EXISTS (
            SELECT 1 FROM public.battle_rooms br
            WHERE br.id = battle_participants.room_id AND br.host_user_id = auth.uid()
        )
        OR EXISTS (
            SELECT 1 FROM public.battle_participants bp2
            WHERE bp2.room_id = battle_participants.room_id AND bp2.user_id = auth.uid()
        )
    );

DROP POLICY IF EXISTS battle_answers_select_own ON public.battle_answers;
CREATE POLICY battle_answers_select_own
    ON public.battle_answers
    FOR SELECT
    TO authenticated
    USING (user_id = auth.uid());

-- Mnemonics: user có quyền xem quiz được đọc; chỉ tác giả hoặc Admin được xóa
DROP POLICY IF EXISTS question_mnemonics_select_accessible ON public.question_mnemonics;
CREATE POLICY question_mnemonics_select_accessible
    ON public.question_mnemonics
    FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.quizzes q
            WHERE q.id = question_mnemonics.quiz_id
              AND (
                  q.owner_id = auth.uid()
                  OR q.is_public = true
                  OR q.visibility = 'public'
                  OR EXISTS (
                      SELECT 1 FROM public.quiz_access_grants g
                      WHERE g.quiz_id = q.id AND g.user_id = auth.uid()
                  )
              )
        )
    );

DROP POLICY IF EXISTS question_mnemonics_delete_owner_or_admin ON public.question_mnemonics;
CREATE POLICY question_mnemonics_delete_owner_or_admin
    ON public.question_mnemonics
    FOR DELETE
    TO authenticated
    USING (user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS mnemonic_upvotes_select_own ON public.mnemonic_upvotes;
CREATE POLICY mnemonic_upvotes_select_own
    ON public.mnemonic_upvotes
    FOR SELECT
    TO authenticated
    USING (user_id = auth.uid());

GRANT ALL ON TABLE public.battle_rooms TO service_role;
GRANT ALL ON TABLE public.battle_participants TO service_role;
GRANT ALL ON TABLE public.battle_answers TO service_role;
GRANT ALL ON TABLE public.question_mnemonics TO service_role;
GRANT ALL ON TABLE public.mnemonic_upvotes TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.battle_rooms TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.battle_participants TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.battle_answers TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.question_mnemonics TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.mnemonic_upvotes TO authenticated;

-- Bật Supabase Realtime cho battle_rooms & battle_participants (idempotent)
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = 'battle_rooms'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.battle_rooms;
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = 'battle_participants'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.battle_participants;
    END IF;
END $$;
