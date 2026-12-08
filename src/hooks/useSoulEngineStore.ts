import { useCallback, useEffect, useRef, useState } from 'react';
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
import { getSupabaseClient, type UserProfileData } from '../services/supabaseClient';
import {
  clearGroupMessagesRemote,
  clearSoulMemoriesRemote,
  clearSoulMessages,
  deleteCalendarEventRow,
  deleteChatBranchRow,
  deleteChatShortcutRow,
  deleteDiaryRow,
  deleteGroupCascade,
  deleteGroupMessageRow,
  deleteJournalRow,
  deleteMemoryRow,
  deleteMessageRow,
  deletePersonaRow,
  deleteSoulCascade,
  fetchPaginatedSoulMessages,
  fetchSoulBundle,
  fetchUserCloudBootState,
  fetchUserCloudState,
  hasCompletedCloudMigration,
  insertGroupMessage,
  insertMessage,
  replaceGoogleCalendarEventsRemote,
  runFirstTimeLocalMigration,
  syncFullBackupSnapshotToCloud,
  upsertCalendarEvent,
  upsertChatBranch,
  upsertChatShortcut,
  upsertDiaryEntry,
  upsertGroup,
  upsertGroupMessage,
  upsertJournals,
  upsertMemories,
  upsertMessage,
  upsertMindMap,
  upsertPersona,
  upsertSoul,
  upsertUserProfile,
  upsertUserSettings,
} from '../services/supabaseStorageService';
import {
  hydrateBootCloudStateIntoLocal,
  hydrateCloudStateIntoLocal,
  sanitizeUserSettingsForCloud,
} from '../utils/supabaseSyncUtils';
import { createEmptyMindMap, mergeCumulativeMindMap, type MindMapPatch } from '../utils/mindMapEngine';
import {
  SOUL_ENGINE_STORAGE_KEY,
  SOUL_ENGINE_META_KEY,
  cleanupLegacyIndexedDbStores,
  getScopedMetaStorageKey,
  loadAndMigrateSoulEngineState,
  migrateLegacyState,
  saveSoulEngineMeta,
} from '../utils/storageMigration';
import {
  SOUL_LATEST_MESSAGES_LIMIT,
  bumpAllSoulMutationEpochs,
  bumpSoulMutationEpoch,
  getSoulCacheScope,
  getSoulMutationEpoch,
  invalidateAllCachedSoulBundles,
  invalidateCachedSoulBundle,
  mergeSoulBundleIntoState,
  readCachedSoulBundle,
  writeCachedSoulBundle,
  writeThroughSoulCacheFromState,
} from '../utils/soulCache';

export { getScopedMetaStorageKey };

export interface CloudSyncState {
  status: 'idle' | 'syncing' | 'synced' | 'error';
  lastSyncedAt: number | null;
  error: string | null;
  migratedCount: number;
}

export function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function getScopedStorageKey(userId?: string | null): string {
  return userId ? `${SOUL_ENGINE_STORAGE_KEY}_user_${userId}` : SOUL_ENGINE_STORAGE_KEY;
}

