"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { fetchWithSupabaseAuth } from "@/lib/api-client";
import { parseApiErrorMessage, validateUploadFile } from "@/lib/extraction-utils";
import { compressImageToWebp } from "@/lib/image-compress";
import {
  DbQuestionRowSchema,
  DbQuizRowSchema,
  QUESTION_IMAGES_BUCKET,
  SIGNED_IMAGE_URL_TTL_SECONDS,
  addNewQuestion,
  addQuestionOption,
  addSubQuestionItem,
  buildQuestionImageStoragePath,
  clearAllQuestionExplanations,
  clearEditorDraft,
  countNeedsReviewQuestions,
  countQuestionsWithExplanation,
  deleteQuestion,
  duplicateQuestion,
  filterEditorQuestions,
  loadEditorDraft,
  mergeQuestionsIntoLongAnswer,
  moveQuestion,
  reindexQuestions,
  removeQuestionOption,
  removeSubQuestionItem,
  reorderQuestions,
  saveEditorDraft,
  setQuestionReviewStatus,
  setShortAnswerCorrectAnswers,
  toEditorQuestion,
  toggleCorrectAnswer,
  updateQuestionItem,
  updateQuestionOption,
  updateQuestionType,
  updateSubQuestionItem,
  validateBeforePublish,
  type EditorFilter,
  type EditorQuestion,
  type EditorSourceMode,
  type QuizMetadataState,
} from "@/lib/quiz-editor-utils";
import { createClient } from "@/lib/supabase/client";
import {
  ExtractionResultSchema,
  type QuestionType,
  type SubQuestion,
} from "@/types/quiz.schema";

export function quizEditorQueryKey(id: string) {
  return ["studycorner", "quiz-editor", id] as const;
}

interface LoadedEditorData {
  sourceMode: EditorSourceMode;
  quizId: string | null;
  extractionJobId: string | null;
  isPublic: boolean;
  metadata: QuizMetadataState;
  questions: EditorQuestion[];
}

export interface PublishQuizResult {
  ok: boolean;
  quizId?: string;
  needsConfirmation?: boolean;
  errors: string[];
  missingAnswerIndices: number[];
}

const DEFAULT_METADATA: QuizMetadataState = {
  title: "",
  subject_tag: "",
  description: "",
  default_time_limit: null,
  mode_default: "practice",
};

