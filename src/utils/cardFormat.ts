import type { Doll, DollTrait, JournalEntry, MemoryItem } from '../types/doll';

export interface DollhouseCardExport {
  spec: 'dollhouse_card_v2';
  spec_version: '2.0';
  data: {
    name: string;
    description: string;
    personality: string;
    scenario: string;
    first_mes: string;
    mes_example: string;
    system_prompt: string;
    dollhouse_ext: Omit<Doll, 'id' | 'createdAt' | 'updatedAt'>;
    journals: Array<Omit<JournalEntry, 'id' | 'dollId' | 'createdAt'>>;
    memories: Array<Omit<MemoryItem, 'id' | 'dollId' | 'createdAt' | 'embedding'>>;
  };
}

function normalizeTraits(raw: unknown, fallbackPersonality?: string): DollTrait[] {
  if (Array.isArray(raw)) {
    return raw
      .map((item): DollTrait | null => {
        if (typeof item === 'string') {
          const label = item.trim();
          return label ? { label, locked: false } : null;
        }
        if (item && typeof item === 'object') {
          const obj = item as { label?: unknown; locked?: unknown };
          const label = String(obj.label || '').trim();
          return label ? { label, locked: Boolean(obj.locked) } : null;
        }
        return null;
      })
      .filter((t): t is DollTrait => Boolean(t));
  }
  return String(fallbackPersonality || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 6)
    .map((label) => ({ label, locked: false }));
}

export function exportDollCard(
  doll: Doll,
  journals: JournalEntry[],
  memories: MemoryItem[]
): DollhouseCardExport {
  const { id: _id, createdAt: _c, updatedAt: _u, ...rest } = doll;
  const dollJournals = journals
    .filter((j) => j.dollId === doll.id)
    .map(({ title, keywords, content, photoUrl, pinnedAlways }) => ({
      title,
      keywords,
      content,
      ...(photoUrl ? { photoUrl } : {}),
      pinnedAlways,
    }));
  const dollMemories = memories
    .filter((m) => m.dollId === doll.id)
    .map(({ summary, category, tier, importance, pinned }) => ({
      summary,
      category,
      tier: tier || 'long',
      importance,
      pinned,
    }));

  return {
    spec: 'dollhouse_card_v2',
    spec_version: '2.0',
    data: {
      name: doll.name,
      description: doll.backstory,
      personality: doll.traits.map((t) => t.label).join(', '),
      scenario: doll.learnedContext || doll.sharedNotes,
      first_mes: doll.greeting,
      mes_example: doll.exampleMessage,
      system_prompt: doll.responseDirective,
      dollhouse_ext: rest,
      journals: dollJournals,
      memories: dollMemories,
    },
  };
}

