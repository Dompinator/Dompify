import * as lamejs from '@breezystack/lamejs';

const ACESTEP_XL_SPACE_HOST = 'https://blursed-ace-step-1-5-xl-enhanced.hf.space';
const ACESTEP_XL_FN_INDEX = 79; // /generation_wrapper (55 inputs, states at 40,50,51,52,53)

const DIFFRHYTHM2_SPACE_HOST = 'https://aslp-lab-diffrhythm2.hf.space';
const DIFFRHYTHM2_FN_INDEX = 2; // /infer_music (10 inputs, state at 1)

const YUE2_SPACE_HOST = 'https://mrfakename-yue2-3b.hf.space';
const YUE2_FN_INDEX = 1; // /generate_song (5 inputs, 0 states)

const HEARTMULA_SPACE_HOST = 'https://mrfakename-heartmula.hf.space';
const HEARTMULA_FN_INDEX = 1; // /generate_music (6 inputs, 0 states)

const HF_TOKEN_STORAGE_KEY = 'dompify_hf_token_v1';

export type MusicEngineId =
  | 'acestep-xl-sft'
  | 'acestep-xl-turbo'
  | 'diffrhythm2'
  | 'yue2-3b'
  | 'heartmula';

export type MusicQualityMode = 'balanced' | 'expressive' | 'focused';

export interface MusicEngineOption {
  id: MusicEngineId;
  name: string;
  shortLabel: string;
  badge: string;
  description: string;
  spaceName: string;
  supportsDuration: boolean;
  supportsBpm: boolean;
  supportsSeed: boolean;
  supportsLanguageSelect: boolean;
  needsHfTokenHint?: boolean;
  bestForSwedish: boolean;
  defaultDuration: number;
  maxDuration: number;
  minDuration: number;
}

export const MUSIC_ENGINES: MusicEngineOption[] = [
  {
    id: 'acestep-xl-sft',
    name: 'ACE-Step 1.5 XL · Studio Merge',
    shortLabel: 'ACE-Step 1.5 XL',
    badge: 'Best Overall + Swedish',
    description:
      'SFT+Turbo XL merge with the 4B planner LM. Sharpest vocals & production across 51 languages including Swedish.',
    spaceName: 'Blursed/ACE-Step-1.5-XL-ENHANCED',
    supportsDuration: true,
    supportsBpm: true,
    supportsSeed: true,
    supportsLanguageSelect: true,
    bestForSwedish: true,
    defaultDuration: 120,
    minDuration: 30,
    maxDuration: 240,
  },
  {
    id: 'acestep-xl-turbo',
    name: 'ACE-Step 1.5 XL · Turbo Fast',
    shortLabel: 'ACE-Step XL Turbo',
    badge: 'Fast + Swedish',
    description:
      '8-step XL Turbo with the 4B planner LM. Quick turnaround and full 51-language support including Swedish.',
    spaceName: 'Blursed/ACE-Step-1.5-XL-ENHANCED',
    supportsDuration: true,
    supportsBpm: true,
    supportsSeed: true,
    supportsLanguageSelect: true,
    bestForSwedish: true,
    defaultDuration: 120,
    minDuration: 30,
    maxDuration: 240,
  },
  {
    id: 'diffrhythm2',
    name: 'DiffRhythm 2 · 48 kHz',
    shortLabel: 'DiffRhythm 2',
    badge: 'Fast · Full 2m MP3',
    description:
      'Generates a clean 48 kHz stereo song (~2 min) in ~35–50s with native MP3 output. Best for English & Chinese lyrics.',
    spaceName: 'ASLP-lab/DiffRhythm2',
    supportsDuration: false,
    supportsBpm: false,
    supportsSeed: true,
    supportsLanguageSelect: false,
    bestForSwedish: false,
    defaultDuration: 120,
    minDuration: 60,
    maxDuration: 180,
  },
  {
    id: 'yue2-3b',
    name: 'YuE2 Studio · 48 kHz ABC',
    shortLabel: 'YuE2 Studio',
    badge: 'Best English (HF Token)',
    description:
      'Plans chords & melody in symbolic ABC before rendering 48 kHz stereo MP3. Best for English—usually needs a free HF token or PRO.',
    spaceName: 'mrfakename/yue2-3b',
    supportsDuration: false,
    supportsBpm: false,
    supportsSeed: true,
    supportsLanguageSelect: false,
    needsHfTokenHint: true,
    bestForSwedish: false,
    defaultDuration: 120,
    minDuration: 60,
    maxDuration: 240,
  },
  {
    id: 'heartmula',
    name: 'HeartMuLa 3B · Fallback',
    shortLabel: 'HeartMuLa 3B',
    badge: 'Swedish Fallback',
    description:
      'Lighter multilingual backup model (now encoded at 192 kbps MP3). Good fallback when ZeroGPU queues are busy.',
    spaceName: 'mrfakename/HeartMuLa',
    supportsDuration: true,
    supportsBpm: true,
    supportsSeed: false,
    supportsLanguageSelect: true,
    bestForSwedish: true,
    defaultDuration: 90,
    minDuration: 30,
    maxDuration: 180,
  },
];

