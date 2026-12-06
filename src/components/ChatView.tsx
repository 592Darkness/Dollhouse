import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Edit3,
  ExternalLink,
  Film,
  GitBranch,
  ImagePlus,
  Layers,
  MessageSquarePlus,
  Mic,
  MicOff,
  PanelRightOpen,
  Phone,
  Plus,
  RefreshCw,
  Reply,
  RotateCcw,
  Send,
  Smile,
  Sparkles,
  Square,
  Trash2,
  Video,
  Volume2,
  VolumeX,
  Wand2,
  X,
} from 'lucide-react';
import type {
  AppSettings,
  CalendarEvent,
  ChatBranch,
  ChatMessage,
  ChatShortcut,
  DisplayPreset,
  Doll,
  GroupRoom,
  JournalEntry,
  MemoryItem,
  UserPersona,
} from '../types/doll';
import {
  buildDollSystemInstruction,
  buildGeminiContents,
  buildTimeAwarenessContext,
  extractUrls,
  getActiveMessageText,
  inferExpressionFromText,
  isWithinQuietHours,
  matchJournalEntries,
  retrieveRelevantMemories,
} from '../utils/memoryEngine';
import {
  choreographSelfieScene,
  embedTexts,
  fetchDollReaction,
  fetchProactiveThoughtOrOutreach,
  fetchUrlPreview,
  pickNextGroupSpeaker,
  streamDollReply,
  synthesizeDollVoice,
  transcribeVoiceNote,
} from '../services/geminiClient';
import { uid } from '../hooks/useDollhouseStore';
import { DollAvatar } from './DollAvatar';
import { Live2DSprite } from './Live2DSprite';
import { ThreeAvatarScene, type ThreeAvatarHandle } from './ThreeAvatarScene';

interface ChatViewProps {
  activeDoll: Doll;
  activeGroup: GroupRoom | null;
  dolls: Doll[];
  messages: ChatMessage[];
  branches: ChatBranch[];
  memories: MemoryItem[];
  journals: JournalEntry[];
  calendarEvents: CalendarEvent[];
  persona: UserPersona;
  shortcuts: ChatShortcut[];
  settings: AppSettings;
  onAppendMessage: (
    target: { type: 'doll'; dollId: string } | { type: 'group'; groupId: string },
    message: ChatMessage
  ) => void;
  onUpdateMessage: (
    target: { type: 'doll'; dollId: string } | { type: 'group'; groupId: string },
    messageId: string,
    updater: (msg: ChatMessage) => ChatMessage
  ) => void;
  onDeleteMessage: (
    target: { type: 'doll'; dollId: string } | { type: 'group'; groupId: string },
    messageId: string
  ) => void;
  onCreateBranch: (dollId: string, messageId: string, title?: string) => void;
  onSwitchBranch: (branchId: string) => void;
  onRewindToMessage: (
    target: { type: 'doll'; dollId: string } | { type: 'group'; groupId: string },
    messageId: string
  ) => void;
  onResetThread: (dollId: string) => void;
  onUpdateDollPatch: (dollId: string, patch: Partial<Doll>) => void;
  onUpdateGroupRoom: (groupId: string, patch: Partial<GroupRoom>) => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onOpenDollEditor: (doll: Doll) => void;
  onOpenCall: (withVideo: boolean) => void;
  onToggleInspector: () => void;
  onAutoConsolidate: (doll: Doll, recentMessages: ChatMessage[]) => void;
}

const REACTION_CHOICES = ['❤️', '😂', '😮', '🔥', '👍', '🥺'];

const BUILTIN_SLASH_COMMANDS = [
  { command: '/ooc', label: 'OOC Scene Direction', hint: 'Inject high-priority scene cue' },
  { command: '/note', label: 'Save Shared Note', hint: 'Append directly to shared notes' },
  { command: '/selfie', label: 'Snap AI Selfie', hint: 'Generate a studio selfie now' },
  { command: '/video', label: 'Video Selfie Loop', hint: 'Record short 3D selfie loop' },
];