export function useQuizEditor(id: string) {
  const supabase = useMemo(() => createClient(), []);
  const queryClient = useQueryClient();

  const [sourceMode, setSourceMode] = useState<EditorSourceMode>("extraction_job");
  const [resolvedQuizId, setResolvedQuizId] = useState<string | null>(null);
  const [extractionJobId, setExtractionJobId] = useState<string | null>(null);
  const [isPublic, setIsPublic] = useState<boolean>(false);
  const [metadata, setMetadata] = useState<QuizMetadataState>(DEFAULT_METADATA);
  const [questions, setQuestions] = useState<EditorQuestion[]>([]);
  const [filter, setFilter] = useState<EditorFilter>("all");
  const [isDirty, setIsDirty] = useState(false);

  const [uploadingQuestionId, setUploadingQuestionId] = useState<string | null>(null);
  const [imageUploadError, setImageUploadError] = useState<string | null>(null);

  const [publishErrors, setPublishErrors] = useState<string[]>([]);
  const [missingAnswerIndices, setMissingAnswerIndices] = useState<number[]>([]);
  const [needsMissingAnswerConfirmation, setNeedsMissingAnswerConfirmation] =
    useState(false);
  const [publishedQuizId, setPublishedQuizId] = useState<string | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [restoredFromDraft, setRestoredFromDraft] = useState(false);

  const loadQuery = useQuery<LoadedEditorData | null, Error>({
    queryKey: quizEditorQueryKey(id),
    enabled: Boolean(id),
    queryFn: async () => {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError || !user) {
        throw new Error("Phiên đăng nhập không hợp lệ. Vui lòng đăng nhập lại.");
      }

      async function loadExistingQuiz(
        targetQuizId: string,
        linkedJobId: string | null,
      ): Promise<LoadedEditorData | null> {
        const { data: quizRow, error: quizErr } = await supabase
          .from("quizzes")
          .select(
            "id, owner_id, title, subject_tag, description, default_time_limit, mode_default, is_public",
          )
          .eq("id", targetQuizId)
          .eq("owner_id", user!.id)
          .maybeSingle();

        if (quizErr) {
          throw new Error(quizErr.message);
        }
        if (!quizRow) {
          return null;
        }

        const parsedQuiz = DbQuizRowSchema.safeParse(quizRow);
        if (!parsedQuiz.success) {
          throw new Error("Dữ liệu bộ đề từ máy chủ không khớp schema chuẩn.");
        }

        const { data: questionRows, error: qErr } = await supabase
          .from("questions")
          .select(
            "id, quiz_id, order_index, question_type, stem, context_text, sub_questions, options, correct_answers, explanation, image_url, source_page, confidence_level, needs_review, review_reason",
          )
          .eq("quiz_id", targetQuizId)
          .order("order_index", { ascending: true });

        if (qErr) {
          throw new Error(qErr.message);
        }

        const loadedQuestions: EditorQuestion[] = [];
        for (const row of questionRows ?? []) {
          const parsedRow = DbQuestionRowSchema.safeParse(row);
          if (!parsedRow.success) {
            continue;
          }
          const q = parsedRow.data;
          let signedPreview: string | null = null;
          if (q.image_url) {
            const { data: signed } = await supabase.storage
              .from(QUESTION_IMAGES_BUCKET)
              .createSignedUrl(q.image_url, SIGNED_IMAGE_URL_TTL_SECONDS);
            signedPreview = signed?.signedUrl ?? null;
          }

          loadedQuestions.push(
            toEditorQuestion(
              {
                order_index: q.order_index,
                question_type: q.question_type,
                stem: q.stem,
                context_text: q.context_text,
                sub_questions: q.sub_questions,
                options: q.options,
                correct_answers: q.correct_answers,
                explanation: q.explanation,
                image_url: q.image_url,
                source_page: q.source_page,
                confidence_level: q.confidence_level,
                needs_review: q.needs_review,
                review_reason: q.review_reason,
              },
              { db_id: q.id, preview_image_url: signedPreview },
            ),
          );
        }

        return {
          sourceMode: "quiz",
          quizId: parsedQuiz.data.id,
          extractionJobId: linkedJobId,
          isPublic: Boolean((quizRow as { is_public?: boolean }).is_public),
          metadata: {
            title: parsedQuiz.data.title,
            subject_tag: parsedQuiz.data.subject_tag ?? "",
            description: parsedQuiz.data.description ?? "",
            default_time_limit: parsedQuiz.data.default_time_limit,
            mode_default: parsedQuiz.data.mode_default,
          },
          questions: reindexQuestions(loadedQuestions),
        };
      }

      // 1. Thử load như một quiz có sẵn
      const existingQuiz = await loadExistingQuiz(id, null);
      if (existingQuiz) {
        return existingQuiz;
      }

      // 2. Thử load bản nháp từ extraction_jobs.raw_extracted_json
      const { data: jobRow, error: jobErr } = await supabase
        .from("extraction_jobs")
        .select("id, user_id, quiz_id, file_name, status, raw_extracted_json")
        .eq("id", id)
        .eq("user_id", user.id)
        .maybeSingle();

      if (jobErr) {
        throw new Error(jobErr.message);
      }
      if (!jobRow) {
        return null;
      }

      if (typeof jobRow.quiz_id === "string" && jobRow.quiz_id) {
        const linkedQuiz = await loadExistingQuiz(jobRow.quiz_id, id);
        if (linkedQuiz) {
          return linkedQuiz;
        }
      }

      if (!jobRow.raw_extracted_json) {
        throw new Error(
          "Tài liệu chưa hoàn tất bóc tách hoặc chưa có dữ liệu câu hỏi nháp.",
        );
      }

      const parsedDraft = ExtractionResultSchema.safeParse(
        jobRow.raw_extracted_json,
      );
      if (!parsedDraft.success) {
        throw new Error("Dữ liệu bóc tách nháp không khớp schema ExtractionResultSchema.");
      }

      const fallbackTitle =
        typeof jobRow.file_name === "string"
          ? jobRow.file_name.replace(/\.[^.]+$/, "")
          : "Bộ đề mới";

      return {
        sourceMode: "extraction_job",
        quizId: null,
        extractionJobId: id,
        isPublic: false,
        metadata: {
          title: parsedDraft.data.detected_title ?? fallbackTitle,
          subject_tag: parsedDraft.data.detected_subject ?? "",
          description: "",
          default_time_limit: null,
          mode_default: "practice",
        },
        questions: reindexQuestions(
          parsedDraft.data.questions.map((q) => toEditorQuestion(q)),
        ),
      };
    },
  });

  useEffect(() => {
    if (loadQuery.data) {
      setSourceMode(loadQuery.data.sourceMode);
      setResolvedQuizId(loadQuery.data.quizId);
      setExtractionJobId(loadQuery.data.extractionJobId);
      setIsPublic(loadQuery.data.isPublic);

      const storage =
        typeof window !== "undefined" ? window.localStorage : undefined;
      const localDraft = loadEditorDraft(storage, id);

      if (localDraft && localDraft.questions.length > 0) {
        setMetadata(localDraft.metadata);
        setQuestions(reindexQuestions(localDraft.questions));
        setLastSavedAt(localDraft.savedAt);
        setRestoredFromDraft(true);
        setIsDirty(false);
      } else {
        setMetadata(loadQuery.data.metadata);
        setQuestions(loadQuery.data.questions);
        setLastSavedAt(null);
        setRestoredFromDraft(false);
        setIsDirty(false);
      }

      setPublishErrors([]);
      setMissingAnswerIndices([]);
      setNeedsMissingAnswerConfirmation(false);
    }
  }, [loadQuery.data, id]);

  // Cảnh báo nếu đóng tab khi có thay đổi chưa lưu
  useEffect(() => {
    if (!isDirty || typeof window === "undefined") {
      return;
    }
    function handleBeforeUnload(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = "";
    }
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty]);

  function markDirty() {
    setIsDirty(true);
    setPublishErrors([]);
    setNeedsMissingAnswerConfirmation(false);
  }

  function saveDraft(): boolean {
    const storage =
      typeof window !== "undefined" ? window.localStorage : undefined;
    const savedAt = new Date().toISOString();
    const ok = saveEditorDraft(storage, id, {
      metadata,
      questions,
      savedAt,
    });
    if (ok) {
      setLastSavedAt(savedAt);
      setIsDirty(false);
      setRestoredFromDraft(false);
    }
    return ok;
  }

  function discardLocalDraft() {
    const storage =
      typeof window !== "undefined" ? window.localStorage : undefined;
    clearEditorDraft(storage, id);
    if (loadQuery.data) {
      setMetadata(loadQuery.data.metadata);
      setQuestions(loadQuery.data.questions);
    }
    setLastSavedAt(null);
    setRestoredFromDraft(false);
    setIsDirty(false);
  }

  function toggleNeedsReview(localId: string, checked: boolean) {
    updateQuestion(localId, (q) => setQuestionReviewStatus(q, checked));
  }

  function addSubQuestion(localId: string) {
    updateQuestion(localId, (q) => addSubQuestionItem(q));
  }

  function updateSubQuestion(
    localId: string,
    index: number,
    patch: Partial<SubQuestion>,
  ) {
    updateQuestion(localId, (q) => updateSubQuestionItem(q, index, patch));
  }

  function removeSubQuestion(localId: string, index: number) {
    updateQuestion(localId, (q) => removeSubQuestionItem(q, index));
  }

  function mergeQuestions(selectedLocalIds: readonly string[]) {
    setQuestions((prev) => mergeQuestionsIntoLongAnswer(prev, selectedLocalIds));
    markDirty();
  }

  function updateMetadata(patch: Partial<QuizMetadataState>) {
    setMetadata((prev) => ({ ...prev, ...patch }));
    markDirty();
  }

  function updateQuestion(
    localId: string,
    updater: (question: EditorQuestion) => EditorQuestion,
  ) {
    setQuestions((prev) => updateQuestionItem(prev, localId, updater));
    markDirty();
  }

  function changeQuestionType(localId: string, nextType: QuestionType) {
    updateQuestion(localId, (q) => updateQuestionType(q, nextType));
  }

  function updateOption(localId: string, optionId: string, content: string) {
    updateQuestion(localId, (q) => updateQuestionOption(q, optionId, content));
  }

  function addOption(localId: string) {
    updateQuestion(localId, (q) => addQuestionOption(q));
  }

  function removeOption(localId: string, optionId: string) {
    updateQuestion(localId, (q) => removeQuestionOption(q, optionId));
  }

  function toggleAnswer(localId: string, optionId: string) {
    updateQuestion(localId, (q) => toggleCorrectAnswer(q, optionId));
  }

  function updateShortAnswers(localId: string, answers: string[]) {
    updateQuestion(localId, (q) => setShortAnswerCorrectAnswers(q, answers));
  }

  function addQuestion() {
    setQuestions((prev) => addNewQuestion(prev));
    markDirty();
  }

  function handleDuplicateQuestion(localId: string) {
    setQuestions((prev) => duplicateQuestion(prev, localId));
    markDirty();
  }

  function handleDeleteQuestion(localId: string) {
    setQuestions((prev) => deleteQuestion(prev, localId));
    markDirty();
  }

  function handleMoveQuestion(localId: string, direction: "up" | "down") {
    setQuestions((prev) => moveQuestion(prev, localId, direction));
    markDirty();
  }

  function handleReorderQuestion(fromIndex: number, toIndex: number) {
    setQuestions((prev) => reorderQuestions(prev, fromIndex, toIndex));
    markDirty();
  }

  async function uploadQuestionImage(localId: string, rawFile: File): Promise<void> {
    setImageUploadError(null);
    const check = validateUploadFile(rawFile);
    if (!check.ok || check.sourceFileType !== "image") {
      const msg = check.ok
        ? "Ảnh minh họa câu hỏi chỉ chấp nhận định dạng PNG, JPG hoặc WEBP."
        : check.message;
      setImageUploadError(msg);
      throw new Error(msg);
    }

    setUploadingQuestionId(localId);
    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();
      if (userError || !user) {
        throw new Error("Phiên đăng nhập không hợp lệ. Vui lòng đăng nhập lại.");
      }

      const compressed = await compressImageToWebp(rawFile);
      const storagePath = buildQuestionImageStoragePath(
        user.id,
        resolvedQuizId ?? id,
        localId,
        compressed.name,
      );

      const { error: uploadErr } = await supabase.storage
        .from(QUESTION_IMAGES_BUCKET)
        .upload(storagePath, compressed, {
          contentType: compressed.type || "image/webp",
          upsert: true,
        });

      if (uploadErr) {
        throw new Error(`Không thể tải ảnh minh họa: ${uploadErr.message}`);
      }

      const { data: signed } = await supabase.storage
        .from(QUESTION_IMAGES_BUCKET)
        .createSignedUrl(storagePath, SIGNED_IMAGE_URL_TTL_SECONDS);

      updateQuestion(localId, (q) => ({
        ...q,
        image_url: storagePath,
        preview_image_url: signed?.signedUrl ?? null,
      }));
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Không thể tải ảnh minh họa.";
      setImageUploadError(msg);
      throw err;
    } finally {
      setUploadingQuestionId(null);
    }
  }

  async function removeQuestionImage(localId: string): Promise<void> {
    const target = questions.find((q) => q.local_id === localId);
    if (target?.image_url) {
      await supabase.storage
        .from(QUESTION_IMAGES_BUCKET)
        .remove([target.image_url]);
    }
    updateQuestion(localId, (q) => ({
      ...q,
      image_url: null,
      preview_image_url: null,
    }));
  }

  const publishMutation = useMutation<
    PublishQuizResult,
    Error,
    { confirmMissingAnswers?: boolean } | undefined
  >({
    mutationFn: async (options) => {
      const validation = validateBeforePublish(metadata, questions, {
        allowMissingAnswers: options?.confirmMissingAnswers ?? false,
      });

      if (!validation.ok) {
        setPublishErrors(validation.errors);
        setMissingAnswerIndices(validation.missingAnswerIndices);
        setNeedsMissingAnswerConfirmation(validation.needsConfirmation);
        return {
          ok: false,
          needsConfirmation: validation.needsConfirmation,
          errors: validation.errors,
          missingAnswerIndices: validation.missingAnswerIndices,
        };
      }

      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError || !user) {
        throw new Error("Phiên đăng nhập không hợp lệ. Vui lòng đăng nhập lại.");
      }

      let targetQuizId = resolvedQuizId;

      if (sourceMode === "quiz" && targetQuizId) {
        const { error: updateQuizErr } = await supabase
          .from("quizzes")
          .update({
            title: validation.metadata.title,
            subject_tag: validation.metadata.subject_tag,
            description: validation.metadata.description,
            default_time_limit: validation.metadata.default_time_limit,
            mode_default: validation.metadata.mode_default,
          })
          .eq("id", targetQuizId)
          .eq("owner_id", user.id);

        if (updateQuizErr) {
          throw new Error(`Không thể cập nhật bộ đề: ${updateQuizErr.message}`);
        }

        const { error: deleteOldErr } = await supabase
          .from("questions")
          .delete()
          .eq("quiz_id", targetQuizId);

        if (deleteOldErr) {
          throw new Error(
            `Không thể làm mới danh sách câu hỏi: ${deleteOldErr.message}`,
          );
        }
      } else {
        const { data: insertedQuiz, error: insertQuizErr } = await supabase
          .from("quizzes")
          .insert({
            owner_id: user.id,
            title: validation.metadata.title,
            subject_tag: validation.metadata.subject_tag,
            description: validation.metadata.description,
            default_time_limit: validation.metadata.default_time_limit,
            mode_default: validation.metadata.mode_default,
          })
          .select("id")
          .single();

        if (insertQuizErr || !insertedQuiz?.id) {
          throw new Error(
            `Không thể tạo bộ đề mới: ${insertQuizErr?.message ?? "Thiếu ID bộ đề."}`,
          );
        }
        targetQuizId = String(insertedQuiz.id);
      }

      const questionPayloads = validation.questions.map((q) => ({
        quiz_id: targetQuizId,
        order_index: q.order_index,
        question_type: q.question_type,
        stem: q.stem,
        context_text: q.context_text,
        sub_questions: q.sub_questions,
        options: q.options,
        correct_answers: q.correct_answers,
        explanation: q.explanation,
        image_url: q.image_url,
        source_page: q.source_page,
        confidence_level: q.confidence_level,
        needs_review: q.needs_review,
        review_reason: q.review_reason,
      }));

      const { error: insertQuestionsErr } = await supabase
        .from("questions")
        .insert(questionPayloads);

      if (insertQuestionsErr) {
        throw new Error(
          `Không thể lưu danh sách câu hỏi: ${insertQuestionsErr.message}`,
        );
      }

      if (extractionJobId && targetQuizId) {
        // Cập nhật liên kết best-effort (không chặn xuất bản nếu RLS chỉ cho service_role update)
        await supabase
          .from("extraction_jobs")
          .update({ quiz_id: targetQuizId, status: "completed" })
          .eq("id", extractionJobId)
          .eq("user_id", user.id);
      }

      setResolvedQuizId(targetQuizId);
      setSourceMode("quiz");
      setPublishedQuizId(targetQuizId);
      setIsDirty(false);
      setLastSavedAt(new Date().toISOString());
      setRestoredFromDraft(false);
      clearEditorDraft(
        typeof window !== "undefined" ? window.localStorage : undefined,
        id,
      );
      setPublishErrors([]);
      setMissingAnswerIndices([]);
      setNeedsMissingAnswerConfirmation(false);

      await queryClient.invalidateQueries({ queryKey: quizEditorQueryKey(id) });

      return {
        ok: true,
        quizId: targetQuizId,
        errors: [],
        missingAnswerIndices: validation.missingAnswerIndices,
      };
    },
  });

  const filteredQuestions = useMemo(
    () => filterEditorQuestions(questions, filter),
    [questions, filter],
  );
  const needsReviewCount = useMemo(
    () => countNeedsReviewQuestions(questions),
    [questions],
  );
  const explanationCount = useMemo(
    () => countQuestionsWithExplanation(questions),
    [questions],
  );

  const toggleVisibilityMutation = useMutation<boolean, Error, boolean>({
    mutationFn: async (nextPublic) => {
      const targetId = resolvedQuizId ?? publishedQuizId;
      if (!targetId) {
        throw new Error("Vui lòng xuất bản bộ đề trước khi bật chế độ công khai.");
      }
      const { response, payload } = await fetchWithSupabaseAuth(
        supabase,
        `/api/quizzes/${encodeURIComponent(targetId)}/visibility`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ is_public: nextPublic }),
        },
      );
      if (!response.ok) {
        throw new Error(
          parseApiErrorMessage(
            payload,
            "Không thể cập nhật trạng thái công khai của bộ đề.",
          ),
        );
      }
      return nextPublic;
    },
    onSuccess: (nextPublic) => {
      setIsPublic(nextPublic);
      void queryClient.invalidateQueries({ queryKey: ["studycorner", "quizzes"] });
      void queryClient.invalidateQueries({
        queryKey: ["studycorner", "community-quizzes"],
      });
    },
  });

  function clearAllExplanations() {
    setQuestions((prev) => clearAllQuestionExplanations(prev));
    setIsDirty(true);
    setPublishedQuizId(null);
  }

  return {
    sourceMode,
    quizId: resolvedQuizId,
    isPublic,
    toggleVisibility: toggleVisibilityMutation.mutateAsync,
    isTogglingVisibility: toggleVisibilityMutation.isPending,
    visibilityError: toggleVisibilityMutation.error,
    isLoading: loadQuery.isLoading,
    isError: loadQuery.isError,
    error: loadQuery.error,
    isNotFound: !loadQuery.isLoading && !loadQuery.isError && loadQuery.data === null,
    refetch: loadQuery.refetch,

    metadata,
    updateMetadata,

    questions,
    filteredQuestions,
    filter,
    setFilter,
    needsReviewCount,
    explanationCount,
    isDirty,
    lastSavedAt,
    restoredFromDraft,

    updateQuestion,
    changeQuestionType,
    updateOption,
    addOption,
    removeOption,
    toggleAnswer,
    toggleNeedsReview,
    updateShortAnswers,
    addSubQuestion,
    updateSubQuestion,
    removeSubQuestion,
    mergeQuestions,
    clearAllExplanations,
    saveDraft,
    discardLocalDraft,
    addQuestion,
    duplicateQuestion: handleDuplicateQuestion,
    deleteQuestion: handleDeleteQuestion,
    moveQuestion: handleMoveQuestion,
    reorderQuestion: handleReorderQuestion,

    uploadQuestionImage,
    removeQuestionImage,
    uploadingQuestionId,
    imageUploadError,
    clearImageUploadError: () => setImageUploadError(null),

    publishQuiz: publishMutation.mutateAsync,
    isPublishing: publishMutation.isPending,
    publishMutationError: publishMutation.error,
    publishErrors,
    missingAnswerIndices,
    needsMissingAnswerConfirmation,
    publishedQuizId,
  };
}
