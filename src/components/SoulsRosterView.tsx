import React, { useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Globe,
  Link2,
  MessageSquare,
  Plus,
  Search,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import type {
  CalendarEvent,
  DiaryEntry,
  GroupRoom,
  JournalEntry,
  MemoryItem,
  Soul,
} from '../types/soul';
import {
  buildFullSoulUploadTemplate,
  exportSoulCard,
  importCharacterCardFile,
  parseImportedCard,
  renderExportPngBlob,
} from '../utils/cardFormat';
import { resolveSoulPortraitStage } from '../data/starterPortraits';
import { ConfirmModal } from './ConfirmModal';
import { HelpTip } from './HelpTip';
import { SoulAvatar } from './SoulAvatar';

interface SoulsRosterViewProps {
  souls: Soul[];
  groups: GroupRoom[];
  journals: JournalEntry[];
  memories: MemoryItem[];
  diaries?: DiaryEntry[];
  calendarEvents?: CalendarEvent[];
  onSelectSoul: (soulId: string) => void;
  onSelectGroup: (groupId: string) => void;
  onCreateSoul: () => void;
  onEditSoul: (soul: Soul) => void;
  onDeleteSoul: (soulId: string) => void;
  onImportSoul: (payload: ReturnType<typeof parseImportedCard>) => void;
  onCreateGroup: () => void;
  onDeleteGroup: (groupId: string) => void;
  onOpenCommunity: () => void;
  onOpenInviteRoom: () => void;
}

export const SoulsRosterView: React.FC<SoulsRosterViewProps> = ({
  souls,
  groups,
  journals,
  memories,
  diaries = [],
  calendarEvents = [],
  onSelectSoul,
  onSelectGroup,
  onCreateSoul,
  onEditSoul,
  onDeleteSoul,
  onImportSoul,
  onCreateGroup,
  onDeleteGroup,
  onOpenCommunity,
  onOpenInviteRoom,
}) => {
  const [query, setQuery] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [copiedTemplate, setCopiedTemplate] = useState(false);
  const [pendingDeleteSoul, setPendingDeleteSoul] = useState<Soul | null>(null);
  const [pendingDeleteGroup, setPendingDeleteGroup] = useState<GroupRoom | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const filteredSouls = souls.filter(
    (s) =>
      s.name.toLowerCase().includes(query.toLowerCase()) ||
      s.tagline.toLowerCase().includes(query.toLowerCase()) ||
      s.traits.some((t) => t.label.toLowerCase().includes(query.toLowerCase()))
  );

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);
    try {
      const parsed = await importCharacterCardFile(file);
      onImportSoul(parsed);
    } catch (err) {
      setImportError((err as Error).message || 'Could not parse Character Card.');
    } finally {
      e.target.value = '';
    }
  };

  const handleExport = (soul: Soul) => {
    const card = exportSoulCard(soul, journals, memories, diaries, calendarEvents);
    const blob = new Blob([JSON.stringify(card, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${soul.name.toLowerCase().replace(/\s+/g, '_')}.soul.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportPng = async (soul: Soul) => {
    const blob = await renderExportPngBlob(soul, journals, memories, diaries, calendarEvents);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${soul.name.toLowerCase().replace(/\s+/g, '_')}.soul-card.png`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyTemplate = async () => {
    setImportError(null);
    try {
      const json = JSON.stringify(buildFullSoulUploadTemplate(), null, 2);
      await navigator.clipboard.writeText(json);
      setCopiedTemplate(true);
      window.setTimeout(() => setCopiedTemplate(false), 2000);
    } catch {
      setImportError('Could not copy JSON template to clipboard in this browser frame.');
    }
  };

  return (
    <div className="h-full overflow-y-auto px-4 sm:px-6 py-5 space-y-6">
      <div className="max-w-4xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-1.5">
            <h2 className="font-display text-2xl font-semibold tracking-tight">Souls & Rooms</h2>
            <HelpTip
              title="Souls & Group Rooms"
              body="Souls are your custom AI texting companions with evolving 6-layer Mind Maps, custom voices, and 2.5D living portraits. Import V2 cards or build from scratch."
            />
          </div>
          <p className="text-xs text-[#6B635B] dark:text-[#9898A6]">
            {souls.length} {souls.length === 1 ? 'Soul' : 'Souls'} ·{' '}
            {groups.length} {groups.length === 1 ? 'group chat' : 'group chats'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onCreateSoul}
            className="min-h-[42px] px-4 rounded-xl bg-[#D94A56] text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap hover:bg-[#C33B47]"
          >
            <Plus className="w-4 h-4" />
            New Soul
          </button>
          <button
            type="button"
            onClick={onOpenCommunity}
            className="min-h-[42px] px-3.5 rounded-xl border border-[#E6E1DA] dark:border-[#2C2C36] bg-white dark:bg-[#17171C] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap hover:border-[#D94A56]"
          >
            <Globe className="w-4 h-4" />
            Community
          </button>
          <button
            type="button"
            onClick={onOpenInviteRoom}
            className="min-h-[42px] px-3.5 rounded-xl border border-[#E6E1DA] dark:border-[#2C2C36] bg-white dark:bg-[#17171C] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap hover:border-[#D94A56]"
          >
            <Link2 className="w-4 h-4" />
            Invite Room
          </button>
          <button
            type="button"
            onClick={onCreateGroup}
            disabled={souls.length < 2}
            title={souls.length < 2 ? 'Create at least 2 Souls to start a group chat' : undefined}
            className="min-h-[42px] px-3.5 rounded-xl border border-[#E6E1DA] dark:border-[#2C2C36] bg-white dark:bg-[#17171C] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap hover:border-[#D94A56] disabled:opacity-45"
          >
            <Users className="w-4 h-4" />
            New Group
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[42px] px-3.5 rounded-xl border border-[#E6E1DA] dark:border-[#2C2C36] bg-white dark:bg-[#17171C] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 hover:border-[#D94A56]"
          >
            <Upload className="w-4 h-4" />
            Import
          </button>
          <button
            type="button"
            onClick={() => void handleCopyTemplate()}
            title="Copy full character upload JSON template"
            className="min-h-[42px] px-3.5 rounded-xl border border-[#E6E1DA] dark:border-[#2C2C36] bg-white dark:bg-[#17171C] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 hover:border-[#D94A56]"
          >
            {copiedTemplate ? (
              <Check className="w-4 h-4 text-emerald-400" />
            ) : (
              <Copy className="w-4 h-4 text-[#D94A56]" />
            )}
            <span>{copiedTemplate ? 'Copied Template' : 'Copy JSON Template'}</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,.png,application/json,image/png"
            onChange={handleImportFile}
            className="hidden"
          />
        </div>
      </div>

      {importError && (
        <div className="max-w-4xl mx-auto rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-400">
          {importError}
        </div>
      )}

      {souls.length === 0 ? (
        <div className="max-w-2xl mx-auto rounded-3xl border border-dashed border-[#E6E1DA] dark:border-[#2F2F3B] bg-white dark:bg-[#16161B] px-6 py-12 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#D94A56]/15 text-[#D94A56]">
            <Sparkles className="h-6 w-6" />
          </div>
          <div className="space-y-1.5">
            <h3 className="font-display text-xl font-semibold">Create your first Soul</h3>
            <p className="text-xs leading-relaxed text-[#6B635B] dark:text-[#9898A6] max-w-md mx-auto">
              Soul Engine starts clean with zero pre-made bots. Craft a companion in Guided Soul Studio, pick a starter template, or import an existing V2 character card.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={onCreateSoul}
              className="min-h-[44px] rounded-xl bg-[#D94A56] px-5 text-xs font-semibold text-white hover:bg-[#C33B47] flex items-center gap-1.5"
            >
              <Plus className="h-4 w-4" />
              Open Guided Soul Studio
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[44px] rounded-xl border border-[#E6E1DA] dark:border-[#2E2E3A] bg-white dark:bg-[#1E1E26] px-4 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Upload className="h-4 w-4" />
              Import .soul.json / PNG Card
            </button>
            <button
              type="button"
              onClick={() => void handleCopyTemplate()}
              className="min-h-[44px] rounded-xl border border-[#E6E1DA] dark:border-[#2E2E3A] bg-white dark:bg-[#1E1E26] px-4 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 hover:border-[#D94A56]"
            >
              {copiedTemplate ? (
                <Check className="h-4 w-4 text-emerald-400" />
              ) : (
                <Copy className="h-4 w-4 text-[#D94A56]" />
              )}
              <span>{copiedTemplate ? 'Copied Template' : 'Copy JSON Template'}</span>
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="max-w-4xl mx-auto relative">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#6B635B] dark:text-[#9898A6]" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search Souls by name, role, or trait..."
              aria-label="Search Souls"
              className="w-full min-h-[44px] rounded-2xl border border-[#E6E1DA] dark:border-[#2C2C36] bg-white dark:bg-[#17171C] pl-10 pr-4 text-sm"
            />
          </div>

          <div className="max-w-4xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredSouls.map((soul) => {
              const memCount = memories.filter((m) => m.soulId === soul.id).length;
              return (
                <article
                  key={soul.id}
                  className="rounded-2xl border border-[#E6E1DA] dark:border-[#2C2C36] bg-white dark:bg-[#17171C] p-4 flex flex-col justify-between gap-4"
                >
                  <div className="flex items-start gap-3.5">
                    <SoulAvatar
                      name={soul.name}
                      src={resolveSoulPortraitStage(soul).portraitSrc}
                      size="lg"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-display text-lg font-semibold truncate">{soul.name}</h3>
                        <button
                          type="button"
                          onClick={() => setPendingDeleteSoul(soul)}
                          aria-label={`Delete ${soul.name}`}
                          title={`Delete ${soul.name}`}
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#8E8E9E] hover:bg-red-500/15 hover:text-red-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <p className="text-xs text-[#6B635B] dark:text-[#9898A6] truncate">
                        {soul.tagline} · {soul.relationship}
                      </p>
                      <p className="mt-2 text-xs leading-relaxed text-[#4A433D] dark:text-[#C5C5D2] line-clamp-2">
                        {soul.backstory}
                      </p>
                      <p className="mt-2 text-[11px] text-[#6B635B] dark:text-[#9898A6] truncate">
                        {soul.traits.slice(0, 4).map((t) => t.label).join(' · ')}
                        {memCount > 0
                          ? ` · ${memCount} ${memCount === 1 ? 'memory' : 'memories'}`
                          : ''}
                      </p>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-[#E6E1DA] dark:border-[#25252E] flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectSoul(soul.id)}
                      className="min-h-[40px] px-4 rounded-xl bg-[#1A1715] dark:bg-[#F2F2F5] text-white dark:text-[#111010] text-xs font-semibold flex items-center gap-1.5 hover:opacity-90"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      Text
                    </button>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onEditSoul(soul)}
                        aria-label={`Customize ${soul.name}`}
                        className="min-h-[40px] px-3 rounded-xl text-xs font-medium hover:bg-black/5 dark:hover:bg-white/5 flex items-center gap-1.5"
                      >
                        <Sliders className="w-3.5 h-3.5" />
                        Studio
                      </button>
                      <button
                        type="button"
                        onClick={() => handleExport(soul)}
                        aria-label={`Export ${soul.name} JSON card`}
                        title="Export .soul.json Card"
                        className="min-h-[40px] px-2.5 flex items-center justify-center rounded-xl text-[11px] font-medium hover:bg-black/5 dark:hover:bg-white/5"
                      >
                        <Download className="w-3.5 h-3.5 mr-1" />
                        JSON
                      </button>
                      <button
                        type="button"
                        onClick={() => handleExportPng(soul)}
                        aria-label={`Export ${soul.name} PNG card`}
                        title="Export V2 PNG Card"
                        className="min-h-[40px] px-2.5 flex items-center justify-center rounded-xl text-[11px] font-medium hover:bg-black/5 dark:hover:bg-white/5"
                      >
                        PNG
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}

      <div className="max-w-4xl mx-auto space-y-3 pt-2">
        <div className="flex items-center gap-1.5">
          <h3 className="font-display text-lg font-semibold">Group Chats</h3>
          <HelpTip
            title="Autonomous Group Chats"
            body="Group chats coordinate multiple Souls together. Mention @SoulName or reply to a message to target someone, with a strict 3-message autonomous cap until you reply."
          />
        </div>
        {groups.length === 0 ? (
          <p className="text-xs text-[#6B635B] dark:text-[#9898A6]">
            {souls.length >= 2
              ? 'Create a group chat to text with multiple Souls together.'
              : 'Create at least two Souls to start an autonomous group chat.'}
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {groups.map((room) => {
              const memberNames = room.soulIds
                .map((id) => souls.find((s) => s.id === id)?.name)
                .filter(Boolean)
                .join(', ');
              return (
                <div
                  key={room.id}
                  className="rounded-2xl border border-[#E6E1DA] dark:border-[#2C2C36] bg-white dark:bg-[#17171C] p-4 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="font-display text-base font-semibold truncate">{room.title}</div>
                    <div className="text-xs text-[#6B635B] dark:text-[#9898A6] truncate">
                      {memberNames || 'No members'} · {room.turnMode} turns
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onSelectGroup(room.id)}
                      className="min-h-[40px] px-3.5 rounded-xl bg-[#D94A56] text-white text-xs font-semibold hover:bg-[#C33B47]"
                    >
                      Open
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingDeleteGroup(room)}
                      aria-label={`Delete group room ${room.title}`}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl hover:bg-red-500/10 hover:text-red-400"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <ConfirmModal
        open={Boolean(pendingDeleteSoul)}
        title={pendingDeleteSoul ? `Delete ${pendingDeleteSoul.name}?` : 'Delete Soul?'}
        description="Deleting this Soul permanently removes their chat thread, saved branches, memories, daily diaries, Soul-specific lore journals, and removes them from any group chats."
        confirmLabel="Delete Soul"
        onConfirm={() => {
          if (pendingDeleteSoul) onDeleteSoul(pendingDeleteSoul.id);
          setPendingDeleteSoul(null);
        }}
        onCancel={() => setPendingDeleteSoul(null)}
      />

      <ConfirmModal
        open={Boolean(pendingDeleteGroup)}
        title={pendingDeleteGroup ? `Delete "${pendingDeleteGroup.title}"?` : 'Delete Group?'}
        description="This removes the group chat room and its conversation history. Individual Souls remain untouched."
        confirmLabel="Delete Group"
        onConfirm={() => {
          if (pendingDeleteGroup) onDeleteGroup(pendingDeleteGroup.id);
          setPendingDeleteGroup(null);
        }}
        onCancel={() => setPendingDeleteGroup(null)}
      />
    </div>
  );
};