export interface VocalLanguageOption {
  code: string;
  label: string;
  tagHint: string;
}

export const VOCAL_LANGUAGE_OPTIONS: VocalLanguageOption[] = [
  { code: 'sv', label: 'Swedish (Svenska)', tagHint: 'swedish' },
  { code: 'en', label: 'English', tagHint: 'english' },
  { code: 'unknown', label: 'Auto-Detect', tagHint: '' },
  { code: 'no', label: 'Norwegian (Norsk)', tagHint: 'norwegian' },
  { code: 'da', label: 'Danish (Dansk)', tagHint: 'danish' },
  { code: 'fi', label: 'Finnish (Suomi)', tagHint: 'finnish' },
  { code: 'de', label: 'German (Deutsch)', tagHint: 'german' },
  { code: 'es', label: 'Spanish (Español)', tagHint: 'spanish' },
  { code: 'fr', label: 'French (Français)', tagHint: 'french' },
  { code: 'it', label: 'Italian (Italiano)', tagHint: 'italian' },
  { code: 'pt', label: 'Portuguese', tagHint: 'portuguese' },
  { code: 'nl', label: 'Dutch', tagHint: 'dutch' },
  { code: 'pl', label: 'Polish', tagHint: 'polish' },
  { code: 'ja', label: 'Japanese', tagHint: 'japanese' },
  { code: 'ko', label: 'Korean', tagHint: 'korean' },
  { code: 'zh', label: 'Chinese', tagHint: 'chinese' },
];

export const QUALITY_MODE_PRESETS: {
  id: MusicQualityMode;
  label: string;
  hint: string;
}[] = [
  { id: 'balanced', label: 'Balanced', hint: 'Best all-rounder' },
  { id: 'expressive', label: 'Expressive', hint: 'More dynamic & creative' },
  { id: 'focused', label: 'Focused', hint: 'Tightest lyrics & mix' },
];

export const STYLE_PRESETS: { label: string; prompt: string; bpm: number }[] = [
  {
    label: 'Swedish Pop',
    prompt: 'modern swedish pop, glossy synth, punchy drums, warm sub bass, studio mix, clear lead vocals',
    bpm: 118,
  },
  {
    label: 'Indie Rock',
    prompt: 'indie rock, shimmering electric guitar, live drums, warm bass, emotional vocals, wide stereo mix',
    bpm: 126,
  },
  {
    label: 'Electronic',
    prompt: 'electronic dance pop, lush analog synth, crisp hi-hats, driving sidechain bass, euphoric chorus',
    bpm: 128,
  },
  {
    label: 'Acoustic Ballad',
    prompt: 'acoustic ballad, warm fingerstyle guitar, soft grand piano, intimate close vocals, subtle strings',
    bpm: 82,
  },
  {
    label: 'Hip-Hop / Rap',
    prompt: 'melodic hip-hop, tight 808 bass, crisp trap drums, moody keys, upfront studio vocal mix',
    bpm: 94,
  },
  {
    label: 'Hardstyle',
    prompt: 'euphoric hardstyle, distorted punchy kick, anthemic supersaw lead synth, energetic drops, clean master',
    bpm: 150,
  },
];

export function getEngineOption(id: MusicEngineId): MusicEngineOption {
  return MUSIC_ENGINES.find((e) => e.id === id) || MUSIC_ENGINES[0];
}

export function loadSavedHfToken(): string {
  try {
    return (localStorage.getItem(HF_TOKEN_STORAGE_KEY) || '').trim();
  } catch {
    return '';
  }
}

