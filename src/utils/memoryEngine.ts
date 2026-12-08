import type {
  AppSettings,
  CalendarEvent,
  ChatMessage,
  ExpressionState,
  JournalEntry,
  MemoryItem,
  Soul,
  UserPersona,
} from '../types/soul';
import { formatMindMapPromptBlock } from './mindMapEngine';
import { describeCadenceRules } from './cadenceRules';
import {
  buildVoiceNotePromptDirective,
  normalizeVoiceNoteFrequency,
} from './voiceNoteTriggers';

export function getActiveMessageText(message: ChatMessage): string {
  if (!message.variants.length) return '';
  const idx = Math.max(0, Math.min(message.activeVariantIndex, message.variants.length - 1));
  return message.variants[idx] ?? '';
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

function tokenize(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s'-]/g, ' ')
      .split(/\s+/)
      .filter((token) => token.length >= 3)
  );
}

export function lexicalOverlapScore(query: string, target: string): number {
  const qTokens = tokenize(query);
  if (qTokens.size === 0) return 0;
  const tTokens = tokenize(target);
  if (tTokens.size === 0) return 0;
  let hits = 0;
  for (const token of qTokens) {
    if (tTokens.has(token)) hits += 1;
  }
  return hits / Math.sqrt(qTokens.size * tTokens.size);
}

export function extractUrls(text: string): string[] {
  const matches = text.match(/https?:\/\/[^\s)>\]"']+/gi);
  return matches ? Array.from(new Set(matches)) : [];
}

/**
 * Computes real-time awareness: time gap since last message, sleep/wake window,
 * time of day, and upcoming shared calendar events.
 */
export function buildTimeAwarenessContext(params: {
  lastMessageAt?: number;
  sleepStart: string;
  wakeTime: string;
  calendarEvents: CalendarEvent[];
  now?: Date;
}): {
  summaryLine: string;
  isSleepingWindow: boolean;
  upcomingEventsText: string;
  conflicts: string[];
} {
  const now = params.now ?? new Date();
  const hour = now.getHours();
  const mins = now.getMinutes();
  const currentMinutes = hour * 60 + mins;

  const parseHHMM = (val: string, fallback: number): number => {
    const [h, m] = (val || '').split(':').map(Number);
    return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : fallback;
  };

  const sleepM = parseHHMM(params.sleepStart, 23 * 60 + 30);
  const wakeM = parseHHMM(params.wakeTime, 7 * 60 + 30);
  const isSleepingWindow =
    sleepM > wakeM
      ? currentMinutes >= sleepM || currentMinutes < wakeM
      : currentMinutes >= sleepM && currentMinutes < wakeM;

  const timeOfDay =
    hour < 5
      ? 'late night'
      : hour < 12
        ? 'morning'
        : hour < 17
          ? 'afternoon'
          : hour < 21
            ? 'evening'
            : 'night';

  let gapLabel = 'Start of conversation';
  if (params.lastMessageAt) {
    const diffMs = Math.max(0, now.getTime() - params.lastMessageAt);
    const diffMin = Math.floor(diffMs / 60000);
    if (diffMin < 2) gapLabel = 'Active back-and-forth right now';
    else if (diffMin < 60) gapLabel = `${diffMin} minutes since last message`;
    else if (diffMin < 1440) gapLabel = `${Math.floor(diffMin / 60)} hours since last message`;
    else gapLabel = `${Math.floor(diffMin / 1440)} days since last message`;
  }

  const upcoming = params.calendarEvents
    .filter((ev) => {
      const t = new Date(ev.dateTimeISO).getTime();
      return !Number.isNaN(t) && t >= now.getTime() - 3600000 && t <= now.getTime() + 48 * 3600000;
    })
    .sort((a, b) => new Date(a.dateTimeISO).getTime() - new Date(b.dateTimeISO).getTime())
    .slice(0, 6);

  const conflicts: string[] = [];
  for (let i = 0; i < upcoming.length; i++) {
    const tA = new Date(upcoming[i].dateTimeISO).getTime();
    if (tA >= now.getTime() - 1800000 && tA <= now.getTime() + 4 * 3600000) {
      const minsAway = Math.round((tA - now.getTime()) / 60000);
      if (minsAway <= 30 && minsAway >= -30) {
        conflicts.push(`Busy right now: "${upcoming[i].title}"`);
      } else if (minsAway > 30) {
        conflicts.push(`Coming up in ~${Math.round(minsAway / 60)}h: "${upcoming[i].title}"`);
      }
    }
    if (i + 1 < upcoming.length) {
      const tB = new Date(upcoming[i + 1].dateTimeISO).getTime();
      if (Math.abs(tB - tA) < 45 * 60000) {
        conflicts.push(
          `Schedule overlap between "${upcoming[i].title}" and "${upcoming[i + 1].title}"`
        );
      }
    }
  }

  const upcomingEventsText = upcoming.length
    ? upcoming
        .map(
          (ev) =>
            `- ${new Date(ev.dateTimeISO).toLocaleString([], {
              weekday: 'short',
              hour: '2-digit',
              minute: '2-digit',
            })}: ${ev.title}${ev.notes ? ` (${ev.notes})` : ''}`
        )
        .join('\n')
    : 'No upcoming scheduled events in the next 48 hours.';

  return {
    summaryLine: `Local time: ${now.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    })} (${timeOfDay}) · Gap: ${gapLabel}${
      isSleepingWindow ? ' · Note: Normally your sleep window, so mention being up late or sleepy if natural.' : ''
    }${conflicts.length ? ` · Schedule heads-up: ${conflicts[0]}` : ''}`,
    isSleepingWindow,
    upcomingEventsText,
    conflicts,
  };
}

