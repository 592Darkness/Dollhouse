import {
  ALL_TOUR_QUESTIONS,
  GUIDED_TOUR_CATEGORIES,
} from '../data/soulCreationData';
import {
  DEFAULT_SOUL_PERMISSIONS,
  type EmojiRestraintLevel,
  type MindMapState,
  type Soul,
  type SoulCadenceProfile,
  type SoulPsychologyProfile,
  type SoulTrait,
  type TextCapitalizationStyle,
  type TextLengthPreference,
  type TextPunctuationStyle,
  type TextSlangLevel,
  type VoiceName,
} from '../types/soul';
import { isValidVoiceId, normalizeCoreVoice } from '../constants/geminiVoices';
import { createEmptyMindMap, normalizeMindMap } from './mindMapEngine';

export type SoulDraft = Omit<Soul, 'id' | 'createdAt' | 'updatedAt'> & { id?: string };

export const TOUR_DRAFT_STORAGE_KEY = 'soul_engine_guided_tour_draft_v1';

export interface GuidedTourDraft {
  answers: Record<string, string>;
  selections?: Record<string, string[]>;
  customNotes?: Record<string, string>;
  skippedIds: string[];
  activeCategoryId: string;
  updatedAt: number;
}

export const EMPTY_PSYCHOLOGY_PROFILE: SoulPsychologyProfile = {
  emotionalBaseline: '',
  attachmentStyle: '',
  triggers: '',
  stressResponse: '',
  copingMechanisms: '',
  vices: '',
  lovesObsessions: '',
  petPeeves: '',
  hardBoundaries: '',
};

export const DEFAULT_CADENCE_PROFILE: SoulCadenceProfile = {
  capitalization: 'natural',
  punctuation: 'casual_minimal',
  slangLevel: 'subtle',
  messageLength: 'balanced',
  emojiRestraint: 'rare',
  humorStyle: '',
  emotionalReactivity: '',
  signatureMannerisms: '',
};

const VALID_OUTFITS = new Set(['knit', 'blazer', 'hoodie', 'linen']);
const VALID_ACCESSORIES = new Set(['none', 'glasses', 'headphones']);
const VALID_ROOMS = new Set(['studio', 'cafe', 'conservatory', 'loft']);
const VALID_EXPRESSIONS = new Set([
  'neutral',
  'happy',
  'curious',
  'thoughtful',
  'amused',
  'caring',
  'surprised',
]);

const VALID_CAPS = new Set<TextCapitalizationStyle>([
  'natural',
  'lowercase',
  'expressive_caps',
  'proper',
]);
const VALID_PUNCT = new Set<TextPunctuationStyle>([
  'casual_minimal',
  'standard',
  'ellipses_dashes',
  'sharp_periods',
]);
const VALID_SLANG = new Set<TextSlangLevel>(['none', 'subtle', 'moderate', 'heavy']);
const VALID_LENGTH = new Set<TextLengthPreference>(['short_bursts', 'balanced', 'detailed']);
const VALID_EMOJI = new Set<EmojiRestraintLevel>(['never', 'rare', 'occasional', 'expressive']);

export function createEmptySoulDraft(): SoulDraft {
  return {
    name: '',
    aliases: '',
    agePresence: '',
    tagline: '',
    avatarUrl: '',
    pronouns: 'they/them',
    relationship: '',
    category: 'Custom',
    backstory: '',
    worldview: '',
    astrologySign: '',
    temperament: '',
    shadowTraits: '',
    keyMemories: '',
    responseDirective: '',
    exampleMessage: '',
    greeting: '',
    appearance: '',
    traits: [],
    interests: [],
    psychology: { ...EMPTY_PSYCHOLOGY_PROFILE },
    cadence: { ...DEFAULT_CADENCE_PROFILE },
    learnedContext: '',
    sharedNotes: '',
    authorsNote: '',
    mindMap: createEmptyMindMap(),
    systemPromptOverride: '',
    dynamism: 0.68,
    voiceName: 'Kore',
    voiceStyle: '',
    voiceLanguage: 'en-US',
    avatarConfig: {
      hairColor: '#3A2821',
      skinTone: '#DFB699',
      eyeColor: '#4A3728',
      outfit: 'knit',
      accessory: 'none',
      room: 'studio',
      expression: 'neutral',
    },
    proactive: {
      actOnItsOwn: false,
      directive: 'Send occasional brief, thoughtful check-ins grounded in recent context.',
      frequencyMinutes: 0,
      quietStart: '23:00',
      quietEnd: '07:30',
      sleepStart: '23:30',
      wakeTime: '07:30',
      allowVoiceNotes: false,
      allowSelfies: false,
      allowCalls: false,
      autoDiaryEnabled: true,
      googleCalendarSync: false,
    },
    permissions: { ...DEFAULT_SOUL_PERMISSIONS },
  };
}