export function saveHfToken(token: string): void {
  try {
    const clean = token.trim();
    if (clean) {
      localStorage.setItem(HF_TOKEN_STORAGE_KEY, clean);
    } else {
      localStorage.removeItem(HF_TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export interface GenerateAiMusicInput {
  engineId: MusicEngineId;
  qualityMode: MusicQualityMode;
  prompt: string;
  lyrics: string;
  vocalLanguage: string;
  durationSeconds: number;
  bpm: number;
  seed?: string;
  instrumental?: boolean;
  hfToken?: string;
  signal?: AbortSignal;
  onStatus?: (message: string, progressPct?: number | null) => void;
}

export interface GeneratedAiMusicResult {
  blob: Blob;
  fileName: string;
  mimeType: string;
  durationSeconds: number;
  seedUsed: string;
  modelId: MusicEngineId;
  details: string;
}

interface GradioFileLike {
  url?: string | null;
  path?: string | null;
  orig_name?: string | null;
  mime_type?: string | null;
}

interface GradioQueueEvent {
  msg?: string;
  event_id?: string;
  rank?: number;
  queue_size?: number;
  log?: string;
  title?: string;
  success?: boolean;
  progress_data?: { index?: number | null; length?: number | null; desc?: string | null }[];
  output?: {
    data?: unknown[];
    error?: string | null;
    title?: string | null;
  };
}

function makeSessionHash(): string {
  const bytes = new Uint8Array(8);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function floatToInt16Pcm(input: Float32Array): Int16Array {
  const out = new Int16Array(input.length);
  for (let i = 0; i < input.length; i++) {
    const s = Math.max(-1, Math.min(1, input[i]));
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return out;
}

async function probeAudioDurationSeconds(blob: Blob, fallbackSeconds: number): Promise<number> {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return fallbackSeconds;
  const objUrl = URL.createObjectURL(blob);
  try {
    return await new Promise<number>((resolve) => {
      const audio = new Audio();
      const timeout = window.setTimeout(() => {
        audio.src = '';
        resolve(fallbackSeconds);
      }, 6000);
      audio.preload = 'metadata';
      audio.onloadedmetadata = () => {
        window.clearTimeout(timeout);
        const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : fallbackSeconds;
        audio.src = '';
        resolve(Math.round(dur * 10) / 10);
      };
      audio.onerror = () => {
        window.clearTimeout(timeout);
        audio.src = '';
        resolve(fallbackSeconds);
      };
      audio.src = objUrl;
    });
  } finally {
    URL.revokeObjectURL(objUrl);
  }
}

async function convertAudioBlobToMp3(
  rawBlob: Blob,
  fallbackDuration: number,
  kbps = 192
): Promise<{ blob: Blob; durationSeconds: number }> {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    return { blob: rawBlob, durationSeconds: fallbackDuration };
  }

  const ctx = new AudioCtx();
  try {
    const arrBuf = await rawBlob.arrayBuffer();
    const audioBuf = await ctx.decodeAudioData(arrBuf.slice(0));
    const sampleRate = audioBuf.sampleRate;
    const channels = audioBuf.numberOfChannels >= 2 ? 2 : 1;
    const left = floatToInt16Pcm(audioBuf.getChannelData(0));
    const right = channels === 2 ? floatToInt16Pcm(audioBuf.getChannelData(1)) : null;

    const Mp3EncoderCtor = lamejs.Mp3Encoder as unknown as new (
      channels: number,
      samplerate: number,
      kbps: number
    ) => {
      encodeBuffer: (left: Int16Array, right?: Int16Array) => Int8Array;
      flush: () => Int8Array;
    };

    const encoder = new Mp3EncoderCtor(channels, sampleRate, kbps);
    const blockSize = 1152;
    const chunks: BlobPart[] = [];

    for (let i = 0; i < left.length; i += blockSize) {
      const lChunk = left.subarray(i, i + blockSize);
      const rChunk = right ? right.subarray(i, i + blockSize) : undefined;
      const encoded =
        channels === 2 && rChunk ? encoder.encodeBuffer(lChunk, rChunk) : encoder.encodeBuffer(lChunk);
      if (encoded.length > 0) {
        chunks.push(new Uint8Array(encoded));
      }
      if ((i / blockSize) % 250 === 0) {
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    const flushed = encoder.flush();
    if (flushed.length > 0) {
      chunks.push(new Uint8Array(flushed));
    }

    const mp3Blob = new Blob(chunks, { type: 'audio/mpeg' });
    const measuredDuration =
      Number.isFinite(audioBuf.duration) && audioBuf.duration > 0
        ? Math.round(audioBuf.duration * 10) / 10
        : fallbackDuration;
    return {
      blob: mp3Blob.size > 500 ? mp3Blob : rawBlob,
      durationSeconds: measuredDuration,
    };
  } catch {
    return { blob: rawBlob, durationSeconds: fallbackDuration };
  } finally {
    try {
      await ctx.close();
    } catch {
      // Ignore close errors
    }
  }
}

function extractAudioUrlFromOutput(
  item: unknown,
  spaceHost: string
): { url: string; fileName: string; mimeType: string } | null {
  if (!item || typeof item !== 'object') return null;
  const fileObj = item as GradioFileLike;
  let url = typeof fileObj.url === 'string' ? fileObj.url.trim() : '';
  if (!url && typeof fileObj.path === 'string' && fileObj.path.trim()) {
    url = `${spaceHost}/gradio_api/file=${encodeURIComponent(fileObj.path.trim())}`;
  }
  if (!url) return null;
  if (url.startsWith('/')) {
    url = `${spaceHost}${url}`;
  }
  const rawName = (fileObj.orig_name || fileObj.path || 'ai_song.mp3').split('/').pop() || 'ai_song.mp3';
  const lowerName = rawName.toLowerCase();
  const mimeType =
    fileObj.mime_type && fileObj.mime_type.startsWith('audio/')
      ? fileObj.mime_type
      : lowerName.endsWith('.mp3')
        ? 'audio/mpeg'
        : lowerName.endsWith('.flac')
          ? 'audio/flac'
          : lowerName.endsWith('.ogg')
            ? 'audio/ogg'
            : 'audio/wav';
  return {
    url,
    fileName: rawName,
    mimeType,
  };
}

function friendlyGradioError(raw: string, engineLabel: string): string {
  const msg = (raw || '').trim();
  const lower = msg.toLowerCase();
  if (!msg || lower === 'null' || lower === 'undefined') {
    return `${engineLabel} rejected the request right now. Wait a few seconds and try again, or switch engines.`;
  }
  if (lower.includes('illegal duration') || (lower.includes('maximum allowed') && lower.includes('gpu'))) {
    return `${engineLabel} requires more ZeroGPU time than anonymous guests allow. Add a free Hugging Face token (or PRO) under Advanced Options, or switch to ACE-Step 1.5 XL / DiffRhythm 2.`;
  }
  if (lower.includes('zerogpu') || lower.includes('quota') || lower.includes('exceeded')) {
    const clean = msg.replace(/\s+/g, ' ').slice(0, 220);
    return `${clean} (Tip: add a free HF token under Advanced Options for your own quota, or try DiffRhythm 2 which uses half the GPU time.)`;
  }
  if (lower.includes('queue') && lower.includes('full')) {
    return `${engineLabel} queue is full right now. Try again in a minute or switch to another engine.`;
  }
  if (lower.includes('429') || lower.includes('rate limit')) {
    return `Too many requests to ${engineLabel}. Please wait a minute and try again.`;
  }
  if (lower.includes('failed to fetch') || lower.includes('networkerror')) {
    return `Could not reach ${engineLabel} on Hugging Face right now. It may be restarting—try again or switch engines.`;
  }
  if (lower.includes('401') || (lower.includes('invalid') && lower.includes('token'))) {
    return 'Your Hugging Face token was rejected. Clear it or enter a valid token under Advanced Options.';
  }
  return msg.slice(0, 320);
}

function buildTagsString(
  prompt: string,
  vocalLanguage: string,
  bpm: number,
  instrumental: boolean
): string {
  const parts = prompt
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (instrumental) {
    if (!parts.some((p) => p.toLowerCase() === 'instrumental')) {
      parts.push('instrumental');
    }
  } else {
    const langOpt = VOCAL_LANGUAGE_OPTIONS.find((l) => l.code === vocalLanguage);
    if (langOpt?.tagHint && !parts.some((p) => p.toLowerCase().includes(langOpt.tagHint))) {
      parts.push(langOpt.tagHint);
    }
  }
  if (bpm > 0 && !parts.some((p) => p.toLowerCase().includes('bpm'))) {
    parts.push(`${Math.round(bpm)} bpm`);
  }
  return parts.join(', ').slice(0, 600) || 'pop';
}

function formatDiffRhythm2Lyrics(rawLyrics: string, instrumental: boolean): string {
  if (instrumental) return '[start]\n[intro]\n[instrumental]\n[outro]\n[stop]';
  let text = rawLyrics.trim();
  if (!text) return '[start]\n[intro]\n[instrumental]\n[outro]\n[stop]';
  if (!text.toLowerCase().includes('[start]')) {
    text = `[start]\n${text}`;
  }
  if (!text.toLowerCase().includes('[stop]')) {
    text = `${text}\n[stop]`;
  }
  return text;
}

function parseSeedNumber(seedInput?: string): { hasExplicit: boolean; num: number; text: string } {
  const clean = (seedInput || '').trim();
  if (!clean || clean === '-1') {
    return { hasExplicit: false, num: -1, text: '-1' };
  }
  const parsed = Number.parseInt(clean, 10);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return { hasExplicit: false, num: -1, text: '-1' };
  }
  return { hasExplicit: true, num: parsed, text: String(parsed) };
}

async function runGradioQueue(params: {
  spaceHost: string;
  fnIndex: number;
  data: unknown[];
  engineLabel: string;
  hfToken?: string;
  signal?: AbortSignal;
  onStatus?: (message: string, progressPct?: number | null) => void;
}): Promise<unknown[]> {
  const { spaceHost, fnIndex, data, engineLabel, hfToken, signal, onStatus } = params;
  const sessionHash = makeSessionHash();
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const token = (hfToken || '').trim();
  if (token) headers.Authorization = `Bearer ${token}`;

  onStatus?.(`Connecting to ${engineLabel}...`, null);

  let joinRes: Response;
  try {
    joinRes = await fetch(`${spaceHost}/gradio_api/queue/join`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        data,
        fn_index: fnIndex,
        session_hash: sessionHash,
      }),
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Generation cancelled.');
    }
    throw new Error(friendlyGradioError(err instanceof Error ? err.message : String(err), engineLabel));
  }

  if (!joinRes.ok) {
    const errText = await joinRes.text().catch(() => '');
    throw new Error(friendlyGradioError(errText || `HTTP ${joinRes.status}`, engineLabel));
  }

  onStatus?.(`Waiting in free Hugging Face GPU queue (${engineLabel})...`, 3);

  const streamHeaders: Record<string, string> = {};
  if (token) streamHeaders.Authorization = `Bearer ${token}`;

  let streamRes: Response;
  try {
    streamRes = await fetch(
      `${spaceHost}/gradio_api/queue/data?session_hash=${encodeURIComponent(sessionHash)}`,
      {
        method: 'GET',
        headers: streamHeaders,
        signal,
      }
    );
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Generation cancelled.');
    }
    throw new Error(friendlyGradioError(err instanceof Error ? err.message : String(err), engineLabel));
  }

  if (!streamRes.ok || !streamRes.body) {
    const errText = await streamRes.text().catch(() => '');
    throw new Error(friendlyGradioError(errText || `HTTP ${streamRes.status}`, engineLabel));
  }

  const reader = streamRes.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let completeOutputs: unknown[] | null = null;

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || '';

      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const rawJson = line.slice(5).trim();
        if (!rawJson) continue;

        let evt: GradioQueueEvent;
        try {
          evt = JSON.parse(rawJson) as GradioQueueEvent;
        } catch {
          continue;
        }

        if (evt.msg === 'estimation') {
          const rank = Number(evt.rank ?? 0);
          const qSize = Number(evt.queue_size ?? 1);
          if (rank > 0) {
            onStatus?.(`In GPU queue (position ${rank + 1} of ${qSize})...`, 4);
          } else {
            onStatus?.(`Starting ${engineLabel} on Hugging Face GPU...`, 6);
          }
        } else if (evt.msg === 'log' && evt.log) {
          onStatus?.(evt.log, null);
        } else if (evt.msg === 'progress' && Array.isArray(evt.progress_data) && evt.progress_data.length > 0) {
          const p = evt.progress_data[0];
          if (typeof p.index === 'number' && typeof p.length === 'number' && p.length > 0) {
            const pct = Math.min(95, Math.max(6, Math.round((p.index / p.length) * 88) + 6));
            const desc = (p.desc || '').trim();
            const label = desc
              ? `${desc} (${p.index}/${p.length})...`
              : p.length > 50
                ? `Composing song & vocals (${p.index}/${p.length})...`
                : `Rendering stereo audio (${p.index}/${p.length})...`;
            onStatus?.(label, pct);
          }
        } else if (evt.msg === 'process_completed') {
          if (evt.success === false || evt.output?.error) {
            const errMsg = evt.output?.error || evt.title || 'Hugging Face worker error';
            throw new Error(friendlyGradioError(String(errMsg), engineLabel));
          }
          if (Array.isArray(evt.output?.data)) {
            completeOutputs = evt.output.data;
          }
          await reader.cancel().catch(() => undefined);
          break;
        }
      }
      if (completeOutputs) break;
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Generation cancelled.');
    }
    throw err;
  }

  if (!completeOutputs || completeOutputs.length === 0) {
    throw new Error(`${engineLabel} disconnected before finishing. Please try again.`);
  }
  return completeOutputs;
}

