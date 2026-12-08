import React, { useRef, useState } from 'react';
import {
  Bell,
  Box,
  Command,
  Database,
  Download,
  Globe,
  Hand,
  ImagePlus,
  Loader2,
  Moon,
  Plus,
  RotateCcw,
  Settings,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import type {
  AccessoryPreset,
  AppSettings,
  AvatarStageMode,
  ChatShortcut,
  ExpressionState,
  GeminiModelId,
  OutfitPreset,
  RoomPreset,
  Soul,
  SoulEngineState,
  ThinkingMode,
} from '../types/soul';
import {
  DEFAULT_EYE_Y,
  DEFAULT_MOUTH_Y,
  STARTER_PORTRAITS,
  resolveSoulPortraitStage,
} from '../data/starterPortraits';
import { uploadOrCompressPortrait } from '../utils/assetUpload';
import {
  buildSoulNotificationPayload,
  dispatchSoulNotification,
  getNotificationPermissionState,
  requestBrowserNotificationPermission,
} from '../utils/notifications';
import { BUILTIN_VRM_PRESETS } from '../utils/vrmAvatarHelpers';
import { tryUploadSoulAsset } from '../services/supabaseStorageService';
import { HelpTip } from './HelpTip';
import { LivingPortraitStage } from './LivingPortraitStage';
import { ThreeAvatarScene, type ThreeAvatarHandle, type VrmStatusInfo } from './ThreeAvatarScene';

// ============================================================================
// 1. 2.5D Living Portrait & 3D VRM Avatar Studio Drawer
// ============================================================================
export const AvatarStudioModal: React.FC<{
  open: boolean;
  soul: Soul | null;
  onUpdateSoulPatch: (soulId: string, patch: Partial<Soul>) => void;
  onClose: () => void;
}> = ({ open, soul, onUpdateSoulPatch, onClose }) => {
  const vrmFileRef = useRef<HTMLInputElement | null>(null);
  const portraitFileRef = useRef<HTMLInputElement | null>(null);
  const prevBlobRef = useRef<string | null>(null);
  const studioThreeRef = useRef<ThreeAvatarHandle | null>(null);
  const [vrmInput, setVrmInput] = useState(soul?.avatarConfig.vrmUrl || '');
  const [arPreview, setArPreview] = useState(false);
  const [vrmStatus, setVrmStatus] = useState<VrmStatusInfo>({ state: 'idle' });
  const [uploadingPortrait, setUploadingPortrait] = useState(false);
  const [portraitError, setPortraitError] = useState<string | null>(null);
  const [showAlignGuides, setShowAlignGuides] = useState(false);

  if (!open || !soul) return null;

  const stageInfo = resolveSoulPortraitStage(soul);
  const activeMode: AvatarStageMode = stageInfo.mode;

  const updateCfg = (patch: Partial<Soul['avatarConfig']>) => {
    onUpdateSoulPatch(soul.id, {
      avatarConfig: { ...soul.avatarConfig, ...patch },
    });
  };

  const handlePortraitUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setPortraitError(null);
    setUploadingPortrait(true);
    try {
      const result = await uploadOrCompressPortrait(file, { soulId: soul.id });
      onUpdateSoulPatch(soul.id, {
        avatarUrl: result.url,
        avatarConfig: {
          ...soul.avatarConfig,
          avatarMode: '2.5d',
          portraitUrl: result.url,
          eyeY: soul.avatarConfig.eyeY ?? DEFAULT_EYE_Y,
          mouthY: soul.avatarConfig.mouthY ?? DEFAULT_MOUTH_Y,
        },
      });
    } catch (err) {
      setPortraitError(
        err instanceof Error ? err.message : 'Could not upload custom portrait.'
      );
    } finally {
      setUploadingPortrait(false);
    }
  };

  const handleSelectStarterPortrait = (presetId: string) => {
    const preset = STARTER_PORTRAITS.find((p) => p.id === presetId);
    if (!preset) return;
    setPortraitError(null);
    onUpdateSoulPatch(soul.id, {
      avatarUrl: '',
      avatarConfig: {
        ...soul.avatarConfig,
        avatarMode: '2.5d',
        portraitUrl: undefined,
        starterPortraitId: preset.id,
        eyeY: preset.eyeY,
        mouthY: preset.mouthY,
      },
    });
  };

  const handleVrmUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    if (prevBlobRef.current && prevBlobRef.current !== soul.avatarConfig.vrmUrl) {
      URL.revokeObjectURL(prevBlobRef.current);
    }
    const blobUrl = URL.createObjectURL(file);
    prevBlobRef.current = blobUrl;
    setVrmInput(blobUrl);
    updateCfg({ vrmUrl: blobUrl, avatarMode: '3d' });

    const remoteUrl = await tryUploadSoulAsset('vrm', file, file.name);
    if (remoteUrl) {
      URL.revokeObjectURL(blobUrl);
      if (prevBlobRef.current === blobUrl) prevBlobRef.current = null;
      setVrmInput(remoteUrl);
      updateCfg({ vrmUrl: remoteUrl, avatarMode: '3d' });
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Avatar & Portrait Studio"
      className="fixed inset-0 z-50 bg-black/75 flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-4xl max-h-[92dvh] rounded-t-3xl sm:rounded-2xl border border-[#272730] bg-[#16161B] text-[#F2F2F5] flex flex-col overflow-hidden shadow-2xl">
        <div className="px-5 py-4 border-b border-[#272730] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-[#D94A56]/15 text-[#D94A56] flex items-center justify-center">
              {activeMode === '2.5d' ? (
                <Sparkles className="w-4 h-4" />
              ) : (
                <Box className="w-4 h-4" />
              )}
            </div>
            <div>
              <h2 className="font-display text-base font-semibold">
                Avatar Studio · {soul.name}
              </h2>
              <p className="text-xs text-[#9898A6]">
                {activeMode === '2.5d'
                  ? '2.5D Semi-Realistic Living Portrait with gaze parallax & 24 kHz voice reactivity'
                  : '3D .vrm character rig, stylized wardrobe, room stage & AR'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Mode Switcher */}
            <div
              role="tablist"
              aria-label="Avatar rendering mode"
              className="flex items-center gap-1 p-1 rounded-xl border border-[#272730] bg-[#0E0E11]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeMode === '2.5d'}
                onClick={() => updateCfg({ avatarMode: '2.5d' })}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                  activeMode === '2.5d'
                    ? 'bg-[#D94A56] text-white shadow-sm'
                    : 'text-[#9898A6] hover:text-[#F2F2F5]'
                }`}
              >
                2.5D Living Portrait
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeMode === '3d'}
                onClick={() => updateCfg({ avatarMode: '3d' })}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                  activeMode === '3d'
                    ? 'bg-[#D94A56] text-white shadow-sm'
                    : 'text-[#9898A6] hover:text-[#F2F2F5]'
                }`}
              >
                3D .vrm Model
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close Avatar Studio"
              className="p-2 rounded-xl text-[#9898A6] hover:text-[#F2F2F5]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {activeMode === '2.5d' ? (
          <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
            {/* Left Stage Column */}
            <div className="md:col-span-5 space-y-3.5">
              <div className="aspect-[4/5] w-full rounded-2xl border border-[#272730] bg-[#09090d] overflow-hidden relative">
                <LivingPortraitStage
                  name={soul.name}
                  portraitSrc={stageInfo.portraitSrc}
                  fallbackSrc={stageInfo.starterPreset.imageSrc}
                  accentColor={stageInfo.accentColor}
                  eyeY={stageInfo.eyeY}
                  mouthY={stageInfo.mouthY}
                  interactive
                  showGuides={showAlignGuides}
                  className="h-full w-full"
                />
                <div className="pointer-events-none absolute inset-x-3 bottom-3 flex items-end justify-between gap-2">
                  <div className="text-xs text-[#F2F2F5]">
                    <div className="font-semibold leading-tight">
                      {stageInfo.isCustomPortrait
                        ? 'Custom Portrait'
                        : stageInfo.starterPreset.label}
                    </div>
                    <div className="text-[11px] text-[#B0B0BE]">
                      {stageInfo.isCustomPortrait
                        ? 'Uploaded portrait asset'
                        : stageInfo.starterPreset.vibe}
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => portraitFileRef.current?.click()}
                  disabled={uploadingPortrait}
                  className="w-full min-h-[42px] px-4 py-2.5 rounded-xl bg-[#D94A56] hover:bg-[#C33B47] disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
                >
                  {uploadingPortrait ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ImagePlus className="w-4 h-4" />
                  )}
                  <span>
                    {uploadingPortrait ? 'Processing Portrait…' : 'Upload Custom Portrait'}
                  </span>
                </button>
                <input
                  ref={portraitFileRef}
                  type="file"
                  accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                  onChange={handlePortraitUpload}
                  className="hidden"
                />

                {stageInfo.isCustomPortrait && (
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateSoulPatch(soul.id, {
                        avatarUrl: '',
                        avatarConfig: {
                          ...soul.avatarConfig,
                          portraitUrl: undefined,
                          eyeY: stageInfo.starterPreset.eyeY,
                          mouthY: stageInfo.starterPreset.mouthY,
                        },
                      });
                    }}
                    className="w-full min-h-[36px] px-3 py-1.5 rounded-xl border border-[#272730] bg-[#0E0E11] text-xs text-[#9898A6] hover:text-[#F2F2F5] hover:border-[#D94A56]/60 transition-colors"
                  >
                    Revert to {stageInfo.starterPreset.label}
                  </button>
                )}

                {portraitError && (
                  <p role="alert" className="text-xs text-red-400">
                    {portraitError}
                  </p>
                )}
              </div>

              {/* Compact Eye & Mouth Alignment Sliders */}
              <div
                className="rounded-xl border border-[#272730] bg-[#0E0E11] p-3.5 space-y-3 text-xs"
                onPointerEnter={() => setShowAlignGuides(true)}
                onPointerLeave={() => setShowAlignGuides(false)}
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#F2F2F5]">
                    Eye &amp; Mouth Alignment
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowAlignGuides((v) => !v)}
                      className="text-[11px] text-[#9898A6] hover:text-[#F2F2F5]"
                    >
                      {showAlignGuides ? 'Hide Guides' : 'Show Guides'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateCfg({
                          eyeY: stageInfo.isCustomPortrait
                            ? DEFAULT_EYE_Y
                            : stageInfo.starterPreset.eyeY,
                          mouthY: stageInfo.isCustomPortrait
                            ? DEFAULT_MOUTH_Y
                            : stageInfo.starterPreset.mouthY,
                        })
                      }
                      title="Reset alignment"
                      className="text-[11px] text-[#D94A56] hover:underline inline-flex items-center gap-1"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Reset
                    </button>
                  </div>
                </div>

                <label className="block space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-[#9898A6]">
                    <span>Eye Blink Height (eyeY)</span>
                    <span className="font-mono-tabular text-[#F2F2F5]">
                      {Math.round(stageInfo.eyeY * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.22}
                    max={0.56}
                    step={0.01}
                    value={stageInfo.eyeY}
                    onFocus={() => setShowAlignGuides(true)}
                    onChange={(e) =>
                      updateCfg({ eyeY: parseFloat(e.target.value) })
                    }
                    className="w-full accent-[#D94A56]"
                  />
                </label>

                <label className="block space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-[#9898A6]">
                    <span>Mouth Speech Height (mouthY)</span>
                    <span className="font-mono-tabular text-[#F2F2F5]">
                      {Math.round(stageInfo.mouthY * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.42}
                    max={0.76}
                    step={0.01}
                    value={stageInfo.mouthY}
                    onFocus={() => setShowAlignGuides(true)}
                    onChange={(e) =>
                      updateCfg({ mouthY: parseFloat(e.target.value) })
                    }
                    className="w-full accent-[#D94A56]"
                  />
                </label>
              </div>
            </div>

            {/* Right Column: 8-Card Starter Portrait Vault */}
            <div className="md:col-span-7 space-y-3">
              <div className="flex items-baseline justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-semibold text-[#F2F2F5]">
                    Starter Portrait Vault
                  </h3>
                  <p className="text-xs text-[#9898A6]">
                    8 curated semi-realistic editorial portraits ready offline and on mobile
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {STARTER_PORTRAITS.map((preset) => {
                  const isSelected =
                    !stageInfo.isCustomPortrait &&
                    stageInfo.starterPreset.id === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleSelectStarterPortrait(preset.id)}
                      aria-pressed={isSelected}
                      className={`group text-left rounded-xl overflow-hidden border transition-colors bg-[#0E0E11] ${
                        isSelected
                          ? 'border-[#D94A56] ring-1 ring-[#D94A56]/60'
                          : 'border-[#272730] hover:border-[#525263]'
                      }`}
                    >
                      <div className="aspect-[4/5] w-full overflow-hidden bg-[#09090D] relative">
                        <img
                          src={preset.imageSrc}
                          alt={preset.label}
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-black/80 to-transparent" />
                      </div>
                      <div className="p-2.5 space-y-0.5">
                        <div className="text-xs font-semibold text-[#F2F2F5] truncate">
                          {preset.label}
                        </div>
                        <div className="text-[11px] text-[#9898A6] truncate">
                          {preset.vibe}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="space-y-3">
              <div className="h-80 rounded-2xl border border-[#272730] bg-[#09090d] overflow-hidden relative">
                <ThreeAvatarScene
                  ref={studioThreeRef}
                  config={soul.avatarConfig}
                  moodCueText={soul.mindMap?.emotionalTrajectory}
                  arMode={arPreview}
                  interactive
                  onVrmStatusChange={setVrmStatus}
                  className="h-full w-full"
                />
                <button
                  type="button"
                  onClick={() => setArPreview((a) => !a)}
                  className={`absolute top-3 right-3 z-20 px-2.5 py-1 rounded-lg text-[11px] font-semibold ${
                    arPreview ? 'bg-[#D94A56] text-white' : 'bg-[#16161B] text-[#F2F2F5] border border-[#272730]'
                  }`}
                >
                  {arPreview ? 'AR Camera On' : 'Preview AR Mode'}
                </button>
                <div className="absolute bottom-3 left-3 right-3 z-20 flex items-center justify-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => studioThreeRef.current?.triggerGesture('wave')}
                    className="px-3 py-1 rounded-lg bg-[#16161B]/90 border border-[#272730] text-[#F2F2F5] hover:border-[#D94A56] text-[11px] font-medium flex items-center gap-1 shadow"
                  >
                    <Hand className="w-3 h-3 text-[#D94A56]" />
                    Wave
                  </button>
                  <button
                    type="button"
                    onClick={() => studioThreeRef.current?.triggerGesture('nod')}
                    className="px-3 py-1 rounded-lg bg-[#16161B]/90 border border-[#272730] text-[#F2F2F5] hover:border-[#D94A56] text-[11px] font-medium shadow"
                  >
                    Nod
                  </button>
                  <button
                    type="button"
                    onClick={() => studioThreeRef.current?.triggerGesture('tilt')}
                    className="px-3 py-1 rounded-lg bg-[#16161B]/90 border border-[#272730] text-[#F2F2F5] hover:border-[#D94A56] text-[11px] font-medium shadow"
                  >
                    Tilt
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-[#272730] bg-[#0E0E11] p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold">3D Model (.VRM / Stylized Bust)</span>
                  <span className="text-[11px] text-[#9898A6]">
                    {vrmStatus.state === 'loading'
                      ? 'Loading...'
                      : vrmStatus.state === 'loaded'
                        ? 'VRM Active'
                        : vrmStatus.state === 'error'
                          ? 'Fallback Bust'
                          : 'Stylized Bust'}
                  </span>
                </div>
                <select
                  aria-label="Preset VRM model"
                  value={
                    BUILTIN_VRM_PRESETS.some((p) => p.url === (soul.avatarConfig.vrmUrl || ''))
                      ? soul.avatarConfig.vrmUrl || ''
                      : '__custom__'
                  }
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === '__custom__') return;
                    setVrmInput(val);
                    updateCfg({ vrmUrl: val || undefined, avatarMode: '3d' });
                  }}
                  className="w-full min-h-[36px] rounded-lg border border-[#272730] bg-[#16161B] px-2.5 text-xs text-[#F2F2F5]"
                >
                  {BUILTIN_VRM_PRESETS.map((preset) => (
                    <option key={preset.id} value={preset.url}>
                      {preset.label}
                    </option>
                  ))}
                  {!BUILTIN_VRM_PRESETS.some((p) => p.url === (soul.avatarConfig.vrmUrl || '')) && (
                    <option value="__custom__">Custom Uploaded / URL .VRM</option>
                  )}
                </select>
                <div className="flex gap-1.5">
                  <input
                    type="url"
                    value={vrmInput}
                    onChange={(e) => setVrmInput(e.target.value)}
                    placeholder="https://.../avatar.vrm"
                    className="flex-1 min-h-[36px] rounded-lg border border-[#272730] bg-[#16161B] px-2.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => updateCfg({ vrmUrl: vrmInput.trim() || undefined, avatarMode: '3d' })}
                    className="px-3 rounded-lg bg-[#D94A56] text-white font-semibold"
                  >
                    Apply
                  </button>
                </div>
                <div className="flex items-center justify-between pt-1">
                  <button
                    type="button"
                    onClick={() => vrmFileRef.current?.click()}
                    className="px-2.5 py-1.5 rounded-lg border border-[#272730] bg-[#1C1C22] hover:border-[#D94A56] flex items-center gap-1.5"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Upload .vrm file
                  </button>
                  {soul.avatarConfig.vrmUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        if (prevBlobRef.current && prevBlobRef.current !== soul.avatarConfig.vrmUrl) {
                          URL.revokeObjectURL(prevBlobRef.current);
                          prevBlobRef.current = null;
                        }
                        setVrmInput('');
                        updateCfg({ vrmUrl: undefined });
                      }}
                      className="text-[11px] text-[#9898A6] hover:text-[#D94A56]"
                    >
                      Use Stylized Bust
                    </button>
                  )}
                </div>
                {vrmStatus.message && vrmStatus.state === 'error' && (
                  <p className="text-[10px] text-amber-400">{vrmStatus.message}</p>
                )}
                <input
                  ref={vrmFileRef}
                  type="file"
                  accept=".vrm"
                  onChange={handleVrmUpload}
                  className="hidden"
                />
              </div>
            </div>

            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-3 gap-2">
                <label className="space-y-1">
                  <span className="block font-medium text-[#9898A6]">Hair</span>
                  <input
                    type="color"
                    value={soul.avatarConfig.hairColor}
                    onChange={(e) => updateCfg({ hairColor: e.target.value })}
                    className="h-9 w-full rounded-lg cursor-pointer bg-transparent"
                  />
                </label>
                <label className="space-y-1">
                  <span className="block font-medium text-[#9898A6]">Skin</span>
                  <input
                    type="color"
                    value={soul.avatarConfig.skinTone}
                    onChange={(e) => updateCfg({ skinTone: e.target.value })}
                    className="h-9 w-full rounded-lg cursor-pointer bg-transparent"
                  />
                </label>
                <label className="space-y-1">
                  <span className="block font-medium text-[#9898A6]">Eyes</span>
                  <input
                    type="color"
                    value={soul.avatarConfig.eyeColor}
                    onChange={(e) => updateCfg({ eyeColor: e.target.value })}
                    className="h-9 w-full rounded-lg cursor-pointer bg-transparent"
                  />
                </label>
              </div>

              <div>
                <span className="block font-medium text-[#9898A6] mb-1.5">Wardrobe Outfit</span>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['knit', 'blazer', 'hoodie', 'linen'] as OutfitPreset[]).map((o) => (
                    <button
                      key={o}
                      type="button"
                      onClick={() => updateCfg({ outfit: o })}
                      className={`min-h-[38px] rounded-xl border capitalize font-medium ${
                        soul.avatarConfig.outfit === o
                          ? 'border-[#D94A56] bg-[#D94A56]/15 text-[#F2F2F5]'
                          : 'border-[#272730] bg-[#0E0E11] text-[#9898A6]'
                      }`}
                    >
                      {o}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block font-medium text-[#9898A6] mb-1.5">Room Atmosphere</span>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['studio', 'cafe', 'conservatory', 'loft'] as RoomPreset[]).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => updateCfg({ room: r })}
                      className={`min-h-[38px] rounded-xl border capitalize font-medium ${
                        soul.avatarConfig.room === r
                          ? 'border-[#D94A56] bg-[#D94A56]/15 text-[#F2F2F5]'
                          : 'border-[#272730] bg-[#0E0E11] text-[#9898A6]'
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block font-medium text-[#9898A6] mb-1.5">Accessory</span>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['none', 'glasses', 'headphones'] as AccessoryPreset[]).map((a) => (
                    <button
                      key={a}
                      type="button"
                      onClick={() => updateCfg({ accessory: a })}
                      className={`min-h-[38px] rounded-xl border capitalize font-medium ${
                        soul.avatarConfig.accessory === a
                          ? 'border-[#D94A56] bg-[#D94A56]/15 text-[#F2F2F5]'
                          : 'border-[#272730] bg-[#0E0E11] text-[#9898A6]'
                      }`}
                    >
                      {a}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="studio-expr" className="block font-medium text-[#9898A6] mb-1.5">
                  Live Expression Blendshape
                </label>
                <select
                  id="studio-expr"
                  value={soul.avatarConfig.expression}
                  onChange={(e) => updateCfg({ expression: e.target.value as ExpressionState })}
                  className="w-full min-h-[40px] rounded-xl border border-[#272730] bg-[#0E0E11] px-3 text-xs text-[#F2F2F5]"
                >
                  {(['neutral', 'happy', 'curious', 'thoughtful', 'amused', 'caring', 'surprised'] as ExpressionState[]).map(
                    (expr) => (
                      <option key={expr} value={expr}>
                        {expr}
                      </option>
                    )
                  )}
                </select>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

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
    { cmd: '/selfie', desc: 'Snap an in-context 3D studio selfie' },
    { cmd: '/video', desc: 'Capture a short animated 3D video loop' },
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
