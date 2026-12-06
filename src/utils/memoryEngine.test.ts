import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGeminiContents,
  buildSoulSystemInstruction,
  buildTimeAwarenessContext,
  cosineSimilarity,
  extractUrls,
  inferExpressionFromText,
  isWithinQuietHours,
  matchJournalEntries,
  retrieveRelevantMemories,
} from './memoryEngine';
import {
  embedCardInPngBytes,
  exportSoulCard,
  extractPngCardJson,
  parseImportedCard,
} from './cardFormat';
import { INITIAL_SOUL_ENGINE_STATE } from '../data/emptyState';
import { SOUL_STARTER_TEMPLATES, buildSoulFromTemplate } from '../data/starterTemplates';
import type { JournalEntry, MemoryItem, Soul } from '../types/soul';

const sampleSoul: Soul = {
  ...buildSoulFromTemplate(SOUL_STARTER_TEMPLATES[0]),
  id: 'soul-aria',
  name: 'Aria Vance',
  traits: [
    { label: 'Observant', locked: true },
    { label: 'Wry warmth', locked: true },
    { label: 'Honest', locked: true },
  ],
  createdAt: 1000,
  updatedAt: 1000,
};

const sampleJournals: JournalEntry[] = [
  {
    id: 'jour-aria-1',
    soulId: 'soul-aria',
    title: 'Revox B77 Tape Deck',
    keywords: ['revox', 'tape deck'],
    content: 'Studio tape machine kept near the north window.',
    pinnedAlways: false,
    createdAt: 1000,
  },
];

const sampleMemories: MemoryItem[] = [
  {
    id: 'mem-aria-1',
    soulId: 'soul-aria',
    summary: 'Loves quiet late-night chats about design.',
    category: 'preference',
    tier: 'long',
    importance: 3,
    pinned: true,
    createdAt: 1000,
  },
  {
    id: 'mem-aria-2',
    soulId: 'soul-aria',
    summary: 'Drinks roasted barley tea before sleep.',
    category: 'preference',
    tier: 'medium',
    importance: 2,
    pinned: false,
    createdAt: 1001,
  },
];

const samplePersona = INITIAL_SOUL_ENGINE_STATE.personas[0];
const sampleSettings = INITIAL_SOUL_ENGINE_STATE.settings;

test('system instruction strictly enforces WhatsApp texting without roleplay asterisks and includes 6-layer Mind Map', () => {
  const prompt = buildSoulSystemInstruction({
    soul: sampleSoul,
    persona: samplePersona,
    settings: sampleSettings,
    activeJournals: [],
    relevantMemories: [],
    calendarEvents: [],
    oocDirective: 'Keep replies under 2 sentences.',
  });
  assert.ok(prompt.includes('NEVER use asterisks'));
  assert.ok(prompt.includes("Author's Note / Live OOC Direction"));
  assert.ok(prompt.includes('Keep replies under 2 sentences.'));
  assert.ok(prompt.includes('Locked Immutable Core Traits: Observant, Wry warmth, Honest'));
  assert.ok(prompt.includes('[6-Layer Evolving Mind Map]'));
});

test('matchJournalEntries triggers keyword and global entries for matching Soul', () => {
  const matched = matchJournalEntries(
    sampleJournals,
    'How is the Revox tape deck doing today?',
    sampleSoul.id
  );
  assert.equal(matched.length, 1);
  assert.equal(matched[0].id, 'jour-aria-1');
});

test('retrieveRelevantMemories ranks pinned and lexical matches first', () => {
  const ranked = retrieveRelevantMemories(
    sampleMemories,
    sampleSoul.id,
    'barley tea before sleep',
    undefined,
    3
  );
  assert.equal(ranked[0].id, 'mem-aria-1');
  assert.equal(ranked[1].id, 'mem-aria-2');
});

test('buildTimeAwarenessContext detects sleep window, gap, upcoming calendar events, and schedule conflicts', () => {
  const lateNight = new Date('2026-12-05T02:15:00');
  const ctx = buildTimeAwarenessContext({
    lastMessageAt: lateNight.getTime() - 3 * 3600000,
    sleepStart: '00:30',
    wakeTime: '08:30',
    calendarEvents: [
      {
        id: 'c1',
        soulId: 'soul-aria',
        title: 'Studio check-in',
        dateTimeISO: new Date('2026-12-05T02:30:00').toISOString(),
        notes: 'Bring notes',
      },
      {
        id: 'c2',
        soulId: 'soul-aria',
        title: 'Mastering call',
        dateTimeISO: new Date('2026-12-05T02:45:00').toISOString(),
        notes: '',
      },
    ],
    now: lateNight,
  });
  assert.equal(ctx.isSleepingWindow, true);
  assert.ok(ctx.summaryLine.includes('3 hours since last message'));
  assert.ok(ctx.upcomingEventsText.includes('Studio check-in'));
  assert.ok(ctx.conflicts.some((c) => c.includes('Studio check-in')));
  assert.ok(ctx.conflicts.some((c) => c.includes('overlap')));
});

test('isWithinQuietHours handles overnight spans accurately', () => {
  assert.equal(isWithinQuietHours('23:00', '07:30', new Date('2026-12-05T23:45:00')), true);
  assert.equal(isWithinQuietHours('23:00', '07:30', new Date('2026-12-05T14:00:00')), false);
});

test('extractUrls and inferExpressionFromText work cleanly', () => {
  assert.deepEqual(extractUrls('Check https://example.com/docs and http://test.org/a.'), [
    'https://example.com/docs',
    'http://test.org/a.',
  ]);
  assert.equal(inferExpressionFromText('haha no way that actually worked 😂'), 'amused');
  assert.equal(inferExpressionFromText('Wait seriously? How did that happen?'), 'curious');
});

test('cosineSimilarity and buildGeminiContents handle image + OOC exclusion', () => {
  assert.equal(Math.round(cosineSimilarity([1, 0], [1, 0]) * 100), 100);
  const contents = buildGeminiContents(
    [
      {
        id: '1',
        role: 'user',
        variants: ['[OOC: jump ahead]'],
        activeVariantIndex: 0,
        createdAt: 1,
        isOOC: true,
      },
      {
        id: '2',
        role: 'user',
        variants: ['Look at this photo'],
        activeVariantIndex: 0,
        imageUrl: 'data:image/png;base64,AAAA',
        createdAt: 2,
      },
    ],
    sampleSoul.id,
    { [sampleSoul.id]: sampleSoul },
    10
  );
  assert.equal(contents.length, 1);
  assert.equal(contents[0].parts.length, 2);
  assert.equal(contents[0].parts[0].inlineData?.mimeType, 'image/png');
});

test('exportSoulCard, PNG chara metadata embed/extract, and parseImportedCard round-trip', () => {
  const exported = exportSoulCard(sampleSoul, [], []);
  const imported = parseImportedCard(JSON.stringify(exported));
  assert.equal(imported.soul.name, 'Aria Vance');
  assert.equal(imported.soul.traits[0].locked, true);

  const minimalPng = new Uint8Array([
    137, 80, 78, 71, 13, 10, 26, 10,
    0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196, 137,
    0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
  ]);
  const withMeta = embedCardInPngBytes(minimalPng, exported);
  const extractedJson = extractPngCardJson(withMeta);
  const fromPng = parseImportedCard(extractedJson);
  assert.equal(fromPng.soul.name, 'Aria Vance');
  assert.equal(fromPng.soul.proactive.autoDiaryEnabled, true);
});
