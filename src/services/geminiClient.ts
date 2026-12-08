import type {
  ExpressionState,
  GeminiModelId,
  MemoryCategory,
  MemoryTier,
  MindMapState,
  OutfitPreset,
  RoomPreset,
  Soul,
  ThinkingMode,
  VoiceName,
} from '../types/soul';
import type { MindMapPatch } from '../utils/mindMapEngine';
import {
  FatalApiError,
  RetryableError,
  parseRetryAfterMs,
  withAutoRetry,
} from '../utils/retryEngine';
import { getSupabaseClient } from './supabaseClient';
import {
  fetchCommunitySoulsFromSupabase,
  publishCommunitySoulToSupabase,
  trackCommunityDownloadInSupabase,
  trackCommunityLikeInSupabase,
} from './supabaseStorageService';

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface RetryStatusInfo {
  attempt: number;
  delayMs: number;
  reason: string;
}

function throwClassifiedHttpError(res: Response, fallbackMsg: string, payloadError?: string): never {
  const msg = payloadError || fallbackMsg || `Server error (${res.status})`;
  if (res.status === 400 || res.status === 401 || res.status === 403 || res.status === 404) {
    throw new FatalApiError(msg, res.status);
  }
  const retryAfterMs = parseRetryAfterMs(res.headers);
  throw new RetryableError(msg, { statusCode: res.status, retryAfterMs });
}

async function fetchJsonWithRetry<T>(
  url: string,
  init: RequestInit,
  fallbackError: string,
  options?: {
    signal?: AbortSignal;
    onRetryStatus?: (status: RetryStatusInfo | null) => void;
  }
): Promise<T> {
  return withAutoRetry(
    async () => {
      const res = await fetch(url, {
        ...init,
        signal: options?.signal,
      });

      let data: Record<string, unknown> = {};
      try {
        data = (await res.json()) as Record<string, unknown>;
      } catch {
        // non-json response body
      }

      if (!res.ok) {
        throwClassifiedHttpError(
          res,
          `${fallbackError} (${res.status})`,
          typeof data.error === 'string' ? data.error : undefined
        );
      }

      options?.onRetryStatus?.(null);
      return data as T;
    },
    {
      signal: options?.signal,
      onRetry: (info) => {
        options?.onRetryStatus?.({
          attempt: info.attempt,
          delayMs: info.delayMs,
          reason: info.reason,
        });
      },
    }
  );
}

export async function streamSoulReply(params: {
  model: GeminiModelId;
  thinkingMode: ThinkingMode;
  systemInstruction: string;
  contents: Array<{
    role: 'user' | 'model';
    parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }>;
  }>;
  webSearchEnabled?: boolean;
  hasUrls?: boolean;
  signal?: AbortSignal;
  onChunk: (chunk: string) => void;
  onSources?: (sources: GroundingSource[]) => void;
  onRetryStatus?: (status: RetryStatusInfo | null) => void;
}): Promise<{ text: string; sources: GroundingSource[] }> {
  let receivedAnyText = false;

  return withAutoRetry(
    async () => {
      if (receivedAnyText) {
        throw new FatalApiError('Connection interrupted mid-reply.');
      }

      const response = await fetch('/api/chat/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: params.signal,
        body: JSON.stringify({
          model: params.model,
          thinkingMode: params.thinkingMode,
          systemInstruction: params.systemInstruction,
          contents: params.contents,
          webSearchEnabled: params.webSearchEnabled,
          hasUrls: params.hasUrls,
        }),
      });

      if (!response.ok || !response.body) {
        let errText = `Server error (${response.status})`;
        try {
          const json = (await response.json()) as { error?: string };
          if (json.error) errText = json.error;
        } catch {
          // ignore parse failure
        }
        throwClassifiedHttpError(response, errText, errText);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let fullText = '';
      let sources: GroundingSource[] = [];

      const processBlock = (block: string) => {
        const dataLine = block
          .split(/\r?\n/)
          .find((line) => line.startsWith('data: '));
        if (!dataLine) return;

        const payload = JSON.parse(dataLine.slice(6)) as {
          chunk?: string;
          sources?: GroundingSource[];
          done?: boolean;
          error?: string;
          retrying?: boolean;
          attempt?: number;
          delayMs?: number;
          reason?: string;
        };

        if (payload.retrying) {
          params.onRetryStatus?.({
            attempt: payload.attempt || 1,
            delayMs: payload.delayMs || 1000,
            reason: payload.reason || 'High demand',
          });
          return;
        }

        if (payload.error) {
          throw new FatalApiError(payload.error);
        }

        if (payload.chunk) {
          if (!receivedAnyText) {
            receivedAnyText = true;
            params.onRetryStatus?.(null);
          }
          fullText += payload.chunk;
          params.onChunk(fullText);
        }
        if (payload.sources && payload.sources.length > 0) {
          sources = payload.sources;
          params.onSources?.(sources);
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          buffer += decoder.decode();
          if (buffer.trim()) {
            const trailingBlocks = buffer.split(/\r?\n\r?\n/);
            for (const block of trailingBlocks) {
              if (block.trim()) processBlock(block);
            }
          }
          break;
        }
        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split(/\r?\n\r?\n/);
        buffer = lines.pop() ?? '';

        for (const block of lines) {
          processBlock(block);
        }
      }

      if (!fullText.trim()) {
        throw new RetryableError('Upstream stream ended before generating text.');
      }

      params.onRetryStatus?.(null);
      return { text: fullText, sources };
    },
    {
      signal: params.signal,
      maxRetries: 1,
      onRetry: (info) => {
        params.onRetryStatus?.({
          attempt: info.attempt,
          delayMs: info.delayMs,
          reason: info.reason,
        });
      },
    }
  );
}

