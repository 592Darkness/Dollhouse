import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AudioWaveform,
  Check,
  Compass,
  Loader2,
  Mic,
  Play,
  RotateCcw,
  Search,
  Sparkles,
  Square,
  Volume2,
  Zap,
} from 'lucide-react';
import {
  GEMINI_VOICES,
  VIBE_FILTERS,
  VOCAL_DELIVERY_PRESETS,
  filterVoicesByVibe,
  getVoiceMeta,
  isCoreLiveVoice,
  type VoiceName,
  type VoiceVibeFilter,
} from '../../constants/geminiVoices';
import { useVoiceAudition } from '../../hooks/useVoiceAudition';
import { HelpTip } from '../HelpTip';

export interface VoiceAuditionSelectorProps {
  selectedVoice: VoiceName;
  onSelectVoice: (voice: VoiceName) => void;
  vocalDelivery: string;
  onChangeVocalDelivery: (delivery: string) => void;
  spokenLanguage?: string;
  onChangeSpokenLanguage?: (lang: string) => void;
  compact?: boolean;
}

export const VoiceAuditionSelector: React.FC<VoiceAuditionSelectorProps> = ({
  selectedVoice,
  onSelectVoice,
  vocalDelivery,
  onChangeVocalDelivery,
  spokenLanguage = 'en-US',
  onChangeSpokenLanguage,
  compact = false,
}) => {
  const [activeFilter, setActiveFilter] = useState<VoiceVibeFilter>('All (30)');
  const [searchQuery, setSearchQuery] = useState('');
  const [customTestLine, setCustomTestLine] = useState('');

  const { isPlaying, isLoading, toggleVoice, stop, auditionError } = useVoiceAudition();

  const filteredVoices = useMemo(() => {
    return filterVoicesByVibe(activeFilter, searchQuery);
  }, [activeFilter, searchQuery]);

  const activeMeta = useMemo(() => {
    return getVoiceMeta(selectedVoice);
  }, [selectedVoice]);

  const handleQuickChipClick = (label: string) => {
    if (vocalDelivery.includes(label)) {
      // Toggle off or clear
      const cleaned = vocalDelivery
        .replace(new RegExp(`\\b${label}\\b[,.]?\\s*`, 'gi'), '')
        .trim();
      onChangeVocalDelivery(cleaned);
    } else {
      // Set or append
      const updated = vocalDelivery.trim() ? `${label}. ${vocalDelivery.trim()}` : label;
      onChangeVocalDelivery(updated);
    }
  };

  const handlePreviewSelectedWithDirection = () => {
    toggleVoice(selectedVoice, {
      text: customTestLine.trim() || activeMeta.sampleLine,
      vocalDelivery,
    });
  };

  return (
    <div className="space-y-4">
      {/* Top Banner / Title */}
      <div className="rounded-2xl border border-[#27272F] bg-[#141418] p-4 sm:p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-[#D94A56]/15 text-[#D94A56] flex items-center justify-center shrink-0">
              <Volume2 className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-white">
                  Gemini HD Voice Catalog (30 Official Prebuilt Voices)
                </h3>
                <HelpTip
                  title="30 Official Gemini HD Voices"
                  body="Unlock all 30 prebuilt Gemini voices across 5 distinct vibes. 1-click preview calls real-time Gemini TTS, and Gemini Live automatically protects extended voices with core Live twin fallbacks."
                />
              </div>
              <p className="text-xs text-[#A1A1AA]">
                Current Voice: <span className="text-white font-semibold">{activeMeta.name}</span> ({activeMeta.tone}) · Live Twin: <span className="text-[#F4A3AA]">{activeMeta.coreFallback}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onChangeSpokenLanguage && (
              <div className="flex items-center gap-1.5">
                <label htmlFor="voice-lang-select" className="text-[11px] text-[#71717A] whitespace-nowrap">
                  Language:
                </label>
                <select
                  id="voice-lang-select"
                  value={spokenLanguage}
                  onChange={(e) => onChangeSpokenLanguage(e.target.value)}
                  className="rounded-lg border border-[#27272F] bg-[#09090B] px-2.5 py-1 text-xs text-[#F4F4F5] focus:border-[#D94A56] focus:outline-none"
                >
                  <option value="en-US">English (US)</option>
                  <option value="es-ES">Spanish</option>
                  <option value="fr-FR">French</option>
                  <option value="ja-JP">Japanese</option>
                  <option value="ko-KR">Korean</option>
                  <option value="de-DE">German</option>
                </select>
              </div>
            )}
          </div>
        </div>

        {auditionError && (
          <div
            role="alert"
            className="rounded-xl border border-red-500/35 bg-red-500/10 px-3.5 py-2 text-xs text-red-300 flex items-center justify-between gap-2"
          >
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
              <span className="truncate">{auditionError}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handlePreviewSelectedWithDirection}
                className="text-[11px] text-red-100 hover:text-white bg-red-500/20 hover:bg-red-500/30 px-2 py-0.5 rounded flex items-center gap-1 font-medium transition-colors"
              >
                <RotateCcw className="w-2.5 h-2.5" />
                Retry
              </button>
              <button
                type="button"
                onClick={stop}
                className="text-[11px] underline text-red-200 hover:text-white"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* Filter Chips by Vibe */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          {VIBE_FILTERS.map((filter) => {
            const isSelected = activeFilter === filter;
            return (
              <button
                key={filter}
                type="button"
                onClick={() => setActiveFilter(filter)}
                className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-all ${
                  isSelected
                    ? 'bg-[#D94A56] text-white shadow-sm shadow-[#D94A56]/30'
                    : 'border border-[#27272F] bg-[#09090B] text-[#A1A1AA] hover:text-white hover:border-[#3F3F46]'
                }`}
              >
                {filter}
              </button>
            );
          })}

          <div className="relative ml-auto w-full sm:w-48 mt-1 sm:mt-0">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[#71717A]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search 30 voices..."
              className="w-full pl-8 pr-3 py-1 rounded-xl border border-[#27272F] bg-[#09090B] text-xs text-white placeholder-[#71717A] focus:border-[#D94A56] focus:outline-none"
            />
          </div>
        </div>

        {/* 30-Voice Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-[380px] overflow-y-auto pr-1 pt-1">
          {filteredVoices.map((v) => {
            const isSelected = selectedVoice === v.id;
            const playing = isPlaying(v.id);
            const loading = isLoading(v.id);
            const isCore = isCoreLiveVoice(v.id);

            return (
              <div
                key={v.id}
                className={`group relative rounded-xl border p-3 flex flex-col justify-between gap-2.5 transition-all ${
                  isSelected
                    ? 'border-[#D94A56] bg-[#D94A56]/12 shadow-sm shadow-[#D94A56]/20'
                    : 'border-[#27272F] bg-[#09090B] hover:border-[#3F3F46]'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectVoice(v.id as VoiceName)}
                      className="text-left flex-1"
                    >
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-sm font-semibold text-white group-hover:text-[#F4A3AA] transition-colors">
                          {v.name}
                        </span>
                        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-md bg-[#27272F] text-[#D4D4D8]">
                          {v.tone}
                        </span>
                        {isSelected && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#D94A56] bg-[#D94A56]/20 px-1.5 py-0.5 rounded-md">
                            <Check className="w-2.5 h-2.5" />
                            Selected
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#A1A1AA] mt-1 leading-relaxed line-clamp-2">
                        {v.tagline}
                      </p>
                    </button>

                    {/* 1-Click Live Voice Preview Button */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleVoice(v.id, { vocalDelivery });
                      }}
                      disabled={loading}
                      aria-label={
                        playing
                          ? `Stop ${v.name} voice preview`
                          : loading
                          ? `Synthesizing ${v.name} preview`
                          : `Preview ${v.name} voice`
                      }
                      className={`min-h-[34px] px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-all shrink-0 ${
                        playing
                          ? 'border-[#D94A56] bg-[#D94A56] text-white animate-pulse'
                          : loading
                          ? 'border-[#3F3F46] bg-[#18181B] text-amber-300'
                          : 'border-[#27272F] bg-[#18181B] text-[#E4E4EC] hover:border-[#D94A56] hover:text-white'
                      }`}
                    >
                      {loading ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />
                          <span className="text-[11px]">TTS...</span>
                        </>
                      ) : playing ? (
                        <>
                          <Square className="w-3 h-3 fill-current" />
                          <span className="text-[11px]">Stop</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-3 h-3 fill-current text-[#D94A56]" />
                          <span className="text-[11px]">Preview</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Bottom Card Footer: Live Twin and Sample Quote */}
                <div className="pt-2 border-t border-[#27272F]/60 flex items-center justify-between text-[10px] text-[#71717A] gap-2">
                  <span className="truncate italic">
                    "{v.sampleLine}"
                  </span>
                  <span className="shrink-0 font-mono text-[9px] px-1.5 py-0.5 rounded bg-[#18181B] border border-[#27272F]">
                    {isCore ? 'Live Native' : `Twin: ${v.coreFallback}`}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Per-Soul Vocal Delivery & Cadence Direction Field */}
      <div className="rounded-2xl border border-[#27272F] bg-[#18181B] p-4 sm:p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Mic className="w-4 h-4 text-[#D94A56]" />
            <h4 className="text-sm font-semibold text-white">
              Vocal Style, Delivery &amp; Pacing Direction
            </h4>
          </div>
          <HelpTip
            title="Vocal Style & Pacing Direction"
            body="Injected into Gemini Live systemInstruction and Gemini TTS generation so voice delivery matches your Soul's emotional temperature, breath support, and conversational rhythm."
          />
        </div>

        <p className="text-xs text-[#A1A1AA] leading-relaxed">
          Guide how your Soul speaks—inflection, breathiness, pause timing, and emotional temperature. Tap a preset chip to quickly configure delivery style:
        </p>

        {/* Quick Chips */}
        <div className="flex flex-wrap gap-2">
          {VOCAL_DELIVERY_PRESETS.map((chip) => {
            const isChipActive = vocalDelivery.toLowerCase().includes(chip.label.toLowerCase());
            return (
              <button
                key={chip.label}
                type="button"
                onClick={() => handleQuickChipClick(chip.label)}
                title={chip.description}
                className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors flex items-center gap-1.5 ${
                  isChipActive
                    ? 'border-[#D94A56] bg-[#D94A56]/20 text-white'
                    : 'border-[#27272F] bg-[#09090B] text-[#D4D4D8] hover:border-[#3F3F46] hover:text-white'
                }`}
              >
                {isChipActive && <Check className="w-3 h-3 text-[#D94A56]" />}
                <span>{chip.label}</span>
              </button>
            );
          })}
        </div>

        {/* Vocal Delivery Input */}
        <div>
          <label htmlFor="vocal-delivery-input" className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
            Custom Vocal Delivery Instruction (Stored on Soul &amp; injected into Live/TTS calls)
          </label>
          <input
            id="vocal-delivery-input"
            type="text"
            value={vocalDelivery}
            onChange={(e) => onChangeVocalDelivery(e.target.value)}
            placeholder="e.g. Soft, late-night raspy whisper, deliberate pauses between sentences, dry intellectual humor..."
            className="w-full min-h-[42px] rounded-xl border border-[#27272F] bg-[#09090B] px-3.5 text-xs text-[#F4F4F5] placeholder-[#71717A] focus:border-[#D94A56] focus:outline-none"
          />
        </div>

        {/* Optional Custom Test Phrase Audition Bar */}
        <div className="rounded-xl border border-[#27272F] bg-[#09090B] p-3 flex flex-col sm:flex-row items-center gap-2.5">
          <input
            type="text"
            value={customTestLine}
            onChange={(e) => setCustomTestLine(e.target.value)}
            placeholder={`Custom audition line (defaults to: "${activeMeta.sampleLine}")`}
            className="flex-1 w-full min-h-[36px] rounded-lg border border-[#27272F] bg-[#18181B] px-3 text-xs text-white placeholder-[#71717A] focus:border-[#D94A56] focus:outline-none"
          />
          <button
            type="button"
            onClick={handlePreviewSelectedWithDirection}
            disabled={isLoading(selectedVoice)}
            className="w-full sm:w-auto min-h-[36px] px-4 rounded-lg bg-[#D94A56] hover:bg-[#E05B67] text-xs font-semibold text-white flex items-center justify-center gap-2 whitespace-nowrap transition-colors"
          >
            {isLoading(selectedVoice) ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Generating Preview...</span>
              </>
            ) : isPlaying(selectedVoice) ? (
              <>
                <Square className="w-3 h-3 fill-current" />
                <span>Stop Preview</span>
              </>
            ) : (
              <>
                <Volume2 className="w-3.5 h-3.5" />
                <span>Audition {activeMeta.name}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