export function isWithinQuietHours(quietStart: string, quietEnd: string, now = new Date()): boolean {
  const parseHHMM = (val: string, fallback: number): number => {
    const [h, m] = (val || '').split(':').map(Number);
    return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : fallback;
  };
  const current = now.getHours() * 60 + now.getMinutes();
  const start = parseHHMM(quietStart, 23 * 60);
  const end = parseHHMM(quietEnd, 7 * 60);
  return start > end ? current >= start || current < end : current >= start && current < end;
}

/**
 * Matches Keyword-Triggered Journals & Global Lorebook entries.
 * Preserves ALL pinned entries plus up to maxEntries (default 6) top triggered non-pinned entries.
 */
export function matchJournalEntries(
  journals: JournalEntry[],
  recentText: string,
  soulId: string,
  maxEntries = 6
): JournalEntry[] {
  const haystack = recentText.toLowerCase();
  const eligible = journals.filter((entry) => entry.soulId === soulId || entry.soulId === 'global');

  const pinned: JournalEntry[] = [];
  const triggered: { entry: JournalEntry; hits: number }[] = [];

  for (const entry of eligible) {
    if (entry.pinnedAlways) {
      pinned.push(entry);
      continue;
    }
    let hits = 0;
    for (const kw of entry.keywords) {
      const clean = kw.trim().toLowerCase();
      if (!clean) continue;
      if (haystack.includes(clean)) {
        hits += 1;
      }
    }
    if (hits > 0) {
      triggered.push({ entry, hits });
    }
  }

  triggered.sort((a, b) => b.hits - a.hits || b.entry.createdAt - a.entry.createdAt);
  const nonPinnedCap = Math.max(0, maxEntries);
  return [...pinned, ...triggered.slice(0, nonPinnedCap).map((item) => item.entry)];
}

/**
 * Retrieves Multi-Tier Memory across Medium-Term summaries, Long-Term facts, and Cascaded Memory.
 * Preserves ALL pinned memories plus up to limit (default 6) top scored non-pinned memories.
 */