export async function consolidateSoulMemories(params: {
  soulName: string;
  userName: string;
  recentTranscript: string;
  existingMemories: string[];
  mediumMemoriesToCascade?: string[];
  currentMindMap: MindMapState;
  currentLearnedContext?: string;
  signal?: AbortSignal;
}): Promise<{
  memories: Array<{
    summary: string;
    category: MemoryCategory;
    tier: MemoryTier;
    importance: 1 | 2 | 3;
  }>;
  cascadedSummary?: string;
  learnedContext: string;
  mindMapPatch: MindMapPatch;
}> {
  const { signal, ...body } = params;
  return fetchJsonWithRetry(
    '/api/memory/consolidate',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
    'Memory consolidation failed.',
    { signal }
  );
}

export async function embedTexts(texts: string[], signal?: AbortSignal): Promise<number[][]> {
  if (!texts.length) return [];
  const data = await fetchJsonWithRetry<{ embeddings?: number[][] }>(
    '/api/memory/embed',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ texts }),
    },
    'Embedding failed.',
    { signal }
  );
  return data.embeddings || [];
}

export async function generateDailyDiary(params: {
  soulName: string;
  userName: string;
  backstory: string;
  mindMap: MindMapState;
  recentTranscript: string;
  signal?: AbortSignal;
}): Promise<{ title: string; entry: string; mood: string }> {
  const { signal, ...body } = params;
  return fetchJsonWithRetry(
    '/api/soul/diary',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
    'Diary generation failed.',
    { signal }
  );
}

export async function fetchSoulReaction(params: {
  soulName: string;
  traits: string[];
  userText: string;
  signal?: AbortSignal;
}): Promise<{ emoji: string; expression: ExpressionState }> {
  const { signal, ...body } = params;
  return fetchJsonWithRetry(
    '/api/soul/react',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
    'Reaction lookup failed.',
    { signal }
  );
}

export async function fetchProactiveThoughtOrOutreach(params: {
  soulName: string;
  userName: string;
  mood: string;
  directive?: string;
  timeSummary?: string;
  mode: 'thought' | 'outreach';
  recentTranscript?: string;
  signal?: AbortSignal;
  onRetryStatus?: (status: RetryStatusInfo | null) => void;
}): Promise<{ thought?: string; message?: string }> {
  const { signal, onRetryStatus, ...body } = params;
  return fetchJsonWithRetry(
    '/api/soul/thought',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
    'Proactive check-in failed.',
    { signal, onRetryStatus }
  );
}

export async function choreographSelfieScene(params: {
  soulName: string;
  mode: 'selfie' | 'autoselfie' | 'wand' | 'couple' | 'video';
  wandPrompt?: string;
  currentOutfit: OutfitPreset;
  currentRoom: RoomPreset;
  recentTranscript: string;
  signal?: AbortSignal;
}): Promise<{
  caption: string;
  expression: ExpressionState;
  outfit: OutfitPreset;
  room: RoomPreset;
  cameraAngle: 'front' | 'three-quarter' | 'closeup';
  pose: 'wave' | 'nod' | 'tilt' | 'smile';
}> {
  const { signal, ...body } = params;
  return fetchJsonWithRetry(
    '/api/soul/selfie-scene',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
    'Could not compose selfie.',
    { signal }
  );
}

