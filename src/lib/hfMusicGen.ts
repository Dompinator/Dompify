import * as lamejs from '@breezystack/lamejs';

export const HEARTMULA_SPACE_HOST = 'https://mrfakename-heartmula.hf.space';
const HEARTMULA_FN_INDEX = 1; // /generate_music (verified live: 6 params, 0 hidden states)
const HF_TOKEN_STORAGE_KEY = 'dompify_hf_token_v1';

export type MusicModelId = 'heartmula-standard' | 'heartmula-expressive' | 'heartmula-focused';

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

export const MUSIC_MODEL_PRESETS: {
  id: MusicModelId;
  label: string;
  hint: string;
  temperature: number;
  topk: number;
  cfgScale: number;
}[] = [
  {
    id: 'heartmula-standard',
    label: 'HeartMuLa Balanced',
    hint: 'Best all-rounder',
    temperature: 1.0,
    topk: 50,
    cfgScale: 1.5,
  },
  {
    id: 'heartmula-expressive',
    label: 'HeartMuLa Expressive',
    hint: 'More creative & dynamic',
    temperature: 1.15,
    topk: 65,
    cfgScale: 1.3,
  },
  {
    id: 'heartmula-focused',
    label: 'HeartMuLa Focused',
    hint: 'Tighter lyrics adherence',
    temperature: 0.85,
    topk: 40,
    cfgScale: 1.9,
  },
];

export const STYLE_PRESETS: { label: string; prompt: string; bpm: number }[] = [
  {
    label: 'Swedish Pop',
    prompt: 'pop,synth,upbeat,catchy,warm bass,drums,clear vocals',
    bpm: 118,
  },
  {
    label: 'Indie Rock',
    prompt: 'indie rock,electric guitar,drums,bass,emotional,nostalgic',
    bpm: 126,
  },
  {
    label: 'Electronic',
    prompt: 'electronic,dance,synth,energetic,driving beat,uplifting',
    bpm: 128,
  },
  {
    label: 'Acoustic Ballad',
    prompt: 'acoustic,guitar,piano,soft,emotional,ballad,warm vocals',
    bpm: 82,
  },
  {
    label: 'Hip-Hop / Rap',
    prompt: 'hip-hop,rap,808 bass,trap drums,atmospheric keys,rhythmic',
    bpm: 94,
  },
  {
    label: 'Hardstyle',
    prompt: 'hardstyle,electronic,energetic,distorted kick,anthemic synth,euphoric',
    bpm: 150,
  },
];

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
  prompt: string;
  lyrics: string;
  vocalLanguage: string;
  modelId: MusicModelId;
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

