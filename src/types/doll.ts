export type VoiceName = 'Kore' | 'Zephyr' | 'Puck' | 'Charon' | 'Fenrir';

export type GeminiModelId = 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite';

export type ThinkingMode = 'LOW' | 'MEDIUM' | 'HIGH';

export type DisplayPreset = 'balanced' | 'focused' | 'immersive';

export type ExpressionState =
  | 'neutral'
  | 'happy'
  | 'curious'
  | 'thoughtful'
  | 'amused'
  | 'caring'
  | 'surprised';

export type OutfitPreset = 'knit' | 'blazer' | 'hoodie' | 'linen';
export type AccessoryPreset = 'none' | 'glasses' | 'headphones';
export type RoomPreset = 'studio' | 'cafe' | 'conservatory' | 'loft';

export interface AvatarConfig {
  hairColor: string;
  skinTone: string;
  eyeColor: string;
  outfit: OutfitPreset;
  accessory: AccessoryPreset;
  room: RoomPreset;
  expression: ExpressionState;
  vrmUrl?: string;
}

export interface DollTrait {
  label: string;
  locked: boolean;
}

export interface ProactiveConfig {
  actOnItsOwn: boolean;
  directive: string;
  frequencyMinutes: number; // 0 = off, 1 = 1m demo, 15, 60
  quietStart: string; // HH:MM
  quietEnd: string; // HH:MM
  sleepStart: string; // HH:MM
  wakeTime: string; // HH:MM
  allowVoiceNotes: boolean;
  allowSelfies: boolean;
  allowCalls: boolean;
  autoDiaryEnabled: boolean;
  googleCalendarSync: boolean;
}

export interface MindMapState {
  currentMood: string;
  currentGoal: string;
  dynamicWithUser: string;
  lastUpdatedAt: number;
}

export interface Doll {
  id: string;
  name: string;
  tagline: string;
  avatarUrl: string;
  pronouns: string;
  relationship: string;
  category: string;
  // Fine-tuning & core memory anchors
  backstory: string;
  keyMemories: string;
  responseDirective: string;
  exampleMessage: string;
  greeting: string;
  // Identity, locked traits & learned context
  appearance: string;
  traits: DollTrait[];
  interests: string[];
  learnedContext: string;
  sharedNotes: string;
  authorsNote: string;
  mindMap: MindMapState;
  // Texting cadence & system tuning
  systemPromptOverride: string;
  dynamism: number; // 0.1 to 1.0
  // Voice (TTS & Live Call + Style Clone)
  voiceName: VoiceName;
  voiceStyle: string;
  voiceLanguage: string;
  clonedVoiceProfile?: string;
  // 3D Avatar & Room + Proactive settings
  avatarConfig: AvatarConfig;
  proactive: ProactiveConfig;
  createdAt: number;
  updatedAt: number;
}

export type MemoryCategory = 'fact' | 'episode' | 'preference' | 'relationship';
export type MemoryTier = 'medium' | 'long' | 'cascaded';

export interface MemoryItem {
  id: string;
  dollId: string;
  summary: string;
  category: MemoryCategory;
  tier: MemoryTier;
  importance: 1 | 2 | 3;
  pinned: boolean;
  embedding?: number[];
  createdAt: number;
}

export interface DiaryEntry {
  id: string;
  dollId: string;
  dateStr: string;
  title: string;
  entry: string;
  mood: string;
  createdAt: number;
}

export interface JournalEntry {
  id: string;
  dollId: string; // 'global' or specific doll id
  title: string;
  keywords: string[];
  content: string;
  photoUrl?: string;
  pinnedAlways: boolean;
  createdAt: number;
}

export interface CalendarEvent {
  id: string;
  dollId: string;
  title: string;
  dateTimeISO: string;
  notes: string;
  source?: 'local' | 'google';
  googleEventId?: string;
}

export interface UrlPreviewCard {
  url: string;
  title: string;
  description: string;
  image?: string;
  siteName?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'doll';
  speakerDollId?: string;
  variants: string[];
  activeVariantIndex: number;
  createdAt: number;
  imageUrl?: string;
  videoUrl?: string;
  audioUrl?: string;
  reactions?: string[];
  replyToId?: string;
  isOOC?: boolean;
  sources?: Array<{ title: string; uri: string }>;
  urlPreviews?: UrlPreviewCard[];
  thoughtBubble?: string;
}

export interface ChatBranch {
  id: string;
  dollId: string;
  title: string;
  messages: ChatMessage[];
  createdAt: number;
}

export interface GroupRoom {
  id: string;
  title: string;
  dollIds: string[];
  backstory: string;
  directive: string;
  scenario: string;
  turnMode: 'auto' | 'round-robin' | 'manual';
  focusDollId: string | null;
  messages: ChatMessage[];
  updatedAt: number;
}

export interface UserPersona {
  id: string;
  name: string;
  pronouns: string;
  bio: string;
  avatarUrl?: string;
}

export interface ChatShortcut {
  id: string;
  label: string;
  command: string;
  prompt: string;
}

export interface AppSettings {
  model: GeminiModelId;
  thinkingMode: ThinkingMode;
  autoConsolidateEvery: number;
  contextWindowMessages: number;
  displayPreset: DisplayPreset;
  webSearchEnabled: boolean;
  theme: 'dark' | 'light';
}

export interface DollhouseState {
  dolls: Doll[];
  activeDollId: string;
  threads: Record<string, ChatMessage[]>;
  branches: ChatBranch[];
  memories: MemoryItem[];
  diaries: DiaryEntry[];
  journals: JournalEntry[];
  calendarEvents: CalendarEvent[];
  groups: GroupRoom[];
  activeGroupId: string | null;
  personas: UserPersona[];
  activePersonaId: string;
  shortcuts: ChatShortcut[];
  settings: AppSettings;
}
