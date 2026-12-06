export type VoiceName = 'Kore' | 'Zephyr' | 'Puck' | 'Charon' | 'Fenrir';

export type GeminiModelId = 'gemini-3.1-flash-lite' | 'gemini-4-hydrogen';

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

export interface SoulTrait {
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

export type MindMapLayerKey =
  | 'coreBeliefs'
  | 'emotionalTrajectory'
  | 'activeGoals'
  | 'relationshipDynamic'
  | 'openThreads'
  | 'learnedFacts';

export interface MindMapEvolutionEntry {
  id: string;
  timestamp: number;
  summary: string;
  layersChanged: MindMapLayerKey[];
}

export interface MindMapState {
  coreBeliefs: string[];
  emotionalTrajectory: string;
  activeGoals: string[];
  relationshipDynamic: string;
  openThreads: string[];
  learnedFacts: string[];
  evolutionLog: MindMapEvolutionEntry[];
  lastUpdatedAt: number;
}

export interface Soul {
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
  traits: SoulTrait[];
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
  soulId: string;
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
  soulId: string;
  dateStr: string;
  title: string;
  entry: string;
  mood: string;
  createdAt: number;
}

export interface JournalEntry {
  id: string;
  soulId: string; // 'global' or specific soul id
  title: string;
  keywords: string[];
  content: string;
  photoUrl?: string;
  pinnedAlways: boolean;
  createdAt: number;
}

export interface CalendarEvent {
  id: string;
  soulId: string;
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
  role: 'user' | 'soul';
  speakerSoulId?: string;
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
  soulId: string;
  title: string;
  messages: ChatMessage[];
  createdAt: number;
}

export interface GroupRoom {
  id: string;
  title: string;
  soulIds: string[];
  backstory: string;
  directive: string;
  scenario: string;
  turnMode: 'auto' | 'round-robin' | 'manual';
  focusSoulId: string | null;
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
  notificationsEnabled: boolean;
  theme: 'dark' | 'light';
}

export interface SoulEngineState {
  souls: Soul[];
  activeSoulId: string;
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
