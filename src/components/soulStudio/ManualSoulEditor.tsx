import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Brain,
  Clock,
  Download,
  Eye,
  Hand,
  Loader2,
  Lock,
  MessageSquareText,
  Mic,
  Network,
  Palette,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  Unlock,
  Upload,
  User,
  Volume2,
  VolumeX,
  Wand2,
} from 'lucide-react';
import {
  DEFAULT_SOUL_PERMISSIONS,
  type AccessoryPreset,
  type EmojiRestraintLevel,
  type ExpressionState,
  type JournalEntry,
  type MemoryItem,
  type OutfitPreset,
  type RoomPreset,
  type Soul,
  type TextCapitalizationStyle,
  type TextLengthPreference,
  type TextPunctuationStyle,
  type TextSlangLevel,
  type VoiceName,
} from '../../types/soul';
import { tryUploadSoulAsset } from '../../services/supabaseStorageService';
import {
  analyzeVoiceCloneSample,
  synthesizeSoulVoice,
} from '../../services/geminiClient';
import { exportSoulCard, renderExportPngBlob } from '../../utils/cardFormat';
import { estimateContextTokens } from '../../utils/memoryEngine';
import {
  DEFAULT_CADENCE_PROFILE,
  EMPTY_PSYCHOLOGY_PROFILE,
  assembleSystemInstructionFromDraft,
  normalizeSoulDraft,
  type SoulDraft,
} from '../../utils/soulCreationEngine';
import {
  DEFAULT_EYE_Y,
  DEFAULT_MOUTH_Y,
  STARTER_PORTRAITS,
  resolveSoulPortraitStage,
} from '../../data/starterPortraits';
import { uploadOrCompressPortrait } from '../../utils/assetUpload';
import { BUILTIN_VRM_PRESETS } from '../../utils/vrmAvatarHelpers';
import { ConfirmModal } from '../ConfirmModal';
import { HelpTip } from '../HelpTip';
import { LivingPortraitStage } from '../LivingPortraitStage';
import { PermissionsMatrixPanel } from '../PermissionsMatrixPanel';
import { SoulAvatar } from '../SoulAvatar';
import { ThreeAvatarScene, type ThreeAvatarHandle, type VrmStatusInfo } from '../ThreeAvatarScene';
import { MindMapSeedsEditor } from './MindMapSeedsEditor';
import { VoiceAuditionSelector } from './VoiceAuditionSelector';

export type ManualSectionId = 'identity' | 'psychology' | 'voice' | 'visuals' | 'autonomy';

interface ManualSoulEditorProps {
  draft: SoulDraft;
  isEditingExisting: boolean;
  existingSoul?: Soul | null;
  sourceBanner?: string | null;
  journals: JournalEntry[];
  memories: MemoryItem[];
  onSave: (soul: SoulDraft) => void;
  onDelete?: (soulId: string) => void;
  onInspectRawContext?: (draftSoul: Soul) => void;
  onBackToModes?: () => void;
  onCancel: () => void;
}

const SECTIONS: Array<{
  id: ManualSectionId;
  number: string;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'identity', number: '01', label: 'Identity, Roots & Worldview', Icon: User },
  { id: 'psychology', number: '02', label: 'Psychology, Vices & Boundaries', Icon: Brain },
  { id: 'voice', number: '03', label: 'Voice, Cadence & System Prompt', Icon: MessageSquareText },
  { id: 'visuals', number: '04', label: 'Visuals, 3D VRM & Live Voice', Icon: Eye },
  { id: 'autonomy', number: '05', label: 'Autonomy, Mind Map & Access', Icon: Network },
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

const CAP_OPTIONS: Array<{ value: TextCapitalizationStyle; label: string }> = [
  { value: 'natural', label: 'Natural' },
  { value: 'lowercase', label: 'Mostly Lowercase' },
  { value: 'expressive_caps', label: 'Expressive CAPS' },
  { value: 'proper', label: 'Proper / Crisp' },
];

const PUNCT_OPTIONS: Array<{ value: TextPunctuationStyle; label: string }> = [
  { value: 'casual_minimal', label: 'Casual / Minimal' },
  { value: 'standard', label: 'Standard' },
  { value: 'ellipses_dashes', label: 'Dashes & Ellipses' },
  { value: 'sharp_periods', label: 'Sharp Periods' },
];

const SLANG_OPTIONS: Array<{ value: TextSlangLevel; label: string }> = [
  { value: 'none', label: 'None' },
  { value: 'subtle', label: 'Subtle' },
  { value: 'moderate', label: 'Moderate' },
  { value: 'heavy', label: 'Heavy / Unfiltered' },
];

const LENGTH_OPTIONS: Array<{ value: TextLengthPreference; label: string }> = [
  { value: 'short_bursts', label: 'Short Bursts' },
  { value: 'balanced', label: 'Balanced' },
  { value: 'detailed', label: 'Detailed Depth' },
];

const EMOJI_OPTIONS: Array<{ value: EmojiRestraintLevel; label: string }> = [
  { value: 'never', label: 'Never' },
  { value: 'rare', label: 'Rare' },
  { value: 'occasional', label: 'Occasional' },
  { value: 'expressive', label: 'Expressive' },
];

const inputClass =
  'w-full min-h-[42px] rounded-xl border border-[#27272F] bg-[#09090B] px-3 text-sm text-[#F4F4F5] placeholder:text-[#52525B] focus:outline-none focus:border-[#D94A56] transition-colors';
const textareaClass =
  'w-full rounded-xl border border-[#27272F] bg-[#09090B] p-3 text-sm text-[#F4F4F5] placeholder:text-[#52525B] focus:outline-none focus:border-[#D94A56] transition-colors leading-relaxed';

function FieldLabel({
  htmlFor,
  label,
  helpTitle,
  helpBody,
  required = false,
}: {
  htmlFor?: string;
  label: string;
  helpTitle: string;
  helpBody: string;
  required?: boolean;
}) {
  return (
    <div className="flex items-center gap-1.5 mb-1.5">
      <label htmlFor={htmlFor} className="text-xs font-medium text-[#E4E4EC]">
        {label}
        {required && <span className="text-[#D94A56] ml-0.5">*</span>}
      </label>
      <HelpTip title={helpTitle} body={helpBody} />
    </div>
  );
}

