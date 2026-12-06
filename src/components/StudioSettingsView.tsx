import React, { useState } from 'react';
import {
  Bell,
  Command,
  Download,
  Globe,
  Layout,
  Moon,
  Plus,
  Sun,
  Trash2,
  User,
} from 'lucide-react';
import type {
  AppSettings,
  ChatShortcut,
  DisplayPreset,
  GeminiModelId,
  Soul,
  ThinkingMode,
  UserPersona,
} from '../types/soul';
import { usePWAInstall } from '../hooks/usePWAInstall';
import {
  buildSoulNotificationPayload,
  dispatchSoulNotification,
  getNotificationPermissionState,
  requestBrowserNotificationPermission,
} from '../utils/notifications';
import { HelpTip } from './HelpTip';

interface StudioSettingsViewProps {
  personas: UserPersona[];
  activePersona: UserPersona;
  shortcuts: ChatShortcut[];
  settings: AppSettings;
  activeSoul?: Soul | null;
  onSelectPersona: (id: string) => void;
  onAddPersona: (p: Omit<UserPersona, 'id'>) => void;
  onUpdatePersona: (patch: Partial<UserPersona>, id?: string) => void;
  onDeletePersona: (id: string) => void;
  onAddShortcut: (s: Omit<ChatShortcut, 'id'>) => void;
  onDeleteShortcut: (id: string) => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onOpenSoulFromNotification?: (soulId: string) => void;
}

const DISPLAY_PRESETS: Array<{ id: DisplayPreset; label: string; desc: string }> = [
  { id: 'balanced', label: 'Balanced', desc: 'Clean WhatsApp thread with crisp avatars' },
  { id: 'focused', label: 'Focused', desc: 'Live animated companion sprite beside texts' },
  { id: 'immersive', label: 'Immersive 3D', desc: 'Full 3D room & AR backdrop behind chat' },
];

