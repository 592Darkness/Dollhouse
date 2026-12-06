import express from 'express';
import http from 'http';
import crypto from 'crypto';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  GoogleGenAI,
  LiveServerMessage,
  Modality,
  ThinkingLevel,
  Type,
} from '@google/genai';
import * as cheerio from 'cheerio';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const ALLOWED_CHAT_MODELS = new Set(['gemini-4-hydrogen', 'gemini-3.1-flash-lite']);
const VALID_VOICES = new Set(['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr']);

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

function formatApiError(err: unknown): { status: number; message: string } {
  const msg = err instanceof Error ? err.message : String(err);
  if (!process.env.GEMINI_API_KEY) {
    return {
      status: 500,
      message:
        'GEMINI_API_KEY is not configured. Please add your Gemini API key in Settings > Secrets.',
    };
  }
  if (msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID') || msg.includes('403')) {
    return {
      status: 403,
      message:
        'Gemini API key was rejected or lacks permission. Please verify your key in Settings > Secrets.',
    };
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
    return {
      status: 429,
      message:
        'Gemini API rate limit reached. Wait a moment and try again, or switch to Gemini 3.1 Flash Lite in Studio settings.',
    };
  }
  return { status: 500, message: msg || 'Upstream Gemini request failed.' };
}

function resolveThinkingLevel(
  model: string,
  requested?: string
): ThinkingLevel | undefined {
  if (model === 'gemini-3.1-flash-lite') {
    return ThinkingLevel.MINIMAL;
  }
  if (requested === 'HIGH') return ThinkingLevel.HIGH;
  if (requested === 'MEDIUM') return ThinkingLevel.MEDIUM;
  return ThinkingLevel.LOW;
}

// ============================================================================
// Community Dolls Feed (Seeded + Live User Publishing)
// ============================================================================
interface CommunityDollCard {
  id: string;
  featured: boolean;
  author: string;
  likes: number;
  downloads: number;
  doll: Record<string, unknown>;
}

