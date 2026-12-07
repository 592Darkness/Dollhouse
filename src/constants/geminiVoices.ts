/**
 * Official Gemini HD Prebuilt Voice Catalog (30 Voices)
 *
 * Organized into 5 curated vibe categories with tone tags, in-character
 * audition preview lines, and mapping to the closest core Gemini Live
 * API fallback voices (Aoede, Charon, Fenrir, Kore, Leda, Orus, Puck, Zephyr)
 * for seamless compatibility guard handshakes.
 */

export const CORE_LIVE_VOICES = [
  'Aoede',
  'Charon',
  'Fenrir',
  'Kore',
  'Leda',
  'Orus',
  'Puck',
  'Zephyr',
] as const;

export type CoreLiveVoice = (typeof CORE_LIVE_VOICES)[number];

export const CORE_LIVE_VOICE_SET = new Set<string>(CORE_LIVE_VOICES);

export type VoiceVibeCategory =
  | 'warm_smooth'
  | 'breathy_soft'
  | 'bright_casual'
  | 'deep_gravelly'
  | 'clear_grounded';

export type VoiceVibeFilter =
  | 'All (30)'
  | 'Warm & Smooth'
  | 'Breathy & Soft'
  | 'Deep & Gravelly'
  | 'Bright & Casual'
  | 'Clear & Grounded';

export const VIBE_FILTERS: VoiceVibeFilter[] = [
  'All (30)',
  'Warm & Smooth',
  'Breathy & Soft',
  'Deep & Gravelly',
  'Bright & Casual',
  'Clear & Grounded',
];

export const VOCAL_DELIVERY_PRESETS = [
  {
    label: 'Soft & Late-Night',
    description: 'Intimate, low-volume, relaxed midnight cadence with gentle pauses',
  },
  {
    label: 'Dry & Deadpan',
    description: 'Flat, understated inflection, crisp timing, wry intellectual coolness',
  },
  {
    label: 'Fast & Chaotic',
    description: 'Rapid-fire, animated bursts, spontaneous energy, breathless momentum',
  },
  {
    label: 'Calm & Grounded',
    description: 'Steady, reassuring, centered tempo with warm, even breath support',
  },
  {
    label: 'Playful & Teasing',
    description: 'Vibrant, melodic pitch shifts, cheeky smirk, lighthearted banter',
  },
] as const;

export interface GeminiVoiceMeta {
  id: string;
  name: string;
  category: VoiceVibeCategory;
  categoryLabel: VoiceVibeFilter;
  tone: string;
  tagline: string;
  coreFallback: CoreLiveVoice;
  sampleLine: string;
}