export function parseImportedCard(rawJson: string): {
  doll: Omit<Doll, 'id' | 'createdAt' | 'updatedAt'>;
  journals: Array<Omit<JournalEntry, 'id' | 'dollId' | 'createdAt'>>;
  memories: Array<Omit<MemoryItem, 'id' | 'dollId' | 'createdAt'>>;
} {
  const parsed = JSON.parse(rawJson) as Record<string, unknown>;
  const data = (parsed.data && typeof parsed.data === 'object'
    ? parsed.data
    : parsed) as Record<string, unknown>;

  const ext = (data.dollhouse_ext && typeof data.dollhouse_ext === 'object'
    ? data.dollhouse_ext
    : null) as Partial<Omit<Doll, 'id' | 'createdAt' | 'updatedAt'>> | null;

  const name = String(ext?.name || data.name || 'Imported Doll').trim();
  if (!name) {
    throw new Error('Character card is missing a name.');
  }

  const traits = normalizeTraits(ext?.traits, String(data.personality || ''));

  const doll: Omit<Doll, 'id' | 'createdAt' | 'updatedAt'> = {
    name,
    tagline: ext?.tagline || 'Custom Imported Companion',
    avatarUrl: ext?.avatarUrl || '',
    pronouns: ext?.pronouns || 'they/them',
    relationship: ext?.relationship || 'Close Friend',
    category: ext?.category || 'Custom',
    backstory: ext?.backstory || String(data.description || ''),
    keyMemories: ext?.keyMemories || '',
    responseDirective:
      ext?.responseDirective ||
      String(data.system_prompt || 'Text naturally like WhatsApp with zero asterisks or roleplay.'),
    exampleMessage: ext?.exampleMessage || String(data.mes_example || ''),
    greeting: ext?.greeting || String(data.first_mes || `Hey! It's ${name}. How's your day going?`),
    appearance: ext?.appearance || '',
    traits,
    interests: Array.isArray(ext?.interests) ? ext.interests.map(String) : [],
    learnedContext: ext?.learnedContext || String(data.scenario || ''),
    sharedNotes: ext?.sharedNotes || '',
    authorsNote: ext?.authorsNote || '',
    mindMap: ext?.mindMap || {
      currentMood: 'Curious',
      currentGoal: 'Catch up with you',
      dynamicWithUser: 'Newly introduced',
      lastUpdatedAt: Date.now(),
    },
    systemPromptOverride: ext?.systemPromptOverride || '',
    dynamism: typeof ext?.dynamism === 'number' ? ext.dynamism : 0.65,
    voiceName: ext?.voiceName || 'Kore',
    voiceStyle: ext?.voiceStyle || 'Natural, warm, expressive conversational voice',
    voiceLanguage: ext?.voiceLanguage || 'en-US',
    clonedVoiceProfile: ext?.clonedVoiceProfile,
    avatarConfig: {
      hairColor: '#3C2A21',
      skinTone: '#E0B99B',
      eyeColor: '#4E3929',
      outfit: 'knit',
      accessory: 'none',
      room: 'studio',
      expression: 'happy',
      ...(ext?.avatarConfig || {}),
    },
    proactive: {
      actOnItsOwn: false,
      directive: 'Send casual texts or quick check-ins naturally.',
      frequencyMinutes: 0,
      quietStart: '23:00',
      quietEnd: '07:30',
      sleepStart: '00:00',
      wakeTime: '08:00',
      allowVoiceNotes: true,
      allowSelfies: false,
      allowCalls: false,
      autoDiaryEnabled: true,
      googleCalendarSync: false,
      ...(ext?.proactive || {}),
    },
  };

  const rawJournals = Array.isArray(data.journals) ? data.journals : [];
  const journals = rawJournals.map((item) => {
    const j = item as Record<string, unknown>;
    return {
      title: String(j.title || 'Lore Entry'),
      keywords: Array.isArray(j.keywords) ? j.keywords.map(String) : [],
      content: String(j.content || ''),
      ...(typeof j.photoUrl === 'string' && j.photoUrl ? { photoUrl: j.photoUrl } : {}),
      pinnedAlways: Boolean(j.pinnedAlways),
    };
  });

  const rawMemories = Array.isArray(data.memories) ? data.memories : [];
  const memories = rawMemories.map((item) => {
    const m = item as Record<string, unknown>;
    const imp = Number(m.importance);
    const tier = String(m.tier || 'long');
    return {
      summary: String(m.summary || ''),
      category: (['fact', 'episode', 'preference', 'relationship'].includes(String(m.category))
        ? String(m.category)
        : 'fact') as MemoryItem['category'],
      tier: (['medium', 'long', 'cascaded'].includes(tier)
        ? tier
        : 'long') as MemoryItem['tier'],
      importance: (imp === 1 || imp === 2 || imp === 3 ? imp : 2) as 1 | 2 | 3,
      pinned: Boolean(m.pinned),
    };
  });

  return { doll, journals, memories };
}

// ============================================================================
// Character Card V2 PNG Metadata (tEXt "chara" base64 chunk) Reader & Writer
// ============================================================================