async function downloadAndFinalizeAudio(params: {
  audioItem: unknown;
  spaceHost: string;
  fallbackDuration: number;
  engineId: MusicEngineId;
  seedUsed: string;
  details: string;
  hfToken?: string;
  signal?: AbortSignal;
  onStatus?: (message: string, progressPct?: number | null) => void;
}): Promise<GeneratedAiMusicResult> {
  const {
    audioItem,
    spaceHost,
    fallbackDuration,
    engineId,
    seedUsed,
    details,
    hfToken,
    signal,
    onStatus,
  } = params;

  const audioInfo = extractAudioUrlFromOutput(audioItem, spaceHost);
  if (!audioInfo) {
    throw new Error('No audio file was returned by the Hugging Face Space. Please try again.');
  }

  onStatus?.('Downloading generated audio...', 96);

  const audioFetchHeaders: Record<string, string> = {};
  const token = (hfToken || '').trim();
  if (token) audioFetchHeaders.Authorization = `Bearer ${token}`;

  const audioRes = await fetch(audioInfo.url, {
    headers: audioFetchHeaders,
    signal,
  });
  if (!audioRes.ok) {
    throw new Error(`Generated track could not be downloaded (HTTP ${audioRes.status}).`);
  }

  const rawBlob = await audioRes.blob();
  if (rawBlob.size < 1000) {
    throw new Error('Downloaded audio file was empty. Please try generating again.');
  }

  const lowerName = audioInfo.fileName.toLowerCase();
  const isNativeMp3 =
    audioInfo.mimeType === 'audio/mpeg' ||
    rawBlob.type === 'audio/mpeg' ||
    lowerName.endsWith('.mp3');

  // Keep native MP3 untouched so we never degrade studio audio with lossy re-encoding.
  if (isNativeMp3) {
    onStatus?.('Preparing MP3 for playback & storage...', 98);
    const measuredDuration = await probeAudioDurationSeconds(rawBlob, fallbackDuration);
    const baseName = audioInfo.fileName.replace(/\.[^.]+$/, '') || 'ai_song';
    return {
      blob: rawBlob.type === 'audio/mpeg' ? rawBlob : new Blob([rawBlob], { type: 'audio/mpeg' }),
      fileName: `${baseName}.mp3`.slice(0, 140),
      mimeType: 'audio/mpeg',
      durationSeconds: measuredDuration,
      seedUsed,
      modelId: engineId,
      details,
    };
  }

  // Otherwise encode WAV/FLAC to crisp 192 kbps MP3 (up from 128 kbps).
  onStatus?.('Encoding high-quality 192 kbps MP3...', 98);
  const { blob: finalBlob, durationSeconds: measuredDuration } = await convertAudioBlobToMp3(
    rawBlob,
    fallbackDuration,
    192
  );
  const isMp3 = finalBlob.type === 'audio/mpeg';
  const baseName = audioInfo.fileName.replace(/\.[^.]+$/, '') || 'ai_song';
  return {
    blob: finalBlob,
    fileName: `${baseName}.${isMp3 ? 'mp3' : 'wav'}`.slice(0, 140),
    mimeType: isMp3 ? 'audio/mpeg' : audioInfo.mimeType,
    durationSeconds: measuredDuration,
    seedUsed,
    modelId: engineId,
    details,
  };
}