export function useSoulEngineStore(
  userId?: string | null,
  options?: { profile?: UserProfileData | null; isSupabaseConfigured?: boolean }
) {
  const metaKey = getScopedMetaStorageKey(userId);
  const currentKey = getScopedStorageKey(userId);
  const [state, setState] = useState<SoulEngineState>(() => {
    const loaded = loadAndMigrateSoulEngineState(INITIAL_SOUL_ENGINE_STATE, currentKey, metaKey, userId);
    const targetId = loaded.activeSoulId || loaded.souls[0]?.id || '';
    if (!targetId) return loaded;
    const cached = readCachedSoulBundle(getSoulCacheScope(userId), targetId);
    return cached
      ? mergeSoulBundleIntoState(loaded, cached, { preserveAlreadyLoadedOlderMessages: true })
      : loaded;
  });
  const [hasOlderMessagesBySoul, setHasOlderMessagesBySoul] = useState<Record<string, boolean>>(() => {
    const targetId = state.activeSoulId || state.souls[0]?.id || '';
    if (!targetId) return {};
    const cached = readCachedSoulBundle(getSoulCacheScope(userId), targetId);
    return cached ? { [targetId]: cached.hasOlderMessages } : {};
  });
  const [loadingOlderSoulId, setLoadingOlderSoulId] = useState<string | null>(null);
  const [cloudSync, setCloudSync] = useState<CloudSyncState>({
    status: 'idle',
    lastSyncedAt: null,
    error: null,
    migratedCount: 0,
  });

  const stateRef = useRef<SoulEngineState>(state);
  stateRef.current = state;

  const userIdRef = useRef<string | null | undefined>(userId);
  userIdRef.current = userId;

  const hasOlderMessagesBySoulRef = useRef<Record<string, boolean>>(hasOlderMessagesBySoul);
  hasOlderMessagesBySoulRef.current = hasOlderMessagesBySoul;

  const loadingOlderSoulIdRef = useRef<string | null>(loadingOlderSoulId);
  loadingOlderSoulIdRef.current = loadingOlderSoulId;

  const pendingWritesRef = useRef<number>(0);
  const settingsSyncTimerRef = useRef<number | null>(null);
  const syncRunIdRef = useRef<number>(0);
  const soulSwitchSeqRef = useRef<number>(0);

  const commitState = (updater: (prev: SoulEngineState) => SoulEngineState): SoulEngineState => {
    const next = updater(stateRef.current);
    stateRef.current = next;
    setState(next);
    return next;
  };

  const setSoulHasOlder = useCallback((soulId: string, hasOlder: boolean) => {
    if (!soulId) return;
    setHasOlderMessagesBySoul((prev) => {
      if (prev[soulId] === hasOlder) return prev;
      const next = { ...prev, [soulId]: hasOlder };
      hasOlderMessagesBySoulRef.current = next;
      return next;
    });
  }, []);

  const syncCacheForSoul = useCallback(
    (
      nextState: SoulEngineState,
      soulId: string,
      opts?: { bumpEpoch?: boolean; hasOlderMessages?: boolean }
    ) => {
      if (!soulId) return;
      const scope = getSoulCacheScope(userIdRef.current);
      const hasOlder =
        opts?.hasOlderMessages ?? hasOlderMessagesBySoulRef.current[soulId] ?? false;
      writeThroughSoulCacheFromState(scope, nextState, soulId, {
        bumpEpoch: opts?.bumpEpoch ?? true,
        hasOlderMessages: hasOlder,
      });
    },
    []
  );

  const invalidateCacheForJournalTarget = useCallback(
    (nextState: SoulEngineState, journalSoulId: string) => {
      if (journalSoulId === 'global') {
        const scope = getSoulCacheScope(userIdRef.current);
        const evictedIds = invalidateAllCachedSoulBundles(scope);
        const allSoulIds = Array.from(
          new Set([...nextState.souls.map((s) => s.id), ...evictedIds])
        );
        bumpAllSoulMutationEpochs(scope, allSoulIds);
      } else if (journalSoulId) {
        syncCacheForSoul(nextState, journalSoulId);
      }
    },
    [syncCacheForSoul]
  );

  const enqueueCloudWrite = useCallback(
    (task: (client: NonNullable<ReturnType<typeof getSupabaseClient>>, uid: string) => Promise<void>) => {
      const uidValue = userIdRef.current;
      const client = getSupabaseClient();
      if (!uidValue || !client) return;

      pendingWritesRef.current += 1;
      setCloudSync((prev) => ({
        ...prev,
        status: 'syncing',
        error: null,
      }));

      void (async () => {
        try {
          await task(client, uidValue);
          pendingWritesRef.current = Math.max(0, pendingWritesRef.current - 1);
          if (pendingWritesRef.current === 0 && userIdRef.current === uidValue) {
            setCloudSync((prev) => ({
              ...prev,
              status: 'synced',
              lastSyncedAt: Date.now(),
              error: null,
            }));
          }
        } catch (err) {
          pendingWritesRef.current = Math.max(0, pendingWritesRef.current - 1);
          if (userIdRef.current === uidValue) {
            setCloudSync((prev) => ({
              ...prev,
              status: 'error',
              error: (err as Error).message || 'Supabase cloud sync failed.',
            }));
          }
        }
      })();
    },
    []
  );

  const scheduleSettingsSync = useCallback(
    (snapshotState: SoulEngineState) => {
      if (!userIdRef.current || !getSupabaseClient()) return;
      if (settingsSyncTimerRef.current !== null) {
        window.clearTimeout(settingsSyncTimerRef.current);
      }
      const payload = sanitizeUserSettingsForCloud(snapshotState);
      settingsSyncTimerRef.current = window.setTimeout(() => {
        settingsSyncTimerRef.current = null;
        enqueueCloudWrite((client, uidValue) => upsertUserSettings(client, uidValue, payload));
      }, 300);
    },
    [enqueueCloudWrite]
  );

  useEffect(() => {
    void cleanupLegacyIndexedDbStores();
  }, []);

  // When active userId changes, load user-scoped local + SWR cache immediately
  useEffect(() => {
    if (settingsSyncTimerRef.current !== null) {
      window.clearTimeout(settingsSyncTimerRef.current);
      settingsSyncTimerRef.current = null;
    }
    const localLoaded = loadAndMigrateSoulEngineState(INITIAL_SOUL_ENGINE_STATE, currentKey, metaKey, userId);
    const targetId = localLoaded.activeSoulId || localLoaded.souls[0]?.id || '';
    const cached = targetId ? readCachedSoulBundle(getSoulCacheScope(userId), targetId) : null;
    const merged = cached
      ? mergeSoulBundleIntoState(localLoaded, cached, { preserveAlreadyLoadedOlderMessages: true })
      : localLoaded;
    stateRef.current = merged;
    setState(merged);
    const initialHasOlder = cached && targetId ? { [targetId]: cached.hasOlderMessages } : {};
    hasOlderMessagesBySoulRef.current = initialHasOlder;
    setHasOlderMessagesBySoul(initialHasOlder);
    loadingOlderSoulIdRef.current = null;
    setLoadingOlderSoulId(null);
  }, [currentKey, metaKey, userId]);

  // Persist compact metadata locally on state transitions (without full threads or group messages)
  useEffect(() => {
    saveSoulEngineMeta(state, metaKey);
  }, [state, metaKey]);

  const syncWithCloud = useCallback(async () => {
    const client = getSupabaseClient();
    const uidValue = userIdRef.current;
    if (!uidValue || !client) {
      setCloudSync({
        status: 'idle',
        lastSyncedAt: null,
        error: null,
        migratedCount: 0,
      });
      return;
    }

    const runId = ++syncRunIdRef.current;
    const scope = getSoulCacheScope(uidValue);
    setCloudSync((prev) => ({
      ...prev,
      status: 'syncing',
      error: null,
    }));

    try {
      if (options?.profile) {
        await upsertUserProfile(client, options.profile);
      }

      if (!hasCompletedCloudMigration(uidValue)) {
        const localSnapshot = loadAndMigrateSoulEngineState(
          INITIAL_SOUL_ENGINE_STATE,
          getScopedStorageKey(uidValue),
          getScopedMetaStorageKey(uidValue),
          uidValue
        );
        const remoteSnapshot = await fetchUserCloudState(client, uidValue);

        if (syncRunIdRef.current !== runId || userIdRef.current !== uidValue) return;

        const migrationRes = await runFirstTimeLocalMigration(
          client,
          uidValue,
          localSnapshot,
          remoteSnapshot
        );
        if (syncRunIdRef.current !== runId || userIdRef.current !== uidValue) return;

        const hydrated = hydrateCloudStateIntoLocal(migrationRes.snapshot, stateRef.current);
        stateRef.current = hydrated;
        setState(hydrated);

        if (hydrated.activeSoulId) {
          setSoulHasOlder(hydrated.activeSoulId, false);
          writeThroughSoulCacheFromState(scope, hydrated, hydrated.activeSoulId, {
            bumpEpoch: false,
            hasOlderMessages: false,
          });
        }

        setCloudSync({
          status: 'synced',
          lastSyncedAt: Date.now(),
          error: null,
          migratedCount: migrationRes.migratedItems,
        });
        return;
      }

      const preferredSoulId = stateRef.current.activeSoulId || undefined;
      const preEpoch = preferredSoulId ? getSoulMutationEpoch(scope, preferredSoulId) : 0;
      const { boot, activeBundle } = await fetchUserCloudBootState(client, uidValue, preferredSoulId);

      if (syncRunIdRef.current !== runId || userIdRef.current !== uidValue) return;

      const userSwitchedDuringBoot =
        Boolean(stateRef.current.activeSoulId) &&
        Boolean(preferredSoulId) &&
        stateRef.current.activeSoulId !== preferredSoulId;

      const targetBundleEpoch = activeBundle
        ? getSoulMutationEpoch(scope, activeBundle.soulId)
        : 0;
      const expectedEpoch = activeBundle?.soulId === preferredSoulId ? preEpoch : 0;
      const safeBundle =
        activeBundle && !userSwitchedDuringBoot && targetBundleEpoch === expectedEpoch
          ? { ...activeBundle, mutationEpoch: targetBundleEpoch }
          : null;

      const bootAdjusted = userSwitchedDuringBoot
        ? { ...boot, activeSoulId: stateRef.current.activeSoulId }
        : boot;

      const hydrated = hydrateBootCloudStateIntoLocal(bootAdjusted, stateRef.current, safeBundle);
      stateRef.current = hydrated;
      setState(hydrated);

      if (safeBundle) {
        setSoulHasOlder(safeBundle.soulId, safeBundle.hasOlderMessages);
        writeCachedSoulBundle(scope, safeBundle);
      }

      setCloudSync({
        status: 'synced',
        lastSyncedAt: Date.now(),
        error: null,
        migratedCount: 0,
      });
    } catch (err) {
      if (syncRunIdRef.current !== runId || userIdRef.current !== uidValue) return;
      setCloudSync((prev) => ({
        ...prev,
        status: 'error',
        error: (err as Error).message || 'Failed to sync with Supabase.',
      }));
    }
  }, [options?.profile, setSoulHasOlder]);

  // Trigger cloud load + one-time non-destructive migration when signed in
  useEffect(() => {
    if (!userId || options?.isSupabaseConfigured === false) {
      setCloudSync({
        status: 'idle',
        lastSyncedAt: null,
        error: null,
        migratedCount: 0,
      });
      return;
    }
    void syncWithCloud();
  }, [userId, options?.isSupabaseConfigured, syncWithCloud]);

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
    const scope = getSoulCacheScope(userIdRef.current);
    const cached = readCachedSoulBundle(scope, soulId);
    const next = commitState((prev) => {
      const switched: SoulEngineState = {
        ...prev,
        activeSoulId: soulId,
        activeGroupId: null,
      };
      return cached
        ? mergeSoulBundleIntoState(switched, cached, { preserveAlreadyLoadedOlderMessages: true })
        : switched;
    });
    if (cached) {
      setSoulHasOlder(soulId, cached.hasOlderMessages);
    }
    scheduleSettingsSync(next);

    const uidValue = userIdRef.current;
    const client = getSupabaseClient();
    if (uidValue && client && options?.isSupabaseConfigured !== false) {
      const switchSeq = ++soulSwitchSeqRef.current;
      const startEpoch = getSoulMutationEpoch(scope, soulId);
      void (async () => {
        try {
          const fresh = await fetchSoulBundle(client, uidValue, soulId, {
            mutationEpoch: startEpoch,
          });
          if (!fresh || userIdRef.current !== uidValue) return;
          if (getSoulMutationEpoch(scope, soulId) !== startEpoch) return;

          writeCachedSoulBundle(scope, {
            ...fresh,
            mutationEpoch: startEpoch,
          });
          setSoulHasOlder(soulId, fresh.hasOlderMessages);

          if (
            soulSwitchSeqRef.current === switchSeq ||
            stateRef.current.activeSoulId === soulId
          ) {
            commitState((prev) =>
              mergeSoulBundleIntoState(prev, fresh, {
                preserveAlreadyLoadedOlderMessages: true,
              })
            );
          }
        } catch {
          // Preserve cached / local state if background SWR refresh fails
        }
      })();
    }
  };

  const loadOlderMessages = useCallback(
    async (soulId: string) => {
      const client = getSupabaseClient();
      const uidValue = userIdRef.current;
      if (!client || !uidValue || !soulId) return;
      if (loadingOlderSoulIdRef.current === soulId) return;

      const currentThread = stateRef.current.threads[soulId] || [];
      const oldest = currentThread[0];
      if (!oldest) {
        setSoulHasOlder(soulId, false);
        return;
      }

      loadingOlderSoulIdRef.current = soulId;
      setLoadingOlderSoulId(soulId);
      const scope = getSoulCacheScope(uidValue);
      const startEpoch = getSoulMutationEpoch(scope, soulId);

      try {
        const beforeIso = new Date(oldest.createdAt).toISOString();
        const page = await fetchPaginatedSoulMessages(client, uidValue, soulId, {
          limit: SOUL_LATEST_MESSAGES_LIMIT,
          beforeCreatedAtIso: beforeIso,
        });
        if (userIdRef.current !== uidValue) return;
        setSoulHasOlder(soulId, page.hasOlderMessages);

        let updatedState = stateRef.current;
        if (page.messages.length > 0) {
          updatedState = commitState((prev) => {
            const existing = prev.threads[soulId] || [];
            const seen = new Set(existing.map((m) => m.id));
            const older = page.messages.filter((m) => !seen.has(m.id));
            if (older.length === 0) return prev;
            return {
              ...prev,
              threads: {
                ...prev.threads,
                [soulId]: [...older, ...existing].sort((a, b) => a.createdAt - b.createdAt),
              },
            };
          });
        }

        if (getSoulMutationEpoch(scope, soulId) === startEpoch) {
          writeThroughSoulCacheFromState(scope, updatedState, soulId, {
            bumpEpoch: false,
            hasOlderMessages: page.hasOlderMessages,
          });
        }
      } finally {
        if (loadingOlderSoulIdRef.current === soulId) {
          loadingOlderSoulIdRef.current = null;
          setLoadingOlderSoulId(null);
        }
      }
    },
    [setSoulHasOlder]
  );

  const selectGroup = (groupId: string) => {
    const next = commitState((prev) => ({
      ...prev,
      activeGroupId: groupId,
    }));
    scheduleSettingsSync(next);
  };

  const saveSoul = (
    input: Omit<Soul, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ): Soul => {
    const now = Date.now();
    const existing = input.id
      ? stateRef.current.souls.find((s) => s.id === input.id)
      : undefined;

    if (existing) {
      const savedSoul: Soul = { ...existing, ...input, id: existing.id, updatedAt: now };
      const next = commitState((prev) => ({
        ...prev,
        souls: prev.souls.map((s) => (s.id === existing.id ? savedSoul : s)),
      }));
      syncCacheForSoul(next, existing.id);
      enqueueCloudWrite(async (client, uidValue) => {
        await upsertSoul(client, uidValue, savedSoul);
        await upsertMindMap(client, uidValue, existing.id, savedSoul.mindMap);
      });
      scheduleSettingsSync(next);
      return savedSoul;
    }

    const newId = uid('soul');
    const savedSoul: Soul = {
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

    const next = commitState((prev) => ({
      ...prev,
      souls: [savedSoul, ...prev.souls],
      activeSoulId: newId,
      activeGroupId: null,
      threads: {
        ...prev.threads,
        [newId]: greetingMsg,
      },
    }));
    setSoulHasOlder(newId, false);
    syncCacheForSoul(next, newId, { hasOlderMessages: false });

    enqueueCloudWrite(async (client, uidValue) => {
      await upsertSoul(client, uidValue, savedSoul);
      await upsertMindMap(client, uidValue, newId, savedSoul.mindMap);
      if (greetingMsg[0]) {
        await insertMessage(client, uidValue, newId, greetingMsg[0]);
      }
    });
    scheduleSettingsSync(next);

    return savedSoul;
  };

  const updateSoulPatch = (soulId: string, patch: Partial<Soul>) => {
    const now = Date.now();
    const next = commitState((prev) => ({
      ...prev,
      souls: prev.souls.map((s) =>
        s.id === soulId ? { ...s, ...patch, updatedAt: now } : s
      ),
    }));
    syncCacheForSoul(next, soulId);
    const target = next.souls.find((s) => s.id === soulId);
    if (target) {
      enqueueCloudWrite((client, uidValue) => upsertSoul(client, uidValue, target));
    }
  };

  const updateSoulPermissions = (soulId: string, patch: Partial<SoulServicePermissions>) => {
    const now = Date.now();
    const next = commitState((prev) => ({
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
              updatedAt: now,
            }
          : s
      ),
    }));
    syncCacheForSoul(next, soulId);
    const target = next.souls.find((s) => s.id === soulId);
    if (target) {
      enqueueCloudWrite((client, uidValue) => upsertSoul(client, uidValue, target));
    }
    scheduleSettingsSync(next);
  };

  const deleteSoul = (soulId: string) => {
    const affectedGroups: GroupRoom[] = [];
    const next = commitState((prev) => {
      const remaining = prev.souls.filter((s) => s.id !== soulId);
      const nextThreads = { ...prev.threads };
      delete nextThreads[soulId];
      const nextActiveSoulId =
        prev.activeSoulId === soulId ? remaining[0]?.id || '' : prev.activeSoulId;

      const updatedGroups = prev.groups.map((g) => {
        if (!g.soulIds.includes(soulId) && g.focusSoulId !== soulId) return g;
        const cleaned: GroupRoom = {
          ...g,
          soulIds: g.soulIds.filter((id) => id !== soulId),
          focusSoulId: g.focusSoulId === soulId ? null : g.focusSoulId,
        };
        affectedGroups.push(cleaned);
        return cleaned;
      });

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
        groups: updatedGroups,
      };
    });

    const scope = getSoulCacheScope(userIdRef.current);
    bumpSoulMutationEpoch(scope, soulId);
    invalidateCachedSoulBundle(scope, soulId);
    setSoulHasOlder(soulId, false);

    enqueueCloudWrite(async (client, uidValue) => {
      await deleteSoulCascade(client, uidValue, soulId);
      for (const grp of affectedGroups) {
        await upsertGroup(client, uidValue, grp);
      }
    });
    scheduleSettingsSync(next);
  };

  const appendMessage = (
    target: { type: 'soul'; soulId: string } | { type: 'group'; groupId: string },
    message: ChatMessage
  ) => {
    const next = commitState((prev) => {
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

    if (target.type === 'soul') {
      syncCacheForSoul(next, target.soulId);
      enqueueCloudWrite((client, uidValue) =>
        insertMessage(client, uidValue, target.soulId, message)
      );
    } else {
      const grp = next.groups.find((g) => g.id === target.groupId);
      enqueueCloudWrite(async (client, uidValue) => {
        await insertGroupMessage(client, uidValue, target.groupId, message);
        if (grp) {
          await upsertGroup(client, uidValue, grp);
        }
      });
    }
  };

  const updateMessageVariant = (
    target: { type: 'soul'; soulId: string } | { type: 'group'; groupId: string },
    messageId: string,
    updater: (msg: ChatMessage) => ChatMessage
  ) => {
    const next = commitState((prev) => {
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

    if (target.type === 'soul') {
      syncCacheForSoul(next, target.soulId);
      const finalMsg = (next.threads[target.soulId] || []).find((m) => m.id === messageId);
      if (finalMsg) {
        enqueueCloudWrite((client, uidValue) =>
          upsertMessage(client, uidValue, target.soulId, finalMsg)
        );
      }
    } else {
      const finalMsg = next.groups
        .find((g) => g.id === target.groupId)
        ?.messages.find((m) => m.id === messageId);
      if (finalMsg) {
        enqueueCloudWrite((client, uidValue) =>
          upsertGroupMessage(client, uidValue, target.groupId, finalMsg)
        );
      }
    }
  };

  const deleteMessage = (
    target: { type: 'soul'; soulId: string } | { type: 'group'; groupId: string },
    messageId: string
  ) => {
    const next = commitState((prev) => {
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

    if (target.type === 'soul') {
      syncCacheForSoul(next, target.soulId);
      enqueueCloudWrite((client, uidValue) => deleteMessageRow(client, uidValue, messageId));
    } else {
      enqueueCloudWrite((client, uidValue) => deleteGroupMessageRow(client, uidValue, messageId));
    }
  };

  const createBranchFromMessage = (soulId: string, messageId: string, title?: string) => {
    const list = stateRef.current.threads[soulId] || [];
    const idx = list.findIndex((m) => m.id === messageId);
    if (idx < 0) return '';

    const snapshot: ChatBranch = {
      id: uid('branch'),
      soulId,
      title: title?.trim() || `Saved thread (${list.length} msgs)`,
      messages: list,
      createdAt: Date.now(),
    };
    const truncated = list.slice(0, idx + 1);
    const next = commitState((prev) => ({
      ...prev,
      branches: [snapshot, ...prev.branches],
      threads: {
        ...prev.threads,
        [soulId]: truncated,
      },
    }));
    syncCacheForSoul(next, soulId);

    enqueueCloudWrite(async (client, uidValue) => {
      await clearSoulMessages(client, uidValue, soulId, truncated);
      await upsertChatBranch(client, uidValue, snapshot);
    });
    return snapshot.id;
  };

  const switchToBranch = (branchId: string) => {
    const branch = stateRef.current.branches.find((b) => b.id === branchId);
    if (!branch) return;
    const currentList = stateRef.current.threads[branch.soulId] || [];
    const swapBranch: ChatBranch = {
      id: uid('branch'),
      soulId: branch.soulId,
      title: `Previous thread (${currentList.length} msgs)`,
      messages: currentList,
      createdAt: Date.now(),
    };
    const next = commitState((prev) => ({
      ...prev,
      activeSoulId: branch.soulId,
      activeGroupId: null,
      threads: {
        ...prev.threads,
        [branch.soulId]: branch.messages,
      },
      branches: [swapBranch, ...prev.branches.filter((b) => b.id !== branchId)],
    }));
    setSoulHasOlder(branch.soulId, false);
    syncCacheForSoul(next, branch.soulId, { hasOlderMessages: false });

    enqueueCloudWrite(async (client, uidValue) => {
      await clearSoulMessages(client, uidValue, branch.soulId, branch.messages);
      await upsertChatBranch(client, uidValue, swapBranch);
      await deleteChatBranchRow(client, uidValue, branchId);
    });
  };

  const deleteBranch = (branchId: string) => {
    const targetBranch = stateRef.current.branches.find((b) => b.id === branchId);
    const next = commitState((prev) => ({
      ...prev,
      branches: prev.branches.filter((b) => b.id !== branchId),
    }));
    if (targetBranch) {
      syncCacheForSoul(next, targetBranch.soulId);
    }
    enqueueCloudWrite((client, uidValue) => deleteChatBranchRow(client, uidValue, branchId));
  };

  const rewindToMessage = (
    target: { type: 'soul'; soulId: string } | { type: 'group'; groupId: string },
    messageId: string
  ) => {
    if (target.type === 'soul') {
      createBranchFromMessage(target.soulId, messageId);
      return;
    }
    const prevGroup = stateRef.current.groups.find((g) => g.id === target.groupId);
    const prevIdx = prevGroup ? prevGroup.messages.findIndex((m) => m.id === messageId) : -1;
    if (prevIdx < 0) return;

    const next = commitState((prev) => ({
      ...prev,
      groups: prev.groups.map((g) => {
        if (g.id !== target.groupId) return g;
        const idx = g.messages.findIndex((m) => m.id === messageId);
        if (idx < 0) return g;
        return { ...g, messages: g.messages.slice(0, idx + 1) };
      }),
    }));

    const updatedGroup = next.groups.find((g) => g.id === target.groupId);
    if (updatedGroup) {
      enqueueCloudWrite((client, uidValue) =>
        clearGroupMessagesRemote(client, uidValue, target.groupId, updatedGroup.messages)
      );
    }
  };

  const resetThread = (soulId: string) => {
    const soul = stateRef.current.souls.find((s) => s.id === soulId);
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

    const next = commitState((prev) => ({
      ...prev,
      threads: {
        ...prev.threads,
        [soulId]: greetingMsg,
      },
    }));
    setSoulHasOlder(soulId, false);
    syncCacheForSoul(next, soulId, { hasOlderMessages: false });

    enqueueCloudWrite((client, uidValue) =>
      clearSoulMessages(client, uidValue, soulId, greetingMsg)
    );
  };

  const clearGroupMessages = (groupId: string) => {
    const next = commitState((prev) => ({
      ...prev,
      groups: prev.groups.map((g) =>
        g.id === groupId ? { ...g, messages: [], updatedAt: Date.now() } : g
      ),
    }));

    const grp = next.groups.find((g) => g.id === groupId);
    enqueueCloudWrite(async (client, uidValue) => {
      await clearGroupMessagesRemote(client, uidValue, groupId, []);
      if (grp) {
        await upsertGroup(client, uidValue, grp);
      }
    });
  };

  const addMemories = (items: Array<Omit<MemoryItem, 'id' | 'createdAt'>>) => {
    if (!items.length) return;
    const now = Date.now();
    const created: MemoryItem[] = items.map((item) => ({
      ...item,
      id: uid('mem'),
      createdAt: now,
    }));
    const next = commitState((prev) => ({
      ...prev,
      memories: [...created, ...prev.memories],
    }));
    for (const sid of new Set(created.map((m) => m.soulId))) {
      syncCacheForSoul(next, sid);
    }
    enqueueCloudWrite((client, uidValue) => upsertMemories(client, uidValue, created));
  };

  const toggleMemoryPin = (memoryId: string) => {
    const next = commitState((prev) => ({
      ...prev,
      memories: prev.memories.map((m) =>
        m.id === memoryId ? { ...m, pinned: !m.pinned } : m
      ),
    }));
    const updated = next.memories.find((m) => m.id === memoryId);
    if (updated) {
      syncCacheForSoul(next, updated.soulId);
      enqueueCloudWrite((client, uidValue) => upsertMemories(client, uidValue, [updated]));
    }
  };

  const deleteMemory = (memoryId: string) => {
    const existingMem = stateRef.current.memories.find((m) => m.id === memoryId);
    const next = commitState((prev) => ({
      ...prev,
      memories: prev.memories.filter((m) => m.id !== memoryId),
    }));
    if (existingMem) {
      syncCacheForSoul(next, existingMem.soulId);
    }
    enqueueCloudWrite((client, uidValue) => deleteMemoryRow(client, uidValue, memoryId));
  };

  const clearSoulMemories = (soulId: string) => {
    const next = commitState((prev) => ({
      ...prev,
      memories: prev.memories.filter((m) => m.soulId !== soulId),
    }));
    syncCacheForSoul(next, soulId);
    enqueueCloudWrite((client, uidValue) => clearSoulMemoriesRemote(client, uidValue, soulId));
  };

  const updateMindMap = (soulId: string, patch: MindMapPatch) => {
    const now = Date.now();
    const next = commitState((prev) => ({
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

    syncCacheForSoul(next, soulId);
    const target = next.souls.find((s) => s.id === soulId);
    if (target) {
      enqueueCloudWrite(async (client, uidValue) => {
        await upsertMindMap(client, uidValue, soulId, target.mindMap);
        await upsertSoul(client, uidValue, target);
      });
    }
  };

  const resetMindMap = (soulId: string) => {
    const now = Date.now();
    const next = commitState((prev) => ({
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

    syncCacheForSoul(next, soulId);
    const target = next.souls.find((s) => s.id === soulId);
    if (target) {
      enqueueCloudWrite(async (client, uidValue) => {
        await upsertMindMap(client, uidValue, soulId, target.mindMap);
        await upsertSoul(client, uidValue, target);
      });
    }
  };

  const addDiaryEntry = (entry: Omit<DiaryEntry, 'id' | 'createdAt'>) => {
    const created: DiaryEntry = { ...entry, id: uid('diary'), createdAt: Date.now() };
    const next = commitState((prev) => ({
      ...prev,
      diaries: [created, ...prev.diaries],
    }));
    syncCacheForSoul(next, created.soulId);
    enqueueCloudWrite((client, uidValue) => upsertDiaryEntry(client, uidValue, created));
  };

  const deleteDiaryEntry = (id: string) => {
    const existingDiary = stateRef.current.diaries.find((d) => d.id === id);
    const next = commitState((prev) => ({
      ...prev,
      diaries: prev.diaries.filter((d) => d.id !== id),
    }));
    if (existingDiary) {
      syncCacheForSoul(next, existingDiary.soulId);
    }
    enqueueCloudWrite((client, uidValue) => deleteDiaryRow(client, uidValue, id));
  };

  const addJournal = (entry: Omit<JournalEntry, 'id' | 'createdAt'>) => {
    const created: JournalEntry = { ...entry, id: uid('jour'), createdAt: Date.now() };
    const next = commitState((prev) => ({
      ...prev,
      journals: [created, ...prev.journals],
    }));
    invalidateCacheForJournalTarget(next, created.soulId);
    enqueueCloudWrite((client, uidValue) => upsertJournals(client, uidValue, [created]));
  };

  const toggleJournalPinned = (journalId: string) => {
    const next = commitState((prev) => ({
      ...prev,
      journals: prev.journals.map((j) =>
        j.id === journalId ? { ...j, pinnedAlways: !j.pinnedAlways } : j
      ),
    }));
    const updated = next.journals.find((j) => j.id === journalId);
    if (updated) {
      invalidateCacheForJournalTarget(next, updated.soulId);
      enqueueCloudWrite((client, uidValue) => upsertJournals(client, uidValue, [updated]));
    }
  };

  const deleteJournal = (journalId: string) => {
    const existingJournal = stateRef.current.journals.find((j) => j.id === journalId);
    const next = commitState((prev) => ({
      ...prev,
      journals: prev.journals.filter((j) => j.id !== journalId),
    }));
    if (existingJournal) {
      invalidateCacheForJournalTarget(next, existingJournal.soulId);
    }
    enqueueCloudWrite((client, uidValue) => deleteJournalRow(client, uidValue, journalId));
  };

  const addCalendarEvent = (ev: Omit<CalendarEvent, 'id'>) => {
    const created: CalendarEvent = { ...ev, id: uid('cal') };
    const next = commitState((prev) => ({
      ...prev,
      calendarEvents: [created, ...prev.calendarEvents],
    }));
    syncCacheForSoul(next, created.soulId);
    enqueueCloudWrite((client, uidValue) => upsertCalendarEvent(client, uidValue, created));
  };

  const deleteCalendarEvent = (id: string) => {
    const existingEv = stateRef.current.calendarEvents.find((c) => c.id === id);
    const next = commitState((prev) => ({
      ...prev,
      calendarEvents: prev.calendarEvents.filter((c) => c.id !== id),
    }));
    if (existingEv) {
      syncCacheForSoul(next, existingEv.soulId);
    }
    enqueueCloudWrite((client, uidValue) => deleteCalendarEventRow(client, uidValue, id));
  };

  const upsertGoogleCalendarEvents = (soulId: string, googleEvents: CalendarEvent[]) => {
    const next = commitState((prev) => {
      const preserved = prev.calendarEvents.filter(
        (ev) => !(ev.soulId === soulId && ev.source === 'google')
      );
      return {
        ...prev,
        calendarEvents: [...googleEvents, ...preserved],
      };
    });
    syncCacheForSoul(next, soulId);
    enqueueCloudWrite((client, uidValue) =>
      replaceGoogleCalendarEventsRemote(client, uidValue, soulId, googleEvents)
    );
  };

  const replaceEntireState = (nextState: unknown) => {
    const migrated = migrateLegacyState(nextState, INITIAL_SOUL_ENGINE_STATE);
    const scope = getSoulCacheScope(userIdRef.current);
    const evictedIds = invalidateAllCachedSoulBundles(scope);
    bumpAllSoulMutationEpochs(
      scope,
      Array.from(new Set([...migrated.souls.map((s) => s.id), ...evictedIds]))
    );
    hasOlderMessagesBySoulRef.current = {};
    setHasOlderMessagesBySoul({});
    stateRef.current = migrated;
    setState(migrated);
    if (migrated.activeSoulId) {
      syncCacheForSoul(migrated, migrated.activeSoulId, {
        bumpEpoch: false,
        hasOlderMessages: false,
      });
    }
    enqueueCloudWrite((client, uidValue) =>
      syncFullBackupSnapshotToCloud(client, uidValue, migrated)
    );
  };

  const createGroupRoom = (room: Omit<GroupRoom, 'id' | 'messages' | 'updatedAt'>) => {
    const newRoom: GroupRoom = {
      ...room,
      id: uid('group'),
      messages: [],
      updatedAt: Date.now(),
    };
    const next = commitState((prev) => ({
      ...prev,
      groups: [newRoom, ...prev.groups],
      activeGroupId: newRoom.id,
    }));
    enqueueCloudWrite((client, uidValue) => upsertGroup(client, uidValue, newRoom));
    scheduleSettingsSync(next);
    return newRoom;
  };

  const updateGroupRoom = (groupId: string, patch: Partial<GroupRoom>) => {
    const next = commitState((prev) => ({
      ...prev,
      groups: prev.groups.map((g) => (g.id === groupId ? { ...g, ...patch } : g)),
    }));
    const grp = next.groups.find((g) => g.id === groupId);
    if (grp) {
      enqueueCloudWrite((client, uidValue) => upsertGroup(client, uidValue, grp));
    }
  };

  const deleteGroupRoom = (groupId: string) => {
    const next = commitState((prev) => ({
      ...prev,
      groups: prev.groups.filter((g) => g.id !== groupId),
      activeGroupId: prev.activeGroupId === groupId ? null : prev.activeGroupId,
    }));
    enqueueCloudWrite((client, uidValue) => deleteGroupCascade(client, uidValue, groupId));
    scheduleSettingsSync(next);
  };

  const selectPersona = (id: string) => {
    const next = commitState((prev) => ({ ...prev, activePersonaId: id }));
    scheduleSettingsSync(next);
  };

  const addPersona = (p: Omit<UserPersona, 'id'>) => {
    const created: UserPersona = { ...p, id: uid('persona') };
    const next = commitState((prev) => ({
      ...prev,
      personas: [...prev.personas, created],
      activePersonaId: created.id,
    }));
    enqueueCloudWrite((client, uidValue) => upsertPersona(client, uidValue, created));
    scheduleSettingsSync(next);
    return created;
  };

  const updatePersona = (patch: Partial<UserPersona>, id?: string) => {
    let targetId = '';
    const next = commitState((prev) => {
      targetId = id || prev.activePersonaId;
      return {
        ...prev,
        personas: prev.personas.map((p) => (p.id === targetId ? { ...p, ...patch } : p)),
      };
    });
    const updated = next.personas.find((p) => p.id === targetId);
    if (updated) {
      enqueueCloudWrite((client, uidValue) => upsertPersona(client, uidValue, updated));
    }
  };

  const deletePersona = (id: string) => {
    let deleted = false;
    const next = commitState((prev) => {
      if (prev.personas.length <= 1) return prev;
      deleted = true;
      const remaining = prev.personas.filter((p) => p.id !== id);
      return {
        ...prev,
        personas: remaining,
        activePersonaId: prev.activePersonaId === id ? remaining[0].id : prev.activePersonaId,
      };
    });
    if (deleted) {
      enqueueCloudWrite((client, uidValue) => deletePersonaRow(client, uidValue, id));
      scheduleSettingsSync(next);
    }
  };

  const addShortcut = (s: Omit<ChatShortcut, 'id'>) => {
    const created: ChatShortcut = { ...s, id: uid('sc') };
    commitState((prev) => ({
      ...prev,
      shortcuts: [...prev.shortcuts, created],
    }));
    enqueueCloudWrite((client, uidValue) => upsertChatShortcut(client, uidValue, created));
  };

  const deleteShortcut = (id: string) => {
    commitState((prev) => ({
      ...prev,
      shortcuts: prev.shortcuts.filter((s) => s.id !== id),
    }));
    enqueueCloudWrite((client, uidValue) => deleteChatShortcutRow(client, uidValue, id));
  };

  const updateSettings = (patch: Partial<AppSettings>) => {
    const next = commitState((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...patch },
    }));
    scheduleSettingsSync(next);
  };

  const getSafePersonalHub = (prev: SoulEngineState): PersonalContextHubState =>
    prev.personalContext || {
      icsCalendar: { url: '', label: '', cachedEvents: [] },
      github: { username: '', token: '' },
      localNotes: [],
      customWebhook: { url: '', bearerToken: '' },
    };

  const updateIcsConfig = (patch: Partial<IcsCalendarConfig>) => {
    const next = commitState((prev) => {
      const hub = getSafePersonalHub(prev);
      return {
        ...prev,
        personalContext: {
          ...hub,
          icsCalendar: { ...hub.icsCalendar, ...patch },
        },
      };
    });
    scheduleSettingsSync(next);
  };

  const updateGitHubConfig = (patch: Partial<GitHubConnectorConfig>) => {
    const next = commitState((prev) => {
      const hub = getSafePersonalHub(prev);
      return {
        ...prev,
        personalContext: {
          ...hub,
          github: { ...hub.github, ...patch },
        },
      };
    });
    // Only sync non-secret fields (username / lastSynced); token stays strictly local
    if (patch.username !== undefined || patch.lastSynced !== undefined) {
      scheduleSettingsSync(next);
    }
  };

  const addLocalNote = (note: LocalNoteFile) => {
    commitState((prev) => {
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
    commitState((prev) => {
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
    const next = commitState((prev) => {
      const hub = getSafePersonalHub(prev);
      return {
        ...prev,
        personalContext: {
          ...hub,
          customWebhook: { ...hub.customWebhook, ...patch },
        },
      };
    });
    // Only sync non-secret URL/timestamp; bearerToken stays strictly local
    if (patch.url !== undefined || patch.lastSynced !== undefined) {
      scheduleSettingsSync(next);
    }
  };

  const importSoulWithExtras = (payload: {
    soul: Omit<Soul, 'id' | 'createdAt' | 'updatedAt'>;
    journals?: Array<Omit<JournalEntry, 'id' | 'soulId' | 'createdAt'>>;
    memories?: Array<Omit<MemoryItem, 'id' | 'soulId' | 'createdAt'>>;
    diaries?: Array<Omit<DiaryEntry, 'id' | 'soulId' | 'createdAt'>>;
    calendarEvents?: Array<Omit<CalendarEvent, 'id' | 'soulId'>>;
  }) => {
    const created = saveSoul(payload.soul);
    const now = Date.now();
    const createdJournals: JournalEntry[] = (payload.journals || []).map((j) => ({
      ...j,
      id: uid('jour'),
      soulId: created.id,
      createdAt: now,
    }));
    const createdMemories: MemoryItem[] = (payload.memories || []).map((m) => ({
      ...m,
      id: uid('mem'),
      soulId: created.id,
      createdAt: now,
    }));
    const createdDiaries: DiaryEntry[] = (payload.diaries || []).map((d) => ({
      ...d,
      id: uid('diary'),
      soulId: created.id,
      createdAt: now,
    }));
    const createdCalendarEvents: CalendarEvent[] = (payload.calendarEvents || []).map((ev) => ({
      ...ev,
      id: uid('cal'),
      soulId: created.id,
    }));

    const next = commitState((prev) => ({
      ...prev,
      journals: [...createdJournals, ...prev.journals],
      memories: [...createdMemories, ...prev.memories],
      diaries: [...createdDiaries, ...prev.diaries],
      calendarEvents: [...createdCalendarEvents, ...prev.calendarEvents],
    }));
    syncCacheForSoul(next, created.id, { hasOlderMessages: false });

    if (
      createdJournals.length > 0 ||
      createdMemories.length > 0 ||
      createdDiaries.length > 0 ||
      createdCalendarEvents.length > 0
    ) {
      enqueueCloudWrite(async (client, uidValue) => {
        if (createdJournals.length > 0) {
          await upsertJournals(client, uidValue, createdJournals);
        }
        if (createdMemories.length > 0) {
          await upsertMemories(client, uidValue, createdMemories);
        }
        for (const diary of createdDiaries) {
          await upsertDiaryEntry(client, uidValue, diary);
        }
        for (const ev of createdCalendarEvents) {
          await upsertCalendarEvent(client, uidValue, ev);
        }
      });
    }
    return created;
  };

  return {
    state,
    activeSoul,
    activeGroup,
    activePersona,
    cloudSync,
    hasOlderMessages: Boolean(activeSoul && hasOlderMessagesBySoul[activeSoul.id]),
    isLoadingOlderMessages: Boolean(activeSoul && loadingOlderSoulId === activeSoul.id),
    loadOlderMessages,
    retryCloudSync: syncWithCloud,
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
