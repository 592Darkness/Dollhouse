import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Globe,
  Hand,
  Mic,
  MicOff,
  Monitor,
  PhoneOff,
  RefreshCw,
  Sparkles,
  VideoOff,
  X,
} from 'lucide-react';
import type { Soul } from '../types/soul';
import {
  base64Pcm16ToFloat32,
  createLiveMicWorkletUrl,
  float32ToPcm16Base64,
} from '../utils/liveAudio';
import { formatMindMapPromptBlock } from '../utils/mindMapEngine';
import { classifyGeminiError, computeRetryDelayMs } from '../utils/retryEngine';
import { resolveSoulPortraitStage } from '../data/starterPortraits';
import { SpeechCadenceAnalyzer, computeTimeDomainRms } from '../utils/vrmAnimationController';
import { LivingPortraitStage } from './LivingPortraitStage';
import { ThreeAvatarScene, type ThreeAvatarHandle } from './ThreeAvatarScene';

interface CallModalProps {
  open: boolean;
  initialVideo: boolean;
  soul: Soul;
  userName: string;
  onClose: () => void;
}

const LANGUAGES = [
  { code: 'en-US', label: 'English' },
  { code: 'es-ES', label: 'Spanish' },
  { code: 'fr-FR', label: 'French' },
  { code: 'ja-JP', label: 'Japanese' },
  { code: 'ko-KR', label: 'Korean' },
  { code: 'de-DE', label: 'German' },
];

const LIVE_CONNECT_TIMEOUT_MS = 12000;

