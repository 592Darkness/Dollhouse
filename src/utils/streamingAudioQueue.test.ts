import assert from 'node:assert/strict';
import test from 'node:test';
import {
  StreamingAudioQueue,
  type StreamingQueueStatusInfo,
  type StreamingQueueVoiceConfig,
} from './streamingAudioQueue';

function createPcm16Base64(sampleCount: number): string {
  const bytes = new Uint8Array(sampleCount * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < sampleCount; i++) {
    view.setInt16(i * 2, i % 2 === 0 ? 1200 : -1200, true);
  }
  return Buffer.from(bytes).toString('base64');
}

interface ScheduledNodeRecord {
  sentenceIdxTag: number;
  startTime: number;
  duration: number;
  stopped: boolean;
  onended: (() => void) | null;
}

function createMockAudioHarness() {
  let ctxCreatedCount = 0;
  let currentTime = 1.0;
  const scheduled: ScheduledNodeRecord[] = [];
  const activeRecords: ScheduledNodeRecord[] = [];

  const mockCtx = {
    state: 'running' as AudioContextState,
    get currentTime() {
      return currentTime;
    },
    destination: {} as AudioDestinationNode,
    resume: async () => {},
    createGain: () => ({
      gain: { value: 1 },
      connect: () => {},
      context: null as unknown as AudioContext,
    }),
    createAnalyser: () => ({
      fftSize: 256,
      smoothingTimeConstant: 0.65,
      connect: () => {},
      getByteTimeDomainData: () => {},
    }),
    createBuffer: (_channels: number, length: number, sampleRate: number) => {
      const data = new Float32Array(length);
      return {
        length,
        sampleRate,
        duration: length / sampleRate,
        getChannelData: () => data,
      } as unknown as AudioBuffer;
    },
    createBufferSource: () => {
      const record: ScheduledNodeRecord = {
        sentenceIdxTag: scheduled.length,
        startTime: 0,
        duration: 0,
        stopped: false,
        onended: null,
      };
      let nodeBuffer: { duration: number; length: number } | null = null;
      const src = {
        set buffer(b: AudioBuffer | null) {
          nodeBuffer = b as unknown as { duration: number; length: number } | null;
          record.duration = b ? b.duration : 0;
        },
        get buffer() {
          return nodeBuffer as unknown as AudioBuffer | null;
        },
        set onended(fn: (() => void) | null) {
          record.onended = fn;
        },
        get onended() {
          return record.onended;
        },
        connect: () => {},
        disconnect: () => {},
        start: (when = 0) => {
          // Ignore 1-sample silent unlockAudio ping
          if (nodeBuffer && nodeBuffer.length === 1) return;
          record.startTime = when;
          scheduled.push(record);
          activeRecords.push(record);
        },
        stop: () => {
          record.stopped = true;
        },
      };
      return src as unknown as AudioBufferSourceNode;
    },
  };

  // Point masterGain.context reference check to mockCtx
  const origCreateGain = mockCtx.createGain;
  mockCtx.createGain = () => {
    const g = origCreateGain();
    g.context = mockCtx as unknown as AudioContext;
    return g;
  };

  return {
    createAudioContext: () => {
      ctxCreatedCount += 1;
      return mockCtx as unknown as AudioContext;
    },
    getCreatedCount: () => ctxCreatedCount,
    scheduled,
    finishAllActiveSources: () => {
      while (activeRecords.length > 0) {
        const rec = activeRecords.shift()!;
        currentTime = Math.max(currentTime, rec.startTime + rec.duration);
        rec.onended?.();
      }
    },
  };
}

const VOICE_CFG: StreamingQueueVoiceConfig = {
  voiceName: 'Aoede',
  voiceStyle: 'Warm, conversational',
  vocalDelivery: 'Warm, conversational',
  voiceLanguage: 'en-US',
};