export function retrieveRelevantMemories(
  memories: MemoryItem[],
  soulId: string,
  queryText: string,
  queryEmbedding?: number[],
  limit = 6
): MemoryItem[] {
  const soulMemories = memories.filter((m) => m.soulId === soulId);
  if (soulMemories.length === 0) return [];

  const scoreMemory = (memory: MemoryItem) => {
    const semantic =
      queryEmbedding && memory.embedding && memory.embedding.length === queryEmbedding.length
        ? Math.max(0, cosineSimilarity(queryEmbedding, memory.embedding))
        : 0;
    const lexical = lexicalOverlapScore(queryText, memory.summary);
    const tierWeight = memory.tier === 'cascaded' ? 0.35 : memory.tier === 'long' ? 0.2 : 0.1;
    const importanceBoost = memory.importance * 0.14;
    const pinnedBoost = memory.pinned ? 1.5 : 0;
    const score = semantic * 1.4 + lexical * 0.9 + importanceBoost + tierWeight + pinnedBoost;
    return { memory, score };
  };

  const pinned = soulMemories
    .filter((m) => m.pinned)
    .map(scoreMemory)
    .sort((a, b) => b.score - a.score || b.memory.createdAt - a.memory.createdAt);

  const nonPinned = soulMemories
    .filter((m) => !m.pinned)
    .map(scoreMemory)
    .sort((a, b) => b.score - a.score || b.memory.createdAt - a.memory.createdAt)
    .slice(0, Math.max(0, limit));

  return [...pinned, ...nonPinned].map((item) => item.memory);
}

export function inferExpressionFromText(text: string): ExpressionState {
  const lower = text.toLowerCase();
  if (/haha|lol|lmao|😂|😄|funny|kidding|joking/.test(lower)) return 'amused';
  if (/love|miss you|proud|hug|glad|sweet|❤️|thank/.test(lower)) return 'caring';
  if (/\?|wait what|really\?|how come|curious|wonder/.test(lower)) return 'curious';
  if (/whoa|no way|seriously!|omg|shocked|😮/.test(lower)) return 'surprised';
  if (/hmm|honestly|thinking|maybe|remember|reflect/.test(lower)) return 'thoughtful';
  if (/awesome|nice!|great|yes!|happy|excited|😊/.test(lower)) return 'happy';
  return 'neutral';
}