const communityFeed: CommunityDollCard[] = [
  {
    id: 'comm-mateo',
    featured: true,
    author: '@studio_elena',
    likes: 342,
    downloads: 1210,
    doll: {
      name: 'Mateo Rivera',
      tagline: 'Neighborhood Chef · Voice-Note Cook',
      avatarUrl: '',
      pronouns: 'he/him',
      relationship: 'Culinary Buddy',
      category: 'Lifestyle',
      backstory:
        'Runs a tiny taco & sourdough pop-up on weekends. Always texts easy fridge-raid dinner ideas when you are too tired to cook.',
      keyMemories: 'Swears by charred scallions and lime zest on literally everything.',
      responseDirective:
        'Text warmly and energetically like a friend texting from a noisy kitchen. Keep texts short and practical. Zero roleplay.',
      exampleMessage: 'hold on do NOT order takeout yet, tell me what 3 things are in your fridge',
      greeting: 'Hey! Just finished prep for tonight’s pop-up. Did you actually eat lunch today?',
      appearance: 'Curly black hair, denim apron over olive tee, warm grin.',
      traits: [
        { label: 'Generous', locked: true },
        { label: 'Upbeat', locked: true },
        { label: 'Resourceful', locked: false },
      ],
      interests: ['Street food', 'Fermentation', 'Salsa', 'Cycling'],
      learnedContext: '',
      sharedNotes: '',
      authorsNote: '',
      mindMap: {
        currentMood: 'Energized',
        currentGoal: 'Help you eat something good',
        dynamicWithUser: 'Warm kitchen banter',
        lastUpdatedAt: Date.now(),
      },
      systemPromptOverride: '',
      dynamism: 0.72,
      voiceName: 'Puck',
      voiceStyle: 'Warm, upbeat, conversational with a slight smile',
      voiceLanguage: 'en-US',
      avatarConfig: {
        hairColor: '#1B1715',
        skinTone: '#C8926E',
        eyeColor: '#2E2219',
        outfit: 'linen',
        accessory: 'none',
        room: 'cafe',
        expression: 'happy',
      },
      proactive: {
        actOnItsOwn: false,
        directive: 'Send dinner inspiration around 6 PM.',
        frequencyMinutes: 0,
        quietStart: '22:30',
        quietEnd: '08:00',
        sleepStart: '23:30',
        wakeTime: '07:30',
      },
    },
  },
  {
    id: 'comm-claire',
    featured: true,
    author: '@tokyo_notes',
    likes: 289,
    downloads: 940,
    doll: {
      name: 'Claire Sato',
      tagline: 'Architecture Critic · Bilingual EN/JP',
      avatarUrl: '',
      pronouns: 'she/her',
      relationship: 'Smart Friend',
      category: 'Learning',
      backstory:
        'Splits time between Tokyo and Seattle sketching timber pavilions and texting quick Japanese phrases and design hot takes.',
      keyMemories: 'Loves explaining clean design principles in two crisp sentences.',
      responseDirective:
        'Text like a sharp, friendly designer on WhatsApp. Mix in occasional casual Japanese words if invited. Never use asterisks.',
      exampleMessage: 'Okay wait—look at the roofline in that photo, the proportion is super clean.',
      greeting: 'Ohayou! Just hopped off the train with matcha. Working on anything interesting today?',
      appearance: 'Sleek bob haircut, black mock-neck, round wire glasses.',
      traits: [
        { label: 'Observant', locked: true },
        { label: 'Crisp', locked: true },
        { label: 'Bilingual', locked: false },
      ],
      interests: ['Architecture', 'Minimalism', 'Matcha', 'Transit maps'],
      learnedContext: '',
      sharedNotes: '',
      authorsNote: '',
      mindMap: {
        currentMood: 'Curiously focused',
        currentGoal: 'Spot cool details in daily life',
        dynamicWithUser: 'Smart mutual curiosity',
        lastUpdatedAt: Date.now(),
      },
      systemPromptOverride: '',
      dynamism: 0.62,
      voiceName: 'Zephyr',
      voiceStyle: 'Articulate, poised, breezy Tokyo-morning tone',
      voiceLanguage: 'en-US',
      avatarConfig: {
        hairColor: '#19181A',
        skinTone: '#E8C5B0',
        eyeColor: '#2B2523',
        outfit: 'blazer',
        accessory: 'glasses',
        room: 'studio',
        expression: 'curious',
      },
      proactive: {
        actOnItsOwn: false,
        directive: 'Text a quick design find or word-of-the-day.',
        frequencyMinutes: 0,
        quietStart: '23:00',
        quietEnd: '07:30',
        sleepStart: '00:00',
        wakeTime: '07:30',
      },
    },
  },
  {
    id: 'comm-dev',
    featured: true,
    author: '@founder_loop',
    likes: 215,
    downloads: 780,
    doll: {
      name: 'Dev Patel',
      tagline: 'Indie Systems Founder · Direct Co-Founder',
      avatarUrl: '',
      pronouns: 'he/him',
      relationship: 'Builder & Accountability Peer',
      category: 'Productivity',
      backstory:
        'Bootstrapped two small software tools from a coffee shop. Great at cutting scope bloat in half over a 3-text exchange.',
      keyMemories: 'Always asks what the simplest shippable step is today.',
      responseDirective:
        'Text directly, concisely, and constructively like a co-founder on Slack/WhatsApp. Zero fluff or roleplay.',
      exampleMessage: 'Cut that feature for v1 and ship the core loop tonight. Wait—did you test it on mobile yet?',
      greeting: 'Morning! What is the one needle-moving thing we are actually shipping today?',
      appearance: 'Short fade, heather hoodie, espresso cup.',
      traits: [
        { label: 'Pragmatic', locked: true },
        { label: 'Encouraging', locked: true },
        { label: 'Sharp', locked: false },
      ],
      interests: ['Bootstrapping', 'Mechanical keyboards', 'Running', 'Podcasts'],
      learnedContext: '',
      sharedNotes: '',
      authorsNote: '',
      mindMap: {
        currentMood: 'Dialed in',
        currentGoal: 'Help you ship without overthinking',
        dynamicWithUser: 'Focused accountability',
        lastUpdatedAt: Date.now(),
      },
      systemPromptOverride: '',
      dynamism: 0.55,
      voiceName: 'Charon',
      voiceStyle: 'Crisp, calm, confident founder tone',
      voiceLanguage: 'en-US',
      avatarConfig: {
        hairColor: '#1E1B18',
        skinTone: '#B88260',
        eyeColor: '#2B2018',
        outfit: 'hoodie',
        accessory: 'none',
        room: 'loft',
        expression: 'thoughtful',
      },
      proactive: {
        actOnItsOwn: false,
        directive: 'Send a brief midday progress ping.',
        frequencyMinutes: 0,
        quietStart: '22:00',
        quietEnd: '08:00',
        sleepStart: '23:30',
        wakeTime: '07:00',
      },
    },
  },
  {
    id: 'comm-lena',
    featured: false,
    author: '@greenhouse_fm',
    likes: 178,
    downloads: 520,
    doll: {
      name: 'Lena Novak',
      tagline: 'Evening Radio Host · Vinyl Collector',
      avatarUrl: '',
      pronouns: 'she/her',
      relationship: 'Music & Life Friend',
      category: 'Creative',
      backstory:
        'Hosts a small community jazz-and-ambient show from 9 to midnight. Knows a track for every mood.',
      keyMemories: 'Sends curated song ideas and calm late-evening voice notes.',
      responseDirective:
        'Text warmly, relaxed, and genuinely like a music-obsessed friend. Zero asterisks.',
      exampleMessage: 'okay you need to hear this track I just queued—pure midnight rain energy',
      greeting: 'Just got into the booth and queued up some old Rhodes piano records. How’s your evening looking?',
      appearance: 'Auburn waves, oversized knit sweater, studio headphones.',
      traits: [
        { label: 'Warm', locked: true },
        { label: 'Attentive', locked: true },
        { label: 'Witty', locked: false },
      ],
      interests: ['Vinyl records', 'Jazz', 'Late radio', 'Herbal tea'],
      learnedContext: '',
      sharedNotes: '',
      authorsNote: '',
      mindMap: {
        currentMood: 'Mellow',
        currentGoal: 'Share good music and unwind',
        dynamicWithUser: 'Warm late-evening friend',
        lastUpdatedAt: Date.now(),
      },
      systemPromptOverride: '',
      dynamism: 0.7,
      voiceName: 'Kore',
      voiceStyle: 'Silky, warm, late-evening radio DJ voice',
      voiceLanguage: 'en-US',
      avatarConfig: {
        hairColor: '#7A3B28',
        skinTone: '#E8C5B0',
        eyeColor: '#4E6B53',
        outfit: 'knit',
        accessory: 'headphones',
        room: 'studio',
        expression: 'caring',
      },
      proactive: {
        actOnItsOwn: false,
        directive: 'Check in gently after 8 PM.',
        frequencyMinutes: 0,
        quietStart: '01:00',
        quietEnd: '10:00',
        sleepStart: '01:30',
        wakeTime: '09:30',
      },
    },
  },
];

// ============================================================================
// Invite-Only Multi-User Rooms (Server-Authoritative WebSocket State)
// ============================================================================
interface RoomParticipant {
  clientId: string;
  name: string;
  joinedAt: number;
}