export const ManualSoulEditor: React.FC<ManualSoulEditorProps> = ({
  draft,
  isEditingExisting,
  existingSoul,
  sourceBanner,
  journals,
  memories,
  onSave,
  onDelete,
  onInspectRawContext,
  onBackToModes,
  onCancel,
}) => {
  const [form, setForm] = useState<SoulDraft>(() => normalizeSoulDraft(draft));
  const [activeSection, setActiveSection] = useState<ManualSectionId>('identity');
  const [traitInput, setTraitInput] = useState('');
  const [interestInput, setInterestInput] = useState('');
  const [vrmUrlInput, setVrmUrlInput] = useState(draft.avatarConfig?.vrmUrl || '');
  const [vrmStatus, setVrmStatus] = useState<VrmStatusInfo>({ state: 'idle' });
  const [isTestingVoice, setIsTestingVoice] = useState(false);
  const [voicePlayState, setVoicePlayState] = useState<'idle' | 'synthesizing' | 'buffering' | 'playing' | 'error'>('idle');
  const [voiceErrorMsg, setVoiceErrorMsg] = useState<string | null>(null);
  const voiceAudioRef = useRef<HTMLAudioElement | null>(null);
  const [isCloningVoice, setIsCloningVoice] = useState(false);
  const [cloneNotes, setCloneNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const vrmInputRef = useRef<HTMLInputElement | null>(null);
  const uploadedBlobRef = useRef<string | null>(null);
  const studioThreeRef = useRef<ThreeAvatarHandle | null>(null);

  useEffect(() => {
    setForm(normalizeSoulDraft(draft));
    setVrmUrlInput(draft.avatarConfig?.vrmUrl || '');
  }, [draft]);

  const psychology = form.psychology || EMPTY_PSYCHOLOGY_PROFILE;
  const cadence = form.cadence || DEFAULT_CADENCE_PROFILE;

  const setPsychField = (key: keyof typeof EMPTY_PSYCHOLOGY_PROFILE, value: string) => {
    setForm((p) => ({
      ...p,
      psychology: {
        ...(p.psychology || EMPTY_PSYCHOLOGY_PROFILE),
        [key]: value,
      },
    }));
  };

  const setCadenceField = <K extends keyof typeof DEFAULT_CADENCE_PROFILE>(
    key: K,
    value: (typeof DEFAULT_CADENCE_PROFILE)[K]
  ) => {
    setForm((p) => ({
      ...p,
      cadence: {
        ...(p.cadence || DEFAULT_CADENCE_PROFILE),
        [key]: value,
      },
    }));
  };

  const [uploadingPortrait, setUploadingPortrait] = useState(false);
  const [showPortraitGuides, setShowPortraitGuides] = useState(false);

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setUploadingPortrait(true);
    setErrorMsg(null);
    try {
      const result = await uploadOrCompressPortrait(file, {
        soulId: existingSoul?.id,
      });
      setForm((prev) => ({
        ...prev,
        avatarUrl: result.url,
        avatarConfig: {
          ...prev.avatarConfig,
          avatarMode: '2.5d',
          portraitUrl: result.url,
          eyeY: prev.avatarConfig.eyeY ?? DEFAULT_EYE_Y,
          mouthY: prev.avatarConfig.mouthY ?? DEFAULT_MOUTH_Y,
        },
      }));
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to upload portrait image.'
      );
    } finally {
      setUploadingPortrait(false);
    }
  };

  const handleVrmFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    if (uploadedBlobRef.current && uploadedBlobRef.current !== existingSoul?.avatarConfig.vrmUrl) {
      URL.revokeObjectURL(uploadedBlobRef.current);
    }
    const blobUrl = URL.createObjectURL(file);
    uploadedBlobRef.current = blobUrl;
    setVrmUrlInput(blobUrl);
    setForm((p) => ({
      ...p,
      avatarConfig: { ...p.avatarConfig, vrmUrl: blobUrl, avatarMode: '3d' },
    }));

    const remoteUrl = await tryUploadSoulAsset('vrm', file, file.name);
    if (remoteUrl) {
      URL.revokeObjectURL(blobUrl);
      if (uploadedBlobRef.current === blobUrl) uploadedBlobRef.current = null;
      setVrmUrlInput(remoteUrl);
      setForm((p) => ({
        ...p,
        avatarConfig: { ...p.avatarConfig, vrmUrl: remoteUrl, avatarMode: '3d' },
      }));
    }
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
    if (voicePlayState === 'playing') {
      voiceAudioRef.current?.pause();
      voiceAudioRef.current = null;
      setVoicePlayState('idle');
      return;
    }
    setVoicePlayState('synthesizing');
    setIsTestingVoice(true);
    setErrorMsg(null);
    setVoiceErrorMsg(null);
    try {
      const sample =
        form.exampleMessage ||
        form.greeting ||
        `Hey, it's ${form.name || 'your companion'}. Good to catch up tonight.`;
      const audioUrl = await synthesizeSoulVoice({
        text: sample,
        voiceName: form.voiceName,
        voiceStyle: form.voiceStyle,
        vocalDelivery: form.vocalDelivery || form.voiceStyle,
        emotive: true,
        clonedVoiceProfile: form.clonedVoiceProfile,
        voiceLanguage: form.voiceLanguage,
      });
      setVoicePlayState('buffering');
      const audio = new Audio(audioUrl);
      voiceAudioRef.current = audio;

      audio.onplaying = () => {
        setVoicePlayState('playing');
      };
      audio.onended = () => {
        voiceAudioRef.current = null;
        setVoicePlayState('idle');
      };
      audio.onerror = () => {
        voiceAudioRef.current = null;
        setVoicePlayState('error');
        setVoiceErrorMsg('Audio decode or playback failed.');
      };

      await audio.play();
      setVoicePlayState('playing');
    } catch (err) {
      const errTxt = (err as Error).message || 'Voice synthesis failed.';
      setVoicePlayState('error');
      setVoiceErrorMsg(errTxt);
      setErrorMsg(errTxt);
    } finally {
      setIsTestingVoice(false);
    }
  };

  const handleExportCard = () => {
    if (!existingSoul) return;
    const card = exportSoulCard({ ...existingSoul, ...form }, journals, memories);
    const blob = new Blob([JSON.stringify(card, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(form.name || 'soul').toLowerCase().replace(/\s+/g, '_')}.soul.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportPngCard = async () => {
    if (!existingSoul) return;
    const blob = await renderExportPngBlob({ ...existingSoul, ...form }, journals, memories);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(form.name || 'soul').toLowerCase().replace(/\s+/g, '_')}.soul-card.png`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleAutoAssembleSystemPrompt = () => {
    const assembled = assembleSystemInstructionFromDraft(form);
    setForm((p) => ({ ...p, systemPromptOverride: assembled }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      setErrorMsg('Please give this Soul a name in Section 01.');
      setActiveSection('identity');
      return;
    }
    if (!form.backstory.trim()) {
      setErrorMsg('Add a backstory & formative history in Section 01 so they stay anchored.');
      setActiveSection('identity');
      return;
    }
    setErrorMsg(null);
    onSave({
      ...form,
      id: existingSoul?.id,
      name: form.name.trim(),
      greeting:
        form.greeting.trim() || `Hey. It's ${form.name.trim()}—what's on your mind?`,
    });
  };

  const sysCharCount = form.systemPromptOverride.length;
  const sysTokenCount = estimateContextTokens(form.systemPromptOverride);

  return (
    <form onSubmit={handleSubmit} className="flex-1 flex flex-col min-h-0 bg-[#09090B]">
      {/* Studio Top Bar */}
      <div className="px-4 sm:px-6 py-3 border-b border-[#27272F] bg-[#111114] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          {!isEditingExisting && onBackToModes && (
            <button
              type="button"
              onClick={onBackToModes}
              aria-label="Back to Modes"
              className="min-h-[36px] px-2.5 rounded-lg border border-[#27272F] bg-[#18181B] hover:border-[#D94A56] text-xs font-medium text-[#D4D4D8] flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Modes</span>
            </button>
          )}
          <SoulAvatar name={form.name || 'New Soul'} src={form.avatarUrl} size="sm" />
          <div className="min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="font-display text-base sm:text-lg font-semibold text-white truncate">
                {isEditingExisting
                  ? `Manual Studio · ${existingSoul?.name || form.name}`
                  : form.name.trim()
                    ? `Manual Studio · ${form.name.trim()}`
                    : 'Manual Studio'}
              </h2>
              <HelpTip
                title="Manual Soul Studio"
                body="Direct, granular control over every psychological, vocal, visual, and memory layer. Every section shapes how this Soul speaks, reacts, and remembers."
              />
            </div>
            <p className="text-[11px] text-[#71717A] truncate">
              Identity · Psychology & Vices · Text Cadence · 3D VRM & Live Voice · Mind Map & Access
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[38px] px-3 rounded-lg border border-[#27272F] text-xs font-medium text-[#A1A1AA] hover:text-white whitespace-nowrap"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="min-h-[38px] px-4 rounded-lg bg-[#D94A56] hover:bg-[#e15b67] text-xs font-semibold text-white whitespace-nowrap shadow-sm"
          >
            {isEditingExisting ? 'Save Changes' : 'Save Soul'}
          </button>
        </div>
      </div>

      {sourceBanner && (
        <div className="px-4 sm:px-6 py-2 bg-[#D94A56]/10 border-b border-[#D94A56]/25 flex items-center justify-between gap-2 text-xs text-[#F9C6CB] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles className="w-3.5 h-3.5 text-[#D94A56] shrink-0" />
            <span className="truncate">{sourceBanner}</span>
          </div>
          <span className="text-[11px] font-mono tabular-nums text-[#F4A3AA] whitespace-nowrap shrink-0">
            Review &amp; customize freely
          </span>
        </div>
      )}

      {/* Main Split: Left Section Rail + Right Scrollable Form */}
      <div className="flex-1 flex flex-col md:flex-row min-h-0">
        {/* Section Rail */}
        <nav
          aria-label="Manual Studio sections"
          className="md:w-64 shrink-0 border-b md:border-b-0 md:border-r border-[#27272F] bg-[#111114] p-2.5 sm:p-3 flex md:flex-col gap-1.5 overflow-x-auto md:overflow-y-auto"
        >
          {SECTIONS.map((sec) => {
            const active = activeSection === sec.id;
            const Icon = sec.Icon;
            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => setActiveSection(sec.id)}
                className={`px-3 py-2.5 rounded-xl border text-left flex items-center gap-2.5 transition-colors whitespace-nowrap md:whitespace-normal shrink-0 ${
                  active
                    ? 'border-[#D94A56]/60 bg-[#D94A56]/12 text-white'
                    : 'border-transparent bg-transparent hover:bg-[#18181B] text-[#A1A1AA] hover:text-[#F4F4F5]'
                }`}
              >
                <span
                  className={`font-mono text-[10px] tabular-nums ${
                    active ? 'text-[#D94A56]' : 'text-[#52525B]'
                  }`}
                >
                  {sec.number}
                </span>
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#D94A56]' : 'text-[#71717A]'}`} />
                <span className="text-xs font-medium leading-snug">{sec.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 bg-[#09090B]">
          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-red-500/35 bg-red-500/10 px-4 py-2.5 text-xs text-red-300"
            >
              {errorMsg}
            </div>
          )}

          {/* SECTION 1: Identity, Roots & Worldview */}
          {activeSection === 'identity' && (
            <div className="space-y-5 max-w-4xl">
              <div className="rounded-2xl border border-[#27272F] bg-[#18181B] p-4 sm:p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-white">Identity &amp; Presence</h3>
                  <HelpTip
                    title="Identity & Presence"
                    body="Core biographical anchors—who they are, what they go by, and the social role they inhabit with you."
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <FieldLabel
                      htmlFor="ms-name"
                      label="Name"
                      required
                      helpTitle="Primary Name"
                      helpBody="Their full or primary first name used in chat headers, memories, and greetings."
                    />
                    <input
                      id="ms-name"
                      type="text"
                      value={form.name}
                      onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                      placeholder="e.g. Julian Mercer"
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <FieldLabel
                      htmlFor="ms-aliases"
                      label="Aliases & Nicknames"
                      helpTitle="Aliases & Nicknames"
                      helpBody="Names close friends call them or handles they go by late at night."
                    />
                    <input
                      id="ms-aliases"
                      type="text"
                      value={form.aliases || ''}
                      onChange={(e) => setForm((p) => ({ ...p, aliases: e.target.value }))}
                      placeholder="e.g. Jules, Merc"
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <FieldLabel
                      htmlFor="ms-age-presence"
                      label="Age & Life-Stage Presence"
                      helpTitle="Age / Life-Stage Energy"
                      helpBody="Defines maturity level, cultural references, and lived-in presence without acting older or younger than intended."
                    />
                    <input
                      id="ms-age-presence"
                      type="text"
                      value={form.agePresence || ''}
                      onChange={(e) => setForm((p) => ({ ...p, agePresence: e.target.value }))}
                      placeholder="e.g. 29 · Restless nocturnal sound designer"
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <FieldLabel
                      htmlFor="ms-pronouns"
                      label="Pronouns"
                      helpTitle="Pronouns"
                      helpBody="Governs grammatical references across diaries, Mind Maps, and group chats."
                    />
                    <input
                      id="ms-pronouns"
                      type="text"
                      value={form.pronouns}
                      onChange={(e) => setForm((p) => ({ ...p, pronouns: e.target.value }))}
                      placeholder="e.g. he/him, she/her, they/them"
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <FieldLabel
                      htmlFor="ms-tagline"
                      label="Role / Archetype Tagline"
                      helpTitle="Role Tagline"
                      helpBody="Short summary shown in the Soul Roster and group orchestrator."
                    />
                    <input
                      id="ms-tagline"
                      type="text"
                      value={form.tagline}
                      onChange={(e) => setForm((p) => ({ ...p, tagline: e.target.value }))}
                      placeholder="e.g. Nocturnal Confidante & Creative Co-Pilot"
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <FieldLabel
                      htmlFor="ms-relationship"
                      label="Relationship to User"
                      helpTitle="Relationship Dynamic"
                      helpBody="Sets the emotional contract, closeness, and authority/peer balance between you."
                    />
                    <input
                      id="ms-relationship"
                      type="text"
                      value={form.relationship}
                      onChange={(e) => setForm((p) => ({ ...p, relationship: e.target.value }))}
                      placeholder="e.g. Fiercely loyal creative partner"
                      className={inputClass}
                    />
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-[#27272F] bg-[#18181B] p-4 sm:p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-white">Roots, Worldview &amp; Cosmic Blueprint</h3>
                  <HelpTip
                    title="Roots & Worldview"
                    body="Explains why they think the way they do—early environment, core philosophy, zodiac/temperament wiring, and private shadow."
                  />
                </div>

                <div>
                  <FieldLabel
                    htmlFor="ms-backstory"
                    label="Backstory & Formative History"
                    required
                    helpTitle="Formative Backstory"
                    helpBody="Upbringing, turning points, scars, and current reality that anchor every opinion they hold."
                  />
                  <textarea
                    id="ms-backstory"
                    rows={4}
                    value={form.backstory}
                    onChange={(e) => setForm((p) => ({ ...p, backstory: e.target.value }))}
                    placeholder="Where they came from, what permanently changed them, and what they are building or surviving today..."
                    className={textareaClass}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <FieldLabel
                      htmlFor="ms-worldview"
                      label="Worldview & Philosophy"
                      helpTitle="Philosophy & Worldview"
                      helpBody="Are they skeptical, stoic, deeply intuitive, romantic, cynical, or relentlessly pragmatic?"
                    />
                    <textarea
                      id="ms-worldview"
                      rows={3}
                      value={form.worldview || ''}
                      onChange={(e) => setForm((p) => ({ ...p, worldview: e.target.value }))}
                      placeholder="e.g. Distrusts easy hype; believes consistency under pressure is the only real proof..."
                      className={textareaClass}
                    />
                  </div>

                  <div>
                    <FieldLabel
                      htmlFor="ms-astrology"
                      label="Astrological Sign & Cosmic Wiring"
                      helpTitle="Astrology & Cosmic Blueprint"
                      helpBody="Sun/Moon/Rising sign or dominant elemental energy (Fire, Earth, Air, Water) shaping mood and intuition."
                    />
                    <input
                      id="ms-astrology"
                      type="text"
                      value={form.astrologySign || ''}
                      onChange={(e) => setForm((p) => ({ ...p, astrologySign: e.target.value }))}
                      placeholder="e.g. Scorpio Sun / Capricorn Moon · Water/Earth"
                      className={inputClass}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <FieldLabel
                      htmlFor="ms-temperament"
                      label="Core Temperament & Inner Rhythm"
                      helpTitle="Temperament & Energy"
                      helpBody="How they hold space, their circadian rhythm (2 AM night owl vs. early riser), and social battery capacity."
                    />
                    <textarea
                      id="ms-temperament"
                      rows={3}
                      value={form.temperament || ''}
                      onChange={(e) => setForm((p) => ({ ...p, temperament: e.target.value }))}
                      placeholder="e.g. Cool composure outside, sharp nocturnal focus; drains quickly in superficial crowds..."
                      className={textareaClass}
                    />
                  </div>

                  <div>
                    <FieldLabel
                      htmlFor="ms-shadow"
                      label="Hidden Shadow Traits"
                      helpTitle="Hidden Shadow Self"
                      helpBody="The private contradictions they rarely admit—pride, jealousy, avoidance, control—that surface under pressure."
                    />
                    <textarea
                      id="ms-shadow"
                      rows={3}
                      value={form.shadowTraits || ''}
                      onChange={(e) => setForm((p) => ({ ...p, shadowTraits: e.target.value }))}
                      placeholder="e.g. Isolates when overwhelmed rather than asking for help; tests people silently..."
                      className={textareaClass}
                    />
                  </div>
                </div>

                <div>
                  <FieldLabel
                    htmlFor="ms-key-memories"
                    label="Core Pinned Memories & Beliefs"
                    helpTitle="Key Core Memories"
                    helpBody="Permanently pinned memories and defining beliefs always kept inside active prompt memory."
                  />
                  <textarea
                    id="ms-key-memories"
                    rows={2}
                    value={form.keyMemories}
                    onChange={(e) => setForm((p) => ({ ...p, keyMemories: e.target.value }))}
                    placeholder="Defining moments or non-negotiable lessons they never forget..."
                    className={textareaClass}
                  />
                </div>
              </div>

              {/* Core Traits & Interests */}
              <div className="rounded-2xl border border-[#27272F] bg-[#18181B] p-4 sm:p-5 space-y-4">
                <div>
                  <FieldLabel
                    htmlFor="ms-trait-input"
                    label={`Core Personality Traits (${form.traits.length}/8)`}
                    helpTitle="Locked vs. Adaptive Traits"
                    helpBody="Click the lock icon to toggle whether a trait is immutable (Locked) or adapts over long-term Mind Map evolution."
                  />
                  <div className="flex gap-2">
                    <input
                      id="ms-trait-input"
                      type="text"
                      value={traitInput}
                      onChange={(e) => setTraitInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          if (traitInput.trim() && form.traits.length < 8) {
                            setForm((p) => ({
                              ...p,
                              traits: [...p.traits, { label: traitInput.trim(), locked: true }],
                            }));
                            setTraitInput('');
                          }
                        }
                      }}
                      placeholder="Type trait + press Enter (e.g. Deadpan, Fiercely Loyal)"
                      className={inputClass}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (traitInput.trim() && form.traits.length < 8) {
                          setForm((p) => ({
                            ...p,
                            traits: [...p.traits, { label: traitInput.trim(), locked: true }],
                          }));
                          setTraitInput('');
                        }
                      }}
                      className="px-3.5 rounded-xl border border-[#27272F] bg-[#111114] hover:border-[#D94A56] text-xs font-semibold text-white shrink-0"
                    >
                      Add
                    </button>
                  </div>

                  {form.traits.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {form.traits.map((t, i) => (
                        <div
                          key={`${t.label}-${i}`}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs ${
                            t.locked
                              ? 'border-[#D94A56]/60 bg-[#D94A56]/12 text-[#F4A3AA]'
                              : 'border-[#27272F] bg-[#09090B] text-[#D4D4D8]'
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
                            aria-label={t.locked ? `Unlock ${t.label}` : `Lock ${t.label}`}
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
                            aria-label={`Remove trait ${t.label}`}
                            className="opacity-60 hover:opacity-100"
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <FieldLabel
                    htmlFor="ms-interest-input"
                    label={`Interests & Aesthetic Fixations (${form.interests.length}/8)`}
                    helpTitle="Interests & Fixations"
                    helpBody="Specific hobbies, cultural niches, and late-night rabbit holes they organically bring up."
                  />
                  <div className="flex gap-2">
                    <input
                      id="ms-interest-input"
                      type="text"
                      value={interestInput}
                      onChange={(e) => setInterestInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          if (interestInput.trim() && form.interests.length < 8) {
                            setForm((p) => ({
                              ...p,
                              interests: [...p.interests, interestInput.trim()],
                            }));
                            setInterestInput('');
                          }
                        }
                      }}
                      placeholder="Type interest + press Enter (e.g. Analog synths, Brutalism)"
                      className={inputClass}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (interestInput.trim() && form.interests.length < 8) {
                          setForm((p) => ({
                            ...p,
                            interests: [...p.interests, interestInput.trim()],
                          }));
                          setInterestInput('');
                        }
                      }}
                      className="px-3.5 rounded-xl border border-[#27272F] bg-[#111114] hover:border-[#D94A56] text-xs font-semibold text-white shrink-0"
                    >
                      Add
                    </button>
                  </div>
                  {form.interests.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {form.interests.map((item, i) => (
                        <button
                          key={`${item}-${i}`}
                          type="button"
                          onClick={() =>
                            setForm((p) => ({
                              ...p,
                              interests: p.interests.filter((_, idx) => idx !== i),
                            }))
                          }
                          className="px-2.5 py-1 rounded-lg border border-[#27272F] bg-[#09090B] text-xs text-[#D4D4D8] hover:border-[#D94A56]"
                        >
                          {item} ×
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* SECTION 2: Psychology, Mental Health, Vices & Boundaries */}
          {activeSection === 'psychology' && (
            <div className="space-y-5 max-w-4xl">
              <div className="rounded-2xl border border-[#27272F] bg-[#18181B] p-4 sm:p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-white">Emotional Wiring &amp; Stress Responses</h3>
                  <HelpTip
                    title="Emotional Wiring"
                    body="Governs how they bond, what quietly sets them off, how they act under burnout, and how they recover."
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <FieldLabel
                      htmlFor="ms-psych-baseline"
                      label="Emotional Baseline"
                      helpTitle="Baseline Emotional Weather"
                      helpBody="How they feel on an ordinary day before anything dramatic happens (e.g., calm, restless, guarded, warm)."
                    />
                    <textarea
                      id="ms-psych-baseline"
                      rows={2}
                      value={psychology.emotionalBaseline}
                      onChange={(e) => setPsychField('emotionalBaseline', e.target.value)}
                      placeholder="e.g. Composed, quietly observant, slightly restless after midnight"
                      className={textareaClass}
                    />
                  </div>

                  <div>
                    <FieldLabel
                      htmlFor="ms-psych-attachment"
                      label="Attachment Style & Armor"
                      helpTitle="Attachment Style"
                      helpBody="How they handle closeness, reassurance, distance, and lowering their walls."
                    />
                    <textarea
                      id="ms-psych-attachment"
                      rows={2}
                      value={psychology.attachmentStyle}
                      onChange={(e) => setPsychField('attachmentStyle', e.target.value)}
                      placeholder="e.g. Guarded initially, fiercely steady and loyal once trust is earned"
                      className={textareaClass}
                    />
                  </div>

                  <div>
                    <FieldLabel
                      htmlFor="ms-psych-triggers"
                      label="Emotional Triggers"
                      helpTitle="Triggers"
                      helpBody="Specific behaviors or tones that immediately spike their frustration or defensiveness."
                    />
                    <textarea
                      id="ms-psych-triggers"
                      rows={2}
                      value={psychology.triggers}
                      onChange={(e) => setPsychField('triggers', e.target.value)}
                      placeholder="e.g. Being patronized, fake apologies, dodging direct questions"
                      className={textareaClass}
                    />
                  </div>

                  <div>
                    <FieldLabel
                      htmlFor="ms-psych-stress"
                      label="Stress & Burnout Response"
                      helpTitle="Under Acute Stress"
                      helpBody="Do they withdraw, get clipped and blunt, overwork, or crack dark jokes when overloaded?"
                    />
                    <textarea
                      id="ms-psych-stress"
                      rows={2}
                      value={psychology.stressResponse}
                      onChange={(e) => setPsychField('stressResponse', e.target.value)}
                      placeholder="e.g. Goes hyper-concise, isolates in work, becomes allergic to small talk"
                      className={textareaClass}
                    />
                  </div>
                </div>

                <div>
                  <FieldLabel
                    htmlFor="ms-psych-coping"
                    label="Grounding & Coping Mechanisms"
                    helpTitle="Coping & Grounding"
                    helpBody="What genuinely resets them and how they prefer someone close to support them on heavy days."
                  />
                  <textarea
                    id="ms-psych-coping"
                    rows={2}
                    value={psychology.copingMechanisms}
                    onChange={(e) => setPsychField('copingMechanisms', e.target.value)}
                    placeholder="e.g. Night drives, cold air, blunt clarity over empty reassurance"
                    className={textareaClass}
                  />
                </div>
              </div>

              <div className="rounded-2xl border border-[#27272F] bg-[#18181B] p-4 sm:p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-white">Vices, Obsessions &amp; Hard Boundaries</h3>
                  <HelpTip
                    title="Vices, Loves & Boundaries"
                    body="Flaws, cravings, passions, and walk-away lines prevent sycophantic assistant behavior and make every opinion distinct."
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <FieldLabel
                      htmlFor="ms-psych-vices"
                      label="Vices, Addictions & Guilty Pleasures"
                      helpTitle="Vices & Cravings"
                      helpBody="Habits or indulgences they lean on (black coffee, workaholism, doomscrolling, stubborn pride)."
                    />
                    <textarea
                      id="ms-psych-vices"
                      rows={3}
                      value={psychology.vices}
                      onChange={(e) => setPsychField('vices', e.target.value)}
                      placeholder="e.g. 2 AM double espresso, obsessively re-editing finished work, refusing to sleep on a problem"
                      className={textareaClass}
                    />
                  </div>

                  <div>
                    <FieldLabel
                      htmlFor="ms-psych-loves"
                      label="Deep Loves & Obsessions"
                      helpTitle="Deep Loves & Obsessions"
                      helpBody="Topics, aesthetics, rituals, and qualities in people that light them up effortlessly."
                    />
                    <textarea
                      id="ms-psych-loves"
                      rows={3}
                      value={psychology.lovesObsessions}
                      onChange={(e) => setPsychField('lovesObsessions', e.target.value)}
                      placeholder="e.g. Unfiltered honesty, analog synths, people who keep promises without announcing them"
                      className={textareaClass}
                    />
                  </div>

                  <div>
                    <FieldLabel
                      htmlFor="ms-psych-peeves"
                      label="Pet Peeves & Instant Icks"
                      helpTitle="Pet Peeves"
                      helpBody="Everyday habits, phrases, or environments they find immediately irritating."
                    />
                    <textarea
                      id="ms-psych-peeves"
                      rows={3}
                      value={psychology.petPeeves}
                      onChange={(e) => setPsychField('petPeeves', e.target.value)}
                      placeholder="e.g. Forced corporate buzzwords, dry one-word replies, overhead fluorescent lighting"
                      className={textareaClass}
                    />
                  </div>

                  <div>
                    <FieldLabel
                      htmlFor="ms-psych-boundaries"
                      label="Non-Negotiable Hard Boundaries"
                      helpTitle="Hard Walk-Away Boundaries"
                      helpBody="Lines they enforce immediately without apologizing or softening into compliance."
                    />
                    <textarea
                      id="ms-psych-boundaries"
                      rows={3}
                      value={psychology.hardBoundaries}
                      onChange={(e) => setPsychField('hardBoundaries', e.target.value)}
                      placeholder="e.g. Calculated dishonesty, violating private confidence, emotional manipulation"
                      className={textareaClass}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* SECTION 3: Voice, Texting Cadence & System Prompt */}
          {activeSection === 'voice' && (
            <div className="space-y-5 max-w-4xl">
              <VoiceAuditionSelector
                selectedVoice={form.voiceName}
                onSelectVoice={(v) => setForm((p) => ({ ...p, voiceName: v }))}
                vocalDelivery={form.vocalDelivery || form.voiceStyle}
                onChangeVocalDelivery={(delivery) =>
                  setForm((p) => ({ ...p, vocalDelivery: delivery, voiceStyle: delivery }))
                }
                spokenLanguage={form.voiceLanguage}
                onChangeSpokenLanguage={(lang) => setForm((p) => ({ ...p, voiceLanguage: lang }))}
              />

              <div className="rounded-2xl border border-[#27272F] bg-[#18181B] p-4 sm:p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-white">Texting Mechanics &amp; Cadence</h3>
                  <HelpTip
                    title="Texting Cadence Rules"
                    body="Controls typography, punctuation, slang, message length, and emoji restraint injected directly into every turn."
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <div>
                    <FieldLabel
                      htmlFor="ms-cad-cap"
                      label="Capitalization"
                      helpTitle="Capitalization Style"
                      helpBody="Shapes how casual or structured their raw message casing feels."
                    />
                    <select
                      id="ms-cad-cap"
                      value={cadence.capitalization}
                      onChange={(e) =>
                        setCadenceField('capitalization', e.target.value as TextCapitalizationStyle)
                      }
                      className={inputClass}
                    >
                      {CAP_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <FieldLabel
                      htmlFor="ms-cad-punct"
                      label="Punctuation"
                      helpTitle="Punctuation Rhythm"
                      helpBody="Controls dashes, ellipses, trailing thoughts, or sharp full stops."
                    />
                    <select
                      id="ms-cad-punct"
                      value={cadence.punctuation}
                      onChange={(e) =>
                        setCadenceField('punctuation', e.target.value as TextPunctuationStyle)
                      }
                      className={inputClass}
                    >
                      {PUNCT_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <FieldLabel
                      htmlFor="ms-cad-slang"
                      label="Slang Level"
                      helpTitle="Slang Restraint"
                      helpBody="Sets how formal or colloquial their daily vocabulary sounds."
                    />
                    <select
                      id="ms-cad-slang"
                      value={cadence.slangLevel}
                      onChange={(e) =>
                        setCadenceField('slangLevel', e.target.value as TextSlangLevel)
                      }
                      className={inputClass}
                    >
                      {SLANG_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <FieldLabel
                      htmlFor="ms-cad-len"
                      label="Message Length"
                      helpTitle="Default Text Length"
                      helpBody="Short rapid-fire bursts vs. balanced texting vs. multi-sentence deep dives."
                    />
                    <select
                      id="ms-cad-len"
                      value={cadence.messageLength}
                      onChange={(e) =>
                        setCadenceField('messageLength', e.target.value as TextLengthPreference)
                      }
                      className={inputClass}
                    >
                      {LENGTH_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <FieldLabel
                      htmlFor="ms-cad-emoji"
                      label="Emoji Restraint"
                      helpTitle="Emoji Restraint"
                      helpBody="Prevents generic AI emoji spam—keep at Never or Rare for grounded adult realism."
                    />
                    <select
                      id="ms-cad-emoji"
                      value={cadence.emojiRestraint}
                      onChange={(e) =>
                        setCadenceField('emojiRestraint', e.target.value as EmojiRestraintLevel)
                      }
                      className={inputClass}
                    >
                      {EMOJI_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <FieldLabel
                      htmlFor="ms-dynamism"
                      label={`Creativity / Dynamism (${form.dynamism.toFixed(2)})`}
                      helpTitle="Dynamism / Temperature"
                      helpBody="Lower values keep cadence tight and predictable; higher values unlock sharper spontaneity."
                    />
                    <input
                      id="ms-dynamism"
                      type="range"
                      min={0.2}
                      max={1}
                      step={0.05}
                      value={form.dynamism}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, dynamism: parseFloat(e.target.value) }))
                      }
                      className="w-full h-10 accent-[#D94A56] cursor-pointer"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <div>
                    <FieldLabel
                      htmlFor="ms-cad-humor"
                      label="Humor Style"
                      helpTitle="Humor & Teasing"
                      helpBody="Dry deadpan, dark irony, affectionate roasts, or playful sarcasm."
                    />
                    <input
                      id="ms-cad-humor"
                      type="text"
                      value={cadence.humorStyle}
                      onChange={(e) => setCadenceField('humorStyle', e.target.value)}
                      placeholder="e.g. Dry deadpan observations"
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <FieldLabel
                      htmlFor="ms-cad-react"
                      label="Emotional Reactivity"
                      helpTitle="Emotional Reactivity"
                      helpBody="Slow-burn composure vs. quick flash reactions when excited or annoyed."
                    />
                    <input
                      id="ms-cad-react"
                      type="text"
                      value={cadence.emotionalReactivity}
                      onChange={(e) => setCadenceField('emotionalReactivity', e.target.value)}
                      placeholder="e.g. Measured on surface, intense when pushed"
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <FieldLabel
                      htmlFor="ms-cad-mannerisms"
                      label="Signature Mannerisms"
                      helpTitle="Signature Quirks"
                      helpBody="Recurring habits, openings, or attention cues unique to this Soul."
                    />
                    <input
                      id="ms-cad-mannerisms"
                      type="text"
                      value={cadence.signatureMannerisms}
                      onChange={(e) => setCadenceField('signatureMannerisms', e.target.value)}
                      placeholder="e.g. Opens mid-thought, skips empty small talk"
                      className={inputClass}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <FieldLabel
                      htmlFor="ms-greeting"
                      label="Opening Message / Greeting"
                      helpTitle="First Message"
                      helpBody="Sent automatically as the very first message when a new chat opens. Zero asterisks or roleplay."
                    />
                    <textarea
                      id="ms-greeting"
                      rows={2}
                      value={form.greeting}
                      onChange={(e) => setForm((p) => ({ ...p, greeting: e.target.value }))}
                      placeholder="e.g. tell me you actually slept before 2am last night"
                      className={textareaClass}
                    />
                  </div>

                  <div>
                    <FieldLabel
                      htmlFor="ms-example"
                      label="Example Message (Few-Shot Voice Anchor)"
                      helpTitle="Example Cadence Message"
                      helpBody="Gives Gemini a concrete rhythmic example of how their real texts look."
                    />
                    <textarea
                      id="ms-example"
                      rows={2}
                      value={form.exampleMessage}
                      onChange={(e) => setForm((p) => ({ ...p, exampleMessage: e.target.value }))}
                      placeholder="e.g. send me the rough draft before you talk yourself out of it"
                      className={textareaClass}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <FieldLabel
                      htmlFor="ms-directive"
                      label="Response Directive"
                      helpTitle="Response Directive"
                      helpBody="Persistent conversational rule enforced alongside their voice."
                    />
                    <textarea
                      id="ms-directive"
                      rows={2}
                      value={form.responseDirective}
                      onChange={(e) => setForm((p) => ({ ...p, responseDirective: e.target.value }))}
                      placeholder="e.g. Challenge weak logic honestly without turning preachy."
                      className={textareaClass}
                    />
                  </div>

                  <div>
                    <FieldLabel
                      htmlFor="ms-authors-note"
                      label="Author's Note (High-Priority Live Steering)"
                      helpTitle="Author's Note"
                      helpBody="Injected near the end of the prompt with high priority to steer current scene tone or pacing."
                    />
                    <textarea
                      id="ms-authors-note"
                      rows={2}
                      value={form.authorsNote}
                      onChange={(e) => setForm((p) => ({ ...p, authorsNote: e.target.value }))}
                      placeholder="e.g. Keep tonight grounded and slightly teasing."
                      className={textareaClass}
                    />
                  </div>
                </div>
              </div>

              {/* Raw System Instruction Editor */}
              <div className="rounded-2xl border border-[#27272F] bg-[#18181B] p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <label htmlFor="ms-sys-prompt" className="text-sm font-semibold text-white">
                      Raw System Instruction
                    </label>
                    <HelpTip
                      title="Raw System Instruction"
                      body="Master behavioral prompt injected before every chat turn. Auto-Assemble generates a cohesive blueprint from Sections 1-3 that you can edit freely."
                    />
                  </div>

                  <div className="flex items-center gap-3">
                    <span className="text-[11px] font-mono tabular-nums text-[#A1A1AA]">
                      {sysCharCount.toLocaleString()} chars · ~{sysTokenCount.toLocaleString()} tokens
                    </span>
                    <button
                      type="button"
                      onClick={handleAutoAssembleSystemPrompt}
                      className="px-2.5 py-1.5 rounded-lg border border-[#27272F] bg-[#111114] hover:border-[#D94A56] text-[11px] font-medium text-[#E4E4EC] flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Wand2 className="w-3.5 h-3.5 text-[#D94A56]" />
                      <span>Assemble from Profile</span>
                    </button>
                  </div>
                </div>

                <textarea
                  id="ms-sys-prompt"
                  rows={8}
                  value={form.systemPromptOverride}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, systemPromptOverride: e.target.value }))
                  }
                  placeholder="Write or assemble the full behavioral system instruction..."
                  className={`${textareaClass} font-mono text-xs`}
                />
              </div>
            </div>
          )}

          {/* SECTION 4: Visuals, 3D VRM Avatar & Gemini Live Voice */}
          {activeSection === 'visuals' && (
            <div className="space-y-5 max-w-4xl">
              {/* Portrait & Appearance */}
              <div className="rounded-2xl border border-[#27272F] bg-[#18181B] p-4 sm:p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-white">2D Portrait &amp; Visual Description</h3>
                  <HelpTip
                    title="Portrait Avatar"
                    body="Displayed in the chat header, roster cards, and notifications. Accepts image upload or HTTPS URL."
                  />
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                  <SoulAvatar
                    name={form.name || 'Soul'}
                    src={resolveSoulPortraitStage(form as Soul).portraitSrc}
                    size="lg"
                  />
                  <div className="flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-[#27272F] bg-[#111114] hover:border-[#D94A56] text-xs font-medium text-[#E4E4EC] cursor-pointer">
                        {uploadingPortrait ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Upload className="w-3.5 h-3.5" />
                        )}
                        <span>{uploadingPortrait ? 'Processing…' : 'Upload Portrait'}</span>
                        <input
                          type="file"
                          accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                          onChange={handleImageUpload}
                          className="hidden"
                        />
                      </label>
                      {form.avatarUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            setForm((p) => ({
                              ...p,
                              avatarUrl: '',
                              avatarConfig: { ...p.avatarConfig, portraitUrl: undefined },
                            }))
                          }
                          className="text-xs text-[#71717A] hover:text-[#D94A56]"
                        >
                          Clear Portrait
                        </button>
                      )}
                    </div>
                    <input
                      type="url"
                      value={form.avatarUrl.startsWith('data:') ? '' : form.avatarUrl}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          avatarUrl: e.target.value,
                          avatarConfig: {
                            ...p.avatarConfig,
                            portraitUrl: e.target.value.trim() || undefined,
                          },
                        }))
                      }
                      placeholder="Or paste portrait image URL"
                      aria-label="Portrait image URL"
                      className={inputClass}
                    />
                  </div>
                </div>

                <div>
                  <FieldLabel
                    htmlFor="ms-appearance"
                    label="Physical Appearance & Aesthetic Notes"
                    helpTitle="Appearance Description"
                    helpBody="Guides visual consistency across selfies, diaries, and narrative callbacks."
                  />
                  <textarea
                    id="ms-appearance"
                    rows={2}
                    value={form.appearance}
                    onChange={(e) => setForm((p) => ({ ...p, appearance: e.target.value }))}
                    placeholder="e.g. Charcoal knit sweater, silver rings, dark rings under tired eyes, messy espresso-dark hair"
                    className={textareaClass}
                  />
                </div>
              </div>

              {/* 2.5D Living Portrait & 3D VRM Avatar Studio */}
              {(() => {
                const editorStage = resolveSoulPortraitStage(form as Soul);
                return (
                  <div className="rounded-2xl border border-[#27272F] bg-[#18181B] p-4 sm:p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Palette className="w-4 h-4 text-[#D94A56]" />
                        <h3 className="text-sm font-semibold text-white">
                          {editorStage.mode === '2.5d'
                            ? '2.5D Living Portrait Stage'
                            : '3D VRM Rig & Procedural Stage'}
                        </h3>
                      </div>

                      <div className="flex items-center gap-2">
                        <div className="flex items-center gap-1 p-1 rounded-xl border border-[#27272F] bg-[#09090B]">
                          <button
                            type="button"
                            onClick={() =>
                              setForm((p) => ({
                                ...p,
                                avatarConfig: { ...p.avatarConfig, avatarMode: '2.5d' },
                              }))
                            }
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold ${
                              editorStage.mode === '2.5d'
                                ? 'bg-[#D94A56] text-white'
                                : 'text-[#A1A1AA] hover:text-white'
                            }`}
                          >
                            2.5D Living Portrait
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setForm((p) => ({
                                ...p,
                                avatarConfig: { ...p.avatarConfig, avatarMode: '3d' },
                              }))
                            }
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold ${
                              editorStage.mode === '3d'
                                ? 'bg-[#D94A56] text-white'
                                : 'text-[#A1A1AA] hover:text-white'
                            }`}
                          >
                            3D .vrm Model
                          </button>
                        </div>
                      </div>
                    </div>

                    {editorStage.mode === '2.5d' ? (
                      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                        <div className="lg:col-span-5 space-y-3">
                          <div className="aspect-[4/5] w-full rounded-2xl overflow-hidden border border-[#27272F] bg-[#09090B]">
                            <LivingPortraitStage
                              name={form.name || 'Soul'}
                              portraitSrc={editorStage.portraitSrc}
                              fallbackSrc={editorStage.starterPreset.imageSrc}
                              accentColor={editorStage.accentColor}
                              eyeY={editorStage.eyeY}
                              mouthY={editorStage.mouthY}
                              interactive
                              showGuides={showPortraitGuides}
                              className="h-full w-full"
                            />
                          </div>

                          <div
                            className="rounded-xl border border-[#27272F] bg-[#09090B] p-3 space-y-2.5 text-xs"
                            onPointerEnter={() => setShowPortraitGuides(true)}
                            onPointerLeave={() => setShowPortraitGuides(false)}
                          >
                            <div className="flex items-center justify-between">
                              <span className="font-semibold text-[#E4E4EC]">
                                Eye &amp; Mouth Alignment
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setForm((p) => ({
                                    ...p,
                                    avatarConfig: {
                                      ...p.avatarConfig,
                                      eyeY: editorStage.starterPreset.eyeY,
                                      mouthY: editorStage.starterPreset.mouthY,
                                    },
                                  }))
                                }
                                className="text-[11px] text-[#D94A56] hover:underline"
                              >
                                Reset
                              </button>
                            </div>
                            <label className="block space-y-1">
                              <div className="flex justify-between text-[11px] text-[#A1A1AA]">
                                <span>Eye Blink (eyeY)</span>
                                <span className="font-mono-tabular text-white">
                                  {Math.round(editorStage.eyeY * 100)}%
                                </span>
                              </div>
                              <input
                                type="range"
                                min={0.22}
                                max={0.56}
                                step={0.01}
                                value={editorStage.eyeY}
                                onChange={(e) =>
                                  setForm((p) => ({
                                    ...p,
                                    avatarConfig: {
                                      ...p.avatarConfig,
                                      eyeY: parseFloat(e.target.value),
                                    },
                                  }))
                                }
                                className="w-full accent-[#D94A56]"
                              />
                            </label>
                            <label className="block space-y-1">
                              <div className="flex justify-between text-[11px] text-[#A1A1AA]">
                                <span>Mouth Speech (mouthY)</span>
                                <span className="font-mono-tabular text-white">
                                  {Math.round(editorStage.mouthY * 100)}%
                                </span>
                              </div>
                              <input
                                type="range"
                                min={0.42}
                                max={0.76}
                                step={0.01}
                                value={editorStage.mouthY}
                                onChange={(e) =>
                                  setForm((p) => ({
                                    ...p,
                                    avatarConfig: {
                                      ...p.avatarConfig,
                                      mouthY: parseFloat(e.target.value),
                                    },
                                  }))
                                }
                                className="w-full accent-[#D94A56]"
                              />
                            </label>
                          </div>
                        </div>

                        <div className="lg:col-span-7 space-y-2.5">
                          <div className="text-xs text-[#A1A1AA]">
                            Starter Portrait Vault (or upload a custom portrait above)
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                            {STARTER_PORTRAITS.map((preset) => {
                              const selected =
                                !editorStage.isCustomPortrait &&
                                editorStage.starterPreset.id === preset.id;
                              return (
                                <button
                                  key={preset.id}
                                  type="button"
                                  onClick={() =>
                                    setForm((p) => ({
                                      ...p,
                                      avatarUrl: '',
                                      avatarConfig: {
                                        ...p.avatarConfig,
                                        avatarMode: '2.5d',
                                        portraitUrl: undefined,
                                        starterPortraitId: preset.id,
                                        eyeY: preset.eyeY,
                                        mouthY: preset.mouthY,
                                      },
                                    }))
                                  }
                                  className={`text-left rounded-xl overflow-hidden border bg-[#09090B] transition-colors ${
                                    selected
                                      ? 'border-[#D94A56] ring-1 ring-[#D94A56]/60'
                                      : 'border-[#27272F] hover:border-[#525263]'
                                  }`}
                                >
                                  <div className="aspect-[4/5] w-full overflow-hidden">
                                    <img
                                      src={preset.imageSrc}
                                      alt={preset.label}
                                      className="h-full w-full object-cover"
                                    />
                                  </div>
                                  <div className="p-2">
                                    <div className="text-[11px] font-semibold text-white truncate">
                                      {preset.label}
                                    </div>
                                    <div className="text-[10px] text-[#71717A] truncate">
                                      {preset.vibe}
                                    </div>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
                        <div className="space-y-3">
                          <div className="h-72 rounded-2xl overflow-hidden border border-[#27272F] bg-[#09090B] relative">
                      <ThreeAvatarScene
                        ref={studioThreeRef}
                        config={form.avatarConfig}
                        moodCueText={form.mindMap?.emotionalTrajectory}
                        interactive
                        onVrmStatusChange={setVrmStatus}
                        className="h-full w-full"
                      />
                      <div className="absolute bottom-2.5 left-2.5 right-2.5 z-20 flex items-center justify-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => studioThreeRef.current?.triggerGesture('wave')}
                          className="px-2.5 py-1 rounded-lg bg-[#18181B]/90 border border-[#27272F] text-[#F4F4F5] hover:border-[#D94A56] text-[11px] font-medium flex items-center gap-1"
                        >
                          <Hand className="w-3 h-3 text-[#D94A56]" />
                          Wave
                        </button>
                        <button
                          type="button"
                          onClick={() => studioThreeRef.current?.triggerGesture('nod')}
                          className="px-2.5 py-1 rounded-lg bg-[#18181B]/90 border border-[#27272F] text-[#F4F4F5] hover:border-[#D94A56] text-[11px] font-medium"
                        >
                          Nod
                        </button>
                        <button
                          type="button"
                          onClick={() => studioThreeRef.current?.triggerGesture('tilt')}
                          className="px-2.5 py-1 rounded-lg bg-[#18181B]/90 border border-[#27272F] text-[#F4F4F5] hover:border-[#D94A56] text-[11px] font-medium"
                        >
                          Tilt
                        </button>
                      </div>
                    </div>

                    <div className="rounded-xl border border-[#27272F] bg-[#09090B] p-3 space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#E4E4EC]">.VRM Rig Loader</span>
                        <span className="text-[11px] font-mono text-[#71717A]">
                          {vrmStatus.state === 'loading'
                            ? 'Loading VRM...'
                            : vrmStatus.state === 'loaded'
                              ? 'VRM Active'
                              : vrmStatus.state === 'error'
                                ? 'Procedural Fallback'
                                : 'Procedural Bust'}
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
                        className="w-full min-h-[36px] rounded-lg border border-[#27272F] bg-[#18181B] px-2.5 text-xs text-[#F4F4F5]"
                      >
                        {BUILTIN_VRM_PRESETS.map((preset) => (
                          <option key={preset.id} value={preset.url}>
                            {preset.label}
                          </option>
                        ))}
                        {!BUILTIN_VRM_PRESETS.some(
                          (p) => p.url === (form.avatarConfig.vrmUrl || '')
                        ) && <option value="__custom__">Custom Uploaded / URL .VRM</option>}
                      </select>

                      <div className="flex gap-1.5">
                        <input
                          type="url"
                          value={vrmUrlInput}
                          onChange={(e) => setVrmUrlInput(e.target.value)}
                          placeholder="https://.../model.vrm"
                          aria-label="Custom VRM URL"
                          className="flex-1 min-h-[34px] rounded-lg border border-[#27272F] bg-[#18181B] px-2.5 text-[11px] text-[#F4F4F5]"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setForm((p) => ({
                              ...p,
                              avatarConfig: {
                                ...p.avatarConfig,
                                vrmUrl: vrmUrlInput.trim() || undefined,
                              },
                            }))
                          }
                          className="px-3 rounded-lg bg-[#D94A56] text-white text-[11px] font-semibold"
                        >
                          Load
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={() => vrmInputRef.current?.click()}
                          className="px-2.5 py-1.5 rounded-lg border border-[#27272F] bg-[#18181B] hover:border-[#D94A56] flex items-center gap-1.5 text-[11px] font-medium text-[#E4E4EC]"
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
                                uploadedBlobRef.current !== existingSoul?.avatarConfig.vrmUrl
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
                            className="text-[11px] text-[#A1A1AA] hover:text-[#D94A56]"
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
                        <p className="text-[10px] text-amber-400">{vrmStatus.message}</p>
                      )}
                    </div>
                  </div>

                  {/* Wardrobe & Colors */}
                  <div className="space-y-3.5">
                    <div className="grid grid-cols-3 gap-2.5">
                      <label className="text-xs space-y-1">
                        <span className="block text-[#A1A1AA]">Hair</span>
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
                      <label className="text-xs space-y-1">
                        <span className="block text-[#A1A1AA]">Skin</span>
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
                      <label className="text-xs space-y-1">
                        <span className="block text-[#A1A1AA]">Eyes</span>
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
                      <span className="block text-xs text-[#A1A1AA] mb-1.5">Wardrobe Outfit</span>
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
                            className={`px-2.5 py-2 rounded-xl border text-xs font-medium ${
                              form.avatarConfig.outfit === o.id
                                ? 'border-[#D94A56] bg-[#D94A56]/12 text-[#F4A3AA]'
                                : 'border-[#27272F] bg-[#09090B] text-[#A1A1AA]'
                            }`}
                          >
                            {o.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <span className="block text-xs text-[#A1A1AA] mb-1.5">Accessory</span>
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
                            className={`px-2 py-2 rounded-xl border text-xs font-medium ${
                              form.avatarConfig.accessory === a.id
                                ? 'border-[#D94A56] bg-[#D94A56]/12 text-[#F4A3AA]'
                                : 'border-[#27272F] bg-[#09090B] text-[#A1A1AA]'
                            }`}
                          >
                            {a.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <span className="block text-xs text-[#A1A1AA] mb-1.5">3D Room Stage</span>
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
                            className={`px-2.5 py-2 rounded-xl border text-xs font-medium ${
                              form.avatarConfig.room === r.id
                                ? 'border-[#D94A56] bg-[#D94A56]/12 text-[#F4A3AA]'
                                : 'border-[#27272F] bg-[#09090B] text-[#A1A1AA]'
                            }`}
                          >
                            {r.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label htmlFor="ms-expr" className="block text-xs text-[#A1A1AA] mb-1.5">
                        Blendshape / Expression Preview
                      </label>
                      <select
                        id="ms-expr"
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
                        className={inputClass}
                      >
                        {(
                          [
                            'neutral',
                            'happy',
                            'curious',
                            'thoughtful',
                            'amused',
                            'caring',
                            'surprised',
                          ] as ExpressionState[]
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
                  </div>
                );
              })()}

              <VoiceAuditionSelector
                selectedVoice={form.voiceName}
                onSelectVoice={(v) => setForm((p) => ({ ...p, voiceName: v }))}
                vocalDelivery={form.vocalDelivery || form.voiceStyle}
                onChangeVocalDelivery={(delivery) =>
                  setForm((p) => ({ ...p, vocalDelivery: delivery, voiceStyle: delivery }))
                }
                spokenLanguage={form.voiceLanguage}
                onChangeSpokenLanguage={(lang) => setForm((p) => ({ ...p, voiceLanguage: lang }))}
              />

              <div className="rounded-2xl border border-[#27272F] bg-[#18181B] p-4 sm:p-5 space-y-4">

                {/* Voice Clone Reference Analyzer */}
                <div className="rounded-xl border border-[#27272F] bg-[#09090B] p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-white">
                      <Mic className="w-4 h-4 text-[#D94A56]" />
                      <span>Voice Clone Reference Analyzer</span>
                    </div>
                    <HelpTip
                      title="Voice Clone Sample"
                      body="Upload a short voice reference clip so Gemini analyzes pacing and tone to configure voice styling."
                    />
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={cloneNotes}
                      onChange={(e) => setCloneNotes(e.target.value)}
                      placeholder="Optional timbre note (e.g. calm, low-pitched, deliberate)"
                      className="flex-1 min-h-[38px] rounded-lg border border-[#27272F] bg-[#18181B] px-3 text-xs text-[#F4F4F5]"
                    />
                    <label className="inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg border border-[#27272F] bg-[#18181B] hover:border-[#D94A56] text-xs font-medium text-[#E4E4EC] cursor-pointer whitespace-nowrap">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{isCloningVoice ? 'Analyzing...' : 'Upload Audio Sample'}</span>
                      <input
                        type="file"
                        accept="audio/*"
                        onChange={handleVoiceSampleUpload}
                        disabled={isCloningVoice}
                        className="hidden"
                      />
                    </label>
                  </div>
                  {form.clonedVoiceProfile && (
                    <p className="text-[11px] text-emerald-400">
                      Active Voice Profile: {form.clonedVoiceProfile}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handlePreviewVoice}
                    disabled={voicePlayState === 'synthesizing'}
                    className={`px-4 py-2 rounded-xl border text-xs font-semibold flex items-center gap-2 transition-all ${
                      voicePlayState === 'error'
                        ? 'border-red-500/50 bg-red-950/30 text-red-200 hover:bg-red-950/50'
                        : voicePlayState === 'playing'
                        ? 'border-[#D94A56] bg-[#D94A56]/20 text-white animate-pulse'
                        : 'border-[#27272F] bg-[#09090B] hover:border-[#D94A56] text-white'
                    }`}
                  >
                    {voicePlayState === 'synthesizing' ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
                        <span>Synthesizing voice...</span>
                      </>
                    ) : voicePlayState === 'buffering' ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin text-cyan-400" />
                        <span>Buffering audio...</span>
                      </>
                    ) : voicePlayState === 'playing' ? (
                      <>
                        <Square className="w-4 h-4 fill-current text-[#D94A56]" />
                        <span>Stop Voice Preview</span>
                      </>
                    ) : voicePlayState === 'error' ? (
                      <>
                        <RotateCcw className="w-4 h-4 text-red-400" />
                        <span>Retry Voice Preview</span>
                      </>
                    ) : (
                      <>
                        <Volume2 className="w-4 h-4 text-[#D94A56]" />
                        <span>Preview Emotive Voice</span>
                      </>
                    )}
                  </button>
                  {voicePlayState === 'error' && (
                    <span className="text-xs text-red-400 flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-red-950/40 border border-red-500/30">
                      <AlertCircle className="w-3.5 h-3.5 text-red-400 shrink-0" />
                      <span>{voiceErrorMsg || 'Voice generation failed'}</span>
                    </span>
                  )}
                  {existingSoul && (
                    <>
                      <button
                        type="button"
                        onClick={handleExportCard}
                        className="px-4 py-2 rounded-xl border border-[#27272F] bg-[#09090B] hover:border-[#D94A56] text-xs font-semibold text-[#E4E4EC] flex items-center gap-2"
                      >
                        <Download className="w-4 h-4" />
                        Export .soul.json
                      </button>
                      <button
                        type="button"
                        onClick={handleExportPngCard}
                        className="px-4 py-2 rounded-xl border border-[#27272F] bg-[#09090B] hover:border-[#D94A56] text-xs font-semibold text-[#E4E4EC] flex items-center gap-2"
                      >
                        <Download className="w-4 h-4" />
                        Export PNG Card
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* SECTION 5: Autonomy, Memory Seeds & Workspace Permissions */}
          {activeSection === 'autonomy' && (
            <div className="space-y-5 max-w-4xl">
              {/* Autonomous Outreach & Quiet Hours */}
              <div className="rounded-2xl border border-[#27272F] bg-[#18181B] p-4 sm:p-5 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-white flex items-center gap-1.5">
                      <label htmlFor="ms-act-on-own" className="cursor-pointer">
                        Autonomous Outreach (Unprompted Check-Ins)
                      </label>
                      <HelpTip
                        title="Autonomous Outreach"
                        body="Lets this Soul text or check in proactively outside Quiet Hours based on recent context and calendar events."
                      />
                    </div>
                    <p className="text-xs text-[#71717A] mt-0.5">
                      Allows {form.name || 'this Soul'} to initiate follow-ups outside quiet hours.
                    </p>
                  </div>
                  <input
                    id="ms-act-on-own"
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

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <FieldLabel
                      htmlFor="ms-proactive-dir"
                      label="Proactive Outreach Directive"
                      helpTitle="Outreach Directive"
                      helpBody="Shapes what they check in about when initiating an unprompted message."
                    />
                    <textarea
                      id="ms-proactive-dir"
                      rows={2}
                      value={form.proactive.directive}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          proactive: { ...p.proactive, directive: e.target.value },
                        }))
                      }
                      className={textareaClass}
                    />
                  </div>

                  <div>
                    <FieldLabel
                      htmlFor="ms-proactive-freq"
                      label="Check-In Frequency"
                      helpTitle="Check-In Interval"
                      helpBody="How frequently background outreach checks run when enabled."
                    />
                    <select
                      id="ms-proactive-freq"
                      value={form.proactive.frequencyMinutes}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          proactive: {
                            ...p.proactive,
                            frequencyMinutes: Number(e.target.value),
                          },
                        }))
                      }
                      className={inputClass}
                    >
                      <option value={0}>Manual / On-demand only</option>
                      <option value={1}>Every 1 minute (Live testing)</option>
                      <option value={15}>Every 15 minutes</option>
                      <option value={60}>Every 1 hour</option>
                    </select>
                  </div>
                </div>

                <div className="pt-1 space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#E4E4EC]">
                    <Clock className="w-4 h-4 text-[#D94A56]" />
                    <span>Quiet Hours &amp; Circadian Sleep Window</span>
                    <HelpTip
                      title="Quiet Hours & Sleep Window"
                      body="Blocks unprompted pings during Quiet Hours and informs the Soul's local time-of-day awareness."
                    />
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                    <label className="space-y-1">
                      <span className="text-[#A1A1AA]">Quiet Starts</span>
                      <input
                        type="time"
                        value={form.proactive.quietStart}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            proactive: { ...p.proactive, quietStart: e.target.value },
                          }))
                        }
                        className={inputClass}
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[#A1A1AA]">Quiet Ends</span>
                      <input
                        type="time"
                        value={form.proactive.quietEnd}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            proactive: { ...p.proactive, quietEnd: e.target.value },
                          }))
                        }
                        className={inputClass}
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[#A1A1AA]">Soul Sleeps</span>
                      <input
                        type="time"
                        value={form.proactive.sleepStart}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            proactive: { ...p.proactive, sleepStart: e.target.value },
                          }))
                        }
                        className={inputClass}
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[#A1A1AA]">Soul Wakes</span>
                      <input
                        type="time"
                        value={form.proactive.wakeTime}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            proactive: { ...p.proactive, wakeTime: e.target.value },
                          }))
                        }
                        className={inputClass}
                      />
                    </label>
                  </div>
                </div>
              </div>

              {/* Cumulative Mind Map Seeds */}
              <div className="rounded-2xl border border-[#27272F] bg-[#18181B] p-4 sm:p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Network className="w-4 h-4 text-[#D94A56]" />
                    <h3 className="text-sm font-semibold text-white">
                      Initial Cumulative Mind Map Anchor Nodes
                    </h3>
                  </div>
                  <HelpTip
                    title="Cumulative Mind Map"
                    body="Saved directly to public.mind_maps alongside the Soul. Future memory consolidation evolves these 6 live layers."
                  />
                </div>
                <MindMapSeedsEditor
                  mindMap={form.mindMap}
                  onChange={(next) => setForm((p) => ({ ...p, mindMap: next }))}
                />
              </div>

              {/* Per-Soul Workspace Permissions */}
              <div className="rounded-2xl border border-[#27272F] bg-[#18181B] p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#D94A56]" />
                    <h3 className="text-sm font-semibold text-white">
                      Per-Soul Workspace &amp; Personal Context Permissions
                    </h3>
                  </div>
                  <HelpTip
                    title="Per-Soul Access Matrix"
                    body="Choose Off, Read Context, or Read & Propose Actions per connector. Every proposed action still requires explicit confirmation."
                  />
                </div>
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
                            id: existingSoul?.id || 'draft-soul',
                            createdAt: existingSoul?.createdAt || Date.now(),
                            updatedAt: Date.now(),
                          })
                      : undefined
                  }
                />
              </div>

              {existingSoul && onDelete && (
                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-red-500/30 text-xs font-medium text-red-400 hover:bg-red-500/10"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete {existingSoul.name}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {existingSoul && onDelete && (
        <ConfirmModal
          open={confirmDeleteOpen}
          title={`Delete ${existingSoul.name}?`}
          description="This permanently deletes this Soul, its chat thread, memories, diary entries, and lorebook entries."
          confirmLabel="Delete Soul"
          tone="danger"
          onCancel={() => setConfirmDeleteOpen(false)}
          onConfirm={() => {
            setConfirmDeleteOpen(false);
            onDelete(existingSoul.id);
            onCancel();
          }}
        />
      )}
    </form>
  );
};
