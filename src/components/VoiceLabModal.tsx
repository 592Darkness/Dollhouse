import React, { useEffect, useRef, useState } from 'react';
import { AudioLines, Loader2, Mic, Play, Sparkles, Upload, Volume2, X } from 'lucide-react';
import type { Soul, VoiceName } from '../types/soul';
import { analyzeVoiceCloneSample, synthesizeSoulVoice } from '../services/geminiClient';
import { HelpTip } from './HelpTip';

interface VoiceLabModalProps {
  open: boolean;
  souls: Soul[];
  activeSoul: Soul | null;
  onUpdateSoulPatch: (soulId: string, patch: Partial<Soul>) => void;
  onClose: () => void;
}

const VOICES: Array<{ id: VoiceName; tone: string }> = [
  { id: 'Kore', tone: 'Warm & expressive' },
  { id: 'Zephyr', tone: 'Bright & breezy' },
  { id: 'Puck', tone: 'Lively & crisp' },
  { id: 'Charon', tone: 'Deep & grounded' },
  { id: 'Fenrir', tone: 'Steady & rich' },
];

export const VoiceLabModal: React.FC<VoiceLabModalProps> = ({
  open,
  souls,
  activeSoul,
  onUpdateSoulPatch,
  onClose,
}) => {
  const [selectedSoulId, setSelectedSoulId] = useState(activeSoul?.id || '');
  const targetSoul = souls.find((s) => s.id === selectedSoulId) || activeSoul || souls[0] || null;

  const [sampleText, setSampleText] = useState(
    `Hey, just leaving you a quick voice note—how's your day holding up so far?`
  );
  const [sampleNotes, setSampleNotes] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isSynthesizing, setIsSynthesizing] = useState(false);
  const [previewAudioUrl, setPreviewAudioUrl] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (activeSoul && !selectedSoulId) {
      setSelectedSoulId(activeSoul.id);
    }
  }, [activeSoul, selectedSoulId]);

  if (!open) return null;

  const handleSampleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !targetSoul) return;
    setIsAnalyzing(true);
    setStatusMsg(null);
    try {
      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      let bin = '';
      for (let i = 0; i < bytes.byteLength; i++) bin += String.fromCharCode(bytes[i]);
      const analyzed = await analyzeVoiceCloneSample({
        audioBase64: btoa(bin),
        mimeType: file.type || 'audio/webm',
        sampleNotes,
      });
      onUpdateSoulPatch(targetSoul.id, {
        voiceName: analyzed.voiceName,
        voiceStyle: analyzed.voiceStyle,
        clonedVoiceProfile: analyzed.clonedVoiceProfile,
      });
      setStatusMsg(`Cloned vocal profile applied from "${file.name}".`);
    } catch (err) {
      setStatusMsg((err as Error).message);
    } finally {
      setIsAnalyzing(false);
      e.target.value = '';
    }
  };

  const handlePreviewVoice = async () => {
    if (!sampleText.trim() || !targetSoul) return;
    setIsSynthesizing(true);
    setStatusMsg(null);
    try {
      const url = await synthesizeSoulVoice({
        text: sampleText,
        voiceName: targetSoul.voiceName,
        voiceStyle: targetSoul.voiceStyle,
        emotive: true,
        clonedVoiceProfile: targetSoul.clonedVoiceProfile,
      });
      setPreviewAudioUrl(url);
      const audio = new Audio(url);
      await audio.play().catch(() => {});
    } catch (err) {
      setStatusMsg((err as Error).message);
    } finally {
      setIsSynthesizing(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Global Voice Lab"
      className="fixed inset-0 z-50 bg-black/75 flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-xl max-h-[90dvh] rounded-t-3xl sm:rounded-2xl border border-[#272730] bg-[#16161B] text-[#F2F2F5] flex flex-col overflow-hidden shadow-2xl">
        <div className="px-5 py-4 border-b border-[#272730] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-[#D94A56]/15 text-[#D94A56] flex items-center justify-center">
              <AudioLines className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold flex items-center gap-1.5">
                <span>Voice Lab & Cloning</span>
                <HelpTip
                  title="Voice Design & Cloning"
                  body="Pair a Gemini base voice with custom pacing notes or an uploaded voice sample. Used for emotive voice notes and Live calls."
                />
              </h2>
              <p className="text-xs text-[#9898A6]">
                Design voices from text descriptions or clone from reference audio
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Voice Lab"
            className="p-2 rounded-xl text-[#9898A6] hover:text-[#F2F2F5]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          {!targetSoul ? (
            <div className="rounded-xl border border-dashed border-[#272730] p-6 text-center text-[#9898A6]">
              Create a Soul first to customize its voice design and cloning profile.
            </div>
          ) : (
            <>
              <div>
                <label htmlFor="voicelab-soul" className="block font-medium text-[#9898A6] mb-1">
                  Target Soul
                </label>
                <select
                  id="voicelab-soul"
                  value={targetSoul.id}
                  onChange={(e) => setSelectedSoulId(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-[#272730] bg-[#0E0E11] px-3 text-xs text-[#F2F2F5]"
                >
                  {souls.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.voiceName})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                {VOICES.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => onUpdateSoulPatch(targetSoul.id, { voiceName: v.id })}
                    className={`p-2.5 rounded-xl border text-left transition-colors ${
                      targetSoul.voiceName === v.id
                        ? 'border-[#D94A56] bg-[#D94A56]/15 text-[#F2F2F5]'
                        : 'border-[#272730] bg-[#0E0E11] text-[#9898A6] hover:text-[#F2F2F5]'
                    }`}
                  >
                    <div className="font-semibold">{v.id}</div>
                    <div className="text-[10px] opacity-80 truncate">{v.tone}</div>
                  </button>
                ))}
              </div>

              <div>
                <label htmlFor="voicelab-style" className="block font-medium text-[#9898A6] mb-1">
                  Text-to-Voice Design Description
                </label>
                <input
                  id="voicelab-style"
                  type="text"
                  value={targetSoul.voiceStyle}
                  onChange={(e) => onUpdateSoulPatch(targetSoul.id, { voiceStyle: e.target.value })}
                  placeholder="e.g. Warm slightly husky evening voice with playful inflection"
                  className="w-full min-h-[40px] rounded-xl border border-[#272730] bg-[#0E0E11] px-3 text-xs text-[#F2F2F5]"
                />
              </div>

              <div>
                <label htmlFor="voicelab-lang" className="block font-medium text-[#9898A6] mb-1">
                  Primary Call Language
                </label>
                <input
                  id="voicelab-lang"
                  type="text"
                  value={targetSoul.voiceLanguage}
                  onChange={(e) => onUpdateSoulPatch(targetSoul.id, { voiceLanguage: e.target.value })}
                  placeholder="en-US, es-ES, ja-JP, fr-FR..."
                  className="w-full min-h-[40px] rounded-xl border border-[#272730] bg-[#0E0E11] px-3 text-xs text-[#F2F2F5]"
                />
              </div>

              <div className="rounded-xl border border-[#272730] bg-[#0E0E11] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold flex items-center gap-1.5">
                    <Mic className="w-3.5 h-3.5 text-[#D94A56]" />
                    Voice Cloning Reference
                  </span>
                  {targetSoul.clonedVoiceProfile && (
                    <button
                      type="button"
                      onClick={() => onUpdateSoulPatch(targetSoul.id, { clonedVoiceProfile: '' })}
                      className="text-[11px] text-[#9898A6] hover:text-[#D94A56]"
                    >
                      Clear Clone
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  value={sampleNotes}
                  onChange={(e) => setSampleNotes(e.target.value)}
                  placeholder="Optional notes on cadence or accent..."
                  className="w-full min-h-[36px] rounded-lg border border-[#272730] bg-[#16161B] px-2.5 text-xs"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    disabled={isAnalyzing}
                    className="min-h-[38px] px-3 rounded-xl border border-[#272730] bg-[#1C1C22] hover:border-[#D94A56] font-semibold flex items-center gap-1.5"
                  >
                    {isAnalyzing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                    {isAnalyzing ? 'Analyzing Sample...' : 'Upload Audio Sample'}
                  </button>
                  <input
                    ref={fileRef}
                    type="file"
                    accept="audio/*"
                    onChange={handleSampleUpload}
                    className="hidden"
                  />
                </div>
                {targetSoul.clonedVoiceProfile && (
                  <p className="text-[11px] text-[#C8C8D4] bg-[#16161B] rounded-lg p-2 border border-[#272730]">
                    {targetSoul.clonedVoiceProfile}
                  </p>
                )}
              </div>

              <div className="rounded-xl border border-[#272730] bg-[#0E0E11] p-3.5 space-y-2.5">
                <div className="font-semibold flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#D94A56]" />
                  Emotive Voice Preview
                </div>
                <textarea
                  rows={2}
                  value={sampleText}
                  onChange={(e) => setSampleText(e.target.value)}
                  className="w-full rounded-lg border border-[#272730] bg-[#16161B] p-2.5 text-xs"
                />
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={handlePreviewVoice}
                    disabled={isSynthesizing}
                    className="min-h-[38px] px-4 rounded-xl bg-[#D94A56] text-white font-semibold flex items-center gap-1.5 disabled:opacity-50"
                  >
                    {isSynthesizing ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Play className="w-3.5 h-3.5" />
                    )}
                    {isSynthesizing ? 'Synthesizing...' : 'Generate & Play'}
                  </button>
                  {previewAudioUrl && (
                    <audio controls src={previewAudioUrl} className="h-8 flex-1 max-w-[240px]" />
                  )}
                </div>
              </div>
            </>
          )}

          {statusMsg && (
            <div className="rounded-xl border border-[#D94A56]/35 bg-[#D94A56]/10 px-3 py-2 text-[#F2F2F5] flex items-center gap-2">
              <Volume2 className="w-3.5 h-3.5 text-[#D94A56] shrink-0" />
              <span>{statusMsg}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
