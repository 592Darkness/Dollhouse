/**
 * Streaming sentence audio queue with parallel prefetching, LRU caching,
 * single-instance audio reuse for mobile compatibility, and pre-sanitized sentence splitting.
 */

import { synthesizeSoulVoice } from '../services/geminiClient';
import { audioLruCache } from './audioLruCache';
import { sanitizeSpokenText, splitIntoSpokenSentences } from './spokenTextSanitizer';

export type StreamingQueueState = 'idle' | 'synthesizing' | 'buffering' | 'playing' | 'error';

export interface StreamingQueueVoiceConfig {
  voiceName: string;
  voiceStyle: string;
  vocalDelivery?: string;
  emotive?: boolean;
  clonedVoiceProfile?: string;
}

export interface StreamingQueueStatusInfo {
  state: StreamingQueueState;
  currentSentenceIndex: number;
  totalSentences: number;
  currentSentenceText?: string;
  errorMessage?: string;
}

export class StreamingAudioQueue {
  private voiceConfig: StreamingQueueVoiceConfig | null = null;
  private state: StreamingQueueState = 'idle';

  // State arrays for current session
  private sentences: string[] = [];
  private audioUrls: Array<string | null> = [];
  private fetchControllers: Array<AbortController | null> = [];
  private fetchPromises: Array<Promise<string | null> | null> = [];

  private rawStreamBuffer = '';
  private lastProcessedCleanPos = 0;
  private isStreamFinalized = false;

  private currentPlayIndex = 0;
  private sharedAudio: HTMLAudioElement | null = null;
  private activeAudio: HTMLAudioElement | null = null;
  private interSentenceTimer: number | null = null;

  private onStatusChangeCallback: ((info: StreamingQueueStatusInfo) => void) | null = null;
  private sessionAbortController: AbortController = new AbortController();

  constructor(onStatusChange?: (info: StreamingQueueStatusInfo) => void) {
    if (onStatusChange) {
      this.onStatusChangeCallback = onStatusChange;
    }
  }

  public setStatusCallback(cb: (info: StreamingQueueStatusInfo) => void): void {
    this.onStatusChangeCallback = cb;
  }

  private notifyStatus(extraError?: string): void {
    if (!this.onStatusChangeCallback) return;
    this.onStatusChangeCallback({
      state: this.state,
      currentSentenceIndex: this.currentPlayIndex,
      totalSentences: this.sentences.length,
      currentSentenceText: this.sentences[this.currentPlayIndex] || '',
      errorMessage: extraError,
    });
  }

  /**
   * Starts a new streaming session with the specified voice configuration.
   */
  public startSession(voiceConfig: StreamingQueueVoiceConfig): void {
    this.stop();
    this.voiceConfig = voiceConfig;
    this.sessionAbortController = new AbortController();
    this.state = 'synthesizing';
    this.sentences = [];
    this.audioUrls = [];
    this.fetchControllers = [];
    this.fetchPromises = [];
    this.rawStreamBuffer = '';
    this.lastProcessedCleanPos = 0;
    this.isStreamFinalized = false;
    this.currentPlayIndex = 0;
    this.notifyStatus();
  }

  /**
   * Ingests partial text chunks from a live streaming reply, stripping URLs and markdown
   * before detecting sentence boundaries to prevent version numbers (e.g. v2.0) or links from chopping lines.
   */
  public onStreamChunk(partialText: string): void {
    if (this.sessionAbortController.signal.aborted) return;
    this.rawStreamBuffer = partialText;

    // Sanitize the accumulated buffer to strip URLs, markdown, emojis, etc. before boundary detection
    const cleanBuffer = sanitizeSpokenText(this.rawStreamBuffer);

    // Scan for sentence boundaries (. ! ? \n) beyond the last processed position in clean text
    const boundaryRegex = /[.!?]\s+|\n+/g;
    boundaryRegex.lastIndex = this.lastProcessedCleanPos;

    let match: RegExpExecArray | null;
    let cutPos = -1;

    while ((match = boundaryRegex.exec(cleanBuffer)) !== null) {
      cutPos = match.index + match[0].length;
    }

    if (cutPos > this.lastProcessedCleanPos) {
      const newChunk = cleanBuffer.slice(this.lastProcessedCleanPos, cutPos);
      this.lastProcessedCleanPos = cutPos;

      const newSentences = splitIntoSpokenSentences(newChunk);
      for (const sent of newSentences) {
        this.addSentence(sent);
      }
    }
  }