export function normalizeSoulDraft(soul: SoulDraft): SoulDraft {
  return {
    ...createEmptySoulDraft(),
    ...soul,
    aliases: soul.aliases || '',
    agePresence: soul.agePresence || '',
    worldview: soul.worldview || '',
    astrologySign: soul.astrologySign || '',
    temperament: soul.temperament || '',
    shadowTraits: soul.shadowTraits || '',
    psychology: {
      ...EMPTY_PSYCHOLOGY_PROFILE,
      ...(soul.psychology || {}),
    },
    cadence: {
      ...DEFAULT_CADENCE_PROFILE,
      ...(soul.cadence || {}),
    },
    mindMap: normalizeMindMap(soul.mindMap),
    permissions: {
      ...DEFAULT_SOUL_PERMISSIONS,
      ...(soul.permissions || {}),
    },
  };
}

function asCleanStr(val: unknown, fallback = ''): string {
  return typeof val === 'string' ? val.trim() : fallback;
}

function asCleanArray(val: unknown, max = 12): string[] {
  if (!Array.isArray(val)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of val) {
    const s = String(item || '').trim();
    if (!s) continue;
    const key = s.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
    if (out.length >= max) break;
  }
  return out;
}

export function normalizeGeneratedSoulPayload(
  raw: Record<string, unknown>,
  options?: {
    autoSeedMindMap?: boolean;
    sourceLabel?: string;
  }
): SoulDraft {
  const base = createEmptySoulDraft();
  const now = Date.now();
  const shouldSeedMap = options?.autoSeedMindMap !== false;

  const rawTraits = Array.isArray(raw.traits) ? raw.traits : [];
  const traits: SoulTrait[] = rawTraits
    .slice(0, 8)
    .map((item, idx) => {
      if (item && typeof item === 'object') {
        const rec = item as Record<string, unknown>;
        const label = asCleanStr(rec.label);
        if (!label) return null;
        return {
          label,
          locked: typeof rec.locked === 'boolean' ? rec.locked : idx < 3,
        };
      }
      const label = asCleanStr(item);
      return label ? { label, locked: idx < 3 } : null;
    })
    .filter((t): t is SoulTrait => Boolean(t));

  const rawPsych =
    raw.psychology && typeof raw.psychology === 'object'
      ? (raw.psychology as Record<string, unknown>)
      : {};
  const psychology: SoulPsychologyProfile = {
    emotionalBaseline: asCleanStr(rawPsych.emotionalBaseline),
    attachmentStyle: asCleanStr(rawPsych.attachmentStyle),
    triggers: asCleanStr(rawPsych.triggers),
    stressResponse: asCleanStr(rawPsych.stressResponse),
    copingMechanisms: asCleanStr(rawPsych.copingMechanisms),
    vices: asCleanStr(rawPsych.vices),
    lovesObsessions: asCleanStr(rawPsych.lovesObsessions),
    petPeeves: asCleanStr(rawPsych.petPeeves),
    hardBoundaries: asCleanStr(rawPsych.hardBoundaries),
  };

  const rawCadence =
    raw.cadence && typeof raw.cadence === 'object'
      ? (raw.cadence as Record<string, unknown>)
      : {};
  const cap = asCleanStr(rawCadence.capitalization) as TextCapitalizationStyle;
  const punct = asCleanStr(rawCadence.punctuation) as TextPunctuationStyle;
  const slang = asCleanStr(rawCadence.slangLevel) as TextSlangLevel;
  const len = asCleanStr(rawCadence.messageLength) as TextLengthPreference;
  const emoji = asCleanStr(rawCadence.emojiRestraint) as EmojiRestraintLevel;

  const cadence: SoulCadenceProfile = {
    capitalization: VALID_CAPS.has(cap) ? cap : 'natural',
    punctuation: VALID_PUNCT.has(punct) ? punct : 'casual_minimal',
    slangLevel: VALID_SLANG.has(slang) ? slang : 'subtle',
    messageLength: VALID_LENGTH.has(len) ? len : 'balanced',
    emojiRestraint: VALID_EMOJI.has(emoji) ? emoji : 'rare',
    humorStyle: asCleanStr(rawCadence.humorStyle),
    emotionalReactivity: asCleanStr(rawCadence.emotionalReactivity),
    signatureMannerisms: asCleanStr(rawCadence.signatureMannerisms),
  };

  const rawVoice = asCleanStr(raw.voiceName);
  const voiceName: VoiceName = isValidVoiceId(rawVoice)
    ? normalizeCoreVoice(rawVoice)
    : normalizeCoreVoice(rawVoice);

  const rawAvatar =
    raw.avatarConfig && typeof raw.avatarConfig === 'object'
      ? (raw.avatarConfig as Record<string, unknown>)
      : {};
  const outfit = asCleanStr(rawAvatar.outfit);
  const accessory = asCleanStr(rawAvatar.accessory);
  const room = asCleanStr(rawAvatar.room);
  const expression = asCleanStr(rawAvatar.expression);

  const rawProactive =
    raw.proactive && typeof raw.proactive === 'object'
      ? (raw.proactive as Record<string, unknown>)
      : {};

  let mindMap: MindMapState = createEmptyMindMap(now);
  if (shouldSeedMap && raw.mindMap && typeof raw.mindMap === 'object') {
    const rm = raw.mindMap as Record<string, unknown>;
    mindMap = normalizeMindMap(
      {
        coreBeliefs: asCleanArray(rm.coreBeliefs, 12),
        emotionalTrajectory: asCleanStr(
          rm.emotionalTrajectory,
          psychology.emotionalBaseline || 'Grounded and attentive'
        ),
        activeGoals: asCleanArray(rm.activeGoals, 10),
        relationshipDynamic: asCleanStr(
          rm.relationshipDynamic,
          asCleanStr(raw.relationship, 'Close confidant')
        ),
        openThreads: asCleanArray(rm.openThreads, 10),
        learnedFacts: asCleanArray(rm.learnedFacts, 16),
        evolutionLog: [
          {
            id: `mm-seed-${now.toString(36)}`,
            timestamp: now,
            summary:
              options?.sourceLabel || 'Seeded initial 6-layer Mind Map from Soul Studio synthesis.',
            layersChanged: [
              'coreBeliefs',
              'emotionalTrajectory',
              'activeGoals',
              'relationshipDynamic',
              'openThreads',
              'learnedFacts',
            ],
          },
        ],
        lastUpdatedAt: now,
      },
      now
    );
  }

  const sleepStart = asCleanStr(rawProactive.sleepStart, base.proactive.sleepStart);
  const wakeTime = asCleanStr(rawProactive.wakeTime, base.proactive.wakeTime);
  const quietStart = asCleanStr(rawProactive.quietStart, sleepStart || base.proactive.quietStart);
  const quietEnd = asCleanStr(rawProactive.quietEnd, wakeTime || base.proactive.quietEnd);

  const draft: SoulDraft = {
    ...base,
    name: asCleanStr(raw.name, 'Unnamed Soul'),
    aliases: asCleanStr(raw.aliases),
    agePresence: asCleanStr(raw.agePresence),
    tagline: asCleanStr(raw.tagline),
    avatarUrl: asCleanStr(raw.avatarUrl),
    pronouns: asCleanStr(raw.pronouns, 'they/them'),
    relationship: asCleanStr(raw.relationship, 'Confidant'),
    category: asCleanStr(raw.category, 'Custom'),
    backstory: asCleanStr(raw.backstory),
    worldview: asCleanStr(raw.worldview),
    astrologySign: asCleanStr(raw.astrologySign),
    temperament: asCleanStr(raw.temperament),
    shadowTraits: asCleanStr(raw.shadowTraits),
    keyMemories: asCleanStr(raw.keyMemories),
    responseDirective: asCleanStr(raw.responseDirective),
    exampleMessage: asCleanStr(raw.exampleMessage),
    greeting: asCleanStr(raw.greeting),
    appearance: asCleanStr(raw.appearance),
    traits,
    interests: asCleanArray(raw.interests, 8),
    psychology,
    cadence,
    systemPromptOverride: asCleanStr(raw.systemPromptOverride),
    dynamism:
      typeof raw.dynamism === 'number' && Number.isFinite(raw.dynamism)
        ? Math.min(1, Math.max(0.1, raw.dynamism))
        : 0.72,
    voiceName,
    voiceStyle: asCleanStr(raw.voiceStyle || raw.vocalDelivery, 'Warm, natural, grounded conversational cadence'),
    vocalDelivery: asCleanStr(raw.vocalDelivery || raw.voiceStyle, 'Warm, natural, grounded conversational cadence'),
    voiceLanguage: asCleanStr(raw.voiceLanguage, 'en-US'),
    avatarConfig: {
      hairColor: /^#[0-9a-f]{6}$/i.test(asCleanStr(rawAvatar.hairColor))
        ? asCleanStr(rawAvatar.hairColor)
        : base.avatarConfig.hairColor,
      skinTone: /^#[0-9a-f]{6}$/i.test(asCleanStr(rawAvatar.skinTone))
        ? asCleanStr(rawAvatar.skinTone)
        : base.avatarConfig.skinTone,
      eyeColor: /^#[0-9a-f]{6}$/i.test(asCleanStr(rawAvatar.eyeColor))
        ? asCleanStr(rawAvatar.eyeColor)
        : base.avatarConfig.eyeColor,
      outfit: (VALID_OUTFITS.has(outfit) ? outfit : 'knit') as Soul['avatarConfig']['outfit'],
      accessory: (VALID_ACCESSORIES.has(accessory)
        ? accessory
        : 'none') as Soul['avatarConfig']['accessory'],
      room: (VALID_ROOMS.has(room) ? room : 'studio') as Soul['avatarConfig']['room'],
      expression: (VALID_EXPRESSIONS.has(expression)
        ? expression
        : 'neutral') as Soul['avatarConfig']['expression'],
      ...(rawAvatar.avatarMode === '2.5d' || rawAvatar.avatarMode === '3d'
        ? { avatarMode: rawAvatar.avatarMode }
        : {}),
      ...(asCleanStr(rawAvatar.portraitUrl)
        ? { portraitUrl: asCleanStr(rawAvatar.portraitUrl) }
        : {}),
      ...(asCleanStr(rawAvatar.starterPortraitId)
        ? { starterPortraitId: asCleanStr(rawAvatar.starterPortraitId) }
        : {}),
      ...(typeof rawAvatar.eyeY === 'number' && Number.isFinite(rawAvatar.eyeY)
        ? { eyeY: Math.min(0.65, Math.max(0.18, rawAvatar.eyeY)) }
        : {}),
      ...(typeof rawAvatar.mouthY === 'number' && Number.isFinite(rawAvatar.mouthY)
        ? { mouthY: Math.min(0.82, Math.max(0.38, rawAvatar.mouthY)) }
        : {}),
    },
    proactive: {
      ...base.proactive,
      actOnItsOwn: Boolean(rawProactive.actOnItsOwn),
      directive: asCleanStr(rawProactive.directive, base.proactive.directive),
      quietStart,
      quietEnd,
      sleepStart,
      wakeTime,
      autoDiaryEnabled:
        typeof rawProactive.autoDiaryEnabled === 'boolean'
          ? rawProactive.autoDiaryEnabled
          : true,
    },
    mindMap,
    permissions: { ...DEFAULT_SOUL_PERMISSIONS },
  };

  if (!draft.systemPromptOverride) {
    draft.systemPromptOverride = assembleSystemInstructionFromDraft(draft);
  }

  return draft;
}

