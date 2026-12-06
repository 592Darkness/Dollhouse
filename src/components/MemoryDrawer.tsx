import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Brain,
  Calendar,
  Download,
  ImagePlus,
  NotebookPen,
  Pin,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CalendarEvent,
  ChatMessage,
  DiaryEntry,
  Doll,
  JournalEntry,
  MemoryCategory,
  MemoryItem,
  MemoryTier,
} from '../types/doll';
import {
  estimateContextTokens,
  getActiveMessageText,
  matchJournalEntries,
} from '../utils/memoryEngine';

interface MemoryDrawerProps {
  doll: Doll;
  messages: ChatMessage[];
  memories: MemoryItem[];
  diaries: DiaryEntry[];
  journals: JournalEntry[];
  calendarEvents: CalendarEvent[];
  isConsolidating: boolean;
  isGeneratingDiary: boolean;
  onConsolidateNow: () => void;
  onGenerateDiaryNow: () => void;
  onDeleteDiary: (id: string) => void;
  onAddMemory: (item: Omit<MemoryItem, 'id' | 'createdAt'>) => void;
  onToggleMemoryPin: (memoryId: string) => void;
  onDeleteMemory: (memoryId: string) => void;
  onAddJournal: (entry: Omit<JournalEntry, 'id' | 'createdAt'>) => void;
  onToggleJournalPin: (journalId: string) => void;
  onDeleteJournal: (journalId: string) => void;
  onAddCalendarEvent: (ev: Omit<CalendarEvent, 'id'>) => void;
  onDeleteCalendarEvent: (id: string) => void;
  onUpdateDollPatch: (dollId: string, patch: Partial<Doll>) => void;
  onUpdateMindMap: (
    dollId: string,
    mindMap: { currentMood: string; currentGoal: string; dynamicWithUser: string }
  ) => void;
  onCloseMobile?: () => void;
}

type MemorySubTab = 'ltm' | 'diary' | 'journals' | 'calendar';

