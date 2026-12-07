import React, { useEffect, useRef, useState } from 'react';
import {
  Clock,
  Download,
  Hand,
  Lock,
  Mic,
  Palette,
  Sparkles,
  Trash2,
  Unlock,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import {
  DEFAULT_SOUL_PERMISSIONS,
  type AccessoryPreset,
  type ExpressionState,
  type JournalEntry,
  type MemoryItem,
  type OutfitPreset,
  type RoomPreset,
  type Soul,
  type SoulTrait,
  type VoiceName,
} from '../types/soul';
import { SOUL_STARTER_TEMPLATES, buildSoulFromTemplate } from '../data/starterTemplates';
import {
  analyzeVoiceCloneSample,
  assistSoulArchitect,
  synthesizeSoulVoice,
  type RetryStatusInfo,
} from '../services/geminiClient';
import { exportSoulCard, renderExportPngBlob } from '../utils/cardFormat';
import { BUILTIN_VRM_PRESETS } from '../utils/vrmAvatarHelpers';
import { ConfirmModal } from './ConfirmModal';
import { HelpTip } from './HelpTip';
import { PermissionsMatrixPanel } from './PermissionsMatrixPanel';
import { SoulAvatar } from './SoulAvatar';
import { ThreeAvatarScene, type ThreeAvatarHandle, type VrmStatusInfo } from './ThreeAvatarScene';

interface SoulEditorModalProps {
  initialSoul: Soul | null;
  journals: JournalEntry[];
  memories: MemoryItem[];
  onSave: (soul: Omit<Soul, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) => void;
  onDelete?: (soulId: string) => void;
  onInspectRawContext?: (draftSoul: Soul) => void;
  onClose: () => void;
}

type EditorTab = 'identity' | 'backstory' | 'studio3d' | 'voice' | 'proactive' | 'permissions';

const VOICES: Array<{ name: VoiceName; note: string }> = [
  { name: 'Kore', note: 'Warm, grounded alto' },
  { name: 'Zephyr', note: 'Soft, clear, serene' },
  { name: 'Puck', note: 'Crisp, expressive tenor' },
  { name: 'Charon', note: 'Resonant, calm baritone' },
  { name: 'Fenrir', note: 'Deep, intense timbre' },
];

const OUTFITS: Array<{ id: OutfitPreset; label: string }> = [
  { id: 'knit', label: 'Oatmeal Knit' },
  { id: 'blazer', label: 'Tailored Blazer' },
  { id: 'hoodie', label: 'Studio Hoodie' },
  { id: 'linen', label: 'Sage Linen' },
];

const ACCESSORIES: Array<{ id: AccessoryPreset; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'glasses', label: 'Glasses' },
  { id: 'headphones', label: 'Headphones' },
];

const ROOMS: Array<{ id: RoomPreset; label: string }> = [
  { id: 'studio', label: 'Sound Studio' },
  { id: 'cafe', label: 'Corner Cafe' },
  { id: 'conservatory', label: 'Conservatory' },
  { id: 'loft', label: 'Book Loft' },
];

function createBlankSoul(): Omit<Soul, 'id' | 'createdAt' | 'updatedAt'> {
  return buildSoulFromTemplate(SOUL_STARTER_TEMPLATES[0]);
}