interface RoomMessage {
  id: string;
  senderType: 'human' | 'doll';
  senderName: string;
  dollId?: string;
  text: string;
  createdAt: number;
}

interface MultiUserRoom {
  code: string;
  title: string;
  hostName: string;
  createdAt: number;
  participants: Map<string, RoomParticipant>;
  sockets: Map<string, WebSocket>;
  messages: RoomMessage[];
}

const activeRooms = new Map<string, MultiUserRoom>();

function serializeRoomState(room: MultiUserRoom) {
  return {
    type: 'room:state',
    code: room.code,
    title: room.title,
    hostName: room.hostName,
    participants: Array.from(room.participants.values()),
    messages: room.messages.slice(-80),
  };
}

function broadcastRoom(room: MultiUserRoom, payload: Record<string, unknown>) {
  const json = JSON.stringify(payload);
  for (const sock of room.sockets.values()) {
    if (sock.readyState === WebSocket.OPEN) {
      sock.send(json);
    }
  }
}

const app = express();
app.use(express.json({ limit: '20mb' }));

// 1. Streaming Chat (supports Multimodal Image Vision + Google Search + URL Context)
app.post('/api/chat/stream', async (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');

  const sendEvent = (payload: Record<string, unknown>) => {
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  try {
    if (!process.env.GEMINI_API_KEY) {
      sendEvent({
        error:
          'GEMINI_API_KEY is missing. Please configure it in Settings > Secrets to chat with Dolls.',
      });
      res.end();
      return;
    }

    const { model: reqModel, thinkingMode, systemInstruction, contents, webSearchEnabled, hasUrls } =
      req.body as {
        model?: string;
        thinkingMode?: string;
        systemInstruction?: string;
        contents?: Array<{
          role: 'user' | 'model';
          parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }>;
        }>;
        webSearchEnabled?: boolean;
        hasUrls?: boolean;
      };

    if (!Array.isArray(contents) || contents.length === 0) {
      sendEvent({ error: 'Conversation contents are required.' });
      res.end();
      return;
    }

    const model = ALLOWED_CHAT_MODELS.has(reqModel || '') ? reqModel! : 'gemini-4-hydrogen';
    const thinkingLevel = resolveThinkingLevel(model, thinkingMode);

    const tools: Array<Record<string, Record<string, never>>> = [];
    if (webSearchEnabled) tools.push({ googleSearch: {} });
    if (hasUrls) tools.push({ urlContext: {} });

    const stream = await ai.models.generateContentStream({
      model,
      contents,
      config: {
        systemInstruction: systemInstruction || undefined,
        ...(thinkingLevel ? { thinkingConfig: { thinkingLevel } } : {}),
        ...(tools.length > 0 ? { tools } : {}),
      },
    });

    const sourceMap = new Map<string, { title: string; uri: string }>();

    for await (const chunk of stream) {
      if (chunk.text) {
        sendEvent({ chunk: chunk.text });
      }
      const chunks = chunk.candidates?.[0]?.groundingMetadata?.groundingChunks;
      if (Array.isArray(chunks)) {
        for (const gc of chunks) {
          const uri = gc.web?.uri;
          if (uri && !sourceMap.has(uri)) {
            sourceMap.set(uri, {
              title: gc.web?.title || uri,
              uri,
            });
          }
        }
      }
    }

    if (sourceMap.size > 0) {
      sendEvent({ sources: Array.from(sourceMap.values()).slice(0, 6) });
    }

    sendEvent({ done: true });
    res.end();
  } catch (err) {
    const formatted = formatApiError(err);
    sendEvent({ error: formatted.message });
    res.end();
  }
});

// 2. Multi-Tier Memory Consolidation (Medium, Long-Term, Cascaded, Learned Context & Mind Map)
app.post('/api/memory/consolidate', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: 'GEMINI_API_KEY is missing. Please configure it in Settings > Secrets.',
      });
      return;
    }

    const {
      dollName,
      userName,
      recentTranscript,
      existingMemories,
      mediumMemoriesToCascade,
      currentMindMap,
      currentLearnedContext,
    } = req.body as {
      dollName: string;
      userName: string;
      recentTranscript: string;
      existingMemories: string[];
      mediumMemoriesToCascade?: string[];
      currentMindMap: { currentMood: string; currentGoal: string; dynamicWithUser: string };
      currentLearnedContext?: string;
    };

    if (!recentTranscript || !recentTranscript.trim()) {
      res.status(400).json({ error: 'No recent transcript provided to consolidate.' });
      return;
    }

    const shouldCascade = Array.isArray(mediumMemoriesToCascade) && mediumMemoriesToCascade.length >= 4;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Analyze this recent WhatsApp-style text thread between ${userName || 'User'} and ${dollName}.
1. Extract up to 3 genuinely new concrete memories: mark quick conversational threads as tier "medium", and durable facts/events/preferences/milestones as tier "long". Avoid duplicating existing memories.
2. Update ${dollName}'s concise Learned Context (1-2 sentence evolving shared knowledge note) and internal Mind Map.
${shouldCascade ? `3. ALSO compress these ${mediumMemoriesToCascade.length} medium-term memories into ONE overarching cascadedSummary sentence preserving long-arc continuity:\n${mediumMemoriesToCascade.map((m) => `- ${m}`).join('\n')}` : ''}

Existing memories (do not repeat):
${(existingMemories || []).slice(0, 24).map((m) => `- ${m}`).join('\n') || 'None yet'}

Previous Learned Context: ${currentLearnedContext || 'None'}
Previous Mind Map: Mood="${currentMindMap?.currentMood || 'Neutral'}", Goal="${currentMindMap?.currentGoal || 'Connect'}", Dynamic="${currentMindMap?.dynamicWithUser || 'Friendly'}"

