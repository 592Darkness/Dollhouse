/**
 * Low-latency sentence-chunked streaming PCM audio queue powered by Gemini 3.8 TTS
 * (24 kHz Web Audio) with strict sequential FIFO AudioBufferSourceNode scheduling.
 *
 * - Splits streaming assistant replies at sentence boundaries (>= 24 chars, abbreviation-safe)
 *   and queues completed sentences to `/api/tts/stream` immediately while text still streams.
 * - Shares a single pre-warmed 24 kHz AudioContext across sessions for instant playback.
 * - Prefetches up to 2 sentences in parallel while scheduling AudioBuffers in strict FIFO order
 *   so sentence transitions are gapless and never overlap.
 * - Preserves exact selected Soul voiceName, voiceStyle, vocalDelivery, emotive/cloned profile,
 *   and language, with zero Web Speech API fallback (errors surface for inline Retry).
 */

import { streamSoulVoice } from '../services/geminiClient';
import { base64Pcm16ToFloat32 } from './liveAudio';
import {
  MIN_STREAM_TTS_SENTENCE_CHARS,
  extractCompletedSpokenSentences,
  sanitizeSpokenText,
  splitIntoSpokenSentences,
} from './spokenTextSanitizer';

export type StreamingQueueState = 'idle' | 'synthesizing' | 'buffering' | 'playing' | 'error';

export interface StreamingQueueVoiceConfig {
  voiceName: string;
  voiceStyle: string;
  vocalDelivery?: string;
  emotive?: boolean;
  clonedVoiceProfile?: string;
  voiceLanguage?: string;
}

export interface StreamingQueueStatusInfo {
  state: StreamingQueueState;
  currentSentenceIndex: number;
  totalSentences: number;
  currentSentenceText?: string;
  errorMessage?: string;
}

export type StreamVoiceTransport = typeof streamSoulVoice;

export interface StreamingAudioQueueDeps {
  streamVoice?: StreamVoiceTransport;
  createAudioContext?: () => AudioContext;
  maxConcurrentPrefetch?: number;
  minChunkChars?: number;
}

interface CachedSentencePcm {
  samples: Float32Array;
  sampleRate: number;
}

interface PcmChunk {
  samples: Float32Array;
  sampleRate: number;
}

interface SentenceAudioSlot {
  index: number;
  text: string;
  fetchState: 'queued' | 'fetching' | 'done' | 'error';
  bufferedChunks: PcmChunk[];
  nextChunkToSchedule: number;
  errorMessage?: string;
}

class PcmLruCache {
  private readonly maxEntries = 60;
  private readonly map = new Map<string, CachedSentencePcm>();

  public buildKey(cfg: StreamingQueueVoiceConfig, cleanText: string): string {
    return [
      cfg.voiceName.trim().toLowerCase(),
      (cfg.vocalDelivery || cfg.voiceStyle || '').trim().toLowerCase(),
      (cfg.clonedVoiceProfile || '').trim().toLowerCase(),
      (cfg.voiceLanguage || 'en-US').trim().toLowerCase(),
      cleanText.trim(),
    ].join('|');
  }

  public get(key: string): CachedSentencePcm | undefined {
    const val = this.map.get(key);
    if (!val) return undefined;
    this.map.delete(key);
    this.map.set(key, val);
    return val;
  }

  public set(key: string, val: CachedSentencePcm): void {
    if (this.map.has(key)) {
      this.map.delete(key);
    } else if (this.map.size >= this.maxEntries) {
      const oldest = this.map.keys().next().value;
      if (oldest) this.map.delete(oldest);
    }
    this.map.set(key, val);
  }
}

const pcmLruCache = new PcmLruCache();

function concatFloat32Arrays(chunks: Float32Array[]): Float32Array {
  let total = 0;
  for (const c of chunks) total += c.length;
  const merged = new Float32Array(total);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.length;
  }
  return merged;
}

export class StreamingAudioQueue {
  private readonly streamVoiceFn: StreamVoiceTransport;
  private readonly createAudioContextFn?: () => AudioContext;
  private readonly maxConcurrentPrefetch: number;
  private readonly minChunkChars: number;

  private voiceConfig: StreamingQueueVoiceConfig | null = null;
  private state: StreamingQueueState = 'idle';
  private sessionId = 0;