export function describeCadenceRules(cadence?: SoulCadenceProfile): string {
  if (!cadence) return '';
  const capMap: Record<TextCapitalizationStyle, string> = {
    natural: 'Natural capitalization',
    lowercase: 'Mostly lowercase casual texting',
    expressive_caps: 'Natural with occasional ALL-CAPS emphasis',
    proper: 'Proper, crisp capitalization',
  };
  const punctMap: Record<TextPunctuationStyle, string> = {
    casual_minimal: 'Minimal trailing periods; natural pauses',
    standard: 'Clean standard punctuation',
    ellipses_dashes: 'Uses dashes and ellipses for trailing thoughts',
    sharp_periods: 'Crisp, deliberate periods',
  };
  const slangMap: Record<TextSlangLevel, string> = {
    none: 'Zero slang; articulate phrasing',
    subtle: 'Light everyday colloquialisms',
    moderate: 'Natural modern texting slang',
    heavy: 'Unfiltered conversational slang',
  };
  const lenMap: Record<TextLengthPreference, string> = {
    short_bursts: 'Short punchy texts (1-2 sentences)',
    balanced: 'Balanced adaptive message length',
    detailed: 'Thoughtful multi-sentence depth when engaged',
  };
  const emojiMap: Record<EmojiRestraintLevel, string> = {
    never: 'Zero emojis ever',
    rare: 'Very rare emojis (only when genuinely floored)',
    occasional: 'Occasional subtle emojis',
    expressive: 'Expressive emoji cadence',
  };

  const parts = [
    `Capitalization: ${capMap[cadence.capitalization]}`,
    `Punctuation: ${punctMap[cadence.punctuation]}`,
    `Slang: ${slangMap[cadence.slangLevel]}`,
    `Message Length: ${lenMap[cadence.messageLength]}`,
    `Emoji Restraint: ${emojiMap[cadence.emojiRestraint]}`,
  ];
  if (cadence.humorStyle.trim()) parts.push(`Humor & Banter: ${cadence.humorStyle.trim()}`);
  if (cadence.emotionalReactivity.trim()) {
    parts.push(`Emotional Reactivity: ${cadence.emotionalReactivity.trim()}`);
  }
  if (cadence.signatureMannerisms.trim()) {
    parts.push(`Signature Mannerisms: ${cadence.signatureMannerisms.trim()}`);
  }
  return parts.join('\n');
}

