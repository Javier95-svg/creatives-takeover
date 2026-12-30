import { supabase } from '@/integrations/supabase/client';
import { encodeWav, MAX_RECORDING_SECONDS, PART_SECONDS, SAMPLE_RATE } from '../../supabase/functions/_shared/pmf-recording';

const MAX_FILE_MB = 300;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The recording as one mono track, cut up on this device. The file itself is never uploaded. */
export async function openRecording(file: File): Promise<Float32Array> {
  if (file.size > MAX_FILE_MB * 1_000_000) throw new Error(`This file is larger than ${MAX_FILE_MB} MB. Save it as audio only and try again.`);
  let decoded: AudioBuffer;
  try {
    decoded = await new OfflineAudioContext(1, 1, SAMPLE_RATE).decodeAudioData(await file.arrayBuffer());
  } catch { throw new Error('Your browser cannot open this file. Try an MP3, M4A or WAV recording.'); }
  if (decoded.duration > MAX_RECORDING_SECONDS + 1) throw new Error(`This recording is longer than ${MAX_RECORDING_SECONDS / 60} minutes. Cut it, or paste the transcript.`);
  if (decoded.duration < 5) throw new Error('This recording is too short to read.');
  const mono = decoded.getChannelData(0).slice();
  for (let channel = 1; channel < decoded.numberOfChannels; channel += 1) {
    const other = decoded.getChannelData(channel);
    for (let i = 0; i < mono.length; i += 1) mono[i] += other[i];
  }
  if (decoded.numberOfChannels > 1) for (let i = 0; i < mono.length; i += 1) mono[i] /= decoded.numberOfChannels;
  return mono;
}

export const partCount = (track: Float32Array) => Math.ceil(track.length / (PART_SECONDS * SAMPLE_RATE));

/** One part as text. Waits and tries again when the free service asks for less than a minute. */
export async function transcribePart(track: Float32Array, part: number, before: string): Promise<{ text: string; named: boolean }> {
  const size = PART_SECONDS * SAMPLE_RATE;
  const wav = encodeWav(track.subarray(part * size, (part + 1) * size));
  for (let attempt = 0; ; attempt += 1) {
    const form = new FormData();
    form.append('audio', new Blob([wav], { type: 'audio/wav' }), 'part.wav');
    form.append('before', before.slice(-600));
    const { data, error } = await supabase.functions.invoke('pmf-transcribe', { body: form });
    if (!error && data?.success) return { text: data.text, named: data.named };
    const answer = await (error as { context?: Response } | null)?.context?.json?.().catch(() => null);
    if (attempt < 2 && answer?.retryAfter > 0 && answer.retryAfter <= 60) { await wait((answer.retryAfter + 1) * 1000); continue; }
    throw new Error(answer?.error || 'We could not reach PMF Lab. Check your connection and try again.');
  }
}
