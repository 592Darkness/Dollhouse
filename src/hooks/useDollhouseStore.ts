import { useEffect, useState } from 'react';
import { INITIAL_DOLLHOUSE_STATE } from '../data/seedDolls';
import type {
  AppSettings,
  CalendarEvent,
  ChatBranch,
  ChatMessage,
  ChatShortcut,
  DiaryEntry,
  Doll,
  DollhouseState,
  GroupRoom,
  JournalEntry,
  MemoryItem,
  UserPersona,
} from '../types/doll';

const STORAGE_KEY = 'dollhouse_studio_v2';

function loadInitialState(): DollhouseState {
  if (typeof window === 'undefined') return INITIAL_DOLLHOUSE_STATE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return INITIAL_DOLLHOUSE_STATE;
    const parsed = JSON.parse(raw) as Partial<DollhouseState>;
    if (!Array.isArray(parsed.dolls) || parsed.dolls.length === 0) {
      return INITIAL_DOLLHOUSE_STATE;
    }
    return {
      ...INITIAL_DOLLHOUSE_STATE,
      ...parsed,
      settings: {
        ...INITIAL_DOLLHOUSE_STATE.settings,
        ...(parsed.settings || {}),
      },
      personas:
        Array.isArray(parsed.personas) && parsed.personas.length > 0
          ? parsed.personas
          : INITIAL_DOLLHOUSE_STATE.personas,
      shortcuts:
        Array.isArray(parsed.shortcuts) && parsed.shortcuts.length > 0
          ? parsed.shortcuts
          : INITIAL_DOLLHOUSE_STATE.shortcuts,
      diaries: Array.isArray(parsed.diaries) ? parsed.diaries : INITIAL_DOLLHOUSE_STATE.diaries,
      calendarEvents: Array.isArray(parsed.calendarEvents)
        ? parsed.calendarEvents
        : INITIAL_DOLLHOUSE_STATE.calendarEvents,
      branches: Array.isArray(parsed.branches) ? parsed.branches : [],
    };
  } catch {
    return INITIAL_DOLLHOUSE_STATE;
  }
}