const PNG_SIG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c ^= bytes[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function base64ToUtf8(b64: string): string {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

export function extractPngCardJson(pngBytes: Uint8Array): string {
  for (let i = 0; i < PNG_SIG.length; i++) {
    if (pngBytes[i] !== PNG_SIG[i]) {
      throw new Error('File is not a valid PNG character card.');
    }
  }

  let offset = 8;
  const view = new DataView(pngBytes.buffer, pngBytes.byteOffset, pngBytes.byteLength);
  while (offset + 12 <= pngBytes.length) {
    const length = view.getUint32(offset, false);
    const type = String.fromCharCode(
      pngBytes[offset + 4],
      pngBytes[offset + 5],
      pngBytes[offset + 6],
      pngBytes[offset + 7]
    );
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > pngBytes.length) break;

    if (type === 'tEXt') {
      const chunkData = pngBytes.slice(dataStart, dataEnd);
      const sep = chunkData.indexOf(0);
      if (sep > 0) {
        const keyword = new TextDecoder('latin1').decode(chunkData.slice(0, sep));
        if (keyword === 'chara' || keyword === 'ccv3') {
          const valB64 = new TextDecoder('latin1').decode(chunkData.slice(sep + 1));
          return base64ToUtf8(valB64.trim());
        }
      }
    }

    if (type === 'IEND') break;
    offset = dataEnd + 4;
  }

  throw new Error('PNG image does not contain embedded Character Card V2 metadata ("chara" chunk).');
}

export function embedCardInPngBytes(pngBytes: Uint8Array, card: DollhouseCardExport): Uint8Array {
  for (let i = 0; i < PNG_SIG.length; i++) {
    if (pngBytes[i] !== PNG_SIG[i]) {
      throw new Error('Base image is not a valid PNG.');
    }
  }

  const encodedCard = utf8ToBase64(JSON.stringify(card));
  const keyBytes = new TextEncoder().encode('chara');
  const valBytes = new TextEncoder().encode(encodedCard);
  const chunkPayload = new Uint8Array(keyBytes.length + 1 + valBytes.length);
  chunkPayload.set(keyBytes, 0);
  chunkPayload[keyBytes.length] = 0;
  chunkPayload.set(valBytes, keyBytes.length + 1);

  const typeBytes = new TextEncoder().encode('tEXt');
  const crcInput = new Uint8Array(4 + chunkPayload.length);
  crcInput.set(typeBytes, 0);
  crcInput.set(chunkPayload, 4);
  const crcVal = crc32(crcInput);

  const fullChunk = new Uint8Array(12 + chunkPayload.length);
  const chunkView = new DataView(fullChunk.buffer);
  chunkView.setUint32(0, chunkPayload.length, false);
  fullChunk.set(typeBytes, 4);
  fullChunk.set(chunkPayload, 8);
  chunkView.setUint32(8 + chunkPayload.length, crcVal, false);

  // Locate IEND chunk and insert right before it
  let offset = 8;
  const view = new DataView(pngBytes.buffer, pngBytes.byteOffset, pngBytes.byteLength);
  let iendOffset = pngBytes.length - 12;
  while (offset + 12 <= pngBytes.length) {
    const length = view.getUint32(offset, false);
    const type = String.fromCharCode(
      pngBytes[offset + 4],
      pngBytes[offset + 5],
      pngBytes[offset + 6],
      pngBytes[offset + 7]
    );
    if (type === 'IEND') {
      iendOffset = offset;
      break;
    }
    offset += 12 + length;
  }

  const out = new Uint8Array(pngBytes.length + fullChunk.length);
  out.set(pngBytes.slice(0, iendOffset), 0);
  out.set(fullChunk, iendOffset);
  out.set(pngBytes.slice(iendOffset), iendOffset + fullChunk.length);
  return out;
}

export async function renderExportPngBlob(
  doll: Doll,
  journals: JournalEntry[],
  memories: MemoryItem[]
): Promise<Blob> {
  const card = exportDollCard(doll, journals, memories);
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 720;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable for PNG card export.');

  ctx.fillStyle = '#121217';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  if (doll.avatarUrl) {
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const image = new Image();
        image.crossOrigin = 'anonymous';
        image.onload = () => resolve(image);
        image.onerror = reject;
        image.src = doll.avatarUrl;
      });
      const ratio = Math.max(512 / img.width, 540 / img.height);
      const dw = img.width * ratio;
      const dh = img.height * ratio;
      ctx.drawImage(img, (512 - dw) / 2, (540 - dh) / 2, dw, dh);
    } catch {
      // keep matte card background
    }
  }

  const grad = ctx.createLinearGradient(0, 460, 0, 720);
  grad.addColorStop(0, 'rgba(14,14,17,0)');
  grad.addColorStop(0.45, 'rgba(14,14,17,0.92)');
  grad.addColorStop(1, '#0E0E11');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 440, 512, 280);

  ctx.fillStyle = '#D94A56';
  ctx.font = '600 13px sans-serif';
  ctx.fillText('DOLLHOUSE V2 CARD', 28, 560);

  ctx.fillStyle = '#F2F2F5';
  ctx.font = '700 32px sans-serif';
  ctx.fillText(doll.name.slice(0, 26), 28, 602);

  ctx.fillStyle = '#9898A6';
  ctx.font = '500 16px sans-serif';
  ctx.fillText((doll.tagline || doll.relationship).slice(0, 46), 28, 634);

  const traitsLine = doll.traits.map((t) => t.label).slice(0, 4).join(' · ');
  ctx.fillStyle = '#C9C9D2';
  ctx.font = '400 14px sans-serif';
  ctx.fillText(traitsLine, 28, 668);

  const baseBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('PNG encoding failed.'))), 'image/png');
  });
  const buf = new Uint8Array(await baseBlob.arrayBuffer());
  const injected = embedCardInPngBytes(buf, card);
  return new Blob([injected.buffer as ArrayBuffer], { type: 'image/png' });
}

export async function importCharacterCardFile(file: File): Promise<ReturnType<typeof parseImportedCard>> {
  if (file.name.toLowerCase().endsWith('.png') || file.type === 'image/png') {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const rawJson = extractPngCardJson(bytes);
    const parsed = parseImportedCard(rawJson);
    if (!parsed.doll.avatarUrl) {
      const dataUrl = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(String(reader.result || ''));
        reader.readAsDataURL(file);
      });
      parsed.doll.avatarUrl = dataUrl;
    }
    return parsed;
  }
  const text = await file.text();
  return parseImportedCard(text);
}