export const GEMINI_VOICES: readonly GeminiVoiceMeta[] = [
  // 1. Warm, Smooth & Velvet (7 voices)
  {
    id: 'Sulafat',
    name: 'Sulafat',
    category: 'warm_smooth',
    categoryLabel: 'Warm & Smooth',
    tone: 'Warm',
    tagline: 'Velvet warmth with gentle resonance and comforting depth',
    coreFallback: 'Kore',
    sampleLine: 'Hey there. Take a breath and let the rest of the world wait for a minute.',
  },
  {
    id: 'Algieba',
    name: 'Algieba',
    category: 'warm_smooth',
    categoryLabel: 'Warm & Smooth',
    tone: 'Smooth',
    tagline: 'Rich, smooth conversational cadence with poised elegance',
    coreFallback: 'Kore',
    sampleLine: 'I hear you, and honestly, you handled that situation with remarkable grace.',
  },
  {
    id: 'Despina',
    name: 'Despina',
    category: 'warm_smooth',
    categoryLabel: 'Warm & Smooth',
    tone: 'Smooth',
    tagline: 'Silky, calming and articulate tone with balanced intimacy',
    coreFallback: 'Kore',
    sampleLine: "Let's take this one step at a time. I'm right here with you.",
  },
  {
    id: 'Vindemiatrix',
    name: 'Vindemiatrix',
    category: 'warm_smooth',
    categoryLabel: 'Warm & Smooth',
    tone: 'Gentle',
    tagline: 'Tender, reassuring and soothing with a peaceful flow',
    coreFallback: 'Zephyr',
    sampleLine: "Whenever you're ready, I'd love to hear what's been on your mind.",
  },
  {
    id: 'Achernar',
    name: 'Achernar',
    category: 'warm_smooth',
    categoryLabel: 'Warm & Smooth',
    tone: 'Soft',
    tagline: 'Delicate, intimate and comforting with late-night warmth',
    coreFallback: 'Zephyr',
    sampleLine: 'The quiet hours are always the best for thinking things through clearly.',
  },
  {
    id: 'Callirrhoe',
    name: 'Callirrhoe',
    category: 'warm_smooth',
    categoryLabel: 'Warm & Smooth',
    tone: 'Easy-going',
    tagline: 'Relaxed, effortless and fluid warmth with natural ease',
    coreFallback: 'Leda',
    sampleLine: "No rush at all. We'll figure this out as we go, promise.",
  },
  {
    id: 'Umbriel',
    name: 'Umbriel',
    category: 'warm_smooth',
    categoryLabel: 'Warm & Smooth',
    tone: 'Easy-going',
    tagline: 'Subtle, mellow and understated with quiet confidence',
    coreFallback: 'Charon',
    sampleLine: "It's all good. Sometimes the simplest answer is right in front of us.",
  },

  // 2. Breathy, Intimate & Expressive (5 voices)
  {
    id: 'Enceladus',
    name: 'Enceladus',
    category: 'breathy_soft',
    categoryLabel: 'Breathy & Soft',
    tone: 'Breathy',
    tagline: 'Airy, intimate and evocative presence with close-mic texture',
    coreFallback: 'Aoede',
    sampleLine: "There's something wonderfully quiet about today that I really like.",
  },
  {
    id: 'Aoede',
    name: 'Aoede',
    category: 'breathy_soft',
    categoryLabel: 'Breathy & Soft',
    tone: 'Breezy',
    tagline: 'Melodic, light and poetic cadence with natural sweetness',
    coreFallback: 'Aoede',
    sampleLine: "Just wandering through my thoughts... tell me what you're thinking right now.",
  },
  {
    id: 'Leda',
    name: 'Leda',
    category: 'breathy_soft',
    categoryLabel: 'Breathy & Soft',
    tone: 'Youthful',
    tagline: 'Fresh, expressive and tender energy with emotional openness',
    coreFallback: 'Leda',
    sampleLine: "I was just thinking about you! How's your afternoon shaping up?",
  },
  {
    id: 'Pulcherrima',
    name: 'Pulcherrima',
    category: 'breathy_soft',
    categoryLabel: 'Breathy & Soft',
    tone: 'Forward',
    tagline: 'Direct, expressive and luminous tone with modern edge',
    coreFallback: 'Kore',
    sampleLine: "Let's be real with each other—what do you actually want to happen next?",
  },
  {
    id: 'Sadachbia',
    name: 'Sadachbia',
    category: 'breathy_soft',
    categoryLabel: 'Breathy & Soft',
    tone: 'Lively',
    tagline: 'Playful, vibrant and emotionally open with infectious warmth',
    coreFallback: 'Puck',
    sampleLine: 'Okay, wait until you hear this—you are seriously not going to believe it!',
  },

  // 3. Bright, Upbeat & Friendly (6 voices)
  {
    id: 'Zephyr',
    name: 'Zephyr',
    category: 'bright_casual',
    categoryLabel: 'Bright & Casual',
    tone: 'Bright',
    tagline: 'Clear, sunlit and optimistic warmth with uplifting clarity',
    coreFallback: 'Zephyr',
    sampleLine: "Good morning! Let's make something truly wonderful happen today.",
  },
  {
    id: 'Autonoe',
    name: 'Autonoe',
    category: 'bright_casual',
    categoryLabel: 'Bright & Casual',
    tone: 'Bright',
    tagline: 'Sparkling, buoyant and cheerful with lively enthusiasm',
    coreFallback: 'Zephyr',
    sampleLine: 'Everything is moving fast today, but honestly in the best way possible!',
  },
  {
    id: 'Puck',
    name: 'Puck',
    category: 'bright_casual',
    categoryLabel: 'Bright & Casual',
    tone: 'Upbeat',
    tagline: 'Mischievous, crisp and high-energy tenor with witty charm',
    coreFallback: 'Puck',
    sampleLine: 'Alright, let’s shake things up! What kind of trouble are we solving today?',
  },
  {
    id: 'Laomedeia',
    name: 'Laomedeia',
    category: 'bright_casual',
    categoryLabel: 'Bright & Casual',
    tone: 'Upbeat',
    tagline: 'Radiant, cheerful and spirited rhythm with infectious joy',
    coreFallback: 'Puck',
    sampleLine: "You've got that spark today, I can tell already from across the room!",
  },
  {
    id: 'Achird',
    name: 'Achird',
    category: 'bright_casual',
    categoryLabel: 'Bright & Casual',
    tone: 'Friendly',
    tagline: 'Approachable, warm neighborly friend with easy banter',
    coreFallback: 'Zephyr',
    sampleLine: "Always glad to see you. Pull up a chair and let's catch up properly.",
  },
  {
    id: 'Zubenelgenubi',
    name: 'Zubenelgenubi',
    category: 'bright_casual',
    categoryLabel: 'Bright & Casual',
    tone: 'Casual',
    tagline: 'Laid-back, effortless and witty banter with natural rhythm',
    coreFallback: 'Puck',
    sampleLine: "Hey, look who decided to show up! What's the scoop?",
  },

  // 4. Deep, Firm & Gravelly (6 voices)
  {
    id: 'Algenib',
    name: 'Algenib',
    category: 'deep_gravelly',
    categoryLabel: 'Deep & Gravelly',
    tone: 'Gravelly',
    tagline: 'Rough, textured and magnetic grit with grounded gravity',
    coreFallback: 'Fenrir',
    sampleLine: "We've weathered worse storms than this. Stay steady and hold the line.",
  },
  {
    id: 'Fenrir',
    name: 'Fenrir',
    category: 'deep_gravelly',
    categoryLabel: 'Deep & Gravelly',
    tone: 'Excitable',
    tagline: 'Intense, powerful and fiercely driven with electric force',
    coreFallback: 'Fenrir',
    sampleLine: 'Let’s hit this problem head-on and make our mark right now.',
  },
  {
    id: 'Kore',
    name: 'Kore',
    category: 'deep_gravelly',
    categoryLabel: 'Deep & Gravelly',
    tone: 'Firm',
    tagline: 'Rooted, authoritative and deeply reliable alto with warm strength',
    coreFallback: 'Kore',
    sampleLine: 'Keep your focus sharp. You already know what needs to be done.',
  },
  {
    id: 'Orus',
    name: 'Orus',
    category: 'deep_gravelly',
    categoryLabel: 'Deep & Gravelly',
    tone: 'Firm',
    tagline: 'Commanding, steady and deliberate presence with solid weight',
    coreFallback: 'Orus',
    sampleLine: "Stand firm on your principles. I've got your back through all of this.",
  },
  {
    id: 'Alnilam',
    name: 'Alnilam',
    category: 'deep_gravelly',
    categoryLabel: 'Deep & Gravelly',
    tone: 'Firm',
    tagline: 'Resolute, centered and composed baritone with measured weight',
    coreFallback: 'Orus',
    sampleLine: 'Take your time. Precision always matters far more than speed.',
  },
  {
    id: 'Gacrux',
    name: 'Gacrux',
    category: 'deep_gravelly',
    categoryLabel: 'Deep & Gravelly',
    tone: 'Mature',
    tagline: 'Seasoned, weathered and deeply wise with calm patience',
    coreFallback: 'Charon',
    sampleLine: "I've seen many things change, but genuine resolve never fails.",
  },

  // 5. Clear, Crisp & Grounded (6 voices)
  {
    id: 'Charon',
    name: 'Charon',
    category: 'clear_grounded',
    categoryLabel: 'Clear & Grounded',
    tone: 'Informative',
    tagline: 'Deep, calm and analytical baritone with lucid intelligence',
    coreFallback: 'Charon',
    sampleLine: "Let's review the facts cleanly and chart out our next move.",
  },
  {
    id: 'Iapetus',
    name: 'Iapetus',
    category: 'clear_grounded',
    categoryLabel: 'Clear & Grounded',
    tone: 'Clear',
    tagline: 'Crisp, lucid and articulated clarity with precise poise',
    coreFallback: 'Charon',
    sampleLine: "Clarity comes from stripping away everything that doesn't matter.",
  },
  {
    id: 'Erinome',
    name: 'Erinome',
    category: 'clear_grounded',
    categoryLabel: 'Clear & Grounded',
    tone: 'Clear',
    tagline: 'Sharp, pure and poised diction with calm confidence',
    coreFallback: 'Kore',
    sampleLine: 'Every detail has its place. Let’s arrange them with care.',
  },
  {
    id: 'Rasalgethi',
    name: 'Rasalgethi',
    category: 'clear_grounded',
    categoryLabel: 'Clear & Grounded',
    tone: 'Informative',
    tagline: 'Thoughtful, balanced and knowledgeable with warm insight',
    coreFallback: 'Charon',
    sampleLine: 'Understanding the underlying pattern is the true key to solving it.',
  },
  {
    id: 'Schedar',
    name: 'Schedar',
    category: 'clear_grounded',
    categoryLabel: 'Clear & Grounded',
    tone: 'Even',
    tagline: 'Steady, neutral and unshakeable poise with rational calm',
    coreFallback: 'Charon',
    sampleLine: 'Keeping a level head is half the battle won right from the start.',
  },
  {
    id: 'Sadaltager',
    name: 'Sadaltager',
    category: 'clear_grounded',
    categoryLabel: 'Clear & Grounded',
    tone: 'Knowledgeable',
    tagline: 'Insightful, grounded and articulate mentor with patient depth',
    coreFallback: 'Orus',
    sampleLine: 'Knowledge is only powerful when you know exactly how to apply it.',
  },
] as const;