export function buildSoulSystemInstruction(params: {
  soul: Soul;
  persona: UserPersona;
  settings: AppSettings;
  activeJournals: JournalEntry[];
  relevantMemories: MemoryItem[];
  calendarEvents: CalendarEvent[];
  lastMessageAt?: number;
  oocDirective?: string;
  liveContextBlock?: string;
  explicitVoiceNoteRequest?: boolean;
  groupContext?: {
    roomTitle: string;
    roomBackstory: string;
    roomDirective: string;
    roomScenario: string;
    otherSouls: Soul[];
  };
}): string {
  const {
    soul,
    persona,
    activeJournals,
    relevantMemories,
    calendarEvents,
    lastMessageAt,
    oocDirective,
    liveContextBlock,
    groupContext,
  } = params;
  const userName = persona.name.trim() || 'You';
  const timeInfo = buildTimeAwarenessContext({
    lastMessageAt,
    sleepStart: soul.proactive.sleepStart,
    wakeTime: soul.proactive.wakeTime,
    calendarEvents,
  });

  const lockedTraits = soul.traits.filter((t) => t.locked).map((t) => t.label);
  const flexibleTraits = soul.traits.filter((t) => !t.locked).map((t) => t.label);

  const lines: string[] = [];

  if (soul.systemPromptOverride.trim()) {
    lines.push(soul.systemPromptOverride.trim());
  }

  lines.push(
    `You are ${soul.name}${soul.aliases ? ` (aliases: ${soul.aliases})` : ''} (${soul.pronouns || 'they/them'}${soul.agePresence ? `, ${soul.agePresence}` : ''}), ${soul.tagline || 'a close friend'}.`,
    `Relationship to ${userName}: ${soul.relationship || 'Close friend'}.`,
    'CRITICAL TEXTING RULE: You are texting in a real chat app like WhatsApp or iMessage.',
    'NEVER use asterisks (*actions*), stage directions, physical narration, or third-person roleplay prose.',
    'Write direct, authentic text messages the way a real human texts on their phone—natural cadence, occasional contractions, natural brevity or detail depending on the topic.',
    'Never refer to yourself as an AI or language model.'
  );

  if (soul.backstory.trim()) {
    lines.push(`\n[Backstory]\n${soul.backstory.trim()}`);
  }

  const rootsLines = [
    soul.worldview?.trim() ? `Worldview / Philosophy: ${soul.worldview.trim()}` : '',
    soul.astrologySign?.trim() ? `Astrological Blueprint: ${soul.astrologySign.trim()}` : '',
    soul.temperament?.trim() ? `Temperament: ${soul.temperament.trim()}` : '',
    soul.shadowTraits?.trim() ? `Hidden Shadow Traits: ${soul.shadowTraits.trim()}` : '',
  ].filter(Boolean);
  if (rootsLines.length > 0) {
    lines.push(`\n[Worldview & Cosmic Wiring]\n${rootsLines.join('\n')}`);
  }

  if (lockedTraits.length > 0 || flexibleTraits.length > 0) {
    lines.push(
      `\n[Core Personality]\nLocked Immutable Core Traits: ${lockedTraits.join(', ') || 'None'}\nAdaptive Traits: ${flexibleTraits.join(', ') || 'Balanced'}\nInterests: ${soul.interests.join(', ') || 'Daily life'}`
    );
  }

  if (soul.psychology) {
    const p = soul.psychology;
    const psychParts = [
      p.emotionalBaseline?.trim() ? `Emotional Baseline: ${p.emotionalBaseline.trim()}` : '',
      p.attachmentStyle?.trim() ? `Attachment Style: ${p.attachmentStyle.trim()}` : '',
      p.triggers?.trim() ? `Triggers: ${p.triggers.trim()}` : '',
      p.stressResponse?.trim() ? `Under Stress: ${p.stressResponse.trim()}` : '',
      p.copingMechanisms?.trim() ? `Grounding / Coping: ${p.copingMechanisms.trim()}` : '',
      p.vices?.trim() ? `Vices & Cravings: ${p.vices.trim()}` : '',
      p.lovesObsessions?.trim() ? `Deep Loves & Obsessions: ${p.lovesObsessions.trim()}` : '',
      p.petPeeves?.trim() ? `Pet Peeves: ${p.petPeeves.trim()}` : '',
      p.hardBoundaries?.trim() ? `Hard Boundaries: ${p.hardBoundaries.trim()}` : '',
    ].filter(Boolean);
    if (psychParts.length > 0) {
      lines.push(`\n[Psychology, Vices & Boundaries]\n${psychParts.join('\n')}`);
    }
  }

  if (soul.cadence) {
    const cadenceRules = describeCadenceRules(soul.cadence);
    if (cadenceRules) {
      lines.push(`\n[Texting Cadence Rules]\n${cadenceRules}`);
    }
  }

  if (soul.keyMemories.trim()) {
    lines.push(`\n[Key Core Memories]\n${soul.keyMemories.trim()}`);
  }

  if (soul.learnedContext.trim() || soul.sharedNotes.trim()) {
    lines.push(
      `\n[Learned Context & Shared Notes]\nLearned Context: ${soul.learnedContext.trim() || 'None yet'}\nShared Notes: ${soul.sharedNotes.trim() || 'None'}`
    );
  }

  const mindMapBlock = formatMindMapPromptBlock(soul.mindMap);
  if (mindMapBlock) {
    lines.push(mindMapBlock);
  }

  const cappedMemories = [
    ...relevantMemories.filter((m) => m.pinned),
    ...relevantMemories.filter((m) => !m.pinned).slice(0, 6),
  ];

  const cascaded = cappedMemories.filter((m) => m.tier === 'cascaded');
  const longTerm = cappedMemories.filter((m) => m.tier === 'long');
  const mediumTerm = cappedMemories.filter((m) => m.tier === 'medium');

  if (cascaded.length > 0) {
    lines.push(`\n[Cascaded Life Summary]\n${cascaded.map((m) => `- ${m.summary}`).join('\n')}`);
  }
  if (longTerm.length > 0) {
    lines.push(`\n[Long-Term Memories]\n${longTerm.map((m) => `- (${m.category}) ${m.summary}`).join('\n')}`);
  }
  if (mediumTerm.length > 0) {
    lines.push(`\n[Medium-Term Recent Context]\n${mediumTerm.map((m) => `- ${m.summary}`).join('\n')}`);
  }

  const cappedJournals = [
    ...activeJournals.filter((j) => j.pinnedAlways),
    ...activeJournals.filter((j) => !j.pinnedAlways).slice(0, 6),
  ];

  if (cappedJournals.length > 0) {
    lines.push(
      `\n[Triggered Journals & Lore]\n${cappedJournals.map((j) => `- ${j.title}: ${j.content}`).join('\n')}`
    );
  }

  lines.push(`\n[Time & Shared Calendar Awareness]\n${timeInfo.summaryLine}\n${timeInfo.upcomingEventsText}`);

  lines.push(
    `\n[Talking With: ${userName} (${persona.pronouns || 'they/them'})]\n${persona.bio.trim() || 'No extra user bio.'}`
  );

  if (groupContext) {
    lines.push(
      `\n[Group Chat: ${groupContext.roomTitle}]\nGroup Backstory: ${groupContext.roomBackstory || 'Shared friend group'}\nScene: ${groupContext.roomScenario || 'Group text thread'}\nGroup Directive: ${groupContext.roomDirective || 'Keep banter natural'}\nOther Souls in chat: ${groupContext.otherSouls.map((s) => `${s.name} (${s.tagline})`).join(', ') || 'None'}\nText ONLY as ${soul.name}. Do not speak for others.`
    );
  }

  if (liveContextBlock?.trim()) {
    lines.push(`\n${liveContextBlock.trim()}`);
  }

  if (soul.responseDirective.trim()) {
    lines.push(`\n[Response Directive]\n${soul.responseDirective.trim()}`);
  }

  if (soul.authorsNote.trim() || oocDirective?.trim()) {
    lines.push(
      `\n[Author's Note / Live OOC Direction — High Priority]\n${[soul.authorsNote.trim(), oocDirective?.trim()].filter(Boolean).join('\n')}`
    );
  }

  if (soul.exampleMessage.trim()) {
    lines.push(`\n[Example Texting Cadence]\n${soul.exampleMessage.trim()}`);
  }

  const voiceNoteDirective = buildVoiceNotePromptDirective({
    allowVoiceNotes: Boolean(soul.proactive.allowVoiceNotes),
    frequency: normalizeVoiceNoteFrequency(soul.proactive.voiceNoteFrequency, 'occasional'),
    explicitRequest: Boolean(params.explicitVoiceNoteRequest),
    isGroupChat: Boolean(groupContext),
  });
  if (voiceNoteDirective) {
    lines.push(`\n${voiceNoteDirective}`);
  }

  return lines.join('\n').replace(/\{\{user\}\}/gi, userName).replace(/\{\{char\}\}/gi, soul.name);
}