async function convertAudioBlobToMp3(
  rawBlob: Blob,
  fallbackDuration: number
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

    const encoder = new Mp3EncoderCtor(channels, sampleRate, 128);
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
      // Yield occasionally so the UI stays responsive during long tracks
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

function extractAudioUrlFromOutput(item: unknown): { url: string; fileName: string; mimeType: string } | null {
  if (!item || typeof item !== 'object') return null;
  const fileObj = item as GradioFileLike;
  let url = typeof fileObj.url === 'string' ? fileObj.url.trim() : '';
  if (!url && typeof fileObj.path === 'string' && fileObj.path.trim()) {
    url = `${HEARTMULA_SPACE_HOST}/gradio_api/file=${encodeURIComponent(fileObj.path.trim())}`;
  }
  if (!url) return null;
  if (url.startsWith('/')) {
    url = `${HEARTMULA_SPACE_HOST}${url}`;
  }
  const rawName = (fileObj.orig_name || fileObj.path || 'ai_song.wav').split('/').pop() || 'ai_song.wav';
  const mimeType =
    fileObj.mime_type && fileObj.mime_type.startsWith('audio/')
      ? fileObj.mime_type
      : rawName.toLowerCase().endsWith('.mp3')
        ? 'audio/mpeg'
        : rawName.toLowerCase().endsWith('.flac')
          ? 'audio/flac'
          : 'audio/wav';
  return {
    url,
    fileName: rawName,
    mimeType,
  };
}

function friendlyGradioError(raw: string): string {
  const msg = (raw || '').trim();
  const lower = msg.toLowerCase();
  if (!msg || lower === 'null' || lower === 'undefined') {
    return 'The free Hugging Face GPU rejected the request right now. Wait a few seconds and try again.';
  }
  if (lower.includes('zerogpu') || lower.includes('quota') || lower.includes('exceeded')) {
    return msg.includes('ZeroGPU')
      ? msg
      : 'The free Hugging Face Space daily GPU limit was reached. Wait a bit or add a free Hugging Face token under Advanced Options.';
  }
  if (lower.includes('queue') && lower.includes('full')) {
    return 'The free Hugging Face Space queue is full right now. Please try again in a minute.';
  }
  if (lower.includes('429') || lower.includes('rate limit')) {
    return 'Too many requests to the free Hugging Face Space. Please wait a minute and try again.';
  }
  if (lower.includes('failed to fetch') || lower.includes('networkerror')) {
    return 'Could not reach the Hugging Face Space right now. It may be restarting—try again in a moment.';
  }
  if (lower.includes('401') || (lower.includes('invalid') && lower.includes('token'))) {
    return 'Your Hugging Face token was rejected. Clear it or enter a valid token under Advanced Options.';
  }
  return msg.slice(0, 280);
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
  return parts.join(',').slice(0, 500) || 'pop';
}

export async function generateMusicWithHeartMuLa(
  input: GenerateAiMusicInput
): Promise<GeneratedAiMusicResult> {
  const rawPrompt = input.prompt.trim();
  if (!rawPrompt) {
    throw new Error('Please describe the style or genre of your song.');
  }

  const lyrics = input.instrumental ? '[Instrumental]' : input.lyrics.trim();
  const duration = Math.max(15, Math.min(180, Math.round(input.durationSeconds || 90)));
  const tags = buildTagsString(rawPrompt, input.vocalLanguage, input.bpm, Boolean(input.instrumental));
  const preset =
    MUSIC_MODEL_PRESETS.find((m) => m.id === input.modelId) || MUSIC_MODEL_PRESETS[0];

  const payloadArgs: unknown[] = [
    lyrics, // 0: lyrics
    tags, // 1: tags
    duration, // 2: max_duration_seconds
    preset.temperature, // 3: temperature
    preset.topk, // 4: topk
    preset.cfgScale, // 5: cfg_scale
  ];

  const sessionHash = makeSessionHash();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const token = (input.hfToken || '').trim();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  input.onStatus?.('Connecting to HeartMuLa on Hugging Face...', null);

  let joinRes: Response;
  try {
    joinRes = await fetch(`${HEARTMULA_SPACE_HOST}/gradio_api/queue/join`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        data: payloadArgs,
        fn_index: HEARTMULA_FN_INDEX,
        session_hash: sessionHash,
      }),
      signal: input.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Generation cancelled.');
    }
    throw new Error(friendlyGradioError(err instanceof Error ? err.message : String(err)));
  }

  if (!joinRes.ok) {
    const errText = await joinRes.text().catch(() => '');
    throw new Error(friendlyGradioError(errText || `HTTP ${joinRes.status}`));
  }

  input.onStatus?.('Waiting in free Hugging Face GPU queue...', 2);

  const streamHeaders: Record<string, string> = {};
  if (token) {
    streamHeaders.Authorization = `Bearer ${token}`;
  }

  let streamRes: Response;
  try {
    streamRes = await fetch(
      `${HEARTMULA_SPACE_HOST}/gradio_api/queue/data?session_hash=${encodeURIComponent(sessionHash)}`,
      {
        method: 'GET',
        headers: streamHeaders,
        signal: input.signal,
      }
    );
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Generation cancelled.');
    }
    throw new Error(friendlyGradioError(err instanceof Error ? err.message : String(err)));
  }

  if (!streamRes.ok || !streamRes.body) {
    const errText = await streamRes.text().catch(() => '');
    throw new Error(friendlyGradioError(errText || `HTTP ${streamRes.status}`));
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
            input.onStatus?.(`In GPU queue (position ${rank + 1} of ${qSize})...`, 3);
          } else {
            input.onStatus?.('Starting on free Hugging Face GPU...', 5);
          }
        } else if (evt.msg === 'log' && evt.log) {
          input.onStatus?.(evt.log, null);
        } else if (evt.msg === 'progress' && Array.isArray(evt.progress_data) && evt.progress_data.length > 0) {
          const p = evt.progress_data[0];
          if (typeof p.index === 'number' && typeof p.length === 'number' && p.length > 0) {
            const pct = Math.min(96, Math.max(5, Math.round((p.index / p.length) * 90) + 5));
            const label =
              p.length > 50
                ? `Composing song & vocals (${p.index}/${p.length})...`
                : `Decoding stereo audio (${p.index}/${p.length})...`;
            input.onStatus?.(label, pct);
          }
        } else if (evt.msg === 'process_completed') {
          if (evt.success === false || evt.output?.error) {
            const errMsg = evt.output?.error || evt.title || 'Hugging Face worker error';
            throw new Error(friendlyGradioError(String(errMsg)));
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
    throw new Error('The Hugging Face Space disconnected before finishing. Please try again.');
  }

  const audioInfo = extractAudioUrlFromOutput(completeOutputs[0]);
  if (!audioInfo) {
    throw new Error('No audio file was returned by the Hugging Face Space. Please try again.');
  }

  input.onStatus?.('Downloading generated audio...', 96);

  const audioFetchHeaders: Record<string, string> = {};
  if (token) {
    audioFetchHeaders.Authorization = `Bearer ${token}`;
  }

  const audioRes = await fetch(audioInfo.url, {
    headers: audioFetchHeaders,
    signal: input.signal,
  });
  if (!audioRes.ok) {
    throw new Error(`Generated track could not be downloaded (HTTP ${audioRes.status}).`);
  }

  const rawBlob = await audioRes.blob();
  if (rawBlob.size < 1000) {
    throw new Error('Downloaded audio file was empty. Please try generating again.');
  }

  input.onStatus?.('Compressing to MP3 for fast playback & publishing...', 98);
  const { blob: finalBlob, durationSeconds: measuredDuration } = await convertAudioBlobToMp3(
    rawBlob,
    duration
  );
  const isMp3 = finalBlob.type === 'audio/mpeg';
  const baseName = audioInfo.fileName.replace(/\.[^.]+$/, '') || 'ai_song';

  return {
    blob: finalBlob,
    fileName: `${baseName}.${isMp3 ? 'mp3' : 'wav'}`.slice(0, 140),
    mimeType: isMp3 ? 'audio/mpeg' : audioInfo.mimeType,
    durationSeconds: measuredDuration,
    seedUsed: '-1',
    details: tags,
  };
}
