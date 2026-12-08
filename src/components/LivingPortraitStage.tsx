import React, { useEffect, useRef, useState } from 'react';
import { DEFAULT_EYE_Y, DEFAULT_MOUTH_Y } from '../data/starterPortraits';
import { streamingAudioQueue } from '../utils/streamingAudioQueue';

export interface LivingPortraitStageProps {
  name: string;
  portraitSrc: string;
  fallbackSrc?: string;
  accentColor?: string;
  eyeY?: number;
  mouthY?: number;
  interactive?: boolean;
  showGuides?: boolean;
  /**
   * Optional ref providing real-time speaking RMS amplitude (0..1) e.g. from Gemini Live Call.
   * When omitted, automatically reads from the 24 kHz Web Audio TTS `streamingAudioQueue`.
   */
  speakingLevelRef?: React.MutableRefObject<number>;
  /**
   * Optional fallback boolean/number speaking cue when external player doesn't supply an AnalyserNode.
   */
  speakingLevel?: number;
  /**
   * Compact mode reduces overlay blur/glow weight for small cards/badges.
   */
  compact?: boolean;
  className?: string;
}

interface CoverRect {
  dx: number;
  dy: number;
  dw: number;
  dh: number;
}

function computeCoverRect(
  imgW: number,
  imgH: number,
  boxW: number,
  boxH: number
): CoverRect {
  const safeImgW = Math.max(1, imgW);
  const safeImgH = Math.max(1, imgH);
  const imgAspect = safeImgW / safeImgH;
  const boxAspect = boxW / Math.max(1, boxH);

  let dw = boxW;
  let dh = boxH;
  if (imgAspect > boxAspect) {
    dh = boxH;
    dw = dh * imgAspect;
  } else {
    dw = boxW;
    dh = dw / imgAspect;
  }

  // Bias slightly toward upper-third portrait framing
  const dx = (boxW - dw) * 0.5;
  const dy = (boxH - dh) * 0.28;
  return { dx, dy, dw, dh };
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }
  }
  return `rgba(217, 74, 86, ${alpha})`;
}