export const SoulEditorModal: React.FC<SoulEditorModalProps> = ({
  initialSoul,
  journals,
  memories,
  onSave,
  onDelete,
  onInspectRawContext,
  onClose,
}) => {
  const [form, setForm] = useState<Omit<Soul, 'id' | 'createdAt' | 'updatedAt'>>(() =>
    initialSoul ? { ...initialSoul } : createBlankSoul()
  );
  const [tab, setTab] = useState<EditorTab>('identity');
  const [conceptPrompt, setConceptPrompt] = useState('');
  const [isAssisting, setIsAssisting] = useState(false);
  const [assistRetry, setAssistRetry] = useState<RetryStatusInfo | null>(null);
  const [isTestingVoice, setIsTestingVoice] = useState(false);
  const [isCloningVoice, setIsCloningVoice] = useState(false);
  const [cloneNotes, setCloneNotes] = useState('');
  const [traitInput, setTraitInput] = useState('');
  const [interestInput, setInterestInput] = useState('');
  const [vrmUrlInput, setVrmUrlInput] = useState(initialSoul?.avatarConfig.vrmUrl || '');
  const [vrmStatus, setVrmStatus] = useState<VrmStatusInfo>({ state: 'idle' });
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const vrmInputRef = useRef<HTMLInputElement | null>(null);
  const uploadedBlobRef = useRef<string | null>(null);
  const studioThreeRef = useRef<ThreeAvatarHandle | null>(null);
  const assistAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      assistAbortRef.current?.abort();
    };
  }, []);

  const handleVrmFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (uploadedBlobRef.current && uploadedBlobRef.current !== initialSoul?.avatarConfig.vrmUrl) {
      URL.revokeObjectURL(uploadedBlobRef.current);
    }
    const blobUrl = URL.createObjectURL(file);
    uploadedBlobRef.current = blobUrl;
    setVrmUrlInput(blobUrl);
    setForm((p) => ({
      ...p,
      avatarConfig: { ...p.avatarConfig, vrmUrl: blobUrl },
    }));
    e.target.value = '';
  };

  const handleArchitect = async () => {
    if (!conceptPrompt.trim()) return;
    assistAbortRef.current?.abort();
    const controller = new AbortController();
    assistAbortRef.current = controller;
    setIsAssisting(true);
    setAssistRetry(null);
    setErrorMsg(null);
    try {
      const generated = await assistSoulArchitect(conceptPrompt, {
        signal: controller.signal,
        onRetryStatus: (st) => setAssistRetry(st),
      });
      const nextTraits: SoulTrait[] = Array.isArray(generated.traits)
        ? generated.traits.slice(0, 6).map((t: unknown, i: number) => ({
            label: String(t),
            locked: i < 2,
          }))
        : form.traits;

      setForm((prev) => ({
        ...prev,
        name: generated.name || prev.name,
        tagline: generated.tagline || prev.tagline,
        pronouns: generated.pronouns || prev.pronouns,
        relationship: generated.relationship || prev.relationship,
        category: generated.category || prev.category,
        appearance: generated.appearance || prev.appearance,
        backstory: generated.backstory || prev.backstory,
        keyMemories: generated.keyMemories || prev.keyMemories,
        responseDirective: generated.responseDirective || prev.responseDirective,
        exampleMessage: generated.exampleMessage || prev.exampleMessage,
        greeting: generated.greeting || prev.greeting,
        traits: nextTraits,
        interests: Array.isArray(generated.interests)
          ? generated.interests.slice(0, 6)
          : prev.interests,
        voiceStyle: generated.voiceStyle || prev.voiceStyle,
      }));
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setErrorMsg((err as Error).message);
      }
    } finally {
      setAssistRetry(null);
      setIsAssisting(false);
      if (assistAbortRef.current === controller) {
        assistAbortRef.current = null;
      }
    }
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setForm((prev) => ({ ...prev, avatarUrl: reader.result as string }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleVoiceSampleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsCloningVoice(true);
    setErrorMsg(null);
    try {
      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      let bin = '';
      for (let i = 0; i < bytes.byteLength; i++) bin += String.fromCharCode(bytes[i]);
      const base64 = btoa(bin);
      const res = await analyzeVoiceCloneSample({
        audioBase64: base64,
        mimeType: file.type || 'audio/mp3',
        sampleNotes: cloneNotes,
      });
      setForm((prev) => ({
        ...prev,
        voiceName: res.voiceName,
        voiceStyle: res.voiceStyle,
        clonedVoiceProfile: res.clonedVoiceProfile,
      }));
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setIsCloningVoice(false);
      e.target.value = '';
    }
  };

  const handlePreviewVoice = async () => {
    setIsTestingVoice(true);
    setErrorMsg(null);
    try {
      const sample =
        form.exampleMessage ||
        form.greeting ||
        `Hey, it's ${form.name || 'your companion'}. Good to catch up today!`;
      const audioUrl = await synthesizeSoulVoice({
        text: sample,
        voiceName: form.voiceName,
        voiceStyle: form.voiceStyle,
        emotive: true,
        clonedVoiceProfile: form.clonedVoiceProfile,
      });
      const audio = new Audio(audioUrl);
      await audio.play();
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setIsTestingVoice(false);
    }
  };

  const handleExportCard = () => {
    if (!initialSoul) return;
    const card = exportSoulCard({ ...initialSoul, ...form }, journals, memories);
    const blob = new Blob([JSON.stringify(card, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(form.name || 'soul').toLowerCase().replace(/\s+/g, '_')}.soul.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportPngCard = async () => {
    if (!initialSoul) return;
    const blob = await renderExportPngBlob({ ...initialSoul, ...form }, journals, memories);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(form.name || 'soul').toLowerCase().replace(/\s+/g, '_')}.soul-card.png`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      setErrorMsg('Please give your Soul a name.');
      setTab('identity');
      return;
    }
    if (!form.backstory.trim()) {
      setErrorMsg('Add a short backstory so your Soul stays consistent.');
      setTab('backstory');
      return;
    }
    onSave({
      ...form,
      id: initialSoul?.id,
      name: form.name.trim(),
      greeting:
        form.greeting.trim() ||
        `Hey! It's ${form.name.trim()}—what are you up to today?`,
    });
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={initialSoul ? `Fine-tune ${initialSoul.name}` : 'Guided Soul Studio'}
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-3xl max-h-[93dvh] rounded-t-3xl sm:rounded-3xl bg-[#FAF8F5] dark:bg-[#16161B] border border-[#E6E1DA] dark:border-[#272730] flex flex-col overflow-hidden shadow-2xl">
        <div className="sm:hidden w-10 h-1.5 bg-[#D4CEC6] dark:bg-[#3A3532] rounded-full mx-auto mt-2.5" />

        {/* Header */}
        <div className="px-5 py-3.5 flex items-center justify-between border-b border-[#E6E1DA] dark:border-[#272730]">
          <div className="flex items-center gap-3 min-w-0">
            <SoulAvatar name={form.name || 'New Soul'} src={form.avatarUrl} size="sm" />
            <div className="min-w-0">
              <h2 className="font-display text-lg font-semibold truncate">
                {initialSoul ? `Fine-Tune ${initialSoul.name}` : 'Guided Soul Studio'}
              </h2>
              <p className="text-xs text-[#6B635B] dark:text-[#9898A6]">
                Templates · Locked Traits · 3D Wardrobe · Voice Design · Quiet Hours
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Soul studio"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl hover:bg-black/5 dark:hover:bg-white/5"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Guided Templates + AI Concept Auto-Builder */}
        <div className="px-5 py-3 bg-white/60 dark:bg-[#121217] border-b border-[#E6E1DA] dark:border-[#272730] space-y-2.5">
          {!initialSoul && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              <span className="text-[11px] font-semibold text-[#6B635B] dark:text-[#9898A6] shrink-0 mr-1">
                Starter Templates:
              </span>
              {SOUL_STARTER_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => setForm(buildSoulFromTemplate(tpl))}
                  className="px-2.5 py-1.5 rounded-xl border border-[#E6E1DA] dark:border-[#272730] bg-[#FAF8F5] dark:bg-[#1C1C22] text-[11px] font-medium whitespace-nowrap shrink-0 hover:border-[#D94A56]"
                >
                  {tpl.label}
                </button>
              ))}
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={conceptPrompt}
              onChange={(e) => setConceptPrompt(e.target.value)}
              placeholder="Auto-draft from idea: e.g. 'An upbeat barista friend studying marine biology'"
              aria-label="Concept prompt to auto-build Soul"
              className="flex-1 min-h-[40px] rounded-xl border border-[#E6E1DA] dark:border-[#272730] bg-[#FAF8F5] dark:bg-[#0E0E11] px-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#D94A56]"
            />
            <button
              type="button"
              onClick={handleArchitect}
              disabled={isAssisting || !conceptPrompt.trim()}
              className="min-h-[40px] px-4 rounded-xl bg-[#1A1715] dark:bg-[#F2F2F5] text-white dark:text-[#0E0E11] text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-40"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {assistRetry
                ? `Retrying (${assistRetry.attempt})…`
                : isAssisting
                  ? 'Drafting...'
                  : 'Auto-Draft'}
            </button>
            {isAssisting && (
              <button
                type="button"
                onClick={() => assistAbortRef.current?.abort()}
                className="min-h-[40px] px-3 rounded-xl border border-[#E6E1DA] dark:border-[#272730] text-xs font-medium shrink-0 hover:border-[#D94A56]"
              >
                Cancel
              </button>
            )}
          </div>
          {assistRetry && (
            <p className="text-[11px] text-amber-600 dark:text-amber-400">
              {assistRetry.reason} — retrying Auto-Draft (attempt {assistRetry.attempt})…
            </p>
          )}
        </div>

        {/* Editor Tabs */}
        <div className="px-5 pt-2 flex items-center gap-1 border-b border-[#E6E1DA] dark:border-[#272730] overflow-x-auto">
          {(
            [
              ['identity', 'Identity'],
              ['backstory', 'Backstory & Traits'],
              ['studio3d', '3D Avatar & Room'],
              ['voice', 'Voice & Card'],
              ['proactive', 'Proactive & Sleep'],
              ['permissions', 'Permissions & Context'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`px-3.5 py-2 text-xs font-semibold rounded-t-xl whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                tab === key
                  ? 'border-[#D94A56] text-[#D94A56]'
                  : 'border-transparent text-[#6B635B] dark:text-[#9898A6] hover:text-[#1A1715] dark:hover:text-[#F2F2F5]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
          {errorMsg && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-600 dark:text-red-300">
              {errorMsg}
            </div>
          )}

          {tab === 'identity' && (
            <div className="space-y-4">
              <div className="flex items-center gap-4">
                <SoulAvatar name={form.name || 'Soul'} src={form.avatarUrl} size="lg" />
                <div className="flex-1 space-y-2">
                  <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[#E6E1DA] dark:border-[#272730] bg-white dark:bg-[#1C1C22] text-xs font-medium cursor-pointer hover:border-[#D94A56]">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload Portrait</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleImageUpload}
                      className="hidden"
                    />
                  </label>
                  <input
                    type="url"
                    value={form.avatarUrl.startsWith('data:') ? '' : form.avatarUrl}
                    onChange={(e) => setForm((p) => ({ ...p, avatarUrl: e.target.value }))}
                    placeholder="Or paste portrait image URL"
                    aria-label="Portrait image URL"
                    className="w-full rounded-xl border border-[#E6E1DA] dark:border-[#272730] bg-white dark:bg-[#0E0E11] px-3 py-2 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="soul-name" className="block text-xs font-medium mb-1">
                    Soul Name *
                  </label>
                  <input
                    id="soul-name"
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder="e.g. Aria Vance"
                    className="w-full min-h-[42px] rounded-xl border border-[#E6E1DA] dark:border-[#272730] bg-white dark:bg-[#0E0E11] px-3 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="soul-tagline" className="block text-xs font-medium mb-1">
                    Role / Tagline
                  </label>
                  <input
                    id="soul-tagline"
                    type="text"
                    value={form.tagline}
                    onChange={(e) => setForm((p) => ({ ...p, tagline: e.target.value }))}
                    placeholder="e.g. Sound Designer · Studio Friend"
                    className="w-full min-h-[42px] rounded-xl border border-[#E6E1DA] dark:border-[#272730] bg-white dark:bg-[#0E0E11] px-3 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="soul-pronouns" className="block text-xs font-medium mb-1">
                    Pronouns
                  </label>
                  <input
                    id="soul-pronouns"
                    type="text"
                    value={form.pronouns}
                    onChange={(e) => setForm((p) => ({ ...p, pronouns: e.target.value }))}
                    className="w-full min-h-[42px] rounded-xl border border-[#E6E1DA] dark:border-[#272730] bg-white dark:bg-[#0E0E11] px-3 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="soul-relationship" className="block text-xs font-medium mb-1">
                    Relationship
                  </label>
                  <input
                    id="soul-relationship"
                    type="text"
                    value={form.relationship}
                    onChange={(e) => setForm((p) => ({ ...p, relationship: e.target.value }))}
                    className="w-full min-h-[42px] rounded-xl border border-[#E6E1DA] dark:border-[#272730] bg-white dark:bg-[#0E0E11] px-3 text-sm"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="soul-greeting" className="block text-xs font-medium mb-1">
                  First WhatsApp Greeting (Pure Texting, No Asterisks)
                </label>
                <textarea
                  id="soul-greeting"
                  rows={2}
                  value={form.greeting}
                  onChange={(e) => setForm((p) => ({ ...p, greeting: e.target.value }))}
                  placeholder="Hey! Just wrapped work—how's your day going?"
                  className="w-full rounded-xl border border-[#E6E1DA] dark:border-[#272730] bg-white dark:bg-[#0E0E11] p-3 text-sm"
                />
              </div>

              <div>
                <label htmlFor="soul-example" className="block text-xs font-medium mb-1">
                  Example Text Cadence
                </label>
                <textarea
                  id="soul-example"
                  rows={2}
                  value={form.exampleMessage}
                  onChange={(e) => setForm((p) => ({ ...p, exampleMessage: e.target.value }))}
                  placeholder="wait did you seriously skip lunch again? go grab something real quick"
                  className="w-full rounded-xl border border-[#E6E1DA] dark:border-[#272730] bg-white dark:bg-[#0E0E11] p-3 text-sm"
                />
              </div>
            </div>
          )}

          {tab === 'backstory' && (
            <div className="space-y-4">
              <div>
                <label htmlFor="soul-backstory" className="block text-xs font-medium mb-1">
                  Custom Backstory *
                </label>
                <textarea
                  id="soul-backstory"
                  rows={3}
                  required
                  value={form.backstory}
                  onChange={(e) => setForm((p) => ({ ...p, backstory: e.target.value }))}
                  className="w-full rounded-xl border border-[#E6E1DA] dark:border-[#272730] bg-white dark:bg-[#0E0E11] p-3 text-sm"
                />
              </div>

              <div>
                <label htmlFor="soul-key-memories" className="block text-xs font-medium mb-1">
                  Key Core Memories (Always Pinned)
                </label>
                <textarea
                  id="soul-key-memories"
                  rows={2}
                  value={form.keyMemories}
                  onChange={(e) => setForm((p) => ({ ...p, keyMemories: e.target.value }))}
                  className="w-full rounded-xl border border-[#E6E1DA] dark:border-[#272730] bg-white dark:bg-[#0E0E11] p-3 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="soul-directive" className="block text-xs font-medium mb-1">
                    Response Directive
                  </label>
                  <textarea
                    id="soul-directive"
                    rows={2}
                    value={form.responseDirective}
                    onChange={(e) => setForm((p) => ({ ...p, responseDirective: e.target.value }))}
                    className="w-full rounded-xl border border-[#E6E1DA] dark:border-[#272730] bg-white dark:bg-[#0E0E11] p-2.5 text-xs"
                  />
                </div>
                <div>
                  <div className="flex items-center gap-1 mb-1">
                    <label htmlFor="soul-authors-note" className="text-xs font-medium">
                      Author&apos;s Note (Live Scene Direction)
                    </label>
                    <HelpTip
                      title="Author's Note"
                      body="Injected with high priority near the end of the prompt to nudge tone, pacing, or current situation without editing backstory."
                    />
                  </div>
                  <textarea
                    id="soul-authors-note"
                    rows={2}
                    value={form.authorsNote}
                    onChange={(e) => setForm((p) => ({ ...p, authorsNote: e.target.value }))}
                    placeholder="e.g. Keep texts playful and remind them about the 4pm deadline"
                    className="w-full rounded-xl border border-[#E6E1DA] dark:border-[#272730] bg-white dark:bg-[#0E0E11] p-2.5 text-xs"
                  />
                </div>
              </div>

              {/* Locked Core Personality Traits */}
              <div>
                <div className="flex items-center gap-1 mb-1">
                  <label htmlFor="soul-trait-add" className="text-xs font-medium">
                    Core Personality Traits ({form.traits.length}/6)
                  </label>
                  <HelpTip
                    title="Locked vs Adaptive Traits"
                    body="Locked traits stay immutable regardless of long-term drift. Unlocked traits gently adapt as your relationship evolves."
                  />
                </div>
                <input
                  id="soul-trait-add"
                  type="text"
                  value={traitInput}
                  onChange={(e) => setTraitInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (traitInput.trim() && form.traits.length < 6) {
                        setForm((p) => ({
                          ...p,
                          traits: [...p.traits, { label: traitInput.trim(), locked: true }],
                        }));
                        setTraitInput('');
                      }
                    }
                  }}
                  placeholder="Type trait + press Enter"
                  className="w-full rounded-xl border border-[#E6E1DA] dark:border-[#272730] bg-white dark:bg-[#0E0E11] px-3 py-2 text-xs"
                />
                <div className="mt-2 flex flex-wrap gap-2 text-xs">
                  {form.traits.map((t, i) => (
                    <div
                      key={i}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border ${
                        t.locked
                          ? 'border-[#D94A56] bg-[#D94A56]/10 text-[#D94A56]'
                          : 'border-[#E6E1DA] dark:border-[#272730] bg-white dark:bg-[#0E0E11]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setForm((p) => ({
                            ...p,
                            traits: p.traits.map((item, idx) =>
                              idx === i ? { ...item, locked: !item.locked } : item
                            ),
                          }))
                        }
                        title={t.locked ? 'Locked immutable trait' : 'Adaptive trait'}
                      >
                        {t.locked ? (
                          <Lock className="w-3 h-3" />
                        ) : (
                          <Unlock className="w-3 h-3 opacity-60" />
                        )}
                      </button>
                      <span>{t.label}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setForm((p) => ({
                            ...p,
                            traits: p.traits.filter((_, idx) => idx !== i),
                          }))
                        }
                        className="opacity-60 hover:opacity-100 ml-0.5"
                        aria-label={`Remove ${t.label}`}
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="soul-interest-add" className="block text-xs font-medium mb-1">
                  Interests ({form.interests.length}/6)
                </label>
                <input
                  id="soul-interest-add"
                  type="text"
                  value={interestInput}
                  onChange={(e) => setInterestInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (interestInput.trim() && form.interests.length < 6) {
                        setForm((p) => ({
                          ...p,
                          interests: [...p.interests, interestInput.trim()],
                        }));
                        setInterestInput('');
                      }
                    }
                  }}
                  placeholder="Add interest + Enter"
                  className="w-full rounded-xl border border-[#E6E1DA] dark:border-[#272730] bg-white dark:bg-[#0E0E11] px-3 py-2 text-xs"
                />
                <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
                  {form.interests.map((t, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() =>
                        setForm((p) => ({
                          ...p,
                          interests: p.interests.filter((_, idx) => idx !== i),
                        }))
                      }
                      className="px-2.5 py-1 rounded-lg bg-black/5 dark:bg-white/10"
                    >
                      {t} ×
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'studio3d' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
              <div className="space-y-2.5">
                <div className="h-72 rounded-2xl overflow-hidden border border-[#E6E1DA] dark:border-[#272730] bg-[#09090d] relative">
                  <ThreeAvatarScene
                    ref={studioThreeRef}
                    config={form.avatarConfig}
                    moodCueText={form.mindMap?.emotionalTrajectory}
                    interactive
                    onVrmStatusChange={setVrmStatus}
                    className="h-full w-full"
                  />
                  <div className="absolute bottom-2.5 left-2.5 right-2.5 z-20 flex items-center justify-center gap-1.5 pointer-events-auto">
                    <button
                      type="button"
                      onClick={() => studioThreeRef.current?.triggerGesture('wave')}
                      className="px-2.5 py-1 rounded-lg bg-[#16161B]/90 border border-[#272730] text-[#F2F2F5] hover:border-[#D94A56] text-[11px] font-medium flex items-center gap-1 shadow"
                    >
                      <Hand className="w-3 h-3 text-[#D94A56]" />
                      Wave
                    </button>
                    <button
                      type="button"
                      onClick={() => studioThreeRef.current?.triggerGesture('nod')}
                      className="px-2.5 py-1 rounded-lg bg-[#16161B]/90 border border-[#272730] text-[#F2F2F5] hover:border-[#D94A56] text-[11px] font-medium shadow"
                    >
                      Nod
                    </button>
                    <button
                      type="button"
                      onClick={() => studioThreeRef.current?.triggerGesture('tilt')}
                      className="px-2.5 py-1 rounded-lg bg-[#16161B]/90 border border-[#272730] text-[#F2F2F5] hover:border-[#D94A56] text-[11px] font-medium shadow"
                    >
                      Tilt
                    </button>
                  </div>
                </div>

                {/* VRM Pipeline Selector & Custom Upload */}
                <div className="rounded-xl border border-[#E6E1DA] dark:border-[#272730] bg-white dark:bg-[#0E0E11] p-3 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[11px]">3D Rig (.VRM / Stylized Bust)</span>
                    <span className="text-[10px] text-[#6B635B] dark:text-[#9898A6]">
                      {vrmStatus.state === 'loading'
                        ? 'Loading VRM...'
                        : vrmStatus.state === 'loaded'
                          ? 'VRM Active'
                          : vrmStatus.state === 'error'
                            ? 'Fallback Bust'
                            : 'Stylized Bust'}
                    </span>
                  </div>

                  <select
                    aria-label="VRM character preset"
                    value={
                      BUILTIN_VRM_PRESETS.some((p) => p.url === (form.avatarConfig.vrmUrl || ''))
                        ? form.avatarConfig.vrmUrl || ''
                        : '__custom__'
                    }
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === '__custom__') return;
                      setVrmUrlInput(val);
                      setForm((p) => ({
                        ...p,
                        avatarConfig: { ...p.avatarConfig, vrmUrl: val || undefined },
                      }));
                    }}
                    className="w-full min-h-[36px] rounded-lg border border-[#E6E1DA] dark:border-[#272730] bg-[#FAF8F5] dark:bg-[#16161B] px-2.5 text-xs"
                  >
                    {BUILTIN_VRM_PRESETS.map((preset) => (
                      <option key={preset.id} value={preset.url}>
                        {preset.label}
                      </option>
                    ))}
                    {!BUILTIN_VRM_PRESETS.some((p) => p.url === (form.avatarConfig.vrmUrl || '')) && (
                      <option value="__custom__">Custom Uploaded / URL .VRM</option>
                    )}
                  </select>

                  <div className="flex gap-1.5">
                    <input
                      type="url"
                      value={vrmUrlInput}
                      onChange={(e) => setVrmUrlInput(e.target.value)}
                      placeholder="https://.../model.vrm"
                      aria-label="Custom VRM URL"
                      className="flex-1 min-h-[34px] rounded-lg border border-[#E6E1DA] dark:border-[#272730] bg-[#FAF8F5] dark:bg-[#16161B] px-2.5 text-[11px]"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setForm((p) => ({
                          ...p,
                          avatarConfig: { ...p.avatarConfig, vrmUrl: vrmUrlInput.trim() || undefined },
                        }))
                      }
                      className="px-2.5 rounded-lg bg-[#D94A56] text-white text-[11px] font-semibold"
                    >
                      Load
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => vrmInputRef.current?.click()}
                      className="px-2.5 py-1.5 rounded-lg border border-[#E6E1DA] dark:border-[#272730] bg-[#FAF8F5] dark:bg-[#16161B] hover:border-[#D94A56] flex items-center gap-1.5 text-[11px] font-medium"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Upload .vrm
                    </button>
                    {form.avatarConfig.vrmUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          if (
                            uploadedBlobRef.current &&
                            uploadedBlobRef.current !== initialSoul?.avatarConfig.vrmUrl
                          ) {
                            URL.revokeObjectURL(uploadedBlobRef.current);
                            uploadedBlobRef.current = null;
                          }
                          setVrmUrlInput('');
                          setForm((p) => ({
                            ...p,
                            avatarConfig: { ...p.avatarConfig, vrmUrl: undefined },
                          }));
                        }}
                        className="text-[11px] text-[#6B635B] dark:text-[#9898A6] hover:text-[#D94A56]"
                      >
                        Reset to Bust
                      </button>
                    )}
                    <input
                      ref={vrmInputRef}
                      type="file"
                      accept=".vrm"
                      onChange={handleVrmFileUpload}
                      className="hidden"
                    />
                  </div>
                  {vrmStatus.message && vrmStatus.state === 'error' && (
                    <p className="text-[10px] text-amber-600 dark:text-amber-400">
                      {vrmStatus.message}
                    </p>
                  )}
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold">
                  <Palette className="w-4 h-4 text-[#D94A56]" />
                  Wardrobe, Look & Room Customization
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <label className="text-[11px] space-y-1">
                    <span className="block text-[#6B635B] dark:text-[#9898A6]">Hair</span>
                    <input
                      type="color"
                      value={form.avatarConfig.hairColor}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          avatarConfig: { ...p.avatarConfig, hairColor: e.target.value },
                        }))
                      }
                      className="h-9 w-full rounded-lg cursor-pointer bg-transparent"
                    />
                  </label>
                  <label className="text-[11px] space-y-1">
                    <span className="block text-[#6B635B] dark:text-[#9898A6]">Skin</span>
                    <input
                      type="color"
                      value={form.avatarConfig.skinTone}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          avatarConfig: { ...p.avatarConfig, skinTone: e.target.value },
                        }))
                      }
                      className="h-9 w-full rounded-lg cursor-pointer bg-transparent"
                    />
                  </label>
                  <label className="text-[11px] space-y-1">
                    <span className="block text-[#6B635B] dark:text-[#9898A6]">Eyes</span>
                    <input
                      type="color"
                      value={form.avatarConfig.eyeColor}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          avatarConfig: { ...p.avatarConfig, eyeColor: e.target.value },
                        }))
                      }
                      className="h-9 w-full rounded-lg cursor-pointer bg-transparent"
                    />
                  </label>
                </div>

                <div>
                  <span className="block text-[11px] text-[#6B635B] dark:text-[#9898A6] mb-1">
                    Wardrobe Outfit
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {OUTFITS.map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() =>
                          setForm((p) => ({
                            ...p,
                            avatarConfig: { ...p.avatarConfig, outfit: o.id },
                          }))
                        }
                        className={`px-2.5 py-1.5 rounded-xl border text-xs ${
                          form.avatarConfig.outfit === o.id
                            ? 'border-[#D94A56] bg-[#D94A56]/10 text-[#D94A56]'
                            : 'border-[#E6E1DA] dark:border-[#272730]'
                        }`}
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="block text-[11px] text-[#6B635B] dark:text-[#9898A6] mb-1">
                    Accessory
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {ACCESSORIES.map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() =>
                          setForm((p) => ({
                            ...p,
                            avatarConfig: { ...p.avatarConfig, accessory: a.id },
                          }))
                        }
                        className={`px-2 py-1.5 rounded-xl border text-xs ${
                          form.avatarConfig.accessory === a.id
                            ? 'border-[#D94A56] bg-[#D94A56]/10 text-[#D94A56]'
                            : 'border-[#E6E1DA] dark:border-[#272730]'
                        }`}
                      >
                        {a.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="block text-[11px] text-[#6B635B] dark:text-[#9898A6] mb-1">
                    3D Room Environment
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {ROOMS.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() =>
                          setForm((p) => ({
                            ...p,
                            avatarConfig: { ...p.avatarConfig, room: r.id },
                          }))
                        }
                        className={`px-2.5 py-1.5 rounded-xl border text-xs ${
                          form.avatarConfig.room === r.id
                            ? 'border-[#D94A56] bg-[#D94A56]/10 text-[#D94A56]'
                            : 'border-[#E6E1DA] dark:border-[#272730]'
                        }`}
                      >
                        {r.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="soul-studio-expr"
                    className="block text-[11px] text-[#6B635B] dark:text-[#9898A6] mb-1"
                  >
                    Expression & Blendshape Preview
                  </label>
                  <select
                    id="soul-studio-expr"
                    value={form.avatarConfig.expression}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        avatarConfig: {
                          ...p.avatarConfig,
                          expression: e.target.value as ExpressionState,
                        },
                      }))
                    }
                    className="w-full min-h-[38px] rounded-xl border border-[#E6E1DA] dark:border-[#272730] bg-white dark:bg-[#0E0E11] px-2.5 text-xs"
                  >
                    {(
                      ['neutral', 'happy', 'curious', 'thoughtful', 'amused', 'caring', 'surprised'] as ExpressionState[]
                    ).map((expr) => (
                      <option key={expr} value={expr}>
                        {expr.charAt(0).toUpperCase() + expr.slice(1)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          )}

          {tab === 'voice' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {VOICES.map((v) => (
                  <button
                    key={v.name}
                    type="button"
                    onClick={() => setForm((p) => ({ ...p, voiceName: v.name }))}
                    className={`p-3 rounded-xl border text-left transition-colors ${
                      form.voiceName === v.name
                        ? 'border-[#D94A56] bg-[#D94A56]/10'
                        : 'border-[#E6E1DA] dark:border-[#272730] bg-white dark:bg-[#0E0E11]'
                    }`}
                  >
                    <div className="text-sm font-semibold">{v.name}</div>
                    <div className="text-xs text-[#6B635B] dark:text-[#9898A6]">{v.note}</div>
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center gap-1 mb-1">
                    <label htmlFor="soul-voice-style" className="text-xs font-medium">
                      Custom Voice Design
                    </label>
                    <HelpTip
                      title="Custom Voice Design"
                      body="Describe cadence, pacing, and emotional warmth in natural language. Applied to both Live calls and voice messages."
                    />
                  </div>
                  <input
                    id="soul-voice-style"
                    type="text"
                    value={form.voiceStyle}
                    onChange={(e) => setForm((p) => ({ ...p, voiceStyle: e.target.value }))}
                    placeholder="Warm, slightly raspy evening cadence..."
                    className="w-full min-h-[42px] rounded-xl border border-[#E6E1DA] dark:border-[#272730] bg-white dark:bg-[#0E0E11] px-3 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="soul-voice-lang" className="block text-xs font-medium mb-1">
                    Primary Spoken Language
                  </label>
                  <select
                    id="soul-voice-lang"
                    value={form.voiceLanguage}
                    onChange={(e) => setForm((p) => ({ ...p, voiceLanguage: e.target.value }))}
                    className="w-full min-h-[42px] rounded-xl border border-[#E6E1DA] dark:border-[#272730] bg-white dark:bg-[#0E0E11] px-3 text-sm"
                  >
                    <option value="en-US">English (US)</option>
                    <option value="es-ES">Spanish</option>
                    <option value="fr-FR">French</option>
                    <option value="ja-JP">Japanese</option>
                    <option value="ko-KR">Korean</option>
                    <option value="de-DE">German</option>
                  </select>
                </div>
              </div>

              {/* Voice Cloning from Audio Sample */}
              <div className="rounded-2xl border border-[#E6E1DA] dark:border-[#272730] bg-white dark:bg-[#0E0E11] p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold">
                  <Mic className="w-4 h-4 text-[#D94A56]" />
                  Voice Clone Reference Analyzer
                </div>
                <input
                  type="text"
                  value={cloneNotes}
                  onChange={(e) => setCloneNotes(e.target.value)}
                  placeholder="Optional timbre note (e.g. calm, brisk, soft-spoken)"
                  className="w-full rounded-xl border border-[#E6E1DA] dark:border-[#272730] bg-[#FAF8F5] dark:bg-[#16161B] px-3 py-2 text-xs"
                />
                <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[#E6E1DA] dark:border-[#272730] text-xs font-medium cursor-pointer hover:border-[#D94A56]">
                  <Upload className="w-3.5 h-3.5" />
                  <span>
                    {isCloningVoice
                      ? 'Analyzing voice sample...'
                      : 'Upload Audio Sample (.mp3 / .wav / .webm)'}
                  </span>
                  <input
                    type="file"
                    accept="audio/*"
                    onChange={handleVoiceSampleUpload}
                    disabled={isCloningVoice}
                    className="hidden"
                  />
                </label>
                {form.clonedVoiceProfile && (
                  <p className="text-[11px] text-emerald-600 dark:text-emerald-400">
                    Cloned Voice Profile Active: {form.clonedVoiceProfile}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handlePreviewVoice}
                  disabled={isTestingVoice}
                  className="px-4 py-2.5 rounded-xl border border-[#E6E1DA] dark:border-[#272730] bg-white dark:bg-[#0E0E11] text-xs font-semibold flex items-center gap-2 hover:border-[#D94A56]"
                >
                  <Volume2 className="w-4 h-4" />
                  {isTestingVoice ? 'Synthesizing...' : 'Preview Emotive Voice'}
                </button>
                {initialSoul && (
                  <>
                    <button
                      type="button"
                      onClick={handleExportCard}
                      className="px-4 py-2.5 rounded-xl border border-[#E6E1DA] dark:border-[#272730] bg-white dark:bg-[#0E0E11] text-xs font-semibold flex items-center gap-2 hover:border-[#D94A56]"
                    >
                      <Download className="w-4 h-4" />
                      Export .soul.json
                    </button>
                    <button
                      type="button"
                      onClick={handleExportPngCard}
                      className="px-4 py-2.5 rounded-xl border border-[#E6E1DA] dark:border-[#272730] bg-white dark:bg-[#0E0E11] text-xs font-semibold flex items-center gap-2 hover:border-[#D94A56]"
                    >
                      <Download className="w-4 h-4" />
                      Export V2 PNG Card
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          {tab === 'proactive' && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-[#E6E1DA] dark:border-[#272730] bg-white dark:bg-[#0E0E11] p-4 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold flex items-center gap-1.5">
                      <label htmlFor="soul-act-on-own" className="cursor-pointer">
                        Act On Its Own (Unprompted Texts)
                      </label>
                      <HelpTip
                        title="Autonomous Check-Ins"
                        body="Lets this Soul text, voice-note, or send selfies on its own schedule—and trigger installed-PWA notifications outside Quiet Hours."
                      />
                    </div>
                    <div className="text-xs text-[#6B635B] dark:text-[#9898A6]">
                      Allows {form.name || 'this Soul'} to initiate follow-ups and check-ins outside quiet hours.
                    </div>
                  </div>
                  <input
                    id="soul-act-on-own"
                    type="checkbox"
                    checked={form.proactive.actOnItsOwn}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        proactive: { ...p.proactive, actOnItsOwn: e.target.checked },
                      }))
                    }
                    className="h-5 w-5 accent-[#D94A56] cursor-pointer"
                  />
                </div>

                <div>
                  <label htmlFor="proactive-dir" className="block text-xs font-medium mb-1">
                    Autonomous Proactive Directive
                  </label>
                  <textarea
                    id="proactive-dir"
                    rows={2}
                    value={form.proactive.directive}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        proactive: { ...p.proactive, directive: e.target.value },
                      }))
                    }
                    className="w-full rounded-xl border border-[#E6E1DA] dark:border-[#272730] bg-[#FAF8F5] dark:bg-[#16161B] p-2.5 text-xs"
                  />
                </div>

                <div>
                  <label htmlFor="proactive-freq" className="block text-xs font-medium mb-1">
                    Check-In Frequency
                  </label>
                  <select
                    id="proactive-freq"
                    value={form.proactive.frequencyMinutes}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        proactive: { ...p.proactive, frequencyMinutes: Number(e.target.value) },
                      }))
                    }
                    className="w-full min-h-[40px] rounded-xl border border-[#E6E1DA] dark:border-[#272730] bg-[#FAF8F5] dark:bg-[#16161B] px-3 text-xs"
                  >
                    <option value={0}>Manual button / on-demand only</option>
                    <option value={1}>Every 1 minute (Live check-in)</option>
                    <option value={15}>Every 15 minutes</option>
                    <option value={60}>Every 1 hour</option>
                  </select>
                </div>
              </div>

              <div className="rounded-2xl border border-[#E6E1DA] dark:border-[#272730] bg-white dark:bg-[#0E0E11] p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold">
                  <Clock className="w-4 h-4 text-[#D94A56]" />
                  <span>Proactive Quiet Hours & Sleep/Wake Window</span>
                  <HelpTip
                    title="Quiet Hours & Sleep Window"
                    body="No unprompted messages or OS notifications fire during Quiet Hours. Sleep/Wake adjusts the Soul's time awareness."
                  />
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                  <label className="space-y-1">
                    <span className="text-[#6B635B] dark:text-[#9898A6]">Quiet Starts</span>
                    <input
                      type="time"
                      value={form.proactive.quietStart}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          proactive: { ...p.proactive, quietStart: e.target.value },
                        }))
                      }
                      className="w-full rounded-xl border border-[#E6E1DA] dark:border-[#272730] bg-[#FAF8F5] dark:bg-[#16161B] px-2.5 py-2"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[#6B635B] dark:text-[#9898A6]">Quiet Ends</span>
                    <input
                      type="time"
                      value={form.proactive.quietEnd}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          proactive: { ...p.proactive, quietEnd: e.target.value },
                        }))
                      }
                      className="w-full rounded-xl border border-[#E6E1DA] dark:border-[#272730] bg-[#FAF8F5] dark:bg-[#16161B] px-2.5 py-2"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[#6B635B] dark:text-[#9898A6]">Soul Sleeps</span>
                    <input
                      type="time"
                      value={form.proactive.sleepStart}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          proactive: { ...p.proactive, sleepStart: e.target.value },
                        }))
                      }
                      className="w-full rounded-xl border border-[#E6E1DA] dark:border-[#272730] bg-[#FAF8F5] dark:bg-[#16161B] px-2.5 py-2"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[#6B635B] dark:text-[#9898A6]">Soul Wakes</span>
                    <input
                      type="time"
                      value={form.proactive.wakeTime}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          proactive: { ...p.proactive, wakeTime: e.target.value },
                        }))
                      }
                      className="w-full rounded-xl border border-[#E6E1DA] dark:border-[#272730] bg-[#FAF8F5] dark:bg-[#16161B] px-2.5 py-2"
                    />
                  </label>
                </div>
              </div>
            </div>
          )}

          {tab === 'permissions' && (
            <div className="space-y-4">
              <PermissionsMatrixPanel
                soulName={form.name || 'New Soul'}
                permissions={{
                  ...DEFAULT_SOUL_PERMISSIONS,
                  ...(form.permissions || {}),
                }}
                onChange={(key, level) =>
                  setForm((p) => ({
                    ...p,
                    permissions: {
                      ...DEFAULT_SOUL_PERMISSIONS,
                      ...(p.permissions || {}),
                      [key]: level,
                    },
                  }))
                }
                onInspectRawContext={
                  onInspectRawContext
                    ? () =>
                        onInspectRawContext({
                          ...form,
                          id: initialSoul?.id || 'draft-soul',
                          createdAt: initialSoul?.createdAt || Date.now(),
                          updatedAt: Date.now(),
                        })
                    : undefined
                }
              />
            </div>
          )}

          {/* Footer Buttons */}
          <div className="pt-3 border-t border-[#E6E1DA] dark:border-[#272730] flex items-center justify-between gap-3">
            {initialSoul && onDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-500/10"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Soul
              </button>
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl text-xs font-medium border border-[#E6E1DA] dark:border-[#272730]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-xl text-xs font-semibold bg-[#D94A56] text-white"
              >
                {initialSoul ? 'Save Fine-Tuning' : 'Create Soul'}
              </button>
            </div>
          </div>
        </form>
      </div>

      {initialSoul && onDelete && (
        <ConfirmModal
          open={confirmDeleteOpen}
          title={`Delete ${initialSoul.name}?`}
          description="This permanently deletes this Soul, its chat thread, memories, diary entries, and lorebook entries."
          confirmLabel="Delete Soul"
          tone="danger"
          onCancel={() => setConfirmDeleteOpen(false)}
          onConfirm={() => {
            setConfirmDeleteOpen(false);
            onDelete(initialSoul.id);
            onClose();
          }}
        />
      )}
    </div>
  );
};
