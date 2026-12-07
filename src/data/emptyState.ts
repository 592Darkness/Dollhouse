import type { SoulEngineState } from '../types/soul';

export const INITIAL_SOUL_ENGINE_STATE: SoulEngineState = {
  souls: [],
  activeSoulId: '',
  threads: {},
  branches: [],
  memories: [],
  diaries: [],
  journals: [],
  calendarEvents: [],
  groups: [],
  activeGroupId: null,
  personas: [
    {
      id: 'persona-default',
      name: 'You',
      pronouns: 'they/them',
      bio: '',
    },
  ],
  activePersonaId: 'persona-default',
  shortcuts: [
    {
      id: 'sc-checkin',
      label: 'Quick Check-In',
      command: '/checkin',
      prompt: 'Give me a genuine 2-line check-in on how your day is going right now.',
    },
    {
      id: 'sc-selfie',
      label: 'Send Selfie',
      command: '/selfie',
      prompt: 'Send a quick casual selfie and say what you are up to.',
    },
    {
      id: 'sc-summarize',
      label: 'Recap Us',
      command: '/recap',
      prompt: 'Briefly recap the main things we talked about recently in plain texting style.',
    },
  ],
  settings: {
    model: 'gemini-3.1-flash-lite',
    thinkingMode: 'LOW',
    autoConsolidateEvery: 4,
    contextWindowMessages: 28,
    displayPreset: 'balanced',
    webSearchEnabled: false,
    notificationsEnabled: false,
    autoSpeak: false,
    theme: 'dark',
  },
  personalContext: {
    icsCalendar: { url: '', label: '', cachedEvents: [] },
    github: { username: '', token: '' },
    localNotes: [],
    customWebhook: { url: '', bearerToken: '' },
  },
};