export function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function useDollhouseStore() {
  const [state, setState] = useState<DollhouseState>(loadInitialState);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore storage quota overflow
    }
  }, [state]);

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

  const activeDoll = state.dolls.find((d) => d.id === state.activeDollId) || state.dolls[0];
  const activeGroup = state.activeGroupId
    ? state.groups.find((g) => g.id === state.activeGroupId) || null
    : null;
  const activePersona =
    state.personas.find((p) => p.id === state.activePersonaId) || state.personas[0];

  const selectDoll = (dollId: string) => {
    setState((prev) => ({
      ...prev,
      activeDollId: dollId,
      activeGroupId: null,
    }));
  };

  const selectGroup = (groupId: string) => {
    setState((prev) => ({
      ...prev,
      activeGroupId: groupId,
    }));
  };

  const saveDoll = (
    input: Omit<Doll, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ): Doll => {
    const now = Date.now();
    let savedDoll!: Doll;

    setState((prev) => {
      const existing = input.id ? prev.dolls.find((d) => d.id === input.id) : undefined;
      if (existing) {
        savedDoll = { ...existing, ...input, id: existing.id, updatedAt: now };
        return {
          ...prev,
          dolls: prev.dolls.map((d) => (d.id === existing.id ? savedDoll : d)),
        };
      }

      const newId = uid('doll');
      savedDoll = {
        ...input,
        id: newId,
        createdAt: now,
        updatedAt: now,
      };

      const greetingMsg: ChatMessage[] = savedDoll.greeting.trim()
        ? [
            {
              id: uid('msg'),
              role: 'doll',
              speakerDollId: newId,
              variants: [savedDoll.greeting.trim()],
              activeVariantIndex: 0,
              createdAt: now,
            },
          ]
        : [];

      return {
        ...prev,
        dolls: [savedDoll, ...prev.dolls],
        activeDollId: newId,
        activeGroupId: null,
        threads: {
          ...prev.threads,
          [newId]: greetingMsg,
        },
      };
    });

    return savedDoll;
  };

  const updateDollPatch = (dollId: string, patch: Partial<Doll>) => {
    setState((prev) => ({
      ...prev,
      dolls: prev.dolls.map((d) =>
        d.id === dollId ? { ...d, ...patch, updatedAt: Date.now() } : d
      ),
    }));
  };

  const deleteDoll = (dollId: string) => {
    setState((prev) => {
      if (prev.dolls.length <= 1) return prev;
      const remaining = prev.dolls.filter((d) => d.id !== dollId);
      const nextThreads = { ...prev.threads };
      delete nextThreads[dollId];
      return {
        ...prev,
        dolls: remaining,
        activeDollId: prev.activeDollId === dollId ? remaining[0].id : prev.activeDollId,
        threads: nextThreads,
        memories: prev.memories.filter((m) => m.dollId !== dollId),
        diaries: prev.diaries.filter((d) => d.dollId !== dollId),
        journals: prev.journals.filter((j) => j.dollId !== dollId),
        calendarEvents: prev.calendarEvents.filter((c) => c.dollId !== dollId),
        branches: prev.branches.filter((b) => b.dollId !== dollId),
        groups: prev.groups.map((g) => ({
          ...g,
          dollIds: g.dollIds.filter((id) => id !== dollId),
        })),
      };
    });
  };

  const appendMessage = (
    target: { type: 'doll'; dollId: string } | { type: 'group'; groupId: string },
    message: ChatMessage
  ) => {
    setState((prev) => {
      if (target.type === 'doll') {
        const list = prev.threads[target.dollId] || [];
        return {
          ...prev,
          threads: {
            ...prev.threads,
            [target.dollId]: [...list, message],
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
    target: { type: 'doll'; dollId: string } | { type: 'group'; groupId: string },
    messageId: string,
    updater: (msg: ChatMessage) => ChatMessage
  ) => {
    setState((prev) => {
      if (target.type === 'doll') {
        const list = prev.threads[target.dollId] || [];
        return {
          ...prev,
          threads: {
            ...prev.threads,
            [target.dollId]: list.map((m) => (m.id === messageId ? updater(m) : m)),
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
    target: { type: 'doll'; dollId: string } | { type: 'group'; groupId: string },
    messageId: string
  ) => {
    setState((prev) => {
      if (target.type === 'doll') {
        const list = prev.threads[target.dollId] || [];
        return {
          ...prev,
          threads: {
            ...prev.threads,
            [target.dollId]: list.filter((m) => m.id !== messageId),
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

  const createBranchFromMessage = (dollId: string, messageId: string, title?: string) => {
    let createdId = '';
    setState((prev) => {
      const list = prev.threads[dollId] || [];
      const idx = list.findIndex((m) => m.id === messageId);
      if (idx < 0) return prev;

      const snapshot: ChatBranch = {
        id: uid('branch'),
        dollId,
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
          [dollId]: list.slice(0, idx + 1),
        },
      };
    });
    return createdId;
  };

  const switchToBranch = (branchId: string) => {
    setState((prev) => {
      const branch = prev.branches.find((b) => b.id === branchId);
      if (!branch) return prev;
      const currentList = prev.threads[branch.dollId] || [];
      const swapBranch: ChatBranch = {
        id: uid('branch'),
        dollId: branch.dollId,
        title: `Previous thread (${currentList.length} msgs)`,
        messages: currentList,
        createdAt: Date.now(),
      };
      return {
        ...prev,
        activeDollId: branch.dollId,
        activeGroupId: null,
        threads: {
          ...prev.threads,
          [branch.dollId]: branch.messages,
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
    target: { type: 'doll'; dollId: string } | { type: 'group'; groupId: string },
    messageId: string
  ) => {
    if (target.type === 'doll') {
      createBranchFromMessage(target.dollId, messageId);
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

  const resetThread = (dollId: string) => {
    setState((prev) => {
      const doll = prev.dolls.find((d) => d.id === dollId);
      const greetingMsg: ChatMessage[] = doll?.greeting.trim()
        ? [
            {
              id: uid('msg'),
              role: 'doll',
              speakerDollId: doll.id,
              variants: [doll.greeting.trim()],
              activeVariantIndex: 0,
              createdAt: Date.now(),
            },
          ]
        : [];
      return {
        ...prev,
        threads: {
          ...prev.threads,
          [dollId]: greetingMsg,
        },
      };
    });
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

  const updateMindMap = (
    dollId: string,
    mindMap: { currentMood: string; currentGoal: string; dynamicWithUser: string }
  ) => {
    setState((prev) => ({
      ...prev,
      dolls: prev.dolls.map((d) =>
        d.id === dollId
          ? {
              ...d,
              mindMap: { ...mindMap, lastUpdatedAt: Date.now() },
              updatedAt: Date.now(),
            }
          : d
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

  const upsertGoogleCalendarEvents = (dollId: string, googleEvents: CalendarEvent[]) => {
    setState((prev) => {
      const preserved = prev.calendarEvents.filter(
        (ev) => !(ev.dollId === dollId && ev.source === 'google')
      );
      return {
        ...prev,
        calendarEvents: [...googleEvents, ...preserved],
      };
    });
  };

  const replaceEntireState = (nextState: DollhouseState) => {
    setState({
      ...INITIAL_DOLLHOUSE_STATE,
      ...nextState,
      settings: {
        ...INITIAL_DOLLHOUSE_STATE.settings,
        ...(nextState.settings || {}),
      },
    });
  };

  const createGroupRoom = (
    room: Omit<GroupRoom, 'id' | 'messages' | 'updatedAt'>
  ) => {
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

  const importDollWithExtras = (payload: {
    doll: Omit<Doll, 'id' | 'createdAt' | 'updatedAt'>;
    journals?: Array<Omit<JournalEntry, 'id' | 'dollId' | 'createdAt'>>;
    memories?: Array<Omit<MemoryItem, 'id' | 'dollId' | 'createdAt'>>;
  }) => {
    const created = saveDoll(payload.doll);
    const now = Date.now();
    setState((prev) => ({
      ...prev,
      journals: [
        ...(payload.journals || []).map((j) => ({
          ...j,
          id: uid('jour'),
          dollId: created.id,
          createdAt: now,
        })),
        ...prev.journals,
      ],
      memories: [
        ...(payload.memories || []).map((m) => ({
          ...m,
          id: uid('mem'),
          dollId: created.id,
          createdAt: now,
        })),
        ...prev.memories,
      ],
    }));
    return created;
  };

  return {
    state,
    activeDoll,
    activeGroup,
    activePersona,
    selectDoll,
    selectGroup,
    saveDoll,
    updateDollPatch,
    deleteDoll,
    appendMessage,
    updateMessageVariant,
    deleteMessage,
    createBranchFromMessage,
    switchToBranch,
    deleteBranch,
    rewindToMessage,
    resetThread,
    addMemories,
    toggleMemoryPin,
    deleteMemory,
    updateMindMap,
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
    importDollWithExtras,
  };
}