export const LivingPortraitStage: React.FC<LivingPortraitStageProps> = ({
  name,
  portraitSrc,
  fallbackSrc,
  accentColor = '#D94A56',
  eyeY = DEFAULT_EYE_Y,
  mouthY = DEFAULT_MOUTH_Y,
  interactive = true,
  showGuides = false,
  speakingLevelRef,
  speakingLevel = 0,
  compact = false,
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const propsRef = useRef({
    accentColor,
    eyeY,
    mouthY,
    interactive,
    showGuides,
    speakingLevelRef,
    speakingLevel,
    compact,
  });
  propsRef.current = {
    accentColor,
    eyeY,
    mouthY,
    interactive,
    showGuides,
    speakingLevelRef,
    speakingLevel,
    compact,
  };

  const imgRef = useRef<HTMLImageElement | null>(null);
  const [imgReady, setImgReady] = useState(false);

  // Target & damped pointer/gyro parallax coordinates in [-1..1]
  const targetParallaxRef = useRef({ x: 0, y: 0 });
  const currentParallaxRef = useRef({ x: 0, y: 0 });
  const gyroBaselineRef = useRef<{ beta: number; gamma: number } | null>(null);

  // Preload portrait image with graceful fallback
  useEffect(() => {
    let active = true;
    setImgReady(false);

    const loadSrc = (src: string, allowFallback: boolean) => {
      if (!src) {
        if (allowFallback && fallbackSrc) {
          loadSrc(fallbackSrc, false);
        }
        return;
      }
      const img = new Image();
      img.decoding = 'async';
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (!active) return;
        imgRef.current = img;
        setImgReady(true);
      };
      img.onerror = () => {
        if (!active) return;
        if (allowFallback && fallbackSrc && fallbackSrc !== src) {
          loadSrc(fallbackSrc, false);
        }
      };
      img.src = src;
    };

    loadSrc(portraitSrc, true);
    return () => {
      active = false;
    };
  }, [portraitSrc, fallbackSrc]);

  // Desktop pointer parallax + Mobile DeviceOrientation tilt (with graceful degradation)
  useEffect(() => {
    if (!interactive || typeof window === 'undefined') {
      targetParallaxRef.current = { x: 0, y: 0 };
      return;
    }

    const handlePointerMove = (ev: PointerEvent) => {
      const host = containerRef.current;
      if (!host) return;
      const rect = host.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      // Support stage-wide pointer tracking even when canvas is behind UI
      const nx = ((ev.clientX - (rect.left + rect.width * 0.5)) / Math.max(rect.width * 0.5, 180));
      const ny = ((ev.clientY - (rect.top + rect.height * 0.5)) / Math.max(rect.height * 0.5, 180));
      targetParallaxRef.current = {
        x: Math.max(-1, Math.min(1, nx)),
        y: Math.max(-1, Math.min(1, ny)),
      };
    };

    const handlePointerLeave = () => {
      targetParallaxRef.current = { x: 0, y: 0 };
    };

    const handleOrientation = (ev: DeviceOrientationEvent) => {
      if (ev.gamma === null || ev.beta === null) return;
      if (!gyroBaselineRef.current) {
        gyroBaselineRef.current = { beta: ev.beta, gamma: ev.gamma };
      }
      const dGamma = ev.gamma - gyroBaselineRef.current.gamma;
      const dBeta = ev.beta - gyroBaselineRef.current.beta;
      targetParallaxRef.current = {
        x: Math.max(-1, Math.min(1, dGamma / 22)),
        y: Math.max(-1, Math.min(1, dBeta / 22)),
      };
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    document.addEventListener('mouseleave', handlePointerLeave);

    let orientationListening = false;
    if ('DeviceOrientationEvent' in window) {
      const DeviceOrientationMaybe = window.DeviceOrientationEvent as unknown as {
        requestPermission?: () => Promise<'granted' | 'denied'>;
      };
      // Only auto-attach if explicit permission API is absent (Android/desktop) or already permitted
      if (typeof DeviceOrientationMaybe.requestPermission !== 'function') {
        window.addEventListener('deviceorientation', handleOrientation, { passive: true });
        orientationListening = true;
      }
    }

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('mouseleave', handlePointerLeave);
      if (orientationListening) {
        window.removeEventListener('deviceorientation', handleOrientation);
      }
    };
  }, [interactive]);

  // 60fps HTML5 Canvas Render Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    let rafId = 0;
    let width = Math.max(1, container.clientWidth);
    let height = Math.max(1, container.clientHeight);
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resizeCanvas = () => {
      if (!container || !canvas) return;
      const rect = container.getBoundingClientRect();
      width = Math.max(1, Math.round(rect.width || container.clientWidth));
      height = Math.max(1, Math.round(rect.height || container.clientHeight));
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };
    resizeCanvas();

    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => resizeCanvas())
        : null;
    observer?.observe(container);

    const reducedMotion =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
        : false;

    const startTime = performance.now();
    let nextBlinkAt = startTime + 2200 + Math.random() * 2400;
    let blinkStartAt = -1;
    const BLINK_DURATION_MS = 140;
    let smoothedSpeech = 0;

    const renderFrame = (now: number) => {
      rafId = window.requestAnimationFrame(renderFrame);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const cfg = propsRef.current;
      const img = imgRef.current;

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.clearRect(0, 0, width, height);

      // Fill subtle studio ground
      ctx.fillStyle = '#0B0B0F';
      ctx.fillRect(0, 0, width, height);

      if (!img || !img.complete || img.naturalWidth === 0) {
        ctx.restore();
        return;
      }

      const elapsedSec = (now - startTime) * 0.001;

      // Smooth pointer/gyro parallax damping
      const lerpFactor = reducedMotion ? 0.04 : 0.09;
      currentParallaxRef.current.x +=
        (targetParallaxRef.current.x - currentParallaxRef.current.x) * lerpFactor;
      currentParallaxRef.current.y +=
        (targetParallaxRef.current.y - currentParallaxRef.current.y) * lerpFactor;

      const px = reducedMotion ? 0 : currentParallaxRef.current.x;
      const py = reducedMotion ? 0 : currentParallaxRef.current.y;

      // 0.22 Hz sinusoidal breathing (±2.5px) & head micro-sway (±0.6deg)
      const breathPhase = elapsedSec * 0.22 * Math.PI * 2;
      const breathOffsetY = reducedMotion ? 0 : Math.sin(breathPhase) * 2.5;
      const microSwayRad = reducedMotion
        ? 0
        : (Math.sin(elapsedSec * 0.48) * 0.45 + Math.cos(elapsedSec * 0.31) * 0.15) *
          (Math.PI / 180);

      // 24 kHz Web Audio RMS / Live Call RMS
      const externalRefRms = cfg.speakingLevelRef ? cfg.speakingLevelRef.current : 0;
      const queueRms = streamingAudioQueue.getSpeakingLevel();
      const targetRms = Math.min(
        1,
        Math.max(0, externalRefRms, queueRms, cfg.speakingLevel || 0)
      );
      smoothedSpeech += (targetRms - smoothedSpeech) * (targetRms > smoothedSpeech ? 0.42 : 0.22);

      // Randomized 3.5-6.5s natural 140ms blink scheduler
      if (now >= nextBlinkAt && blinkStartAt < 0) {
        blinkStartAt = now;
      }
      let blinkAmount = 0;
      if (blinkStartAt >= 0) {
        const dt = now - blinkStartAt;
        if (dt >= BLINK_DURATION_MS) {
          blinkStartAt = -1;
          nextBlinkAt = now + 3500 + Math.random() * 3000;
        } else {
          const t = dt / BLINK_DURATION_MS;
          blinkAmount = Math.sin(t * Math.PI);
        }
      }

      const cover = computeCoverRect(img.naturalWidth, img.naturalHeight, width, height);
      const parallaxSpan = cfg.compact ? 5 : 11;

      // ======================================================================
      // Layer 1: Blurred, darkened 2.5D atmospheric backdrop (scale 1.08)
      // ======================================================================
      ctx.save();
      ctx.translate(
        width * 0.5 - px * parallaxSpan * 0.55,
        height * 0.5 - py * parallaxSpan * 0.55
      );
      ctx.scale(1.08, 1.08);
      ctx.translate(-width * 0.5, -height * 0.5);
      if ('filter' in ctx && !cfg.compact) {
        ctx.filter = 'blur(14px) brightness(0.55) saturate(1.12)';
      } else {
        ctx.globalAlpha = 0.55;
      }
      ctx.drawImage(img, cover.dx, cover.dy, cover.dw, cover.dh);
      ctx.restore();

      // Atmospheric darkening scrim
      const bgVignette = ctx.createRadialGradient(
        width * 0.5,
        height * 0.42,
        Math.min(width, height) * 0.16,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.78
      );
      bgVignette.addColorStop(0, 'rgba(10, 10, 14, 0.08)');
      bgVignette.addColorStop(1, 'rgba(6, 6, 10, 0.62)');
      ctx.fillStyle = bgVignette;
      ctx.fillRect(0, 0, width, height);

      // ======================================================================
      // Layer 2: Voice-reactive crimson / ambient rim-light aura
      // ======================================================================
      if (smoothedSpeech > 0.015 || !cfg.compact) {
        const pulse = 0.12 + smoothedSpeech * 0.48;
        const rimGrad = ctx.createRadialGradient(
          width * 0.5 + px * 10,
          height * 0.45 + py * 10,
          Math.min(width, height) * 0.12,
          width * 0.5,
          height * 0.5,
          Math.max(width, height) * 0.64
        );
        rimGrad.addColorStop(0, hexToRgba(cfg.accentColor, pulse * 0.42));
        rimGrad.addColorStop(0.55, hexToRgba('#D94A56', pulse * 0.28));
        rimGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        ctx.fillStyle = rimGrad;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }

      // ======================================================================
      // Layer 3: Crisp Foreground Portrait (scale 1.03 + breathing + micro-sway)
      // ======================================================================
      ctx.save();
      const pivotX = width * 0.5 + px * parallaxSpan;
      const pivotY = height * 0.78 + py * parallaxSpan + breathOffsetY;
      ctx.translate(pivotX, pivotY);
      ctx.rotate(microSwayRad);
      ctx.scale(1.03, 1.03);
      ctx.translate(-width * 0.5, -height * 0.78);

      // Soft portrait framing shadow
      ctx.drawImage(img, cover.dx, cover.dy, cover.dw, cover.dh);

      // Coordinates mapped in foreground portrait image space
      const eyeAnchorX = cover.dx + cover.dw * 0.5;
      const eyeAnchorY = cover.dy + cover.dh * cfg.eyeY;
      const mouthAnchorX = cover.dx + cover.dw * 0.5;
      const mouthAnchorY = cover.dy + cover.dh * cfg.mouthY;
      const eyeSpread = cover.dw * 0.072;
      const eyeRadiusX = cover.dw * 0.036;
      const eyeRadiusY = cover.dw * 0.022;

      // ----------------------------------------------------------------------
      // Sub-layer 3A: Voice-reactive lower-face / jaw articulation at mouthY
      // ----------------------------------------------------------------------
      if (smoothedSpeech > 0.012) {
        const jawDropPx = smoothedSpeech * (cfg.compact ? 2.4 : 5.4);
        const jawRx = cover.dw * 0.115;
        const jawRy = cover.dh * 0.078;

        ctx.save();
        ctx.beginPath();
        ctx.ellipse(mouthAnchorX, mouthAnchorY + jawRy * 0.28, jawRx, jawRy, 0, 0, Math.PI * 2);
        ctx.clip();

        // Subtle mouth shadow depth as jaw opens
        const mouthCavity = ctx.createRadialGradient(
          mouthAnchorX,
          mouthAnchorY + jawDropPx * 0.25,
          1,
          mouthAnchorX,
          mouthAnchorY + jawDropPx * 0.3,
          cover.dw * 0.052
        );
        mouthCavity.addColorStop(0, `rgba(22, 8, 12, ${0.42 * smoothedSpeech})`);
        mouthCavity.addColorStop(1, 'rgba(22, 8, 12, 0)');
        ctx.fillStyle = mouthCavity;
        ctx.fillRect(
          mouthAnchorX - jawRx,
          mouthAnchorY - jawRy,
          jawRx * 2,
          jawRy * 2.4
        );

        // Displace lower lip & chin softly downward
        ctx.globalAlpha = 0.86;
        ctx.drawImage(img, cover.dx, cover.dy + jawDropPx, cover.dw, cover.dh);
        ctx.restore();
      }

      // ----------------------------------------------------------------------
      // Sub-layer 3B: Specular eye catchlights tracking pointer / tilt gaze
      // ----------------------------------------------------------------------
      if (!cfg.compact && blinkAmount < 0.7) {
        const gazeOffsetX = px * Math.max(1.2, cover.dw * 0.005);
        const gazeOffsetY = py * Math.max(0.8, cover.dw * 0.0035);
        const catchAlpha = (1 - blinkAmount) * 0.55;
        const catchR = Math.max(1.2, cover.dw * 0.0045);

        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        for (const side of [-1, 1]) {
          const cx = eyeAnchorX + side * eyeSpread + gazeOffsetX;
          const cy = eyeAnchorY - eyeRadiusY * 0.22 + gazeOffsetY;
          const glint = ctx.createRadialGradient(cx, cy, 0, cx, cy, catchR * 2.2);
          glint.addColorStop(0, `rgba(255, 255, 255, ${catchAlpha})`);
          glint.addColorStop(1, 'rgba(255, 255, 255, 0)');
          ctx.fillStyle = glint;
          ctx.beginPath();
          ctx.arc(cx, cy, catchR * 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // ----------------------------------------------------------------------
      // Sub-layer 3C: Procedural soft-shadow eyelid blink at eyeY (140ms)
      // ----------------------------------------------------------------------
      if (blinkAmount > 0.02) {
        for (const side of [-1, 1]) {
          const ex = eyeAnchorX + side * eyeSpread;
          const ey = eyeAnchorY;
          const lidH = eyeRadiusY * 1.45 * blinkAmount;

          const lidGrad = ctx.createLinearGradient(ex, ey - eyeRadiusY, ex, ey + lidH);
          lidGrad.addColorStop(0, `rgba(20, 14, 18, ${0.78 * blinkAmount})`);
          lidGrad.addColorStop(0.7, `rgba(28, 20, 24, ${0.64 * blinkAmount})`);
          lidGrad.addColorStop(1, 'rgba(20, 14, 18, 0)');

          ctx.save();
          ctx.beginPath();
          ctx.ellipse(ex, ey, eyeRadiusX, Math.max(1.5, lidH), 0, 0, Math.PI * 2);
          ctx.fillStyle = lidGrad;
          ctx.fill();

          // Soft lash crease line
          ctx.beginPath();
          ctx.moveTo(ex - eyeRadiusX * 0.85, ey + lidH * 0.15);
          ctx.quadraticCurveTo(ex, ey + lidH * 0.45, ex + eyeRadiusX * 0.85, ey + lidH * 0.15);
          ctx.strokeStyle = `rgba(12, 8, 12, ${0.65 * blinkAmount})`;
          ctx.lineWidth = Math.max(1.2, cover.dw * 0.0038);
          ctx.lineCap = 'round';
          ctx.stroke();
          ctx.restore();
        }
      }

      // ----------------------------------------------------------------------
      // Sub-layer 3D: Rim highlight edge during speech
      // ----------------------------------------------------------------------
      if (smoothedSpeech > 0.03) {
        ctx.save();
        ctx.strokeStyle = hexToRgba(cfg.accentColor, 0.25 + smoothedSpeech * 0.45);
        ctx.lineWidth = 2 + smoothedSpeech * 3.5;
        ctx.strokeRect(2, 2, width - 4, height - 4);
        ctx.restore();
      }

      // ----------------------------------------------------------------------
      // Sub-layer 3E: Optional Eye & Mouth alignment calibration guides
      // ----------------------------------------------------------------------
      if (cfg.showGuides) {
        ctx.save();
        ctx.setLineDash([5, 4]);
        ctx.lineWidth = 1;

        ctx.strokeStyle = 'rgba(245, 158, 11, 0.85)';
        ctx.beginPath();
        ctx.moveTo(width * 0.12, eyeAnchorY);
        ctx.lineTo(width * 0.88, eyeAnchorY);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(217, 74, 86, 0.9)';
        ctx.beginPath();
        ctx.moveTo(width * 0.18, mouthAnchorY);
        ctx.lineTo(width * 0.82, mouthAnchorY);
        ctx.stroke();

        ctx.setLineDash([]);
        ctx.font = '600 10px "Plus Jakarta Sans", sans-serif';
        ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
        ctx.fillText(`Eye ${(cfg.eyeY * 100).toFixed(0)}%`, width * 0.13, eyeAnchorY - 5);
        ctx.fillText(`Mouth ${(cfg.mouthY * 100).toFixed(0)}%`, width * 0.19, mouthAnchorY - 5);
        ctx.restore();
      }

      ctx.restore();

      // Subtle bottom scrim for clean legibility under stage overlays
      if (!cfg.compact) {
        const bottomScrim = ctx.createLinearGradient(0, height * 0.68, 0, height);
        bottomScrim.addColorStop(0, 'rgba(0, 0, 0, 0)');
        bottomScrim.addColorStop(1, 'rgba(8, 8, 12, 0.62)');
        ctx.fillStyle = bottomScrim;
        ctx.fillRect(0, height * 0.68, width, height * 0.32);
      }

      ctx.restore();
    };

    rafId = window.requestAnimationFrame(renderFrame);

    return () => {
      window.cancelAnimationFrame(rafId);
      observer?.disconnect();
    };
  }, []);

  return (
    <div
      ref={containerRef}
      aria-label={`${name} 2.5D living portrait stage`}
      className={`relative overflow-hidden bg-[#0B0B0F] select-none ${className}`}
    >
      <canvas
        ref={canvasRef}
        className="block h-full w-full"
      />
      {!imgReady && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#121217] text-xs text-[#9898A6]">
          Loading portrait…
        </div>
      )}
    </div>
  );
};
