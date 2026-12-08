import React, { useRef, useState } from 'react';
import { ImagePlus, Loader2, RotateCcw, Sparkles, X } from 'lucide-react';
import type { Soul } from '../types/soul';
import {
  DEFAULT_EYE_Y,
  DEFAULT_MOUTH_Y,
  STARTER_PORTRAITS,
  resolveSoulPortraitStage,
} from '../data/starterPortraits';
import { uploadOrCompressPortrait } from '../utils/assetUpload';
import { LivingPortraitStage } from './LivingPortraitStage';

export const AvatarStudioModal: React.FC<{
  open: boolean;
  soul: Soul | null;
  onUpdateSoulPatch: (soulId: string, patch: Partial<Soul>) => void;
  onClose: () => void;
}> = ({ open, soul, onUpdateSoulPatch, onClose }) => {
  const portraitFileRef = useRef<HTMLInputElement | null>(null);
  const [uploadingPortrait, setUploadingPortrait] = useState(false);
  const [portraitError, setPortraitError] = useState<string | null>(null);
  const [showAlignGuides, setShowAlignGuides] = useState(false);

  if (!open || !soul) return null;

  const stageInfo = resolveSoulPortraitStage(soul);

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
        portraitUrl: undefined,
        starterPortraitId: preset.id,
        eyeY: preset.eyeY,
        mouthY: preset.mouthY,
      },
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Portrait Studio"
      className="fixed inset-0 z-50 bg-black/75 flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-4xl max-h-[92dvh] rounded-t-3xl sm:rounded-2xl border border-[#272730] bg-[#16161B] text-[#F2F2F5] flex flex-col overflow-hidden shadow-2xl">
        <div className="px-5 py-4 border-b border-[#272730] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-[#D94A56]/15 text-[#D94A56] flex items-center justify-center">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold">
                Portrait Studio · {soul.name}
              </h2>
              <p className="text-xs text-[#9898A6]">
                2.5D Semi-Realistic Living Portrait with gaze parallax &amp; 24 kHz voice reactivity
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Portrait Studio"
            className="p-2 rounded-xl text-[#9898A6] hover:text-[#F2F2F5]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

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
      </div>
    </div>
  );
};

export const PortraitStudio = AvatarStudioModal;
export default AvatarStudioModal;
