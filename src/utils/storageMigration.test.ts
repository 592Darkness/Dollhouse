import test from 'node:test';
import assert from 'node:assert/strict';
import { migrateLegacyState } from './storageMigration';
import { INITIAL_SOUL_ENGINE_STATE } from '../data/emptyState';

test('migrateLegacyState preserves legacy Dollhouse dolls, threads, memories, diaries, groups and converts to Soul Engine schema', () => {
  const legacyPayload = {
    dolls: [
      {
        id: 'doll-1',
        name: 'Aria',
        tagline: 'Sound designer',
        pronouns: 'she/her',
        relationship: 'Close friend',
        category: 'Creative',
        backstory: 'Mixes indie records',
        mindMap: {
          currentMood: 'Focused',
          currentGoal: 'Finish mix',
          dynamicWithUser: 'Warm',
          lastUpdatedAt: 5000,
        },
        traits: [{ label: 'Honest', locked: true }],
        interests: ['Vinyl'],
      },
    ],
    activeDollId: 'doll-1',
    threads: {
      'doll-1': [
        {
          id: 'm1',
          role: 'doll',
          speakerDollId: 'doll-1',
          variants: ['hey how was rehearsal?'],
          activeVariantIndex: 0,
          createdAt: 5000,
        },
      ],
    },
    memories: [
      {
        id: 'mem1',
        dollId: 'doll-1',
        summary: 'Prefers decaf after 4pm',
        category: 'preference',
        tier: 'long',
        importance: 2,
        pinned: false,
        createdAt: 5000,
      },
    ],
    groups: [
      {
        id: 'g1',
        title: 'Studio',
        dollIds: ['doll-1'],
        focusDollId: 'doll-1',
        turnMode: 'auto',
        messages: [
          {
            id: 'gm1',
            role: 'doll',
            speakerDollId: 'doll-1',
            variants: ['ping'],
            activeVariantIndex: 0,
            createdAt: 5000,
          },
        ],
      },
    ],
    settings: {
      model: 'gemini-4-hydrogen',
      theme: 'dark',
    },
  };

  const migrated = migrateLegacyState(legacyPayload, INITIAL_SOUL_ENGINE_STATE, 9999);

  assert.equal(migrated.souls.length, 1);
  assert.equal(migrated.souls[0].id, 'doll-1');
  assert.equal(migrated.activeSoulId, 'doll-1');
  assert.equal(migrated.souls[0].mindMap.emotionalTrajectory, 'Focused');
  assert.deepEqual(migrated.souls[0].mindMap.activeGoals, ['Finish mix']);
  assert.equal(migrated.threads['doll-1'][0].role, 'soul');
  assert.equal(migrated.threads['doll-1'][0].speakerSoulId, 'doll-1');
  assert.equal(migrated.memories[0].soulId, 'doll-1');
  assert.deepEqual(migrated.groups[0].soulIds, ['doll-1']);
  assert.equal(migrated.groups[0].focusSoulId, 'doll-1');
  assert.equal(migrated.groups[0].messages[0].role, 'soul');
  assert.equal(migrated.settings.model, 'gemini-4-hydrogen');
});

test('migrateLegacyState keeps empty souls array without injecting fake characters', () => {
  const migrated = migrateLegacyState({ dolls: [], threads: {} }, INITIAL_SOUL_ENGINE_STATE, 9999);
  assert.equal(migrated.souls.length, 0);
  assert.equal(migrated.activeSoulId, '');
  assert.equal(migrated.settings.model, 'gemini-3.1-flash-lite');
  assert.equal(migrated.settings.autoSpeak, false);
});

test('migrateLegacyState preserves autoSpeak boolean when enabled in saved settings', () => {
  const migrated = migrateLegacyState(
    { souls: [], threads: {}, settings: { autoSpeak: true } },
    INITIAL_SOUL_ENGINE_STATE,
    9999
  );
  assert.equal(migrated.settings.autoSpeak, true);
});
