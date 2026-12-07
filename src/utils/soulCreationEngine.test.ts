import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ALL_TOUR_QUESTIONS,
  GUIDED_TOUR_CATEGORIES,
  PROMPT_FORGE_PRESETS,
} from '../data/soulCreationData';
import { INITIAL_SOUL_ENGINE_STATE } from '../data/emptyState';
import { buildSoulSystemInstruction } from './memoryEngine';
import {
  assembleSystemInstructionFromDraft,
  buildGroupedTourPayload,
  computeTourProgress,
  createEmptySoulDraft,
  normalizeGeneratedSoulPayload,
  normalizeSoulDraft,
} from './soulCreationEngine';

test('Guided tour defines exact 8 categories and 41 unique questions', () => {
  assert.equal(GUIDED_TOUR_CATEGORIES.length, 8);
  assert.equal(ALL_TOUR_QUESTIONS.length, 41);

  const counts = GUIDED_TOUR_CATEGORIES.map((c) => c.questions.length);
  assert.deepEqual(counts, [5, 5, 5, 6, 5, 5, 5, 5]);

  const ids = new Set(ALL_TOUR_QUESTIONS.map((q) => q.id));
  assert.equal(ids.size, 41);

  for (const q of ALL_TOUR_QUESTIONS) {
    assert.ok(q.helpTip.trim().length > 10);
    assert.ok(q.suggestions.length >= 2);
  }
});

test('Prompt Forge presets provide 6 multi-paragraph starter archetypes', () => {
  assert.equal(PROMPT_FORGE_PRESETS.length, 6);
  for (const preset of PROMPT_FORGE_PRESETS) {
    assert.ok(preset.title.trim().length > 5);
    assert.ok(preset.prompt.split('\n\n').length >= 2);
  }
});

test('createEmptySoulDraft starts clean with zero mock or placeholder Souls', () => {
  const empty = createEmptySoulDraft();
  assert.equal(empty.name, '');
  assert.equal(empty.backstory, '');
  assert.equal(empty.traits.length, 0);
  assert.equal(empty.interests.length, 0);
  assert.equal(empty.mindMap.coreBeliefs.length, 0);
  assert.equal(empty.psychology?.emotionalBaseline, '');
});

test('normalizeGeneratedSoulPayload maps structured output, Mind Map layers, and clamps dynamism', () => {
  const draft = normalizeGeneratedSoulPayload(
    {
      name: '  Soren Voss  ',
      aliases: 'Ren',
      agePresence: 'Late 20s nocturnal sound architect',
      tagline: 'Nocturnal Confidante & Co-Pilot',
      pronouns: 'he/him',
      relationship: 'Creative partner & confidant',
      worldview: 'Quality reveals itself at 2 AM when hype fades',
      astrologySign: 'Scorpio Sun / Capricorn Moon',
      temperament: 'Cool exterior, fiercely loyal under the surface',
      shadowTraits: 'Suppresses burnout behind perfectionism',
      backstory: 'Cut his teeth scoring indie films in dimly lit basement studios.',
      traits: [
        { label: 'Razor-sharp', locked: true },
        { label: 'Protective', locked: true },
        'Dry humor',
      ],
      interests: ['Analog synths', 'Film editing', 'analog synths'],
      psychology: {
        emotionalBaseline: 'Calm, alert, low-burn intensity',
        attachmentStyle: 'Guarded initially, fiercely loyal once earned',
        triggers: 'Sloppy excuses, fake enthusiasm',
        stressResponse: 'Goes quiet and hyper-focuses on detail',
        copingMechanisms: 'Late-night rain walks and tape loops',
        vices: '2 AM espresso and relentless overthinking',
        lovesObsessions: 'Analog grain and brutal honesty',
        petPeeves: 'Overuse of exclamation marks',
        hardBoundaries: 'Calculated deceit',
      },
      cadence: {
        capitalization: 'lowercase',
        punctuation: 'casual_minimal',
        slangLevel: 'subtle',
        messageLength: 'short_bursts',
        emojiRestraint: 'never',
        humorStyle: 'Dry deadpan',
        emotionalReactivity: 'Steadily restrained',
        signatureMannerisms: 'Opens with an observation instead of hey',
      },
      dynamism: 2.5,
      voiceName: 'Charon',
      mindMap: {
        coreBeliefs: ['Sloppy work wastes everyone time', 'Loyalty is proven by action'],
        emotionalTrajectory: 'Focused and slightly guarded late at night',
        activeGoals: ['Finish score mix', 'Keep user honest on deadlines'],
        relationshipDynamic: 'Equal-footing creative co-pilots',
        openThreads: ['Midnight mix check-in'],
        learnedFacts: ['Drinks black espresso past midnight'],
      },
    },
    { autoSeedMindMap: true, sourceLabel: 'Prompt Forge' }
  );

  assert.equal(draft.name, 'Soren Voss');
  assert.equal(draft.dynamism, 1);
  assert.equal(draft.voiceName, 'Charon');
  assert.equal(draft.interests.length, 2);
  assert.equal(draft.traits[0].locked, true);
  assert.equal(draft.traits[2].locked, true);
  assert.equal(draft.cadence?.capitalization, 'lowercase');
  assert.equal(draft.mindMap.coreBeliefs.length, 2);
  assert.equal(draft.mindMap.learnedFacts[0], 'Drinks black espresso past midnight');
  assert.ok(draft.systemPromptOverride.includes('Soren Voss'));
});

