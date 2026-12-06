import React, { useRef, useState } from 'react';
import {
  Download,
  Globe,
  Link2,
  MessageSquare,
  Plus,
  Search,
  Sliders,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import type { Doll, GroupRoom, JournalEntry, MemoryItem } from '../types/doll';
import {
  exportDollCard,
  importCharacterCardFile,
  parseImportedCard,
  renderExportPngBlob,
} from '../utils/cardFormat';
import { DollAvatar } from './DollAvatar';

interface DollsRosterViewProps {
  dolls: Doll[];
  groups: GroupRoom[];
  journals: JournalEntry[];
  memories: MemoryItem[];
  onSelectDoll: (dollId: string) => void;
  onSelectGroup: (groupId: string) => void;
  onCreateDoll: () => void;
  onEditDoll: (doll: Doll) => void;
  onImportDoll: (payload: ReturnType<typeof parseImportedCard>) => void;
  onCreateGroup: () => void;
  onDeleteGroup: (groupId: string) => void;
  onOpenCommunity: () => void;
  onOpenInviteRoom: () => void;
}

export const DollsRosterView: React.FC<DollsRosterViewProps> = ({
  dolls,
  groups,
  journals,
  memories,
  onSelectDoll,
  onSelectGroup,
  onCreateDoll,
  onEditDoll,
  onImportDoll,
  onCreateGroup,
  onDeleteGroup,
  onOpenCommunity,
  onOpenInviteRoom,
}) => {
  const [query, setQuery] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const filteredDolls = dolls.filter(
    (d) =>
      d.name.toLowerCase().includes(query.toLowerCase()) ||
      d.tagline.toLowerCase().includes(query.toLowerCase()) ||
      d.traits.some((t) => t.label.toLowerCase().includes(query.toLowerCase()))
  );

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);
    try {
      const parsed = await importCharacterCardFile(file);
      onImportDoll(parsed);
    } catch (err) {
      setImportError((err as Error).message || 'Could not parse Character Card.');
    } finally {
      e.target.value = '';
    }
  };

  const handleExport = (doll: Doll) => {
    const card = exportDollCard(doll, journals, memories);
    const blob = new Blob([JSON.stringify(card, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${doll.name.toLowerCase().replace(/\s+/g, '_')}.dollhouse.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportPng = async (doll: Doll) => {
    const blob = await renderExportPngBlob(doll, journals, memories);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${doll.name.toLowerCase().replace(/\s+/g, '_')}.card.png`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="h-full overflow-y-auto px-4 sm:px-6 py-5 space-y-6">
      {/* Header & Primary Actions */}
      <div className="max-w-4xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-semibold tracking-tight">Dolls & Rooms</h2>
          <p className="text-xs text-[#6B635B] dark:text-[#A1988E]">
            {dolls.length} {dolls.length === 1 ? 'companion' : 'companions'} ·{' '}
            {groups.length} {groups.length === 1 ? 'group chat' : 'group chats'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onCreateDoll}
            className="min-h-[42px] px-4 rounded-xl bg-[#C85A44] dark:bg-[#E0735D] text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            New Doll
          </button>
          <button
            type="button"
            onClick={onOpenCommunity}
            className="min-h-[42px] px-3.5 rounded-xl border border-[#E6E1DA] dark:border-[#2E2A27] bg-white dark:bg-[#1A1817] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap hover:border-[#C85A44]"
          >
            <Globe className="w-4 h-4" />
            Community
          </button>
          <button
            type="button"
            onClick={onOpenInviteRoom}
            className="min-h-[42px] px-3.5 rounded-xl border border-[#E6E1DA] dark:border-[#2E2A27] bg-white dark:bg-[#1A1817] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap hover:border-[#C85A44]"
          >
            <Link2 className="w-4 h-4" />
            Invite Room
          </button>
          <button
            type="button"
            onClick={onCreateGroup}
            className="min-h-[42px] px-3.5 rounded-xl border border-[#E6E1DA] dark:border-[#2E2A27] bg-white dark:bg-[#1A1817] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap hover:border-[#C85A44]"
          >
            <Users className="w-4 h-4" />
            New Group
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[42px] px-3.5 rounded-xl border border-[#E6E1DA] dark:border-[#2E2A27] bg-white dark:bg-[#1A1817] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap hover:border-[#C85A44]"
          >
            <Upload className="w-4 h-4" />
            Import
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
        <div className="max-w-4xl mx-auto rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-600 dark:text-red-300">
          {importError}
        </div>
      )}

      {/* Search */}
      <div className="max-w-4xl mx-auto relative">
        <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#6B635B] dark:text-[#A1988E]" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search Dolls by name, role, or trait..."
          aria-label="Search Dolls"
          className="w-full min-h-[44px] rounded-2xl border border-[#E6E1DA] dark:border-[#2E2A27] bg-white dark:bg-[#1A1817] pl-10 pr-4 text-sm"
        />
      </div>

      {/* Doll Grid */}
      <div className="max-w-4xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-4">
        {filteredDolls.map((doll) => {
          const memCount = memories.filter((m) => m.dollId === doll.id).length;
          return (
            <article
              key={doll.id}
              className="rounded-2xl border border-[#E6E1DA] dark:border-[#2E2A27] bg-white dark:bg-[#1A1817] p-4 flex flex-col justify-between gap-4"
            >
              <div className="flex items-start gap-3.5">
                <DollAvatar name={doll.name} src={doll.avatarUrl} size="lg" />
                <div className="min-w-0 flex-1">
                  <h3 className="font-display text-lg font-semibold truncate">{doll.name}</h3>
                  <p className="text-xs text-[#6B635B] dark:text-[#A1988E] truncate">
                    {doll.tagline} · {doll.relationship}
                  </p>
                  <p className="mt-2 text-xs leading-relaxed text-[#4A433D] dark:text-[#C5BDB4] line-clamp-2">
                    {doll.backstory}
                  </p>
                  <p className="mt-2 text-[11px] text-[#6B635B] dark:text-[#A1988E] truncate">
                    {doll.traits.slice(0, 4).map((t) => t.label).join(' · ')}
                    {memCount > 0 ? ` · ${memCount} ${memCount === 1 ? 'memory' : 'memories'}` : ''}
                  </p>
                </div>
              </div>

              <div className="pt-3 border-t border-[#E6E1DA] dark:border-[#2A2624] flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onSelectDoll(doll.id)}
                  className="min-h-[40px] px-4 rounded-xl bg-[#1A1715] dark:bg-[#F4EFEA] text-white dark:text-[#111010] text-xs font-semibold flex items-center gap-1.5 hover:opacity-90"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  Text
                </button>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onEditDoll(doll)}
                    aria-label={`Fine-tune ${doll.name}`}
                    className="min-h-[40px] px-3 rounded-xl text-xs font-medium hover:bg-black/5 dark:hover:bg-white/5 flex items-center gap-1.5"
                  >
                    <Sliders className="w-3.5 h-3.5" />
                    Customize
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExport(doll)}
                    aria-label={`Export ${doll.name} JSON card`}
                    title="Export V2 JSON Card"
                    className="min-h-[40px] px-2.5 flex items-center justify-center rounded-xl text-[11px] font-medium hover:bg-black/5 dark:hover:bg-white/5"
                  >
                    <Download className="w-3.5 h-3.5 mr-1" />
                    JSON
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportPng(doll)}
                    aria-label={`Export ${doll.name} PNG card`}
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

      {/* Group Chats Section */}
      <div className="max-w-4xl mx-auto space-y-3 pt-2">
        <h3 className="font-display text-lg font-semibold">Group Chats</h3>
        {groups.length === 0 ? (
          <p className="text-xs text-[#6B635B] dark:text-[#A1988E]">
            Create a group chat to text with multiple Dolls together.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {groups.map((room) => {
              const memberNames = room.dollIds
                .map((id) => dolls.find((d) => d.id === id)?.name)
                .filter(Boolean)
                .join(', ');
              return (
                <div
                  key={room.id}
                  className="rounded-2xl border border-[#E6E1DA] dark:border-[#2E2A27] bg-white dark:bg-[#1A1817] p-4 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="font-display text-base font-semibold truncate">{room.title}</div>
                    <div className="text-xs text-[#6B635B] dark:text-[#A1988E] truncate">
                      {memberNames || 'No members'} · {room.turnMode} turns
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onSelectGroup(room.id)}
                      className="min-h-[40px] px-3.5 rounded-xl bg-[#C85A44] dark:bg-[#E0735D] text-white text-xs font-semibold"
                    >
                      Open
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteGroup(room.id)}
                      aria-label={`Delete group room ${room.title}`}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl hover:bg-red-500/10 hover:text-red-500"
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
    </div>
  );
};
