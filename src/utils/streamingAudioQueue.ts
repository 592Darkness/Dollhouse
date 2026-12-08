/**
 * Streaming sentence audio queue with parallel prefetching, LRU caching,
 * single-instance audio reuse for mobile compatibility, pre-sanitized sentence splitting,
 * 8s fetch timeouts with 1 automatic retry, and synchronous audio unlocking on user gestures.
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

  /**
   * Synchronously unlocks the shared audio element on a user gesture (tap/click)
   * so mobile Chrome permits subsequent audio playback after async fetches complete.
   */
  public unlockAudio(): void {
    if (!this.sharedAudio) {
      this.sharedAudio = new Audio();
    }
    this.sharedAudio.src = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAZGF0YQQAAAAAAA==';
    this.sharedAudio.play().catch(() => {});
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
   * before detecting sentence boundaries.
   */
  public onStreamChunk(partialText: string): void {
    if (this.sessionAbortController.signal.aborted) return;
    this.rawStreamBuffer = partialText;

    const cleanBuffer = sanitizeSpokenText(this.rawStreamBuffer);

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

    if (this.sentences.length === 0) {
      this.stop();
    } else {
      this.triggerPrefetch();
    }
  }

  /**
   * Starts immediate playback of full text (for manual message replay).
   */
  public playFullText(text: string, voiceConfig: StreamingQueueVoiceConfig): void {
    this.unlockAudio();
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

    this.prefetchSentence(index);

    if (index === 0 && this.state !== 'playing') {
      void this.playSentence(0);
    }
  }

  private triggerPrefetch(): void {
    const prefetchLimit = Math.min(this.sentences.length, this.currentPlayIndex + 3);
    for (let i = this.currentPlayIndex; i < prefetchLimit; i++) {
      this.prefetchSentence(i);
    }
  }

  /**
   * Prefetches audio for a specific sentence index using LRU cache or /api/tts with 8s timeout and 1 automatic retry.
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

    const cachedUrl = audioLruCache.get(cacheKey);
    if (cachedUrl) {
      this.audioUrls[index] = cachedUrl;
      return Promise.resolve(cachedUrl);
    }

    const controller = new AbortController();
    this.fetchControllers[index] = controller;

    const timeoutSignal = AbortSignal.timeout(8000);
    timeoutSignal.addEventListener('abort', () => {
      if (!controller.signal.aborted) {
        controller.abort();
      }
    });

    const promise = (async () => {
      let attempts = 0;
      while (attempts < 2) {
        attempts++;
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

          audioLruCache.set(cacheKey, audioUrl);
          this.audioUrls[index] = audioUrl;
          return audioUrl;
        } catch (err) {
          if (controller.signal.aborted || this.sessionAbortController.signal.aborted) {
            return null;
          }
          if (attempts >= 2) {
            console.warn(`[StreamingAudioQueue] TTS failed for sentence ${index} after retry:`, err);
            return null;
          }
          await new Promise((res) => setTimeout(res, 300));
        } finally {
          if (attempts >= 2) {
            this.fetchControllers[index] = null;
          }
        }
      }
      return null;
    })();

    this.fetchPromises[index] = promise;
    return promise;
  }

  /**
   * Plays a sentence by index with single audio instance reuse and no browser voice fallback.
   */
  private async playSentence(index: number): Promise<void> {
    if (this.sessionAbortController.signal.aborted) return;
    this.currentPlayIndex = index;

    try {
      let audioUrl = this.audioUrls[index];
      if (!audioUrl) {
        this.state = 'buffering';
        this.notifyStatus();
        audioUrl = await this.prefetchSentence(index);
      }

      if (this.sessionAbortController.signal.aborted) return;

      if (!audioUrl) {
        // Fallback to Web Speech API if TTS quota/failure occurred
        const text = this.sentences[index];
        if (text && typeof window !== 'undefined' && 'speechSynthesis' in window) {
          this.speakWithWebSpeech(text, index);
          return;
        }

        const nextIndex = index + 1;
        if (nextIndex < this.sentences.length || !this.isStreamFinalized) {
          await this.playSentence(nextIndex);
        } else {
          this.state = 'idle';
          this.notifyStatus();
        }
        return;
      }

      this.state = 'playing';
      this.notifyStatus();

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
          this.interSentenceTimer = window.setTimeout(() => {
            this.interSentenceTimer = null;
            void this.playSentence(nextIndex);
          }, 80);
        } else {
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
      } catch (playErr) {
        if (this.sessionAbortController.signal.aborted) return;
        throw playErr;
      }
    } catch (err) {
      if (this.sessionAbortController.signal.aborted) return;
      console.warn(`[StreamingAudioQueue] Error playing sentence ${index}:`, err);
      const nextIndex = index + 1;
      if (nextIndex < this.sentences.length || !this.isStreamFinalized) {
        void this.playSentence(nextIndex);
      } else {
        this.state = 'idle';
        this.notifyStatus((err as Error).message);
      }
    } finally {
      if (this.state === 'buffering' && !this.activeAudio) {
        this.state = 'idle';
        this.notifyStatus();
      }
    }
  }

  private speakWithWebSpeech(text: string, index: number): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      const nextIndex = index + 1;
      if (nextIndex < this.sentences.length || !this.isStreamFinalized) {
        void this.playSentence(nextIndex);
      } else {
        this.state = 'idle';
        this.notifyStatus();
      }
      return;
    }

    this.state = 'playing';
    this.notifyStatus();

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 1.0;
    utterance.pitch = 1.0;

    utterance.onend = () => {
      if (this.sessionAbortController.signal.aborted) return;
      const nextIndex = index + 1;
      if (nextIndex < this.sentences.length || !this.isStreamFinalized) {
        this.interSentenceTimer = window.setTimeout(() => {
          this.interSentenceTimer = null;
          void this.playSentence(nextIndex);
        }, 80);
      } else {
        this.state = 'idle';
        this.notifyStatus();
      }
    };

    utterance.onerror = () => {
      if (this.sessionAbortController.signal.aborted) return;
      const nextIndex = index + 1;
      if (nextIndex < this.sentences.length || !this.isStreamFinalized) {
        void this.playSentence(nextIndex);
      } else {
        this.state = 'idle';
        this.notifyStatus();
      }
    };

    try {
      window.speechSynthesis.speak(utterance);
    } catch (e) {
      console.warn('[StreamingAudioQueue] WebSpeech fallback failed:', e);
      this.state = 'idle';
      this.notifyStatus();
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

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {}
    }

    if (this.sharedAudio) {
      this.sharedAudio.pause();
      this.sharedAudio.src = '';
      this.sharedAudio.onended = null;
      this.sharedAudio.onerror = null;
    }
    this.activeAudio = null;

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
