import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Calendar,
  ChevronDown,
  ChevronRight,
  Clock,
  ImagePlus,
  LogOut,
  Pin,
  Plus,
  RefreshCw,
  Sliders,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import type {
  CalendarEvent,
  ChatMessage,
  DiaryEntry,
  Doll,
  GroupRoom,
  JournalEntry,
} from '../types/doll';
import { buildTimeAwarenessContext } from '../utils/memoryEngine';
import { GoogleSignInButton } from './GoogleSignInButton';
import type { PendingCalendarAction } from './ConfirmCalendarModal';
import { DollAvatar } from './DollAvatar';

interface ControlCenterSidebarProps {
  dolls: Doll[];
  activeDoll: Doll;
  groups: GroupRoom[];
  activeGroup: GroupRoom | null;
  messages: ChatMessage[];
  journals: JournalEntry[];
  diaries: DiaryEntry[];
  calendarEvents: CalendarEvent[];
  calendarUserEmail: string | null;
  isSyncingCalendar: boolean;
  isGeneratingDiary: boolean;
  onSelectDoll: (dollId: string) => void;
  onSelectGroup: (groupId: string) => void;
  onCreateDoll: () => void;
  onCreateGroup: () => void;
  onUpdateDollPatch: (dollId: string, patch: Partial<Doll>) => void;
  onUpdateGroupRoom: (groupId: string, patch: Partial<GroupRoom>) => void;
  onAddJournal: (entry: Omit<JournalEntry, 'id' | 'createdAt'>) => void;
  onToggleJournalPin: (id: string) => void;
  onDeleteJournal: (id: string) => void;
  onGenerateDiaryNow: () => void;
  onGoogleSignIn: () => void;
  onGoogleSignOut: () => void;
  onSyncGoogleCalendar: () => void;
  onRequestCalendarAction: (action: PendingCalendarAction) => void;
}