  private slots: SentenceAudioSlot[] = [];
  private nextSlotToFetch = 0;
  private currentPlayIndex = 0;
  private activeFetchWorkers = 0;

  private rawStreamBuffer = '';
  private processedRawOffset = 0;
  private isStreamFinalized = false;

  private audioCtx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private analyserNode: AnalyserNode | null = null;
  private analyserTimeData: Uint8Array<ArrayBuffer> | null = null;
  private smoothedSpeakingRms = 0;
  private nextStartTime = 0;
  private activeSources = new Set<AudioBufferSourceNode>();

  private streamFailed = false;
  private sessionAbortController: AbortController = new AbortController();
  private onStatusChangeCallback: ((info: StreamingQueueStatusInfo) => void) | null = null;

  constructor(
    onStatusChange?: (info: StreamingQueueStatusInfo) => void,
    deps?: StreamingAudioQueueDeps
  ) {
    if (onStatusChange) {
      this.onStatusChangeCallback = onStatusChange;
    }
    this.streamVoiceFn = deps?.streamVoice ?? streamSoulVoice;
    this.createAudioContextFn = deps?.createAudioContext;
    this.maxConcurrentPrefetch = Math.max(1, deps?.maxConcurrentPrefetch ?? 2);
    this.minChunkChars = deps?.minChunkChars ?? MIN_STREAM_TTS_SENTENCE_CHARS;
  }

  public setStatusCallback(cb: (info: StreamingQueueStatusInfo) => void): void {
    this.onStatusChangeCallback = cb;
  }

  private getAudioContext(): AudioContext {
    if (!this.audioCtx || this.audioCtx.state === 'closed') {
      if (this.createAudioContextFn) {
        this.audioCtx = this.createAudioContextFn();
      } else {
        const AudioContextClass =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        try {
          this.audioCtx = new AudioContextClass({ sampleRate: 24000 });
        } catch {
          this.audioCtx = new AudioContextClass();
        }
      }
      this.masterGain = null;
      this.analyserNode = null;
      this.analyserTimeData = null;
      this.nextStartTime = this.audioCtx.currentTime || 0;
    }
    return this.audioCtx;
  }

  private getOutputChain(ctx: AudioContext): AudioNode {
    if (!this.masterGain || !this.analyserNode || this.masterGain.context !== ctx) {
      const gain = ctx.createGain();
      gain.gain.value = 1;
      if (typeof ctx.createAnalyser === 'function') {
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.65;
        gain.connect(analyser);
        analyser.connect(ctx.destination);
        this.analyserNode = analyser;
        this.analyserTimeData = new Uint8Array(new ArrayBuffer(analyser.fftSize));
      } else {
        gain.connect(ctx.destination);
        this.analyserNode = null;
        this.analyserTimeData = null;
      }
      this.masterGain = gain;
    }
    return this.masterGain;
  }

  /**
   * Returns real-time smoothed RMS amplitude (0..1) from the 24 kHz Web Audio TTS pipeline.
   */
  public getSpeakingLevel(): number {
    if (
      !this.analyserNode ||
      !this.analyserTimeData ||
      !this.audioCtx ||
      this.audioCtx.state !== 'running' ||
      (this.state !== 'playing' && this.activeSources.size === 0)
    ) {
      this.smoothedSpeakingRms *= 0.72;
      if (this.smoothedSpeakingRms < 0.005) this.smoothedSpeakingRms = 0;
      return this.smoothedSpeakingRms;
    }

    this.analyserNode.getByteTimeDomainData(this.analyserTimeData);
    let sumSq = 0;
    const len = this.analyserTimeData.length;
    for (let i = 0; i < len; i += 1) {
      const centered = (this.analyserTimeData[i] - 128) / 128;
      sumSq += centered * centered;
    }
    const rawRms = Math.sqrt(sumSq / len);
    const normalized = Math.min(1, Math.max(0, (rawRms - 0.012) * 5.4));
    const coeff = normalized > this.smoothedSpeakingRms ? 0.42 : 0.2;
    this.smoothedSpeakingRms += (normalized - this.smoothedSpeakingRms) * coeff;
    return this.smoothedSpeakingRms;
  }