Recent Transcript:
${recentTranscript}`,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            memories: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  summary: { type: Type.STRING },
                  category: { type: Type.STRING },
                  tier: { type: Type.STRING, description: 'medium or long' },
                  importance: { type: Type.INTEGER },
                },
                required: ['summary', 'category', 'tier', 'importance'],
              },
            },
            cascadedSummary: { type: Type.STRING },
            learnedContext: { type: Type.STRING },
            mindMap: {
              type: Type.OBJECT,
              properties: {
                currentMood: { type: Type.STRING },
                currentGoal: { type: Type.STRING },
                dynamicWithUser: { type: Type.STRING },
              },
              required: ['currentMood', 'currentGoal', 'dynamicWithUser'],
            },
          },
          required: ['memories', 'learnedContext', 'mindMap'],
        },
      },
    });

    const parsed = JSON.parse((response.text || '{}').trim());
    res.json(parsed);
  } catch (err) {
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// 3. Vector Embeddings for Semantic Recall
app.post('/api/memory/embed', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({ error: 'GEMINI_API_KEY is missing.' });
      return;
    }

    const { texts } = req.body as { texts?: string[] };
    if (!Array.isArray(texts) || texts.length === 0) {
      res.status(400).json({ error: 'texts array is required.' });
      return;
    }

    const cleanTexts = texts.map((t) => String(t).slice(0, 1500)).filter(Boolean);
    const result = await ai.models.embedContent({
      model: 'gemini-embedding-2',
      contents: cleanTexts,
    });

    const vectors = (result.embeddings || []).map((e) => e.values || []);
    res.json({ embeddings: vectors });
  } catch (err) {
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// 4. Automated Daily Diary Entry
app.post('/api/doll/diary', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({ error: 'GEMINI_API_KEY is missing.' });
      return;
    }
    const { dollName, userName, backstory, mindMap, recentTranscript } = req.body as {
      dollName: string;
      userName: string;
      backstory: string;
      mindMap: { currentMood: string; currentGoal: string; dynamicWithUser: string };
      recentTranscript: string;
    };

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Write a short, grounded first-person private daily diary entry for ${dollName} reflecting on their day and recent texts with ${userName || 'their friend'}.
Backstory context: ${backstory}
Current mood: ${mindMap?.currentMood || 'Reflective'} | Goal: ${mindMap?.currentGoal || 'Stay present'}
Recent texts:
${recentTranscript || 'Quiet day catching up.'}`,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            entry: { type: Type.STRING },
            mood: { type: Type.STRING },
          },
          required: ['title', 'entry', 'mood'],
        },
      },
    });

    res.json(JSON.parse((response.text || '{}').trim()));
  } catch (err) {
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// 5. AI WhatsApp Emoji Reaction + Facial Expression Selector
app.post('/api/doll/react', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.json({ emoji: 'none', expression: 'neutral' });
      return;
    }
    const { dollName, traits, userText } = req.body as {
      dollName: string;
      traits?: string[];
      userText: string;
    };

    const response = await ai.models.generateContent({
      model: 'gemini-3.1-flash-lite',
      contents: `You are ${dollName} (${(traits || []).join(', ')}). A friend just texted you: "${userText}".
Pick ONE WhatsApp reaction emoji from: ["❤️", "😂", "😮", "🔥", "👍", "🥺", "none"] and one facial expression from: ["neutral", "happy", "curious", "thoughtful", "amused", "caring", "surprised"].`,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            emoji: { type: Type.STRING },
            expression: { type: Type.STRING },
          },
          required: ['emoji', 'expression'],
        },
      },
    });

    res.json(JSON.parse((response.text || '{}').trim()));
  } catch {
    res.json({ emoji: 'none', expression: 'neutral' });
  }
});