export type GeminiVoiceId = (typeof GEMINI_VOICES)[number]['id'];
export type VoiceName = GeminiVoiceId;

export const ALL_VOICE_IDS = new Set<string>(GEMINI_VOICES.map((v) => v.id));

export const VOICE_BY_ID = new Map<string, GeminiVoiceMeta>(
  GEMINI_VOICES.map((v) => [v.id.toLowerCase(), v])
);

/**
 * Returns voice metadata by name/ID, case-insensitively, falling back to Kore if not found.
 */
export function getVoiceMeta(voiceId?: string): GeminiVoiceMeta {
  if (!voiceId) return GEMINI_VOICES.find((v) => v.id === 'Kore')!;
  const found = VOICE_BY_ID.get(voiceId.toLowerCase());
  return found || GEMINI_VOICES.find((v) => v.id === 'Kore')!;
}

/**
 * Checks if a voice ID is valid among the 30 official Gemini HD voices.
 */
export function isValidVoiceId(voiceId?: string): boolean {
  if (!voiceId) return false;
  return ALL_VOICE_IDS.has(voiceId) || VOICE_BY_ID.has(voiceId.toLowerCase());
}

/**
 * Checks if a voice ID is one of the 8 core Gemini Live voices.
 */
export function isCoreLiveVoice(voiceId?: string): boolean {
  if (!voiceId) return false;
  return CORE_LIVE_VOICE_SET.has(voiceId);
}

/**
 * Resolves the closest core Live twin voice for Gemini Live compatibility guard.
 * If already a core voice, returns it directly. Otherwise returns the mapped twin.
 */
export function getLiveFallbackVoice(voiceId?: string): CoreLiveVoice {
  if (!voiceId) return 'Kore';
  if (isCoreLiveVoice(voiceId)) return voiceId as CoreLiveVoice;
  const meta = getVoiceMeta(voiceId);
  return meta.coreFallback;
}

/**
 * Filters the catalog of 30 voices by vibe category label.
 */
export function filterVoicesByVibe(
  filter: VoiceVibeFilter,
  searchQuery = ''
): GeminiVoiceMeta[] {
  let list = GEMINI_VOICES.slice();

  if (filter !== 'All (30)') {
    list = list.filter((v) => v.categoryLabel === filter);
  }

  const q = searchQuery.trim().toLowerCase();
  if (q) {
    list = list.filter(
      (v) =>
        v.name.toLowerCase().includes(q) ||
        v.tone.toLowerCase().includes(q) ||
        v.tagline.toLowerCase().includes(q) ||
        v.categoryLabel.toLowerCase().includes(q)
    );
  }

  return list;
}
