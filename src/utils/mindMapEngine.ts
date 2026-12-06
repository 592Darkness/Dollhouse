import type {
  MindMapEvolutionEntry,
  MindMapLayerKey,
  MindMapState,
} from '../types/soul';

export interface MindMapPatch {
  coreBeliefs?: string[];
  emotionalTrajectory?: string;
  activeGoals?: string[];
  resolvedGoals?: string[];
  relationshipDynamic?: string;
  openThreads?: string[];
  resolvedThreads?: string[];
  learnedFacts?: string[];
  evolutionSummary?: string;
}

function cleanUniqueList(items: unknown, maxLen: number): string[] {
  if (!Array.isArray(items)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    const val = String(raw || '').trim();
    if (!val) continue;
    const key = val.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(val);
    if (out.length >= maxLen) break;
  }
  return out;
}

export function createEmptyMindMap(now = Date.now()): MindMapState {
  return {
    coreBeliefs: [],
    emotionalTrajectory: '',
    activeGoals: [],
    relationshipDynamic: '',
    openThreads: [],
    learnedFacts: [],
    evolutionLog: [],
    lastUpdatedAt: now,
  };
}

/**
 * Normalizes either a legacy 3-field mind map or a partial 6-layer mind map into
 * the full cumulative MindMapState without losing prior entries.
 */
export function normalizeMindMap(raw: unknown, now = Date.now()): MindMapState {
  const base = createEmptyMindMap(now);
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Record<string, unknown>;

  const coreBeliefs = cleanUniqueList(obj.coreBeliefs, 16);
  const activeGoals = cleanUniqueList(
    Array.isArray(obj.activeGoals)
      ? obj.activeGoals
      : typeof obj.currentGoal === 'string' && obj.currentGoal.trim()
        ? [obj.currentGoal.trim()]
        : [],
    12
  );
  const openThreads = cleanUniqueList(obj.openThreads, 12);
  const learnedFacts = cleanUniqueList(obj.learnedFacts, 24);

  const emotionalTrajectory =
    typeof obj.emotionalTrajectory === 'string' && obj.emotionalTrajectory.trim()
      ? obj.emotionalTrajectory.trim()
      : typeof obj.currentMood === 'string'
        ? obj.currentMood.trim()
        : '';

  const relationshipDynamic =
    typeof obj.relationshipDynamic === 'string' && obj.relationshipDynamic.trim()
      ? obj.relationshipDynamic.trim()
      : typeof obj.dynamicWithUser === 'string'
        ? obj.dynamicWithUser.trim()
        : '';

  const evolutionLog: MindMapEvolutionEntry[] = Array.isArray(obj.evolutionLog)
    ? obj.evolutionLog
        .filter((e): e is Record<string, unknown> => Boolean(e && typeof e === 'object'))
        .map((e, idx) => ({
          id: typeof e.id === 'string' && e.id ? e.id : `mm-${now}-${idx}`,
          timestamp: typeof e.timestamp === 'number' ? e.timestamp : now,
          summary: String(e.summary || '').trim(),
          layersChanged: Array.isArray(e.layersChanged)
            ? (e.layersChanged.filter((k) => typeof k === 'string') as MindMapLayerKey[])
            : [],
        }))
        .filter((e) => e.summary)
        .slice(0, 30)
    : [];

  return {
    coreBeliefs,
    emotionalTrajectory,
    activeGoals,
    relationshipDynamic,
    openThreads,
    learnedFacts,
    evolutionLog,
    lastUpdatedAt: typeof obj.lastUpdatedAt === 'number' ? obj.lastUpdatedAt : now,
  };
}

function mergeLists(
  existing: string[],
  additions: string[] | undefined,
  removals: string[] | undefined,
  maxItems: number
): { merged: string[]; changed: boolean; addedCount: number } {
  const removeKeys = new Set((removals || []).map((r) => r.trim().toLowerCase()).filter(Boolean));
  const seen = new Set<string>();
  const next: string[] = [];

  for (const item of existing) {
    const clean = item.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (removeKeys.has(key) || seen.has(key)) continue;
    seen.add(key);
    next.push(clean);
  }

  let addedCount = 0;
  for (const raw of additions || []) {
    const clean = String(raw || '').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key) || removeKeys.has(key)) continue;
    seen.add(key);
    next.push(clean);
    addedCount += 1;
  }

  const trimmed = next.slice(-maxItems);
  const changed =
    addedCount > 0 ||
    trimmed.length !== existing.length ||
    trimmed.some((v, i) => v !== existing[i]);

  return { merged: trimmed, changed, addedCount };
}