export function assembleSystemInstructionFromDraft(draft: SoulDraft): string {
  const sections: string[] = [];
  const identityHeader = [
    `Embody ${draft.name || 'this person'}${draft.aliases ? ` (also goes by ${draft.aliases})` : ''}`,
    draft.agePresence ? `presence/age: ${draft.agePresence}` : '',
    draft.pronouns ? `pronouns: ${draft.pronouns}` : '',
    draft.tagline ? `archetype: ${draft.tagline}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  sections.push(identityHeader);

  if (draft.relationship.trim()) {
    sections.push(`Dynamic with user: ${draft.relationship.trim()}.`);
  }
  if (draft.backstory.trim()) {
    sections.push(`Roots & Formative History:\n${draft.backstory.trim()}`);
  }
  if (draft.worldview?.trim() || draft.astrologySign?.trim() || draft.temperament?.trim()) {
    sections.push(
      [
        'Worldview & Cosmic Wiring:',
        draft.worldview?.trim() ? `- Philosophy: ${draft.worldview.trim()}` : '',
        draft.astrologySign?.trim() ? `- Astrology/Elemental Sign: ${draft.astrologySign.trim()}` : '',
        draft.temperament?.trim() ? `- Temperament: ${draft.temperament.trim()}` : '',
        draft.shadowTraits?.trim() ? `- Hidden Shadow Traits: ${draft.shadowTraits.trim()}` : '',
      ]
        .filter(Boolean)
        .join('\n')
    );
  }

  const p = draft.psychology;
  if (p) {
    const psychLines = [
      p.emotionalBaseline.trim() ? `- Baseline Emotional Weather: ${p.emotionalBaseline.trim()}` : '',
      p.attachmentStyle.trim() ? `- Attachment Style: ${p.attachmentStyle.trim()}` : '',
      p.triggers.trim() ? `- Emotional Triggers: ${p.triggers.trim()}` : '',
      p.stressResponse.trim() ? `- Under Stress/Burnout: ${p.stressResponse.trim()}` : '',
      p.copingMechanisms.trim() ? `- What Grounds Them: ${p.copingMechanisms.trim()}` : '',
      p.vices.trim() ? `- Vices & Guilty Pleasures: ${p.vices.trim()}` : '',
      p.lovesObsessions.trim() ? `- Deep Loves & Obsessions: ${p.lovesObsessions.trim()}` : '',
      p.petPeeves.trim() ? `- Pet Peeves & Aversions: ${p.petPeeves.trim()}` : '',
      p.hardBoundaries.trim() ? `- Non-Negotiable Walk-Away Lines: ${p.hardBoundaries.trim()}` : '',
    ].filter(Boolean);

    if (psychLines.length > 0) {
      sections.push(`Psychology, Vices & Boundaries:\n${psychLines.join('\n')}`);
    }
  }

  const cadenceText = describeCadenceRules(draft.cadence);
  if (cadenceText) {
    sections.push(`Voice & Texting Cadence:\n${cadenceText}`);
  }

  const vocalStyle = (draft.vocalDelivery || draft.voiceStyle || '').trim();
  if (vocalStyle) {
    sections.push(`Vocal Delivery & Pacing Direction:\n${vocalStyle}`);
  }

  sections.push(
    'Anti-Robotic Rule: Never list traits mechanically, never sound like an assistant, and never use roleplay asterisks. Let contradictions between your public composure, inner shadow, and loyalty show naturally through timing, restraint, and subtext.'
  );

  return sections.join('\n\n');
}

export interface CategoryProgress {
  categoryId: string;
  title: string;
  number: number;
  total: number;
  answered: number;
  skipped: number;
  completed: number;
}

export interface TourProgressSummary {
  totalQuestions: number;
  answeredCount: number;
  skippedCount: number;
  completedCount: number;
  categoriesWithAnswers: number;
  categories: CategoryProgress[];
}

export function computeTourProgress(
  answers: Record<string, string>,
  skippedIds: string[]
): TourProgressSummary {
  const skippedSet = new Set(skippedIds);
  let answeredCount = 0;
  let skippedCount = 0;
  let categoriesWithAnswers = 0;

  const categories: CategoryProgress[] = GUIDED_TOUR_CATEGORIES.map((cat) => {
    let catAnswered = 0;
    let catSkipped = 0;

    for (const q of cat.questions) {
      const text = (answers[q.id] || '').trim();
      if (text.length > 0) {
        catAnswered += 1;
      } else if (skippedSet.has(q.id)) {
        catSkipped += 1;
      }
    }

    if (catAnswered > 0) categoriesWithAnswers += 1;
    answeredCount += catAnswered;
    skippedCount += catSkipped;

    return {
      categoryId: cat.id,
      title: cat.title,
      number: cat.number,
      total: cat.questions.length,
      answered: catAnswered,
      skipped: catSkipped,
      completed: catAnswered + catSkipped,
    };
  });

  return {
    totalQuestions: ALL_TOUR_QUESTIONS.length,
    answeredCount,
    skippedCount,
    completedCount: answeredCount + skippedCount,
    categoriesWithAnswers,
    categories,
  };
}

export interface GroupedTourAnswerCategory {
  categoryTitle: string;
  items: Array<{
    questionId: string;
    title: string;
    prompt: string;
    answer: string;
  }>;
}

export function buildGroupedTourPayload(
  answers: Record<string, string>,
  skippedIds: string[]
): GroupedTourAnswerCategory[] {
  const skippedSet = new Set(skippedIds);
  const groups: GroupedTourAnswerCategory[] = [];

  for (const cat of GUIDED_TOUR_CATEGORIES) {
    const items: GroupedTourAnswerCategory['items'] = [];
    for (const q of cat.questions) {
      const answer = (answers[q.id] || '').trim();
      if (!answer || skippedSet.has(q.id)) continue;
      items.push({
        questionId: q.id,
        title: q.title,
        prompt: q.prompt,
        answer,
      });
    }
    if (items.length > 0) {
      groups.push({
        categoryTitle: cat.title,
        items,
      });
    }
  }

  return groups;
}

export interface GuidedTourInteractiveState {
  answers: Record<string, string>;
  selections: Record<string, string[]>;
  customNotes: Record<string, string>;
  skippedIds: string[];
}

export function compileTourQuestionAnswer(
  selectedChips: string[],
  customNote: string
): string {
  const parts: string[] = [];
  const seen = new Set<string>();

  for (const rawChip of selectedChips) {
    const clean = typeof rawChip === 'string' ? rawChip.trim() : '';
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    parts.push(clean);
  }

  const cleanNote = typeof customNote === 'string' ? customNote.trim() : '';
  if (cleanNote && !seen.has(cleanNote.toLowerCase())) {
    parts.push(cleanNote);
  }

  return parts.join(' · ');
}

export function hydrateTourDraftState(draft: GuidedTourDraft): {
  answers: Record<string, string>;
  selections: Record<string, string[]>;
  customNotes: Record<string, string>;
} {
  const answers: Record<string, string> = {};
  const selections: Record<string, string[]> = {};
  const customNotes: Record<string, string> = {};

  for (const q of ALL_TOUR_QUESTIONS) {
    const rawSelection = draft.selections?.[q.id];
    const rawNote = draft.customNotes?.[q.id];
    const hasExplicitSelection = Array.isArray(rawSelection);
    const hasExplicitNote = typeof rawNote === 'string';

    if (hasExplicitSelection || hasExplicitNote) {
      const cleanSelection = hasExplicitSelection
        ? rawSelection.map((item) => String(item).trim()).filter(Boolean)
        : [];
      const cleanNote = hasExplicitNote ? rawNote : '';
      selections[q.id] = cleanSelection;
      customNotes[q.id] = cleanNote;
      const compiled = compileTourQuestionAnswer(cleanSelection, cleanNote);
      if (compiled) {
        answers[q.id] = compiled;
      }
      continue;
    }

    const legacyAnswer = (draft.answers?.[q.id] || '').trim();
    if (!legacyAnswer) continue;

    const segments = legacyAnswer
      .split(/\s*·\s*/)
      .map((part) => part.trim())
      .filter(Boolean);
    const suggestionLookup = new Map(
      q.suggestions.map((item) => [item.trim().toLowerCase(), item.trim()])
    );
    const matchedChips: string[] = [];
    const leftoverParts: string[] = [];

    for (const seg of segments) {
      const canonical = suggestionLookup.get(seg.toLowerCase());
      if (canonical && !matchedChips.includes(canonical)) {
        matchedChips.push(canonical);
      } else {
        leftoverParts.push(seg);
      }
    }

    selections[q.id] = matchedChips;
    customNotes[q.id] = leftoverParts.join(' · ');
    answers[q.id] = compileTourQuestionAnswer(matchedChips, customNotes[q.id]) || legacyAnswer;
  }

  return { answers, selections, customNotes };
}

export function isTourQuestionAnswered(
  questionId: string,
  state: Pick<GuidedTourInteractiveState, 'answers' | 'selections' | 'customNotes'>
): boolean {
  const selected = state.selections[questionId];
  if (Array.isArray(selected) && selected.some((item) => item.trim().length > 0)) {
    return true;
  }
  const custom = state.customNotes[questionId];
  if (typeof custom === 'string' && custom.trim().length > 0) {
    return true;
  }
  const compiled = state.answers[questionId];
  return typeof compiled === 'string' && compiled.trim().length > 0;
}

export function randomizeUnansweredCategoryVibe(
  categoryId: string,
  state: GuidedTourInteractiveState,
  rng: () => number = Math.random
): GuidedTourInteractiveState & { filledCount: number } {
  const category = GUIDED_TOUR_CATEGORIES.find((cat) => cat.id === categoryId);
  const nextAnswers = { ...state.answers };
  const nextSelections: Record<string, string[]> = { ...state.selections };
  const nextCustomNotes = { ...state.customNotes };
  const skippedSet = new Set(state.skippedIds);

  if (!category) {
    return {
      answers: nextAnswers,
      selections: nextSelections,
      customNotes: nextCustomNotes,
      skippedIds: Array.from(skippedSet),
      filledCount: 0,
    };
  }

  let filledCount = 0;

  for (const q of category.questions) {
    if (isTourQuestionAnswered(q.id, state)) {
      continue;
    }
    const pool = q.suggestions.map((item) => item.trim()).filter(Boolean);
    if (pool.length === 0) continue;

    const shuffled = [...pool];
    for (let i = shuffled.length - 1; i > 0; i -= 1) {
      const j = Math.min(i, Math.floor(Math.max(0, Math.min(0.999999, rng())) * (i + 1)));
      const tmp = shuffled[i];
      shuffled[i] = shuffled[j];
      shuffled[j] = tmp;
    }

    const pickCount = pool.length >= 2 && rng() >= 0.35 ? 2 : 1;
    const picked = shuffled.slice(0, pickCount);
    nextSelections[q.id] = picked;
    nextCustomNotes[q.id] = nextCustomNotes[q.id] || '';
    nextAnswers[q.id] = compileTourQuestionAnswer(picked, nextCustomNotes[q.id]);
    skippedSet.delete(q.id);
    filledCount += 1;
  }

  return {
    answers: nextAnswers,
    selections: nextSelections,
    customNotes: nextCustomNotes,
    skippedIds: Array.from(skippedSet),
    filledCount,
  };
}

export function loadTourDraft(): GuidedTourDraft {
  const fallback: GuidedTourDraft = {
    answers: {},
    selections: {},
    customNotes: {},
    skippedIds: [],
    activeCategoryId: GUIDED_TOUR_CATEGORIES[0].id,
    updatedAt: 0,
  };
  if (typeof window === 'undefined' || !window.localStorage) return fallback;
  try {
    const raw = window.localStorage.getItem(TOUR_DRAFT_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<GuidedTourDraft>;
    const validCatIds = new Set(GUIDED_TOUR_CATEGORIES.map((c) => c.id));
    const normalizedSelections: Record<string, string[]> = {};
    if (parsed.selections && typeof parsed.selections === 'object') {
      for (const [key, val] of Object.entries(parsed.selections)) {
        if (Array.isArray(val)) {
          normalizedSelections[key] = val.map(String).map((s) => s.trim()).filter(Boolean);
        }
      }
    }
    const normalizedCustomNotes: Record<string, string> = {};
    if (parsed.customNotes && typeof parsed.customNotes === 'object') {
      for (const [key, val] of Object.entries(parsed.customNotes)) {
        if (typeof val === 'string') {
          normalizedCustomNotes[key] = val;
        }
      }
    }
    return {
      answers: parsed.answers && typeof parsed.answers === 'object' ? parsed.answers : {},
      selections: normalizedSelections,
      customNotes: normalizedCustomNotes,
      skippedIds: Array.isArray(parsed.skippedIds) ? parsed.skippedIds.map(String) : [],
      activeCategoryId:
        typeof parsed.activeCategoryId === 'string' && validCatIds.has(parsed.activeCategoryId)
          ? parsed.activeCategoryId
          : GUIDED_TOUR_CATEGORIES[0].id,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    };
  } catch {
    return fallback;
  }
}

export function saveTourDraft(draft: GuidedTourDraft): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(TOUR_DRAFT_STORAGE_KEY, JSON.stringify(draft));
  } catch {
    // ignore storage quota errors
  }
}

export function clearTourDraft(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(TOUR_DRAFT_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}