  /**
   * Finalizes streaming text, capturing any remaining trailing text as the last sentence.
   */
  public onStreamEnd(finalText?: string): void {
    if (this.sessionAbortController.signal.aborted) return;
    this.isStreamFinalized = true;

    const fullText = finalText !== undefined ? finalText : this.rawStreamBuffer;
    const cleanFull = sanitizeSpokenText(fullText);

    if (cleanFull.length > this.lastProcessedCleanPos) {
      const remainder = cleanFull.slice(this.lastProcessedCleanPos);
      this.lastProcessedCleanPos = cleanFull.length;
      const remainingSentences = splitIntoSpokenSentences(remainder);
      for (const sent of remainingSentences) {
        this.addSentence(sent);
      }
    }

    // If no sentences were found at all, stop cleanly
    if (this.sentences.length === 0) {
      this.stop();
    } else {
      // Trigger prefetch for upcoming sentences
      this.triggerPrefetch();
    }
  }

  /**
   * Starts immediate playback of full text (for manual message replay),
   * splitting into sentences and playing sentence 1 within ~1s while prefetching 2 & 3.
   */
  public playFullText(text: string, voiceConfig: StreamingQueueVoiceConfig): void {
    this.startSession(voiceConfig);
    const parsedSentences = splitIntoSpokenSentences(text);
    if (parsedSentences.length === 0) {
      this.stop();
      return;
    }

    for (const sent of parsedSentences) {
      this.addSentence(sent);
    }
    this.isStreamFinalized = true;
    this.triggerPrefetch();
  }

  private addSentence(rawSentence: string): void {
    const clean = sanitizeSpokenText(rawSentence);
    if (!clean || clean.length < 2) return;

    const index = this.sentences.length;
    this.sentences.push(clean);
    this.audioUrls.push(null);
    this.fetchControllers.push(null);
    this.fetchPromises.push(null);

    // Immediately prefetch this sentence
    this.prefetchSentence(index);

    // If this is the very first sentence, initiate playback immediately
    if (index === 0 && this.state !== 'playing') {
      void this.playSentence(0);
    }
  }

  /**
   * Triggers parallel prefetch for up to 2 sentences ahead of currentPlayIndex.
   */
  private triggerPrefetch(): void {
    const prefetchLimit = Math.min(this.sentences.length, this.currentPlayIndex + 3);
    for (let i = this.currentPlayIndex; i < prefetchLimit; i++) {
      this.prefetchSentence(i);
    }
  }

  /**
   * Prefetches audio for a specific sentence index using LRU cache or /api/tts.
   */
  private prefetchSentence(index: number): Promise<string | null> {
    if (index >= this.sentences.length) return Promise.resolve(null);
    if (this.audioUrls[index]) return Promise.resolve(this.audioUrls[index]);
    if (this.fetchPromises[index]) return this.fetchPromises[index]!;

    const text = this.sentences[index];
    if (!this.voiceConfig || !text) return Promise.resolve(null);

    const cacheKey = audioLruCache.buildKey(
      this.voiceConfig.voiceName,
      this.voiceConfig.vocalDelivery || this.voiceConfig.voiceStyle,
      text
    );

    // 1. Check in-memory LRU cache (0ms instant resolution)
    const cachedUrl = audioLruCache.get(cacheKey);
    if (cachedUrl) {
      this.audioUrls[index] = cachedUrl;
      return Promise.resolve(cachedUrl);
    }

    // 2. Fetch from TTS server with AbortController
    const controller = new AbortController();
    this.fetchControllers[index] = controller;

    const promise = (async () => {
      try {
        const audioUrl = await synthesizeSoulVoice({
          text,
          voiceName: this.voiceConfig!.voiceName,
          voiceStyle: this.voiceConfig!.voiceStyle,
          vocalDelivery: this.voiceConfig!.vocalDelivery,
          emotive: this.voiceConfig!.emotive,
          clonedVoiceProfile: this.voiceConfig!.clonedVoiceProfile,
          signal: controller.signal,
        });

        if (this.sessionAbortController.signal.aborted || controller.signal.aborted) {
          return null;
        }

        // Store in LRU cache and array
        audioLruCache.set(cacheKey, audioUrl);
        this.audioUrls[index] = audioUrl;
        return audioUrl;
      } catch (err) {
        if (controller.signal.aborted || this.sessionAbortController.signal.aborted) {
          return null;
        }
        console.warn(`[StreamingAudioQueue] TTS failed for sentence ${index}:`, err);
        return null;
      } finally {
        this.fetchControllers[index] = null;
      }
    })();

    this.fetchPromises[index] = promise;
    return promise;
  }

