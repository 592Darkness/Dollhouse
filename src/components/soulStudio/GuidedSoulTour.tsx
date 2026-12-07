import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Loader2,
  RotateCcw,
  Shuffle,
  SkipForward,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import { GUIDED_TOUR_CATEGORIES } from '../../data/soulCreationData';
import {
  suggestTourQuestionAnswer,
  synthesizeGuidedTourSoul,
  type RetryStatusInfo,
} from '../../services/geminiClient';
import {
  buildGroupedTourPayload,
  compileTourQuestionAnswer,
  computeTourProgress,
  hydrateTourDraftState,
  loadTourDraft,
  normalizeGeneratedSoulPayload,
  randomizeUnansweredCategoryVibe,
  saveTourDraft,
  type SoulDraft,
} from '../../utils/soulCreationEngine';
import { HelpTip } from '../HelpTip';

interface GuidedSoulTourProps {
  onSynthesized: (draft: SoulDraft, banner: string, clearDraftFn?: () => void) => void;
  onBackToModes: () => void;
  onCancel: () => void;
}

export const GuidedSoulTour: React.FC<GuidedSoulTourProps> = ({
  onSynthesized,
  onBackToModes,
  onCancel,
}) => {
  const initialDraft = useMemo(() => loadTourDraft(), []);
  const hydratedInitial = useMemo(() => hydrateTourDraftState(initialDraft), [initialDraft]);

  const [answers, setAnswers] = useState<Record<string, string>>(hydratedInitial.answers);
  const [selections, setSelections] = useState<Record<string, string[]>>(
    hydratedInitial.selections
  );
  const [customNotes, setCustomNotes] = useState<Record<string, string>>(
    hydratedInitial.customNotes
  );
  const [skippedIds, setSkippedIds] = useState<string[]>(initialDraft.skippedIds);
  const [activeCategoryId, setActiveCategoryId] = useState<string>(initialDraft.activeCategoryId);
  const [lastSavedAt, setLastSavedAt] = useState<number>(initialDraft.updatedAt);
  const [confirmReset, setConfirmReset] = useState(false);

  const [suggestingQuestionId, setSuggestingQuestionId] = useState<string | null>(null);
  const [suggestRetry, setSuggestRetry] = useState<RetryStatusInfo | null>(null);
  const [isSynthesizing, setIsSynthesizing] = useState(false);
  const [synthRetry, setSynthRetry] = useState<RetryStatusInfo | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const suggestAbortRef = useRef<AbortController | null>(null);
  const synthAbortRef = useRef<AbortController | null>(null);
  const contentScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return () => {
      suggestAbortRef.current?.abort();
      synthAbortRef.current?.abort();
    };
  }, []);

  const persistTourState = (
    nextAnswers: Record<string, string>,
    nextSelections: Record<string, string[]>,
    nextCustomNotes: Record<string, string>,
    nextSkipped: string[],
    nextCategoryId: string
  ) => {
    const now = Date.now();
    saveTourDraft({
      answers: nextAnswers,
      selections: nextSelections,
      customNotes: nextCustomNotes,
      skippedIds: nextSkipped,
      activeCategoryId: nextCategoryId,
      updatedAt: now,
    });
    setLastSavedAt(now);
  };

  const progress = useMemo(
    () => computeTourProgress(answers, skippedIds),
    [answers, skippedIds]
  );

  const activeCategoryIndex = Math.max(
    0,
    GUIDED_TOUR_CATEGORIES.findIndex((c) => c.id === activeCategoryId)
  );
  const activeCategory = GUIDED_TOUR_CATEGORIES[activeCategoryIndex] || GUIDED_TOUR_CATEGORIES[0];

  const activeCategoryUnansweredCount = useMemo(() => {
    return activeCategory.questions.filter((q) => !(answers[q.id] || '').trim()).length;
  }, [activeCategory, answers]);

  const handleCategoryChange = (categoryId: string) => {
    setActiveCategoryId(categoryId);
    persistTourState(answers, selections, customNotes, skippedIds, categoryId);
    contentScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleToggleOptionChip = (questionId: string, chip: string) => {
    const currentSelected = selections[questionId] || [];
    const exists = currentSelected.some((item) => item.toLowerCase() === chip.toLowerCase());
    const nextSelected = exists
      ? currentSelected.filter((item) => item.toLowerCase() !== chip.toLowerCase())
      : [...currentSelected, chip];

    const currentNote = customNotes[questionId] || '';
    const compiled = compileTourQuestionAnswer(nextSelected, currentNote);
    const nextSelections = { ...selections, [questionId]: nextSelected };
    const nextAnswers = { ...answers, [questionId]: compiled };
    const nextSkipped = compiled.trim()
      ? skippedIds.filter((id) => id !== questionId)
      : skippedIds;

    setSelections(nextSelections);
    setAnswers(nextAnswers);
    setSkippedIds(nextSkipped);
    setConfirmReset(false);
    persistTourState(nextAnswers, nextSelections, customNotes, nextSkipped, activeCategoryId);
  };

  const handleCustomNoteChange = (questionId: string, note: string) => {
    const currentSelected = selections[questionId] || [];
    const compiled = compileTourQuestionAnswer(currentSelected, note);
    const nextCustomNotes = { ...customNotes, [questionId]: note };
    const nextAnswers = { ...answers, [questionId]: compiled };
    const nextSkipped = compiled.trim()
      ? skippedIds.filter((id) => id !== questionId)
      : skippedIds;

    setCustomNotes(nextCustomNotes);
    setAnswers(nextAnswers);
    setSkippedIds(nextSkipped);
    setConfirmReset(false);
    persistTourState(nextAnswers, selections, nextCustomNotes, nextSkipped, activeCategoryId);
  };

  const handleToggleSkip = (questionId: string) => {
    const isCurrentlySkipped = skippedIds.includes(questionId);
    const nextSkipped = isCurrentlySkipped
      ? skippedIds.filter((id) => id !== questionId)
      : [...skippedIds, questionId];
    setSkippedIds(nextSkipped);
    persistTourState(answers, selections, customNotes, nextSkipped, activeCategoryId);
  };

  const handleRandomizeCategoryVibe = () => {
    const randomized = randomizeUnansweredCategoryVibe(activeCategory.id, {
      answers,
      selections,
      customNotes,
      skippedIds,
    });
    if (randomized.filledCount === 0) return;

    setAnswers(randomized.answers);
    setSelections(randomized.selections);
    setCustomNotes(randomized.customNotes);
    setSkippedIds(randomized.skippedIds);
    setConfirmReset(false);
    persistTourState(
      randomized.answers,
      randomized.selections,
      randomized.customNotes,
      randomized.skippedIds,
      activeCategoryId
    );
  };

  const handleAiSuggestQuestion = async (
    categoryTitle: string,
    questionId: string,
    questionTitle: string,
    questionPrompt: string
  ) => {
    suggestAbortRef.current?.abort();
    const controller = new AbortController();
    suggestAbortRef.current = controller;
    setSuggestingQuestionId(questionId);
    setSuggestRetry(null);
    setErrorMsg(null);

    const priorAnswers = GUIDED_TOUR_CATEGORIES.flatMap((c) => c.questions)
      .filter((q) => q.id !== questionId && (answers[q.id] || '').trim().length > 0)
      .map((q) => ({ title: q.title, answer: answers[q.id].trim() }));

    try {
      const suggestion = await suggestTourQuestionAnswer({
        categoryTitle,
        questionTitle,
        questionPrompt,
        priorAnswers,
        signal: controller.signal,
        onRetryStatus: (st) => setSuggestRetry(st),
      });
      const cleanSuggestion = suggestion.trim();
      if (cleanSuggestion) {
        const currentSelected = selections[questionId] || [];
        const compiled = compileTourQuestionAnswer(currentSelected, cleanSuggestion);
        const nextCustomNotes = { ...customNotes, [questionId]: cleanSuggestion };
        const nextAnswers = { ...answers, [questionId]: compiled };
        const nextSkipped = skippedIds.filter((id) => id !== questionId);

        setCustomNotes(nextCustomNotes);
        setAnswers(nextAnswers);
        setSkippedIds(nextSkipped);
        setConfirmReset(false);
        persistTourState(
          nextAnswers,
          selections,
          nextCustomNotes,
          nextSkipped,
          activeCategoryId
        );
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setErrorMsg((err as Error).message || 'Could not generate suggestion right now.');
      }
    } finally {
      setSuggestRetry(null);
      setSuggestingQuestionId(null);
      if (suggestAbortRef.current === controller) {
        suggestAbortRef.current = null;
      }
    }
  };

  const handleResetTourDraft = () => {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    const firstId = GUIDED_TOUR_CATEGORIES[0].id;
    setAnswers({});
    setSelections({});
    setCustomNotes({});
    setSkippedIds([]);
    setActiveCategoryId(firstId);
    setConfirmReset(false);
    persistTourState({}, {}, {}, [], firstId);
  };

  const handleSynthesize = async () => {
    if (progress.categoriesWithAnswers < 1 || isSynthesizing) return;
    synthAbortRef.current?.abort();
    const controller = new AbortController();
    synthAbortRef.current = controller;
    setIsSynthesizing(true);
    setSynthRetry(null);
    setErrorMsg(null);

    try {
      const groupedAnswers = buildGroupedTourPayload(answers, skippedIds);
      const generated = await synthesizeGuidedTourSoul({
        groupedAnswers,
        totalAnswered: progress.answeredCount,
        totalQuestions: progress.totalQuestions,
        signal: controller.signal,
        onRetryStatus: (st) => setSynthRetry(st),
      });

      const normalized = normalizeGeneratedSoulPayload(generated, {
        autoSeedMindMap: true,
        sourceLabel: `Synthesized from Deep Holistic Guided Tour (${progress.answeredCount}/${progress.totalQuestions} answers)`,
      });

      onSynthesized(
        normalized,
        `Synthesized "${normalized.name}" from ${progress.answeredCount}/${progress.totalQuestions} Guided Tour answers — review and customize before saving.`
      );
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setErrorMsg((err as Error).message || 'Could not synthesize Guided Tour right now.');
      }
    } finally {
      setSynthRetry(null);
      setIsSynthesizing(false);
      if (synthAbortRef.current === controller) {
        synthAbortRef.current = null;
      }
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[#09090B]">
      {/* Header */}
      <div className="px-4 sm:px-6 py-3 border-b border-[#27272F] bg-[#111114] flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackToModes}
            aria-label="Back to Modes"
            className="min-h-[36px] px-2.5 rounded-lg border border-[#27272F] bg-[#18181B] hover:border-[#D94A56] text-xs font-medium text-[#D4D4D8] flex items-center gap-1.5 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D94A56]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Modes</span>
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h2 className="font-display text-base sm:text-lg font-semibold text-white truncate">
                Deep Holistic Guided Tour
              </h2>
              <HelpTip
                title="8 Categories · 41 Psychological Prompts"
                body="Tap descriptors that fit the vibe, layer custom nuances below any prompt, or randomize remaining prompts in a category. Every selection auto-saves locally."
              />
            </div>
            <p className="text-[11px] text-[#71717A] font-mono tabular-nums truncate">
              {progress.answeredCount}/{progress.totalQuestions} answered ·{' '}
              {progress.categoriesWithAnswers}/8 categories active
              {lastSavedAt > 0 ? ' · Auto-saved' : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleResetTourDraft}
            className={`min-h-[36px] px-2.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D94A56] ${
              confirmReset
                ? 'border-red-500/60 bg-red-500/15 text-red-300'
                : 'border-[#27272F] text-[#A1A1AA] hover:text-white'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{confirmReset ? 'Confirm Reset' : 'Reset Draft'}</span>
          </button>

          {isSynthesizing && (
            <button
              type="button"
              onClick={() => synthAbortRef.current?.abort()}
              className="min-h-[36px] px-3 rounded-lg border border-[#27272F] text-xs font-medium text-[#D4D4D8] hover:border-[#D94A56] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D94A56]"
            >
              Cancel
            </button>
          )}

          <button
            type="button"
            onClick={handleSynthesize}
            disabled={progress.categoriesWithAnswers < 1 || isSynthesizing}
            className="min-h-[36px] px-4 rounded-lg bg-[#D94A56] hover:bg-[#e15b67] text-xs font-semibold text-white flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4A3AA]"
          >
            {isSynthesizing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            <span>
              {synthRetry
                ? `Retrying (${synthRetry.attempt})…`
                : isSynthesizing
                  ? 'Synthesizing Soul...'
                  : `Synthesize Soul (${progress.answeredCount})`}
            </span>
          </button>

          <button
            type="button"
            onClick={onCancel}
            aria-label="Close Guided Tour"
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-[#27272F] text-[#A1A1AA] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D94A56]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main Split: Persistent 8-Category Progress Rail + Questions Canvas */}
      <div className="flex-1 flex flex-col md:flex-row min-h-0">
        {/* Category Progress Rail */}
        <aside
          aria-label="Guided Tour categories"
          className="md:w-72 shrink-0 border-b md:border-b-0 md:border-r border-[#27272F] bg-[#111114] p-2.5 sm:p-3 flex md:flex-col gap-1.5 overflow-x-auto md:overflow-y-auto"
        >
          {GUIDED_TOUR_CATEGORIES.map((cat) => {
            const catProg = progress.categories.find((p) => p.categoryId === cat.id);
            const active = cat.id === activeCategory.id;
            const answered = catProg?.answered ?? 0;
            const total = cat.questions.length;
            const completed = catProg?.completed ?? 0;
            const allDone = completed === total && answered > 0;

            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => handleCategoryChange(cat.id)}
                className={`px-3 py-2.5 rounded-xl border text-left transition-colors shrink-0 md:shrink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D94A56] ${
                  active
                    ? 'border-[#D94A56]/60 bg-[#D94A56]/12 text-white'
                    : 'border-transparent hover:bg-[#18181B] text-[#A1A1AA] hover:text-[#F4F4F5]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-[#71717A]">
                    Category 0{cat.number}
                  </span>
                  <span
                    className={`font-mono text-[11px] tabular-nums ${
                      allDone
                        ? 'text-emerald-400'
                        : answered > 0
                          ? 'text-[#F4A3AA]'
                          : 'text-[#52525B]'
                    }`}
                  >
                    {answered}/{total}
                  </span>
                </div>
                <div className="text-xs font-medium mt-0.5 leading-snug whitespace-nowrap md:whitespace-normal">
                  {cat.title}
                </div>
              </button>
            );
          })}
        </aside>

        {/* Active Category Questions */}
        <div ref={contentScrollRef} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 bg-[#09090B]">
          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-red-500/35 bg-red-500/10 px-4 py-2.5 text-xs text-red-300"
            >
              {errorMsg}
            </div>
          )}

          {synthRetry && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-300">
              {synthRetry.reason} — retrying full synthesis (attempt {synthRetry.attempt})…
            </div>
          )}

          {/* Category Banner + Randomize Vibe */}
          <div className="max-w-3xl flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1.5 min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs tabular-nums text-[#D94A56]">
                  0{activeCategory.number} / 08
                </span>
                <h3 className="font-display text-xl font-semibold text-white">
                  {activeCategory.title}
                </h3>
                <HelpTip title={activeCategory.title} body={activeCategory.helpTip} />
              </div>
              <p className="text-xs text-[#A1A1AA]">{activeCategory.subtitle}</p>
            </div>

            <button
              type="button"
              onClick={handleRandomizeCategoryVibe}
              disabled={activeCategoryUnansweredCount === 0}
              title={
                activeCategoryUnansweredCount === 0
                  ? 'All questions in this category already have answers'
                  : 'Fill unanswered questions in this category with a cohesive vibe'
              }
              className="min-h-[36px] px-3 rounded-xl border border-[#27272F] bg-[#18181B] hover:border-[#D94A56] text-xs font-medium text-[#F4F4F5] flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D94A56]"
            >
              <Shuffle className="w-3.5 h-3.5 text-[#D94A56]" />
              <span>Randomize Vibe</span>
            </button>
          </div>

          {/* All Questions in Active Category */}
          <div className="max-w-3xl space-y-4">
            {activeCategory.questions.map((q) => {
              const selectedChips = selections[q.id] || [];
              const customNote = customNotes[q.id] || '';
              const compiledValue = answers[q.id] || '';
              const isAnswered = compiledValue.trim().length > 0;
              const isSkipped = !isAnswered && skippedIds.includes(q.id);
              const isSuggestingThis = suggestingQuestionId === q.id;

              return (
                <div
                  key={q.id}
                  className={`rounded-2xl border p-4 sm:p-5 space-y-3.5 transition-colors ${
                    isSkipped
                      ? 'border-[#27272F]/60 bg-[#111114] opacity-75'
                      : isAnswered
                        ? 'border-[#3F3F46] bg-[#18181B]'
                        : 'border-[#27272F] bg-[#18181B]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-[11px] tabular-nums text-[#D94A56]">
                          Q{activeCategory.number}.{q.number}
                        </span>
                        <label
                          htmlFor={`tour-${q.id}`}
                          className="text-sm font-semibold text-white"
                        >
                          {q.title}
                        </label>
                        <HelpTip title={q.title} body={q.helpTip} />
                        {isAnswered && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400">
                            <Check className="w-3 h-3" />
                            <span>
                              {selectedChips.length > 0
                                ? `${selectedChips.length} selected`
                                : 'Custom'}
                            </span>
                          </span>
                        )}
                        {isSkipped && (
                          <span className="text-[11px] text-[#71717A]">· Skipped</span>
                        )}
                      </div>
                      <p className="text-xs text-[#D4D4D8] leading-relaxed">{q.prompt}</p>
                    </div>
                  </div>

                  {/* Tap-to-Select Multi-Select Option Pills */}
                  <div
                    role="group"
                    aria-label={`${q.title} options`}
                    className="grid grid-cols-1 sm:grid-cols-2 gap-2"
                  >
                    {q.suggestions.map((chip) => {
                      const isSelected = selectedChips.some(
                        (item) => item.toLowerCase() === chip.toLowerCase()
                      );
                      return (
                        <button
                          key={chip}
                          type="button"
                          aria-pressed={isSelected}
                          onClick={() => handleToggleOptionChip(q.id, chip)}
                          className={`min-h-[40px] px-3 py-2 rounded-xl border text-left text-xs leading-snug transition-colors flex items-start gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D94A56] ${
                            isSelected
                              ? 'border-[#D94A56] bg-[#D94A56]/15 text-white'
                              : 'border-[#27272F] bg-[#09090B] hover:border-[#D94A56]/60 text-[#D4D4D8] hover:text-white'
                          }`}
                        >
                          <span
                            className={`mt-0.5 w-4 h-4 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                              isSelected
                                ? 'border-[#D94A56] bg-[#D94A56] text-white'
                                : 'border-[#3F3F46] bg-transparent text-transparent'
                            }`}
                          >
                            <Check className="w-2.5 h-2.5" />
                          </span>
                          <span className="flex-1">{chip}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Compact Optional Custom Detail Input */}
                  <div className="relative flex items-center">
                    <input
                      id={`tour-${q.id}`}
                      type="text"
                      value={customNote}
                      onChange={(e) => handleCustomNoteChange(q.id, e.target.value)}
                      placeholder={`Add custom detail… (${q.placeholder})`}
                      aria-label={`${q.title} custom detail`}
                      className="w-full min-h-[38px] rounded-xl border border-[#27272F] bg-[#09090B] px-3 py-2 pr-8 text-xs text-[#F4F4F5] placeholder:text-[#52525B] focus:outline-none focus:border-[#D94A56]"
                    />
                    {customNote.length > 0 && (
                      <button
                        type="button"
                        onClick={() => handleCustomNoteChange(q.id, '')}
                        aria-label={`Clear custom detail for ${q.title}`}
                        className="absolute right-2 p-1 rounded-md text-[#71717A] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D94A56]"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Per-question Actions */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => handleToggleSkip(q.id)}
                      className={`min-h-[32px] px-2.5 py-1.5 rounded-lg border text-[11px] font-medium flex items-center gap-1.5 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D94A56] ${
                        isSkipped
                          ? 'border-[#D94A56]/50 bg-[#D94A56]/10 text-[#F4A3AA]'
                          : 'border-[#27272F] bg-[#09090B] text-[#A1A1AA] hover:text-white'
                      }`}
                    >
                      <SkipForward className="w-3 h-3" />
                      <span>{isSkipped ? 'Skipped (Click to Unskip)' : 'Skip / Not Applicable'}</span>
                    </button>

                    <div className="flex items-center gap-2">
                      {isSuggestingThis && suggestRetry && (
                        <span className="text-[11px] text-amber-400">
                          Retrying ({suggestRetry.attempt})…
                        </span>
                      )}
                      {isSuggestingThis && (
                        <button
                          type="button"
                          onClick={() => suggestAbortRef.current?.abort()}
                          className="min-h-[32px] px-2.5 py-1.5 rounded-lg border border-[#27272F] text-[11px] text-[#D4D4D8] whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D94A56]"
                        >
                          Cancel
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          handleAiSuggestQuestion(
                            activeCategory.title,
                            q.id,
                            q.title,
                            q.prompt
                          )
                        }
                        disabled={Boolean(suggestingQuestionId)}
                        className="min-h-[32px] px-3 py-1.5 rounded-lg border border-[#27272F] bg-[#09090B] hover:border-[#D94A56] text-[11px] font-medium text-[#E4E4EC] flex items-center gap-1.5 disabled:opacity-45 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D94A56]"
                      >
                        {isSuggestingThis ? (
                          <Loader2 className="w-3 h-3 animate-spin text-[#D94A56]" />
                        ) : (
                          <Wand2 className="w-3 h-3 text-[#D94A56]" />
                        )}
                        <span>
                          {isSuggestingThis
                            ? 'Drafting...'
                            : 'AI Suggest Based on Prior Answers'}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Category Prev / Next Footer */}
          <div className="max-w-3xl pt-2 pb-4 flex items-center justify-between gap-3 border-t border-[#27272F]">
            <button
              type="button"
              disabled={activeCategoryIndex <= 0}
              onClick={() =>
                handleCategoryChange(GUIDED_TOUR_CATEGORIES[activeCategoryIndex - 1].id)
              }
              className="min-h-[40px] px-4 rounded-xl border border-[#27272F] bg-[#18181B] hover:border-[#D94A56] text-xs font-medium text-[#E4E4EC] flex items-center gap-1.5 disabled:opacity-35 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D94A56]"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Previous Category</span>
            </button>

            {activeCategoryIndex < GUIDED_TOUR_CATEGORIES.length - 1 ? (
              <button
                type="button"
                onClick={() =>
                  handleCategoryChange(GUIDED_TOUR_CATEGORIES[activeCategoryIndex + 1].id)
                }
                className="min-h-[40px] px-4 rounded-xl border border-[#27272F] bg-[#18181B] hover:border-[#D94A56] text-xs font-medium text-white flex items-center gap-1.5 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D94A56]"
              >
                <span>Next Category</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSynthesize}
                disabled={progress.categoriesWithAnswers < 1 || isSynthesizing}
                className="min-h-[40px] px-5 rounded-xl bg-[#D94A56] hover:bg-[#e15b67] text-xs font-semibold text-white flex items-center gap-2 disabled:opacity-40 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4A3AA]"
              >
                <Sparkles className="w-4 h-4" />
                <span>Synthesize Full Soul ({progress.answeredCount})</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
