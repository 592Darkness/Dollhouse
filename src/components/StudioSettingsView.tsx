import React, { useState } from 'react';
import {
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
  ThinkingMode,
  UserPersona,
} from '../types/doll';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface StudioSettingsViewProps {
  personas: UserPersona[];
  activePersona: UserPersona;
  shortcuts: ChatShortcut[];
  settings: AppSettings;
  onSelectPersona: (id: string) => void;
  onAddPersona: (p: Omit<UserPersona, 'id'>) => void;
  onUpdatePersona: (patch: Partial<UserPersona>, id?: string) => void;
  onDeletePersona: (id: string) => void;
  onAddShortcut: (s: Omit<ChatShortcut, 'id'>) => void;
  onDeleteShortcut: (id: string) => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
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
  onSelectPersona,
  onAddPersona,
  onUpdatePersona,
  onDeletePersona,
  onAddShortcut,
  onDeleteShortcut,
  onUpdateSettings,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  const [scLabel, setScLabel] = useState('');
  const [scCommand, setScCommand] = useState('');
  const [scPrompt, setScPrompt] = useState('');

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

  return (
    <div className="h-full overflow-y-auto px-4 sm:px-6 py-5">
      <div className="max-w-2xl mx-auto space-y-6 pb-8">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl font-semibold tracking-tight">
              Personas & Studio
            </h2>
            <p className="text-xs text-[#6B635B] dark:text-[#A1988E]">
              Multi-persona profiles, shortcuts, display presets, and Gemini configuration
            </p>
          </div>

          {!isInstalled && isInstallable && (
            <button
              type="button"
              onClick={install}
              className="min-h-[42px] px-4 rounded-xl bg-[#C85A44] dark:bg-[#E0735D] text-white text-xs font-semibold flex items-center gap-2 whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              Install Android App
            </button>
          )}
          {!isInstalled && !isInstallable && isIOS && (
            <button
              type="button"
              onClick={() => setShowIOSGuide(true)}
              className="min-h-[42px] px-3.5 rounded-xl border border-[#E6E1DA] dark:border-[#2E2A27] text-xs font-semibold whitespace-nowrap"
            >
              Install on iOS
            </button>
          )}
        </div>

        {/* Multi-Persona User Profiles */}
        <section className="rounded-2xl border border-[#E6E1DA] dark:border-[#2E2A27] bg-white dark:bg-[#1A1817] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <User className="w-4 h-4 text-[#C85A44] dark:text-[#E0735D]" />
              Multi-Persona Profiles (replaces {'{{user}}'})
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
              className="px-3 py-1.5 rounded-xl border border-[#E6E1DA] dark:border-[#2E2A27] text-xs font-semibold flex items-center gap-1 hover:border-[#C85A44]"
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
                    ? 'border-[#C85A44] bg-[#C85A44]/10 text-[#C85A44] dark:text-[#E0735D] font-semibold'
                    : 'border-[#E6E1DA] dark:border-[#2E2A27]'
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
                className="w-full min-h-[42px] rounded-xl border border-[#E6E1DA] dark:border-[#2E2A27] bg-[#FAF8F5] dark:bg-[#121010] px-3 text-sm"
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
                className="w-full min-h-[42px] rounded-xl border border-[#E6E1DA] dark:border-[#2E2A27] bg-[#FAF8F5] dark:bg-[#121010] px-3 text-sm"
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
              className="w-full rounded-xl border border-[#E6E1DA] dark:border-[#2E2A27] bg-[#FAF8F5] dark:bg-[#121010] p-3 text-sm"
            />
          </div>
        </section>

        {/* Background Display Presets */}
        <section className="rounded-2xl border border-[#E6E1DA] dark:border-[#2E2A27] bg-white dark:bg-[#1A1817] p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Layout className="w-4 h-4 text-[#C85A44] dark:text-[#E0735D]" />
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
                    ? 'border-[#C85A44] bg-[#C85A44]/10 dark:border-[#E0735D]'
                    : 'border-[#E6E1DA] dark:border-[#2E2A27] bg-[#FAF8F5] dark:bg-[#121010]'
                }`}
              >
                <div className="text-xs font-semibold">{preset.label}</div>
                <div className="text-[11px] text-[#6B635B] dark:text-[#A1988E] mt-0.5">
                  {preset.desc}
                </div>
              </button>
            ))}
          </div>
        </section>

        {/* Custom Chat Shortcuts */}
        <section className="rounded-2xl border border-[#E6E1DA] dark:border-[#2E2A27] bg-white dark:bg-[#1A1817] p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Command className="w-4 h-4 text-[#C85A44] dark:text-[#E0735D]" />
            Custom Chat Shortcuts
          </div>
          <div className="space-y-2">
            {shortcuts.map((sc) => (
              <div
                key={sc.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-[#E6E1DA] dark:border-[#2E2A27] bg-[#FAF8F5] dark:bg-[#121010] px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <span className="font-mono-tabular font-semibold text-[#C85A44] mr-2">
                    {sc.command}
                  </span>
                  <span className="font-medium mr-2">{sc.label}</span>
                  <span className="text-[#6B635B] dark:text-[#A1988E] truncate">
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
              className="rounded-xl border border-[#E6E1DA] dark:border-[#2E2A27] bg-[#FAF8F5] dark:bg-[#121010] px-3 py-2 text-xs"
            />
            <input
              type="text"
              value={scCommand}
              onChange={(e) => setScCommand(e.target.value)}
              placeholder="/command (optional)"
              className="rounded-xl border border-[#E6E1DA] dark:border-[#2E2A27] bg-[#FAF8F5] dark:bg-[#121010] px-3 py-2 text-xs font-mono-tabular"
            />
            <div className="flex gap-1.5">
              <input
                type="text"
                value={scPrompt}
                onChange={(e) => setScPrompt(e.target.value)}
                placeholder="Text sent..."
                className="flex-1 rounded-xl border border-[#E6E1DA] dark:border-[#2E2A27] bg-[#FAF8F5] dark:bg-[#121010] px-3 py-2 text-xs"
              />
              <button
                type="submit"
                disabled={!scLabel.trim() || !scPrompt.trim()}
                className="px-3 rounded-xl bg-[#C85A44] text-white text-xs font-semibold disabled:opacity-40"
              >
                Add
              </button>
            </div>
          </form>
        </section>

        {/* Gemini Engine & Memory Tuning */}
        <section className="rounded-2xl border border-[#E6E1DA] dark:border-[#2E2A27] bg-white dark:bg-[#1A1817] p-5 space-y-4">
          <div className="text-sm font-semibold">Gemini Engine, Web Grounding & Theme</div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {(
              [
                [
                  'gemini-4-hydrogen',
                  'Gemini Flash (Free Tier)',
                  'Rich persona nuance, memory synthesis & multimodal',
                ],
                [
                  'gemini-3.1-flash-lite',
                  'Gemini Flash Lite',
                  'Ultra-fast low-latency texting',
                ],
              ] as Array<[GeminiModelId, string, string]>
            ).map(([id, title, desc]) => (
              <button
                key={id}
                type="button"
                onClick={() => onUpdateSettings({ model: id })}
                className={`p-3 rounded-xl border text-left transition-colors ${
                  settings.model === id
                    ? 'border-[#C85A44] bg-[#C85A44]/10 dark:border-[#E0735D]'
                    : 'border-[#E6E1DA] dark:border-[#2E2A27] bg-[#FAF8F5] dark:bg-[#121010]'
                }`}
              >
                <div className="text-xs font-semibold">{title}</div>
                <div className="text-[11px] text-[#6B635B] dark:text-[#A1988E] mt-0.5">{desc}</div>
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
                className="w-full min-h-[42px] rounded-xl border border-[#E6E1DA] dark:border-[#2E2A27] bg-[#FAF8F5] dark:bg-[#121010] px-3 text-sm"
              >
                <option value="LOW">Fast (Low Thinking)</option>
                <option value="MEDIUM">Balanced (Medium)</option>
                <option value="HIGH">Deep Nuance (High)</option>
              </select>
            </div>

            <div>
              <label htmlFor="auto-consolidate" className="block text-xs font-medium mb-1">
                Auto-Consolidate Memory
              </label>
              <select
                id="auto-consolidate"
                value={settings.autoConsolidateEvery}
                onChange={(e) =>
                  onUpdateSettings({ autoConsolidateEvery: Number(e.target.value) })
                }
                className="w-full min-h-[42px] rounded-xl border border-[#E6E1DA] dark:border-[#2E2A27] bg-[#FAF8F5] dark:bg-[#121010] px-3 text-sm"
              >
                <option value={6}>Every 6 turns</option>
                <option value={8}>Every 8 turns</option>
                <option value={14}>Every 14 turns</option>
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
              className="w-full accent-[#C85A44]"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E6E1DA] dark:border-[#2A2624]">
            <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={settings.webSearchEnabled}
                onChange={(e) => onUpdateSettings({ webSearchEnabled: e.target.checked })}
                className="accent-[#C85A44]"
              />
              <Globe className="w-3.5 h-3.5 text-[#C85A44]" />
              Live Google Search & URL Reading
            </label>

            <button
              type="button"
              onClick={() =>
                onUpdateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })
              }
              className="min-h-[40px] px-3.5 rounded-xl border border-[#E6E1DA] dark:border-[#2E2A27] text-xs font-semibold flex items-center gap-2 hover:border-[#C85A44]"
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
          <div className="w-full max-w-sm rounded-3xl bg-white dark:bg-[#1A1817] border border-[#E6E1DA] dark:border-[#2E2A27] p-6 space-y-3">
            <h3 className="font-display text-lg font-semibold">Install on iOS</h3>
            <p className="text-xs text-[#6B635B] dark:text-[#A1988E] leading-relaxed">
              1. Tap the <strong>Share</strong> icon in Safari.
              <br />
              2. Scroll down and select <strong>Add to Home Screen</strong>.
            </p>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full min-h-[42px] rounded-xl bg-[#C85A44] text-white text-xs font-semibold"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