/**
 * Cumulatively merges new conversation insights into the Soul's 6-layer Mind Map
 * without wiping prior beliefs, goals, open threads, or learned facts.
 */
export function mergeCumulativeMindMap(
  prevInput: MindMapState | unknown,
  patch: MindMapPatch,
  now = Date.now()
): MindMapState {
  const prev = normalizeMindMap(prevInput, now);
  const layersChanged: MindMapLayerKey[] = [];

  const beliefsRes = mergeLists(prev.coreBeliefs, patch.coreBeliefs, undefined, 16);
  if (beliefsRes.changed) layersChanged.push('coreBeliefs');

  const goalsRes = mergeLists(prev.activeGoals, patch.activeGoals, patch.resolvedGoals, 12);
  if (goalsRes.changed) layersChanged.push('activeGoals');

  const threadsRes = mergeLists(prev.openThreads, patch.openThreads, patch.resolvedThreads, 12);
  if (threadsRes.changed) layersChanged.push('openThreads');

  const factsRes = mergeLists(prev.learnedFacts, patch.learnedFacts, undefined, 24);
  if (factsRes.changed) layersChanged.push('learnedFacts');

  let emotionalTrajectory = prev.emotionalTrajectory;
  const nextMood = (patch.emotionalTrajectory || '').trim();
  if (nextMood && nextMood.toLowerCase() !== prev.emotionalTrajectory.toLowerCase()) {
    emotionalTrajectory = nextMood;
    layersChanged.push('emotionalTrajectory');
  }

  let relationshipDynamic = prev.relationshipDynamic;
  const nextDynamic = (patch.relationshipDynamic || '').trim();
  if (nextDynamic && nextDynamic.toLowerCase() !== prev.relationshipDynamic.toLowerCase()) {
    relationshipDynamic = nextDynamic;
    layersChanged.push('relationshipDynamic');
  }

  const evolutionLog = [...prev.evolutionLog];
  if (layersChanged.length > 0 || (patch.evolutionSummary && patch.evolutionSummary.trim())) {
    const fallbackParts: string[] = [];
    if (beliefsRes.addedCount > 0) fallbackParts.push(`+${beliefsRes.addedCount} belief`);
    if (goalsRes.addedCount > 0) fallbackParts.push(`+${goalsRes.addedCount} goal`);
    if (threadsRes.addedCount > 0) fallbackParts.push(`+${threadsRes.addedCount} open thread`);
    if (factsRes.addedCount > 0) fallbackParts.push(`+${factsRes.addedCount} learned fact`);
    if (layersChanged.includes('emotionalTrajectory')) fallbackParts.push('mood shift');
    if (layersChanged.includes('relationshipDynamic')) fallbackParts.push('dynamic evolved');

    const summary =
      (patch.evolutionSummary || '').trim() ||
      `Mind Map deepened (${fallbackParts.join(', ') || 'context refined'})`;

    evolutionLog.unshift({
      id: `mm-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: now,
      summary,
      layersChanged: layersChanged.length > 0 ? layersChanged : ['learnedFacts'],
    });
  }

  return {
    coreBeliefs: beliefsRes.merged,
    emotionalTrajectory,
    activeGoals: goalsRes.merged,
    relationshipDynamic,
    openThreads: threadsRes.merged,
    learnedFacts: factsRes.merged,
    evolutionLog: evolutionLog.slice(0, 30),
    lastUpdatedAt: layersChanged.length > 0 ? now : prev.lastUpdatedAt,
  };
}

export function formatMindMapPromptBlock(mindMap: MindMapState): string {
  const parts: string[] = [];
  if (mindMap.coreBeliefs.length > 0) {
    parts.push(`Core Beliefs & Anchors: ${mindMap.coreBeliefs.join(' | ')}`);
  }
  if (mindMap.emotionalTrajectory) {
    parts.push(`Emotional Trajectory: ${mindMap.emotionalTrajectory}`);
  }
  if (mindMap.activeGoals.length > 0) {
    parts.push(`Active Goals & Priorities: ${mindMap.activeGoals.join(' | ')}`);
  }
  if (mindMap.relationshipDynamic) {
    parts.push(`Relationship Dynamic: ${mindMap.relationshipDynamic}`);
  }
  if (mindMap.openThreads.length > 0) {
    parts.push(`Open Threads & Unresolved Topics: ${mindMap.openThreads.join(' | ')}`);
  }
  if (mindMap.learnedFacts.length > 0) {
    parts.push(`Learned User & World Context: ${mindMap.learnedFacts.join(' | ')}`);
  }
  return parts.length > 0 ? `\n[6-Layer Evolving Mind Map]\n${parts.join('\n')}` : '';
}