  /**
   * Pre-warms and unlocks the single shared 24 kHz AudioContext on a user gesture
   * so streamed sentence chunks schedule immediately without cold-start latency.
   */
  public unlockAudio(): void {
    if (typeof window === 'undefined' && !this.createAudioContextFn) return;
    try {
      const ctx = this.getAudioContext();
      this.getOutputChain(ctx);
      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        void ctx.resume().catch(() => {});
      }
      const silent = ctx.createBuffer(1, 1, 24000);
      const src = ctx.createBufferSource();
      src.buffer = silent;
      src.connect(ctx.destination);
      src.start(0);
    } catch {
      // ignore unlock errors when AudioContext isn't available (e.g. headless tests)
    }
  }

  private notifyStatus(extraError?: string): void {
    if (!this.onStatusChangeCallback) return;
    this.onStatusChangeCallback({
      state: this.state,
      currentSentenceIndex: this.currentPlayIndex,
      totalSentences: this.slots.length,
      currentSentenceText: this.slots[this.currentPlayIndex]?.text || '',
      errorMessage: extraError,
    });
  }

  public startSession(voiceConfig: StreamingQueueVoiceConfig): void {
    this.stop();
    this.voiceConfig = voiceConfig;
    this.sessionAbortController = new AbortController();
    this.state = 'synthesizing';
    this.slots = [];
    this.nextSlotToFetch = 0;
    this.currentPlayIndex = 0;
    this.activeFetchWorkers = 0;
    this.rawStreamBuffer = '';
    this.processedRawOffset = 0;
    this.isStreamFinalized = false;
    this.streamFailed = false;
    this.notifyStatus();
  }

  public onStreamChunk(partialText: string): void {
    if (this.sessionAbortController.signal.aborted || this.streamFailed) return;
    this.rawStreamBuffer = partialText;

    const extracted = extractCompletedSpokenSentences(partialText, this.processedRawOffset, {
      minChunkChars: this.minChunkChars,
      flush: false,
    });

    if (extracted.nextRawOffset > this.processedRawOffset) {
      this.processedRawOffset = extracted.nextRawOffset;
    }

    for (const sentence of extracted.sentences) {
      this.enqueueSentence(sentence);
    }
  }

  public onStreamEnd(finalText?: string): void {
    if (this.sessionAbortController.signal.aborted || this.streamFailed) return;
    this.isStreamFinalized = true;

    const resolvedFinal = finalText !== undefined ? finalText : this.rawStreamBuffer;
    const processedPrefix = this.rawStreamBuffer.slice(0, this.processedRawOffset);

    if (resolvedFinal.startsWith(processedPrefix)) {
      const extracted = extractCompletedSpokenSentences(resolvedFinal, this.processedRawOffset, {
        minChunkChars: this.minChunkChars,
        flush: true,
      });
      this.processedRawOffset = extracted.nextRawOffset;
      for (const sentence of extracted.sentences) {
        this.enqueueSentence(sentence);
      }
    } else if (this.slots.length === 0) {
      const fallbackSentences = splitIntoSpokenSentences(resolvedFinal, this.minChunkChars);
      for (const sentence of fallbackSentences) {
        this.enqueueSentence(sentence);
      }
    }

    if (this.slots.length === 0) {
      this.stop();
    } else {
      this.pumpPrefetchWorkers();
      this.flushFifoScheduler();
    }
  }

  public playFullText(text: string, voiceConfig: StreamingQueueVoiceConfig): void {
    this.unlockAudio();
    this.startSession(voiceConfig);
    const parsedSentences = splitIntoSpokenSentences(text, this.minChunkChars);
    if (parsedSentences.length === 0) {
      this.stop();
      return;
    }

    for (const sent of parsedSentences) {
      const clean = sanitizeSpokenText(sent);
      if (clean && clean.length >= 2) {
        this.slots.push({
          index: this.slots.length,
          text: clean,
          fetchState: 'queued',
          bufferedChunks: [],
          nextChunkToSchedule: 0,
        });
      }
    }
    this.isStreamFinalized = true;

    if (this.slots.length === 0) {
      this.stop();
      return;
    }

    this.pumpPrefetchWorkers();
    this.flushFifoScheduler();
  }

  private enqueueSentence(cleanSentence: string): void {
    const clean = cleanSentence.trim();
    if (!clean || clean.length < 2) return;
    this.slots.push({
      index: this.slots.length,
      text: clean,
      fetchState: 'queued',
      bufferedChunks: [],
      nextChunkToSchedule: 0,
    });
    this.pumpPrefetchWorkers();
    this.flushFifoScheduler();
  }

  private schedulePcmSamples(
    samples: Float32Array,
    sampleRate: number,
    sentenceIndex: number
  ): void {
    if (this.sessionAbortController.signal.aborted || samples.length === 0) return;

    const ctx = this.getAudioContext();
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      void ctx.resume().catch(() => {});
    }

    const buffer = ctx.createBuffer(1, samples.length, sampleRate);
    buffer.getChannelData(0).set(samples);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.getOutputChain(ctx));

    const now = ctx.currentTime || 0;
    if (this.nextStartTime < now + 0.015) {
      this.nextStartTime = now + 0.025;
    }
    const scheduledAt = this.nextStartTime;
    this.nextStartTime += buffer.duration;

    const activeSession = this.sessionId;
    this.activeSources.add(source);

    source.onended = () => {
      this.activeSources.delete(source);
      if (
        this.sessionId !== activeSession ||
        this.sessionAbortController.signal.aborted ||
        this.streamFailed
      ) {
        return;
      }

      this.maybeFinishSession();
    };

    if (this.currentPlayIndex !== sentenceIndex || this.state !== 'playing') {
      this.currentPlayIndex = sentenceIndex;
      this.state = 'playing';
      this.notifyStatus();
    }

    source.start(scheduledAt);
  }

  /**
   * Drains buffered PCM chunks onto the shared 24 kHz AudioContext strictly in
   * sequential FIFO order (slot 0 -> 1 -> 2...) so streamed sentences play gaplessly
   * without ever overlapping.
   */
  private flushFifoScheduler(): void {
    if (this.sessionAbortController.signal.aborted || this.streamFailed) return;

    while (this.currentPlayIndex < this.slots.length) {
      const slot = this.slots[this.currentPlayIndex];

      while (slot.nextChunkToSchedule < slot.bufferedChunks.length) {
        const chunk = slot.bufferedChunks[slot.nextChunkToSchedule];
        slot.nextChunkToSchedule += 1;
        this.schedulePcmSamples(chunk.samples, chunk.sampleRate, slot.index);
      }

      if (slot.fetchState === 'error') {
        this.failSession(slot.errorMessage || 'Gemini TTS voice streaming failed.');
        return;
      }

      if (slot.fetchState === 'done') {
        // Free intermediate PCM refs once scheduled
        slot.bufferedChunks = [];
        this.currentPlayIndex += 1;
        continue;
      }

      // Current FIFO head is still fetching/queued: wait before advancing to next slot
      if (this.activeSources.size === 0 && this.state !== 'playing') {
        const desiredState: StreamingQueueState =
          this.currentPlayIndex === 0 ? 'synthesizing' : 'buffering';
        if (this.state !== desiredState) {
          this.state = desiredState;
          this.notifyStatus();
        }
      }
      return;
    }

    this.maybeFinishSession();
  }

  private maybeFinishSession(): void {
    if (this.sessionAbortController.signal.aborted || this.streamFailed) return;
    if (
      this.activeSources.size === 0 &&
      this.activeFetchWorkers === 0 &&
      this.isStreamFinalized &&
      this.currentPlayIndex >= this.slots.length
    ) {
      if (this.state !== 'idle') {
        this.state = 'idle';
        this.notifyStatus();
      }
    }
  }

  private failSession(message: string): void {
    if (this.streamFailed) return;
    this.streamFailed = true;
    this.sessionAbortController.abort();
    this.clearActiveAudioNodes();
    this.state = 'error';
    this.notifyStatus(message);
  }

  private pumpPrefetchWorkers(): void {
    if (this.sessionAbortController.signal.aborted || this.streamFailed || !this.voiceConfig) {
      return;
    }

    while (
      this.activeFetchWorkers < this.maxConcurrentPrefetch &&
      this.nextSlotToFetch < this.slots.length
    ) {
      const slot = this.slots[this.nextSlotToFetch];
      this.nextSlotToFetch += 1;
      void this.runFetchSlot(slot, this.sessionId);
    }
  }

  private async runFetchSlot(slot: SentenceAudioSlot, activeSession: number): Promise<void> {
    if (
      this.sessionId !== activeSession ||
      this.sessionAbortController.signal.aborted ||
      this.streamFailed ||
      !this.voiceConfig
    ) {
      return;
    }

    const signal = this.sessionAbortController.signal;
    const cacheKey = pcmLruCache.buildKey(this.voiceConfig, slot.text);
    const cached = pcmLruCache.get(cacheKey);

    if (cached) {
      slot.bufferedChunks.push({
        samples: cached.samples,
        sampleRate: cached.sampleRate,
      });
      slot.fetchState = 'done';
      this.flushFifoScheduler();
      this.pumpPrefetchWorkers();
      return;
    }

    slot.fetchState = 'fetching';
    this.activeFetchWorkers += 1;

    const collectedChunks: Float32Array[] = [];
    let lastRate = 24000;

    try {
      await this.streamVoiceFn({
        text: slot.text,
        voiceName: this.voiceConfig.voiceName,
        voiceStyle: this.voiceConfig.voiceStyle,
        vocalDelivery: this.voiceConfig.vocalDelivery,
        emotive: this.voiceConfig.emotive,
        clonedVoiceProfile: this.voiceConfig.clonedVoiceProfile,
        voiceLanguage: this.voiceConfig.voiceLanguage,
        signal,
        onChunk: (pcmBase64, sampleRate) => {
          if (this.sessionId !== activeSession || signal.aborted || this.streamFailed) return;
          const float32 = base64Pcm16ToFloat32(pcmBase64);
          if (float32.length > 0) {
            lastRate = sampleRate || 24000;
            collectedChunks.push(float32);
            slot.bufferedChunks.push({
              samples: float32,
              sampleRate: lastRate,
            });
            if (slot.index === this.currentPlayIndex) {
              this.flushFifoScheduler();
            }
          }
        },
      });

      if (this.sessionId !== activeSession || signal.aborted || this.streamFailed) return;

      if (collectedChunks.length > 0) {
        pcmLruCache.set(cacheKey, {
          samples: concatFloat32Arrays(collectedChunks),
          sampleRate: lastRate,
        });
      }

      slot.fetchState = 'done';
      this.flushFifoScheduler();
    } catch (err) {
      if (this.sessionId === activeSession && !signal.aborted && !this.streamFailed) {
        slot.fetchState = 'error';
        slot.errorMessage =
          err instanceof Error && err.message
            ? err.message
            : 'Gemini TTS voice streaming failed.';
        this.flushFifoScheduler();
      }
    } finally {
      if (this.sessionId === activeSession) {
        this.activeFetchWorkers = Math.max(0, this.activeFetchWorkers - 1);
        this.pumpPrefetchWorkers();
        this.maybeFinishSession();
      }
    }
  }

  private clearActiveAudioNodes(): void {
    for (const src of this.activeSources) {
      try {
        src.onended = null;
        src.stop();
        src.disconnect();
      } catch {
        // ignore already stopped
      }
    }
    this.activeSources.clear();
    if (this.audioCtx) {
      this.nextStartTime = this.audioCtx.currentTime || 0;
    } else {
      this.nextStartTime = 0;
    }
  }

  /**
   * Instantly stops playback, cancels all in-flight TTS streams, and flushes pending FIFO chunks
   * while preserving the pre-warmed 24 kHz AudioContext for low-latency subsequent playback.
   */
  public stop(): void {
    this.sessionId += 1;
    this.sessionAbortController.abort();
    this.clearActiveAudioNodes();

    this.slots = [];
    this.nextSlotToFetch = 0;
    this.currentPlayIndex = 0;
    this.activeFetchWorkers = 0;
    this.processedRawOffset = 0;
    this.rawStreamBuffer = '';
    this.isStreamFinalized = false;
    this.streamFailed = false;
    this.smoothedSpeakingRms = 0;
    this.state = 'idle';
    this.notifyStatus();
  }

  public get isPlaying(): boolean {
    return this.state === 'playing';
  }

  public get currentState(): StreamingQueueState {
    return this.state;
  }
}

// Global instance for chat playback
export const streamingAudioQueue = new StreamingAudioQueue();