function buildAceStepXlArgs(input: GenerateAiMusicInput, isSftMerge: boolean): { args: unknown[]; duration: number; seedUsed: string; promptUsed: string } {
  const duration = Math.max(30, Math.min(240, Math.round(input.durationSeconds || 120)));
  const seedInfo = parseSeedNumber(input.seed);
  const promptUsed = buildTagsString(input.prompt, input.vocalLanguage, input.bpm, Boolean(input.instrumental));
  const lyrics = input.instrumental ? '[Instrumental]' : input.lyrics.trim();
  const vocalLang = input.instrumental ? 'unknown' : input.vocalLanguage || 'sv';

  // Tuned per official ACE-Step 1.5 XL / SFT+Turbo merge recommendations
  // Clamped to Blursed Space's slider max (DiT Inference Steps: min=1, max=20, step=1)
  let steps = isSftMerge ? 18 : 8;
  let cfgScale = isSftMerge ? 5.0 : 1.0;
  let lmTemp = 0.85;
  let lmCfg = 2.0;
  let sampler = 'ode';

  if (input.qualityMode === 'expressive') {
    steps = isSftMerge ? 16 : 8;
    cfgScale = isSftMerge ? 4.0 : 1.0;
    lmTemp = 1.0;
    lmCfg = 1.8;
  } else if (input.qualityMode === 'focused') {
    steps = isSftMerge ? 20 : 8;
    cfgScale = isSftMerge ? 5.5 : 1.0;
    lmTemp = 0.7;
    lmCfg = 2.3;
    sampler = isSftMerge ? 'heun' : 'ode';
  }

  // Exact 55-input array matching Blursed/ACE-Step-1.5-XL-ENHANCED fn_index=79
  // State indices: 40, 50, 51, 52, 53 (must be null)
  const args: unknown[] = [
    isSftMerge ? 'acestep-v15-xl-merge-sft' : 'acestep-v15-xl-turbo', // 0: models
    'custom', // 1: mode radio
    null, // 2: Song Description
    vocalLang, // 3: Vocal Language (optional)
    promptUsed, // 4: Prompt
    lyrics, // 5: Lyrics
    input.bpm > 0 ? Math.round(input.bpm) : 0, // 6: BPM
    '', // 7: Key Signature
    '', // 8: Time Signature
    vocalLang, // 9: Vocal Language
    steps, // 10: DiT Inference Steps
    cfgScale, // 11: CFG (Guidance Scale)
    !seedInfo.hasExplicit, // 12: Random Seed
    seedInfo.text, // 13: Seed
    null, // 14: Reference Audio
    duration, // 15: Audio Duration (seconds)
    1, // 16: batch size (1 sample for faster generation & quota friendliness)
    null, // 17: Source Audio
    null, // 18: Audio Codes
    0.0, // 19: Start (seconds)
    -1, // 20: End (seconds)
    'Fill the audio semantic mask based on the given conditions:', // 21: instruction
    1.0, // 22: repainting / strength
    'text2music', // 23: task type
    false, // 24
    0.0, // 25
    1.0, // 26
    3.0, // 27: Shift
    sampler, // 28: Sampler / Scheduler
    '', // 29: Custom Timesteps
    'mp3', // 30: Audio Format (native MP3)
    lmTemp, // 31: LM Temperature
    true, // 32: Thinking (uses 4B LM planner)
    lmCfg, // 33: LM CFG Scale
    0, // 34: LM Top-K
    0.9, // 35: LM Top-P
    'NO USER INPUT', // 36: LM Negative Prompt
    true, // 37
    true, // 38
    true, // 39
    null, // 40: state
    false, // 41
    true, // 42
    false, // 43: Get Scores
    false, // 44: Get LRC
    0.5, // 45
    8, // 46
    null, // 47
    [], // 48
    false, // 49
    null, // 50: state
    null, // 51: state
    null, // 52: state
    null, // 53: state
    isSftMerge, // 54: Use Adaptive Projected Guidance (ADG)
  ];

  return { args, duration, seedUsed: seedInfo.text, promptUsed };
}