export async function synthesizeSoulVoice(params: {
  text: string;
  voiceName: string;
  voiceStyle: string;
  vocalDelivery?: string;
  emotive?: boolean;
  clonedVoiceProfile?: string;
  voiceLanguage?: string;
  signal?: AbortSignal;
}): Promise<string> {
  const { signal, ...body } = params;
  const data = await fetchJsonWithRetry<{ mimeType?: string; audioBase64: string }>(
    '/api/tts',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
    'Voice generation failed.',
    { signal }
  );
  return `data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`;
}

export async function streamSoulVoice(params: {
  text: string;
  voiceName: string;
  voiceStyle: string;
  vocalDelivery?: string;
  emotive?: boolean;
  clonedVoiceProfile?: string;
  voiceLanguage?: string;
  signal?: AbortSignal;
  onChunk: (pcmBase64: string, sampleRate: number) => void;
}): Promise<void> {
  const { signal, onChunk, ...body } = params;
  const response = await fetch('/api/tts/stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify(body),
  });

  if (!response.ok || !response.body) {
    let errText = `Voice stream failed (${response.status})`;
    try {
      const json = (await response.json()) as { error?: string };
      if (json.error) errText = json.error;
    } catch {
      // ignore non-json error body
    }
    throw new FatalApiError(errText, response.status);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let receivedAudio = false;

  const processBlock = (block: string) => {
    const dataLine = block
      .split(/\r?\n/)
      .find((line) => line.startsWith('data: '));
    if (!dataLine) return;

    const payload = JSON.parse(dataLine.slice(6)) as {
      pcmBase64?: string;
      sampleRate?: number;
      done?: boolean;
      error?: string;
    };

    if (payload.error) {
      throw new FatalApiError(payload.error);
    }

    if (payload.pcmBase64) {
      receivedAudio = true;
      onChunk(payload.pcmBase64, payload.sampleRate || 24000);
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      buffer += decoder.decode();
      if (buffer.trim()) {
        for (const block of buffer.split(/\r?\n\r?\n/)) {
          if (block.trim()) processBlock(block);
        }
      }
      break;
    }
    buffer += decoder.decode(value, { stream: true });
    const blocks = buffer.split(/\r?\n\r?\n/);
    buffer = blocks.pop() ?? '';
    for (const block of blocks) {
      if (block.trim()) processBlock(block);
    }
  }

  if (!receivedAudio && !signal?.aborted) {
    throw new FatalApiError('No audio chunks were returned by Gemini TTS.');
  }
}

export interface VoicePreviewResult {
  audioBase64: string;
  rawPcmBase64: string;
  mimeType: string;
  sampleRate: number;
  voiceName: string;
}

export async function previewVoiceSample(params: {
  voiceName: string;
  text?: string;
  vocalDelivery?: string;
  voiceStyle?: string;
  signal?: AbortSignal;
}): Promise<VoicePreviewResult> {
  const { signal, ...body } = params;
  return fetchJsonWithRetry<VoicePreviewResult>(
    '/api/voice-preview',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
    'Voice preview generation failed.',
    { signal }
  );
}

export async function analyzeVoiceCloneSample(params: {
  audioBase64: string;
  mimeType: string;
  sampleNotes?: string;
  signal?: AbortSignal;
}): Promise<{
  voiceName: VoiceName;
  voiceStyle: string;
  clonedVoiceProfile: string;
  transcript: string;
}> {
  const { signal, ...body } = params;
  return fetchJsonWithRetry(
    '/api/voice-clone-analyze',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
    'Voice sample analysis failed.',
    { signal }
  );
}

export async function transcribeVoiceNote(
  audioBase64: string,
  mimeType: string,
  signal?: AbortSignal
): Promise<string> {
  const data = await fetchJsonWithRetry<{ text?: string }>(
    '/api/transcribe',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ audioBase64, mimeType }),
    },
    'Transcription failed.',
    { signal }
  );
  return data.text || '';
}

export interface SoulArchitectResult {
  name?: string;
  tagline?: string;
  pronouns?: string;
  relationship?: string;
  category?: string;
  appearance?: string;
  backstory?: string;
  keyMemories?: string;
  responseDirective?: string;
  exampleMessage?: string;
  greeting?: string;
  traits?: string[];
  interests?: string[];
  voiceStyle?: string;
}

export async function assistSoulArchitect(
  concept: string,
  options?: {
    signal?: AbortSignal;
    onRetryStatus?: (status: RetryStatusInfo | null) => void;
  }
): Promise<SoulArchitectResult> {
  return fetchJsonWithRetry<SoulArchitectResult>(
    '/api/soul/assist',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'architect', concept }),
    },
    'Could not generate Soul profile.',
    options
  );
}

