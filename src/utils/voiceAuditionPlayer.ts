import { base64Pcm16ToFloat32 } from './liveAudio';
import { previewVoiceSample } from '../services/geminiClient';
import { getVoiceMeta } from '../constants/geminiVoices';

export interface VoiceAuditionState {
  playingVoiceId: string | null;
  loadingVoiceId: string | null;
  error: string | null;
}

export type AuditionStateListener = (state: VoiceAuditionState) => void;

class VoiceAuditionPlayer {
  private audioCtx: AudioContext | null = null;
  private currentSource: AudioBufferSourceNode | null = null;
  private activeAbortController: AbortController | null = null;
  private currentVoiceId: string | null = null;
  private isLoading = false;
  private lastError: string | null = null;
  private listeners = new Set<AuditionStateListener>();

  private getAudioContext(): AudioContext {
    if (!this.audioCtx || this.audioCtx.state === 'closed') {
      const AudioContextClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.audioCtx = new AudioContextClass();
    }
    return this.audioCtx;
  }

  public subscribe(listener: AuditionStateListener): () => void {
    this.listeners.add(listener);
    listener(this.getState());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify() {
    const state = this.getState();
    for (const l of this.listeners) {
      try {
        l(state);
      } catch {
        // ignore listener errors
      }
    }
  }

  public getState(): VoiceAuditionState {
    return {
      playingVoiceId: !this.isLoading ? this.currentVoiceId : null,
      loadingVoiceId: this.isLoading ? this.currentVoiceId : null,
      error: this.lastError,
    };
  }

  public stop(): void {
    if (this.activeAbortController) {
      this.activeAbortController.abort();
      this.activeAbortController = null;
    }
    if (this.currentSource) {
      try {
        this.currentSource.stop();
        this.currentSource.disconnect();
      } catch {
        // already stopped
      }
      this.currentSource = null;
    }
    this.currentVoiceId = null;
    this.isLoading = false;
    this.notify();
  }

  public async play(
    voiceId: string,
    options?: {
      text?: string;
      vocalDelivery?: string;
      voiceStyle?: string;
    }
  ): Promise<void> {
    // If the same voice is already playing or loading, stop it (toggle off)
    if (this.currentVoiceId === voiceId) {
      this.stop();
      return;
    }

    // Stop any other active voice preview
    this.stop();

    const voiceMeta = getVoiceMeta(voiceId);
    const textToSpeak = options?.text || voiceMeta.sampleLine;
    const vocalDelivery = options?.vocalDelivery || options?.voiceStyle || '';

    this.currentVoiceId = voiceId;
    this.isLoading = true;
    this.lastError = null;
    this.notify();

    const controller = new AbortController();
    this.activeAbortController = controller;

    try {
      const res = await previewVoiceSample({
        voiceName: voiceId,
        text: textToSpeak,
        vocalDelivery,
        voiceStyle: options?.voiceStyle,
        signal: controller.signal,
      });

      if (controller.signal.aborted) return;

      const ctx = this.getAudioContext();
      if (ctx.state === 'suspended') {
        await ctx.resume().catch(() => {});
      }

      let audioBuffer: AudioBuffer;

      // Prefer raw PCM 24kHz decode if available for bit-perfect fidelity
      if (res.rawPcmBase64) {
        const float32 = base64Pcm16ToFloat32(res.rawPcmBase64);
        audioBuffer = ctx.createBuffer(1, float32.length, res.sampleRate || 24000);
        audioBuffer.getChannelData(0).set(float32);
      } else {
        // Fall back to decoding WAV buffer via Web Audio decodeAudioData
        const binary = atob(res.audioBase64);
        const len = binary.length;
        const bytes = new Uint8Array(len);
        for (let i = 0; i < len; i++) {
          bytes[i] = binary.charCodeAt(i);
        }
        audioBuffer = await ctx.decodeAudioData(bytes.buffer.slice(0));
      }

      if (controller.signal.aborted) return;

      const source = ctx.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(ctx.destination);

      source.onended = () => {
        if (this.currentSource === source) {
          this.currentSource = null;
          this.currentVoiceId = null;
          this.isLoading = false;
          this.notify();
        }
      };

      this.currentSource = source;
      this.isLoading = false;
      this.notify();

      source.start(0);
    } catch (err) {
      if (!controller.signal.aborted) {
        this.lastError = (err as Error).message || 'Failed to play voice preview.';
        this.currentVoiceId = null;
        this.isLoading = false;
        this.notify();
      }
    } finally {
      if (this.activeAbortController === controller) {
        this.activeAbortController = null;
      }
    }
  }
}

// Module-level singleton instance for persistent playback across components
export const voiceAuditionPlayer = new VoiceAuditionPlayer();