test('StreamingAudioQueue streams completed >=24-char sentences in strict FIFO order on a single shared AudioContext', async () => {
  const harness = createMockAudioHarness();
  const statuses: StreamingQueueStatusInfo[] = [];
  const dispatchedTexts: string[] = [];

  // Make sentence 1 resolve FASTER than sentence 0 to verify FIFO scheduler never plays out of order or overlaps!
  const deferredResolvers: Array<() => void> = [];
  const queue = new StreamingAudioQueue((st) => statuses.push(st), {
    createAudioContext: harness.createAudioContext,
    maxConcurrentPrefetch: 2,
    streamVoice: async (opts) => {
      dispatchedTexts.push(opts.text);
      const isSecond = dispatchedTexts.length === 2;
      if (!isSecond) {
        await new Promise<void>((resolve) => {
          deferredResolvers.push(resolve);
        });
      }
      if (opts.signal?.aborted) return;
      // 2400 samples @ 24kHz = 0.1s
      opts.onChunk(createPcm16Base64(2400), 24000);
    },
  });

  queue.unlockAudio();
  queue.startSession(VOICE_CFG);

  // Sentence 1 (>= 24 chars) and Sentence 2 (>= 24 chars)
  queue.onStreamChunk('First sentence is long enough here! ');
  queue.onStreamChunk('First sentence is long enough here! Second sentence is also long enough! ');
  queue.onStreamEnd('First sentence is long enough here! Second sentence is also long enough!');

  // Both sentences should have been queued immediately while text streamed
  assert.deepEqual(dispatchedTexts, [
    'First sentence is long enough here!',
    'Second sentence is also long enough!',
  ]);

  // Wait a tick for sentence 2 (which doesn't block) to finish fetching before sentence 1
  await new Promise((r) => setTimeout(r, 15));

  // Even though sentence 2 finished fetching first, ZERO audio nodes should be scheduled before sentence 1!
  assert.equal(harness.scheduled.length, 0);

  // Now resolve sentence 1
  deferredResolvers[0]?.();
  await new Promise((r) => setTimeout(r, 20));

  // Both buffers should now be scheduled sequentially and gaplessly on the exact same AudioContext
  assert.equal(harness.getCreatedCount(), 1);
  assert.equal(harness.scheduled.length, 2);
  assert.ok(
    Math.abs(harness.scheduled[1].startTime - (harness.scheduled[0].startTime + 0.1)) < 0.0001,
    `Expected gapless scheduling, got s0=${harness.scheduled[0].startTime}, s1=${harness.scheduled[1].startTime}`
  );

  harness.finishAllActiveSources();
  assert.equal(queue.currentState, 'idle');
  assert.ok(statuses.some((s) => s.state === 'playing'));
});

test('StreamingAudioQueue.stop() aborts in-flight TTS requests, stops active sources, and resets to idle', async () => {
  const harness = createMockAudioHarness();
  let abortedCount = 0;

  const queue = new StreamingAudioQueue(undefined, {
    createAudioContext: harness.createAudioContext,
    streamVoice: async (opts) => {
      if (opts.text.includes('First')) {
        opts.onChunk(createPcm16Base64(2400), 24000);
        return;
      }
      await new Promise<void>((resolve) => {
        opts.signal?.addEventListener('abort', () => {
          abortedCount += 1;
          resolve();
        });
      });
    },
  });

  queue.startSession(VOICE_CFG);
  queue.onStreamChunk('First completed sentence right now! ');
  await new Promise((r) => setTimeout(r, 10));
  queue.onStreamChunk('First completed sentence right now! Second long sentence in flight now! ');
  await new Promise((r) => setTimeout(r, 10));

  assert.equal(harness.scheduled.length, 1);
  assert.equal(harness.scheduled[0].stopped, false);

  queue.stop();

  assert.equal(abortedCount, 1);
  assert.equal(harness.scheduled[0].stopped, true);
  assert.equal(queue.currentState, 'idle');

  // Re-starting another session reuses the single pre-warmed AudioContext
  queue.startSession(VOICE_CFG);
  assert.equal(harness.getCreatedCount(), 1);
  queue.stop();
});

test('StreamingAudioQueue propagates TTS stream errors cleanly for inline Retry UI', async () => {
  const harness = createMockAudioHarness();
  const statuses: StreamingQueueStatusInfo[] = [];

  const queue = new StreamingAudioQueue((st) => statuses.push(st), {
    createAudioContext: harness.createAudioContext,
    streamVoice: async () => {
      throw new Error('Gemini TTS rate limit reached. Tap Retry.');
    },
  });

  queue.playFullText('This sentence triggers an immediate error from TTS.', VOICE_CFG);
  await new Promise((r) => setTimeout(r, 15));

  assert.equal(queue.currentState, 'error');
  const errStatus = statuses.find((s) => s.state === 'error');
  assert.ok(errStatus);
  assert.match(errStatus.errorMessage || '', /rate limit/i);
});