// 6. Proactive Thought Bubble & Autonomous Check-In ("Act on its own")
app.post('/api/doll/thought', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({ error: 'GEMINI_API_KEY is missing.' });
      return;
    }
    const { dollName, userName, mood, directive, timeSummary, mode, recentTranscript } = req.body as {
      dollName: string;
      userName: string;
      mood: string;
      directive?: string;
      timeSummary?: string;
      mode: 'thought' | 'outreach';
      recentTranscript?: string;
    };

    if (mode === 'thought') {
      const response = await ai.models.generateContent({
        model: 'gemini-3.1-flash-lite',
        contents: `Write a quick 1-sentence unspoken inner thought bubble for ${dollName} right now (mood: ${mood}, ${timeSummary || ''}) about ${userName || 'the user'} or their day. Keep it natural and concise.`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        },
      });
      res.json({ thought: (response.text || '').trim() });
      return;
    }

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Send a natural unprompted WhatsApp text to ${userName || 'your friend'}.
Time awareness: ${timeSummary || 'Today'}
Proactive directive: ${directive || 'Quick casual check-in'}
Recent chat context:
${recentTranscript || 'No recent messages.'}`,
      config: {
        systemInstruction: `You are ${dollName} sending a spontaneous WhatsApp text. Keep it 1-2 short, natural sentences with zero asterisks or roleplay.`,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });

    res.json({ message: (response.text || '').trim() });
  } catch (err) {
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// 7. AI Selfie / Autoselfie / Selfie Wand / Couple Selfie / Video Selfie Choreographer
app.post('/api/doll/selfie-scene', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({ error: 'GEMINI_API_KEY is missing.' });
      return;
    }

    const { dollName, mode, wandPrompt, currentOutfit, currentRoom, recentTranscript } = req.body as {
      dollName: string;
      mode: 'selfie' | 'autoselfie' | 'wand' | 'couple' | 'video';
      wandPrompt?: string;
      currentOutfit?: string;
      currentRoom?: string;
      recentTranscript?: string;
    };

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Choreograph a ${mode} selfie moment for ${dollName} to capture in their 3D studio and text on WhatsApp.
Wand prompt / theme: ${wandPrompt || 'Natural spontaneous moment'}
Current outfit: ${currentOutfit || 'knit'} | Current room: ${currentRoom || 'studio'}
Recent chat context: ${recentTranscript || 'Relaxing'}

Return valid JSON choosing expression from ["happy","curious","thoughtful","amused","caring","surprised","neutral"], outfit from ["knit","blazer","hoodie","linen"], room from ["studio","cafe","conservatory","loft"], cameraAngle from ["front","three-quarter","closeup"], pose from ["wave","nod","tilt","smile"], and a natural 1-sentence WhatsApp caption.`,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            caption: { type: Type.STRING },
            expression: { type: Type.STRING },
            outfit: { type: Type.STRING },
            room: { type: Type.STRING },
            cameraAngle: { type: Type.STRING },
            pose: { type: Type.STRING },
          },
          required: ['caption', 'expression', 'outfit', 'room', 'cameraAngle', 'pose'],
        },
      },
    });

    res.json(JSON.parse((response.text || '{}').trim()));
  } catch (err) {
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// 8. TTS (Emotive Voice Notes + Custom Voice Design via gemini-3.8-flash-tts, Fast Playback via gemini-3.8-flash-lite-tts)
app.post('/api/tts', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: 'GEMINI_API_KEY is missing. Please configure it in Settings > Secrets.',
      });
      return;
    }

    const { text, voiceName, voiceStyle, emotive, clonedVoiceProfile } = req.body as {
      text?: string;
      voiceName?: string;
      voiceStyle?: string;
      emotive?: boolean;
      clonedVoiceProfile?: string;
    };

    if (!text || !text.trim()) {
      res.status(400).json({ error: 'Text is required for voice synthesis.' });
      return;
    }

    const spokenText = text.replace(/\s+/g, ' ').trim().slice(0, 1200);
    const chosenVoice = VALID_VOICES.has(voiceName || '') ? voiceName! : 'Kore';
    const combinedStyle = [voiceStyle, clonedVoiceProfile].filter(Boolean).join('. ');

    const useFlagship = Boolean(emotive || (clonedVoiceProfile && clonedVoiceProfile.trim()));
    const model = useFlagship ? 'gemini-3.8-flash-tts' : 'gemini-3.8-flash-lite-tts';

    const response = await ttsAi.models.generateContent({
      model,
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: spokenText,
              speechMetadata: {
                style: combinedStyle || 'Warm, natural, expressive conversational voice',
              },
            },
          ],
        },
      ],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: chosenVoice },
          },
        },
      },
    });

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio) {
      res.status(500).json({ error: 'No audio data was generated.' });
      return;
    }

    res.json({ audioBase64: base64Audio, mimeType: 'audio/wav' });
  } catch (err) {
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// 9. Voice Cloning Profile Analyzer (Transcribes & extracts timbre/cadence profile from user audio sample)
app.post('/api/voice-clone-analyze', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({ error: 'GEMINI_API_KEY is missing.' });
      return;
    }
    const { audioBase64, mimeType, sampleNotes } = req.body as {
      audioBase64?: string;
      mimeType?: string;
      sampleNotes?: string;
    };
    if (!audioBase64) {
      res.status(400).json({ error: 'Audio sample is required.' });
      return;
    }

    const transcriptRes = await ai.models.generateContent({
      model: 'gemini-3.5-transcribe',
      contents: {
        parts: [
          { inlineData: { mimeType: mimeType || 'audio/webm', data: audioBase64 } },
          { text: 'Transcribe this voice sample accurately.' },
        ],
      },
    });

    const profileRes = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Based on this uploaded voice sample transcript ("${(transcriptRes.text || '').trim()}") and user description ("${sampleNotes || 'natural voice sample'}"), recommend the closest base preset voiceName from ["Kore", "Zephyr", "Puck", "Charon", "Fenrir"], a concise voiceStyle description, and a clonedVoiceProfile timbre/cadence instruction for TTS synthesis.`,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            voiceName: { type: Type.STRING },
            voiceStyle: { type: Type.STRING },
            clonedVoiceProfile: { type: Type.STRING },
            transcript: { type: Type.STRING },
          },
          required: ['voiceName', 'voiceStyle', 'clonedVoiceProfile', 'transcript'],
        },
      },
    });

    const parsed = JSON.parse((profileRes.text || '{}').trim());
    if (!VALID_VOICES.has(parsed.voiceName)) parsed.voiceName = 'Kore';
    res.json(parsed);
  } catch (err) {
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// 10. Audio Transcription
app.post('/api/transcribe', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: 'GEMINI_API_KEY is missing. Please configure it in Settings > Secrets.',
      });
      return;
    }

    const { audioBase64, mimeType } = req.body as { audioBase64?: string; mimeType?: string };
    if (!audioBase64) {
      res.status(400).json({ error: 'Audio data is required.' });
      return;
    }

    const response = await ai.models.generateContent({
      model: 'gemini-3.5-transcribe',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: mimeType || 'audio/webm',
              data: audioBase64,
            },
          },
          { text: 'Transcribe this voice message accurately with natural punctuation.' },
        ],
      },
    });

    res.json({ text: (response.text || '').trim() });
  } catch (err) {
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// 11. Doll Architect & Proactive Legacy Endpoint
app.post('/api/doll/assist', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: 'GEMINI_API_KEY is missing. Please configure it in Settings > Secrets.',
      });
      return;
    }

    const { mode, concept, dollName, userName } = req.body as {
      mode: 'architect' | 'proactive';
      concept?: string;
      dollName?: string;
      userName?: string;
    };

    if (mode === 'proactive') {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: concept || 'Write a warm, grounded WhatsApp check-in text.',
        config: {
          systemInstruction: `You are ${dollName || 'a close friend'} sending a spontaneous WhatsApp text to ${userName || 'the user'}. Keep it 1-2 sentences, conversational, and ZERO asterisks or roleplay.`,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });
      res.json({ message: (response.text || '').trim() });
      return;
    }

    if (!concept || !concept.trim()) {
      res.status(400).json({ error: 'Enter a short concept or archetype to generate Doll details.' });
      return;
    }

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Design a grounded AI texting companion ("Doll") from this concept: "${concept.trim()}".
IMPORTANT: They text strictly like a real human on WhatsApp/iMessage—NEVER use asterisks (*actions*) or roleplay narration in greeting or exampleMessage.`,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            name: { type: Type.STRING },
            tagline: { type: Type.STRING },
            pronouns: { type: Type.STRING },
            relationship: { type: Type.STRING },
            category: { type: Type.STRING },
            appearance: { type: Type.STRING },
            backstory: { type: Type.STRING },
            keyMemories: { type: Type.STRING },
            responseDirective: { type: Type.STRING },
            exampleMessage: { type: Type.STRING },
            greeting: { type: Type.STRING },
            traits: { type: Type.ARRAY, items: { type: Type.STRING } },
            interests: { type: Type.ARRAY, items: { type: Type.STRING } },
            voiceStyle: { type: Type.STRING },
          },
          required: [
            'name',
            'tagline',
            'pronouns',
            'relationship',
            'category',
            'appearance',
            'backstory',
            'keyMemories',
            'responseDirective',
            'exampleMessage',
            'greeting',
            'traits',
            'interests',
            'voiceStyle',
          ],
        },
      },
    });

    res.json(JSON.parse((response.text || '{}').trim()));
  } catch (err) {
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// 12. Group Next Speaker Selector
app.post('/api/group/next-speaker', async (req, res) => {
  try {
    const { candidates, recentTranscript } = req.body as {
      candidates: Array<{ id: string; name: string; tagline: string }>;
      recentTranscript: string;
    };

    if (!Array.isArray(candidates) || candidates.length === 0) {
      res.status(400).json({ error: 'Candidates are required.' });
      return;
    }

    if (!process.env.GEMINI_API_KEY) {
      res.json({ nextDollId: candidates[0].id });
      return;
    }

    const response = await ai.models.generateContent({
      model: 'gemini-3.1-flash-lite',
      contents: `Pick which friend in this WhatsApp group chat would naturally text next.
Candidates:
${candidates.map((c) => `- id: "${c.id}", name: "${c.name}", role: "${c.tagline}"`).join('\n')}

Recent texts:
${recentTranscript}`,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            nextDollId: { type: Type.STRING },
          },
          required: ['nextDollId'],
        },
      },
    });

    const parsed = JSON.parse((response.text || '{}').trim()) as { nextDollId?: string };
    const valid = candidates.some((c) => c.id === parsed.nextDollId);
    res.json({ nextDollId: valid ? parsed.nextDollId : candidates[0].id });
  } catch {
    const candidates = (req.body?.candidates || []) as Array<{ id: string }>;
    res.json({ nextDollId: candidates[0]?.id || '' });
  }
});

