import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Code2,
  Edit3,
  ExternalLink,
  Film,
  GitBranch,
  Globe,
  ImagePlus,
  Layers,
  Loader2,
  MessageSquarePlus,
  Mic,
  MicOff,
  MoreVertical,
  PanelRightOpen,
  Phone,
  Plus,
  RefreshCw,
  Reply,
  RotateCcw,
  Send,
  Sliders,
  Smile,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Video,
  Volume2,
  VolumeX,
  Wand2,
  X,
} from 'lucide-react';
import { VoiceNotePlayer } from './VoiceNotePlayer';
import { streamingAudioQueue } from '../utils/streamingAudioQueue';
import type {
  AppSettings,
  CalendarEvent,
  ChatBranch,
  ChatMessage,
  ChatShortcut,
  DisplayPreset,
  GroupRoom,
  JournalEntry,
  MemoryItem,
  PersonalContextHubState,
  ProposedActionPayload,
  Soul,
  UserPersona,
} from '../types/soul';
import { tryUploadSoulAsset } from '../services/supabaseStorageService';
import {
  buildGeminiContents,
  buildSoulSystemInstruction,
  buildTimeAwarenessContext,
  extractUrls,
  getActiveMessageText,
  inferExpressionFromText,
  isWithinQuietHours,
  matchJournalEntries,
  retrieveRelevantMemories,
} from '../utils/memoryEngine';
import {
  compileLiveSoulContext,
  parseActionProposalsFromReply,
  resolveSoulPermissions,
} from '../utils/liveContextCompiler';
import {
  completeGoogleTask,
  createGmailDraft,
  createGoogleCalendarEvent,
  createGoogleTask,
  getWorkspaceSnapshot,
  isValidEmailAddress,
  sanitizeEmailRecipient,
  sendGmailMessage,
} from '../services/workspaceContextService';
import {
  MAX_AUTONOMOUS_TURNS_PER_SOUL,
  canSoulSpeakAutonomously,
  countAutonomousTurnsSinceUser,
  getEligibleAutonomousSouls,
  pickNextRoundRobinSoul,
  resolveDirectTargetSouls,
} from '../utils/groupOrchestrator';
import {
  choreographSelfieScene,
  embedTexts,
  fetchProactiveThoughtOrOutreach,
  fetchSoulReaction,
  fetchUrlPreview,
  orchestrateGroupTurn,
  streamSoulReply,
  synthesizeSoulVoice,
  transcribeVoiceNote,
  type RetryStatusInfo,
} from '../services/geminiClient';
import { uid } from '../hooks/useSoulEngineStore';
import { resolveSoulPortraitStage } from '../data/starterPortraits';
import { uploadOrCompressPortrait } from '../utils/assetUpload';
import { ActionProposalCard } from './ActionProposalCard';
import { ConfirmModal } from './ConfirmModal';
import { HelpTip } from './HelpTip';
import { LivingPortraitStage } from './LivingPortraitStage';
import { SoulAvatar } from './SoulAvatar';
import { ThreeAvatarScene, type ThreeAvatarHandle } from './ThreeAvatarScene';

interface ChatViewProps {
  activeSoul: Soul | null;
  activeGroup: GroupRoom | null;
  souls: Soul[];
  messages: ChatMessage[];
  branches: ChatBranch[];
  memories: MemoryItem[];
  journals: JournalEntry[];
  calendarEvents: CalendarEvent[];
  persona: UserPersona;
  shortcuts: ChatShortcut[];
  settings: AppSettings;
  personalContext?: PersonalContextHubState;
  onAppendMessage: (
    target: { type: 'soul'; soulId: string } | { type: 'group'; groupId: string },
    message: ChatMessage
  ) => void;
  onUpdateMessage: (
    target: { type: 'soul'; soulId: string } | { type: 'group'; groupId: string },
    messageId: string,
    updater: (msg: ChatMessage) => ChatMessage
  ) => void;
  onDeleteMessage: (
    target: { type: 'soul'; soulId: string } | { type: 'group'; groupId: string },
    messageId: string
  ) => void;
  onCreateBranch: (soulId: string, messageId: string, title?: string) => void;
  onSwitchBranch: (branchId: string) => void;
  onRewindToMessage: (
    target: { type: 'soul'; soulId: string } | { type: 'group'; groupId: string },
    messageId: string
  ) => void;
  onResetThread: (soulId: string) => void;
  onClearGroupMessages: (groupId: string) => void;
  onUpdateSoulPatch: (soulId: string, patch: Partial<Soul>) => void;
  onUpdateGroupRoom: (groupId: string, patch: Partial<GroupRoom>) => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onOpenSoulEditor: (soul: Soul) => void;
  onOpenInspectContext?: (soul: Soul) => void;
  onCreateNewSoul: () => void;
  onOpenCommunity: () => void;
  onOpenCall: (withVideo: boolean) => void;
  onToggleInspector: () => void;
  onAutoConsolidate: (soul: Soul, recentMessages: ChatMessage[]) => void;
  onOutreachDispatched?: (soul: Soul, previewText: string, messageId: string) => void;
}

const REACTION_CHOICES = ['❤️', '😂', '😮', '🔥', '👍', '🥺'];

const BUILTIN_SLASH_COMMANDS = [
  { command: '/ooc', label: 'OOC Scene Direction', hint: 'Inject high-priority scene cue' },
  { command: '/note', label: 'Save Shared Note', hint: 'Append directly to shared notes' },
  { command: '/selfie', label: 'Snap AI Selfie', hint: 'Generate a studio selfie now' },
  { command: '/video', label: 'Video Selfie Loop', hint: 'Record short 3D selfie loop' },
];