  /**
   * Plays a sentence by index, then smoothly advances to the next sentence with an 80ms pause.
   * Reuses a single unlocked Audio instance (swapping .src) to bypass mobile browser tap-gesture expiration limits.
   */
  private async playSentence(index: number): Promise<void> {
    if (this.sessionAbortController.signal.aborted) return;
    this.currentPlayIndex = index;

    // Check if sentence audio is already available or wait for prefetch
    let audioUrl = this.audioUrls[index];
    if (!audioUrl) {
      this.state = 'buffering';
      this.notifyStatus();
      audioUrl = await this.prefetchSentence(index);
    }

    if (this.sessionAbortController.signal.aborted) return;

    if (!audioUrl) {
      // If audio synthesis failed for this chunk, attempt next sentence or complete
      if (index + 1 < this.sentences.length || !this.isStreamFinalized) {
        await this.playSentence(index + 1);
      } else {
        this.state = 'idle';
        this.notifyStatus();
      }
      return;
    }

    this.state = 'playing';
    this.notifyStatus();

    // Trigger prefetching for next 2 sentences concurrently
    this.triggerPrefetch();

    if (!this.sharedAudio) {
      this.sharedAudio = new Audio();
    }
    const audio = this.sharedAudio;
    this.activeAudio = audio;

    audio.src = audioUrl;

    audio.onended = () => {
      if (this.sessionAbortController.signal.aborted) return;
      this.activeAudio = null;

      const nextIndex = index + 1;
      if (nextIndex < this.sentences.length || !this.isStreamFinalized) {
        // Natural 80ms micro-pause between sentences
        this.interSentenceTimer = window.setTimeout(() => {
          this.interSentenceTimer = null;
          void this.playSentence(nextIndex);
        }, 80);
      } else {
        // All sentences completed
        this.state = 'idle';
        this.notifyStatus();
      }
    };

    audio.onerror = () => {
      if (this.sessionAbortController.signal.aborted) return;
      this.activeAudio = null;
      const nextIndex = index + 1;
      if (nextIndex < this.sentences.length || !this.isStreamFinalized) {
        void this.playSentence(nextIndex);
      } else {
        this.state = 'idle';
        this.notifyStatus();
      }
    };

    try {
      await audio.play();
    } catch (err) {
      if (this.sessionAbortController.signal.aborted) return;
      this.state = 'error';
      this.notifyStatus((err as Error).message);
    }
  }

  /**
   * Instantly stops playback and cancels all in-flight fetch requests.
   */
  public stop(): void {
    this.sessionAbortController.abort();

    if (this.interSentenceTimer !== null) {
      window.clearTimeout(this.interSentenceTimer);
      this.interSentenceTimer = null;
    }

    if (this.sharedAudio) {
      this.sharedAudio.pause();
      this.sharedAudio.src = '';
      this.sharedAudio.onended = null;
      this.sharedAudio.onerror = null;
    }
    this.activeAudio = null;

    // Cancel all in-flight sentence fetch requests
    for (const ctrl of this.fetchControllers) {
      if (ctrl && !ctrl.signal.aborted) {
        ctrl.abort();
      }
    }

    this.fetchControllers = [];
    this.fetchPromises = [];
    this.sentences = [];
    this.audioUrls = [];
    this.currentPlayIndex = 0;
    this.lastProcessedCleanPos = 0;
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