export const StudioSettingsView: React.FC<StudioSettingsViewProps> = ({
  personas,
  activePersona,
  shortcuts,
  settings,
  activeSoul,
  onSelectPersona,
  onAddPersona,
  onUpdatePersona,
  onDeletePersona,
  onAddShortcut,
  onDeleteShortcut,
  onUpdateSettings,
  onOpenSoulFromNotification,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  const [scLabel, setScLabel] = useState('');
  const [scCommand, setScCommand] = useState('');
  const [scPrompt, setScPrompt] = useState('');
  const [notifPerm, setNotifPerm] = useState<NotificationPermission | 'unsupported'>(() =>
    getNotificationPermissionState()
  );
  const [notifStatusMsg, setNotifStatusMsg] = useState<string | null>(null);

  const handleAddShortcutSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!scLabel.trim() || !scPrompt.trim()) return;
    onAddShortcut({
      label: scLabel.trim(),
      command: scCommand.trim() || `/${scLabel.trim().toLowerCase().replace(/\s+/g, '')}`,
      prompt: scPrompt.trim(),
    });
    setScLabel('');
    setScCommand('');
    setScPrompt('');
  };

  const handleToggleNotifications = async (enable: boolean) => {
    setNotifStatusMsg(null);
    if (!enable) {
      onUpdateSettings({ notificationsEnabled: false });
      return;
    }
    const perm = await requestBrowserNotificationPermission();
    setNotifPerm(perm);
    if (perm === 'granted') {
      onUpdateSettings({ notificationsEnabled: true });
      setNotifStatusMsg('Text notifications enabled.');
    } else if (perm === 'unsupported') {
      setNotifStatusMsg('Notifications are not supported in this browser.');
    } else {
      onUpdateSettings({ notificationsEnabled: false });
      setNotifStatusMsg('Permission denied by browser settings.');
    }
  };

  const handleSendTestNotification = async () => {
    setNotifStatusMsg(null);
    let perm = getNotificationPermissionState();
    if (perm === 'default') {
      perm = await requestBrowserNotificationPermission();
    }
    setNotifPerm(perm);
    if (perm !== 'granted') {
      setNotifStatusMsg('Grant browser notification permission first.');
      return;
    }
    const payload = buildSoulNotificationPayload({
      soul: activeSoul || { id: '', name: 'Soul Engine', avatarUrl: '/pwa-192x192.png' },
      previewText: activeSoul
        ? `Hey! Just checking in—tap to jump straight into our text thread.`
        : 'Soul Engine notifications are active! Tap to return to the app.',
    });
    const dispatched = await dispatchSoulNotification(payload, onOpenSoulFromNotification);
    setNotifStatusMsg(
      dispatched
        ? 'Test notification dispatched!'
        : 'Could not dispatch notification in this preview frame.'
    );
  };

  return (
    <div className="h-full overflow-y-auto px-4 sm:px-6 py-5">
      <div className="max-w-2xl mx-auto space-y-6 pb-8">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl font-semibold tracking-tight">
              Studio Settings
            </h2>
            <p className="text-xs text-[#6B635B] dark:text-[#9898A6]">
              User personas, PWA text alerts, display presets, and Gemini 3.5 Flash Lite tuning
            </p>
          </div>

          {!isInstalled && isInstallable && (
            <button
              type="button"
              onClick={install}
              className="min-h-[42px] px-4 rounded-xl bg-[#D94A56] text-white text-xs font-semibold flex items-center gap-2 whitespace-nowrap hover:bg-[#C33B47]"
            >
              <Download className="w-4 h-4" />
              Install Soul Engine
            </button>
          )}
          {!isInstalled && !isInstallable && isIOS && (
            <button
              type="button"
              onClick={() => setShowIOSGuide(true)}
              className="min-h-[42px] px-3.5 rounded-xl border border-[#E6E1DA] dark:border-[#2C2C36] text-xs font-semibold whitespace-nowrap"
            >
              Install on iOS
            </button>
          )}
        </div>

        {/* Installed-PWA Text-Message Notifications */}
        <section className="rounded-2xl border border-[#E6E1DA] dark:border-[#2C2C36] bg-white dark:bg-[#17171C] p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Bell className="w-4 h-4 text-[#D94A56]" />
              PWA Text Notifications
              <HelpTip
                title="Autonomous Text Notifications"
                body="When Soul Engine is installed as an app or open in your browser, Souls with Autonomous Messaging enabled send real system notifications showing their name, portrait, and message preview."
              />
            </div>
            <span className="text-[11px] font-mono-tabular text-[#9898A6]">
              Permission: {notifPerm}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2.5 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={settings.notificationsEnabled && notifPerm === 'granted'}
                onChange={(e) => void handleToggleNotifications(e.target.checked)}
                className="accent-[#D94A56] h-4 w-4"
              />
              <span>Notify me when a Soul texts autonomously</span>
            </label>

            <button
              type="button"
              onClick={() => void handleSendTestNotification()}
              className="min-h-[38px] px-3.5 rounded-xl border border-[#E6E1DA] dark:border-[#2C2C36] bg-[#FAF8F5] dark:bg-[#0E0E11] text-xs font-semibold hover:border-[#D94A56]"
            >
              Test Notification
            </button>
          </div>
          {notifStatusMsg && (
            <p className="text-[11px] text-[#D94A56]">{notifStatusMsg}</p>
          )}
        </section>

        {/* Multi-Persona User Profiles */}
        <section className="rounded-2xl border border-[#E6E1DA] dark:border-[#2C2C36] bg-white dark:bg-[#17171C] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <User className="w-4 h-4 text-[#D94A56]" />
              Multi-Persona Profiles
              <HelpTip
                title="User Personas"
                body="Switch who you are texting as across different Souls. Replaces {{user}} placeholders and injects your persona bio."
              />
            </div>
            <button
              type="button"
              onClick={() =>
                onAddPersona({
                  name: `Persona ${personas.length + 1}`,
                  pronouns: 'they/them',
                  bio: '',
                })
              }
              className="px-3 py-1.5 rounded-xl border border-[#E6E1DA] dark:border-[#2C2C36] text-xs font-semibold flex items-center gap-1 hover:border-[#D94A56]"
            >
              <Plus className="w-3.5 h-3.5" />
              New Persona
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {personas.map((p) => (
              <div
                key={p.id}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs ${
                  p.id === activePersona.id
                    ? 'border-[#D94A56] bg-[#D94A56]/10 text-[#D94A56] font-semibold'
                    : 'border-[#E6E1DA] dark:border-[#2C2C36]'
                }`}
              >
                <button type="button" onClick={() => onSelectPersona(p.id)}>
                  {p.name || 'Unnamed'}
                </button>
                {personas.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onDeletePersona(p.id)}
                    aria-label={`Delete ${p.name}`}
                    className="opacity-60 hover:text-red-500"
                  >
                    ×
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="persona-name" className="block text-xs font-medium mb-1">
                Active Persona Name
              </label>
              <input
                id="persona-name"
                type="text"
                value={activePersona.name}
                onChange={(e) => onUpdatePersona({ name: e.target.value })}
                className="w-full min-h-[42px] rounded-xl border border-[#E6E1DA] dark:border-[#2C2C36] bg-[#FAF8F5] dark:bg-[#0E0E11] px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="persona-pronouns" className="block text-xs font-medium mb-1">
                Pronouns
              </label>
              <input
                id="persona-pronouns"
                type="text"
                value={activePersona.pronouns}
                onChange={(e) => onUpdatePersona({ pronouns: e.target.value })}
                className="w-full min-h-[42px] rounded-xl border border-[#E6E1DA] dark:border-[#2C2C36] bg-[#FAF8F5] dark:bg-[#0E0E11] px-3 text-sm"
              />
            </div>
          </div>
          <div>
            <label htmlFor="persona-bio" className="block text-xs font-medium mb-1">
              Persona Bio & Context
            </label>
            <textarea
              id="persona-bio"
              rows={2}
              value={activePersona.bio}
              onChange={(e) => onUpdatePersona({ bio: e.target.value })}
              className="w-full rounded-xl border border-[#E6E1DA] dark:border-[#2C2C36] bg-[#FAF8F5] dark:bg-[#0E0E11] p-3 text-sm"
            />
          </div>
        </section>

        {/* Background Display Presets */}
        <section className="rounded-2xl border border-[#E6E1DA] dark:border-[#2C2C36] bg-white dark:bg-[#17171C] p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Layout className="w-4 h-4 text-[#D94A56]" />
            Background Display Preset
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {DISPLAY_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => onUpdateSettings({ displayPreset: preset.id })}
                className={`p-3 rounded-xl border text-left transition-colors ${
                  settings.displayPreset === preset.id
                    ? 'border-[#D94A56] bg-[#D94A56]/10'
                    : 'border-[#E6E1DA] dark:border-[#2C2C36] bg-[#FAF8F5] dark:bg-[#0E0E11]'
                }`}
              >
                <div className="text-xs font-semibold">{preset.label}</div>
                <div className="text-[11px] text-[#6B635B] dark:text-[#9898A6] mt-0.5">
                  {preset.desc}
                </div>
              </button>
            ))}
          </div>
        </section>

        {/* Custom Chat Shortcuts */}
        <section className="rounded-2xl border border-[#E6E1DA] dark:border-[#2C2C36] bg-white dark:bg-[#17171C] p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Command className="w-4 h-4 text-[#D94A56]" />
            Custom Chat Shortcuts
          </div>
          <div className="space-y-2">
            {shortcuts.map((sc) => (
              <div
                key={sc.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-[#E6E1DA] dark:border-[#2C2C36] bg-[#FAF8F5] dark:bg-[#0E0E11] px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <span className="font-mono-tabular font-semibold text-[#D94A56] mr-2">
                    {sc.command}
                  </span>
                  <span className="font-medium mr-2">{sc.label}</span>
                  <span className="text-[#6B635B] dark:text-[#9898A6] truncate">
                    — {sc.prompt}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteShortcut(sc.id)}
                  aria-label={`Delete shortcut ${sc.label}`}
                  className="p-1.5 rounded-lg hover:bg-red-500/10 hover:text-red-500 shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
          <form onSubmit={handleAddShortcutSubmit} className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
            <input
              type="text"
              value={scLabel}
              onChange={(e) => setScLabel(e.target.value)}
              placeholder="Label (e.g. Goodnight)"
              className="rounded-xl border border-[#E6E1DA] dark:border-[#2C2C36] bg-[#FAF8F5] dark:bg-[#0E0E11] px-3 py-2 text-xs"
            />
            <input
              type="text"
              value={scCommand}
              onChange={(e) => setScCommand(e.target.value)}
              placeholder="/command (optional)"
              className="rounded-xl border border-[#E6E1DA] dark:border-[#2C2C36] bg-[#FAF8F5] dark:bg-[#0E0E11] px-3 py-2 text-xs font-mono-tabular"
            />
            <div className="flex gap-1.5">
              <input
                type="text"
                value={scPrompt}
                onChange={(e) => setScPrompt(e.target.value)}
                placeholder="Text sent..."
                className="flex-1 rounded-xl border border-[#E6E1DA] dark:border-[#2C2C36] bg-[#FAF8F5] dark:bg-[#0E0E11] px-3 py-2 text-xs"
              />
              <button
                type="submit"
                disabled={!scLabel.trim() || !scPrompt.trim()}
                className="px-3 rounded-xl bg-[#D94A56] text-white text-xs font-semibold disabled:opacity-40"
              >
                Add
              </button>
            </div>
          </form>
        </section>

        {/* Gemini Engine & Memory Tuning */}
        <section className="rounded-2xl border border-[#E6E1DA] dark:border-[#2C2C36] bg-white dark:bg-[#17171C] p-5 space-y-4">
          <div className="flex items-center gap-1.5 text-sm font-semibold">
            <span>Gemini Engine, Web Grounding & Theme</span>
            <HelpTip
              title="Default Model"
              body="Gemini 3.5 Flash Lite runs under the hood by default for instant texting, Mind Map consolidation, and group orchestration."
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {(
              [
                [
                  'gemini-3.1-flash-lite',
                  'Gemini 3.5 Flash Lite (Default)',
                  'Fast low-latency texting, reactions & Mind Map updates',
                ],
                [
                  'gemini-4-hydrogen',
                  'Gemini Flash (Deep Mode)',
                  'Higher thinking budget for nuanced long-form reasoning',
                ],
              ] as Array<[GeminiModelId, string, string]>
            ).map(([id, title, desc]) => (
              <button
                key={id}
                type="button"
                onClick={() => onUpdateSettings({ model: id })}
                className={`p-3 rounded-xl border text-left transition-colors ${
                  settings.model === id
                    ? 'border-[#D94A56] bg-[#D94A56]/10'
                    : 'border-[#E6E1DA] dark:border-[#2C2C36] bg-[#FAF8F5] dark:bg-[#0E0E11]'
                }`}
              >
                <div className="text-xs font-semibold">{title}</div>
                <div className="text-[11px] text-[#6B635B] dark:text-[#9898A6] mt-0.5">{desc}</div>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="thinking-mode" className="block text-xs font-medium mb-1">
                Reasoning Depth
              </label>
              <select
                id="thinking-mode"
                value={settings.thinkingMode}
                onChange={(e) =>
                  onUpdateSettings({ thinkingMode: e.target.value as ThinkingMode })
                }
                className="w-full min-h-[42px] rounded-xl border border-[#E6E1DA] dark:border-[#2C2C36] bg-[#FAF8F5] dark:bg-[#0E0E11] px-3 text-sm"
              >
                <option value="LOW">Fast (Low Thinking)</option>
                <option value="MEDIUM">Balanced (Medium)</option>
                <option value="HIGH">Deep Nuance (High)</option>
              </select>
            </div>

            <div>
              <label htmlFor="auto-consolidate" className="block text-xs font-medium mb-1">
                Auto-Consolidate Memory & Mind Map
              </label>
              <select
                id="auto-consolidate"
                value={settings.autoConsolidateEvery}
                onChange={(e) =>
                  onUpdateSettings({ autoConsolidateEvery: Number(e.target.value) })
                }
                className="w-full min-h-[42px] rounded-xl border border-[#E6E1DA] dark:border-[#2C2C36] bg-[#FAF8F5] dark:bg-[#0E0E11] px-3 text-sm"
              >
                <option value={4}>Every 4 turns (Recommended)</option>
                <option value={6}>Every 6 turns</option>
                <option value={10}>Every 10 turns</option>
                <option value={0}>Manual only</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="ctx-window" className="flex justify-between text-xs font-medium mb-1">
              <span>Short-Term Context Window</span>
              <span className="font-mono-tabular">{settings.contextWindowMessages} messages</span>
            </label>
            <input
              id="ctx-window"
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

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E6E1DA] dark:border-[#272730]">
            <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={settings.webSearchEnabled}
                onChange={(e) => onUpdateSettings({ webSearchEnabled: e.target.checked })}
                className="accent-[#D94A56]"
              />
              <Globe className="w-3.5 h-3.5 text-[#D94A56]" />
              Live Google Search & URL Reading
            </label>

            <button
              type="button"
              onClick={() =>
                onUpdateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })
              }
              className="min-h-[40px] px-3.5 rounded-xl border border-[#E6E1DA] dark:border-[#2C2C36] text-xs font-semibold flex items-center gap-2 hover:border-[#D94A56]"
            >
              {settings.theme === 'dark' ? (
                <>
                  <Sun className="w-4 h-4" />
                  Switch to Light
                </>
              ) : (
                <>
                  <Moon className="w-4 h-4" />
                  Switch to Dark
                </>
              )}
            </button>
          </div>
        </section>
      </div>

      {showIOSGuide && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-sm rounded-3xl bg-white dark:bg-[#17171C] border border-[#E6E1DA] dark:border-[#2C2C36] p-6 space-y-3">
            <h3 className="font-display text-lg font-semibold">Install on iOS</h3>
            <p className="text-xs text-[#6B635B] dark:text-[#9898A6] leading-relaxed">
              1. Tap the <strong>Share</strong> icon in Safari.
              <br />
              2. Scroll down and select <strong>Add to Home Screen</strong>.
            </p>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full min-h-[42px] rounded-xl bg-[#D94A56] text-white text-xs font-semibold"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