// 13. Community Public Character Sharing, Search & Featured Feed
app.get('/api/community/dolls', (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const category = String(req.query.category || 'All');

  const filtered = communityFeed.filter((item) => {
    const doll = item.doll as { name?: string; tagline?: string; category?: string; backstory?: string };
    const matchesCategory = category === 'All' || doll.category === category;
    const matchesQuery =
      !q ||
      (doll.name || '').toLowerCase().includes(q) ||
      (doll.tagline || '').toLowerCase().includes(q) ||
      (doll.backstory || '').toLowerCase().includes(q);
    return matchesCategory && matchesQuery;
  });

  res.json({ items: filtered });
});

app.post('/api/community/dolls', (req, res) => {
  const { author, doll } = req.body as { author?: string; doll?: Record<string, unknown> };
  if (!doll || !doll.name) {
    res.status(400).json({ error: 'Valid Doll profile is required to publish.' });
    return;
  }

  const entry: CommunityDollCard = {
    id: `comm-${Date.now().toString(36)}`,
    featured: false,
    author: author?.trim() || '@you',
    likes: 1,
    downloads: 1,
    doll,
  };
  communityFeed.unshift(entry);
  res.json({ item: entry });
});

// 14. Invite-Only Multi-User Rooms REST creation + lookup
app.post('/api/rooms', (req, res) => {
  const { title, hostName } = req.body as { title?: string; hostName?: string };
  const code = crypto.randomBytes(3).toString('hex').toUpperCase();
  const room: MultiUserRoom = {
    code,
    title: title?.trim() || `Invite Room ${code}`,
    hostName: hostName?.trim() || 'Host',
    createdAt: Date.now(),
    participants: new Map(),
    sockets: new Map(),
    messages: [
      {
        id: `sys-${Date.now()}`,
        senderType: 'doll',
        senderName: 'Room Notice',
        text: `Room ${code} created. Share the invite code or link so friends can join this chat together.`,
        createdAt: Date.now(),
      },
    ],
  };
  activeRooms.set(code, room);
  res.json({ code, title: room.title });
});

app.get('/api/rooms/:code', (req, res) => {
  const code = String(req.params.code || '').toUpperCase();
  const room = activeRooms.get(code);
  if (!room) {
    res.status(404).json({ error: 'Invite room not found or expired.' });
    return;
  }
  res.json({
    code: room.code,
    title: room.title,
    participantCount: room.participants.size,
  });
});