export async function generateMusicWithAi(
  input: GenerateAiMusicInput
): Promise<GeneratedAiMusicResult> {
  const rawPrompt = input.prompt.trim();
  if (!rawPrompt) {
    throw new Error('Please describe the style or genre of your song.');
  }

  const engine = getEngineOption(input.engineId);

  if (engine.id === 'acestep-xl-sft' || engine.id === 'acestep-xl-turbo') {
    const isSftMerge = engine.id === 'acestep-xl-sft';
    const { args, duration, seedUsed, promptUsed } = buildAceStepXlArgs(input, isSftMerge);
    const outputs = await runGradioQueue({
      spaceHost: ACESTEP_XL_SPACE_HOST,
      fnIndex: ACESTEP_XL_FN_INDEX,
      data: args,
      engineLabel: engine.shortLabel,
      hfToken: input.hfToken,
      signal: input.signal,
      onStatus: input.onStatus,
    });
    const audioOut = outputs[0];
    const statusText = typeof outputs[10] === 'string' ? outputs[10].trim() : '';
    if (!audioOut) {
      throw new Error(
        friendlyGradioError(
          statusText || 'ACE-Step 1.5 XL returned no audio.',
          engine.shortLabel
        )
      );
    }
    return downloadAndFinalizeAudio({
      audioItem: audioOut,
      spaceHost: ACESTEP_XL_SPACE_HOST,
      fallbackDuration: duration,
      engineId: engine.id,
      seedUsed,
      details: promptUsed,
      hfToken: input.hfToken,
      signal: input.signal,
      onStatus: input.onStatus,
    });
  }

  if (engine.id === 'diffrhythm2') {
    const lyrics = formatDiffRhythm2Lyrics(input.lyrics, Boolean(input.instrumental));
    const seedInfo = parseSeedNumber(input.seed);
    const promptUsed = input.instrumental
      ? `${rawPrompt}, instrumental`
      : rawPrompt;

    const steps =
      input.qualityMode === 'focused' ? 28 : input.qualityMode === 'expressive' ? 20 : 24;
    // DiffRhythm2 CFG Strength slider: min=1, max=10, step=0.5
    const cfg =
      input.qualityMode === 'focused' ? 2.0 : input.qualityMode === 'expressive' ? 1.5 : 1.5;
    const solver = input.qualityMode === 'focused' ? 'midpoint' : 'euler';

    // Exact 10-input array matching ASLP-lab/DiffRhythm2 fn_index=2 (state at index 1)
    const args: unknown[] = [
      lyrics, // 0: Lyrics
      null, // 1: state
      null, // 2: Audio Prompt
      promptUsed.slice(0, 500), // 3: Text Prompt
      seedInfo.hasExplicit ? seedInfo.num : 0, // 4: Seed
      !seedInfo.hasExplicit, // 5: Randomize seed
      steps, // 6: Diffusion Steps
      cfg, // 7: CFG Strength
      'mp3', // 8: Output Format
      solver, // 9: ODE Solver
    ];

    const outputs = await runGradioQueue({
      spaceHost: DIFFRHYTHM2_SPACE_HOST,
      fnIndex: DIFFRHYTHM2_FN_INDEX,
      data: args,
      engineLabel: engine.shortLabel,
      hfToken: input.hfToken,
      signal: input.signal,
      onStatus: input.onStatus,
    });

    return downloadAndFinalizeAudio({
      audioItem: outputs[0],
      spaceHost: DIFFRHYTHM2_SPACE_HOST,
      fallbackDuration: 120,
      engineId: engine.id,
      seedUsed: seedInfo.text,
      details: promptUsed,
      hfToken: input.hfToken,
      signal: input.signal,
      onStatus: input.onStatus,
    });
  }

  if (engine.id === 'yue2-3b') {
    const lyrics = input.instrumental
      ? '[intro]\n[instrumental]\n[outro]'
      : input.lyrics.trim();
    if (!lyrics) {
      throw new Error('YuE2 needs lyrics with section tags like [Verse] and [Chorus].');
    }
    const seedInfo = parseSeedNumber(input.seed);
    const seedNum = seedInfo.hasExplicit ? seedInfo.num : Math.floor(Math.random() * 999999);
    const planningMode =
      input.qualityMode === 'expressive' ? 'melody' : 'full';
    const renderQuality = input.qualityMode === 'expressive' ? 16 : 32;
    const promptUsed = input.instrumental
      ? `${rawPrompt}, instrumental`
      : rawPrompt;

    // Exact 5-input array matching mrfakename/yue2-3b fn_index=1
    const args: unknown[] = [
      promptUsed.slice(0, 900), // 0: Style
      lyrics.slice(0, 8000), // 1: Lyrics
      planningMode, // 2: Symbolic planning ('full' | 'melody' | 'off')
      renderQuality, // 3: Render quality (16 | 32 steps)
      seedNum, // 4: Seed
    ];

    const outputs = await runGradioQueue({
      spaceHost: YUE2_SPACE_HOST,
      fnIndex: YUE2_FN_INDEX,
      data: args,
      engineLabel: engine.shortLabel,
      hfToken: input.hfToken,
      signal: input.signal,
      onStatus: input.onStatus,
    });

    return downloadAndFinalizeAudio({
      audioItem: outputs[0],
      spaceHost: YUE2_SPACE_HOST,
      fallbackDuration: 120,
      engineId: engine.id,
      seedUsed: String(seedNum),
      details: promptUsed,
      hfToken: input.hfToken,
      signal: input.signal,
      onStatus: input.onStatus,
    });
  }

  // Fallback: HeartMuLa 3B (now encoded at 192 kbps MP3)
  // Clamped to mrfakename/HeartMuLa sliders: duration min=30 max=240 step=10, temperature step=0.1
  const lyrics = input.instrumental ? '[Instrumental]' : input.lyrics.trim();
  const rawDur = Math.max(30, Math.min(180, Math.round(input.durationSeconds || 90)));
  const duration = Math.max(30, Math.min(180, Math.round(rawDur / 10) * 10));
  const tags = buildTagsString(rawPrompt, input.vocalLanguage, input.bpm, Boolean(input.instrumental));

  let temperature = 1.0;
  let topk = 50;
  let cfgScale = 1.5;
  if (input.qualityMode === 'expressive') {
    temperature = 1.2;
    topk = 65;
    cfgScale = 1.3;
  } else if (input.qualityMode === 'focused') {
    temperature = 0.9;
    topk = 40;
    cfgScale = 1.9;
  }

  const outputs = await runGradioQueue({
    spaceHost: HEARTMULA_SPACE_HOST,
    fnIndex: HEARTMULA_FN_INDEX,
    data: [lyrics, tags, duration, temperature, topk, cfgScale],
    engineLabel: engine.shortLabel,
    hfToken: input.hfToken,
    signal: input.signal,
    onStatus: input.onStatus,
  });

  return downloadAndFinalizeAudio({
    audioItem: outputs[0],
    spaceHost: HEARTMULA_SPACE_HOST,
    fallbackDuration: duration,
    engineId: 'heartmula',
    seedUsed: '-1',
    details: tags,
    hfToken: input.hfToken,
    signal: input.signal,
    onStatus: input.onStatus,
  });
}
