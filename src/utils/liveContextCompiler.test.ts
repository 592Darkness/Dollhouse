import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SOUL_PERMISSIONS, type PersonalContextHubState } from '../types/soul.ts';
import type { WorkspaceContextSnapshot } from '../services/workspaceContextService.ts';
import { compileLiveSoulContext, parseActionProposalsFromReply } from './liveContextCompiler.ts';

const MOCK_WORKSPACE: WorkspaceContextSnapshot = {
  gmail: {
    lastSynced: 1700000000000,
    items: [
      {
        id: 'm1',
        threadId: 't1',
        from: 'Alex <alex@example.com>',
        subject: 'Launch Checklist',
        date: 'Mon',
        snippet: 'Can we ship by Friday?',
      },
    ],
  },
  calendar: {
    lastSynced: 1700000000000,
    items: [
      {
        id: 'c1',
        summary: 'Product Sync',
        start: '2099-12-08T16:00:00.000Z',
        end: '2099-12-08T17:00:00.000Z',
        location: 'Room 12',
      },
    ],
  },
  tasks: {
    lastSynced: 1700000000000,
    items: [
      {
        id: 'task-42',
        title: 'Finalize onboarding deck',
        status: 'needsAction',
        updated: '2099-12-07T00:00:00Z',
      },
    ],
  },
  drive: {
    lastSynced: 1700000000000,
    items: [
      {
        id: 'd1',
        name: 'Q4 Spec',
        mimeType: 'application/vnd.google-apps.document',
        modifiedTime: '2099-12-07T00:00:00Z',
        extractedText: 'Core release goals for Q4.',
      },
    ],
  },
  contacts: {
    lastSynced: 1700000000000,
    items: [{ resourceName: 'people/1', displayName: 'Jordan Lee', email: 'jordan@example.com' }],
  },
};

const PERSONAL_HUB: PersonalContextHubState = {
  icsCalendar: {
    url: 'https://example.com/cal.ics',
    label: 'School Feed',
    lastSynced: 1700000000000,
    cachedEvents: [
      { uid: 'i1', summary: 'Algorithms Lecture', start: '2099-12-09T14:00:00.000Z', end: '2099-12-09T15:00:00.000Z' },
    ],
  },
  github: {
    username: 'octocat',
    lastSynced: 1700000000000,
    cachedData: {
      repos: [{ name: 'soul-engine', language: 'TypeScript', pushed_at: '2099-12-07T00:00:00Z', html_url: 'https://github.com/octocat/soul-engine' }],
      recentEvents: [{ type: 'PushEvent', repo: 'octocat/soul-engine', created_at: '2099-12-07T00:00:00Z' }],
    },
  },
  localNotes: [
    { id: 'n1', name: 'ideas.md', content: 'Remember to water plants.', sizeBytes: 25, lastModified: 1700000000000 },
  ],
  customWebhook: {
    url: 'https://api.example.com/status',
    lastSynced: 1700000000000,
    cachedData: '{"focus":"deep work"}',
  },
};

test('compileLiveSoulContext strictly respects per-Soul permissions', () => {
  const result = compileLiveSoulContext({
    soul: {
      id: 's1',
      name: 'Aria',
      permissions: {
        ...DEFAULT_SOUL_PERMISSIONS,
        gmail: 'off',
        calendar: 'read',
        tasks: 'propose_actions',
        drive: 'read',
        contacts: 'off',
        icsCalendar: 'read',
        github: 'read',
        localNotes: 'read',
        customWebhook: 'off',
      },
    },
    workspace: MOCK_WORKSPACE,
    personalContext: PERSONAL_HUB,
    selectedDriveIds: ['d1'],
  });

  assert.match(result.promptBlock, /\[LIVE_USER_CONTEXT\]/);
  assert.ok(!result.promptBlock.includes('Launch Checklist'), 'Gmail must not be leaked when off');
  assert.ok(!result.promptBlock.includes('Jordan Lee'), 'Contacts must not be leaked when off');
  assert.ok(!result.promptBlock.includes('deep work'), 'Webhook must not be leaked when off');
  assert.ok(result.promptBlock.includes('Product Sync'));
  assert.ok(result.promptBlock.includes('Finalize onboarding deck'));
  assert.ok(result.promptBlock.includes('Core release goals for Q4.'));
  assert.ok(result.promptBlock.includes('Algorithms Lecture'));
  assert.ok(result.promptBlock.includes('soul-engine'));
  assert.ok(result.promptBlock.includes('Remember to water plants.'));
  assert.ok(result.promptBlock.includes('create_task'));
  assert.ok(!result.promptBlock.includes('create_email_draft'));
});

test('parseActionProposalsFromReply extracts valid permitted actions and strips raw tags', () => {
  const raw = [
    'got it! adding that task for you right now',
    '[[PROPOSED_ACTION {"actionId":"a1","type":"create_task","title":"Submit tax form","due":"2099-12-10T17:00:00Z"}]]',
    '[[PROPOSED_ACTION {"actionId":"a2","type":"send_email","to":"x@example.com","subject":"Hi","body":"Test"}]]',
  ].join('\n');

  const { cleanText, proposals } = parseActionProposalsFromReply(raw, {
    ...DEFAULT_SOUL_PERMISSIONS,
    tasks: 'propose_actions',
    gmail: 'read', // read only -> send_email must be rejected!
  });

  assert.equal(cleanText, 'got it! adding that task for you right now');
  assert.equal(proposals.length, 1);
  assert.equal(proposals[0].payload.type, 'create_task');
  assert.equal(proposals[0].payload.title, 'Submit tax form');
  assert.equal(proposals[0].status, 'pending');
});
