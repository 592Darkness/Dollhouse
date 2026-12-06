import React, { useState } from 'react';
import { X } from 'lucide-react';
import type { Doll, GroupRoom } from '../types/doll';
import { DollAvatar } from './DollAvatar';

interface GroupCreateModalProps {
  dolls: Doll[];
  onCreate: (room: Omit<GroupRoom, 'id' | 'messages' | 'updatedAt'>) => void;
  onClose: () => void;
}

export const GroupCreateModal: React.FC<GroupCreateModalProps> = ({
  dolls,
  onCreate,
  onClose,
}) => {
  const [title, setTitle] = useState('');
  const [backstory, setBackstory] = useState('');
  const [directive, setDirective] = useState(
    'Keep texts casual, witty, and concise like a real WhatsApp group chat.'
  );
  const [scenario, setScenario] = useState('');
  const [turnMode, setTurnMode] = useState<'auto' | 'round-robin' | 'manual'>('auto');
  const [focusDollId, setFocusDollId] = useState<string>('');
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    dolls.slice(0, Math.min(2, dolls.length)).map((d) => d.id)
  );

  const toggleDoll = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || selectedIds.length === 0) return;
    onCreate({
      title: title.trim(),
      dollIds: selectedIds,
      backstory: backstory.trim() || 'A shared group thread among friends.',
      directive: directive.trim(),
      scenario: scenario.trim() || 'Catching up over text.',
      turnMode,
      focusDollId: focusDollId && selectedIds.includes(focusDollId) ? focusDollId : null,
    });
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Create Group Chat"
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-lg max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#FAF8F5] dark:bg-[#171514] border border-[#E6E1DA] dark:border-[#2E2A27] p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-semibold">New Multi-Doll Group Chat</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close group room creator"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl hover:bg-black/5 dark:hover:bg-white/5"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label htmlFor="group-title" className="block text-xs font-medium mb-1">
              Group Name *
            </label>
            <input
              id="group-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Weekend Plans Chat"
              className="w-full min-h-[42px] rounded-xl border border-[#E6E1DA] dark:border-[#2E2A27] bg-white dark:bg-[#1D1B1A] px-3 text-sm"
            />
          </div>

          <div>
            <label htmlFor="group-backstory" className="block text-xs font-medium mb-1">
              Group Backstory
            </label>
            <textarea
              id="group-backstory"
              rows={2}
              value={backstory}
              onChange={(e) => setBackstory(e.target.value)}
              placeholder="How do these Dolls know each other?"
              className="w-full rounded-xl border border-[#E6E1DA] dark:border-[#2E2A27] bg-white dark:bg-[#1D1B1A] p-2.5 text-xs"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="group-directive" className="block text-xs font-medium mb-1">
                Group Directive
              </label>
              <input
                id="group-directive"
                type="text"
                value={directive}
                onChange={(e) => setDirective(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-[#E6E1DA] dark:border-[#2E2A27] bg-white dark:bg-[#1D1B1A] px-3 text-xs"
              />
            </div>
            <div>
              <label htmlFor="group-turn-mode" className="block text-xs font-medium mb-1">
                Turn Control
              </label>
              <select
                id="group-turn-mode"
                value={turnMode}
                onChange={(e) =>
                  setTurnMode(e.target.value as 'auto' | 'round-robin' | 'manual')
                }
                className="w-full min-h-[40px] rounded-xl border border-[#E6E1DA] dark:border-[#2E2A27] bg-white dark:bg-[#1D1B1A] px-3 text-xs"
              >
                <option value="auto">Smart Auto-Speaker</option>
                <option value="round-robin">Round-Robin Rotation</option>
                <option value="manual">Manual Cue Only</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="group-scenario" className="block text-xs font-medium mb-1">
              Shared Context / Topic
            </label>
            <input
              id="group-scenario"
              type="text"
              value={scenario}
              onChange={(e) => setScenario(e.target.value)}
              placeholder="What are you all texting about right now?"
              className="w-full min-h-[40px] rounded-xl border border-[#E6E1DA] dark:border-[#2E2A27] bg-white dark:bg-[#1D1B1A] px-3 text-xs"
            />
          </div>

          <div>
            <span className="block text-xs font-medium mb-1.5">
              Select Members ({selectedIds.length} selected)
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto">
              {dolls.map((d) => {
                const active = selectedIds.includes(d.id);
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => toggleDoll(d.id)}
                    className={`p-2 rounded-xl border flex items-center gap-2.5 text-left transition-colors ${
                      active
                        ? 'border-[#C85A44] bg-[#C85A44]/10 dark:border-[#E0735D]'
                        : 'border-[#E6E1DA] dark:border-[#2E2A27] bg-white dark:bg-[#1D1B1A]'
                    }`}
                  >
                    <DollAvatar name={d.name} src={d.avatarUrl} size="xs" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{d.name}</div>
                      <div className="text-[11px] text-[#6B635B] dark:text-[#A1988E] truncate">
                        {d.tagline}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label htmlFor="group-focus" className="block text-xs font-medium mb-1">
              Focus Mode (Optional — Spotlight One Doll First)
            </label>
            <select
              id="group-focus"
              value={focusDollId}
              onChange={(e) => setFocusDollId(e.target.value)}
              className="w-full min-h-[40px] rounded-xl border border-[#E6E1DA] dark:border-[#2E2A27] bg-white dark:bg-[#1D1B1A] px-3 text-xs"
            >
              <option value="">None (Balanced Group)</option>
              {dolls
                .filter((d) => selectedIds.includes(d.id))
                .map((d) => (
                  <option key={d.id} value={d.id}>
                    Focus on {d.name}
                  </option>
                ))}
            </select>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl text-xs font-medium border border-[#E6E1DA] dark:border-[#2E2A27]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!title.trim() || selectedIds.length === 0}
              className="px-5 py-2.5 rounded-xl text-xs font-semibold bg-[#C85A44] dark:bg-[#E0735D] text-white disabled:opacity-40"
            >
              Create Group
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
