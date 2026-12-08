/**
 * Sanitizes text for TTS synthesis by stripping emojis, markdown, URLs,
 * and unspoken roleplay actions, and splits text into clean spoken sentences.
 */

// Regex matching Unicode emojis and pictographs
const EMOJI_REGEX =
  /[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F1E0}-\u{1F1FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{1F900}-\u{1F9FF}\u{1F018}-\u{1F270}\u{238C}-\u{2454}\u{20D0}-\u{20FF}\u{FE0F}]/gu;

// Common roleplay verbs inside parentheses to strip
const ACTION_PARENS_REGEX =
  /\((?:smiles?|laughs?|chuckles?|giggles?|sighs?|nods?|winks?|pauses?|whispers?|coughs?|looks?|gasps?|shrugs?)[^)]*\)/gi;

/**
 * Strips non-spoken syntax (markdown, URLs, emojis, roleplay actions)
 * so Gemini TTS only receives crisp, natural conversational prose.
 */
export function sanitizeSpokenText(raw: string): string {
  if (!raw) return '';

  let text = raw;

  // 0. Convert bilingual gloss patterns like みず (*mizu* — water) or Kana (romaji — meaning) to speakable text (mizu)
  text = text.replace(/(?:[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]+\s*)?\(\s*\*?([a-zA-Z0-9\s'-]+)\*?(?:\s*[—–-]\s*[^)]*)?\)/gu, '$1');
  // Strip remaining non-ASCII CJK characters
  text = text.replace(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu, ' ');

  // 1. Strip URLs
  text = text.replace(/https?:\/\/\S+/gi, '');

  // 2. Strip code blocks and inline code
  text = text.replace(/```[\s\S]*?```/g, ' ');
  text = text.replace(/`[^`]+`/g, ' ');

  // 3. Strip proposed action brackets [[PROPOSED_ACTION ...]]
  text = text.replace(/\[\[PROPOSED_ACTION[\s\S]*?\]\]/g, ' ');

  // 4. Strip asterisks and roleplay actions (e.g. *smiles warmly*, *sighs*)
  text = text.replace(/\*[^*]+\*/g, ' ');
  text = text.replace(ACTION_PARENS_REGEX, ' ');

  // 5. Strip markdown headers, blockquotes, bullets, horizontal rules
  text = text.replace(/^[ \t]*[#>-]+[ \t]*/gm, ' ');
  text = text.replace(/^[ \t]*\d+\.[ \t]+/gm, ' ');

  // 6. Strip remaining markdown bold/italic tags and strikethroughs
  text = text.replace(/[*_~]{1,3}/g, '');

  // 7. Strip emojis
  text = text.replace(EMOJI_REGEX, '');

  // 8. Collapse repeated whitespace and clean up leading/trailing punctuation
  text = text.replace(/\s+/g, ' ').trim();

  return text;
}

/**
 * Splits text into clean sentences along terminal punctuation (`.`, `!`, `?`, line breaks),
 * merging small fragments under 12 characters into adjacent sentences.
 */
export function splitIntoSpokenSentences(raw: string): string[] {
  const clean = sanitizeSpokenText(raw);
  if (!clean) return [];

  // Match sentences ending in punctuation (. ! ?) followed by whitespace or end of string,
  // or newline boundaries.
  const rawSegments = clean.split(/(?<=[.!?])\s+|\n+/);
  const filtered: string[] = [];

  for (const seg of rawSegments) {
    const trimmed = seg.trim();
    if (!trimmed) continue;
    filtered.push(trimmed);
  }

  if (filtered.length <= 1) {
    return filtered;
  }

  // Group consecutive short sentences together up to ~160 characters,
  // splitting only at sentence boundaries once a chunk reaches at least 45 characters.
  const merged: string[] = [];
  let currentChunk = '';

  for (let i = 0; i < filtered.length; i++) {
    const sent = filtered[i];
    if (!currentChunk) {
      currentChunk = sent;
    } else {
      currentChunk = `${currentChunk} ${sent}`;
    }

    if (currentChunk.length >= 45 || i === filtered.length - 1 || currentChunk.length >= 160) {
      merged.push(currentChunk);
      currentChunk = '';
    }
  }

  if (currentChunk) {
    merged.push(currentChunk);
  }

  return merged.filter((s) => s.trim().length > 0);
}