export const ControlCenterSidebar: React.FC<ControlCenterSidebarProps> = ({
  dolls,
  activeDoll,
  groups,
  activeGroup,
  messages,
  journals,
  diaries,
  calendarEvents,
  calendarUserEmail,
  isSyncingCalendar,
  isGeneratingDiary,
  onSelectDoll,
  onSelectGroup,
  onCreateDoll,
  onCreateGroup,
  onUpdateDollPatch,
  onUpdateGroupRoom,
  onAddJournal,
  onToggleJournalPin,
  onDeleteJournal,
  onGenerateDiaryNow,
  onGoogleSignIn,
  onGoogleSignOut,
  onSyncGoogleCalendar,
  onRequestCalendarAction,
}) => {
  const [rosterTab, setRosterTab] = useState<'dolls' | 'groups'>(activeGroup ? 'groups' : 'dolls');
  const [loreOpen, setLoreOpen] = useState(true);
  const [schedulerOpen, setSchedulerOpen] = useState(true);

  const [showAddJournal, setShowAddJournal] = useState(false);
  const [jTitle, setJTitle] = useState('');
  const [jKeywords, setJKeywords] = useState('');
  const [jContent, setJContent] = useState('');
  const [jGlobal, setJGlobal] = useState(false);
  const [jPhoto, setJPhoto] = useState<string | undefined>(undefined);

  const [evTitle, setEvTitle] = useState('');
  const [evTime, setEvTime] = useState('');

  const dollJournals = useMemo(
    () => journals.filter((j) => j.dollId === activeDoll.id || j.dollId === 'global'),
    [journals, activeDoll.id]
  );

  const dollDiaries = useMemo(
    () => diaries.filter((d) => d.dollId === activeDoll.id),
    [diaries, activeDoll.id]
  );

  const dollEvents = useMemo(
    () => calendarEvents.filter((c) => c.dollId === activeDoll.id),
    [calendarEvents, activeDoll.id]
  );

  const timeAwareness = useMemo(
    () =>
      buildTimeAwarenessContext({
        lastMessageAt: messages[messages.length - 1]?.createdAt,
        sleepStart: activeDoll.proactive.sleepStart,
        wakeTime: activeDoll.proactive.wakeTime,
        calendarEvents: dollEvents,
      }),
    [messages, activeDoll.proactive.sleepStart, activeDoll.proactive.wakeTime, dollEvents]
  );

  const handleJournalPhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setJPhoto(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleCreateJournal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!jTitle.trim() || !jContent.trim()) return;
    onAddJournal({
      dollId: jGlobal ? 'global' : activeDoll.id,
      title: jTitle.trim(),
      keywords: jKeywords
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean),
      content: jContent.trim(),
      photoUrl: jPhoto,
      pinnedAlways: false,
    });
    setJTitle('');
    setJKeywords('');
    setJContent('');
    setJPhoto(undefined);
    setShowAddJournal(false);
  };

  const handleAddEventClick = (e: React.FormEvent) => {
    e.preventDefault();
    if (!evTitle.trim()) return;
    const iso = evTime
      ? new Date(evTime).toISOString()
      : new Date(Date.now() + 3600000).toISOString();
    onRequestCalendarAction({
      type: 'create',
      title: evTitle.trim(),
      dateTimeISO: iso,
      notes: `Shared reminder with ${activeDoll.name}`,
      syncToGoogle: Boolean(calendarUserEmail && activeDoll.proactive.googleCalendarSync),
    });
    setEvTitle('');
    setEvTime('');
  };

  const updateProactive = (patch: Partial<Doll['proactive']>) => {
    onUpdateDollPatch(activeDoll.id, {
      proactive: { ...activeDoll.proactive, ...patch },
    });
  };

  return (
    <aside className="hidden lg:flex flex-col w-76 shrink-0 border-r border-[#E6E1DA] dark:border-[#272730] bg-[#F5F1EB] dark:bg-[#16161B] text-[#1A1715] dark:text-[#F2F2F5] overflow-hidden">
      {/* Segmented Characters / Groups Tab */}
      <div className="p-3 border-b border-[#E6E1DA] dark:border-[#272730] space-y-2.5 shrink-0">
        <div className="grid grid-cols-2 rounded-xl bg-black/5 dark:bg-[#0E0E11] p-1 border border-transparent dark:border-[#272730]">
          <button
            type="button"
            onClick={() => setRosterTab('dolls')}
            className={`min-h-[34px] rounded-lg text-xs font-semibold transition-colors ${
              rosterTab === 'dolls'
                ? 'bg-white dark:bg-[#1C1C22] text-[#1A1715] dark:text-[#F2F2F5] shadow-sm'
                : 'text-[#6B635B] dark:text-[#9898A6]'
            }`}
          >
            Characters ({dolls.length})
          </button>
          <button
            type="button"
            onClick={() => setRosterTab('groups')}
            className={`min-h-[34px] rounded-lg text-xs font-semibold transition-colors ${
              rosterTab === 'groups'
                ? 'bg-white dark:bg-[#1C1C22] text-[#1A1715] dark:text-[#F2F2F5] shadow-sm'
                : 'text-[#6B635B] dark:text-[#9898A6]'
            }`}
          >
            Groups ({groups.length})
          </button>
        </div>

        <div className="flex items-center justify-between px-1">
          <span className="text-[11px] font-medium text-[#6B635B] dark:text-[#9898A6]">
            {rosterTab === 'dolls' ? '1-on-1 Companions' : 'Group Scenes & Turn Director'}
          </span>
          <button
            type="button"
            onClick={rosterTab === 'dolls' ? onCreateDoll : onCreateGroup}
            aria-label={rosterTab === 'dolls' ? 'Create new Doll' : 'Create new group chat'}
            className="px-2 py-1 rounded-lg bg-[#D94A56]/15 text-[#D94A56] text-[11px] font-semibold flex items-center gap-1 hover:bg-[#D94A56]/25"
          >
            <Plus className="w-3 h-3" />
            New
          </button>
        </div>
      </div>

      {/* Scrollable Control Stack */}
      <div className="flex-1 overflow-y-auto divide-y divide-[#E6E1DA] dark:divide-[#272730]">
        {/* Characters OR Groups Roster List */}
        <div className="p-2.5 space-y-1">
          {rosterTab === 'dolls' ? (
            dolls.map((doll) => {
              const selected = !activeGroup && activeDoll.id === doll.id;
              return (
                <button
                  key={doll.id}
                  type="button"
                  onClick={() => onSelectDoll(doll.id)}
                  className={`w-full p-2 rounded-xl flex items-center gap-2.5 text-left transition-colors ${
                    selected
                      ? 'bg-white dark:bg-[#1C1C22] border border-[#E6E1DA] dark:border-[#343440]'
                      : 'hover:bg-black/5 dark:hover:bg-white/5 border border-transparent'
                  }`}
                >
                  <DollAvatar name={doll.name} src={doll.avatarUrl} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold truncate">{doll.name}</div>
                    <div className="text-[11px] text-[#6B635B] dark:text-[#9898A6] truncate">
                      {doll.tagline}
                    </div>
                  </div>
                </button>
              );
            })
          ) : (
            <div className="space-y-2">
              {groups.map((room) => {
                const selected = activeGroup?.id === room.id;
                return (
                  <button
                    key={room.id}
                    type="button"
                    onClick={() => onSelectGroup(room.id)}
                    className={`w-full p-2.5 rounded-xl flex items-center gap-2.5 text-left transition-colors ${
                      selected
                        ? 'bg-white dark:bg-[#1C1C22] border border-[#E6E1DA] dark:border-[#343440]'
                        : 'hover:bg-black/5 dark:hover:bg-white/5 border border-transparent'
                    }`}
                  >
                    <div className="h-8 w-8 rounded-lg bg-[#D94A56]/15 text-[#D94A56] flex items-center justify-center shrink-0">
                      <Users className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold truncate">{room.title}</div>
                      <div className="text-[11px] text-[#6B635B] dark:text-[#9898A6] truncate">
                        {room.dollIds.length} Dolls · {room.turnMode}
                      </div>
                    </div>
                  </button>
                );
              })}

              {activeGroup && (
                <div className="rounded-xl border border-[#E6E1DA] dark:border-[#272730] bg-white dark:bg-[#0E0E11] p-2.5 space-y-2 text-[11px]">
                  <div className="font-semibold text-[#D94A56] flex items-center gap-1.5">
                    <Sliders className="w-3 h-3" />
                    Group Controls
                  </div>
                  <label className="block space-y-1">
                    <span className="text-[#6B635B] dark:text-[#9898A6]">Group Backstory</span>
                    <textarea
                      rows={2}
                      value={activeGroup.backstory}
                      onChange={(e) =>
                        onUpdateGroupRoom(activeGroup.id, { backstory: e.target.value })
                      }
                      className="w-full rounded-lg border border-[#E6E1DA] dark:border-[#272730] bg-transparent p-1.5"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[#6B635B] dark:text-[#9898A6]">Group Directives</span>
                    <input
                      type="text"
                      value={activeGroup.directive}
                      onChange={(e) =>
                        onUpdateGroupRoom(activeGroup.id, { directive: e.target.value })
                      }
                      className="w-full rounded-lg border border-[#E6E1DA] dark:border-[#272730] bg-transparent px-2 py-1"
                    />
                  </label>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Lorebooks, Journals, Auto-Diary & Shared Key Notes Accordion */}
        <section className="p-3 space-y-2.5">
          <button
            type="button"
            onClick={() => setLoreOpen((v) => !v)}
            className="w-full flex items-center justify-between text-xs font-semibold"
          >
            <span className="flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5 text-[#D94A56]" />
              Lorebooks & Journals ({dollJournals.length})
            </span>
            {loreOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
          </button>

          {loreOpen && (
            <div className="space-y-2.5 text-xs">
              {/* Editable Shared Notes */}
              <div>
                <label
                  htmlFor="ctrl-shared-notes"
                  className="block text-[11px] text-[#6B635B] dark:text-[#9898A6] mb-1"
                >
                  Shared Key Notes
                </label>
                <textarea
                  id="ctrl-shared-notes"
                  rows={2}
                  value={activeDoll.sharedNotes}
                  onChange={(e) => onUpdateDollPatch(activeDoll.id, { sharedNotes: e.target.value })}
                  placeholder="Ongoing projects, inside jokes, shared reminders..."
                  className="w-full rounded-xl border border-[#E6E1DA] dark:border-[#272730] bg-white dark:bg-[#0E0E11] p-2 text-[11px]"
                />
              </div>

              {/* Automated Daily Diary toggle + action */}
              <div className="rounded-xl border border-[#E6E1DA] dark:border-[#272730] bg-white dark:bg-[#0E0E11] p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-[11px] font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={activeDoll.proactive.autoDiaryEnabled}
                      onChange={(e) => updateProactive({ autoDiaryEnabled: e.target.checked })}
                      className="accent-[#D94A56]"
                    />
                    Auto Daily Diary ({dollDiaries.length})
                  </label>
                  <button
                    type="button"
                    onClick={onGenerateDiaryNow}
                    disabled={isGeneratingDiary}
                    className="px-2 py-1 rounded-lg bg-[#D94A56]/15 text-[#D94A56] text-[10px] font-semibold flex items-center gap-1"
                  >
                    <Sparkles className="w-3 h-3" />
                    {isGeneratingDiary ? 'Writing...' : 'Write Now'}
                  </button>
                </div>
                {dollDiaries[0] && (
                  <p className="text-[10px] text-[#6B635B] dark:text-[#9898A6] line-clamp-2">
                    Latest ({dollDiaries[0].dateStr}): {dollDiaries[0].entry}
                  </p>
                )}
              </div>

              {/* Keyword Journals List */}
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-[#6B635B] dark:text-[#9898A6]">
                  Keyword & Global Entries
                </span>
                <button
                  type="button"
                  onClick={() => setShowAddJournal((s) => !s)}
                  className="text-[11px] font-semibold text-[#D94A56]"
                >
                  {showAddJournal ? 'Close' : '+ Add Entry'}
                </button>
              </div>

              {showAddJournal && (
                <form
                  onSubmit={handleCreateJournal}
                  className="rounded-xl border border-[#E6E1DA] dark:border-[#272730] bg-white dark:bg-[#0E0E11] p-2.5 space-y-2"
                >
                  <input
                    type="text"
                    value={jTitle}
                    onChange={(e) => setJTitle(e.target.value)}
                    placeholder="Title..."
                    className="w-full rounded-lg border border-[#E6E1DA] dark:border-[#272730] bg-transparent px-2 py-1 text-[11px]"
                  />
                  <input
                    type="text"
                    value={jKeywords}
                    onChange={(e) => setJKeywords(e.target.value)}
                    placeholder="Keywords (comma separated)"
                    className="w-full rounded-lg border border-[#E6E1DA] dark:border-[#272730] bg-transparent px-2 py-1 text-[11px]"
                  />
                  <textarea
                    rows={2}
                    value={jContent}
                    onChange={(e) => setJContent(e.target.value)}
                    placeholder="Lore details..."
                    className="w-full rounded-lg border border-[#E6E1DA] dark:border-[#272730] bg-transparent p-1.5 text-[11px]"
                  />
                  <div className="flex items-center justify-between text-[11px]">
                    <label className="flex items-center gap-1 cursor-pointer text-[#6B635B] dark:text-[#9898A6]">
                      <ImagePlus className="w-3.5 h-3.5 text-[#D94A56]" />
                      <span>{jPhoto ? 'Photo ready' : 'Photo'}</span>
                      <input type="file" accept="image/*" onChange={handleJournalPhoto} className="hidden" />
                    </label>
                    <label className="flex items-center gap-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={jGlobal}
                        onChange={(e) => setJGlobal(e.target.checked)}
                        className="accent-[#D94A56]"
                      />
                      Global
                    </label>
                    <button
                      type="submit"
                      className="px-2.5 py-1 rounded-lg bg-[#D94A56] text-white font-semibold"
                    >
                      Save
                    </button>
                  </div>
                </form>
              )}

              <div className="space-y-1.5 max-h-40 overflow-y-auto pr-0.5">
                {dollJournals.map((entry) => (
                  <div
                    key={entry.id}
                    className="rounded-xl border border-[#E6E1DA] dark:border-[#272730] bg-white dark:bg-[#0E0E11] p-2 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-semibold text-[11px] truncate">
                        {entry.dollId === 'global' ? 'Global · ' : ''}
                        {entry.title}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onToggleJournalPin(entry.id)}
                          aria-label={`Pin ${entry.title}`}
                          className={`p-0.5 rounded ${entry.pinnedAlways ? 'text-[#D94A56]' : 'text-[#9898A6]'}`}
                        >
                          <Pin className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteJournal(entry.id)}
                          aria-label={`Delete ${entry.title}`}
                          className="p-0.5 text-[#9898A6] hover:text-red-400"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                    {entry.photoUrl && (
                      <img
                        src={entry.photoUrl}
                        alt={entry.title}
                        className="h-14 w-full object-cover rounded-lg"
                      />
                    )}
                    <p className="text-[10px] text-[#6B635B] dark:text-[#9898A6] line-clamp-2">
                      {entry.content}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Scheduler, Outreach, Time Awareness & Google Calendar Sync Dock */}
        <section className="p-3 space-y-2.5">
          <button
            type="button"
            onClick={() => setSchedulerOpen((v) => !v)}
            className="w-full flex items-center justify-between text-xs font-semibold"
          >
            <span className="flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-[#D94A56]" />
              Scheduler & Calendar Sync
            </span>
            {schedulerOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
          </button>

          {schedulerOpen && (
            <div className="space-y-2.5 text-[11px]">
              {/* Live Time & Conflict Indicator */}
              <div className="rounded-xl border border-[#E6E1DA] dark:border-[#272730] bg-white dark:bg-[#0E0E11] p-2.5 space-y-1">
                <div className="text-[#6B635B] dark:text-[#C5C5D2] leading-snug">
                  {timeAwareness.summaryLine}
                </div>
                {timeAwareness.conflicts.length > 0 && (
                  <div className="flex items-start gap-1.5 text-amber-500 pt-1">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{timeAwareness.conflicts[0]}</span>
                  </div>
                )}
              </div>

              {/* Check-In Frequency & Quiet Hours */}
              <div className="rounded-xl border border-[#E6E1DA] dark:border-[#272730] bg-white dark:bg-[#0E0E11] p-2.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-medium">Check-In Frequency</span>
                  <select
                    value={activeDoll.proactive.frequencyMinutes}
                    onChange={(e) =>
                      updateProactive({ frequencyMinutes: Number(e.target.value) })
                    }
                    aria-label="Proactive check-in frequency"
                    className="rounded-lg border border-[#E6E1DA] dark:border-[#272730] bg-transparent px-1.5 py-0.5 text-[11px]"
                  >
                    <option value={0}>Off</option>
                    <option value={1}>1 min (Live)</option>
                    <option value={15}>15 min</option>
                    <option value={60}>60 min</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <label className="space-y-0.5">
                    <span className="text-[10px] text-[#9898A6]">Quiet Start</span>
                    <input
                      type="time"
                      value={activeDoll.proactive.quietStart}
                      onChange={(e) => updateProactive({ quietStart: e.target.value })}
                      className="w-full rounded-lg border border-[#E6E1DA] dark:border-[#272730] bg-transparent px-1.5 py-1 text-[10px]"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-[10px] text-[#9898A6]">Quiet End</span>
                    <input
                      type="time"
                      value={activeDoll.proactive.quietEnd}
                      onChange={(e) => updateProactive({ quietEnd: e.target.value })}
                      className="w-full rounded-lg border border-[#E6E1DA] dark:border-[#272730] bg-transparent px-1.5 py-1 text-[10px]"
                    />
                  </label>
                </div>

                {/* Unprompted Voice Notes / Selfies / Calls Toggles */}
                <div className="grid grid-cols-3 gap-1 pt-1">
                  {(
                    [
                      ['allowVoiceNotes', 'Voice'],
                      ['allowSelfies', 'Selfie'],
                      ['allowCalls', 'Calls'],
                    ] as const
                  ).map(([field, label]) => (
                    <label
                      key={field}
                      className={`flex items-center justify-center gap-1 py-1 rounded-lg border cursor-pointer text-[10px] font-medium ${
                        activeDoll.proactive[field]
                          ? 'border-[#D94A56] bg-[#D94A56]/15 text-[#D94A56]'
                          : 'border-[#E6E1DA] dark:border-[#272730] text-[#9898A6]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={activeDoll.proactive[field]}
                        onChange={(e) => updateProactive({ [field]: e.target.checked })}
                        className="sr-only"
                      />
                      {label}
                    </label>
                  ))}
                </div>
              </div>

              {/* Google Calendar Two-Way Sync */}
              <div className="rounded-xl border border-[#E6E1DA] dark:border-[#272730] bg-white dark:bg-[#0E0E11] p-2.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-[#D94A56]" />
                    Google Calendar
                  </span>
                  {calendarUserEmail && (
                    <button
                      type="button"
                      onClick={onGoogleSignOut}
                      aria-label="Disconnect Google Calendar"
                      className="text-[10px] text-[#9898A6] hover:text-[#D94A56] flex items-center gap-1"
                    >
                      <LogOut className="w-3 h-3" />
                      Disconnect
                    </button>
                  )}
                </div>

                {!calendarUserEmail ? (
                  <GoogleSignInButton onClick={onGoogleSignIn} label="Connect Google Calendar" />
                ) : (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[10px] text-[#9898A6]">
                      <span className="truncate">{calendarUserEmail}</span>
                      <button
                        type="button"
                        onClick={onSyncGoogleCalendar}
                        disabled={isSyncingCalendar}
                        className="text-[#D94A56] font-semibold flex items-center gap-1 shrink-0"
                      >
                        <RefreshCw className={`w-3 h-3 ${isSyncingCalendar ? 'animate-spin' : ''}`} />
                        Sync
                      </button>
                    </div>
                    <label className="flex items-center gap-1.5 text-[10px] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={activeDoll.proactive.googleCalendarSync}
                        onChange={(e) =>
                          updateProactive({ googleCalendarSync: e.target.checked })
                        }
                        className="accent-[#D94A56]"
                      />
                      <span>Two-way sync new reminders with Google Calendar</span>
                    </label>
                  </div>
                )}

                <form onSubmit={handleAddEventClick} className="space-y-1.5 pt-1">
                  <input
                    type="text"
                    value={evTitle}
                    onChange={(e) => setEvTitle(e.target.value)}
                    placeholder="Add shared schedule reminder..."
                    className="w-full rounded-lg border border-[#E6E1DA] dark:border-[#272730] bg-transparent px-2 py-1 text-[11px]"
                  />
                  <div className="flex gap-1">
                    <input
                      type="datetime-local"
                      value={evTime}
                      onChange={(e) => setEvTime(e.target.value)}
                      className="flex-1 rounded-lg border border-[#E6E1DA] dark:border-[#272730] bg-transparent px-1.5 py-1 text-[10px]"
                    />
                    <button
                      type="submit"
                      disabled={!evTitle.trim()}
                      className="px-2.5 py-1 rounded-lg bg-[#D94A56] text-white font-semibold text-[10px] disabled:opacity-40"
                    >
                      Add
                    </button>
                  </div>
                </form>

                {dollEvents.length > 0 && (
                  <div className="space-y-1 max-h-28 overflow-y-auto pt-1">
                    {dollEvents.slice(0, 4).map((ev) => (
                      <div
                        key={ev.id}
                        className="flex items-center justify-between gap-1 rounded-lg bg-black/5 dark:bg-[#16161B] px-2 py-1 text-[10px]"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-medium">
                            {ev.source === 'google' ? 'GCal · ' : ''}
                            {ev.title}
                          </div>
                          <div className="font-mono-tabular text-[#9898A6]">
                            {new Date(ev.dateTimeISO).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            onRequestCalendarAction({
                              type: 'delete',
                              title: ev.title,
                              dateTimeISO: ev.dateTimeISO,
                              eventId: ev.id,
                              googleEventId: ev.googleEventId,
                              syncToGoogle: Boolean(ev.googleEventId),
                            })
                          }
                          aria-label={`Remove ${ev.title}`}
                          className="p-1 text-[#9898A6] hover:text-red-400 shrink-0"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </aside>
  );
};