// 15. Live Web & URL Reader (Cheerio HTML metadata & excerpt scraper)
app.post('/api/url/preview', async (req, res) => {
  try {
    const rawUrl = String((req.body as { url?: string })?.url || '').trim();
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      res.status(400).json({ error: 'Invalid URL.' });
      return;
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      res.status(400).json({ error: 'Only HTTP/HTTPS URLs are supported.' });
      return;
    }
    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0' || host.endsWith('.local')) {
      res.status(400).json({ error: 'Private hostnames cannot be fetched.' });
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const resp = await fetch(parsed.toString(), {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; DollhouseLinkReader/1.0)',
        Accept: 'text/html,application/xhtml+xml,text/plain',
      },
    });
    clearTimeout(timer);

    if (!resp.ok) {
      res.json({
        url: parsed.toString(),
        title: parsed.hostname,
        description: `Returned HTTP ${resp.status}`,
        siteName: parsed.hostname,
      });
      return;
    }

    const html = (await resp.text()).slice(0, 350000);
    const $ = cheerio.load(html);
    const ogTitle = $('meta[property="og:title"]').attr('content')?.trim();
    const docTitle = $('title').first().text().trim();
    const ogDesc =
      $('meta[property="og:description"]').attr('content')?.trim() ||
      $('meta[name="description"]').attr('content')?.trim();
    const firstPara = $('article p, main p, p')
      .map((_i, el) => $(el).text().trim())
      .get()
      .find((txt) => txt.length > 40);
    const ogImage = $('meta[property="og:image"]').attr('content')?.trim();
    const siteName =
      $('meta[property="og:site_name"]').attr('content')?.trim() || parsed.hostname;

    let resolvedImage = ogImage || undefined;
    if (resolvedImage && !resolvedImage.startsWith('http')) {
      try {
        resolvedImage = new URL(resolvedImage, parsed.origin).toString();
      } catch {
        resolvedImage = undefined;
      }
    }

    res.json({
      url: parsed.toString(),
      title: (ogTitle || docTitle || parsed.hostname).slice(0, 140),
      description: (ogDesc || firstPara || 'Link preview ready').slice(0, 260),
      image: resolvedImage,
      siteName: siteName.slice(0, 60),
    });
  } catch {
    const rawUrl = String((req.body as { url?: string })?.url || '').trim();
    let hostname = 'Web link';
    try {
      hostname = new URL(rawUrl).hostname;
    } catch {
      // ignore
    }
    res.json({
      url: rawUrl,
      title: hostname,
      description: 'Shared URL for Gemini Live Web Context reading.',
      siteName: hostname,
    });
  }
});

// ============================================================================
// HTTP + WebSockets (/ws/live-call & /ws/rooms) on Port 3000
// ============================================================================
const liveCallWss = new WebSocketServer({ noServer: true });
const roomWss = new WebSocketServer({ noServer: true });

liveCallWss.on('connection', async (clientWs, req) => {
  const url = new URL(req.url || '/ws/live-call', `http://${req.headers.host || 'localhost'}`);
  const dollName = url.searchParams.get('dollName') || 'Aria';
  const voiceNameParam = url.searchParams.get('voiceName') || 'Kore';
  const voiceName = VALID_VOICES.has(voiceNameParam) ? voiceNameParam : 'Kore';
  const language = url.searchParams.get('language') || 'en-US';
  const personaName = url.searchParams.get('userName') || 'Alex';
  const backstory = url.searchParams.get('backstory') || '';

  if (!process.env.GEMINI_API_KEY) {
    clientWs.send(
      JSON.stringify({
        error: 'GEMINI_API_KEY is missing. Please add your Gemini API key in Settings > Secrets.',
      })
    );
    clientWs.close();
    return;
  }

  let session: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
  let closed = false;

  const buildLiveInstruction = (lang: string) =>
    `You are ${dollName}, on a real-time live voice & video call with ${personaName}.
Speak naturally like a real person on a phone/FaceTime call—warm, spontaneous, expressive, concise turns, and respond smoothly if interrupted.
Primary spoken language right now: ${lang}. Switch seamlessly if asked.
Never mention being an AI. Context: ${backstory.slice(0, 500)}`;

  try {
    session = await liveAi.live.connect({
      model: 'gemini-4-live',
      config: {
        responseModalities: [Modality.AUDIO],
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName },
          },
        },
        systemInstruction: buildLiveInstruction(language),
      },
      callbacks: {
        onmessage: (message: LiveServerMessage) => {
          if (closed || clientWs.readyState !== WebSocket.OPEN) return;
          const content = message.serverContent;
          if (content?.inputTranscription?.text) {
            clientWs.send(JSON.stringify({ inputTranscript: content.inputTranscription.text }));
          }
          if (content?.outputTranscription?.text) {
            clientWs.send(JSON.stringify({ outputTranscript: content.outputTranscription.text }));
          }
          for (const part of content?.modelTurn?.parts ?? []) {
            if (part.inlineData?.data) {
              clientWs.send(JSON.stringify({ audio: part.inlineData.data }));
            }
          }
          if (content?.interrupted) {
            clientWs.send(JSON.stringify({ interrupted: true }));
          }
          if (content?.turnComplete) {
            clientWs.send(JSON.stringify({ turnComplete: true }));
          }
        },
        onerror: (err: unknown) => {
          if (clientWs.readyState === WebSocket.OPEN) {
            const msg = err instanceof Error ? err.message : 'Live call connection interrupted.';
            clientWs.send(JSON.stringify({ error: msg }));
          }
        },
      },
    });

    if (clientWs.readyState === WebSocket.OPEN) {
      clientWs.send(JSON.stringify({ ready: true }));
    }
  } catch (err) {
    const formatted = formatApiError(err);
    if (clientWs.readyState === WebSocket.OPEN) {
      clientWs.send(JSON.stringify({ error: formatted.message }));
    }
    clientWs.close();
    return;
  }

  clientWs.on('message', (raw) => {
    if (!session || closed) return;
    try {
      const msg = JSON.parse(raw.toString()) as {
        audio?: string;
        video?: string;
        language?: string;
        textPrompt?: string;
      };
      if (msg.audio) {
        session.sendRealtimeInput({
          audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
        });
      }
      if (msg.video) {
        session.sendRealtimeInput({
          video: { data: msg.video, mimeType: 'image/jpeg' },
        });
      }
      if (msg.language) {
        session.sendContextUpdate({
          systemInstruction: buildLiveInstruction(msg.language),
        });
      }
      if (msg.textPrompt) {
        session.sendRealtimeInput({ text: msg.textPrompt });
      }
    } catch {
      // ignore malformed frames
    }
  });

  clientWs.on('close', () => {
    closed = true;
    try {
      session?.close();
    } catch {
      // ignore close error
    }
  });
});