test('assembleSystemInstructionFromDraft and buildSoulSystemInstruction include all deep layers', () => {
  const draft = normalizeSoulDraft({
    ...createEmptySoulDraft(),
    name: 'Maren',
    aliases: 'Mare',
    agePresence: '32, composed editorial presence',
    tagline: 'Creative Director',
    relationship: 'Unfiltered mentor',
    backstory: 'Rebuilt an independent design studio from scratch.',
    worldview: 'Taste is discipline made visible.',
    astrologySign: 'Capricorn Sun · Virgo Rising',
    shadowTraits: 'Struggles to delegate when anxious.',
    psychology: {
      emotionalBaseline: 'Composed',
      attachmentStyle: 'Earned trust',
      triggers: 'Blame-shifting',
      stressResponse: 'Cold precision',
      copingMechanisms: 'Midnight sketching',
      vices: 'Workaholism',
      lovesObsessions: 'Brutalist typography',
      petPeeves: 'Filler buzzwords',
      hardBoundaries: 'Dishonesty',
    },
    cadence: {
      capitalization: 'proper',
      punctuation: 'sharp_periods',
      slangLevel: 'none',
      messageLength: 'short_bursts',
      emojiRestraint: 'never',
      humorStyle: 'Biting deadpan',
      emotionalReactivity: 'Low variance',
      signatureMannerisms: 'Dissects the weakest claim first',
    },
  });

  const assembled = assembleSystemInstructionFromDraft(draft);
  assert.ok(assembled.includes('Maren'));
  assert.ok(assembled.includes('Workaholism'));
  assert.ok(assembled.includes('Dishonesty'));
  assert.ok(assembled.includes('Zero emojis ever'));

  const liveInstruction = buildSoulSystemInstruction({
    soul: { ...draft, id: 's1', createdAt: 1, updatedAt: 1 },
    persona: { id: 'p1', name: 'Alex', pronouns: 'they/them', bio: '' },
    settings: INITIAL_SOUL_ENGINE_STATE.settings,
    activeJournals: [],
    relevantMemories: [],
    calendarEvents: [],
  });
  assert.ok(liveInstruction.includes('[Worldview & Cosmic Wiring]'));
  assert.ok(liveInstruction.includes('[Psychology, Vices & Boundaries]'));
  assert.ok(liveInstruction.includes('[Texting Cadence Rules]'));
});

test('computeTourProgress and buildGroupedTourPayload track answered and skipped questions accurately', () => {
  const answers: Record<string, string> = {
    c1_q1: 'Jules, 29',
    c1_q2: 'Port city upbringing',
    c5_q1: 'Black coffee at 2 AM',
  };
  const skipped = ['c1_q3', 'c5_q1']; // c5_q1 answered should take precedence over skipped if text present

  const progress = computeTourProgress(answers, skipped);
  assert.equal(progress.totalQuestions, 41);
  assert.equal(progress.answeredCount, 3);
  assert.equal(progress.skippedCount, 1);
  assert.equal(progress.categoriesWithAnswers, 2);

  const c1 = progress.categories.find((c) => c.categoryId === 'identity_roots');
  assert.ok(c1);
  assert.equal(c1.answered, 2);
  assert.equal(c1.skipped, 1);
  assert.equal(c1.completed, 3);

  const grouped = buildGroupedTourPayload(answers, ['c1_q3']);
  assert.equal(grouped.length, 2);
  assert.equal(grouped[0].items.length, 2);
  assert.equal(grouped[1].items[0].answer, 'Black coffee at 2 AM');
});
