import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Play, Pause, Loader2, AlertCircle, RotateCcw, Volume2 } from 'lucide-react';

interface VoiceNotePlayerProps {
  src: string;
  title?: string;
  className?: string;
  onPlayStart?: () => void;
}

type AudioState = 'idle' | 'loading' | 'buffering' | 'playing' | 'paused' | 'error';

function formatTime(seconds: number): string {
  if (isNaN(seconds) || !isFinite(seconds) || seconds < 0) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

export const VoiceNotePlayer: React.FC<VoiceNotePlayerProps> = ({
  src,
  title = 'Voice Note',
  className = '',
  onPlayStart,
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [status, setStatus] = useState<AudioState>('idle');
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [retryAttempt, setRetryAttempt] = useState(0);

  // Initialize or reset audio on src or retry change
  useEffect(() => {
    if (!src) {
      setStatus('error');
      setErrorMessage('No audio source provided.');
      return;
    }

    const audio = new Audio();
    audioRef.current = audio;
    audio.preload = 'metadata';
    setStatus('loading');
    setErrorMessage(null);
    setCurrentTime(0);
    setDuration(0);

    const handleLoadStart = () => {
      setStatus('loading');
    };

    const handleLoadedMetadata = () => {
      if (audio.duration && !isNaN(audio.duration) && isFinite(audio.duration)) {
        setDuration(audio.duration);
      }
      setStatus('idle');
    };

    const handleCanPlay = () => {
      if (status === 'loading' || status === 'buffering') {
        setStatus(audio.paused ? 'idle' : 'playing');
      }
    };

    const handleWaiting = () => {
      setStatus('buffering');
    };

    const handlePlaying = () => {
      setStatus('playing');
    };

    const handlePause = () => {
      if (audio.currentTime >= (audio.duration || 0) && audio.duration > 0) {
        setStatus('paused');
        setCurrentTime(0);
      } else {
        setStatus('paused');
      }
    };

    const handleTimeUpdate = () => {
      setCurrentTime(audio.currentTime);
      if (audio.duration && !isNaN(audio.duration) && isFinite(audio.duration)) {
        setDuration(audio.duration);
      }
    };

    const handleEnded = () => {
      setStatus('idle');
      setCurrentTime(0);
    };

    const handleError = () => {
      const err = audio.error;
      let msg = 'Audio failed to load or play.';
      if (err) {
        switch (err.code) {
          case MediaError.MEDIA_ERR_ABORTED:
            msg = 'Audio playback was aborted.';
            break;
          case MediaError.MEDIA_ERR_NETWORK:
            msg = 'Network error while loading audio.';
            break;
          case MediaError.MEDIA_ERR_DECODE:
            msg = 'Audio format could not be decoded.';
            break;
          case MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED:
            msg = 'Audio source format is not supported.';
            break;
        }
      }
      setStatus('error');
      setErrorMessage(msg);
    };

    audio.addEventListener('loadstart', handleLoadStart);
    audio.addEventListener('loadedmetadata', handleLoadedMetadata);
    audio.addEventListener('canplay', handleCanPlay);
    audio.addEventListener('waiting', handleWaiting);
    audio.addEventListener('playing', handlePlaying);
    audio.addEventListener('pause', handlePause);
    audio.addEventListener('timeupdate', handleTimeUpdate);
    audio.addEventListener('ended', handleEnded);
    audio.addEventListener('error', handleError);

    // Apply src with optional cache-busting param on retries if HTTP URL
    let effectiveSrc = src;
    if (retryAttempt > 0 && !src.startsWith('data:')) {
      const sep = src.includes('?') ? '&' : '?';
      effectiveSrc = `${src}${sep}_retry=${retryAttempt}_${Date.now()}`;
    }
    audio.src = effectiveSrc;
    audio.load();

    return () => {
      audio.pause();
      audio.removeEventListener('loadstart', handleLoadStart);
      audio.removeEventListener('loadedmetadata', handleLoadedMetadata);
      audio.removeEventListener('canplay', handleCanPlay);
      audio.removeEventListener('waiting', handleWaiting);
      audio.removeEventListener('playing', handlePlaying);
      audio.removeEventListener('pause', handlePause);
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.removeEventListener('ended', handleEnded);
      audio.removeEventListener('error', handleError);
      audio.src = '';
      audioRef.current = null;
    };
  }, [src, retryAttempt]);

  const handleTogglePlay = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio) return;

    if (status === 'playing') {
      audio.pause();
      setStatus('paused');
    } else {
      try {
        setStatus('buffering');
        if (onPlayStart) onPlayStart();
        await audio.play();
        setStatus('playing');
      } catch (err) {
        setStatus('error');
        setErrorMessage((err as Error).message || 'Autoplay was blocked or audio failed.');
      }
    }
  }, [status, onPlayStart]);

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const audio = audioRef.current;
    if (!audio) return;
    const seekTime = Number(e.target.value);
    audio.currentTime = seekTime;
    setCurrentTime(seekTime);
  };

  const handleRetry = (e: React.MouseEvent) => {
    e.stopPropagation();
    setRetryAttempt((prev) => prev + 1);
  };

  const progressPercent = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  // Render error recovery state
  if (status === 'error') {
    return (
      <div
        className={`flex items-center justify-between gap-3 p-2.5 rounded-xl border border-red-500/30 bg-red-950/20 text-red-200 text-xs ${className}`}
        role="alert"
        aria-live="polite"
      >
        <div className="flex items-center gap-2 min-w-0">
          <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
          <div className="truncate">
            <span className="font-semibold text-red-300 block">{title} failed</span>
            <span className="text-[11px] opacity-80 truncate block">{errorMessage || 'Could not load audio.'}</span>
          </div>
        </div>
        <button
          type="button"
          onClick={handleRetry}
          title="Retry loading audio"
          className="px-2.5 py-1 rounded-lg bg-red-500/20 hover:bg-red-500/30 text-red-100 font-medium text-xs flex items-center gap-1.5 transition-colors shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  return (
    <div
      className={`rounded-xl border border-[#272730] bg-[#16161B]/90 p-2.5 flex flex-col gap-2 shadow-sm text-[#F2F2F5] ${className}`}
      role="region"
      aria-label={title}
    >
      <div className="flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-1.5 min-w-0">
          <Volume2 className="w-3.5 h-3.5 text-[#D94A56] shrink-0" />
          <span className="font-medium truncate opacity-90">{title}</span>
        </div>

        {/* Status text badge */}
        <div className="flex items-center gap-1.5 shrink-0 text-[11px] font-mono tabular-nums">
          {status === 'loading' && (
            <span className="text-amber-400/90 flex items-center gap-1">
              <Loader2 className="w-3 h-3 animate-spin" />
              Loading...
            </span>
          )}
          {status === 'buffering' && (
            <span className="text-cyan-400/90 flex items-center gap-1">
              <Loader2 className="w-3 h-3 animate-spin" />
              Buffering...
            </span>
          )}
          {(status === 'playing' || status === 'paused' || status === 'idle') && (
            <span className="opacity-70">
              {formatTime(currentTime)} / {formatTime(duration)}
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center gap-3">
        {/* Play/Pause/Loading Button */}
        <button
          type="button"
          onClick={handleTogglePlay}
          disabled={status === 'loading'}
          aria-label={status === 'playing' ? 'Pause audio' : 'Play audio'}
          className="h-8 w-8 rounded-lg bg-[#D94A56] hover:bg-[#c43e49] disabled:opacity-50 text-white flex items-center justify-center transition-all shrink-0 shadow-sm active:scale-95"
        >
          {status === 'loading' || status === 'buffering' ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : status === 'playing' ? (
            <Pause className="w-4 h-4 fill-white" />
          ) : (
            <Play className="w-4 h-4 fill-white ml-0.5" />
          )}
        </button>

        {/* Scrubber & Waveform visualizer */}
        <div className="relative flex-1 flex flex-col justify-center">
          {/* Subtle animated sound wave simulation bars */}
          <div className="flex items-center gap-0.5 h-4 mb-1 px-1">
            {Array.from({ length: 24 }).map((_, idx) => {
              const active = (idx / 24) * 100 <= progressPercent;
              // Generate varied height bars for waveform feel
              const heights = [30, 65, 45, 90, 75, 40, 85, 55, 100, 60, 35, 70, 80, 50, 95, 45, 60, 85, 40, 75, 55, 90, 65, 35];
              const h = heights[idx % heights.length];
              const isPlayingAnim = status === 'playing';

              return (
                <div
                  key={idx}
                  className="flex-1 rounded-full transition-all duration-150"
                  style={{
                    height: `${h}%`,
                    backgroundColor: active ? '#D94A56' : '#33333F',
                    opacity: isPlayingAnim && active ? (idx % 2 === 0 ? 0.95 : 0.75) : active ? 0.85 : 0.4,
                    transform: isPlayingAnim && active ? `scaleY(${0.8 + Math.sin(idx + currentTime * 4) * 0.25})` : 'scaleY(1)',
                  }}
                />
              );
            })}
          </div>

          {/* Interactive range slider */}
          <input
            type="range"
            min={0}
            max={duration || 100}
            step={0.1}
            value={currentTime}
            onChange={handleSeek}
            disabled={status === 'loading' || duration === 0}
            aria-label="Seek audio"
            className="w-full h-1 bg-[#272730] rounded-lg appearance-none cursor-pointer accent-[#D94A56] focus:outline-none"
          />
        </div>
      </div>
    </div>
  );
};
