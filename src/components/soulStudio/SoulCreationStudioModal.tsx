import React, { Suspense, lazy, useMemo, useState } from 'react';
import {
  ArrowRight,
  Compass,
  Flame,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { JournalEntry, MemoryItem, Soul } from '../../types/soul';
import {
  clearTourDraft,
  computeTourProgress,
  createEmptySoulDraft,
  loadTourDraft,
  normalizeSoulDraft,
  type SoulDraft,
} from '../../utils/soulCreationEngine';
import { DarkSuspenseFallback } from '../DarkSuspenseFallback';
import { HelpTip } from '../HelpTip';

const GuidedSoulTour = lazy(() =>
  import('./GuidedSoulTour').then((m) => ({ default: m.GuidedSoulTour }))
);
const ManualSoulEditor = lazy(() =>
  import('./ManualSoulEditor').then((m) => ({ default: m.ManualSoulEditor }))
);
const PromptSoulForge = lazy(() =>
  import('./PromptSoulForge').then((m) => ({ default: m.PromptSoulForge }))
);

type StudioMode = 'selector' | 'manual' | 'forge' | 'tour';

export interface SoulCreationStudioModalProps {
  initialSoul: Soul | null;
  journals: JournalEntry[];
  memories: MemoryItem[];
  onSave: (soul: Omit<Soul, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) => void;
  onDelete?: (soulId: string) => void;
  onInspectRawContext?: (draftSoul: Soul) => void;
  onClose: () => void;
}

export const SoulCreationStudioModal: React.FC<SoulCreationStudioModalProps> = ({
  initialSoul,
  journals,
  memories,
  onSave,
  onDelete,
  onInspectRawContext,
  onClose,
}) => {
  const isEditingExisting = Boolean(initialSoul);
  const [mode, setMode] = useState<StudioMode>(isEditingExisting ? 'manual' : 'selector');
  const [manualDraft, setManualDraft] = useState<SoulDraft>(() =>
    initialSoul ? normalizeSoulDraft({ ...initialSoul }) : createEmptySoulDraft()
  );
  const [handoffBanner, setHandoffBanner] = useState<string | null>(null);
  const [shouldClearTourOnSave, setShouldClearTourOnSave] = useState(false);

  const savedTourSummary = useMemo(() => {
    const draft = loadTourDraft();
    return computeTourProgress(draft.answers, draft.skippedIds);
  }, [mode]);

  const handleOpenManualFromScratch = () => {
    setManualDraft(createEmptySoulDraft());
    setHandoffBanner(null);
    setShouldClearTourOnSave(false);
    setMode('manual');
  };

  const handleHandoffToManual = (
    draft: SoulDraft,
    banner: string,
    fromTour = false
  ) => {
    setManualDraft(draft);
    setHandoffBanner(banner);
    setShouldClearTourOnSave(fromTour);
    setMode('manual');
  };

  const handleFinalSave = (savedDraft: SoulDraft) => {
    if (shouldClearTourOnSave) {
      clearTourDraft();
    }
    onSave(savedDraft);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isEditingExisting ? `Edit ${initialSoul?.name}` : 'Soul Creation Studio'}
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-6xl h-[96dvh] sm:h-[90dvh] rounded-t-3xl sm:rounded-3xl bg-[#09090B] border border-[#27272F] flex flex-col overflow-hidden shadow-2xl text-[#F4F4F5]">
        {mode === 'selector' && (
          <div className="flex-1 flex flex-col min-h-0">
            {/* Entry Header */}
            <div className="px-5 sm:px-8 py-4 sm:py-5 border-b border-[#27272F] bg-[#111114] flex items-center justify-between gap-4 shrink-0">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="font-display text-xl sm:text-2xl font-semibold text-white truncate">
                    Soul Creation Studio
                  </h2>
                  <HelpTip
                    title="3-Mode Creation Studio"
                    body="Choose how you want to craft this Soul. Creations from Prompt Forge and the Guided Tour open in Manual Studio for full editing before saving."
                  />
                </div>
                <p className="text-xs sm:text-sm text-[#A1A1AA] mt-0.5">
                  Choose a creation pathway — zero templates or fake data, every field shaped to live in memory.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Soul Creation Studio"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-[#27272F] text-[#A1A1AA] hover:text-white shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* 3 Pathway Cards */}
            <div className="flex-1 overflow-y-auto p-5 sm:p-8 flex flex-col">
              <div className="my-auto grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5 max-w-5xl mx-auto w-full">
                {/* Mode 1: Manual Studio */}
                <div className="group relative rounded-2xl border border-[#27272F] bg-[#18181B] hover:border-[#D94A56] transition-all">
                  <div className="absolute top-5 right-5 z-10 flex items-center gap-2">
                    <HelpTip
                      title="Manual Studio"
                      body="Direct authoring across all 5 studio sections: Identity, Psychology & Vices, Text Cadence & Raw System Prompt, 2.5D Portrait & Live Voice, and Autonomy & Permissions."
                    />
                    <span className="font-mono text-[11px] text-[#71717A]">MODE 01</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleOpenManualFromScratch}
                    aria-label="Open Manual Studio"
                    className="w-full h-full text-left p-5 sm:p-6 flex flex-col justify-between gap-6"
                  >
                    <div className="space-y-3">
                      <div className="h-10 w-10 rounded-xl border border-[#27272F] bg-[#09090B] flex items-center justify-center text-[#D94A56]">
                        <SlidersHorizontal className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="font-display text-lg font-semibold text-white group-hover:text-[#F4A3AA] transition-colors">
                          Manual Studio
                        </h3>
                        <p className="text-xs text-[#A1A1AA] mt-1.5 leading-relaxed">
                          Total, direct control over every psychological, behavioral, vocal, visual, and technical layer from scratch.
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-xs font-semibold text-white pt-3 border-t border-[#27272F]">
                      <span>Open 5-Section Builder</span>
                      <ArrowRight className="w-4 h-4 text-[#D94A56] group-hover:translate-x-0.5 transition-transform" />
                    </div>
                  </button>
                </div>

                {/* Mode 2: Prompt-to-Soul Forge */}
                <div className="group relative rounded-2xl border border-[#27272F] bg-[#18181B] hover:border-[#D94A56] transition-all">
                  <div className="absolute top-5 right-5 z-10 flex items-center gap-2">
                    <HelpTip
                      title="Prompt-to-Soul Forge"
                      body="Describe any dynamic or pick one of 6 deeply written archetype prompts, tune realism depth, and expand into a full editable Soul."
                    />
                    <span className="font-mono text-[11px] text-[#71717A]">MODE 02</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMode('forge')}
                    aria-label="Open Prompt-to-Soul Forge"
                    className="w-full h-full text-left p-5 sm:p-6 flex flex-col justify-between gap-6"
                  >
                    <div className="space-y-3">
                      <div className="h-10 w-10 rounded-xl border border-[#27272F] bg-[#09090B] flex items-center justify-center text-[#D94A56]">
                        <Flame className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="font-display text-lg font-semibold text-white group-hover:text-[#F4A3AA] transition-colors">
                          Prompt-to-Soul Forge
                        </h3>
                        <p className="text-xs text-[#A1A1AA] mt-1.5 leading-relaxed">
                          Describe any concept or choose from 6 curated multi-paragraph starter archetypes and forge a complete, layered Soul.
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-xs font-semibold text-white pt-3 border-t border-[#27272F]">
                      <span>Enter Concept Forge</span>
                      <ArrowRight className="w-4 h-4 text-[#D94A56] group-hover:translate-x-0.5 transition-transform" />
                    </div>
                  </button>
                </div>

                {/* Mode 3: Deep Holistic Guided Tour */}
                <div className="group relative rounded-2xl border border-[#27272F] bg-[#18181B] hover:border-[#D94A56] transition-all">
                  <div className="absolute top-5 right-5 z-10 flex items-center gap-2">
                    <HelpTip
                      title="41-Question Psychological Tour"
                      body="Walk through 8 categories covering roots, astrology, attachment, triggers, vices, loves, pet peeves, and cadence—with auto-saved progress."
                    />
                    <span className="font-mono text-[11px] text-[#71717A]">MODE 03</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMode('tour')}
                    aria-label="Open Deep Holistic Guided Tour"
                    className="w-full h-full text-left p-5 sm:p-6 flex flex-col justify-between gap-6"
                  >
                    <div className="space-y-3">
                      <div className="h-10 w-10 rounded-xl border border-[#27272F] bg-[#09090B] flex items-center justify-center text-[#D94A56]">
                        <Compass className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="font-display text-lg font-semibold text-white group-hover:text-[#F4A3AA] transition-colors">
                          Deep Holistic Guided Tour
                        </h3>
                        <p className="text-xs text-[#A1A1AA] mt-1.5 leading-relaxed">
                          An exhaustive 8-category, 41-question interview capturing cosmic wiring, vices, boundaries, loves, hates, and texting rhythm.
                        </p>
                        {savedTourSummary.answeredCount > 0 && (
                          <p className="text-[11px] font-mono tabular-nums text-emerald-400 mt-2">
                            Resume saved draft · {savedTourSummary.answeredCount}/{savedTourSummary.totalQuestions} answered
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-xs font-semibold text-white pt-3 border-t border-[#27272F]">
                      <span>
                        {savedTourSummary.answeredCount > 0
                          ? 'Resume Guided Tour'
                          : 'Start 41-Question Tour'}
                      </span>
                      <ArrowRight className="w-4 h-4 text-[#D94A56] group-hover:translate-x-0.5 transition-transform" />
                    </div>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {mode === 'manual' && (
          <Suspense fallback={<DarkSuspenseFallback variant="panel" label="Loading Soul Editor…" />}>
            <ManualSoulEditor
              draft={manualDraft}
              isEditingExisting={isEditingExisting}
              existingSoul={initialSoul}
              sourceBanner={handoffBanner}
              journals={journals}
              memories={memories}
              onSave={handleFinalSave}
              onDelete={onDelete}
              onInspectRawContext={onInspectRawContext}
              onBackToModes={!isEditingExisting ? () => setMode('selector') : undefined}
              onCancel={onClose}
            />
          </Suspense>
        )}

        {mode === 'forge' && (
          <Suspense fallback={<DarkSuspenseFallback variant="panel" label="Loading Prompt Forge…" />}>
            <PromptSoulForge
              onForged={(draft, banner) => handleHandoffToManual(draft, banner, false)}
              onBackToModes={() => setMode('selector')}
              onCancel={onClose}
            />
          </Suspense>
        )}

        {mode === 'tour' && (
          <Suspense fallback={<DarkSuspenseFallback variant="panel" label="Loading 41-Question Tour…" />}>
            <GuidedSoulTour
              onSynthesized={(draft, banner) => handleHandoffToManual(draft, banner, true)}
              onBackToModes={() => setMode('selector')}
              onCancel={onClose}
            />
          </Suspense>
        )}
      </div>
    </div>
  );
};
