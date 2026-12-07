import { useEffect, useState } from 'react';
import { INITIAL_SOUL_ENGINE_STATE } from '../data/emptyState';
import {
  DEFAULT_SOUL_PERMISSIONS,
  type AppSettings,
  type CalendarEvent,
  type ChatBranch,
  type ChatMessage,
  type ChatShortcut,
  type CustomWebhookConfig,
  type DiaryEntry,
  type GitHubConnectorConfig,
  type GroupRoom,
  type IcsCalendarConfig,
  type JournalEntry,
  type LocalNoteFile,
  type MemoryItem,
  type PersonalContextHubState,
  type Soul,
  type SoulEngineState,
  type SoulServicePermissions,
  type UserPersona,
} from '../types/soul';
import { createEmptyMindMap, mergeCumulativeMindMap, type MindMapPatch } from '../utils/mindMapEngine';
import {
  SOUL_ENGINE_STORAGE_KEY,
  cleanupLegacyIndexedDbStores,
  loadAndMigrateSoulEngineState,
  migrateLegacyState,
} from '../utils/storageMigration';

export function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function getScopedStorageKey(userId?: string | null): string {
  return userId ? `${SOUL_ENGINE_STORAGE_KEY}_user_${userId}` : SOUL_ENGINE_STORAGE_KEY;
}