export async function forgeSoulFromPrompt(params: {
  concept: string;
  realismDepth: 'grounded' | 'heightened';
  userDynamic?: string;
  autoSeedMindMap?: boolean;
  signal?: AbortSignal;
  onRetryStatus?: (status: RetryStatusInfo | null) => void;
}): Promise<Record<string, unknown>> {
  const { signal, onRetryStatus, ...body } = params;
  return fetchJsonWithRetry<Record<string, unknown>>(
    '/api/soul/forge',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
    'Could not forge Soul from concept.',
    { signal, onRetryStatus }
  );
}

export async function synthesizeGuidedTourSoul(params: {
  groupedAnswers: Array<{
    categoryTitle: string;
    items: Array<{ questionId: string; title: string; prompt: string; answer: string }>;
  }>;
  totalAnswered: number;
  totalQuestions: number;
  signal?: AbortSignal;
  onRetryStatus?: (status: RetryStatusInfo | null) => void;
}): Promise<Record<string, unknown>> {
  const { signal, onRetryStatus, ...body } = params;
  return fetchJsonWithRetry<Record<string, unknown>>(
    '/api/soul/synthesize',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
    'Could not synthesize Guided Tour into Soul.',
    { signal, onRetryStatus }
  );
}

export async function suggestTourQuestionAnswer(params: {
  categoryTitle: string;
  questionTitle: string;
  questionPrompt: string;
  priorAnswers: Array<{ title: string; answer: string }>;
  signal?: AbortSignal;
  onRetryStatus?: (status: RetryStatusInfo | null) => void;
}): Promise<string> {
  const { signal, onRetryStatus, ...body } = params;
  const res = await fetchJsonWithRetry<{ suggestion?: string }>(
    '/api/soul/tour-suggest',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
    'Could not suggest an answer right now.',
    { signal, onRetryStatus }
  );
  return res.suggestion || '';
}

export async function orchestrateGroupTurn(params: {
  roomTitle: string;
  roomDirective: string;
  candidates: Array<{ id: string; name: string; tagline: string; turnsSinceUser: number }>;
  recentTranscript: string;
  signal?: AbortSignal;
  onRetryStatus?: (status: RetryStatusInfo | null) => void;
}): Promise<{ speakerIds: string[] }> {
  const { signal, onRetryStatus, ...body } = params;
  const data = await fetchJsonWithRetry<{ speakerIds?: string[] }>(
    '/api/group/orchestrate',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
    'Group orchestration failed.',
    { signal, onRetryStatus }
  );
  return {
    speakerIds: Array.isArray(data.speakerIds) ? data.speakerIds : [],
  };
}

export interface CommunityFeedItem {
  id: string;
  featured: boolean;
  author: string;
  likes: number;
  downloads: number;
  soul: Omit<Soul, 'id' | 'createdAt' | 'updatedAt'>;
}

export async function fetchCommunitySouls(q = '', category = 'All'): Promise<CommunityFeedItem[]> {
  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      return await fetchCommunitySoulsFromSupabase(supabase, q, category);
    } catch {
      // Fall back cleanly if table hasn't been created yet or offline
    }
  }
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (category && category !== 'All') params.set('category', category);
  const res = await fetch(`/api/community/souls?${params.toString()}`);
  const data = await res.json();
  return data.items || [];
}

export async function publishSoulToCommunity(
  author: string,
  soul: Omit<Soul, 'id' | 'createdAt' | 'updatedAt'>
): Promise<CommunityFeedItem> {
  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      const { data: userData } = await supabase.auth.getUser();
      if (userData?.user?.id) {
        return await publishCommunitySoulToSupabase(supabase, userData.user.id, author, soul);
      }
    } catch (err) {
      const msg = (err as Error)?.message || '';
      if (!/does not exist|42P01|schema cache/i.test(msg)) {
        throw err;
      }
    }
  }
  const res = await fetch('/api/community/souls', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ author, soul }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to publish Soul.');
  return data.item;
}

export async function trackCommunityDownload(id: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  try {
    await trackCommunityDownloadInSupabase(supabase, id);
  } catch {
    // ignore non-critical counter errors
  }
}

export async function likeCommunitySoul(id: string): Promise<number | null> {
  const supabase = getSupabaseClient();
  if (!supabase) return null;
  try {
    return await trackCommunityLikeInSupabase(supabase, id);
  } catch {
    return null;
  }
}

export async function createInviteRoom(
  title: string,
  hostName: string
): Promise<{ code: string; title: string }> {
  const res = await fetch('/api/rooms', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, hostName }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Could not create invite room.');
  return data;
}

export async function fetchUrlPreview(url: string): Promise<{
  url: string;
  title: string;
  description: string;
  image?: string;
  siteName?: string;
}> {
  const res = await fetch('/api/url/preview', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  });
  return res.json();
}