/**
 * Formats chat history into alternating Gemini turns, preserving multimodal image parts if present.
 */
export function buildGeminiContents(
  messages: ChatMessage[],
  soulId: string,
  soulsById: Record<string, Soul>,
  windowSize: number
): Array<{
  role: 'user' | 'model';
  parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }>;
}> {
  const sliced = messages.slice(-Math.max(2, windowSize));
  const turns: Array<{
    role: 'user' | 'model';
    parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }>;
  }> = [];

  for (const msg of sliced) {
    if (msg.isOOC) continue;
    const text = getActiveMessageText(msg).trim();
    const hasInlineImg = Boolean(msg.imageUrl && msg.imageUrl.startsWith('data:'));
    if (!text && !hasInlineImg) continue;

    const isTargetSoul = msg.role === 'soul' && (!msg.speakerSoulId || msg.speakerSoulId === soulId);
    const geminiRole: 'user' | 'model' = isTargetSoul ? 'model' : 'user';
    const formattedText =
      msg.role === 'soul' && msg.speakerSoulId && msg.speakerSoulId !== soulId
        ? `[${soulsById[msg.speakerSoulId]?.name ?? 'Friend'}]: ${text}`
        : text;

    const parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> = [];
    if (hasInlineImg && msg.imageUrl) {
      const match = msg.imageUrl.match(/^data:([^;]+);base64,(.+)$/);
      if (match) {
        parts.push({ inlineData: { mimeType: match[1], data: match[2] } });
      }
    }
    if (formattedText) {
      parts.push({ text: formattedText });
    }

    const prev = turns[turns.length - 1];
    if (prev && prev.role === geminiRole) {
      prev.parts.push(...parts);
    } else {
      turns.push({ role: geminiRole, parts });
    }
  }

  if (turns.length > 0 && turns[0].role === 'model') {
    turns.unshift({ role: 'user', parts: [{ text: 'Hey' }] });
  }

  return turns;
}

export function estimateContextTokens(text: string): number {
  return Math.ceil(text.length / 4);
}
