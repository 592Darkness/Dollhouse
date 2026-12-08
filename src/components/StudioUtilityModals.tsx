import React, { useRef, useState } from 'react';
import {
  Bell,
  Command,
  Database,
  Download,
  Globe,
  Moon,
  Plus,
  Settings,
  Sun,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import type {
  AppSettings,
  ChatShortcut,
  GeminiModelId,
  Soul,
  SoulEngineState,
  ThinkingMode,
} from '../types/soul';
import {
  buildSoulNotificationPayload,
  dispatchSoulNotification,
  getNotificationPermissionState,
  requestBrowserNotificationPermission,
} from '../utils/notifications';
import { HelpTip } from './HelpTip';

// ============================================================================
// 2. Keyboard Shortcut & Slash Command Cheat Sheet Modal
// ============================================================================
export const ShortcutsCheatSheetModal: React.FC<{
  open: boolean;
  shortcuts: ChatShortcut[];
  onAddShortcut: (s: Omit<ChatShortcut, 'id'>) => void;
  onDeleteShortcut: (id: string) => void;
  onClose: () => void;
}> = ({ open, shortcuts, onAddShortcut, onDeleteShortcut, onClose }) => {
  const [label, setLabel] = useState('');
  const [command, setCommand] = useState('');
  const [prompt, setPrompt] = useState('');

  if (!open) return null;

  const builtInCommands = [
    { cmd: '/ooc <direction>', desc: 'Inject a high-priority Out-of-Character scene cue' },
    { cmd: '/note <text>', desc: 'Append directly to shared companion notes' },
  ];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim() || !prompt.trim()) return;
    onAddShortcut({
      label: label.trim(),
      command: command.trim() || `/${label.trim().toLowerCase().replace(/\s+/g, '')}`,
      prompt: prompt.trim(),
    });
    setLabel('');
    setCommand('');
    setPrompt('');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard Shortcuts and Slash Commands"
      className="fixed inset-0 z-50 bg-black/75 flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-lg max-h-[88dvh] rounded-t-3xl sm:rounded-2xl border border-[#272730] bg-[#16161B] text-[#F2F2F5] flex flex-col overflow-hidden shadow-2xl">
        <div className="px-5 py-4 border-b border-[#272730] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Command className="w-4 h-4 text-[#D94A56]" />
            <h2 className="font-display text-base font-semibold">
              Slash Commands & Shortcuts
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shortcuts"
            className="p-2 rounded-xl text-[#9898A6] hover:text-[#F2F2F5]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          <div className="space-y-1.5">
            <div className="font-semibold text-[#9898A6]">Built-in Slash Commands & Hotkeys</div>
            {builtInCommands.map((item) => (
              <div
                key={item.cmd}
                className="flex items-center justify-between gap-3 rounded-xl border border-[#272730] bg-[#0E0E11] px-3 py-2"
              >
                <span className="font-mono-tabular font-semibold text-[#D94A56]">{item.cmd}</span>
                <span className="text-[#9898A6] text-right">{item.desc}</span>
              </div>
            ))}
            <div className="flex items-center justify-between rounded-xl border border-[#272730] bg-[#0E0E11] px-3 py-2">
              <span className="font-mono-tabular font-semibold text-[#F2F2F5]">Enter / Shift+Enter</span>
              <span className="text-[#9898A6]">Send text / Insert line break</span>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="font-semibold text-[#9898A6]">Your Custom Chat Shortcuts</div>
            {shortcuts.map((sc) => (
              <div
                key={sc.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-[#272730] bg-[#0E0E11] px-3 py-2"
              >
                <div className="min-w-0">
                  <span className="font-mono-tabular font-semibold text-[#D94A56] mr-2">
                    {sc.command}
                  </span>
                  <span className="font-medium">{sc.label}</span>
                  <span className="text-[#9898A6] ml-1.5 truncate">— {sc.prompt}</span>
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteShortcut(sc.id)}
                  aria-label={`Delete ${sc.label}`}
                  className="p-1 text-[#9898A6] hover:text-red-400 shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="rounded-xl border border-[#272730] bg-[#0E0E11] p-3 space-y-2">
            <div className="font-semibold flex items-center gap-1.5">
              <Plus className="w-3.5 h-3.5 text-[#D94A56]" />
              Add Custom Shortcut
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="Label (e.g. Goodnight)"
                className="rounded-lg border border-[#272730] bg-[#16161B] px-2.5 py-1.5"
              />
              <input
                type="text"
                value={command}
                onChange={(e) => setCommand(e.target.value)}
                placeholder="/command"
                className="rounded-lg border border-[#272730] bg-[#16161B] px-2.5 py-1.5 font-mono-tabular"
              />
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Prompt text..."
                className="flex-1 rounded-lg border border-[#272730] bg-[#16161B] px-2.5 py-1.5"
              />
              <button
                type="submit"
                disabled={!label.trim() || !prompt.trim()}
                className="px-3.5 rounded-lg bg-[#D94A56] text-white font-semibold disabled:opacity-40"
              >
                Add
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// 3. System Settings & Database Backup Modal (NO API key fields)
// ============================================================================
export const SystemSettingsModal: React.FC<{
  open: boolean;
  state: SoulEngineState;
  activeSoul?: Soul | null;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onRestoreBackup: (next: unknown) => void;
  onOpenSoulFromNotification?: (soulId: string) => void;
  onClose: () => void;
}> = ({
  open,
  state,
  activeSoul,
  onUpdateSettings,
  onRestoreBackup,
  onOpenSoulFromNotification,
  onClose,
}) => {
  const restoreRef = useRef<HTMLInputElement | null>(null);
  const [backupNotice, setBackupNotice] = useState<string | null>(null);
  const [notifPerm, setNotifPerm] = useState<NotificationPermission | 'unsupported'>(() =>
    getNotificationPermissionState()
  );
  const [notifMsg, setNotifMsg] = useState<string | null>(null);

  if (!open) return null;

  const { settings } = state;

  const handleToggleNotifications = async (enabled: boolean) => {
    setNotifMsg(null);
    if (!enabled) {
      onUpdateSettings({ notificationsEnabled: false });
      return;
    }
    const perm = await requestBrowserNotificationPermission();
    setNotifPerm(perm);
    if (perm === 'granted') {
      onUpdateSettings({ notificationsEnabled: true });
      setNotifMsg('Notifications enabled.');
    } else {
      onUpdateSettings({ notificationsEnabled: false });
      setNotifMsg('Notification permission denied or unavailable.');
    }
  };

  const handleTestNotification = async () => {
    setNotifMsg(null);
    let perm = getNotificationPermissionState();
    if (perm === 'default') perm = await requestBrowserNotificationPermission();
    setNotifPerm(perm);
    if (perm !== 'granted') {
      setNotifMsg('Please allow notifications first.');
      return;
    }
    const ok = await dispatchSoulNotification(
      buildSoulNotificationPayload({
        soul: activeSoul || { id: '', name: 'Soul Engine', avatarUrl: '/pwa-192x192.png' },
        previewText: activeSoul
          ? `Hey! Tap to open our thread in Soul Engine.`
          : `Soul Engine notifications are working.`,
      }),
      onOpenSoulFromNotification
    );
    setNotifMsg(ok ? 'Test notification sent!' : 'Notification blocked by iframe sandbox.');
  };

  const handleExportBackup = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `soul-engine-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setBackupNotice('Exported full local database backup.');
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as Record<string, unknown>;
      if (!Array.isArray(parsed.souls) && !Array.isArray(parsed.dolls)) {
        throw new Error('Invalid Soul Engine backup JSON.');
      }
      onRestoreBackup(parsed);
      setBackupNotice('Restored Soul Engine database successfully.');
    } catch (err) {
      setBackupNotice((err as Error).message);
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="System Settings and Database Backup"
      className="fixed inset-0 z-50 bg-black/75 flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-lg max-h-[90dvh] rounded-t-3xl sm:rounded-2xl border border-[#272730] bg-[#16161B] text-[#F2F2F5] flex flex-col overflow-hidden shadow-2xl">
        <div className="px-5 py-4 border-b border-[#272730] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Settings className="w-4 h-4 text-[#D94A56]" />
            <h2 className="font-display text-base font-semibold">
              Engine Settings & Database Backup
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close system settings"
            className="p-2 rounded-xl text-[#9898A6] hover:text-[#F2F2F5]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 font-semibold text-[#9898A6]">
              <span>Active Gemini Model</span>
              <HelpTip
                title="Gemini 3.1 Flash Lite Default"
                body="Gemini 3.1 Flash Lite handles texting, Mind Map synthesis, and group turns cleanly and quickly."
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {(
                [
                  [
                    'gemini-3.1-flash-lite',
                    'Gemini 3.1 Flash Lite (Default)',
                    'Ultra-fast replies, Mind Map synthesis & group banter',
                  ],
                  [
                    'gemini-4-hydrogen',
                    'Gemini 4 Hydrogen',
                    'Extended thinking budget for intricate nuance',
                  ],
                ] as Array<[GeminiModelId, string, string]>
              ).map(([id, title, desc]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => onUpdateSettings({ model: id })}
                  className={`p-3 rounded-xl border text-left transition-colors ${
                    settings.model === id
                      ? 'border-[#D94A56] bg-[#D94A56]/15 text-[#F2F2F5]'
                      : 'border-[#272730] bg-[#0E0E11] text-[#9898A6]'
                  }`}
                >
                  <div className="font-semibold">{title}</div>
                  <div className="text-[11px] opacity-80 mt-0.5">{desc}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-[#272730] bg-[#0E0E11] p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold flex items-center gap-1.5">
                <Bell className="w-3.5 h-3.5 text-[#D94A56]" />
                PWA Text Notifications
              </span>
              <span className="text-[10px] font-mono-tabular text-[#9898A6]">{notifPerm}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.notificationsEnabled && notifPerm === 'granted'}
                  onChange={(e) => void handleToggleNotifications(e.target.checked)}
                  className="accent-[#D94A56]"
                />
                <span>Alert on autonomous Soul texts</span>
              </label>
              <button
                type="button"
                onClick={() => void handleTestNotification()}
                className="px-2.5 py-1 rounded-lg border border-[#272730] bg-[#16161B] hover:border-[#D94A56] font-semibold"
              >
                Test Notification
              </button>
            </div>
            {notifMsg && <div className="text-[11px] text-[#D94A56]">{notifMsg}</div>}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="sys-thinking" className="block font-medium text-[#9898A6] mb-1">
                Reasoning Depth
              </label>
              <select
                id="sys-thinking"
                value={settings.thinkingMode}
                onChange={(e) =>
                  onUpdateSettings({ thinkingMode: e.target.value as ThinkingMode })
                }
                className="w-full min-h-[38px] rounded-xl border border-[#272730] bg-[#0E0E11] px-2.5 text-xs"
              >
                <option value="LOW">Low (Fast)</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High (Nuanced)</option>
              </select>
            </div>
            <div>
              <label htmlFor="sys-consolidate" className="block font-medium text-[#9898A6] mb-1">
                Memory & Mind Consolidation
              </label>
              <select
                id="sys-consolidate"
                value={settings.autoConsolidateEvery}
                onChange={(e) =>
                  onUpdateSettings({ autoConsolidateEvery: Number(e.target.value) })
                }
                className="w-full min-h-[38px] rounded-xl border border-[#272730] bg-[#0E0E11] px-2.5 text-xs"
              >
                <option value={4}>Every 4 turns</option>
                <option value={6}>Every 6 turns</option>
                <option value={10}>Every 10 turns</option>
                <option value={0}>Manual only</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="sys-ctx" className="flex justify-between font-medium text-[#9898A6] mb-1">
              <span>Short-Term Sliding Window</span>
              <span className="font-mono-tabular text-[#F2F2F5]">
                {settings.contextWindowMessages} messages
              </span>
            </label>
            <input
              id="sys-ctx"
              type="range"
              min={8}
              max={40}
              step={2}
              value={settings.contextWindowMessages}
              onChange={(e) =>
                onUpdateSettings({ contextWindowMessages: Number(e.target.value) })
              }
              className="w-full accent-[#D94A56]"
            />
          </div>

          <div className="space-y-2.5 pt-2 border-t border-[#272730]">
            <label className="flex items-center gap-2 font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={settings.autoSpeak}
                onChange={(e) => onUpdateSettings({ autoSpeak: e.target.checked })}
                className="accent-[#D94A56]"
              />
              <Volume2 className="w-3.5 h-3.5 text-[#D94A56]" />
              <span>Auto-read active Soul replies aloud</span>
            </label>

            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-2 font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.webSearchEnabled}
                  onChange={(e) => onUpdateSettings({ webSearchEnabled: e.target.checked })}
                  className="accent-[#D94A56]"
                />
                <Globe className="w-3.5 h-3.5 text-[#D94A56]" />
                Live Web Grounding & URL Reader
              </label>

              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })
                }
                className="px-3 py-1.5 rounded-xl border border-[#272730] bg-[#0E0E11] flex items-center gap-1.5"
              >
                {settings.theme === 'dark' ? (
                  <>
                    <Sun className="w-3.5 h-3.5" />
                    Light Mode
                  </>
                ) : (
                  <>
                    <Moon className="w-3.5 h-3.5" />
                    Obsidian Mode
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-[#272730] bg-[#0E0E11] p-3.5 space-y-2.5">
            <div className="font-semibold flex items-center gap-1.5">
              <Database className="w-3.5 h-3.5 text-[#D94A56]" />
              Local Database Backup & Restore
            </div>
            <p className="text-[11px] text-[#9898A6]">
              Export or restore all Souls, 6-layer Mind Maps, threads, memories, diaries, journals, personas, and schedules.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleExportBackup}
                className="min-h-[36px] px-3 rounded-lg bg-[#D94A56] text-white font-semibold flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Export JSON Backup
              </button>
              <button
                type="button"
                onClick={() => restoreRef.current?.click()}
                className="min-h-[36px] px-3 rounded-lg border border-[#272730] bg-[#1C1C22] hover:border-[#D94A56] font-semibold flex items-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5" />
                Restore Backup
              </button>
              <input
                ref={restoreRef}
                type="file"
                accept=".json,application/json"
                onChange={handleRestoreFile}
                className="hidden"
              />
            </div>
            {backupNotice && <div className="text-[11px] text-[#D94A56]">{backupNotice}</div>}
          </div>
        </div>
      </div>
    </div>
  );
};
