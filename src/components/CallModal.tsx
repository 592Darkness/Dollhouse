import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Globe,
  Hand,
  Mic,
  MicOff,
  Monitor,
  PhoneOff,
  Sparkles,
  VideoOff,
  X,
} from 'lucide-react';
import type { Doll } from '../types/doll';
import { ThreeAvatarScene, type ThreeAvatarHandle } from './ThreeAvatarScene';

interface CallModalProps {
  open: boolean;
  initialVideo: boolean;
  doll: Doll;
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

function pcmFloat32ToBase64(float32: Float32Array): string {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToFloat32Pcm(base64: string): Float32Array<ArrayBuffer> {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const int16 = new Int16Array(bytes.buffer);
  const float32 = new Float32Array(new ArrayBuffer(int16.length * 4));
  for (let i = 0; i < int16.length; i++) {
    float32[i] = int16[i] / 0x8000;
  }
  return float32;
}

export function CallModal({ open, initialVideo, doll, userName, onClose }: CallModalProps) {
  const [status, setStatus] = useState<'connecting' | 'live' | 'error'>('connecting');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [screenOn, setScreenOn] = useState(false);
  const [arMode, setArMode] = useState(false);
  const [language, setLanguage] = useState(doll.voiceLanguage || 'en-US');
  const [userCaption, setUserCaption] = useState('');
  const [dollCaption, setDollCaption] = useState('');

  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const speakingLevelRef = useRef(0);
  const threeRef = useRef<ThreeAvatarHandle | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const videoPreviewRef = useRef<HTMLVideoElement | null>(null);
  const videoStreamRef = useRef<MediaStream | null>(null);
  const frameIntervalRef = useRef<number | null>(null);
  const queuedSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const nextStartTimeRef = useRef(0);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    let micStream: MediaStream | null = null;
    let inputCtx: AudioContext | null = null;
    let outputCtx: AudioContext | null = null;
    let analyser: AnalyserNode | null = null;
    let levelRaf = 0;

    setStatus('connecting');
    setErrorMsg(null);
    setUserCaption('');
    setDollCaption('');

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
      speakingLevelRef.current = 0;
    };

    async function bootCall() {
      try {
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const params = new URLSearchParams({
          dollName: doll.name,
          voiceName: doll.voiceName,
          language,
          userName,
          backstory: doll.backstory,
        });
        const ws = new WebSocket(`${protocol}//${window.location.host}/ws/live-call?${params.toString()}`);
        wsRef.current = ws;

        inputCtx = new AudioContext({ sampleRate: 16000 });
        outputCtx = new AudioContext({ sampleRate: 24000 });
        analyser = outputCtx.createAnalyser();
        analyser.fftSize = 128;
        analyser.connect(outputCtx.destination);
        const freqData = new Uint8Array(analyser.frequencyBinCount);

        const updateSpeakLevel = () => {
          if (cancelled || !analyser) return;
          analyser.getByteFrequencyData(freqData);
          let sum = 0;
          for (let i = 0; i < 16; i++) sum += freqData[i];
          speakingLevelRef.current = Math.min(1, sum / (16 * 120));
          levelRaf = requestAnimationFrame(updateSpeakLevel);
        };
        levelRaf = requestAnimationFrame(updateSpeakLevel);

        micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (cancelled) return;

        const source = inputCtx.createMediaStreamSource(micStream);
        const processor = inputCtx.createScriptProcessor(4096, 1, 1);
        source.connect(processor);
        processor.connect(inputCtx.destination);

        processor.onaudioprocess = (e) => {
          if (mutedRef.current || ws.readyState !== WebSocket.OPEN) return;
          const base64 = pcmFloat32ToBase64(e.inputBuffer.getChannelData(0));
          ws.send(JSON.stringify({ audio: base64 }));
        };

        ws.onmessage = (ev) => {
          const msg = JSON.parse(ev.data) as {
            ready?: boolean;
            error?: string;
            audio?: string;
            interrupted?: boolean;
            inputTranscript?: string;
            outputTranscript?: string;
          };
          if (msg.error) {
            setStatus('error');
            setErrorMsg(msg.error);
            return;
          }
          if (msg.ready) {
            setStatus('live');
          }
          if (msg.interrupted) {
            stopQueuedPlayback();
          }
          if (msg.inputTranscript) {
            setUserCaption(msg.inputTranscript);
          }
          if (msg.outputTranscript) {
            setDollCaption(msg.outputTranscript);
          }
          if (msg.audio && outputCtx && analyser) {
            const float32 = base64ToFloat32Pcm(msg.audio);
            const buffer = outputCtx.createBuffer(1, float32.length, 24000);
            buffer.copyToChannel(float32, 0);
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
          setStatus('error');
          setErrorMsg('Live call socket closed or failed to connect.');
        };
      } catch (err) {
        setStatus('error');
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Microphone permission or Live API connection failed.'
        );
      }
    }

    bootCall();

    return () => {
      cancelled = true;
      cancelAnimationFrame(levelRaf);
      stopQueuedPlayback();
      if (frameIntervalRef.current) window.clearInterval(frameIntervalRef.current);
      videoStreamRef.current?.getTracks().forEach((t) => t.stop());
      micStream?.getTracks().forEach((t) => t.stop());
      wsRef.current?.close();
      inputCtx?.close().catch(() => {});
      outputCtx?.close().catch(() => {});
    };
  }, [open, doll.id]);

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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-3 sm:p-6">
      <div className="relative flex h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-stone-800 bg-[#141211] text-stone-100 shadow-2xl">
        {/* Call Header */}
        <div className="flex items-center justify-between border-b border-stone-800/90 px-4 py-3 sm:px-6">
          <div>
            <h2 className="font-serif text-lg font-medium text-stone-100">
              {initialVideo ? `Video Call · ${doll.name}` : `Voice Call · ${doll.name}`}
            </h2>
            <p className="text-xs text-stone-400">
              {status === 'connecting'
                ? 'Connecting Gemini Live session…'
                : status === 'live'
                  ? 'Live · Speak freely or interrupt anytime'
                  : 'Connection issue'}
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

        {/* 3D Animated Avatar + AR Stage (Zero backdrop-blur over WebGL canvas) */}
        <div className="relative flex-1 bg-[#1A1614]">
          <ThreeAvatarScene
            ref={threeRef}
            config={doll.avatarConfig}
            speakingLevelRef={speakingLevelRef}
            arMode={arMode}
            cameraAngle={initialVideo ? 'closeup' : 'front'}
            className="h-full w-full"
          />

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
            {dollCaption && (
              <div className="self-start rounded-2xl bg-[#C65D47] px-3.5 py-2 text-xs text-white shadow">
                {doll.name}: {dollCaption}
              </div>
            )}
            {errorMsg && (
              <div className="rounded-2xl border border-red-800/70 bg-red-950/95 px-4 py-2.5 text-xs text-red-200">
                {errorMsg}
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
            onClick={() => (cameraOn ? stopVideoSharing() : startVideoStream('camera'))}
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
            onClick={() => (screenOn ? stopVideoSharing() : startVideoStream('screen'))}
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
                ? 'bg-[#C65D47] text-white'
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