export const ChatView: React.FC<ChatViewProps> = ({
  activeSoul,
  activeGroup,
  souls,
  messages,
  branches,
  memories,
  journals,
  calendarEvents,
  persona,
  shortcuts,
  settings,
  personalContext,
  onAppendMessage,
  onUpdateMessage,
  onDeleteMessage,
  onCreateBranch,
  onSwitchBranch,
  onResetThread,
  onClearGroupMessages,
  onUpdateSoulPatch,
  onUpdateGroupRoom,
  onUpdateSettings,
  onOpenSoulEditor,
  onOpenInspectContext,
  onCreateNewSoul,
  onOpenCommunity,
  onOpenCall,
  onToggleInspector,
  onAutoConsolidate,
  onOutreachDispatched,
}) => {
  const [draft, setDraft] = useState('');
  const [oocMode, setOocMode] = useState(false);
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [pendingImageUrl, setPendingImageUrl] = useState<string | null>(null);
  const [attachOpen, setAttachOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [wandPromptOpen, setWandPromptOpen] = useState(false);
  const [wandPrompt, setWandPrompt] = useState('');
  const [coupleCapturePending, setCoupleCapturePending] = useState(false);
  const [thoughtBubble, setThoughtBubble] = useState<string | null>(null);
  const [arMode, setArMode] = useState(false);

  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [streamingSpeaker, setStreamingSpeaker] = useState<Soul | null>(null);
  const [retryStatus, setRetryStatus] = useState<RetryStatusInfo | null>(null);
  const [queuedCount, setQueuedCount] = useState(0);
  const [isCapturingSelfie, setIsCapturingSelfie] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [reactPickerMsgId, setReactPickerMsgId] = useState<string | null>(null);
  const [playingMsgId, setPlayingMsgId] = useState<string | null>(null);
  const [loadingTtsId, setLoadingTtsId] = useState<string | null>(null);
  const [msgAudioStates, setMsgAudioStates] = useState<
    Record<string, { state: 'idle' | 'synthesizing' | 'buffering' | 'playing' | 'error'; error?: string }>
  >({});
  const [isGeneratingVoiceNote, setIsGeneratingVoiceNote] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const isProcessingRef = useRef(false);
  const latestMessagesRef = useRef<ChatMessage[]>(messages);
  latestMessagesRef.current = messages;
  const pendingTurnQueueRef = useRef<
    Array<{
      targetKey: string;
      text: string;
      replyToId?: string;
      oocDirective?: string;
    }>
  >([]);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const playbackSeqRef = useRef(0);
  const activeStreamingMsgIdRef = useRef<string | null>(null);
  const spokenAutoReplyKeysRef = useRef<Set<string>>(new Set());
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const activeGroupRef = useRef(activeGroup);
  activeGroupRef.current = activeGroup;
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const scrollAnchorRef = useRef<HTMLDivElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const coupleInputRef = useRef<HTMLInputElement | null>(null);
  const stagePortraitInputRef = useRef<HTMLInputElement | null>(null);
  const threeRef = useRef<ThreeAvatarHandle | null>(null);
  const studioCaptureRef = useRef<ThreeAvatarHandle | null>(null);
  const menuWrapRef = useRef<HTMLDivElement | null>(null);
  const [uploadingStagePortrait, setUploadingStagePortrait] = useState(false);

  const stageInfo = useMemo(() => resolveSoulPortraitStage(activeSoul), [activeSoul]);

  const handleStagePortraitUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeSoul) return;
    e.target.value = '';
    setUploadingStagePortrait(true);
    setErrorMsg(null);
    try {
      const result = await uploadOrCompressPortrait(file, { soulId: activeSoul.id });
      onUpdateSoulPatch(activeSoul.id, {
        avatarUrl: result.url,
        avatarConfig: {
          ...activeSoul.avatarConfig,
          avatarMode: '2.5d',
          portraitUrl: result.url,
        },
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not upload portrait image.'
      );
    } finally {
      setUploadingStagePortrait(false);
    }
  };

  const target = useMemo(() => {
    if (activeGroup) return { type: 'group', groupId: activeGroup.id } as const;
    if (activeSoul) return { type: 'soul', soulId: activeSoul.id } as const;
    return null;
  }, [activeGroup, activeSoul]);

  const activeTargetKeyRef = useRef<string | null>(null);
  activeTargetKeyRef.current = target
    ? target.type === 'soul'
      ? `soul:${target.soulId}`
      : `group:${target.groupId}`
    : null;

  const soulsById = useMemo(() => {
    const map: Record<string, Soul> = {};
    for (const s of souls) map[s.id] = s;
    return map;
  }, [souls]);

  const groupSouls = useMemo(() => {
    if (!activeGroup) return [];
    return activeGroup.soulIds.map((id) => soulsById[id]).filter(Boolean);
  }, [activeGroup, soulsById]);

  const soulBranches = useMemo(
    () => (activeGroup || !activeSoul ? [] : branches.filter((b) => b.soulId === activeSoul.id)),
    [branches, activeSoul, activeGroup]
  );

  const slashSuggestions = useMemo(() => {
    if (!draft.startsWith('/') || draft.includes(' ')) return [];
    const q = draft.toLowerCase();
    const combined = [
      ...BUILTIN_SLASH_COMMANDS.map((c) => ({ ...c, prompt: '' })),
      ...shortcuts.map((s) => ({
        command: s.command,
        label: s.label,
        hint: s.prompt,
        prompt: s.prompt,
      })),
    ];
    return combined.filter((item) => item.command.toLowerCase().startsWith(q));
  }, [draft, shortcuts]);

  const mentionSuggestions = useMemo(() => {
    if (!activeGroup || groupSouls.length === 0) return [];
    const match = draft.match(/(?:^|\s)@([^\s]*)$/);
    if (!match) return [];
    const q = match[1].toLowerCase();
    return groupSouls.filter((s) => s.name.toLowerCase().includes(q));
  }, [draft, activeGroup, groupSouls]);

  useEffect(() => {
    scrollAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, streamingText]);

  useEffect(() => {
    abortRef.current?.abort();
    pendingTurnQueueRef.current = [];
    playbackSeqRef.current += 1;
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    setPlayingMsgId(null);
    setLoadingTtsId(null);
    setQueuedCount(0);
    setRetryStatus(null);
    setErrorMsg(null);
    setEditingId(null);
    setReplyTo(null);
    setThoughtBubble(null);
    setMenuOpen(false);
    setAttachOpen(false);
  }, [activeSoul?.id, activeGroup?.id]);

  useEffect(() => {
    return () => {
      playbackSeqRef.current += 1;
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (menuWrapRef.current && !menuWrapRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [menuOpen]);

  // Autonomous "Act on its own" proactive scheduler respecting quiet hours + PWA notifications
  useEffect(() => {
    if (
      activeGroup ||
      !activeSoul ||
      !target ||
      !activeSoul.proactive.actOnItsOwn ||
      !activeSoul.proactive.frequencyMinutes
    ) {
      return;
    }

    const ms = Math.max(1, activeSoul.proactive.frequencyMinutes) * 60000;
    const timer = window.setInterval(async () => {
      if (isStreaming || isCapturingSelfie) return;
      if (isWithinQuietHours(activeSoul.proactive.quietStart, activeSoul.proactive.quietEnd)) {
        return;
      }
      try {
        const recentTranscript = messages
          .slice(-4)
          .map((m) => getActiveMessageText(m))
          .join('\n');
        const timeCtx = buildTimeAwarenessContext({
          lastMessageAt: messages[messages.length - 1]?.createdAt,
          sleepStart: activeSoul.proactive.sleepStart,
          wakeTime: activeSoul.proactive.wakeTime,
          calendarEvents: calendarEvents.filter((c) => c.soulId === activeSoul.id),
        });

        const roll = Math.random();
        if (activeSoul.proactive.allowSelfies && roll < 0.25) {
          await handleSelfieAction('autoselfie');
          return;
        }

        const res = await fetchProactiveThoughtOrOutreach({
          soulName: activeSoul.name,
          userName: persona.name,
          mood: activeSoul.mindMap.emotionalTrajectory || 'Calm',
          directive: activeSoul.proactive.directive,
          timeSummary: timeCtx.summaryLine,
          mode: 'outreach',
          recentTranscript,
        });

        if (res.message) {
          let audioUrl: string | undefined;
          if (activeSoul.proactive.allowVoiceNotes && roll >= 0.25 && roll < 0.5) {
            try {
              audioUrl = await synthesizeSoulVoice({
                text: res.message,
                voiceName: activeSoul.voiceName,
                voiceStyle: activeSoul.voiceStyle,
                vocalDelivery: activeSoul.vocalDelivery || activeSoul.voiceStyle,
                emotive: true,
                clonedVoiceProfile: activeSoul.clonedVoiceProfile,
                voiceLanguage: activeSoul.voiceLanguage,
              });
            } catch {
              // fallback cleanly to text
            }
          }
          const msgId = uid('msg');
          onAppendMessage(target, {
            id: msgId,
            role: 'soul',
            speakerSoulId: activeSoul.id,
            variants: [res.message],
            activeVariantIndex: 0,
            createdAt: Date.now(),
            ...(audioUrl ? { audioUrl } : {}),
          });
          onOutreachDispatched?.(activeSoul, res.message, msgId);
        }
      } catch {
        // silent background check-in skip on transient error
      }
    }, ms);

    return () => window.clearInterval(timer);
  }, [
    activeGroup,
    activeSoul?.id,
    activeSoul?.proactive.actOnItsOwn,
    activeSoul?.proactive.frequencyMinutes,
    activeSoul?.proactive.quietStart,
    activeSoul?.proactive.quietEnd,
    activeSoul?.proactive.allowSelfies,
    activeSoul?.proactive.allowVoiceNotes,
    isStreaming,
    isCapturingSelfie,
  ]);

  useEffect(() => {
    streamingAudioQueue.setStatusCallback((info) => {
      const msgId = activeStreamingMsgIdRef.current;
      if (!msgId) {
        if (info.state === 'idle') {
          setPlayingMsgId(null);
          setLoadingTtsId(null);
        }
        return;
      }

      if (info.state === 'playing') {
        setPlayingMsgId(msgId);
        setLoadingTtsId(null);
        setMsgAudioStates((prev) => ({
          ...prev,
          [msgId]: { state: 'playing' },
        }));
      } else if (info.state === 'buffering') {
        setLoadingTtsId(msgId);
        setMsgAudioStates((prev) => ({
          ...prev,
          [msgId]: { state: 'buffering' },
        }));
      } else if (info.state === 'synthesizing') {
        setLoadingTtsId(msgId);
        setMsgAudioStates((prev) => ({
          ...prev,
          [msgId]: { state: 'synthesizing' },
        }));
      } else if (info.state === 'error') {
        setPlayingMsgId(null);
        setLoadingTtsId(null);
        setMsgAudioStates((prev) => ({
          ...prev,
          [msgId]: { state: 'error', error: info.errorMessage || 'Audio playback failed' },
        }));
      } else if (info.state === 'idle') {
        setPlayingMsgId((curr) => (curr === msgId ? null : curr));
        setLoadingTtsId((curr) => (curr === msgId ? null : curr));
        setMsgAudioStates((prev) => {
          if (
            prev[msgId]?.state === 'playing' ||
            prev[msgId]?.state === 'buffering' ||
            prev[msgId]?.state === 'synthesizing'
          ) {
            return { ...prev, [msgId]: { state: 'idle' } };
          }
          return prev;
        });
      }
    });

    return () => {
      streamingAudioQueue.stop();
    };
  }, []);

  // Empty Workspace State (0 Souls & 0 Active Groups)
  if (!activeSoul && !activeGroup) {
    return (
      <div className="flex flex-col items-center justify-center h-full px-6 text-center bg-[#FAF8F5] dark:bg-[#0E0E11] text-[#1A1715] dark:text-[#F2F2F5]">
        <div className="max-w-lg space-y-5">
          <div className="mx-auto h-14 w-14 rounded-2xl bg-[#D94A56]/15 border border-[#D94A56]/30 flex items-center justify-center text-[#D94A56]">
            <Sparkles className="w-7 h-7" />
          </div>
          <div className="space-y-2">
            <h1 className="font-display text-2xl font-semibold tracking-tight">
              Welcome to Soul Engine
            </h1>
            <p className="text-sm text-[#6B635B] dark:text-[#9898A6] leading-relaxed">
              Your workspace starts completely clean. Build a fine-tuned Soul from scratch,
              start with a template, or import a character card to begin texting.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={onCreateNewSoul}
              className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-[#D94A56] text-white text-sm font-semibold whitespace-nowrap flex items-center justify-center gap-2 hover:bg-[#C33B47] transition-colors"
            >
              <Plus className="w-4 h-4 shrink-0" />
              Open Guided Soul Studio
            </button>
            <button
              type="button"
              onClick={onOpenCommunity}
              className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl border border-[#E6E1DA] dark:border-[#272730] bg-white dark:bg-[#16161B] text-sm font-medium whitespace-nowrap flex items-center justify-center gap-2 hover:border-[#D94A56]"
            >
              <Upload className="w-4 h-4 text-[#D94A56] shrink-0" />
              Import Card / Community
            </button>
          </div>
        </div>
      </div>
    );
  }

  const fallbackSoul = activeSoul || groupSouls[0] || souls[0];

  const cancelActivePipeline = () => {
    pendingTurnQueueRef.current = [];
    setQueuedCount(0);
    setRetryStatus(null);
    abortRef.current?.abort();
    streamingAudioQueue.stop();
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    activeStreamingMsgIdRef.current = null;
    setPlayingMsgId(null);
    setLoadingTtsId(null);
  };

  const generateResponseForSoul = async (
    speaker: Soul,
    historyMessages: ChatMessage[],
    queryHint: string,
    options?: {
      regenerateMessageId?: string;
      oocDirective?: string;
      signal?: AbortSignal;
      keepBusy?: boolean;
    }
  ): Promise<ChatMessage | null> => {
    if (!target) return null;
    const requestTargetKey =
      target.type === 'soul' ? `soul:${target.soulId}` : `group:${target.groupId}`;
    setErrorMsg(null);
    isProcessingRef.current = true;
    setIsStreaming(true);
    setStreamingText('');
    setRetryStatus(null);
    setStreamingSpeaker(speaker);

    const localController = options?.signal ? null : new AbortController();
    const signal = options?.signal || localController!.signal;
    if (localController) {
      abortRef.current = localController;
    }

    try {
      const recentWindowText = [
        queryHint,
        ...historyMessages.slice(-4).map((m) => getActiveMessageText(m)),
      ].join('\n');

      const activeJournals = matchJournalEntries(journals, recentWindowText, speaker.id, 4);
      const urls = extractUrls(recentWindowText);

      let queryEmbedding: number[] | undefined;
      const hasEmbeddings = memories.some(
        (m) => m.soulId === speaker.id && m.embedding && m.embedding.length > 0
      );
      if (hasEmbeddings && queryHint.trim()) {
        try {
          const vecs = await embedTexts([queryHint], signal);
          queryEmbedding = vecs[0];
        } catch {
          // lexical fallback remains active
        }
      }

      const relevantMemories = retrieveRelevantMemories(
        memories,
        speaker.id,
        recentWindowText,
        queryEmbedding,
        8
      );

      const speakerEvents = calendarEvents.filter((c) => c.soulId === speaker.id);
      const lastMsgAt = historyMessages[historyMessages.length - 1]?.createdAt;
      const workspaceSnapshot = getWorkspaceSnapshot();
      const compiledLive = compileLiveSoulContext({
        soul: speaker,
        workspace: workspaceSnapshot,
        personalContext,
        selectedDriveIds: workspaceSnapshot.drive.selectedIds,
      });

      const systemInstruction = buildSoulSystemInstruction({
        soul: speaker,
        persona,
        settings,
        activeJournals,
        relevantMemories,
        calendarEvents: speakerEvents,
        lastMessageAt: lastMsgAt,
        oocDirective: options?.oocDirective,
        liveContextBlock: compiledLive.promptBlock,
        groupContext: activeGroup
          ? {
              roomTitle: activeGroup.title,
              roomBackstory: activeGroup.backstory,
              roomDirective: activeGroup.directive,
              roomScenario: activeGroup.scenario,
              otherSouls: groupSouls.filter((s) => s.id !== speaker.id),
            }
          : undefined,
      });

      const contents = buildGeminiContents(
        historyMessages,
        speaker.id,
        soulsById,
        settings.contextWindowMessages
      );

      // Low-latency streaming TTS session setup for Auto-Speak
      const shouldAutoSpeak = Boolean(settings.autoSpeak && !activeGroup);
      const streamingReplyMsgId = options?.regenerateMessageId || uid('msg');
      if (shouldAutoSpeak && !signal.aborted) {
        activeStreamingMsgIdRef.current = streamingReplyMsgId;
        streamingAudioQueue.startSession({
          voiceName: speaker.voiceName,
          voiceStyle: speaker.voiceStyle,
          vocalDelivery: speaker.vocalDelivery || speaker.voiceStyle,
          emotive: Boolean(speaker.clonedVoiceProfile),
          clonedVoiceProfile: speaker.clonedVoiceProfile,
          voiceLanguage: speaker.voiceLanguage,
        });
      }

      const { text: finalReply, sources } = await streamSoulReply({
        model: settings.model,
        thinkingMode: settings.thinkingMode,
        systemInstruction,
        contents:
          contents.length > 0
            ? contents
            : [{ role: 'user', parts: [{ text: queryHint || 'Hey!' }] }],
        webSearchEnabled: settings.webSearchEnabled,
        hasUrls: urls.length > 0,
        signal,
        onChunk: (partial) => {
          setRetryStatus(null);
          const idx = partial.indexOf('[[PROPOSED_ACTION');
          const visible = idx >= 0 ? partial.slice(0, idx).trimEnd() : partial;
          setStreamingText(visible);
          if (shouldAutoSpeak && !signal.aborted) {
            streamingAudioQueue.onStreamChunk(visible);
          }
        },
        onRetryStatus: (st) => setRetryStatus(st),
      });

      const { cleanText, proposals } = parseActionProposalsFromReply(
        finalReply,
        resolveSoulPermissions(speaker)
      );
      const cleanReply =
        cleanText || (proposals.length > 0 ? 'Proposed a Workspace action below for your approval.' : '');
      if (!cleanReply) {
        throw new Error('The model returned an empty reply. Please try again.');
      }

      if (shouldAutoSpeak && !signal.aborted) {
        streamingAudioQueue.onStreamEnd(cleanReply);
      }

      const nextExpr = inferExpressionFromText(cleanReply);
      onUpdateSoulPatch(speaker.id, {
        avatarConfig: { ...speaker.avatarConfig, expression: nextExpr },
      });

      if (options?.regenerateMessageId) {
        const existingMsg = latestMessagesRef.current.find(
          (m) => m.id === options.regenerateMessageId
        );
        const nextVariantIndex = existingMsg ? existingMsg.variants.length : 0;
        onUpdateMessage(target, options.regenerateMessageId, (msg) => ({
          ...msg,
          variants: [...msg.variants, cleanReply],
          activeVariantIndex: msg.variants.length,
          sources: sources.length > 0 ? sources : msg.sources,
          ...(proposals.length > 0 ? { actionProposals: proposals } : {}),
        }));
        if (shouldAutoSpeak) {
          spokenAutoReplyKeysRef.current.add(`${options.regenerateMessageId}:${nextVariantIndex}`);
        } else if (!activeGroup && !signal.aborted) {
          maybeAutoSpeakActiveReply(
            {
              id: options.regenerateMessageId,
              role: 'soul',
              speakerSoulId: speaker.id,
              variants: [...(existingMsg?.variants || []), cleanReply],
              activeVariantIndex: nextVariantIndex,
              createdAt: existingMsg?.createdAt || Date.now(),
            },
            speaker,
            requestTargetKey
          );
        }
        return null;
      }

      const replyMsg: ChatMessage = {
        id: streamingReplyMsgId,
        role: 'soul',
        speakerSoulId: speaker.id,
        variants: [cleanReply],
        activeVariantIndex: 0,
        createdAt: Date.now(),
        ...(sources.length > 0 ? { sources } : {}),
        ...(proposals.length > 0 ? { actionProposals: proposals } : {}),
      };
      onAppendMessage(target, replyMsg);

      if (shouldAutoSpeak) {
        spokenAutoReplyKeysRef.current.add(`${replyMsg.id}:0`);
      } else if (!activeGroup && !signal.aborted) {
        maybeAutoSpeakActiveReply(replyMsg, speaker, requestTargetKey);
      }

      if (
        !activeGroup &&
        settings.autoConsolidateEvery > 0 &&
        (historyMessages.length + 1) % settings.autoConsolidateEvery === 0
      ) {
        onAutoConsolidate(speaker, [...historyMessages, replyMsg]);
      }

      return replyMsg;
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setErrorMsg((err as Error).message || 'Failed to generate reply.');
      }
      return null;
    } finally {
      setRetryStatus(null);
      setStreamingText('');
      if (!options?.keepBusy) {
        isProcessingRef.current = false;
        setIsStreaming(false);
        setStreamingSpeaker(null);
        if (localController && abortRef.current === localController) {
          abortRef.current = null;
        }
      }
    }
  };

  const executeReplyPipeline = async (
    initialHistory: ChatMessage[],
    text: string,
    replyToId?: string,
    oocDirective?: string
  ) => {
    if (!target) return;
    const expectedTargetKey = target.type === 'soul' ? `soul:${target.soulId}` : `group:${target.groupId}`;

    if (oocDirective && fallbackSoul) {
      await generateResponseForSoul(fallbackSoul, initialHistory, oocDirective, { oocDirective });
    } else if (activeGroup) {
      if (groupSouls.length === 0) {
        setErrorMsg('Add at least one Soul to this group chat.');
        return;
      }
      if (activeGroup.turnMode !== 'manual') {
        let runningHistory = [...initialHistory];
        const directTargets = resolveDirectTargetSouls({
          text,
          replyToId,
          room: activeGroup,
          members: groupSouls,
        });

        const groupController = new AbortController();
        abortRef.current = groupController;
        isProcessingRef.current = true;
        setIsStreaming(true);

        try {
          if (directTargets.length > 0) {
            for (let i = 0; i < directTargets.length; i++) {
              if (groupController.signal.aborted) break;
              const targetSoul = directTargets[i];
              if (!canSoulSpeakAutonomously(runningHistory, targetSoul.id)) continue;
              if (i > 0) await new Promise((r) => setTimeout(r, 650));
              const reply = await generateResponseForSoul(targetSoul, runningHistory, text, {
                signal: groupController.signal,
                keepBusy: i < directTargets.length - 1,
              });
              if (reply) runningHistory = [...runningHistory, reply];
            }
          } else if (activeGroup.turnMode === 'round-robin') {
            const eligible = getEligibleAutonomousSouls(
              { ...activeGroup, messages: runningHistory },
              souls,
              MAX_AUTONOMOUS_TURNS_PER_SOUL
            );
            const speaker = pickNextRoundRobinSoul(runningHistory, eligible);
            if (speaker) {
              await generateResponseForSoul(speaker, runningHistory, text, {
                signal: groupController.signal,
              });
            }
          } else {
            const eligible = getEligibleAutonomousSouls(
              { ...activeGroup, messages: runningHistory },
              souls,
              MAX_AUTONOMOUS_TURNS_PER_SOUL
            );
            if (eligible.length > 0) {
              setStreamingSpeaker(eligible[0]);
              const transcript = runningHistory
                .slice(-8)
                .map((m) => {
                  const who =
                    m.role === 'user'
                      ? persona.name
                      : soulsById[m.speakerSoulId || '']?.name || 'Soul';
                  return `${who}: ${getActiveMessageText(m)}`;
                })
                .join('\n');

              const { speakerIds } = await orchestrateGroupTurn({
                roomTitle: activeGroup.title,
                roomDirective: activeGroup.directive,
                candidates: eligible.map((s) => ({
                  id: s.id,
                  name: s.name,
                  tagline: s.tagline,
                  turnsSinceUser: countAutonomousTurnsSinceUser(runningHistory, s.id),
                })),
                recentTranscript: transcript,
                signal: groupController.signal,
                onRetryStatus: (st) => setRetryStatus(st),
              });
              setRetryStatus(null);

              const chosen = speakerIds
                .map((id) => soulsById[id])
                .filter((s): s is Soul => Boolean(s))
                .slice(0, 2);

              const finalSpeakers = chosen.length > 0 ? chosen : [eligible[0]];
              for (let i = 0; i < finalSpeakers.length; i++) {
                if (groupController.signal.aborted) break;
                const sp = finalSpeakers[i];
                if (!canSoulSpeakAutonomously(runningHistory, sp.id)) continue;
                if (i > 0) await new Promise((r) => setTimeout(r, 750));
                const reply = await generateResponseForSoul(sp, runningHistory, text, {
                  signal: groupController.signal,
                  keepBusy: i < finalSpeakers.length - 1,
                });
                if (reply) runningHistory = [...runningHistory, reply];
              }
            }
          }
        } catch (err) {
          if ((err as Error).name !== 'AbortError') {
            setErrorMsg((err as Error).message || 'Group reply failed.');
          }
        } finally {
          setRetryStatus(null);
          isProcessingRef.current = false;
          setIsStreaming(false);
          setStreamingSpeaker(null);
          if (abortRef.current === groupController) {
            abortRef.current = null;
          }
        }
      }
    } else if (activeSoul) {
      await generateResponseForSoul(activeSoul, initialHistory, text);
    }

    // Drain any queued user messages strictly in FIFO order
    if (pendingTurnQueueRef.current.length > 0) {
      await new Promise((r) => setTimeout(r, 40));
      const nextItem = pendingTurnQueueRef.current.shift();
      setQueuedCount(pendingTurnQueueRef.current.length);
      if (nextItem && nextItem.targetKey === expectedTargetKey) {
        await executeReplyPipeline(
          latestMessagesRef.current,
          nextItem.text,
          nextItem.replyToId,
          nextItem.oocDirective
        );
      }
    }
  };

  const handleSend = async () => {
    streamingAudioQueue.unlockAudio();
    // Immediately stop audio playback and cancel all prefetch fetches when user sends a new message
    streamingAudioQueue.stop();
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    activeStreamingMsgIdRef.current = null;
    setPlayingMsgId(null);
    setLoadingTtsId(null);

    const rawText = draft.trim();
    if (!target || (!rawText && !pendingImageUrl)) return;
    const currentTargetKey =
      target.type === 'soul' ? `soul:${target.soulId}` : `group:${target.groupId}`;

    // Built-in Slash Commands (/selfie, /video, /note, /ooc)
    if (rawText === '/selfie' && !activeGroup && activeSoul) {
      setDraft('');
      await handleSelfieAction('selfie');
      return;
    }
    if (rawText === '/video' && !activeGroup && activeSoul) {
      setDraft('');
      await handleSelfieAction('video');
      return;
    }
    if (rawText.startsWith('/note ') && activeSoul) {
      const noteText = rawText.slice(6).trim();
      if (noteText) {
        onUpdateSoulPatch(activeSoul.id, {
          sharedNotes: activeSoul.sharedNotes ? `${activeSoul.sharedNotes}\n${noteText}` : noteText,
        });
        setDraft('');
        onAppendMessage(target, {
          id: uid('msg'),
          role: 'user',
          variants: [`[Saved Shared Note] ${noteText}`],
          activeVariantIndex: 0,
          createdAt: Date.now(),
          isOOC: true,
        });
        return;
      }
    }

    const matchedShortcut = shortcuts.find(
      (s) => s.command.toLowerCase() === rawText.toLowerCase()
    );
    const text = matchedShortcut ? matchedShortcut.prompt : rawText;

    const isSlashOOC = text.startsWith('/ooc ');
    if ((oocMode || isSlashOOC) && text && fallbackSoul) {
      const cleanOoc = isSlashOOC ? text.slice(5).trim() : text;
      const oocMsg: ChatMessage = {
        id: uid('msg'),
        role: 'user',
        variants: [`[OOC Direction] ${cleanOoc}`],
        activeVariantIndex: 0,
        createdAt: Date.now(),
        isOOC: true,
      };
      onAppendMessage(target, oocMsg);
      setDraft('');
      setOocMode(false);
      if (isProcessingRef.current) {
        pendingTurnQueueRef.current.push({
          targetKey: currentTargetKey,
          text: cleanOoc,
          oocDirective: cleanOoc,
        });
        setQueuedCount(pendingTurnQueueRef.current.length);
        return;
      }
      await executeReplyPipeline(messages, cleanOoc, undefined, cleanOoc);
      return;
    }

    const userMsg: ChatMessage = {
      id: uid('msg'),
      role: 'user',
      variants: [text || 'Sent a photo'],
      activeVariantIndex: 0,
      createdAt: Date.now(),
      ...(pendingImageUrl ? { imageUrl: pendingImageUrl } : {}),
      ...(replyTo ? { replyToId: replyTo.id } : {}),
    };

    const replyToSnapshot = replyTo;
    setDraft('');
    setPendingImageUrl(null);
    setReplyTo(null);
    onAppendMessage(target, userMsg);

    const urls = extractUrls(text);
    if (urls.length > 0) {
      Promise.all(urls.slice(0, 2).map((u) => fetchUrlPreview(u).catch(() => null))).then(
        (previews) => {
          const valid = previews.filter((p): p is NonNullable<typeof p> => Boolean(p && p.title));
          if (valid.length > 0) {
            onUpdateMessage(target, userMsg.id, (m) => ({
              ...m,
              urlPreviews: valid,
            }));
          }
        }
      );
    }

    if (isProcessingRef.current) {
      pendingTurnQueueRef.current.push({
        targetKey: currentTargetKey,
        text,
        replyToId: replyToSnapshot?.id,
      });
      setQueuedCount(pendingTurnQueueRef.current.length);
      return;
    }

    const runningHistory = [...messages, userMsg];
    await executeReplyPipeline(runningHistory, text, replyToSnapshot?.id);

    if (activeSoul && !activeGroup && text) {
      fetchSoulReaction({
        soulName: activeSoul.name,
        traits: activeSoul.traits.map((t) => t.label),
        userText: text,
      })
        .then((res) => {
          if (res.emoji && res.emoji !== 'none') {
            onUpdateMessage(target, userMsg.id, (m) => ({
              ...m,
              reactions: Array.from(new Set([...(m.reactions || []), res.emoji])),
            }));
          }
        })
        .catch(() => {});
    }
  };

  const handleRegenerate = async (msg: ChatMessage) => {
    if (isStreaming || !fallbackSoul) return;
    const idx = messages.findIndex((m) => m.id === msg.id);
    if (idx < 0) return;
    const preceding = messages.slice(0, idx);
    const speaker = (msg.speakerSoulId && soulsById[msg.speakerSoulId]) || fallbackSoul;
    const lastUser = [...preceding].reverse().find((m) => m.role === 'user' && !m.isOOC);
    await generateResponseForSoul(
      speaker,
      preceding,
      lastUser ? getActiveMessageText(lastUser) : speaker.tagline,
      { regenerateMessageId: msg.id }
    );
  };

  const handleProactive = async (mode: 'thought' | 'outreach') => {
    if (isStreaming || activeGroup || !activeSoul || !target) return;
    setErrorMsg(null);
    setMenuOpen(false);
    setAttachOpen(false);

    const recentTranscript = messages
      .slice(-4)
      .map((m) => getActiveMessageText(m))
      .join('\n');
    const timeCtx = buildTimeAwarenessContext({
      lastMessageAt: messages[messages.length - 1]?.createdAt,
      sleepStart: activeSoul.proactive.sleepStart,
      wakeTime: activeSoul.proactive.wakeTime,
      calendarEvents: calendarEvents.filter((c) => c.soulId === activeSoul.id),
    });

    if (mode === 'thought') {
      try {
        const res = await fetchProactiveThoughtOrOutreach({
          soulName: activeSoul.name,
          userName: persona.name,
          mood: activeSoul.mindMap.emotionalTrajectory || 'Calm',
          timeSummary: timeCtx.summaryLine,
          mode: 'thought',
        });
        if (res.thought) setThoughtBubble(res.thought);
      } catch (err) {
        setErrorMsg((err as Error).message);
      }
      return;
    }

    setIsStreaming(true);
    setStreamingSpeaker(activeSoul);
    try {
      const res = await fetchProactiveThoughtOrOutreach({
        soulName: activeSoul.name,
        userName: persona.name,
        mood: activeSoul.mindMap.emotionalTrajectory || 'Calm',
        directive: activeSoul.proactive.directive,
        timeSummary: timeCtx.summaryLine,
        mode: 'outreach',
        recentTranscript,
      });
      if (res.message) {
        const msgId = uid('msg');
        onAppendMessage(target, {
          id: msgId,
          role: 'soul',
          speakerSoulId: activeSoul.id,
          variants: [res.message],
          activeVariantIndex: 0,
          createdAt: Date.now(),
        });
      }
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setIsStreaming(false);
      setStreamingSpeaker(null);
    }
  };

  const handleSelfieAction = async (
    mode: 'selfie' | 'autoselfie' | 'wand' | 'couple' | 'video',
    customWandPrompt?: string,
    userPhotoUrl?: string
  ) => {
    if (!activeSoul || !target) return;
    setAttachOpen(false);
    setWandPromptOpen(false);
    setIsCapturingSelfie(true);
    setErrorMsg(null);
    try {
      const recentTranscript = messages
        .slice(-4)
        .map((m) => getActiveMessageText(m))
        .join('\n');
      const scene = await choreographSelfieScene({
        soulName: activeSoul.name,
        mode,
        wandPrompt: customWandPrompt,
        currentOutfit: activeSoul.avatarConfig.outfit,
        currentRoom: activeSoul.avatarConfig.room,
        recentTranscript,
      });

      onUpdateSoulPatch(activeSoul.id, {
        avatarConfig: {
          ...activeSoul.avatarConfig,
          expression: scene.expression,
          outfit: scene.outfit,
          room: scene.room,
        },
      });

      await new Promise((r) => setTimeout(r, 180));
      const handle = threeRef.current || studioCaptureRef.current;
      if (!handle) {
        throw new Error('3D Selfie Studio is initializing—please try again.');
      }

      if (mode === 'video') {
        const videoUrl = await handle.captureShortVideo({
          durationMs: 2500,
          pose: scene.pose,
        });
        const msgId = uid('msg');
        const caption = scene.caption || 'Sent you a quick video!';
        onAppendMessage(target, {
          id: msgId,
          role: 'soul',
          speakerSoulId: activeSoul.id,
          variants: [caption],
          activeVariantIndex: 0,
          createdAt: Date.now(),
          videoUrl: videoUrl.startsWith('data:video') ? videoUrl : undefined,
          imageUrl: videoUrl.startsWith('data:image') ? videoUrl : undefined,
        });
      } else {
        const imageUrl = await handle.capturePhoto({
          cameraAngle: scene.cameraAngle,
          pose: scene.pose,
          userPhotoUrl,
        });
        const msgId = uid('msg');
        const caption = scene.caption || 'Just snapped this!';
        onAppendMessage(target, {
          id: msgId,
          role: 'soul',
          speakerSoulId: activeSoul.id,
          variants: [caption],
          activeVariantIndex: 0,
          createdAt: Date.now(),
          imageUrl,
        });
        if (mode === 'autoselfie') onOutreachDispatched?.(activeSoul, caption, msgId);
      }
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setIsCapturingSelfie(false);
    }
  };

  const handleRequestVoiceNote = async () => {
    setAttachOpen(false);
    if (isStreaming || activeGroup || !activeSoul || !target) return;
    setErrorMsg(null);
    setIsGeneratingVoiceNote(true);
    setLoadingTtsId('new-voicenote');
    try {
      const lastUser = [...messages].reverse().find((m) => m.role === 'user');
      const res = await fetchProactiveThoughtOrOutreach({
        soulName: activeSoul.name,
        userName: persona.name,
        mood: activeSoul.mindMap.emotionalTrajectory || 'Warm',
        directive:
          'Send a natural spoken WhatsApp voice note reply with warm conversational cadence.',
        mode: 'outreach',
        recentTranscript: lastUser ? getActiveMessageText(lastUser) : 'Just checking in',
      });
      const text = res.message || `Hey ${persona.name}, just sending a quick voice note!`;
      const audioUrl = await synthesizeSoulVoice({
        text,
        voiceName: activeSoul.voiceName,
        voiceStyle: activeSoul.voiceStyle,
        vocalDelivery: activeSoul.vocalDelivery || activeSoul.voiceStyle,
        emotive: true,
        clonedVoiceProfile: activeSoul.clonedVoiceProfile,
        voiceLanguage: activeSoul.voiceLanguage,
      });
      onAppendMessage(target, {
        id: uid('msg'),
        role: 'soul',
        speakerSoulId: activeSoul.id,
        variants: [text],
        activeVariantIndex: 0,
        createdAt: Date.now(),
        audioUrl,
      });
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setIsGeneratingVoiceNote(false);
      setLoadingTtsId(null);
    }
  };

  const playReplyVoice = async (
    msg: ChatMessage,
    speakerOverride?: Soul | null,
    options?: { silent?: boolean }
  ) => {
    streamingAudioQueue.unlockAudio();
    const speaker =
      speakerOverride || (msg.speakerSoulId && soulsById[msg.speakerSoulId]) || fallbackSoul;
    if (!speaker) return;

    const text = getActiveMessageText(msg).trim();
    if (!text) return;

    const seq = ++playbackSeqRef.current;
    streamingAudioQueue.stop();
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }

    setLoadingTtsId(msg.id);
    activeStreamingMsgIdRef.current = msg.id;
    setMsgAudioStates((prev) => ({ ...prev, [msg.id]: { state: 'synthesizing' } }));
    if (!options?.silent) {
      setErrorMsg(null);
    }

    // If pre-generated audio attachment exists, play directly
    if (msg.audioUrl) {
      try {
        const audio = new Audio(msg.audioUrl);
        audioRef.current = audio;
        audio.onplaying = () => {
          if (playbackSeqRef.current === seq) {
            setPlayingMsgId(msg.id);
            setMsgAudioStates((prev) => ({ ...prev, [msg.id]: { state: 'playing' } }));
          }
        };
        audio.onended = () => {
          if (audioRef.current === audio) {
            audioRef.current = null;
            setPlayingMsgId(null);
            setMsgAudioStates((prev) => ({ ...prev, [msg.id]: { state: 'idle' } }));
          }
        };
        audio.onerror = () => {
          if (audioRef.current === audio) {
            audioRef.current = null;
            setPlayingMsgId(null);
            setMsgAudioStates((prev) => ({
              ...prev,
              [msg.id]: { state: 'error', error: 'Audio decoding failed.' },
            }));
          }
        };
        await audio.play();
        setPlayingMsgId(msg.id);
        setMsgAudioStates((prev) => ({ ...prev, [msg.id]: { state: 'playing' } }));
      } catch (err) {
        setPlayingMsgId(null);
        setMsgAudioStates((prev) => ({
          ...prev,
          [msg.id]: { state: 'error', error: (err as Error).message },
        }));
      } finally {
        setLoadingTtsId((curr) => (curr === msg.id ? null : curr));
      }
      return;
    }

    // Play using real-time PCM streaming queue with exact Soul voice settings
    streamingAudioQueue.playFullText(text, {
      voiceName: speaker.voiceName,
      voiceStyle: speaker.voiceStyle,
      vocalDelivery: speaker.vocalDelivery || speaker.voiceStyle,
      emotive: Boolean(speaker.clonedVoiceProfile),
      clonedVoiceProfile: speaker.clonedVoiceProfile,
      voiceLanguage: speaker.voiceLanguage,
    });
  };

  const maybeAutoSpeakActiveReply = (
    msg: ChatMessage,
    speaker: Soul,
    expectedTargetKey: string
  ) => {
    if (!settingsRef.current.autoSpeak || activeGroupRef.current) return;
    if (activeTargetKeyRef.current !== expectedTargetKey) return;
    const dedupeKey = `${msg.id}:${msg.activeVariantIndex}`;
    if (spokenAutoReplyKeysRef.current.has(dedupeKey)) return;
    spokenAutoReplyKeysRef.current.add(dedupeKey);
    void playReplyVoice(msg, speaker, { silent: true });
  };

  const handleToggleAutoSpeak = () => {
    const next = !settings.autoSpeak;
    if (!next) {
      playbackSeqRef.current += 1;
      streamingAudioQueue.stop();
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      activeStreamingMsgIdRef.current = null;
      setPlayingMsgId(null);
      setLoadingTtsId(null);
      setMsgAudioStates({});
    }
    onUpdateSettings({ autoSpeak: next });
  };

  const handleSpeak = async (msg: ChatMessage) => {
    if (!fallbackSoul) return;
    if (
      playingMsgId === msg.id ||
      (activeStreamingMsgIdRef.current === msg.id && streamingAudioQueue.isPlaying)
    ) {
      playbackSeqRef.current += 1;
      streamingAudioQueue.stop();
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      activeStreamingMsgIdRef.current = null;
      setPlayingMsgId(null);
      setLoadingTtsId(null);
      setMsgAudioStates((prev) => ({ ...prev, [msg.id]: { state: 'idle' } }));
      return;
    }
    await playReplyVoice(msg, undefined, { silent: false });
  };

  const toggleVoiceRecording = async () => {
    if (isRecording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      return;
    }
    setErrorMsg(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size === 0) return;

        setIsTranscribing(true);
        try {
          const buffer = await blob.arrayBuffer();
          const bytes = new Uint8Array(buffer);
          let binary = '';
          for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
          const transcript = await transcribeVoiceNote(btoa(binary), blob.type || 'audio/webm');
          if (transcript) {
            setDraft((prev) => (prev ? `${prev} ${transcript}` : transcript));
          }
        } catch (err) {
          setErrorMsg((err as Error).message);
        } finally {
          setIsTranscribing(false);
        }
      };

      recorder.start();
      setIsRecording(true);
    } catch {
      setErrorMsg('Microphone access was denied or unavailable on this device.');
    }
  };

  const handlePhotoAttach = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    const isCouple = coupleCapturePending;
    if (!isCouple) {
      void tryUploadSoulAsset('chat', file, file.name).then((remoteUrl) => {
        if (remoteUrl) {
          setPendingImageUrl(remoteUrl);
          setAttachOpen(false);
          return;
        }
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') {
            setPendingImageUrl(reader.result);
            setAttachOpen(false);
          }
        };
        reader.readAsDataURL(file);
      });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCoupleCapturePending(false);
        void handleSelfieAction('couple', undefined, reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const cycleDisplayPreset = () => {
    const order: DisplayPreset[] = ['balanced', 'focused', 'immersive'];
    const idx = order.indexOf(settings.displayPreset);
    onUpdateSettings({ displayPreset: order[(idx + 1) % order.length] });
  };

  const handleApproveActionProposal = async (
    messageId: string,
    actionId: string,
    editedPayload: ProposedActionPayload
  ) => {
    if (!target) return;
    const normalizedPayload: ProposedActionPayload =
      editedPayload.type === 'create_email_draft' || editedPayload.type === 'send_email'
        ? { ...editedPayload, to: sanitizeEmailRecipient(editedPayload.to) }
        : editedPayload;

    onUpdateMessage(target, messageId, (m) => ({
      ...m,
      actionProposals: (m.actionProposals || []).map((p) =>
        p.id === actionId
          ? { ...p, payload: normalizedPayload, status: 'executing', error: undefined }
          : p
      ),
    }));

    try {
      let resultMessage = '';
      switch (normalizedPayload.type) {
        case 'create_task': {
          const task = await createGoogleTask({
            title: normalizedPayload.title || 'New Task',
            notes: normalizedPayload.notes,
            due: normalizedPayload.due,
          });
          resultMessage = `Created Google Task "${task.title}" (ID: ${task.id})`;
          break;
        }
        case 'complete_task': {
          const updated = await completeGoogleTask(normalizedPayload.taskId || '');
          resultMessage = `Completed task "${updated.title || normalizedPayload.title || updated.id}"`;
          break;
        }
        case 'create_calendar_event': {
          const created = await createGoogleCalendarEvent({
            title: normalizedPayload.title || 'Calendar Event',
            start: normalizedPayload.start || new Date().toISOString(),
            end: normalizedPayload.end,
            location: normalizedPayload.location,
            description: normalizedPayload.description,
          });
          resultMessage = `Scheduled event (ID: ${created.id})${created.htmlLink ? ` ${created.htmlLink}` : ''}`;
          break;
        }
        case 'create_email_draft': {
          const draftRes = await createGmailDraft({
            to: normalizedPayload.to || '',
            subject: normalizedPayload.subject || '',
            body: normalizedPayload.body || '',
          });
          resultMessage = `Saved Gmail Draft (ID: ${draftRes.draftId})`;
          break;
        }
        case 'send_email': {
          const recipient = normalizedPayload.to || '';
          if (!recipient || !isValidEmailAddress(recipient)) {
            throw new Error('A valid recipient email address is required before sending an email.');
          }
          const sendRes = await sendGmailMessage({
            to: recipient,
            subject: normalizedPayload.subject || '',
            body: normalizedPayload.body || '',
          });
          resultMessage = `Sent Gmail message (ID: ${sendRes.messageId})`;
          break;
        }
      }

      onUpdateMessage(target, messageId, (m) => ({
        ...m,
        actionProposals: (m.actionProposals || []).map((p) =>
          p.id === actionId
            ? {
                ...p,
                payload: normalizedPayload,
                status: 'executed',
                resultMessage,
                executedAt: Date.now(),
              }
            : p
        ),
      }));
    } catch (err) {
      const errMsg = (err as Error).message || 'Google Workspace API write call failed.';
      onUpdateMessage(target, messageId, (m) => ({
        ...m,
        actionProposals: (m.actionProposals || []).map((p) =>
          p.id === actionId ? { ...p, payload: normalizedPayload, status: 'failed', error: errMsg } : p
        ),
      }));
    }
  };

  const handleDismissActionProposal = (messageId: string, actionId: string) => {
    if (!target) return;
    onUpdateMessage(target, messageId, (m) => ({
      ...m,
      actionProposals: (m.actionProposals || []).map((p) =>
        p.id === actionId ? { ...p, status: 'dismissed' } : p
      ),
    }));
  };

  const renderWhatsAppText = (raw: string) => {
    const parts = raw.split(/(https?:\/\/[^\s)>\]"']+)/gi);
    return (
      <p className="text-[15px] leading-[1.55] whitespace-pre-wrap break-words">
        {parts.map((part, i) =>
          /^https?:\/\//i.test(part) ? (
            <a
              key={i}
              href={part}
              target="_blank"
              rel="noreferrer"
              className="underline underline-offset-2 opacity-90 hover:opacity-100"
            >
              {part}
            </a>
          ) : (
            <span key={i}>{part}</span>
          )
        )}
      </p>
    );
  };

  const isImmersive = settings.displayPreset === 'immersive' && !activeGroup && Boolean(activeSoul);
  const isFocused = settings.displayPreset === 'focused' && !activeGroup && Boolean(activeSoul);

  return (
    <div className="relative flex flex-col h-full min-h-0 bg-[#FAF8F5] dark:bg-[#0E0E11] text-[#1A1715] dark:text-[#F2F2F5]">
      {/* Immersive 2.5D Living Portrait or 3D + AR Background Stage */}
      {isImmersive && activeSoul && (
        <div className="absolute inset-0 z-0 pointer-events-none opacity-85">
          {stageInfo.mode === '2.5d' && !arMode ? (
            <LivingPortraitStage
              name={activeSoul.name}
              portraitSrc={stageInfo.portraitSrc}
              fallbackSrc={stageInfo.starterPreset.imageSrc}
              accentColor={stageInfo.accentColor}
              eyeY={stageInfo.eyeY}
              mouthY={stageInfo.mouthY}
              interactive
              speakingLevel={playingMsgId ? 0.35 : 0}
              className="h-full w-full"
            />
          ) : (
            <ThreeAvatarScene
              ref={threeRef}
              config={activeSoul.avatarConfig}
              arMode={arMode}
              interactive={false}
              className="h-full w-full"
            />
          )}
        </div>
      )}

      {/* Offscreen on-demand 3D Studio renderer for Selfies in Balanced/Focused mode */}
      {!isImmersive && isCapturingSelfie && activeSoul && (
        <div className="fixed -left-[9999px] top-0 h-[480px] w-[360px] pointer-events-none">
          <ThreeAvatarScene
            ref={studioCaptureRef}
            config={activeSoul.avatarConfig}
            interactive={false}
            className="h-full w-full"
          />
        </div>
      )}

      {/* Clean Top Presence Header (<= 54px) */}
      <div className="relative z-20 shrink-0 h-[54px] px-3 sm:px-5 flex items-center justify-between gap-2 border-b border-[#E6E1DA] dark:border-[#272730] bg-[#FAF8F5] dark:bg-[#16161B]">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => !activeGroup && activeSoul && onOpenSoulEditor(activeSoul)}
            className="flex items-center gap-2.5 min-w-0 text-left min-h-[42px] rounded-xl pr-1"
            aria-label={
              activeGroup ? `Group ${activeGroup.title}` : `Edit ${activeSoul?.name || 'Soul'}`
            }
          >
            {activeGroup ? (
              <div className="flex -space-x-2 shrink-0">
                {groupSouls.slice(0, 3).map((s) => (
                  <SoulAvatar key={s.id} name={s.name} src={s.avatarUrl} size="xs" />
                ))}
              </div>
            ) : activeSoul ? (
              <SoulAvatar name={activeSoul.name} src={stageInfo.portraitSrc} size="sm" />
            ) : null}

            <div className="min-w-0">
              <h2 className="font-display text-[15px] font-semibold truncate leading-tight">
                {activeGroup ? activeGroup.title : activeSoul?.name}
              </h2>
              <p className="text-[11px] text-[#6B635B] dark:text-[#9898A6] truncate">
                {activeGroup
                  ? retryStatus
                    ? `retrying (${retryStatus.attempt})…`
                    : `${groupSouls.length} Souls · ${activeGroup.turnMode}`
                  : isStreaming
                    ? retryStatus
                      ? `retrying (${retryStatus.attempt})…`
                      : 'typing…'
                    : activeSoul
                      ? `${activeSoul.mindMap.emotionalTrajectory || 'Calm'} · ${activeSoul.voiceName}`
                      : ''}
              </p>
            </div>
          </button>

          {!activeGroup && thoughtBubble && (
            <button
              type="button"
              onClick={() => setThoughtBubble(null)}
              title="Tap to dismiss thought bubble"
              className="hidden md:inline-flex items-center gap-1.5 max-w-xs truncate rounded-xl border border-[#D94A56]/35 bg-[#D94A56]/10 px-2.5 py-1 text-[11px] text-[#D94A56]"
            >
              <Sparkles className="w-3 h-3 shrink-0" />
              <span className="truncate">{thoughtBubble}</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {!activeGroup && activeSoul && (
            <>
              <button
                type="button"
                onClick={handleToggleAutoSpeak}
                aria-pressed={settings.autoSpeak}
                aria-label={
                  settings.autoSpeak ? 'Disable auto-read replies' : 'Enable auto-read replies'
                }
                title={
                  settings.autoSpeak
                    ? 'Auto-read replies: On (tap to mute)'
                    : 'Auto-read replies: Off (tap to auto-read)'
                }
                className={`min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D94A56] ${
                  settings.autoSpeak
                    ? 'border-[#D94A56]/50 bg-[#D94A56]/12 text-[#D94A56]'
                    : 'border-transparent text-[#6B635B] dark:text-[#9898A6] hover:text-[#D94A56] hover:bg-black/5 dark:hover:bg-white/5'
                }`}
              >
                {settings.autoSpeak ? (
                  <Volume2 className="w-4 h-4" />
                ) : (
                  <VolumeX className="w-4 h-4" />
                )}
              </button>
              <button
                type="button"
                onClick={() => onOpenCall(false)}
                aria-label={`Voice call ${activeSoul.name}`}
                title="Gemini Live Audio Call"
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-[#6B635B] dark:text-[#9898A6] hover:text-[#D94A56] hover:bg-black/5 dark:hover:bg-white/5"
              >
                <Phone className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onOpenCall(true)}
                aria-label={`Video call ${activeSoul.name}`}
                title="Gemini Live 3D Video Call"
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-[#6B635B] dark:text-[#9898A6] hover:text-[#D94A56] hover:bg-black/5 dark:hover:bg-white/5"
              >
                <Video className="w-4 h-4" />
              </button>
            </>
          )}

          {/* Overflow Thread & Controls Menu (declutters secondary toggles cleanly) */}
          <div ref={menuWrapRef} className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label="Thread options and controls"
              aria-expanded={menuOpen}
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-[#6B635B] dark:text-[#9898A6] hover:text-[#D94A56] hover:bg-black/5 dark:hover:bg-white/5"
            >
              <MoreVertical className="w-4 h-4" />
            </button>

            {menuOpen && (
              <div className="absolute right-0 top-full mt-2 w-72 rounded-2xl border border-[#E6E1DA] dark:border-[#272730] bg-[#FAF8F5] dark:bg-[#16161B] shadow-2xl p-2 space-y-1 text-xs z-50">
                {!activeGroup && activeSoul && (
                  <>
                    <div className="w-full px-3 py-2 rounded-xl flex items-center justify-between gap-2 hover:bg-black/5 dark:hover:bg-white/5">
                      <button
                        type="button"
                        onClick={() => {
                          cycleDisplayPreset();
                        }}
                        className="flex-1 text-left flex items-center gap-2 font-medium"
                      >
                        <Layers className="w-3.5 h-3.5 text-[#D94A56]" />
                        <span>
                          Stage: <span className="capitalize">{settings.displayPreset}</span>
                        </span>
                      </button>
                      <HelpTip
                        title="Stage Presets"
                        body="Balanced shows full sidebars; Focused hides sidebars with a 2.5D Living Portrait card; Immersive renders the full living portrait or 3D room behind chat."
                        align="right"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        if (settings.displayPreset !== 'immersive') {
                          onUpdateSettings({ displayPreset: 'immersive' });
                          setArMode(true);
                        } else {
                          setArMode((a) => !a);
                        }
                        setMenuOpen(false);
                      }}
                      className="w-full px-3 py-2 rounded-xl flex items-center justify-between hover:bg-black/5 dark:hover:bg-white/5"
                    >
                      <span className="flex items-center gap-2 font-medium">
                        <Globe className="w-3.5 h-3.5 text-[#D94A56]" />
                        {arMode && isImmersive ? 'Disable AR Stage' : 'Enable AR Stage'}
                      </span>
                    </button>

                    <div className="px-3 py-2 rounded-xl flex items-center justify-between hover:bg-black/5 dark:hover:bg-white/5">
                      <label className="flex items-center gap-2 cursor-pointer flex-1 font-medium">
                        <input
                          type="checkbox"
                          checked={activeSoul.proactive.actOnItsOwn}
                          onChange={(e) =>
                            onUpdateSoulPatch(activeSoul.id, {
                              proactive: {
                                ...activeSoul.proactive,
                                actOnItsOwn: e.target.checked,
                                frequencyMinutes:
                                  e.target.checked && activeSoul.proactive.frequencyMinutes === 0
                                    ? 15
                                    : activeSoul.proactive.frequencyMinutes,
                              },
                            })
                          }
                          className="accent-[#D94A56]"
                        />
                        <span>Act on its own</span>
                      </label>
                      <HelpTip
                        title="Act On Its Own"
                        body="Allows this Soul to initiate check-in texts, voice notes, or selfies on its schedule outside Quiet Hours."
                        align="right"
                      />
                    </div>

                    <div className="w-full px-3 py-2 rounded-xl flex items-center justify-between gap-2 hover:bg-black/5 dark:hover:bg-white/5">
                      <button
                        type="button"
                        onClick={() => handleProactive('thought')}
                        disabled={isStreaming}
                        className="flex-1 text-left flex items-center gap-2 font-medium disabled:opacity-40"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-[#D94A56]" />
                        <span>Peek Thought Bubble</span>
                      </button>
                      <HelpTip
                        title="Thought Bubble"
                        body="See what your Soul is quietly thinking right now without triggering a new message."
                        align="right"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenSoulEditor(activeSoul);
                      }}
                      className="w-full px-3 py-2 rounded-xl flex items-center gap-2 font-medium hover:bg-black/5 dark:hover:bg-white/5"
                    >
                      <Sliders className="w-3.5 h-3.5 text-[#D94A56]" />
                      Fine-Tune {activeSoul.name}
                    </button>

                    {onOpenInspectContext && (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          onOpenInspectContext(activeSoul);
                        }}
                        className="w-full px-3 py-2 rounded-xl flex items-center gap-2 font-medium hover:bg-black/5 dark:hover:bg-white/5"
                      >
                        <Code2 className="w-3.5 h-3.5 text-[#D94A56]" />
                        Inspect Raw Context
                      </button>
                    )}

                    <div className="my-1 h-px bg-[#E6E1DA] dark:bg-[#272730]" />
                  </>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    setConfirmClearOpen(true);
                  }}
                  disabled={isStreaming}
                  className="w-full px-3 py-2 rounded-xl flex items-center gap-2 font-medium text-red-500 hover:bg-red-500/10 disabled:opacity-40"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Clear Chat History
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onToggleInspector}
            aria-label="Open Soul Inspector"
            title="Mind Map, Memory & Context"
            className="lg:hidden min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-[#6B635B] dark:text-[#9898A6] hover:text-[#D94A56]"
          >
            <PanelRightOpen className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Focused 2.5D Living Portrait Stage Card */}
      {isFocused && activeSoul && (
        <div className="relative z-10 mx-auto mt-2 px-4 w-full max-w-2xl flex items-center justify-between gap-3 rounded-2xl border border-[#E6E1DA] dark:border-[#272730] bg-white dark:bg-[#16161B] py-2 shadow-sm">
          <div className="flex items-center gap-3 min-w-0">
            {stageInfo.mode === '3d' ? (
              <div className="h-14 w-14 rounded-xl overflow-hidden border border-[#E6E1DA] dark:border-[#272730] bg-[#0E0E11] shrink-0">
                <ThreeAvatarScene
                  config={activeSoul.avatarConfig}
                  interactive={false}
                  className="h-full w-full"
                />
              </div>
            ) : (
              <LivingPortraitStage
                name={activeSoul.name}
                portraitSrc={stageInfo.portraitSrc}
                fallbackSrc={stageInfo.starterPreset.imageSrc}
                accentColor={stageInfo.accentColor}
                eyeY={stageInfo.eyeY}
                mouthY={stageInfo.mouthY}
                interactive
                compact
                speakingLevel={playingMsgId ? 0.35 : 0}
                className="h-14 w-14 rounded-xl border border-[#E6E1DA] dark:border-[#272730] shrink-0"
              />
            )}
            <div className="min-w-0">
              <div className="text-xs font-semibold truncate">
                {activeSoul.name} · {stageInfo.isCustomPortrait ? 'Custom Portrait' : stageInfo.starterPreset.label}
              </div>
              <div className="text-[11px] text-[#6B635B] dark:text-[#9898A6] truncate">
                {activeSoul.mindMap.activeGoals[0] || activeSoul.tagline}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => stagePortraitInputRef.current?.click()}
              disabled={uploadingStagePortrait}
              title="Upload custom portrait"
              className="px-2.5 py-1.5 rounded-xl border border-[#E6E1DA] dark:border-[#272730] hover:border-[#D94A56] text-xs font-medium flex items-center gap-1.5"
            >
              {uploadingStagePortrait ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <ImagePlus className="w-3.5 h-3.5 text-[#D94A56]" />
              )}
              <span className="hidden sm:inline">Portrait</span>
            </button>
            <input
              ref={stagePortraitInputRef}
              type="file"
              accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
              onChange={handleStagePortraitUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => handleProactive('outreach')}
              disabled={isStreaming}
              className="px-3 py-1.5 rounded-xl bg-[#D94A56]/15 text-[#D94A56] text-xs font-semibold shrink-0"
            >
              Ping Check-In
            </button>
          </div>
        </div>
      )}

      {/* Mobile Thought Bubble & Saved Branches Strip */}
      {(thoughtBubble || soulBranches.length > 0) && (
        <div className="relative z-10 px-4 pt-2 max-w-2xl mx-auto w-full flex flex-col gap-1.5">
          {thoughtBubble && activeSoul && (
            <div className="md:hidden rounded-2xl border border-[#D94A56]/35 bg-white dark:bg-[#16161B] px-3.5 py-2 text-xs flex items-center justify-between gap-2">
              <span>
                <strong className="text-[#D94A56]">{activeSoul.name}:</strong> {thoughtBubble}
              </span>
              <button
                type="button"
                onClick={() => setThoughtBubble(null)}
                aria-label="Dismiss thought"
              >
                <X className="w-3.5 h-3.5 opacity-60" />
              </button>
            </div>
          )}
          {soulBranches.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto text-[11px]">
              <GitBranch className="w-3.5 h-3.5 text-[#9898A6] shrink-0" />
              <span className="text-[#9898A6] shrink-0">Branches:</span>
              {soulBranches.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => onSwitchBranch(b.id)}
                  className="px-2.5 py-1 rounded-lg border border-[#E6E1DA] dark:border-[#272730] bg-white dark:bg-[#16161B] hover:border-[#D94A56] whitespace-nowrap shrink-0"
                >
                  {b.title}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Scrollable WhatsApp Stream */}
      <div className="relative z-10 flex-1 overflow-y-auto px-3 sm:px-6 py-4 space-y-3.5">
        {activeGroup && (
          <div className="mx-auto max-w-2xl rounded-2xl border border-[#E6E1DA] dark:border-[#272730] bg-white dark:bg-[#16161B] p-3 text-xs space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="font-semibold">{activeGroup.title}:</span>{' '}
                <span className="text-[#6B635B] dark:text-[#9898A6]">{activeGroup.scenario}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <select
                  value={activeGroup.focusSoulId || ''}
                  onChange={(e) =>
                    onUpdateGroupRoom(activeGroup.id, { focusSoulId: e.target.value || null })
                  }
                  aria-label="Group focus mode"
                  className="rounded-lg border border-[#E6E1DA] dark:border-[#272730] bg-[#FAF8F5] dark:bg-[#0E0E11] px-2 py-1 text-[11px]"
                >
                  <option value="">Focus: Balanced</option>
                  {groupSouls.map((s) => (
                    <option key={s.id} value={s.id}>
                      Focus: {s.name}
                    </option>
                  ))}
                </select>
                <select
                  value={activeGroup.turnMode}
                  onChange={(e) =>
                    onUpdateGroupRoom(activeGroup.id, {
                      turnMode: e.target.value as GroupRoom['turnMode'],
                    })
                  }
                  aria-label="Group turn mode"
                  className="rounded-lg border border-[#E6E1DA] dark:border-[#272730] bg-[#FAF8F5] dark:bg-[#0E0E11] px-2 py-1 text-[11px]"
                >
                  <option value="auto">Auto Turn</option>
                  <option value="round-robin">Round-Robin</option>
                  <option value="manual">Manual</option>
                </select>
              </div>
            </div>
          </div>
        )}

        {messages.length === 0 && (
          <div className="max-w-md mx-auto py-10 text-center text-xs text-[#6B635B] dark:text-[#9898A6]">
            {activeGroup
              ? `No messages in ${activeGroup.title} yet. Say hi or @mention a Soul below.`
              : `Start texting ${activeSoul?.name}. Every conversation builds memories and evolves their Mind Map.`}
          </div>
        )}

        {messages.map((msg, idx) => {
          const isUser = msg.role === 'user';
          const speaker = (msg.speakerSoulId && soulsById[msg.speakerSoulId]) || fallbackSoul;
          const activeText = getActiveMessageText(msg);
          const isEditing = editingId === msg.id;
          const quotedMsg = msg.replyToId
            ? messages.find((m) => m.id === msg.replyToId)
            : undefined;

          const prevMsg = messages[idx - 1];
          const showDayDivider =
            idx === 0 ||
            new Date(prevMsg.createdAt).toDateString() !== new Date(msg.createdAt).toDateString();

          return (
            <React.Fragment key={msg.id}>
              {showDayDivider && (
                <div className="flex justify-center py-1">
                  <span className="rounded-lg bg-black/5 dark:bg-[#16161B] border border-transparent dark:border-[#272730] px-2.5 py-0.5 text-[11px] text-[#6B635B] dark:text-[#9898A6]">
                    {new Date(msg.createdAt).toLocaleDateString([], {
                      weekday: 'short',
                      month: 'short',
                      day: 'numeric',
                    })}
                  </span>
                </div>
              )}

              <div
                className={`group flex gap-2.5 max-w-2xl mx-auto ${
                  isUser ? 'justify-end' : 'justify-start'
                }`}
              >
                {!isUser && speaker && (
                  <div className="pt-0.5 shrink-0">
                    <SoulAvatar name={speaker.name} src={speaker.avatarUrl} size="sm" />
                  </div>
                )}

                <div
                  className={`flex flex-col max-w-[85%] sm:max-w-[76%] ${
                    isUser ? 'items-end' : 'items-start'
                  }`}
                >
                  <div
                    className={`relative rounded-2xl px-3.5 py-2.5 shadow-sm ${
                      msg.isOOC
                        ? 'bg-amber-500/15 border border-amber-500/35 text-xs text-amber-800 dark:text-amber-200'
                        : isUser
                          ? 'bg-[#C85A44] dark:bg-[#D94A56] text-white rounded-br-sm'
                          : 'bg-white dark:bg-[#1C1C22] text-[#1A1715] dark:text-[#F2F2F5] border border-[#E6E1DA] dark:border-[#272730] rounded-bl-sm'
                    }`}
                  >
                    {!isUser && activeGroup && speaker && (
                      <div className="text-[11px] font-semibold text-[#D94A56] mb-0.5">
                        {speaker.name}
                      </div>
                    )}

                    {quotedMsg && (
                      <div className="mb-1.5 rounded-lg bg-black/15 px-2.5 py-1 text-xs border-l-2 border-current opacity-85 line-clamp-1">
                        {getActiveMessageText(quotedMsg)}
                      </div>
                    )}

                    {/* Inline Media + Corner Selfie Wand Restyle Button */}
                    {msg.imageUrl && (
                      <div className="relative mb-2 group/img">
                        <img
                          src={msg.imageUrl}
                          alt="Chat attachment"
                          className="max-h-72 w-full rounded-xl object-cover"
                        />
                        {!isUser && !activeGroup && activeSoul && (
                          <button
                            type="button"
                            onClick={() => {
                              setWandPrompt(`Restyle look in ${activeSoul.avatarConfig.room}`);
                              setWandPromptOpen(true);
                            }}
                            title="Selfie Wand: Restyle or reshoot pose"
                            aria-label="Restyle selfie with Selfie Wand"
                            className="absolute top-2 right-2 p-1.5 rounded-lg bg-[#0E0E11]/85 border border-[#272730] text-[#F2F2F5] hover:border-[#D94A56] hover:text-[#D94A56]"
                          >
                            <Wand2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    )}

                    {msg.videoUrl && (
                      <video
                        src={msg.videoUrl}
                        controls
                        autoPlay
                        loop
                        muted
                        playsInline
                        className="mb-2 max-h-72 w-full rounded-xl"
                      />
                    )}

                    {msg.audioUrl && (
                      <VoiceNotePlayer
                        src={msg.audioUrl}
                        title={`${speaker?.name || 'Soul'} Voice Note`}
                        className="mb-2 max-w-sm w-full"
                        onPlayStart={() => {
                          if (audioRef.current) {
                            audioRef.current.pause();
                            audioRef.current = null;
                            setPlayingMsgId(null);
                          }
                        }}
                      />
                    )}

                    {isEditing ? (
                      <div className="space-y-2 min-w-[220px] sm:min-w-[300px]">
                        <textarea
                          value={editDraft}
                          onChange={(e) => setEditDraft(e.target.value)}
                          rows={3}
                          aria-label="Edit message text"
                          className="w-full rounded-xl bg-black/20 p-2 text-sm"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="px-2.5 py-1 rounded-lg text-xs"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (editDraft.trim() && target) {
                                onUpdateMessage(target, msg.id, (m) => ({
                                  ...m,
                                  variants: m.variants.map((v, idx2) =>
                                    idx2 === m.activeVariantIndex ? editDraft.trim() : v
                                  ),
                                }));
                              }
                              setEditingId(null);
                            }}
                            className="px-3 py-1 rounded-lg text-xs font-semibold bg-[#0E0E11] text-white"
                          >
                            Save
                          </button>
                        </div>
                      </div>
                    ) : (
                      renderWhatsAppText(activeText)
                    )}

                    {msg.urlPreviews && msg.urlPreviews.length > 0 && (
                      <div className="mt-2 space-y-1.5">
                        {msg.urlPreviews.map((preview, pIdx) => (
                          <a
                            key={pIdx}
                            href={preview.url}
                            target="_blank"
                            rel="noreferrer"
                            className="block rounded-xl border border-black/15 dark:border-[#2E2E3A] bg-black/15 dark:bg-[#0E0E11] p-2.5 hover:border-[#D94A56] transition-colors"
                          >
                            <div className="flex items-start justify-between gap-2 text-xs">
                              <div className="min-w-0">
                                <div className="text-[10px] font-semibold uppercase tracking-wide opacity-75">
                                  {preview.siteName || 'Link Reader'}
                                </div>
                                <div className="font-semibold line-clamp-1">{preview.title}</div>
                                <div className="text-[11px] opacity-80 line-clamp-2 mt-0.5">
                                  {preview.description}
                                </div>
                              </div>
                              <ExternalLink className="w-3.5 h-3.5 shrink-0 opacity-75 mt-0.5" />
                            </div>
                          </a>
                        ))}
                      </div>
                    )}

                    {msg.sources && msg.sources.length > 0 && (
                      <div className="mt-2 pt-1.5 border-t border-black/10 dark:border-white/10 flex flex-wrap gap-1.5">
                        {msg.sources.map((src, sIdx) => (
                          <a
                            key={sIdx}
                            href={src.uri}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[10px] underline opacity-80 hover:opacity-100"
                          >
                            {src.title}
                          </a>
                        ))}
                      </div>
                    )}

                    <div
                      className={`mt-1 flex items-center justify-end gap-1 text-[10px] font-mono-tabular ${
                        isUser ? 'text-white/75' : 'text-[#6B635B] dark:text-[#9898A6]'
                      }`}
                    >
                      <span>
                        {new Date(msg.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                      {isUser && <CheckCheck className="w-3 h-3" />}
                    </div>

                    {msg.reactions && msg.reactions.length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {msg.reactions.map((emoji, rIdx) => (
                          <span
                            key={rIdx}
                            className="rounded-full bg-[#FAF8F5] dark:bg-[#0E0E11] border border-[#E6E1DA] dark:border-[#272730] px-1.5 py-0.5 text-xs shadow-sm"
                          >
                            {emoji}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {!isUser && msg.actionProposals && msg.actionProposals.length > 0 && (
                    <div className="w-full space-y-2 mt-1">
                      {msg.actionProposals.map((prop) => (
                        <ActionProposalCard
                          key={prop.id}
                          proposal={prop}
                          soulName={speaker?.name || 'Soul'}
                          onApprove={(edited) =>
                            handleApproveActionProposal(msg.id, prop.id, edited)
                          }
                          onDismiss={() => handleDismissActionProposal(msg.id, prop.id)}
                        />
                      ))}
                    </div>
                  )}

                  {/* Message Action Toolbar (subtle, reveals on hover/touch) */}
                  {!isEditing && target && (
                    <div className="mt-1 flex flex-wrap items-center gap-0.5 px-1 text-xs text-[#6B635B] dark:text-[#9898A6] opacity-80 group-hover:opacity-100 transition-opacity">
                      {!isUser && msg.variants.length > 1 && (
                        <div className="flex items-center gap-0.5 mr-1">
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateMessage(target, msg.id, (m) => ({
                                ...m,
                                activeVariantIndex:
                                  (m.activeVariantIndex - 1 + m.variants.length) %
                                  m.variants.length,
                              }))
                            }
                            aria-label="Previous response variant"
                            className="p-1 rounded-lg hover:bg-white/5"
                          >
                            <ChevronLeft className="w-3.5 h-3.5" />
                          </button>
                          <span className="font-mono-tabular text-[11px]">
                            {msg.activeVariantIndex + 1}/{msg.variants.length}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateMessage(target, msg.id, (m) => ({
                                ...m,
                                activeVariantIndex:
                                  (m.activeVariantIndex + 1) % m.variants.length,
                              }))
                            }
                            aria-label="Next response variant"
                            className="p-1 rounded-lg hover:bg-white/5"
                          >
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          setReactPickerMsgId(reactPickerMsgId === msg.id ? null : msg.id)
                        }
                        aria-label="React with emoji"
                        className="p-1.5 rounded-lg hover:bg-white/5"
                      >
                        <Smile className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setReplyTo(msg)}
                        aria-label="Reply to message"
                        className="p-1.5 rounded-lg hover:bg-white/5"
                      >
                        <Reply className="w-3.5 h-3.5" />
                      </button>

                      {!isUser && speaker && (
                        <>
                          {/* Granular status indicators for audio action */}
                          {msgAudioStates[msg.id]?.state && msgAudioStates[msg.id].state !== 'idle' && (
                            <div className="flex items-center gap-1.5 mr-0.5">
                              {msgAudioStates[msg.id].state === 'synthesizing' && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[11px] font-medium animate-pulse">
                                  <Loader2 className="w-3 h-3 animate-spin text-amber-400" />
                                  Synthesizing...
                                </span>
                              )}
                              {msgAudioStates[msg.id].state === 'buffering' && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 text-[11px] font-medium">
                                  <Loader2 className="w-3 h-3 animate-spin text-cyan-400" />
                                  Buffering...
                                </span>
                              )}
                              {msgAudioStates[msg.id].state === 'playing' && (
                                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#D94A56]/15 border border-[#D94A56]/30 text-[#D94A56] text-[11px] font-medium">
                                  <span className="flex items-center gap-0.5 h-3">
                                    <span className="w-0.5 h-2 bg-[#D94A56] animate-pulse rounded-full" />
                                    <span className="w-0.5 h-3 bg-[#D94A56] animate-pulse delay-75 rounded-full" />
                                    <span className="w-0.5 h-1.5 bg-[#D94A56] animate-pulse delay-150 rounded-full" />
                                  </span>
                                  Playing
                                </span>
                              )}
                              {msgAudioStates[msg.id].state === 'error' && (
                                <span
                                  role="alert"
                                  className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-red-950/60 border border-red-500/40 text-red-300 text-[11px]"
                                  title={msgAudioStates[msg.id].error || 'Audio generation failed'}
                                >
                                  <AlertCircle className="w-3 h-3 text-red-400 shrink-0" />
                                  <span className="truncate max-w-[180px] sm:max-w-[260px]">
                                    {msgAudioStates[msg.id].error || 'Voice failed'}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => handleSpeak(msg)}
                                    className="text-red-100 hover:text-white bg-red-500/20 hover:bg-red-500/35 px-1.5 py-0.5 rounded font-semibold flex items-center gap-0.5 ml-0.5 cursor-pointer shrink-0 transition-colors"
                                  >
                                    <RotateCcw className="w-2.5 h-2.5" />
                                    Retry
                                  </button>
                                </span>
                              )}
                            </div>
                          )}

                          <button
                            type="button"
                            onClick={() => handleSpeak(msg)}
                            disabled={msgAudioStates[msg.id]?.state === 'synthesizing'}
                            aria-label={
                              playingMsgId === msg.id
                                ? `Stop voice for ${speaker.name}`
                                : msgAudioStates[msg.id]?.state === 'error'
                                ? `Retry voice for ${speaker.name}`
                                : `Play voice for ${speaker.name}`
                            }
                            title={
                              msgAudioStates[msg.id]?.state === 'error'
                                ? `Error: ${msgAudioStates[msg.id]?.error || 'Failed'}. Click to retry.`
                                : msgAudioStates[msg.id]?.state === 'synthesizing'
                                ? 'Synthesizing voice...'
                                : msgAudioStates[msg.id]?.state === 'buffering'
                                ? 'Buffering audio...'
                                : playingMsgId === msg.id
                                ? 'Stop voice readout'
                                : `Play voice for ${speaker.name}`
                            }
                            className={`p-1.5 rounded-lg hover:bg-white/5 flex items-center gap-1 transition-colors ${
                              msgAudioStates[msg.id]?.state === 'error' ? 'text-red-400 hover:text-red-300' : ''
                            }`}
                          >
                            {msgAudioStates[msg.id]?.state === 'synthesizing' ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />
                            ) : msgAudioStates[msg.id]?.state === 'buffering' ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-400" />
                            ) : playingMsgId === msg.id ? (
                              <VolumeX className="w-3.5 h-3.5 text-[#D94A56]" />
                            ) : msgAudioStates[msg.id]?.state === 'error' ? (
                              <RotateCcw className="w-3.5 h-3.5 text-red-400" />
                            ) : (
                              <Volume2 className="w-3.5 h-3.5" />
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleRegenerate(msg)}
                            disabled={isStreaming}
                            aria-label={`Swipe regenerate ${speaker.name}`}
                            className="p-1.5 rounded-lg hover:bg-white/5 disabled:opacity-40"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(msg.id);
                          setEditDraft(activeText);
                        }}
                        aria-label="Edit message"
                        className="p-1.5 rounded-lg hover:bg-white/5"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>

                      {!activeGroup && activeSoul && (
                        <button
                          type="button"
                          onClick={() => onCreateBranch(activeSoul.id, msg.id)}
                          aria-label="Fork new branch from here"
                          title="Fork chat branch from here"
                          className="p-1.5 rounded-lg hover:bg-white/5"
                        >
                          <GitBranch className="w-3.5 h-3.5" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => onDeleteMessage(target, msg.id)}
                        aria-label="Delete message"
                        className="p-1.5 rounded-lg hover:bg-red-500/10 hover:text-red-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>

                      {reactPickerMsgId === msg.id && (
                        <div className="ml-1 flex items-center gap-1 rounded-xl border border-[#272730] bg-[#16161B] px-2 py-1 shadow">
                          {REACTION_CHOICES.map((em) => (
                            <button
                              key={em}
                              type="button"
                              onClick={() => {
                                onUpdateMessage(target, msg.id, (m) => ({
                                  ...m,
                                  reactions: Array.from(new Set([...(m.reactions || []), em])),
                                }));
                                setReactPickerMsgId(null);
                              }}
                              className="hover:scale-125 transition-transform"
                            >
                              {em}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </React.Fragment>
          );
        })}

        {(isStreaming || isCapturingSelfie) && (streamingSpeaker || fallbackSoul) && (
          <div className="flex gap-2.5 max-w-2xl mx-auto justify-start">
            <SoulAvatar
              name={(streamingSpeaker || fallbackSoul).name}
              src={(streamingSpeaker || fallbackSoul).avatarUrl}
              size="sm"
            />
            <div className="rounded-2xl rounded-bl-sm px-4 py-2.5 bg-white dark:bg-[#1C1C22] border border-[#E6E1DA] dark:border-[#272730]">
              {isCapturingSelfie ? (
                <span className="text-xs text-[#6B635B] dark:text-[#9898A6]">
                  Snapping 3D selfie in studio…
                </span>
              ) : streamingText ? (
                renderWhatsAppText(streamingText)
              ) : retryStatus ? (
                <div className="flex items-center gap-2.5 text-xs">
                  <span className="h-2 w-2 rounded-full bg-amber-400 animate-pulse shrink-0" />
                  <span className="text-[#6B635B] dark:text-[#9898A6]">
                    {retryStatus.reason} — retrying (attempt {retryStatus.attempt})…
                    {queuedCount > 0 ? ` · ${queuedCount} queued` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={cancelActivePipeline}
                    className="px-2.5 py-1 rounded-lg border border-[#E6E1DA] dark:border-[#272730] bg-black/5 dark:bg-white/5 text-[#1A1715] dark:text-[#F2F2F5] hover:border-[#D94A56] text-[11px] font-medium shrink-0"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <span className="text-xs text-[#6B635B] dark:text-[#9898A6]">
                  Typing…{queuedCount > 0 ? ` (${queuedCount} queued)` : ''}
                </span>
              )}
            </div>
          </div>
        )}

        {isGeneratingVoiceNote && (
          <div className="flex gap-2.5 max-w-2xl mx-auto justify-start animate-pulse">
            <SoulAvatar
              name={activeSoul?.name || 'Soul'}
              src={activeSoul?.avatarUrl}
              size="sm"
            />
            <div className="rounded-2xl rounded-bl-sm px-4 py-3 bg-[#16161B] border border-amber-500/30 text-[#F2F2F5] shadow-sm">
              <div className="flex items-center gap-2.5 text-xs">
                <Loader2 className="w-4 h-4 animate-spin text-amber-400 shrink-0" />
                <div>
                  <div className="font-semibold text-amber-200">Recording & synthesizing voice note...</div>
                  <div className="text-[11px] text-[#A0A0AB]">Generating spoken audio with {activeSoul?.name || 'companion'}</div>
                </div>
              </div>
            </div>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="max-w-2xl mx-auto rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300 flex items-center justify-between gap-3"
          >
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="px-3 py-1 rounded-lg text-xs font-medium bg-red-500/15 shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        <div ref={scrollAnchorRef} />
      </div>

      {/* Group Manual Speaker Cue (compact when manual mode or cueing a specific Soul) */}
      {activeGroup && groupSouls.length > 0 && activeGroup.turnMode === 'manual' && (
        <div className="relative z-10 shrink-0 px-3 sm:px-6 py-1.5 border-t border-[#E6E1DA] dark:border-[#272730] bg-[#FAF8F5] dark:bg-[#16161B] flex items-center gap-2 overflow-x-auto">
          <span className="text-[11px] text-[#9898A6] shrink-0">Cue next:</span>
          {groupSouls.map((soul) => (
            <button
              key={soul.id}
              type="button"
              onClick={() => void generateResponseForSoul(soul, messages, activeGroup.scenario)}
              disabled={isStreaming}
              className="px-2.5 py-1 rounded-xl text-xs font-medium border border-[#272730] bg-[#1C1C22] text-[#F2F2F5] hover:border-[#D94A56] shrink-0 disabled:opacity-40"
            >
              {soul.name}
            </button>
          ))}
        </div>
      )}

      {/* Sleek Decluttered Composer */}
      <div className="relative z-10 shrink-0 px-3 sm:px-6 py-2.5 border-t border-[#E6E1DA] dark:border-[#272730] bg-[#FAF8F5] dark:bg-[#16161B] space-y-2">
        {/* Slash Command Autocomplete */}
        {slashSuggestions.length > 0 && (
          <div className="max-w-2xl mx-auto rounded-xl border border-[#272730] bg-[#0E0E11] p-1.5 space-y-0.5 text-xs shadow-lg">
            {slashSuggestions.map((item) => (
              <button
                key={item.command}
                type="button"
                onClick={() => {
                  if (item.prompt) {
                    setDraft(item.prompt);
                  } else if (item.command === '/ooc') {
                    setOocMode(true);
                    setDraft('');
                  } else {
                    setDraft(`${item.command} `);
                  }
                }}
                className="w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between hover:bg-[#1C1C22] text-left"
              >
                <span>
                  <strong className="font-mono-tabular text-[#D94A56] mr-2">{item.command}</strong>
                  <span className="text-[#F2F2F5]">{item.label}</span>
                </span>
                <span className="text-[10px] text-[#9898A6] truncate max-w-[180px]">{item.hint}</span>
              </button>
            ))}
          </div>
        )}

        {/* @Mention Autocomplete inside Group Chats */}
        {mentionSuggestions.length > 0 && (
          <div className="max-w-2xl mx-auto rounded-xl border border-[#272730] bg-[#0E0E11] p-1.5 flex flex-wrap gap-1.5 text-xs shadow-lg">
            {mentionSuggestions.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() =>
                  setDraft((prev) => prev.replace(/@([^\s]*)$/, `@${s.name} `))
                }
                className="px-2.5 py-1 rounded-lg bg-[#1C1C22] hover:border-[#D94A56] border border-[#272730] flex items-center gap-1.5 text-[#F2F2F5]"
              >
                <SoulAvatar name={s.name} src={s.avatarUrl} size="xs" />
                <span>@{s.name}</span>
              </button>
            ))}
          </div>
        )}

        {/* Active mode indicators (only rendered when active) */}
        {(oocMode || replyTo || pendingImageUrl) && (
          <div className="max-w-2xl mx-auto flex items-center justify-between gap-2 rounded-xl border border-[#272730] bg-[#0E0E11] px-3 py-1.5 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              {oocMode && (
                <span className="px-2 py-0.5 rounded bg-amber-600 text-white font-semibold shrink-0">
                  OOC Direction
                </span>
              )}
              {replyTo && (
                <span className="truncate text-[#9898A6]">
                  Replying to: {getActiveMessageText(replyTo)}
                </span>
              )}
              {pendingImageUrl && (
                <div className="flex items-center gap-2">
                  <img
                    src={pendingImageUrl}
                    alt="Upload preview"
                    className="h-8 w-8 rounded-lg object-cover"
                  />
                  <span>Photo ready (Vision)</span>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setOocMode(false);
                setReplyTo(null);
                setPendingImageUrl(null);
              }}
              aria-label="Clear mode or attachment"
            >
              <X className="w-4 h-4 text-[#9898A6]" />
            </button>
          </div>
        )}

        {/* Consolidated "+" Quick Actions & Media Tray */}
        {attachOpen && (
          <div className="max-w-2xl mx-auto rounded-2xl border border-[#272730] bg-[#0E0E11] p-3 space-y-2.5 text-xs shadow-xl">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setCoupleCapturePending(false);
                  photoInputRef.current?.click();
                }}
                className="flex items-center gap-2 p-2 rounded-xl hover:bg-[#1C1C22]"
              >
                <ImagePlus className="w-4 h-4 text-[#D94A56]" />
                <span>Send Photo</span>
              </button>

              {!activeGroup && activeSoul && (
                <>
                  <button
                    type="button"
                    onClick={() => void handleSelfieAction('selfie')}
                    className="flex items-center gap-2 p-2 rounded-xl hover:bg-[#1C1C22]"
                  >
                    <Camera className="w-4 h-4 text-[#D94A56]" />
                    <span>AI Selfie</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSelfieAction('autoselfie')}
                    className="flex items-center gap-2 p-2 rounded-xl hover:bg-[#1C1C22]"
                  >
                    <Sparkles className="w-4 h-4 text-[#D94A56]" />
                    <span>Autoselfie</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAttachOpen(false);
                      setWandPromptOpen(true);
                    }}
                    className="flex items-center gap-2 p-2 rounded-xl hover:bg-[#1C1C22]"
                  >
                    <Wand2 className="w-4 h-4 text-[#D94A56]" />
                    <span>Selfie Wand</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCoupleCapturePending(true);
                      coupleInputRef.current?.click();
                    }}
                    className="flex items-center gap-2 p-2 rounded-xl hover:bg-[#1C1C22]"
                  >
                    <MessageSquarePlus className="w-4 h-4 text-[#D94A56]" />
                    <span>Couple Selfie</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSelfieAction('video')}
                    className="flex items-center gap-2 p-2 rounded-xl hover:bg-[#1C1C22]"
                  >
                    <Film className="w-4 h-4 text-[#D94A56]" />
                    <span>Video Selfie</span>
                  </button>
                </>
              )}
            </div>

            <div className="pt-2 border-t border-[#272730] flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setOocMode((m) => !m);
                  setAttachOpen(false);
                }}
                className={`px-2.5 py-1.5 rounded-lg font-medium border ${
                  oocMode
                    ? 'border-amber-500 bg-amber-500/20 text-amber-200'
                    : 'border-[#272730] bg-[#16161B] text-[#D6D6DF]'
                }`}
              >
                OOC Scene Cue
              </button>

              {!activeGroup && activeSoul && (
                <>
                  <button
                    type="button"
                    onClick={() => void handleRequestVoiceNote()}
                    className="px-2.5 py-1.5 rounded-lg border border-[#272730] bg-[#16161B] text-[#D94A56] font-semibold flex items-center gap-1.5"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    Voice Note
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleProactive('thought')}
                    className="px-2.5 py-1.5 rounded-lg border border-[#272730] bg-[#16161B] text-[#D6D6DF] flex items-center gap-1.5"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#D94A56]" />
                    Thought Bubble
                  </button>
                </>
              )}

              {shortcuts.map((sc) => (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => {
                    setDraft(sc.prompt);
                    setAttachOpen(false);
                  }}
                  className="px-2.5 py-1.5 rounded-lg border border-[#272730] bg-[#16161B] text-[#D6D6DF] hover:border-[#D94A56]"
                >
                  {sc.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {wandPromptOpen && (
          <div className="max-w-2xl mx-auto flex gap-2">
            <input
              type="text"
              value={wandPrompt}
              onChange={(e) => setWandPrompt(e.target.value)}
              placeholder="Describe the selfie pose or mood (e.g. sipping espresso in the cafe)..."
              className="flex-1 min-h-[40px] rounded-xl border border-[#272730] bg-[#0E0E11] px-3 text-xs text-[#F2F2F5]"
            />
            <button
              type="button"
              onClick={() => void handleSelfieAction('wand', wandPrompt)}
              className="px-3.5 rounded-xl bg-[#D94A56] text-white text-xs font-semibold"
            >
              Snap
            </button>
            <button
              type="button"
              onClick={() => setWandPromptOpen(false)}
              className="px-2 rounded-xl text-xs text-[#9898A6]"
            >
              Cancel
            </button>
          </div>
        )}

        <input
          ref={photoInputRef}
          type="file"
          accept="image/*"
          onChange={handlePhotoAttach}
          className="hidden"
        />
        <input
          ref={coupleInputRef}
          type="file"
          accept="image/*"
          onChange={handlePhotoAttach}
          className="hidden"
        />

        {/* Minimal WhatsApp/iMessage Composer Row */}
        <div className="max-w-2xl mx-auto flex items-end gap-2">
          <button
            type="button"
            onClick={() => setAttachOpen((o) => !o)}
            aria-label="Open media, selfies, and quick actions"
            className="min-h-[44px] min-w-[44px] shrink-0 rounded-2xl border border-[#E6E1DA] dark:border-[#272730] bg-white dark:bg-[#1C1C22] text-[#6B635B] dark:text-[#9898A6] flex items-center justify-center hover:text-[#D94A56]"
          >
            <Plus className={`w-5 h-5 transition-transform ${attachOpen ? 'rotate-45' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => void toggleVoiceRecording()}
            disabled={isTranscribing || isStreaming}
            aria-label={isRecording ? 'Stop recording voice note' : 'Record voice note'}
            className={`min-h-[44px] min-w-[44px] shrink-0 rounded-2xl flex items-center justify-center border transition-colors ${
              isRecording
                ? 'bg-[#D94A56] text-white border-[#D94A56]'
                : 'border-[#E6E1DA] dark:border-[#272730] bg-white dark:bg-[#1C1C22] text-[#6B635B] dark:text-[#9898A6] hover:text-[#D94A56]'
            }`}
          >
            {isRecording ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
          </button>

          <div className="flex-1 relative">
            <textarea
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                e.target.style.height = 'auto';
                e.target.style.height = `${Math.min(e.target.scrollHeight, 132)}px`;
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSend();
                }
              }}
              rows={1}
              placeholder={
                oocMode
                  ? 'Live OOC scene direction…'
                  : isTranscribing
                    ? 'Transcribing voice note…'
                    : activeGroup
                      ? `Text ${activeGroup.title}… (@ /)`
                      : `Text ${activeSoul?.name || 'Soul'}… (/ cmd)`
              }
              aria-label="Message input"
              className="w-full min-h-[44px] max-h-32 resize-none rounded-2xl border border-[#E6E1DA] dark:border-[#272730] bg-white dark:bg-[#0E0E11] px-3.5 py-2.5 text-sm sm:text-[15px] leading-[22px] placeholder:truncate focus:outline-none focus:ring-2 focus:ring-[#D94A56]"
            />
          </div>

          {isStreaming && !draft.trim() && !pendingImageUrl ? (
            <button
              type="button"
              onClick={cancelActivePipeline}
              aria-label="Stop generating response"
              className="min-h-[44px] min-w-[44px] shrink-0 rounded-2xl bg-[#272730] text-white flex items-center justify-center"
            >
              <Square className="w-4 h-4 fill-current" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleSend()}
              disabled={!draft.trim() && !pendingImageUrl}
              aria-label="Send message"
              className="min-h-[44px] min-w-[44px] shrink-0 rounded-2xl bg-[#C85A44] dark:bg-[#D94A56] text-white flex items-center justify-center disabled:opacity-40"
            >
              <Send className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Confirm Clear Chat History */}
      <ConfirmModal
        open={confirmClearOpen}
        title={activeGroup ? `Clear ${activeGroup.title}?` : `Clear chat with ${activeSoul?.name}?`}
        description="This removes visible messages in this thread. Long-term memories and the Mind Map remain intact unless cleared separately."
        confirmLabel="Clear Chat"
        tone="warning"
        onCancel={() => setConfirmClearOpen(false)}
        onConfirm={() => {
          setConfirmClearOpen(false);
          if (activeGroup) {
            onClearGroupMessages(activeGroup.id);
          } else if (activeSoul) {
            onResetThread(activeSoul.id);
          }
        }}
      />
    </div>
  );
};