export function CallModal({ open, initialVideo, soul, userName, onClose }: CallModalProps) {
  const [status, setStatus] = useState<'connecting' | 'live' | 'reconnecting' | 'error'>('connecting');
  const [reconnectAttempt, setReconnectAttempt] = useState(0);
  const [reconnectReason, setReconnectReason] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);
  const [muted, setMuted] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [screenOn, setScreenOn] = useState(false);
  const [arMode, setArMode] = useState(false);
  const [language, setLanguage] = useState(soul.voiceLanguage || 'en-US');
  const [userCaption, setUserCaption] = useState('');
  const [soulCaption, setSoulCaption] = useState('');
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);

  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const languageRef = useRef(language);
  languageRef.current = language;

  const speakingLevelRef = useRef(0);
  const speakingStatsRef = useRef({ rms: 0, syllable: 0 });
  const userSpeakingRef = useRef(false);
  const userSpeakHoldUntilRef = useRef(0);
  const threeRef = useRef<ThreeAvatarHandle | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const videoPreviewRef = useRef<HTMLVideoElement | null>(null);
  const videoStreamRef = useRef<MediaStream | null>(null);
  const frameIntervalRef = useRef<number | null>(null);
  const queuedSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const nextStartTimeRef = useRef(0);

  useEffect(() => {
    setLanguage(soul.voiceLanguage || 'en-US');
  }, [soul.id, soul.voiceLanguage]);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    let micStream: MediaStream | null = null;
    let inputCtx: AudioContext | null = null;
    let outputCtx: AudioContext | null = null;
    let analyser: AnalyserNode | null = null;
    let workletNode: AudioWorkletNode | null = null;
    let scriptNode: ScriptProcessorNode | null = null;
    let workletBlobUrl: string | null = null;
    let levelRaf = 0;
    let connectTimer = 0;
    let reconnectTimer = 0;
    let reconnectAttemptCount = 0;
    let terminalFatal = false;

    const speechAnalyzer = new SpeechCadenceAnalyzer();

    setStatus('connecting');
    setReconnectAttempt(0);
    setReconnectReason(null);
    setErrorMsg(null);
    setUserCaption('');
    setSoulCaption('');
    speakingLevelRef.current = 0;
    speakingStatsRef.current.rms = 0;
    speakingStatsRef.current.syllable = 0;
    userSpeakingRef.current = false;

    const stopQueuedPlayback = () => {
      for (const src of queuedSourcesRef.current) {
        try {
          src.stop();
        } catch {
          // ignore already stopped
        }
      }
      queuedSourcesRef.current = [];
      if (outputCtx) {
        nextStartTimeRef.current = outputCtx.currentTime;
      }
      speechAnalyzer.reset();
      speakingLevelRef.current = 0;
      speakingStatsRef.current.rms = 0;
      speakingStatsRef.current.syllable = 0;
    };

    const failCall = (msg: string) => {
      if (cancelled) return;
      terminalFatal = true;
      window.clearTimeout(connectTimer);
      window.clearTimeout(reconnectTimer);
      setStatus('error');
      setErrorMsg(msg);
    };

    const lockedTraits = soul.traits.filter((t) => t.locked).map((t) => t.label);
    const mindMapBlock = formatMindMapPromptBlock(soul.mindMap);
    const systemInstruction = [
      `You are ${soul.name} (${soul.pronouns || 'they/them'}), ${soul.tagline || 'a close companion'}.`,
      `Speaking live with ${userName || 'You'} (${soul.relationship || 'Close friend'}).`,
      soul.backstory ? `Backstory: ${soul.backstory.slice(0, 600)}` : '',
      lockedTraits.length ? `Immutable Traits: ${lockedTraits.join(', ')}` : '',
      soul.keyMemories ? `Key Memories: ${soul.keyMemories.slice(0, 400)}` : '',
      (soul.vocalDelivery || soul.voiceStyle)
        ? `Vocal Delivery & Pacing Direction: ${soul.vocalDelivery || soul.voiceStyle}`
        : '',
      soul.clonedVoiceProfile ? `Vocal timbre guide: ${soul.clonedVoiceProfile}` : '',
      mindMapBlock,
    ]
      .filter(Boolean)
      .join('\n');

    const connectLiveSocket = () => {
      if (cancelled || terminalFatal) return;
      window.clearTimeout(connectTimer);
      window.clearTimeout(reconnectTimer);

      let socketReady = false;
      let reconnectScheduled = false;

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const params = new URLSearchParams({
        soulName: soul.name,
        voiceName: soul.voiceName,
        language: languageRef.current,
        userName,
      });
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws/live-call?${params.toString()}`);
      wsRef.current = ws;

      const scheduleReconnect = (rawReason: string) => {
        if (cancelled || terminalFatal || reconnectScheduled) return;
        reconnectScheduled = true;
        window.clearTimeout(connectTimer);

        if (wsRef.current === ws) {
          wsRef.current = null;
        }
        try {
          ws.onopen = null;
          ws.onmessage = null;
          ws.onerror = null;
          ws.onclose = null;
          if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
            ws.close();
          }
        } catch {
          // ignore close errors
        }

        reconnectAttemptCount += 1;
        const delayMs = computeRetryDelayMs(reconnectAttemptCount);
        const classified = classifyGeminiError(rawReason);
        setStatus('reconnecting');
        setReconnectAttempt(reconnectAttemptCount);
        setReconnectReason(classified.reason || rawReason);

        reconnectTimer = window.setTimeout(() => {
          if (!cancelled && !terminalFatal) {
            connectLiveSocket();
          }
        }, delayMs);
      };

      connectTimer = window.setTimeout(() => {
        if (!socketReady && !cancelled && !terminalFatal) {
          scheduleReconnect('Live connection timed out');
        }
      }, LIVE_CONNECT_TIMEOUT_MS);

      ws.onopen = () => {
        if (cancelled || terminalFatal) return;
        ws.send(
          JSON.stringify({
            type: 'init',
            soulName: soul.name,
            userName,
            voiceName: soul.voiceName,
            language: languageRef.current,
            systemInstruction,
          })
        );
      };

      ws.onmessage = (ev) => {
        if (cancelled || terminalFatal) return;
        const msg = JSON.parse(ev.data) as {
          ready?: boolean;
          error?: string;
          fatal?: boolean;
          audio?: string;
          interrupted?: boolean;
          inputTranscript?: string;
          outputTranscript?: string;
        };
        if (msg.error) {
          const isFatal = msg.fatal === true || !classifyGeminiError(msg.error).retryable;
          if (isFatal) {
            failCall(msg.error);
            try {
              ws.close();
            } catch {
              // ignore
            }
          } else {
            scheduleReconnect(msg.error);
          }
          return;
        }
        if (msg.ready) {
          socketReady = true;
          reconnectAttemptCount = 0;
          window.clearTimeout(connectTimer);
          setReconnectAttempt(0);
          setReconnectReason(null);
          setStatus('live');
        }
        if (msg.interrupted) {
          stopQueuedPlayback();
        }
        if (msg.inputTranscript) {
          setUserCaption(msg.inputTranscript);
        }
        if (msg.outputTranscript) {
          setSoulCaption(msg.outputTranscript);
        }
        if (msg.audio && outputCtx && analyser) {
          const float32 = base64Pcm16ToFloat32(msg.audio);
          if (float32.length === 0) return;
          const buffer = outputCtx.createBuffer(1, float32.length, 24000);
          buffer.getChannelData(0).set(float32);
          const srcNode = outputCtx.createBufferSource();
          srcNode.buffer = buffer;
          srcNode.connect(analyser);

          const nowTime = outputCtx.currentTime;
          if (nextStartTimeRef.current < nowTime) {
            nextStartTimeRef.current = nowTime + 0.02;
          }
          srcNode.start(nextStartTimeRef.current);
          nextStartTimeRef.current += buffer.duration;
          queuedSourcesRef.current.push(srcNode);
          srcNode.onended = () => {
            queuedSourcesRef.current = queuedSourcesRef.current.filter((n) => n !== srcNode);
          };
        }
      };

      ws.onerror = () => {
        if (!cancelled && !terminalFatal) {
          scheduleReconnect('Live WebSocket connection interrupted');
        }
      };

      ws.onclose = (ev) => {
        if (cancelled || terminalFatal) return;
        scheduleReconnect(ev.reason || 'Live session interrupted');
      };
    };

    async function bootCall() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error('Microphone capture is not supported in this browser.');
        }

        try {
          micStream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
          });
        } catch (micErr) {
          const domErr = micErr as DOMException;
          if (domErr?.name === 'NotAllowedError' || domErr?.name === 'PermissionDeniedError') {
            throw new Error('Microphone permission denied. Please allow microphone access and tap Retry.');
          }
          throw new Error('Microphone unavailable. Connect a microphone and tap Retry.');
        }

        if (cancelled) return;

        inputCtx = new AudioContext({ sampleRate: 16000 });
        outputCtx = new AudioContext({ sampleRate: 24000 });
        await inputCtx.resume().catch(() => {});
        await outputCtx.resume().catch(() => {});

        analyser = outputCtx.createAnalyser();
        analyser.fftSize = 256;
        analyser.connect(outputCtx.destination);
        const timeDomainBuf = new Float32Array(analyser.fftSize);
        let lastRafMs = performance.now();

        const updateSpeakLevel = (nowMs: number) => {
          if (cancelled || !analyser) return;
          const dt = Math.max(0.001, Math.min(0.1, (nowMs - lastRafMs) / 1000));
          lastRafMs = nowMs;

          analyser.getFloatTimeDomainData(timeDomainBuf);
          const rawRms = computeTimeDomainRms(timeDomainBuf);
          const cadence = speechAnalyzer.update(rawRms, dt);
          speakingLevelRef.current = cadence.rms;
          speakingStatsRef.current.rms = cadence.rms;
          speakingStatsRef.current.syllable = cadence.syllable;

          if (nowMs > userSpeakHoldUntilRef.current) {
            userSpeakingRef.current = false;
          }

          levelRaf = requestAnimationFrame(updateSpeakLevel);
        };
        levelRaf = requestAnimationFrame(updateSpeakLevel);

        const sendAudioChunk = (samples: Float32Array) => {
          if (mutedRef.current) {
            userSpeakingRef.current = false;
            return;
          }
          const micRms = computeTimeDomainRms(samples);
          if (micRms > 0.06) {
            userSpeakingRef.current = true;
            userSpeakHoldUntilRef.current = performance.now() + 380;
          }

          const activeWs = wsRef.current;
          if (!activeWs || activeWs.readyState !== WebSocket.OPEN || !inputCtx) return;
          const base64 = float32ToPcm16Base64(samples, inputCtx.sampleRate, 16000);
          if (base64) {
            activeWs.send(JSON.stringify({ audio: base64 }));
          }
        };

        const source = inputCtx.createMediaStreamSource(micStream);
        let wiredWorklet = false;
        if (inputCtx.audioWorklet) {
          try {
            workletBlobUrl = createLiveMicWorkletUrl();
            await inputCtx.audioWorklet.addModule(workletBlobUrl);
            if (!cancelled) {
              workletNode = new AudioWorkletNode(inputCtx, 'live-mic-pcm-processor');
              workletNode.port.onmessage = (event) => {
                if (event.data instanceof Float32Array) {
                  sendAudioChunk(event.data);
                }
              };
              source.connect(workletNode);
              wiredWorklet = true;
            }
          } catch {
            // Fallback cleanly to ScriptProcessorNode below
          }
        }

        if (!wiredWorklet && !cancelled) {
          scriptNode = inputCtx.createScriptProcessor(4096, 1, 1);
          source.connect(scriptNode);
          scriptNode.connect(inputCtx.destination);
          scriptNode.onaudioprocess = (e) => {
            sendAudioChunk(e.inputBuffer.getChannelData(0));
          };
        }

        connectLiveSocket();
      } catch (err) {
        failCall(
          err instanceof Error
            ? err.message
            : 'Microphone permission or Live API connection failed.'
        );
      }
    }

    void bootCall();

    return () => {
      cancelled = true;
      window.clearTimeout(connectTimer);
      window.clearTimeout(reconnectTimer);
      cancelAnimationFrame(levelRaf);
      stopQueuedPlayback();
      if (frameIntervalRef.current) {
        window.clearInterval(frameIntervalRef.current);
        frameIntervalRef.current = null;
      }
      videoStreamRef.current?.getTracks().forEach((t) => t.stop());
      videoStreamRef.current = null;
      micStream?.getTracks().forEach((t) => t.stop());
      workletNode?.disconnect();
      scriptNode?.disconnect();
      if (workletBlobUrl) URL.revokeObjectURL(workletBlobUrl);
      if (wsRef.current) {
        wsRef.current.onopen = null;
        wsRef.current.onmessage = null;
        wsRef.current.onerror = null;
        wsRef.current.onclose = null;
        wsRef.current.close(1000, 'User ended');
        wsRef.current = null;
      }
      inputCtx?.close().catch(() => {});
      outputCtx?.close().catch(() => {});
    };
  }, [open, soul.id, retryToken]);

  const stopVideoSharing = () => {
    if (frameIntervalRef.current) {
      window.clearInterval(frameIntervalRef.current);
      frameIntervalRef.current = null;
    }
    videoStreamRef.current?.getTracks().forEach((t) => t.stop());
    videoStreamRef.current = null;
    setCameraOn(false);
    setScreenOn(false);
  };

  const startVideoStream = async (mode: 'camera' | 'screen') => {
    stopVideoSharing();
    try {
      const stream =
        mode === 'camera'
          ? await navigator.mediaDevices.getUserMedia({ video: true, audio: false })
          : await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      videoStreamRef.current = stream;
      if (mode === 'camera') setCameraOn(true);
      else setScreenOn(true);

      if (videoPreviewRef.current) {
        videoPreviewRef.current.srcObject = stream;
        videoPreviewRef.current.play().catch(() => {});
      }

      const offCanvas = document.createElement('canvas');
      offCanvas.width = 480;
      offCanvas.height = 360;
      const ctx = offCanvas.getContext('2d');

      // Send JPEG frames at 1 FPS max per Gemini Live constraints
      frameIntervalRef.current = window.setInterval(() => {
        const video = videoPreviewRef.current;
        const ws = wsRef.current;
        if (!video || !ctx || !ws || ws.readyState !== WebSocket.OPEN) return;
        if (video.videoWidth === 0) return;
        ctx.drawImage(video, 0, 0, offCanvas.width, offCanvas.height);
        const dataUrl = offCanvas.toDataURL('image/jpeg', 0.65);
        const base64 = dataUrl.split(',')[1];
        if (base64) {
          ws.send(JSON.stringify({ video: base64 }));
        }
      }, 1000);
    } catch {
      setErrorMsg(`Could not start ${mode} sharing.`);
    }
  };

  const handleLanguageChange = (nextLang: string) => {
    setLanguage(nextLang);
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ language: nextLang }));
    }
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={initialVideo ? `Video Call with ${soul.name}` : `Voice Call with ${soul.name}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-3 sm:p-6"
    >
      <div className="relative flex h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-stone-800 bg-[#141211] text-stone-100 shadow-2xl">
        {/* Call Header */}
        <div className="flex items-center justify-between border-b border-stone-800/90 px-4 py-3 sm:px-6">
          <div>
            <h2 className="font-serif text-lg font-medium text-stone-100">
              {initialVideo ? `Video Call · ${soul.name}` : `Voice Call · ${soul.name}`}
            </h2>
            <p className="text-xs text-stone-400">
              {status === 'connecting'
                ? 'Connecting Gemini Live session…'
                : status === 'reconnecting'
                  ? `Reconnecting live session (attempt ${reconnectAttempt})…`
                  : status === 'live'
                    ? 'Live · Speak freely or interrupt anytime'
                    : 'Connection failed'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5 rounded-xl border border-stone-800 bg-stone-900 px-2.5 py-1.5">
              <Globe className="h-3.5 w-3.5 text-stone-400" />
              <select
                value={language}
                onChange={(e) => handleLanguageChange(e.target.value)}
                aria-label="Call spoken language"
                className="bg-transparent text-xs text-stone-200 outline-none"
              >
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code} className="bg-stone-900">
                    {l.label}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close call window"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-stone-800 text-stone-300 hover:bg-stone-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* 2.5D Living Portrait or 3D Animated Avatar + AR Stage */}
        <div className="relative flex-1 bg-[#1A1614]">
          {(() => {
            const stageInfo = resolveSoulPortraitStage(soul);
            if (stageInfo.mode === '2.5d' && !arMode) {
              return (
                <LivingPortraitStage
                  name={soul.name}
                  portraitSrc={stageInfo.portraitSrc}
                  fallbackSrc={stageInfo.starterPreset.imageSrc}
                  accentColor={stageInfo.accentColor}
                  eyeY={stageInfo.eyeY}
                  mouthY={stageInfo.mouthY}
                  interactive
                  speakingLevelRef={speakingLevelRef}
                  className="h-full w-full"
                />
              );
            }
            return (
              <ThreeAvatarScene
                ref={threeRef}
                config={soul.avatarConfig}
                speakingLevelRef={speakingLevelRef}
                speakingStatsRef={speakingStatsRef}
                userSpeakingRef={userSpeakingRef}
                moodCueText={soulCaption || soul.mindMap.emotionalTrajectory}
                arMode={arMode}
                cameraAngle={initialVideo ? 'closeup' : 'front'}
                className="h-full w-full"
              />
            );
          })()}

          {/* Connecting / Reconnecting / Error Overlay */}
          {(status === 'connecting' || status === 'reconnecting') && (
            <div className="pointer-events-none absolute top-4 left-4 z-20 rounded-xl border border-stone-700/80 bg-[#141211]/90 px-3 py-1.5 text-xs text-stone-200 flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-amber-400 animate-pulse" />
              <span>
                {status === 'reconnecting'
                  ? `${reconnectReason || 'Connection interrupted'} — reconnecting (attempt ${reconnectAttempt})…`
                  : 'Handshaking with Gemini Live…'}
              </span>
            </div>
          )}

          {status === 'error' && errorMsg && (
            <div className="absolute inset-x-4 top-4 z-30 rounded-2xl border border-red-800/80 bg-red-950/95 px-4 py-3 text-xs text-red-100 shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
              <button
                type="button"
                onClick={() => setRetryToken((t) => t + 1)}
                className="px-3.5 py-2 rounded-xl bg-[#D94A56] text-white font-semibold flex items-center justify-center gap-1.5 shrink-0 hover:bg-[#C33B47]"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Retry
              </button>
            </div>
          )}

          {/* Local Camera / Screen Share PiP */}
          {(cameraOn || screenOn) && (
            <div className="absolute right-4 top-4 z-20 overflow-hidden rounded-2xl border border-stone-700 bg-black shadow-lg">
              <video
                ref={videoPreviewRef}
                autoPlay
                muted
                playsInline
                className="h-28 w-36 object-cover"
              />
            </div>
          )}

          {/* Live Transcripts */}
          <div className="pointer-events-none absolute inset-x-4 bottom-4 z-20 flex flex-col gap-1.5">
            {userCaption && (
              <div className="self-end rounded-2xl bg-[#272320] px-3.5 py-2 text-xs text-stone-200 shadow">
                You: {userCaption}
              </div>
            )}
            {soulCaption && (
              <div className="self-start rounded-2xl bg-[#D94A56] px-3.5 py-2 text-xs text-white shadow">
                {soul.name}: {soulCaption}
              </div>
            )}
          </div>
        </div>

        {/* Call Controls */}
        <div className="flex flex-wrap items-center justify-center gap-2.5 border-t border-stone-800/90 bg-[#141211] px-4 py-3.5">
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            className={`flex min-h-[44px] items-center gap-2 rounded-2xl px-4 text-xs font-medium transition ${
              muted
                ? 'bg-amber-600/20 text-amber-300 border border-amber-500/40'
                : 'bg-stone-800 text-stone-200 hover:bg-stone-700'
            }`}
          >
            {muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            <span>{muted ? 'Unmute' : 'Mute'}</span>
          </button>

          <button
            type="button"
            onClick={() => (cameraOn ? stopVideoSharing() : void startVideoStream('camera'))}
            className={`flex min-h-[44px] items-center gap-2 rounded-2xl px-4 text-xs font-medium transition ${
              cameraOn
                ? 'bg-emerald-600/20 text-emerald-300 border border-emerald-500/40'
                : 'bg-stone-800 text-stone-200 hover:bg-stone-700'
            }`}
          >
            {cameraOn ? <VideoOff className="h-4 w-4" /> : <Camera className="h-4 w-4" />}
            <span>{cameraOn ? 'Stop Cam' : 'Share Cam'}</span>
          </button>

          <button
            type="button"
            onClick={() => (screenOn ? stopVideoSharing() : void startVideoStream('screen'))}
            className={`flex min-h-[44px] items-center gap-2 rounded-2xl px-4 text-xs font-medium transition ${
              screenOn
                ? 'bg-emerald-600/20 text-emerald-300 border border-emerald-500/40'
                : 'bg-stone-800 text-stone-200 hover:bg-stone-700'
            }`}
          >
            <Monitor className="h-4 w-4" />
            <span>{screenOn ? 'Stop Screen' : 'Share Screen'}</span>
          </button>

          <button
            type="button"
            onClick={() => setArMode((a) => !a)}
            className={`flex min-h-[44px] items-center gap-2 rounded-2xl px-4 text-xs font-medium transition ${
              arMode
                ? 'bg-[#D94A56] text-white'
                : 'bg-stone-800 text-stone-200 hover:bg-stone-700'
            }`}
          >
            <Sparkles className="h-4 w-4" />
            <span>AR Mode</span>
          </button>

          <button
            type="button"
            onClick={() => threeRef.current?.triggerGesture('wave')}
            className="flex min-h-[44px] items-center gap-2 rounded-2xl bg-stone-800 px-3.5 text-xs font-medium text-stone-200 hover:bg-stone-700"
          >
            <Hand className="h-4 w-4" />
            <span>Wave</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="flex min-h-[44px] items-center gap-2 rounded-2xl bg-red-600 px-5 text-xs font-semibold text-white hover:bg-red-700"
          >
            <PhoneOff className="h-4 w-4" />
            <span>End Call</span>
          </button>
        </div>
      </div>
    </div>
  );
}