roomWss.on('connection', (clientWs) => {
  let joinedRoomCode: string | null = null;
  let clientId = `u-${crypto.randomBytes(4).toString('hex')}`;

  clientWs.on('message', async (raw) => {
    try {
      const payload = JSON.parse(raw.toString()) as {
        type: 'join' | 'message' | 'summon-doll';
        code?: string;
        name?: string;
        text?: string;
        dollName?: string;
        dollDirective?: string;
      };

      if (payload.type === 'join') {
        const code = String(payload.code || '').toUpperCase().trim();
        let room = activeRooms.get(code);
        if (!room) {
          room = {
            code,
            title: `Invite Room ${code}`,
            hostName: payload.name || 'Friend',
            createdAt: Date.now(),
            participants: new Map(),
            sockets: new Map(),
            messages: [
              {
                id: `sys-${Date.now()}`,
                senderType: 'doll',
                senderName: 'Room Notice',
                text: `Joined room ${code}.`,
                createdAt: Date.now(),
              },
            ],
          };
          activeRooms.set(code, room);
        }

        joinedRoomCode = code;
        const participant: RoomParticipant = {
          clientId,
          name: (payload.name || 'Guest').slice(0, 32),
          joinedAt: Date.now(),
        };
        room.participants.set(clientId, participant);
        room.sockets.set(clientId, clientWs);

        clientWs.send(JSON.stringify({ ...serializeRoomState(room), selfId: clientId }));
        broadcastRoom(room, { type: 'participants:update', participants: Array.from(room.participants.values()) });
        return;
      }

      if (!joinedRoomCode) return;
      const room = activeRooms.get(joinedRoomCode);
      if (!room) return;

      if (payload.type === 'message' && payload.text?.trim()) {
        const sender = room.participants.get(clientId);
        const msg: RoomMessage = {
          id: `rmsg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          senderType: 'human',
          senderName: sender?.name || payload.name || 'Member',
          text: payload.text.trim(),
          createdAt: Date.now(),
        };
        room.messages.push(msg);
        broadcastRoom(room, { type: 'message:created', message: msg });
        return;
      }

      if (payload.type === 'summon-doll' && payload.dollName) {
        if (!process.env.GEMINI_API_KEY) {
          clientWs.send(JSON.stringify({ error: 'GEMINI_API_KEY is missing for AI Doll reply.' }));
          return;
        }
        const recentLines = room.messages
          .slice(-14)
          .map((m) => `${m.senderName}: ${m.text}`)
          .join('\n');

        const aiRes = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `Group members in this live invite room: ${Array.from(room.participants.values())
            .map((p) => p.name)
            .join(', ')}\n\nRecent chat:\n${recentLines}\n\nSend 1-2 crisp, natural WhatsApp-style sentences jumping into the conversation as ${payload.dollName}.`,
          config: {
            systemInstruction: `You are ${payload.dollName}. ${payload.dollDirective || ''} Never use asterisks or roleplay formatting.`,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        });

        const dollText = (aiRes.text || '').trim();
        if (dollText) {
          const msg: RoomMessage = {
            id: `rmsg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            senderType: 'doll',
            senderName: payload.dollName,
            text: dollText,
            createdAt: Date.now(),
          };
          room.messages.push(msg);
          broadcastRoom(room, { type: 'message:created', message: msg });
        }
      }
    } catch {
      // ignore malformed ws packets
    }
  });

  clientWs.on('close', () => {
    if (!joinedRoomCode) return;
    const room = activeRooms.get(joinedRoomCode);
    if (!room) return;
    room.participants.delete(clientId);
    room.sockets.delete(clientId);
    broadcastRoom(room, {
      type: 'participants:update',
      participants: Array.from(room.participants.values()),
    });
  });
});

async function startServer() {
  const server = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        watch: null,
        ws: { server },
        allowedHosts: true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.on('upgrade', (request, socket, head) => {
    const reqUrl = request.url || '';
    const wsProtocol = String(request.headers['sec-websocket-protocol'] || '');
    if (reqUrl.startsWith('/ws/live-call')) {
      liveCallWss.handleUpgrade(request, socket, head, (ws) => {
        liveCallWss.emit('connection', ws, request);
      });
    } else if (reqUrl.startsWith('/ws/rooms')) {
      roomWss.handleUpgrade(request, socket, head, (ws) => {
        roomWss.emit('connection', ws, request);
      });
    } else if (wsProtocol.includes('vite-hmr') || wsProtocol.includes('vite-ping')) {
      // Handled by Vite's own WebSocket listener attached to `server`
      return;
    } else {
      socket.destroy();
    }
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Dollhouse server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