export const ChatView: React.FC<ChatViewProps> = ({
  activeDoll,
  activeGroup,
  dolls,
  messages,
  branches,
  memories,
  journals,
  calendarEvents,
  persona,
  shortcuts,
  settings,
  onAppendMessage,
  onUpdateMessage,
  onDeleteMessage,
  onCreateBranch,
  onSwitchBranch,
  onResetThread,
  onUpdateDollPatch,
  onUpdateGroupRoom,
  onUpdateSettings,
  onOpenDollEditor,
  onOpenCall,
  onToggleInspector,
  onAutoConsolidate,
}) => {
  const [draft, setDraft] = useState('');
  const [oocMode, setOocMode] = useState(false);
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [pendingImageUrl, setPendingImageUrl] = useState<string | null>(null);
  const [attachOpen, setAttachOpen] = useState(false);
  const [wandPromptOpen, setWandPromptOpen] = useState(false);
  const [wandPrompt, setWandPrompt] = useState('');
  const [coupleCapturePending, setCoupleCapturePending] = useState(false);
  const [thoughtBubble, setThoughtBubble] = useState<string | null>(null);
  const [arMode, setArMode] = useState(false);

  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [streamingSpeaker, setStreamingSpeaker] = useState<Doll | null>(null);
  const [isCapturingSelfie, setIsCapturingSelfie] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [reactPickerMsgId, setReactPickerMsgId] = useState<string | null>(null);
  const [playingMsgId, setPlayingMsgId] = useState<string | null>(null);
  const [loadingTtsId, setLoadingTtsId] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const scrollAnchorRef = useRef<HTMLDivElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const coupleInputRef = useRef<HTMLInputElement | null>(null);
  const threeRef = useRef<ThreeAvatarHandle | null>(null);
  const studioCaptureRef = useRef<ThreeAvatarHandle | null>(null);

  const target = useMemo(
    () =>
      activeGroup
        ? ({ type: 'group', groupId: activeGroup.id } as const)
        : ({ type: 'doll', dollId: activeDoll.id } as const),
    [activeGroup, activeDoll.id]
  );

  const dollsById = useMemo(() => {
    const map: Record<string, Doll> = {};
    for (const d of dolls) map[d.id] = d;
    return map;
  }, [dolls]);

  const groupDolls = useMemo(() => {
    if (!activeGroup) return [];
    return activeGroup.dollIds.map((id) => dollsById[id]).filter(Boolean);
  }, [activeGroup, dollsById]);

  const dollBranches = useMemo(
    () => (activeGroup ? [] : branches.filter((b) => b.dollId === activeDoll.id)),
    [branches, activeDoll.id, activeGroup]
  );

  const slashSuggestions = useMemo(() => {
    if (!draft.startsWith('/') || draft.includes(' ')) return [];
    const q = draft.toLowerCase();
    const combined = [
      ...BUILTIN_SLASH_COMMANDS.map((c) => ({ ...c, prompt: '' })),
      ...shortcuts.map((s) => ({ command: s.command, label: s.label, hint: s.prompt, prompt: s.prompt })),
    ];
    return combined.filter((item) => item.command.toLowerCase().startsWith(q));
  }, [draft, shortcuts]);

  useEffect(() => {
    scrollAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, streamingText]);

  useEffect(() => {
    setErrorMsg(null);
    setEditingId(null);
    setReplyTo(null);
    setThoughtBubble(null);
  }, [activeDoll.id, activeGroup?.id]);

  // Autonomous "Act on its own" proactive scheduler respecting quiet hours + outreach preferences
  useEffect(() => {
    if (
      activeGroup ||
      !activeDoll.proactive.actOnItsOwn ||
      !activeDoll.proactive.frequencyMinutes
    ) {
      return;
    }

    const ms = Math.max(1, activeDoll.proactive.frequencyMinutes) * 60000;
    const timer = window.setInterval(async () => {
      if (isStreaming || isCapturingSelfie) return;
      if (isWithinQuietHours(activeDoll.proactive.quietStart, activeDoll.proactive.quietEnd)) {
        return;
      }
      try {
        const recentTranscript = messages
          .slice(-4)
          .map((m) => getActiveMessageText(m))
          .join('\n');
        const timeCtx = buildTimeAwarenessContext({
          lastMessageAt: messages[messages.length - 1]?.createdAt,
          sleepStart: activeDoll.proactive.sleepStart,
          wakeTime: activeDoll.proactive.wakeTime,
          calendarEvents: calendarEvents.filter((c) => c.dollId === activeDoll.id),
        });

        const roll = Math.random();
        if (activeDoll.proactive.allowSelfies && roll < 0.25) {
          await handleSelfieAction('autoselfie');
          return;
        }

        const res = await fetchProactiveThoughtOrOutreach({
          dollName: activeDoll.name,
          userName: persona.name,
          mood: activeDoll.mindMap.currentMood,
          directive: activeDoll.proactive.directive,
          timeSummary: timeCtx.summaryLine,
          mode: 'outreach',
          recentTranscript,
        });

        if (res.message) {
          let audioUrl: string | undefined;
          if (activeDoll.proactive.allowVoiceNotes && roll >= 0.25 && roll < 0.5) {
            try {
              audioUrl = await synthesizeDollVoice({
                text: res.message,
                voiceName: activeDoll.voiceName,
                voiceStyle: activeDoll.voiceStyle,
                emotive: true,
                clonedVoiceProfile: activeDoll.clonedVoiceProfile,
              });
            } catch {
              // fallback cleanly to text
            }
          }
          onAppendMessage(target, {
            id: uid('msg'),
            role: 'doll',
            speakerDollId: activeDoll.id,
            variants: [res.message],
            activeVariantIndex: 0,
            createdAt: Date.now(),
            ...(audioUrl ? { audioUrl } : {}),
          });
        }
      } catch {
        // silent background check-in skip on transient error
      }
    }, ms);

    return () => window.clearInterval(timer);
  }, [
    activeGroup,
    activeDoll.id,
    activeDoll.proactive.actOnItsOwn,
    activeDoll.proactive.frequencyMinutes,
    activeDoll.proactive.quietStart,
    activeDoll.proactive.quietEnd,
    activeDoll.proactive.allowSelfies,
    activeDoll.proactive.allowVoiceNotes,
    isStreaming,
    isCapturingSelfie,
  ]);

  const generateResponseForDoll = async (
    speaker: Doll,
    historyMessages: ChatMessage[],
    queryHint: string,
    options?: { regenerateMessageId?: string; oocDirective?: string }
  ) => {
    setErrorMsg(null);
    setIsStreaming(true);
    setStreamingText('');
    setStreamingSpeaker(speaker);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const recentWindowText = [
        queryHint,
        ...historyMessages.slice(-4).map((m) => getActiveMessageText(m)),
      ].join('\n');

      const activeJournals = matchJournalEntries(journals, recentWindowText, speaker.id, 4);
      const urls = extractUrls(recentWindowText);

      let queryEmbedding: number[] | undefined;
      const hasEmbeddings = memories.some(
        (m) => m.dollId === speaker.id && m.embedding && m.embedding.length > 0
      );
      if (hasEmbeddings && queryHint.trim()) {
        try {
          const vecs = await embedTexts([queryHint]);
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

      const speakerEvents = calendarEvents.filter((c) => c.dollId === speaker.id);
      const lastMsgAt = historyMessages[historyMessages.length - 1]?.createdAt;

      const systemInstruction = buildDollSystemInstruction({
        doll: speaker,
        persona,
        settings,
        activeJournals,
        relevantMemories,
        calendarEvents: speakerEvents,
        lastMessageAt: lastMsgAt,
        oocDirective: options?.oocDirective,
        groupContext: activeGroup
          ? {
              roomTitle: activeGroup.title,
              roomBackstory: activeGroup.backstory,
              roomDirective: activeGroup.directive,
              roomScenario: activeGroup.scenario,
              otherDolls: groupDolls.filter((d) => d.id !== speaker.id),
            }
          : undefined,
      });

      const contents = buildGeminiContents(
        historyMessages,
        speaker.id,
        dollsById,
        settings.contextWindowMessages
      );

      const { text: finalReply, sources } = await streamDollReply({
        model: settings.model,
        thinkingMode: settings.thinkingMode,
        systemInstruction,
        contents:
          contents.length > 0
            ? contents
            : [{ role: 'user', parts: [{ text: queryHint || 'Hey!' }] }],
        webSearchEnabled: settings.webSearchEnabled,
        hasUrls: urls.length > 0,
        signal: controller.signal,
        onChunk: (partial) => setStreamingText(partial),
      });

      const cleanReply = finalReply.trim();
      if (!cleanReply) {
        throw new Error('The model returned an empty reply. Please try again.');
      }

      const nextExpr = inferExpressionFromText(cleanReply);
      onUpdateDollPatch(speaker.id, {
        avatarConfig: { ...speaker.avatarConfig, expression: nextExpr },
      });

      if (options?.regenerateMessageId) {
        onUpdateMessage(target, options.regenerateMessageId, (msg) => ({
          ...msg,
          variants: [...msg.variants, cleanReply],
          activeVariantIndex: msg.variants.length,
          sources: sources.length > 0 ? sources : msg.sources,
        }));
      } else {
        const replyMsg: ChatMessage = {
          id: uid('msg'),
          role: 'doll',
          speakerDollId: speaker.id,
          variants: [cleanReply],
          activeVariantIndex: 0,
          createdAt: Date.now(),
          ...(sources.length > 0 ? { sources } : {}),
        };
        onAppendMessage(target, replyMsg);

        if (
          !activeGroup &&
          settings.autoConsolidateEvery > 0 &&
          (historyMessages.length + 1) % settings.autoConsolidateEvery === 0
        ) {
          onAutoConsolidate(speaker, [...historyMessages, replyMsg]);
        }
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setErrorMsg((err as Error).message || 'Failed to generate reply.');
      }
    } finally {
      setIsStreaming(false);
      setStreamingText('');
      setStreamingSpeaker(null);
      abortRef.current = null;
    }
  };

  const handleSend = async () => {
    const rawText = draft.trim();
    if ((!rawText && !pendingImageUrl) || isStreaming) return;

    // Built-in Slash Commands (/selfie, /video, /note, /ooc)
    if (rawText === '/selfie' && !activeGroup) {
      setDraft('');
      await handleSelfieAction('selfie');
      return;
    }
    if (rawText === '/video' && !activeGroup) {
      setDraft('');
      await handleSelfieAction('video');
      return;
    }
    if (rawText.startsWith('/note ')) {
      const noteText = rawText.slice(6).trim();
      if (noteText) {
        onUpdateDollPatch(activeDoll.id, {
          sharedNotes: activeDoll.sharedNotes ? `${activeDoll.sharedNotes}\n${noteText}` : noteText,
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
    if ((oocMode || isSlashOOC) && text) {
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
      await generateResponseForDoll(activeDoll, messages, cleanOoc, { oocDirective: cleanOoc });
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

    setDraft('');
    setPendingImageUrl(null);
    setReplyTo(null);
    onAppendMessage(target, userMsg);

    // Fetch live Cheerio URL preview cards asynchronously if URLs are present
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

    const nextHistory = [...messages, userMsg];

    if (activeGroup) {
      if (groupDolls.length === 0) {
        setErrorMsg('Add at least one Doll to this group chat.');
        return;
      }
      if (activeGroup.turnMode === 'manual') return;

      let speaker: Doll | undefined;
      if (activeGroup.focusDollId && dollsById[activeGroup.focusDollId]) {
        speaker = dollsById[activeGroup.focusDollId];
      } else if (activeGroup.turnMode === 'round-robin') {
        const lastSpeakerId = [...messages].reverse().find((m) => m.role === 'doll')?.speakerDollId;
        const lastIdx = groupDolls.findIndex((d) => d.id === lastSpeakerId);
        speaker = groupDolls[(lastIdx + 1) % groupDolls.length];
      } else {
        const transcript = nextHistory
          .slice(-6)
          .map((m) => {
            const who =
              m.role === 'user' ? persona.name : dollsById[m.speakerDollId || '']?.name || 'Doll';
            return `${who}: ${getActiveMessageText(m)}`;
          })
          .join('\n');
        const nextId = await pickNextGroupSpeaker(
          groupDolls.map((d) => ({ id: d.id, name: d.name, tagline: d.tagline })),
          transcript
        );
        speaker = dollsById[nextId] || groupDolls[0];
      }

      await generateResponseForDoll(speaker, nextHistory, text);
    } else {
      if (text) {
        fetchDollReaction({
          dollName: activeDoll.name,
          traits: activeDoll.traits.map((t) => t.label),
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

      await generateResponseForDoll(activeDoll, nextHistory, text);
    }
  };

  const handleRegenerate = async (msg: ChatMessage) => {
    if (isStreaming) return;
    const idx = messages.findIndex((m) => m.id === msg.id);
    if (idx < 0) return;
    const preceding = messages.slice(0, idx);
    const speaker = (msg.speakerDollId && dollsById[msg.speakerDollId]) || activeDoll;
    const lastUser = [...preceding].reverse().find((m) => m.role === 'user' && !m.isOOC);
    await generateResponseForDoll(
      speaker,
      preceding,
      lastUser ? getActiveMessageText(lastUser) : activeDoll.tagline,
      { regenerateMessageId: msg.id }
    );
  };

  const handleProactive = async (mode: 'thought' | 'outreach') => {
    if (isStreaming || activeGroup) return;
    setErrorMsg(null);
    const recentTranscript = messages
      .slice(-4)
      .map((m) => getActiveMessageText(m))
      .join('\n');
    const timeCtx = buildTimeAwarenessContext({
      lastMessageAt: messages[messages.length - 1]?.createdAt,
      sleepStart: activeDoll.proactive.sleepStart,
      wakeTime: activeDoll.proactive.wakeTime,
      calendarEvents: calendarEvents.filter((c) => c.dollId === activeDoll.id),
    });

    if (mode === 'thought') {
      try {
        const res = await fetchProactiveThoughtOrOutreach({
          dollName: activeDoll.name,
          userName: persona.name,
          mood: activeDoll.mindMap.currentMood,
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
    setStreamingSpeaker(activeDoll);
    try {
      const res = await fetchProactiveThoughtOrOutreach({
        dollName: activeDoll.name,
        userName: persona.name,
        mood: activeDoll.mindMap.currentMood,
        directive: activeDoll.proactive.directive,
        timeSummary: timeCtx.summaryLine,
        mode: 'outreach',
        recentTranscript,
      });
      if (res.message) {
        onAppendMessage(target, {
          id: uid('msg'),
          role: 'doll',
          speakerDollId: activeDoll.id,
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
        dollName: activeDoll.name,
        mode,
        wandPrompt: customWandPrompt,
        currentOutfit: activeDoll.avatarConfig.outfit,
        currentRoom: activeDoll.avatarConfig.room,
        recentTranscript,
      });

      onUpdateDollPatch(activeDoll.id, {
        avatarConfig: {
          ...activeDoll.avatarConfig,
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
        onAppendMessage(target, {
          id: uid('msg'),
          role: 'doll',
          speakerDollId: activeDoll.id,
          variants: [scene.caption || 'Sent you a quick video!'],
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
        onAppendMessage(target, {
          id: uid('msg'),
          role: 'doll',
          speakerDollId: activeDoll.id,
          variants: [scene.caption || 'Just snapped this!'],
          activeVariantIndex: 0,
          createdAt: Date.now(),
          imageUrl,
        });
      }
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setIsCapturingSelfie(false);
    }
  };

  const handleRequestVoiceNote = async () => {
    setAttachOpen(false);
    if (isStreaming || activeGroup) return;
    setErrorMsg(null);
    setLoadingTtsId('new-voicenote');
    try {
      const lastUser = [...messages].reverse().find((m) => m.role === 'user');
      const res = await fetchProactiveThoughtOrOutreach({
        dollName: activeDoll.name,
        userName: persona.name,
        mood: activeDoll.mindMap.currentMood,
        directive: 'Send a natural spoken WhatsApp voice note reply (<breath> and warm conversational tone).',
        mode: 'outreach',
        recentTranscript: lastUser ? getActiveMessageText(lastUser) : 'Just checking in',
      });
      const text = res.message || `Hey ${persona.name}, just sending a quick voice note!`;
      const audioUrl = await synthesizeDollVoice({
        text,
        voiceName: activeDoll.voiceName,
        voiceStyle: activeDoll.voiceStyle,
        emotive: true,
        clonedVoiceProfile: activeDoll.clonedVoiceProfile,
      });
      onAppendMessage(target, {
        id: uid('msg'),
        role: 'doll',
        speakerDollId: activeDoll.id,
        variants: [text],
        activeVariantIndex: 0,
        createdAt: Date.now(),
        audioUrl,
      });
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setLoadingTtsId(null);
    }
  };

  const handleSpeak = async (msg: ChatMessage) => {
    if (playingMsgId === msg.id) {
      audioRef.current?.pause();
      setPlayingMsgId(null);
      return;
    }
    const speaker = (msg.speakerDollId && dollsById[msg.speakerDollId]) || activeDoll;
    const text = getActiveMessageText(msg);
    setLoadingTtsId(msg.id);
    setErrorMsg(null);

    try {
      const dataUrl =
        msg.audioUrl ||
        (await synthesizeDollVoice({
          text,
          voiceName: speaker.voiceName,
          voiceStyle: speaker.voiceStyle,
          emotive: Boolean(speaker.clonedVoiceProfile),
          clonedVoiceProfile: speaker.clonedVoiceProfile,
        }));
      if (audioRef.current) audioRef.current.pause();
      const audio = new Audio(dataUrl);
      audioRef.current = audio;
      setPlayingMsgId(msg.id);
      audio.onended = () => setPlayingMsgId(null);
      audio.onerror = () => setPlayingMsgId(null);
      await audio.play();
    } catch (err) {
      setErrorMsg((err as Error).message);
      setPlayingMsgId(null);
    } finally {
      setLoadingTtsId(null);
    }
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
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        if (coupleCapturePending) {
          setCoupleCapturePending(false);
          handleSelfieAction('couple', undefined, reader.result);
        } else {
          setPendingImageUrl(reader.result);
          setAttachOpen(false);
        }
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const cycleDisplayPreset = () => {
    const order: DisplayPreset[] = ['balanced', 'focused', 'immersive'];
    const idx = order.indexOf(settings.displayPreset);
    onUpdateSettings({ displayPreset: order[(idx + 1) % order.length] });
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

  const isImmersive = settings.displayPreset === 'immersive' && !activeGroup;
  const isFocused = settings.displayPreset === 'focused' && !activeGroup;

  return (
    <div className="relative flex flex-col h-full min-h-0 bg-[#FAF8F5] dark:bg-[#0E0E11] text-[#1A1715] dark:text-[#F2F2F5]">
      {/* Immersive 3D + AR Background Stage (zero backdrop-blur over WebGL canvas) */}
      {isImmersive && (
        <div className="absolute inset-0 z-0 pointer-events-none opacity-85">
          <ThreeAvatarScene
            ref={threeRef}
            config={activeDoll.avatarConfig}
            arMode={arMode}
            interactive={false}
            className="h-full w-full"
          />
        </div>
      )}

      {/* Offscreen on-demand 3D Studio renderer for Selfies in Balanced/Focused mode */}
      {!isImmersive && isCapturingSelfie && (
        <div className="fixed -left-[9999px] top-0 h-[480px] w-[360px] pointer-events-none">
          <ThreeAvatarScene
            ref={studioCaptureRef}
            config={activeDoll.avatarConfig}
            interactive={false}
            className="h-full w-full"
          />
        </div>
      )}

      {/* Top Presence Bar (<= 54px for compact header) */}
      <div className="relative z-10 shrink-0 h-[54px] px-2.5 sm:px-5 flex items-center justify-between gap-2 border-b border-[#E6E1DA] dark:border-[#272730] bg-[#FAF8F5] dark:bg-[#16161B]">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => !activeGroup && onOpenDollEditor(activeDoll)}
            className="flex items-center gap-2 min-w-0 text-left min-h-[42px] rounded-xl pr-1"
            aria-label={activeGroup ? `Group ${activeGroup.title}` : `Edit ${activeDoll.name}`}
          >
            {activeGroup ? (
              <div className="flex -space-x-2 shrink-0">
                {groupDolls.slice(0, 3).map((d) => (
                  <DollAvatar key={d.id} name={d.name} src={d.avatarUrl} size="xs" />
                ))}
              </div>
            ) : (
              <DollAvatar name={activeDoll.name} src={activeDoll.avatarUrl} size="sm" />
            )}
            <div className="min-w-0">
              <h2 className="font-display text-[15px] font-semibold truncate leading-tight">
                {activeGroup ? activeGroup.title : activeDoll.name}
              </h2>
              <p className="text-[11px] text-[#6B635B] dark:text-[#9898A6] truncate">
                {activeGroup
                  ? `${groupDolls.length} members · ${activeGroup.turnMode}`
                  : isStreaming
                    ? 'typing…'
                    : `${activeDoll.mindMap.currentMood} · ${activeDoll.voiceName}`}
              </p>
            </div>
          </button>

          {!activeGroup && thoughtBubble && (
            <button
              type="button"
              onClick={() => setThoughtBubble(null)}
              title="Click to dismiss thought bubble"
              className="hidden md:inline-flex items-center gap-1.5 max-w-xs truncate rounded-xl border border-[#D94A56]/35 bg-[#D94A56]/10 px-2.5 py-1 text-[11px] text-[#D94A56]"
            >
              <Sparkles className="w-3 h-3 shrink-0" />
              <span className="truncate">{thoughtBubble}</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
          {!activeGroup && (
            <>
              <button
                type="button"
                onClick={cycleDisplayPreset}
                aria-label="Switch background display preset"
                title={`Layout: ${settings.displayPreset} (Balanced / Focused / Immersive)`}
                className="min-h-[38px] px-2.5 flex items-center justify-center gap-1 rounded-xl border border-[#E6E1DA] dark:border-[#272730] bg-white dark:bg-[#1C1C22] text-[11px] font-semibold hover:border-[#D94A56]"
              >
                <Layers className="w-3.5 h-3.5 text-[#D94A56]" />
                <span className="hidden sm:inline capitalize">{settings.displayPreset}</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenCall(false)}
                aria-label={`Voice call ${activeDoll.name}`}
                title="Live Audio Call"
                className="min-h-[38px] min-w-[36px] flex items-center justify-center rounded-xl text-[#6B635B] dark:text-[#9898A6] hover:text-[#D94A56] hover:bg-white/5"
              >
                <Phone className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onOpenCall(true)}
                aria-label={`Video call ${activeDoll.name}`}
                title="Live 3D Video Call"
                className="min-h-[38px] min-w-[36px] flex items-center justify-center rounded-xl text-[#6B635B] dark:text-[#9898A6] hover:text-[#D94A56] hover:bg-white/5"
              >
                <Video className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  if (settings.displayPreset !== 'immersive') {
                    onUpdateSettings({ displayPreset: 'immersive' });
                    setArMode(true);
                  } else {
                    setArMode((a) => !a);
                  }
                }}
                aria-label="Toggle AR mode"
                title="AR Overlay Mode"
                className={`min-h-[38px] px-2 flex items-center justify-center rounded-xl text-[11px] font-semibold ${
                  arMode && isImmersive
                    ? 'bg-[#D94A56] text-white'
                    : 'text-[#6B635B] dark:text-[#9898A6] hover:text-[#D94A56]'
                }`}
              >
                AR
              </button>
              <button
                type="button"
                onClick={() => onResetThread(activeDoll.id)}
                disabled={isStreaming}
                aria-label={`Reset conversation with ${activeDoll.name}`}
                title="Reset thread"
                className="min-h-[38px] min-w-[36px] flex items-center justify-center rounded-xl text-[#6B635B] dark:text-[#9898A6] hover:text-[#D94A56] disabled:opacity-40"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={onToggleInspector}
            aria-label="Open memory and context inspector"
            title="Memory, Diary & Schedule"
            className="lg:hidden min-h-[38px] min-w-[36px] flex items-center justify-center rounded-xl text-[#6B635B] dark:text-[#9898A6] hover:text-[#D94A56]"
          >
            <PanelRightOpen className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Focused Live2D Corner Stage */}
      {isFocused && (
        <div className="relative z-10 mx-auto mt-2 px-4 w-full max-w-2xl flex items-center justify-between gap-3 rounded-2xl border border-[#E6E1DA] dark:border-[#272730] bg-white dark:bg-[#16161B] py-2 shadow-sm">
          <div className="flex items-center gap-3 min-w-0">
            <Live2DSprite
              name={activeDoll.name}
              config={activeDoll.avatarConfig}
              speakingLevel={playingMsgId ? 0.5 : 0}
              className="h-14 w-12 shrink-0"
            />
            <div className="min-w-0">
              <div className="text-xs font-semibold truncate">
                {activeDoll.name} · {activeDoll.avatarConfig.expression}
              </div>
              <div className="text-[11px] text-[#6B635B] dark:text-[#9898A6] truncate">
                {activeDoll.mindMap.currentGoal}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleProactive('outreach')}
            disabled={isStreaming}
            className="px-3 py-1.5 rounded-xl bg-[#D94A56]/15 text-[#D94A56] text-xs font-semibold shrink-0"
          >
            Ping Check-In
          </button>
        </div>
      )}

      {/* Mobile Thought Bubble & Saved Branches Strip */}
      {(thoughtBubble || dollBranches.length > 0) && (
        <div className="relative z-10 px-4 pt-2 max-w-2xl mx-auto w-full flex flex-col gap-1.5">
          {thoughtBubble && (
            <div className="md:hidden rounded-2xl border border-[#D94A56]/35 bg-white dark:bg-[#16161B] px-3.5 py-2 text-xs flex items-center justify-between gap-2">
              <span>
                <strong className="text-[#D94A56]">{activeDoll.name}:</strong> {thoughtBubble}
              </span>
              <button type="button" onClick={() => setThoughtBubble(null)} aria-label="Dismiss thought">
                <X className="w-3.5 h-3.5 opacity-60" />
              </button>
            </div>
          )}
          {dollBranches.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto text-[11px]">
              <GitBranch className="w-3.5 h-3.5 text-[#9898A6] shrink-0" />
              <span className="text-[#9898A6] shrink-0">Branches:</span>
              {dollBranches.map((b) => (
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
              <div>
                <span className="font-semibold">{activeGroup.title}:</span>{' '}
                <span className="text-[#6B635B] dark:text-[#9898A6]">{activeGroup.scenario}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <select
                  value={activeGroup.focusDollId || ''}
                  onChange={(e) =>
                    onUpdateGroupRoom(activeGroup.id, { focusDollId: e.target.value || null })
                  }
                  aria-label="Group focus mode"
                  className="rounded-lg border border-[#E6E1DA] dark:border-[#272730] bg-[#FAF8F5] dark:bg-[#0E0E11] px-2 py-1 text-[11px]"
                >
                  <option value="">Focus: Balanced</option>
                  {groupDolls.map((d) => (
                    <option key={d.id} value={d.id}>
                      Focus: {d.name}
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

        {messages.map((msg, idx) => {
          const isUser = msg.role === 'user';
          const speaker = (msg.speakerDollId && dollsById[msg.speakerDollId]) || activeDoll;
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
                {!isUser && (
                  <div className="pt-0.5 shrink-0">
                    <DollAvatar name={speaker.name} src={speaker.avatarUrl} size="sm" />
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
                    {!isUser && activeGroup && (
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
                        {!isUser && !activeGroup && (
                          <button
                            type="button"
                            onClick={() => {
                              setWandPrompt(`Restyle look in ${activeDoll.avatarConfig.room}`);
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
                      <audio controls src={msg.audioUrl} className="mb-2 h-9 w-56 max-w-full" />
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
                              if (editDraft.trim()) {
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

                    {/* Live URL Reading Cards (Cheerio Extracted) */}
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

                    {/* Grounding citations */}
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

                    {/* Timestamp & Double Check */}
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

                    {/* Emoji Reactions Pill Row */}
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

                  {/* Message Action Toolbar */}
                  {!isEditing && (
                    <div className="mt-1 flex flex-wrap items-center gap-0.5 px-1 text-xs text-[#6B635B] dark:text-[#9898A6]">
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

                      {!isUser && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleSpeak(msg)}
                            disabled={loadingTtsId === msg.id}
                            aria-label={`Play voice for ${speaker.name}`}
                            className="p-1.5 rounded-lg hover:bg-white/5 flex items-center gap-1"
                          >
                            {playingMsgId === msg.id ? (
                              <VolumeX className="w-3.5 h-3.5 text-[#D94A56]" />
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

                      {!activeGroup && (
                        <button
                          type="button"
                          onClick={() => onCreateBranch(activeDoll.id, msg.id)}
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

        {(isStreaming || isCapturingSelfie) && (streamingSpeaker || isCapturingSelfie) && (
          <div className="flex gap-2.5 max-w-2xl mx-auto justify-start">
            <DollAvatar
              name={(streamingSpeaker || activeDoll).name}
              src={(streamingSpeaker || activeDoll).avatarUrl}
              size="sm"
            />
            <div className="rounded-2xl rounded-bl-sm px-4 py-2.5 bg-white dark:bg-[#1C1C22] border border-[#E6E1DA] dark:border-[#272730]">
              {isCapturingSelfie ? (
                <span className="text-xs text-[#6B635B] dark:text-[#9898A6]">
                  Snapping 3D selfie in studio…
                </span>
              ) : streamingText ? (
                renderWhatsAppText(streamingText)
              ) : (
                <span className="text-xs text-[#6B635B] dark:text-[#9898A6]">Typing…</span>
              )}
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

      {/* Group Manual Speaker Cue */}
      {activeGroup && groupDolls.length > 0 && (
        <div className="relative z-10 shrink-0 px-3 sm:px-6 py-1.5 border-t border-[#E6E1DA] dark:border-[#272730] bg-[#FAF8F5] dark:bg-[#16161B] flex items-center gap-2 overflow-x-auto">
          <span className="text-[11px] text-[#9898A6] shrink-0">Cue next:</span>
          {groupDolls.map((doll) => (
            <button
              key={doll.id}
              type="button"
              onClick={() => generateResponseForDoll(doll, messages, activeGroup.scenario)}
              disabled={isStreaming}
              className="px-2.5 py-1 rounded-xl text-xs font-medium border border-[#272730] bg-[#1C1C22] text-[#F2F2F5] hover:border-[#D94A56] shrink-0 disabled:opacity-40"
            >
              {doll.name}
            </button>
          ))}
        </div>
      )}

      {/* Smart Composer Dock */}
      <div className="relative z-10 shrink-0 px-3 sm:px-6 py-2 border-t border-[#E6E1DA] dark:border-[#272730] bg-[#FAF8F5] dark:bg-[#16161B] space-y-1.5">
        {/* Slash Autocomplete Menu */}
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

        {/* Composer Control Bar: Act on Its Own + Thought Bubbles + OOC + Custom Shortcuts */}
        <div className="max-w-2xl mx-auto flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {!activeGroup && (
            <label
              title="Allow Doll to send unprompted check-ins, voice notes, or selfies outside quiet hours"
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold shrink-0 flex items-center gap-1.5 cursor-pointer border transition-colors ${
                activeDoll.proactive.actOnItsOwn
                  ? 'border-[#D94A56] bg-[#D94A56]/15 text-[#D94A56]'
                  : 'border-[#E6E1DA] dark:border-[#272730] text-[#6B635B] dark:text-[#9898A6]'
              }`}
            >
              <input
                type="checkbox"
                checked={activeDoll.proactive.actOnItsOwn}
                onChange={(e) =>
                  onUpdateDollPatch(activeDoll.id, {
                    proactive: {
                      ...activeDoll.proactive,
                      actOnItsOwn: e.target.checked,
                      frequencyMinutes:
                        e.target.checked && activeDoll.proactive.frequencyMinutes === 0
                          ? 15
                          : activeDoll.proactive.frequencyMinutes,
                    },
                  })
                }
                className="sr-only"
              />
              <span>{activeDoll.proactive.actOnItsOwn ? 'Act on its own ON' : 'Act on its own'}</span>
            </label>
          )}

          {!activeGroup && (
            <button
              type="button"
              onClick={() => handleProactive('thought')}
              disabled={isStreaming}
              className="px-2.5 py-1 rounded-lg border border-[#E6E1DA] dark:border-[#272730] text-[11px] font-medium text-[#6B635B] dark:text-[#9898A6] hover:border-[#D94A56] flex items-center gap-1 shrink-0"
            >
              <Sparkles className="w-3 h-3 text-[#D94A56]" />
              Thought Bubble
            </button>
          )}

          <button
            type="button"
            onClick={() => setOocMode((m) => !m)}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold shrink-0 transition-colors ${
              oocMode
                ? 'bg-amber-600 text-white'
                : 'border border-[#E6E1DA] dark:border-[#272730] text-[#6B635B] dark:text-[#9898A6]'
            }`}
          >
            {oocMode ? 'OOC ON' : '/ooc'}
          </button>

          {shortcuts.map((sc) => (
            <button
              key={sc.id}
              type="button"
              onClick={() => setDraft(sc.prompt)}
              className="px-2.5 py-1 rounded-lg border border-[#E6E1DA] dark:border-[#272730] bg-white dark:bg-[#1C1C22] text-[11px] font-medium whitespace-nowrap shrink-0 hover:border-[#D94A56]"
            >
              {sc.label}
            </button>
          ))}
        </div>

        {/* Reply / Image preview bar */}
        {(replyTo || pendingImageUrl) && (
          <div className="max-w-2xl mx-auto flex items-center justify-between gap-2 rounded-xl border border-[#272730] bg-[#0E0E11] px-3 py-1.5 text-xs">
            {replyTo && (
              <span className="truncate text-[#9898A6]">
                Replying to: {getActiveMessageText(replyTo)}
              </span>
            )}
            {pendingImageUrl && (
              <div className="flex items-center gap-2">
                <img src={pendingImageUrl} alt="Upload preview" className="h-9 w-9 rounded-lg object-cover" />
                <span>Photo ready (Image Vision)</span>
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                setReplyTo(null);
                setPendingImageUrl(null);
              }}
              aria-label="Clear attachment"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Selfie / Media Attachment Tray */}
        {attachOpen && !activeGroup && (
          <div className="max-w-2xl mx-auto grid grid-cols-2 sm:grid-cols-3 gap-1.5 rounded-2xl border border-[#272730] bg-[#0E0E11] p-2.5 text-xs">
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
            <button
              type="button"
              onClick={() => handleSelfieAction('selfie')}
              className="flex items-center gap-2 p-2 rounded-xl hover:bg-[#1C1C22]"
            >
              <Camera className="w-4 h-4 text-[#D94A56]" />
              <span>AI Selfie</span>
            </button>
            <button
              type="button"
              onClick={() => handleSelfieAction('autoselfie')}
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
              onClick={() => handleSelfieAction('video')}
              className="flex items-center gap-2 p-2 rounded-xl hover:bg-[#1C1C22]"
            >
              <Film className="w-4 h-4 text-[#D94A56]" />
              <span>Video Selfie</span>
            </button>
            <button
              type="button"
              onClick={handleRequestVoiceNote}
              className="col-span-full flex items-center justify-center gap-2 p-2 rounded-xl bg-[#D94A56]/15 text-[#D94A56] font-semibold"
            >
              <Volume2 className="w-4 h-4" />
              <span>Request Emotive Voice Note</span>
            </button>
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
              onClick={() => handleSelfieAction('wand', wandPrompt)}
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

        {/* Main Input Row */}
        <div className="max-w-2xl mx-auto flex items-end gap-2">
          {!activeGroup && (
            <button
              type="button"
              onClick={() => setAttachOpen((o) => !o)}
              aria-label="Open photo and selfie actions"
              className="min-h-[44px] min-w-[44px] shrink-0 rounded-2xl border border-[#E6E1DA] dark:border-[#272730] bg-white dark:bg-[#1C1C22] text-[#6B635B] dark:text-[#9898A6] flex items-center justify-center hover:text-[#D94A56]"
            >
              <Plus className={`w-5 h-5 transition-transform ${attachOpen ? 'rotate-45' : ''}`} />
            </button>
          )}

          <button
            type="button"
            onClick={toggleVoiceRecording}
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
                  handleSend();
                }
              }}
              rows={1}
              placeholder={
                oocMode
                  ? 'Live OOC scene direction…'
                  : isTranscribing
                    ? 'Transcribing voice note…'
                    : activeGroup
                      ? `Text ${activeGroup.title}…`
                      : `Text ${activeDoll.name}… (/help)`
              }
              aria-label="Message input"
              className="w-full min-h-[44px] max-h-32 resize-none rounded-2xl border border-[#E6E1DA] dark:border-[#272730] bg-white dark:bg-[#0E0E11] px-3.5 py-2.5 text-sm sm:text-[15px] leading-[22px] placeholder:truncate focus:outline-none focus:ring-2 focus:ring-[#D94A56]"
            />
          </div>

          {isStreaming ? (
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              aria-label="Stop generating response"
              className="min-h-[44px] min-w-[44px] shrink-0 rounded-2xl bg-[#272730] text-white flex items-center justify-center"
            >
              <Square className="w-4 h-4 fill-current" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSend}
              disabled={!draft.trim() && !pendingImageUrl}
              aria-label="Send message"
              className="min-h-[44px] min-w-[44px] shrink-0 rounded-2xl bg-[#C85A44] dark:bg-[#D94A56] text-white flex items-center justify-center disabled:opacity-40"
            >
              <Send className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