export function useSoulEngineStore(userId?: string | null) {
  const currentKey = getScopedStorageKey(userId);
  const [state, setState] = useState<SoulEngineState>(() =>
    loadAndMigrateSoulEngineState(INITIAL_SOUL_ENGINE_STATE, currentKey)
  );

  useEffect(() => {
    void cleanupLegacyIndexedDbStores();
  }, []);

  // When active userId changes, switch to their scoped state
  useEffect(() => {
    setState(loadAndMigrateSoulEngineState(INITIAL_SOUL_ENGINE_STATE, currentKey));
  }, [currentKey]);

  useEffect(() => {
    try {
      window.localStorage.setItem(currentKey, JSON.stringify(state));
    } catch {
      // ignore storage quota overflow
    }
  }, [state, currentKey]);

  useEffect(() => {
    const root = document.documentElement;
    if (state.settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', state.settings.theme === 'dark' ? '#0E0E11' : '#FAF8F5');
    }
  }, [state.settings.theme]);

  const activeSoul: Soul | null =
    state.souls.find((s) => s.id === state.activeSoulId) || state.souls[0] || null;

  const activeGroup: GroupRoom | null = state.activeGroupId
    ? state.groups.find((g) => g.id === state.activeGroupId) || null
    : null;

  const activePersona: UserPersona =
    state.personas.find((p) => p.id === state.activePersonaId) ||
    state.personas[0] ||
    INITIAL_SOUL_ENGINE_STATE.personas[0];

  const selectSoul = (soulId: string) => {
    setState((prev) => ({
      ...prev,
      activeSoulId: soulId,
      activeGroupId: null,
    }));
  };

  const selectGroup = (groupId: string) => {
    setState((prev) => ({
      ...prev,
      activeGroupId: groupId,
    }));
  };

  const saveSoul = (
    input: Omit<Soul, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ): Soul => {
    const now = Date.now();
    let savedSoul!: Soul;

    setState((prev) => {
      const existing = input.id ? prev.souls.find((s) => s.id === input.id) : undefined;
      if (existing) {
        savedSoul = { ...existing, ...input, id: existing.id, updatedAt: now };
        return {
          ...prev,
          souls: prev.souls.map((s) => (s.id === existing.id ? savedSoul : s)),
        };
      }

      const newId = uid('soul');
      savedSoul = {
        ...input,
        id: newId,
        createdAt: now,
        updatedAt: now,
      };

      const greetingMsg: ChatMessage[] = savedSoul.greeting.trim()
        ? [
            {
              id: uid('msg'),
              role: 'soul',
              speakerSoulId: newId,
              variants: [savedSoul.greeting.trim()],
              activeVariantIndex: 0,
              createdAt: now,
            },
          ]
        : [];

      return {
        ...prev,
        souls: [savedSoul, ...prev.souls],
        activeSoulId: newId,
        activeGroupId: null,
        threads: {
          ...prev.threads,
          [newId]: greetingMsg,
        },
      };
    });

    return savedSoul;
  };

  const updateSoulPatch = (soulId: string, patch: Partial<Soul>) => {
    setState((prev) => ({
      ...prev,
      souls: prev.souls.map((s) =>
        s.id === soulId ? { ...s, ...patch, updatedAt: Date.now() } : s
      ),
    }));
  };

  const updateSoulPermissions = (soulId: string, patch: Partial<SoulServicePermissions>) => {
    setState((prev) => ({
      ...prev,
      souls: prev.souls.map((s) =>
        s.id === soulId
          ? {
              ...s,
              permissions: {
                ...DEFAULT_SOUL_PERMISSIONS,
                ...(s.permissions || {}),
                ...patch,
              },
              updatedAt: Date.now(),
            }
          : s
      ),
    }));
  };

  const deleteSoul = (soulId: string) => {
    setState((prev) => {
      const remaining = prev.souls.filter((s) => s.id !== soulId);
      const nextThreads = { ...prev.threads };
      delete nextThreads[soulId];
      const nextActiveSoulId =
        prev.activeSoulId === soulId ? remaining[0]?.id || '' : prev.activeSoulId;

      return {
        ...prev,
        souls: remaining,
        activeSoulId: nextActiveSoulId,
        threads: nextThreads,
        memories: prev.memories.filter((m) => m.soulId !== soulId),
        diaries: prev.diaries.filter((d) => d.soulId !== soulId),
        journals: prev.journals.filter((j) => j.soulId !== soulId),
        calendarEvents: prev.calendarEvents.filter((c) => c.soulId !== soulId),
        branches: prev.branches.filter((b) => b.soulId !== soulId),
        groups: prev.groups.map((g) => ({
          ...g,
          soulIds: g.soulIds.filter((id) => id !== soulId),
          focusSoulId: g.focusSoulId === soulId ? null : g.focusSoulId,
        })),
      };
    });
  };

  const appendMessage = (
    target: { type: 'soul'; soulId: string } | { type: 'group'; groupId: string },
    message: ChatMessage
  ) => {
    setState((prev) => {
      if (target.type === 'soul') {
        const list = prev.threads[target.soulId] || [];
        return {
          ...prev,
          threads: {
            ...prev.threads,
            [target.soulId]: [...list, message],
          },
        };
      }
      return {
        ...prev,
        groups: prev.groups.map((g) =>
          g.id === target.groupId
            ? { ...g, messages: [...g.messages, message], updatedAt: Date.now() }
            : g
        ),
      };
    });
  };

  const updateMessageVariant = (
    target: { type: 'soul'; soulId: string } | { type: 'group'; groupId: string },
    messageId: string,
    updater: (msg: ChatMessage) => ChatMessage
  ) => {
    setState((prev) => {
      if (target.type === 'soul') {
        const list = prev.threads[target.soulId] || [];
        return {
          ...prev,
          threads: {
            ...prev.threads,
            [target.soulId]: list.map((m) => (m.id === messageId ? updater(m) : m)),
          },
        };
      }
      return {
        ...prev,
        groups: prev.groups.map((g) =>
          g.id === target.groupId
            ? {
                ...g,
                messages: g.messages.map((m) => (m.id === messageId ? updater(m) : m)),
              }
            : g
        ),
      };
    });
  };

  const deleteMessage = (
    target: { type: 'soul'; soulId: string } | { type: 'group'; groupId: string },
    messageId: string
  ) => {
    setState((prev) => {
      if (target.type === 'soul') {
        const list = prev.threads[target.soulId] || [];
        return {
          ...prev,
          threads: {
            ...prev.threads,
            [target.soulId]: list.filter((m) => m.id !== messageId),
          },
        };
      }
      return {
        ...prev,
        groups: prev.groups.map((g) =>
          g.id === target.groupId
            ? { ...g, messages: g.messages.filter((m) => m.id !== messageId) }
            : g
        ),
      };
    });
  };

  const createBranchFromMessage = (soulId: string, messageId: string, title?: string) => {
    let createdId = '';
    setState((prev) => {
      const list = prev.threads[soulId] || [];
      const idx = list.findIndex((m) => m.id === messageId);
      if (idx < 0) return prev;

      const snapshot: ChatBranch = {
        id: uid('branch'),
        soulId,
        title: title?.trim() || `Saved thread (${list.length} msgs)`,
        messages: list,
        createdAt: Date.now(),
      };
      createdId = snapshot.id;
      return {
        ...prev,
        branches: [snapshot, ...prev.branches],
        threads: {
          ...prev.threads,
          [soulId]: list.slice(0, idx + 1),
        },
      };
    });
    return createdId;
  };

  const switchToBranch = (branchId: string) => {
    setState((prev) => {
      const branch = prev.branches.find((b) => b.id === branchId);
      if (!branch) return prev;
      const currentList = prev.threads[branch.soulId] || [];
      const swapBranch: ChatBranch = {
        id: uid('branch'),
        soulId: branch.soulId,
        title: `Previous thread (${currentList.length} msgs)`,
        messages: currentList,
        createdAt: Date.now(),
      };
      return {
        ...prev,
        activeSoulId: branch.soulId,
        activeGroupId: null,
        threads: {
          ...prev.threads,
          [branch.soulId]: branch.messages,
        },
        branches: [swapBranch, ...prev.branches.filter((b) => b.id !== branchId)],
      };
    });
  };

  const deleteBranch = (branchId: string) => {
    setState((prev) => ({
      ...prev,
      branches: prev.branches.filter((b) => b.id !== branchId),
    }));
  };

  const rewindToMessage = (
    target: { type: 'soul'; soulId: string } | { type: 'group'; groupId: string },
    messageId: string
  ) => {
    if (target.type === 'soul') {
      createBranchFromMessage(target.soulId, messageId);
      return;
    }
    setState((prev) => ({
      ...prev,
      groups: prev.groups.map((g) => {
        if (g.id !== target.groupId) return g;
        const idx = g.messages.findIndex((m) => m.id === messageId);
        return idx < 0 ? g : { ...g, messages: g.messages.slice(0, idx + 1) };
      }),
    }));
  };

  const resetThread = (soulId: string) => {
    setState((prev) => {
      const soul = prev.souls.find((s) => s.id === soulId);
      const greetingMsg: ChatMessage[] = soul?.greeting.trim()
        ? [
            {
              id: uid('msg'),
              role: 'soul',
              speakerSoulId: soul.id,
              variants: [soul.greeting.trim()],
              activeVariantIndex: 0,
              createdAt: Date.now(),
            },
          ]
        : [];
      return {
        ...prev,
        threads: {
          ...prev.threads,
          [soulId]: greetingMsg,
        },
      };
    });
  };

  const clearGroupMessages = (groupId: string) => {
    setState((prev) => ({
      ...prev,
      groups: prev.groups.map((g) =>
        g.id === groupId ? { ...g, messages: [], updatedAt: Date.now() } : g
      ),
    }));
  };

  const addMemories = (items: Array<Omit<MemoryItem, 'id' | 'createdAt'>>) => {
    if (!items.length) return;
    const now = Date.now();
    setState((prev) => ({
      ...prev,
      memories: [
        ...items.map((item) => ({ ...item, id: uid('mem'), createdAt: now })),
        ...prev.memories,
      ],
    }));
  };

  const toggleMemoryPin = (memoryId: string) => {
    setState((prev) => ({
      ...prev,
      memories: prev.memories.map((m) =>
        m.id === memoryId ? { ...m, pinned: !m.pinned } : m
      ),
    }));
  };

  const deleteMemory = (memoryId: string) => {
    setState((prev) => ({
      ...prev,
      memories: prev.memories.filter((m) => m.id !== memoryId),
    }));
  };

  const clearSoulMemories = (soulId: string) => {
    setState((prev) => ({
      ...prev,
      memories: prev.memories.filter((m) => m.soulId !== soulId),
    }));
  };

  const updateMindMap = (soulId: string, patch: MindMapPatch) => {
    const now = Date.now();
    setState((prev) => ({
      ...prev,
      souls: prev.souls.map((s) =>
        s.id === soulId
          ? {
              ...s,
              mindMap: mergeCumulativeMindMap(s.mindMap, patch, now),
              updatedAt: now,
            }
          : s
      ),
    }));
  };

  const resetMindMap = (soulId: string) => {
    const now = Date.now();
    setState((prev) => ({
      ...prev,
      souls: prev.souls.map((s) =>
        s.id === soulId
          ? {
              ...s,
              mindMap: createEmptyMindMap(now),
              updatedAt: now,
            }
          : s
      ),
    }));
  };

  const addDiaryEntry = (entry: Omit<DiaryEntry, 'id' | 'createdAt'>) => {
    setState((prev) => ({
      ...prev,
      diaries: [{ ...entry, id: uid('diary'), createdAt: Date.now() }, ...prev.diaries],
    }));
  };

  const deleteDiaryEntry = (id: string) => {
    setState((prev) => ({
      ...prev,
      diaries: prev.diaries.filter((d) => d.id !== id),
    }));
  };

  const addJournal = (entry: Omit<JournalEntry, 'id' | 'createdAt'>) => {
    setState((prev) => ({
      ...prev,
      journals: [{ ...entry, id: uid('jour'), createdAt: Date.now() }, ...prev.journals],
    }));
  };

  const toggleJournalPinned = (journalId: string) => {
    setState((prev) => ({
      ...prev,
      journals: prev.journals.map((j) =>
        j.id === journalId ? { ...j, pinnedAlways: !j.pinnedAlways } : j
      ),
    }));
  };

  const deleteJournal = (journalId: string) => {
    setState((prev) => ({
      ...prev,
      journals: prev.journals.filter((j) => j.id !== journalId),
    }));
  };

  const addCalendarEvent = (ev: Omit<CalendarEvent, 'id'>) => {
    setState((prev) => ({
      ...prev,
      calendarEvents: [{ ...ev, id: uid('cal') }, ...prev.calendarEvents],
    }));
  };

  const deleteCalendarEvent = (id: string) => {
    setState((prev) => ({
      ...prev,
      calendarEvents: prev.calendarEvents.filter((c) => c.id !== id),
    }));
  };

  const upsertGoogleCalendarEvents = (soulId: string, googleEvents: CalendarEvent[]) => {
    setState((prev) => {
      const preserved = prev.calendarEvents.filter(
        (ev) => !(ev.soulId === soulId && ev.source === 'google')
      );
      return {
        ...prev,
        calendarEvents: [...googleEvents, ...preserved],
      };
    });
  };

  const replaceEntireState = (nextState: unknown) => {
    setState(migrateLegacyState(nextState, INITIAL_SOUL_ENGINE_STATE));
  };

  const createGroupRoom = (room: Omit<GroupRoom, 'id' | 'messages' | 'updatedAt'>) => {
    const newRoom: GroupRoom = {
      ...room,
      id: uid('group'),
      messages: [],
      updatedAt: Date.now(),
    };
    setState((prev) => ({
      ...prev,
      groups: [newRoom, ...prev.groups],
      activeGroupId: newRoom.id,
    }));
    return newRoom;
  };

  const updateGroupRoom = (groupId: string, patch: Partial<GroupRoom>) => {
    setState((prev) => ({
      ...prev,
      groups: prev.groups.map((g) => (g.id === groupId ? { ...g, ...patch } : g)),
    }));
  };

  const deleteGroupRoom = (groupId: string) => {
    setState((prev) => ({
      ...prev,
      groups: prev.groups.filter((g) => g.id !== groupId),
      activeGroupId: prev.activeGroupId === groupId ? null : prev.activeGroupId,
    }));
  };

  const selectPersona = (id: string) => {
    setState((prev) => ({ ...prev, activePersonaId: id }));
  };

  const addPersona = (p: Omit<UserPersona, 'id'>) => {
    const created: UserPersona = { ...p, id: uid('persona') };
    setState((prev) => ({
      ...prev,
      personas: [...prev.personas, created],
      activePersonaId: created.id,
    }));
    return created;
  };

  const updatePersona = (patch: Partial<UserPersona>, id?: string) => {
    setState((prev) => {
      const targetId = id || prev.activePersonaId;
      return {
        ...prev,
        personas: prev.personas.map((p) => (p.id === targetId ? { ...p, ...patch } : p)),
      };
    });
  };

  const deletePersona = (id: string) => {
    setState((prev) => {
      if (prev.personas.length <= 1) return prev;
      const remaining = prev.personas.filter((p) => p.id !== id);
      return {
        ...prev,
        personas: remaining,
        activePersonaId: prev.activePersonaId === id ? remaining[0].id : prev.activePersonaId,
      };
    });
  };

  const addShortcut = (s: Omit<ChatShortcut, 'id'>) => {
    setState((prev) => ({
      ...prev,
      shortcuts: [...prev.shortcuts, { ...s, id: uid('sc') }],
    }));
  };

  const deleteShortcut = (id: string) => {
    setState((prev) => ({
      ...prev,
      shortcuts: prev.shortcuts.filter((s) => s.id !== id),
    }));
  };

  const updateSettings = (patch: Partial<AppSettings>) => {
    setState((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...patch },
    }));
  };

  const getSafePersonalHub = (prev: SoulEngineState): PersonalContextHubState =>
    prev.personalContext || {
      icsCalendar: { url: '', label: '', cachedEvents: [] },
      github: { username: '', token: '' },
      localNotes: [],
      customWebhook: { url: '', bearerToken: '' },
    };

  const updateIcsConfig = (patch: Partial<IcsCalendarConfig>) => {
    setState((prev) => {
      const hub = getSafePersonalHub(prev);
      return {
        ...prev,
        personalContext: {
          ...hub,
          icsCalendar: { ...hub.icsCalendar, ...patch },
        },
      };
    });
  };

  const updateGitHubConfig = (patch: Partial<GitHubConnectorConfig>) => {
    setState((prev) => {
      const hub = getSafePersonalHub(prev);
      return {
        ...prev,
        personalContext: {
          ...hub,
          github: { ...hub.github, ...patch },
        },
      };
    });
  };

  const addLocalNote = (note: LocalNoteFile) => {
    setState((prev) => {
      const hub = getSafePersonalHub(prev);
      const filtered = hub.localNotes.filter((n) => n.name !== note.name);
      return {
        ...prev,
        personalContext: {
          ...hub,
          localNotes: [note, ...filtered].slice(0, 12),
        },
      };
    });
  };

  const deleteLocalNote = (noteId: string) => {
    setState((prev) => {
      const hub = getSafePersonalHub(prev);
      return {
        ...prev,
        personalContext: {
          ...hub,
          localNotes: hub.localNotes.filter((n) => n.id !== noteId),
        },
      };
    });
  };

  const updateWebhookConfig = (patch: Partial<CustomWebhookConfig>) => {
    setState((prev) => {
      const hub = getSafePersonalHub(prev);
      return {
        ...prev,
        personalContext: {
          ...hub,
          customWebhook: { ...hub.customWebhook, ...patch },
        },
      };
    });
  };

  const importSoulWithExtras = (payload: {
    soul: Omit<Soul, 'id' | 'createdAt' | 'updatedAt'>;
    journals?: Array<Omit<JournalEntry, 'id' | 'soulId' | 'createdAt'>>;
    memories?: Array<Omit<MemoryItem, 'id' | 'soulId' | 'createdAt'>>;
  }) => {
    const created = saveSoul(payload.soul);
    const now = Date.now();
    setState((prev) => ({
      ...prev,
      journals: [
        ...(payload.journals || []).map((j) => ({
          ...j,
          id: uid('jour'),
          soulId: created.id,
          createdAt: now,
        })),
        ...prev.journals,
      ],
      memories: [
        ...(payload.memories || []).map((m) => ({
          ...m,
          id: uid('mem'),
          soulId: created.id,
          createdAt: now,
        })),
        ...prev.memories,
      ],
    }));
    return created;
  };

  return {
    state,
    activeSoul,
    activeGroup,
    activePersona,
    selectSoul,
    selectGroup,
    saveSoul,
    updateSoulPatch,
    updateSoulPermissions,
    deleteSoul,
    appendMessage,
    updateMessageVariant,
    deleteMessage,
    createBranchFromMessage,
    switchToBranch,
    deleteBranch,
    rewindToMessage,
    resetThread,
    clearGroupMessages,
    addMemories,
    toggleMemoryPin,
    deleteMemory,
    clearSoulMemories,
    updateMindMap,
    resetMindMap,
    addDiaryEntry,
    deleteDiaryEntry,
    addJournal,
    toggleJournalPinned,
    deleteJournal,
    addCalendarEvent,
    deleteCalendarEvent,
    upsertGoogleCalendarEvents,
    replaceEntireState,
    createGroupRoom,
    updateGroupRoom,
    deleteGroupRoom,
    selectPersona,
    addPersona,
    updatePersona,
    deletePersona,
    addShortcut,
    deleteShortcut,
    updateSettings,
    updateIcsConfig,
    updateGitHubConfig,
    addLocalNote,
    deleteLocalNote,
    updateWebhookConfig,
    importSoulWithExtras,
  };
}
