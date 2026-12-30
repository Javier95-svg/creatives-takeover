/**
 * Recordings for PMF Lab, shared by the page (which cuts them up) and the
 * server (which has them written out). Plain code, so it can be tested.
 */
export const SAMPLE_RATE = 16_000;
/** Four minutes per part: about 7.7 MB, well inside Groq's 25 MB limit. */
export const PART_SECONDS = 240;
export const MAX_RECORDING_SECONDS = 45 * 60;
/** Groq's free plan is shared by everyone, so each founder gets an hour a day. */
export const DAILY_SECONDS = 60 * 60;

/** 16-bit mono WAV: what Groq accepts and what the server can measure itself. */
export function encodeWav(samples: Float32Array): ArrayBuffer {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const word = (at: number, text: string) => [...text].forEach((letter, index) => view.setUint8(at + index, letter.charCodeAt(0)));
  word(0, 'RIFF'); view.setUint32(4, 36 + samples.length * 2, true); word(8, 'WAVEfmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, SAMPLE_RATE, true); view.setUint32(28, SAMPLE_RATE * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  word(36, 'data'); view.setUint32(40, samples.length * 2, true);
  samples.forEach((value, index) => { const v = Math.max(-1, Math.min(1, value)); view.setInt16(44 + index * 2, v < 0 ? v * 0x8000 : v * 0x7fff, true); });
  return buffer;
}

/** Seconds in a part, or null when it is not one of ours. Never trusts what the browser says. */
export function wavSeconds(buffer: ArrayBuffer): number | null {
  if (buffer.byteLength < 46) return null;
  const view = new DataView(buffer);
  const word = (at: number) => String.fromCharCode(view.getUint8(at), view.getUint8(at + 1), view.getUint8(at + 2), view.getUint8(at + 3));
  if (word(0) !== 'RIFF' || word(8) !== 'WAVE' || view.getUint16(22, true) !== 1 || view.getUint32(24, true) !== SAMPLE_RATE || view.getUint16(34, true) !== 16) return null;
  return (buffer.byteLength - 44) / (SAMPLE_RATE * 2);
}

export interface Segment { text: string; no_speech_prob?: number; avg_logprob?: number }

/** What was said, one sentence group per line. Silence the model "heard" words in is dropped. */
export function spokenLines(segments: unknown): string[] {
  return (Array.isArray(segments) ? segments as Segment[] : [])
    .filter((item) => typeof item?.text === 'string' && !((item.no_speech_prob ?? 0) > 0.6 && (item.avg_logprob ?? 0) < -0.8))
    .map((item) => item.text.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

/** The founder is "Me", so the quote check never takes their words for the customer's. */
export const FOUNDER = 'Me';
export const CUSTOMER = 'Customer';
/** Used when nobody could tell who spoke. Quotes from these lines are never "They said it". */
export const UNSURE = 'Someone';

/** Puts a name before each line. `mine` holds the numbers (from 1) of the founder's lines; null when nobody could tell. */
export function nameSpeakers(lines: readonly string[], mine: readonly number[] | null): string {
  const asked = new Set(mine ?? []);
  const turns: Array<{ who: string; text: string }> = [];
  lines.forEach((text, index) => {
    const who = mine === null ? UNSURE : asked.has(index + 1) ? FOUNDER : CUSTOMER;
    const last = turns[turns.length - 1];
    if (last?.who === who) last.text += ` ${text}`; else turns.push({ who, text });
  });
  return turns.map((turn) => `${turn.who}: ${turn.text}`).join('\n');
}

/** The AI only returns line numbers, so it can never change what was said. */
export function founderLines(answer: unknown, count: number): number[] | null {
  const raw = (answer as { founder?: unknown } | null)?.founder;
  if (!Array.isArray(raw)) return null;
  const numbers = [...new Set(raw.map(Number))].filter((value) => Number.isInteger(value) && value >= 1 && value <= count);
  return raw.length > 0 && numbers.length === 0 ? null : numbers;
}
