import type {
  Doll,
  ExpressionState,
  GeminiModelId,
  MemoryCategory,
  MemoryTier,
  MindMapState,
  OutfitPreset,
  RoomPreset,
  ThinkingMode,
  VoiceName,
} from '../types/doll';

export interface GroundingSource {
  title: string;
  uri: string;
}

export async function streamDollReply(params: {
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
}): Promise<{ text: string; sources: GroundingSource[] }> {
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
    throw new Error(errText);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let fullText = '';
  let sources: GroundingSource[] = [];

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split('\n\n');
    buffer = lines.pop() ?? '';

    for (const block of lines) {
      const dataLine = block.split('\n').find((line) => line.startsWith('data: '));
      if (!dataLine) continue;

      const payload = JSON.parse(dataLine.slice(6)) as {
        chunk?: string;
        sources?: GroundingSource[];
        done?: boolean;
        error?: string;
      };

      if (payload.error) {
        throw new Error(payload.error);
      }
      if (payload.chunk) {
        fullText += payload.chunk;
        params.onChunk(fullText);
      }
      if (payload.sources && payload.sources.length > 0) {
        sources = payload.sources;
        params.onSources?.(sources);
      }
    }
  }

  return { text: fullText, sources };
}

export async function consolidateDollMemories(params: {
  dollName: string;
  userName: string;
  recentTranscript: string;
  existingMemories: string[];
  mediumMemoriesToCascade?: string[];
  currentMindMap: MindMapState;
  currentLearnedContext?: string;
}): Promise<{
  memories: Array<{
    summary: string;
    category: MemoryCategory;
    tier: MemoryTier;
    importance: 1 | 2 | 3;
  }>;
  cascadedSummary?: string;
  learnedContext: string;
  mindMap: { currentMood: string; currentGoal: string; dynamicWithUser: string };
}> {
  const res = await fetch('/api/memory/consolidate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Memory consolidation failed.');
  }
  return data;
}

export async function embedTexts(texts: string[]): Promise<number[][]> {
  if (!texts.length) return [];
  const res = await fetch('/api/memory/embed', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ texts }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Embedding failed.');
  }
  return data.embeddings || [];
}

export async function generateDailyDiary(params: {
  dollName: string;
  userName: string;
  backstory: string;
  mindMap: MindMapState;
  recentTranscript: string;
}): Promise<{ title: string; entry: string; mood: string }> {
  const res = await fetch('/api/doll/diary', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Diary generation failed.');
  }
  return data;
}

export async function fetchDollReaction(params: {
  dollName: string;
  traits: string[];
  userText: string;
}): Promise<{ emoji: string; expression: ExpressionState }> {
  const res = await fetch('/api/doll/react', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  return res.json();
}

export async function fetchProactiveThoughtOrOutreach(params: {
  dollName: string;
  userName: string;
  mood: string;
  directive?: string;
  timeSummary?: string;
  mode: 'thought' | 'outreach';
  recentTranscript?: string;
}): Promise<{ thought?: string; message?: string }> {
  const res = await fetch('/api/doll/thought', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Proactive check-in failed.');
  }
  return data;
}

export async function choreographSelfieScene(params: {
  dollName: string;
  mode: 'selfie' | 'autoselfie' | 'wand' | 'couple' | 'video';
  wandPrompt?: string;
  currentOutfit: OutfitPreset;
  currentRoom: RoomPreset;
  recentTranscript: string;
}): Promise<{
  caption: string;
  expression: ExpressionState;
  outfit: OutfitPreset;
  room: RoomPreset;
  cameraAngle: 'front' | 'three-quarter' | 'closeup';
  pose: 'wave' | 'nod' | 'tilt' | 'smile';
}> {
  const res = await fetch('/api/doll/selfie-scene', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Could not compose selfie.');
  }
  return data;
}

export async function synthesizeDollVoice(params: {
  text: string;
  voiceName: string;
  voiceStyle: string;
  emotive?: boolean;
  clonedVoiceProfile?: string;
}): Promise<string> {
  const res = await fetch('/api/tts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Voice generation failed.');
  }
  return `data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`;
}

export async function analyzeVoiceCloneSample(params: {
  audioBase64: string;
  mimeType: string;
  sampleNotes?: string;
}): Promise<{
  voiceName: VoiceName;
  voiceStyle: string;
  clonedVoiceProfile: string;
  transcript: string;
}> {
  const res = await fetch('/api/voice-clone-analyze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Voice sample analysis failed.');
  }
  return data;
}

export async function transcribeVoiceNote(audioBase64: string, mimeType: string): Promise<string> {
  const res = await fetch('/api/transcribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ audioBase64, mimeType }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Transcription failed.');
  }
  return data.text || '';
}

export async function assistDollArchitect(concept: string) {
  const res = await fetch('/api/doll/assist', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode: 'architect', concept }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Could not generate Doll profile.');
  }
  return data;
}

export async function pickNextGroupSpeaker(
  candidates: Array<{ id: string; name: string; tagline: string }>,
  recentTranscript: string
): Promise<string> {
  const res = await fetch('/api/group/next-speaker', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ candidates, recentTranscript }),
  });
  const data = await res.json();
  return data.nextDollId || candidates[0]?.id || '';
}

export interface CommunityFeedItem {
  id: string;
  featured: boolean;
  author: string;
  likes: number;
  downloads: number;
  doll: Omit<Doll, 'id' | 'createdAt' | 'updatedAt'>;
}

export async function fetchCommunityDolls(q = '', category = 'All'): Promise<CommunityFeedItem[]> {
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (category && category !== 'All') params.set('category', category);
  const res = await fetch(`/api/community/dolls?${params.toString()}`);
  const data = await res.json();
  return data.items || [];
}

export async function publishDollToCommunity(
  author: string,
  doll: Omit<Doll, 'id' | 'createdAt' | 'updatedAt'>
): Promise<CommunityFeedItem> {
  const res = await fetch('/api/community/dolls', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ author, doll }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to publish Doll.');
  return data.item;
}

export async function createInviteRoom(title: string, hostName: string): Promise<{ code: string; title: string }> {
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