export const MemoryDrawer: React.FC<MemoryDrawerProps> = ({
  doll,
  messages,
  memories,
  diaries,
  journals,
  calendarEvents,
  isConsolidating,
  isGeneratingDiary,
  onConsolidateNow,
  onGenerateDiaryNow,
  onDeleteDiary,
  onAddMemory,
  onToggleMemoryPin,
  onDeleteMemory,
  onAddJournal,
  onToggleJournalPin,
  onDeleteJournal,
  onAddCalendarEvent,
  onDeleteCalendarEvent,
  onUpdateDollPatch,
  onUpdateMindMap,
  onCloseMobile,
}) => {
  const [subTab, setSubTab] = useState<MemorySubTab>('ltm');
  const [search, setSearch] = useState('');
  const [tierFilter, setTierFilter] = useState<'all' | MemoryTier>('all');

  // New Memory form
  const [memSummary, setMemSummary] = useState('');
  const [memCategory, setMemCategory] = useState<MemoryCategory>('episode');
  const [memTier, setMemTier] = useState<MemoryTier>('long');
  const [memImportance, setMemImportance] = useState<1 | 2 | 3>(2);
  const [memPinned, setMemPinned] = useState(false);

  // New Journal form
  const [jourTitle, setJourTitle] = useState('');
  const [jourKeywords, setJourKeywords] = useState('');
  const [jourContent, setJourContent] = useState('');
  const [jourPhotoUrl, setJourPhotoUrl] = useState('');
  const [jourScope, setJourScope] = useState<'doll' | 'global'>('doll');
  const [jourPinned, setJourPinned] = useState(false);

  // Calendar event form
  const [calTitle, setCalTitle] = useState('');
  const [calWhen, setCalWhen] = useState(() => new Date(Date.now() + 3600000).toISOString().slice(0, 16));
  const [calNotes, setCalNotes] = useState('');

  const dollMemories = useMemo(
    () =>
      memories
        .filter((m) => m.dollId === doll.id)
        .filter((m) => (tierFilter === 'all' ? true : (m.tier || 'long') === tierFilter))
        .filter((m) =>
          search.trim() ? m.summary.toLowerCase().includes(search.toLowerCase()) : true
        ),
    [memories, doll.id, search, tierFilter]
  );

  const dollDiaries = useMemo(
    () => diaries.filter((d) => d.dollId === doll.id),
    [diaries, doll.id]
  );

  const dollJournals = useMemo(
    () =>
      journals
        .filter((j) => j.dollId === doll.id || j.dollId === 'global')
        .filter((j) =>
          search.trim()
            ? j.title.toLowerCase().includes(search.toLowerCase()) ||
              j.keywords.some((k) => k.toLowerCase().includes(search.toLowerCase()))
            : true
        ),
    [journals, doll.id, search]
  );

  const dollCalendar = useMemo(
    () => calendarEvents.filter((c) => c.dollId === doll.id),
    [calendarEvents, doll.id]
  );

  const recentText = useMemo(
    () => messages.slice(-4).map((m) => getActiveMessageText(m)).join('\n'),
    [messages]
  );

  const triggeredJournals = useMemo(
    () => matchJournalEntries(journals, recentText, doll.id, 6),
    [journals, recentText, doll.id]
  );

  const estimatedPromptTokens = useMemo(() => {
    const baseText = [
      doll.backstory,
      doll.keyMemories,
      doll.learnedContext,
      doll.sharedNotes,
      recentText,
    ].join('\n');
    return estimateContextTokens(baseText);
  }, [doll, recentText]);

  const handleAddMemorySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!memSummary.trim()) return;
    onAddMemory({
      dollId: doll.id,
      summary: memSummary.trim(),
      category: memCategory,
      tier: memTier,
      importance: memImportance,
      pinned: memPinned,
    });
    setMemSummary('');
    setMemPinned(false);
  };

  const handleJournalPhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setJourPhotoUrl(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleAddJournalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!jourTitle.trim() || !jourContent.trim()) return;
    onAddJournal({
      dollId: jourScope === 'global' ? 'global' : doll.id,
      title: jourTitle.trim(),
      keywords: jourKeywords
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean),
      content: jourContent.trim(),
      ...(jourPhotoUrl ? { photoUrl: jourPhotoUrl } : {}),
      pinnedAlways: jourPinned,
    });
    setJourTitle('');
    setJourKeywords('');
    setJourContent('');
    setJourPhotoUrl('');
    setJourPinned(false);
  };

  const handleAddCalendarSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!calTitle.trim()) return;
    onAddCalendarEvent({
      dollId: doll.id,
      title: calTitle.trim(),
      dateTimeISO: new Date(calWhen).toISOString(),
      notes: calNotes.trim(),
    });
    setCalTitle('');
    setCalNotes('');
  };

  const exportCalendarICS = () => {
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Dollhouse//Shared Schedule//EN'];
    for (const ev of dollCalendar) {
      const start = new Date(ev.dateTimeISO).toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
      lines.push(
        'BEGIN:VEVENT',
        `UID:${ev.id}@dollhouse`,
        `DTSTART:${start}`,
        `SUMMARY:${doll.name}: ${ev.title}`,
        `DESCRIPTION:${ev.notes || ''}`,
        'END:VEVENT'
      );
    }
    lines.push('END:VCALENDAR');
    const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${doll.name.toLowerCase().replace(/\s+/g, '_')}_schedule.ics`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col h-full bg-[#FAF8F5] dark:bg-[#141312]">
      {/* Header */}
      <div className="shrink-0 px-4 py-3 border-b border-[#E6E1DA] dark:border-[#2A2624] flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-display text-base font-semibold truncate">
            {doll.name} · Memory & Mind
          </h3>
          <p className="text-xs text-[#6B635B] dark:text-[#A1988E] font-mono-tabular">
            {memories.filter((m) => m.dollId === doll.id).length} Memories · {dollDiaries.length} Diaries · ~{estimatedPromptTokens} tok
          </p>
        </div>
        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close memory inspector"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl hover:bg-black/5 dark:hover:bg-white/5"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Sub-navigation */}
      <div className="px-3 pt-2 pb-2 flex items-center gap-1 border-b border-[#E6E1DA] dark:border-[#2A2624] overflow-x-auto">
        {(
          [
            ['ltm', 'Memory'],
            ['diary', 'Diary'],
            ['journals', 'Journals'],
            ['calendar', 'Schedule'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setSubTab(key)}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              subTab === key
                ? 'bg-[#C85A44] dark:bg-[#E0735D] text-white'
                : 'text-[#6B635B] dark:text-[#A1988E] hover:bg-black/5 dark:hover:bg-white/5'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {(subTab === 'ltm' || subTab === 'journals') && (
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#6B635B] dark:text-[#A1988E]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={subTab === 'ltm' ? 'Filter memories...' : 'Filter journals or keywords...'}
              aria-label="Search memory records"
              className="w-full min-h-[38px] rounded-xl border border-[#E6E1DA] dark:border-[#2E2A27] bg-white dark:bg-[#1A1817] pl-9 pr-3 text-xs"
            />
          </div>
        )}

        {subTab === 'ltm' && (
          <>
            <button
              type="button"
              onClick={onConsolidateNow}
              disabled={isConsolidating || messages.length < 2}
              className="w-full min-h-[42px] px-4 rounded-xl bg-[#1A1715] dark:bg-[#F4EFEA] text-white dark:text-[#111010] text-xs font-semibold flex items-center justify-center gap-2 hover:opacity-90 disabled:opacity-40"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {isConsolidating ? 'Consolidating Multi-Tier Memory...' : 'Consolidate Chat into Memory'}
            </button>

            {/* Tier filter pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto">
              {(
                [
                  ['all', 'All Tiers'],
                  ['cascaded', 'Cascaded'],
                  ['long', 'Long-Term'],
                  ['medium', 'Medium'],
                ] as const
              ).map(([tier, label]) => (
                <button
                  key={tier}
                  type="button"
                  onClick={() => setTierFilter(tier)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium shrink-0 ${
                    tierFilter === tier
                      ? 'bg-black/10 dark:bg-white/15 font-semibold'
                      : 'text-[#6B635B] dark:text-[#A1988E]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Learned Context & Shared Notes */}
            <div className="rounded-2xl border border-[#E6E1DA] dark:border-[#2E2A27] bg-white dark:bg-[#1A1817] p-3.5 space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold">
                <Brain className="w-3.5 h-3.5 text-[#C85A44]" />
                Learned Context & Shared Notes
              </div>
              <textarea
                rows={2}
                value={doll.learnedContext}
                onChange={(e) => onUpdateDollPatch(doll.id, { learnedContext: e.target.value })}
                placeholder="Auto-updated evolving context about your dynamic..."
                aria-label="Learned Context"
                className="w-full rounded-xl border border-[#E6E1DA] dark:border-[#2E2A27] bg-[#FAF8F5] dark:bg-[#121010] p-2 text-xs"
              />
              <textarea
                rows={2}
                value={doll.sharedNotes}
                onChange={(e) => onUpdateDollPatch(doll.id, { sharedNotes: e.target.value })}
                placeholder="Shared notes between you and this Doll..."
                aria-label="Shared Notes"
                className="w-full rounded-xl border border-[#E6E1DA] dark:border-[#2E2A27] bg-[#FAF8F5] dark:bg-[#121010] p-2 text-xs"
              />
            </div>

            <form
              onSubmit={handleAddMemorySubmit}
              className="rounded-2xl border border-[#E6E1DA] dark:border-[#2E2A27] bg-white dark:bg-[#1A1817] p-3.5 space-y-2.5"
            >
              <label htmlFor="new-mem-summary" className="block text-xs font-semibold">
                Add Tiered Memory
              </label>
              <textarea
                id="new-mem-summary"
                rows={2}
                value={memSummary}
                onChange={(e) => setMemSummary(e.target.value)}
                placeholder="e.g. You both planned to test out that downtown espresso spot."
                className="w-full rounded-xl border border-[#E6E1DA] dark:border-[#2E2A27] bg-[#FAF8F5] dark:bg-[#121010] p-2.5 text-xs"
              />
              <div className="grid grid-cols-3 gap-1.5">
                <select
                  value={memTier}
                  onChange={(e) => setMemTier(e.target.value as MemoryTier)}
                  aria-label="Memory tier"
                  className="rounded-lg border border-[#E6E1DA] dark:border-[#2E2A27] bg-[#FAF8F5] dark:bg-[#121010] px-1.5 py-1.5 text-[11px]"
                >
                  <option value="medium">Medium</option>
                  <option value="long">Long</option>
                  <option value="cascaded">Cascaded</option>
                </select>
                <select
                  value={memCategory}
                  onChange={(e) => setMemCategory(e.target.value as MemoryCategory)}
                  aria-label="Memory category"
                  className="rounded-lg border border-[#E6E1DA] dark:border-[#2E2A27] bg-[#FAF8F5] dark:bg-[#121010] px-1.5 py-1.5 text-[11px]"
                >
                  <option value="episode">Episode</option>
                  <option value="fact">Fact</option>
                  <option value="preference">Preference</option>
                  <option value="relationship">Relation</option>
                </select>
                <select
                  value={memImportance}
                  onChange={(e) => setMemImportance(Number(e.target.value) as 1 | 2 | 3)}
                  aria-label="Memory importance"
                  className="rounded-lg border border-[#E6E1DA] dark:border-[#2E2A27] bg-[#FAF8F5] dark:bg-[#121010] px-1.5 py-1.5 text-[11px]"
                >
                  <option value={1}>Casual</option>
                  <option value={2}>Notable</option>
                  <option value={3}>Core</option>
                </select>
              </div>
              <div className="flex items-center justify-between gap-2 pt-0.5">
                <label className="flex items-center gap-1.5 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={memPinned}
                    onChange={(e) => setMemPinned(e.target.checked)}
                    className="accent-[#C85A44]"
                  />
                  Pin always
                </label>
                <button
                  type="submit"
                  disabled={!memSummary.trim()}
                  className="px-3.5 py-1.5 rounded-lg bg-[#C85A44] dark:bg-[#E0735D] text-white text-xs font-semibold flex items-center gap-1 disabled:opacity-40"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Save
                </button>
              </div>
            </form>

            <div className="space-y-2.5">
              {dollMemories.map((m) => (
                <div
                  key={m.id}
                  className="rounded-2xl border border-[#E6E1DA] dark:border-[#2E2A27] bg-white dark:bg-[#1A1817] p-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] text-[#6B635B] dark:text-[#A1988E]">
                    <span>
                      {(m.tier || 'long').toUpperCase()} · {m.category}
                      {m.pinned ? ' · Pinned' : ''}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onToggleMemoryPin(m.id)}
                        aria-label={m.pinned ? 'Unpin memory' : 'Pin memory'}
                        className={`p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 ${
                          m.pinned ? 'text-[#C85A44] dark:text-[#E0735D]' : ''
                        }`}
                      >
                        <Pin className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteMemory(m.id)}
                        aria-label="Delete memory"
                        className="p-1.5 rounded-lg hover:bg-red-500/10 hover:text-red-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <p className="text-xs leading-relaxed">{m.summary}</p>
                </div>
              ))}
            </div>
          </>
        )}

        {subTab === 'diary' && (
          <div className="space-y-3">
            <button
              type="button"
              onClick={onGenerateDiaryNow}
              disabled={isGeneratingDiary}
              className="w-full min-h-[42px] px-4 rounded-xl bg-[#C85A44] dark:bg-[#E0735D] text-white text-xs font-semibold flex items-center justify-center gap-2 disabled:opacity-40"
            >
              <NotebookPen className="w-3.5 h-3.5" />
              {isGeneratingDiary ? 'Writing Daily Diary...' : `Generate Today's Diary Entry`}
            </button>

            {dollDiaries.length === 0 ? (
              <p className="text-xs text-[#6B635B] dark:text-[#A1988E] py-4 text-center">
                No automated daily diary entries yet.
              </p>
            ) : (
              dollDiaries.map((d) => (
                <article
                  key={d.id}
                  className="rounded-2xl border border-[#E6E1DA] dark:border-[#2E2A27] bg-white dark:bg-[#1A1817] p-3.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-semibold">{d.title}</div>
                      <div className="text-[11px] text-[#6B635B] dark:text-[#A1988E]">
                        {d.dateStr} · Mood: {d.mood}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteDiary(d.id)}
                      aria-label="Delete diary entry"
                      className="p-1.5 rounded-lg hover:bg-red-500/10 hover:text-red-500"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <p className="text-xs text-[#4A433D] dark:text-[#C5BDB4] leading-relaxed">
                    {d.entry}
                  </p>
                </article>
              ))
            )}
          </div>
        )}

        {subTab === 'journals' && (
          <>
            <form
              onSubmit={handleAddJournalSubmit}
              className="rounded-2xl border border-[#E6E1DA] dark:border-[#2E2A27] bg-white dark:bg-[#1A1817] p-3.5 space-y-2.5"
            >
              <div className="text-xs font-semibold flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5" />
                Add Keyword Journal / Lorebook + Photo
              </div>
              <input
                type="text"
                value={jourTitle}
                onChange={(e) => setJourTitle(e.target.value)}
                placeholder="Entry title (e.g. Studio Desk)"
                className="w-full rounded-xl border border-[#E6E1DA] dark:border-[#2E2A27] bg-[#FAF8F5] dark:bg-[#121010] px-3 py-2 text-xs"
              />
              <input
                type="text"
                value={jourKeywords}
                onChange={(e) => setJourKeywords(e.target.value)}
                placeholder="Keywords, comma-separated (e.g. guitar, desk, studio)"
                className="w-full rounded-xl border border-[#E6E1DA] dark:border-[#2E2A27] bg-[#FAF8F5] dark:bg-[#121010] px-3 py-2 text-xs"
              />
              <textarea
                rows={2}
                value={jourContent}
                onChange={(e) => setJourContent(e.target.value)}
                placeholder="Lore injected automatically whenever a keyword appears in chat..."
                className="w-full rounded-xl border border-[#E6E1DA] dark:border-[#2E2A27] bg-[#FAF8F5] dark:bg-[#121010] p-2.5 text-xs"
              />
              <div className="flex items-center gap-2">
                <label className="px-3 py-1.5 rounded-lg border border-[#E6E1DA] dark:border-[#2E2A27] text-xs cursor-pointer flex items-center gap-1.5">
                  <ImagePlus className="w-3.5 h-3.5" />
                  <span>{jourPhotoUrl ? 'Photo Attached' : 'Attach Photo'}</span>
                  <input type="file" accept="image/*" onChange={handleJournalPhoto} className="hidden" />
                </label>
                {jourPhotoUrl && (
                  <img
                    src={jourPhotoUrl}
                    alt="Journal attachment preview"
                    className="h-8 w-8 rounded-lg object-cover"
                  />
                )}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <select
                    value={jourScope}
                    onChange={(e) => setJourScope(e.target.value as 'doll' | 'global')}
                    aria-label="Journal scope"
                    className="rounded-lg border border-[#E6E1DA] dark:border-[#2E2A27] bg-[#FAF8F5] dark:bg-[#121010] px-2 py-1 text-xs"
                  >
                    <option value="doll">{doll.name} only</option>
                    <option value="global">Global (All Dolls)</option>
                  </select>
                  <label className="flex items-center gap-1 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={jourPinned}
                      onChange={(e) => setJourPinned(e.target.checked)}
                      className="accent-[#C85A44]"
                    />
                    Always on
                  </label>
                </div>
                <button
                  type="submit"
                  disabled={!jourTitle.trim() || !jourContent.trim()}
                  className="px-3 py-1.5 rounded-lg bg-[#C85A44] dark:bg-[#E0735D] text-white text-xs font-semibold flex items-center gap-1 disabled:opacity-40"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add
                </button>
              </div>
            </form>

            <div className="space-y-2.5">
              {dollJournals.map((j) => {
                const isTriggered = triggeredJournals.some((t) => t.id === j.id);
                return (
                  <div
                    key={j.id}
                    className="rounded-2xl border border-[#E6E1DA] dark:border-[#2E2A27] bg-white dark:bg-[#1A1817] p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">{j.title}</div>
                        <div className="text-[11px] text-[#6B635B] dark:text-[#A1988E] truncate">
                          {j.dollId === 'global' ? 'Global' : doll.name} ·{' '}
                          {j.keywords.join(', ') || 'No keywords'}
                          {isTriggered ? ' · Triggered' : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onToggleJournalPin(j.id)}
                          aria-label="Toggle always active journal"
                          className={`p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 ${
                            j.pinnedAlways ? 'text-[#C85A44] dark:text-[#E0735D]' : ''
                          }`}
                        >
                          <Pin className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteJournal(j.id)}
                          aria-label={`Delete journal ${j.title}`}
                          className="p-1.5 rounded-lg hover:bg-red-500/10 hover:text-red-500"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    {j.photoUrl && (
                      <img
                        src={j.photoUrl}
                        alt={j.title}
                        className="w-full max-h-36 rounded-xl object-cover"
                      />
                    )}
                    <p className="text-xs text-[#6B635B] dark:text-[#C5BDB4] leading-relaxed">
                      {j.content}
                    </p>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {subTab === 'calendar' && (
          <div className="space-y-4">
            {/* Shared Schedule */}
            <form
              onSubmit={handleAddCalendarSubmit}
              className="rounded-2xl border border-[#E6E1DA] dark:border-[#2E2A27] bg-white dark:bg-[#1A1817] p-3.5 space-y-2.5"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-[#C85A44]" />
                  Shared Calendar with {doll.name}
                </span>
                {dollCalendar.length > 0 && (
                  <button
                    type="button"
                    onClick={exportCalendarICS}
                    className="text-[11px] font-medium text-[#C85A44] flex items-center gap-1"
                  >
                    <Download className="w-3 h-3" />
                    .ICS
                  </button>
                )}
              </div>
              <input
                type="text"
                value={calTitle}
                onChange={(e) => setCalTitle(e.target.value)}
                placeholder="Event title (e.g. Evening check-in call)"
                className="w-full rounded-xl border border-[#E6E1DA] dark:border-[#2E2A27] bg-[#FAF8F5] dark:bg-[#121010] px-3 py-2 text-xs"
              />
              <input
                type="datetime-local"
                value={calWhen}
                onChange={(e) => setCalWhen(e.target.value)}
                className="w-full rounded-xl border border-[#E6E1DA] dark:border-[#2E2A27] bg-[#FAF8F5] dark:bg-[#121010] px-3 py-2 text-xs"
              />
              <input
                type="text"
                value={calNotes}
                onChange={(e) => setCalNotes(e.target.value)}
                placeholder="Optional notes..."
                className="w-full rounded-xl border border-[#E6E1DA] dark:border-[#2E2A27] bg-[#FAF8F5] dark:bg-[#121010] px-3 py-2 text-xs"
              />
              <button
                type="submit"
                disabled={!calTitle.trim()}
                className="w-full py-2 rounded-xl bg-[#C85A44] dark:bg-[#E0735D] text-white text-xs font-semibold disabled:opacity-40"
              >
                Add to Shared Schedule
              </button>
            </form>

            <div className="space-y-2">
              {dollCalendar.map((ev) => (
                <div
                  key={ev.id}
                  className="rounded-2xl border border-[#E6E1DA] dark:border-[#2E2A27] bg-white dark:bg-[#1A1817] p-3 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{ev.title}</div>
                    <div className="text-[11px] text-[#6B635B] dark:text-[#A1988E]">
                      {new Date(ev.dateTimeISO).toLocaleString([], {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteCalendarEvent(ev.id)}
                    aria-label="Delete calendar event"
                    className="p-1.5 rounded-lg hover:bg-red-500/10 hover:text-red-500"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            {/* Quick Mind Map Editor */}
            <div className="rounded-2xl border border-[#E6E1DA] dark:border-[#2E2A27] bg-white dark:bg-[#1A1817] p-3.5 space-y-2.5">
              <div className="text-xs font-semibold">Internal Mind Map</div>
              <input
                type="text"
                value={doll.mindMap.currentMood}
                onChange={(e) =>
                  onUpdateMindMap(doll.id, { ...doll.mindMap, currentMood: e.target.value })
                }
                placeholder="Mood"
                className="w-full rounded-xl border border-[#E6E1DA] dark:border-[#2E2A27] bg-[#FAF8F5] dark:bg-[#121010] px-2.5 py-1.5 text-xs"
              />
              <input
                type="text"
                value={doll.mindMap.currentGoal}
                onChange={(e) =>
                  onUpdateMindMap(doll.id, { ...doll.mindMap, currentGoal: e.target.value })
                }
                placeholder="Current goal"
                className="w-full rounded-xl border border-[#E6E1DA] dark:border-[#2E2A27] bg-[#FAF8F5] dark:bg-[#121010] px-2.5 py-1.5 text-xs"
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
