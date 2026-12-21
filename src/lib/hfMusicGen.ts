export const ACE_STEP_SPACE_HOST = 'https://ace-music-ace-step-v1-5.hf.space';
const HF_TOKEN_STORAGE_KEY = 'dompify_hf_token_v1';

export type AceStepModelId = 'acestep-v15-xl-turbo' | 'acestep-v15-turbo';

export interface VocalLanguageOption {
  code: string;
  label: string;
}

export const VOCAL_LANGUAGE_OPTIONS: VocalLanguageOption[] = [
  { code: 'sv', label: 'Swedish (Svenska)' },
  { code: 'en', label: 'English' },
  { code: 'unknown', label: 'Auto-Detect' },
  { code: 'no', label: 'Norwegian (Norsk)' },
  { code: 'da', label: 'Danish (Dansk)' },
  { code: 'fi', label: 'Finnish (Suomi)' },
  { code: 'de', label: 'German (Deutsch)' },
  { code: 'es', label: 'Spanish (Español)' },
  { code: 'fr', label: 'French (Français)' },
  { code: 'it', label: 'Italian (Italiano)' },
  { code: 'pt', label: 'Portuguese' },
  { code: 'nl', label: 'Dutch' },
  { code: 'pl', label: 'Polish' },
  { code: 'ja', label: 'Japanese' },
  { code: 'ko', label: 'Korean' },
  { code: 'zh', label: 'Chinese' },
];

export const ACE_STEP_MODELS: { id: AceStepModelId; label: string; hint: string }[] = [
  { id: 'acestep-v15-xl-turbo', label: 'ACE-Step 1.5 XL Turbo', hint: 'Best quality (recommended)' },
  { id: 'acestep-v15-turbo', label: 'ACE-Step 1.5 Turbo', hint: 'Faster & lighter' },
];

export const STYLE_PRESETS: { label: string; prompt: string; bpm: number }[] = [
  {
    label: 'Swedish Pop',
    prompt: 'swedish pop, modern radio production, catchy synth hooks, punchy drums, warm bass, clear expressive vocals',
    bpm: 118,
  },
  {
    label: 'Indie Rock',
    prompt: 'indie rock, bright electric guitars, live drums, melodic bassline, emotional vocals, nostalgic summer feel',
    bpm: 126,
  },
  {
    label: 'Electronic',
    prompt: 'melodic electronic dance, soaring supersaw chords, crisp sidechained bass, energetic four-on-the-floor beat',
    bpm: 128,
  },
  {
    label: 'Acoustic Ballad',
    prompt: 'intimate acoustic ballad, fingerpicked guitar, soft piano chords, gentle strings, warm heartfelt vocals',
    bpm: 82,
  },
  {
    label: 'Hip-Hop / Rap',
    prompt: 'modern melodic hip-hop, deep 808 bass, crisp trap hi-hats, moody atmospheric keys, rhythmic confident flow',
    bpm: 94,
  },
  {
    label: 'Hardstyle',
    prompt: 'euphoric hardstyle, massive distorted kick, uplifting anthemic lead synth, cinematic breakdown, energetic build',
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
  modelId: AceStepModelId;
  durationSeconds: number;
  bpm: number;
  seed?: string;
  instrumental?: boolean;
  hfToken?: string;
  signal?: AbortSignal;
  onStatus?: (message: string) => void;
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

function measureAudioBlobDuration(blob: Blob, fallbackDuration: number): Promise<number> {
  return new Promise((resolve) => {
    try {
      const url = URL.createObjectURL(blob);
      const audio = new Audio();
      audio.preload = 'metadata';
      const done = (val: number) => {
        audio.src = '';
        URL.revokeObjectURL(url);
        resolve(Number.isFinite(val) && val > 0 ? Math.round(val * 10) / 10 : fallbackDuration);
      };
      const timer = setTimeout(() => done(fallbackDuration), 6000);
      audio.onloadedmetadata = () => {
        clearTimeout(timer);
        done(audio.duration);
      };
      audio.onerror = () => {
        clearTimeout(timer);
        done(fallbackDuration);
      };
      audio.src = url;
    } catch {
      resolve(fallbackDuration);
    }
  });
}

function extractAudioUrlFromOutput(item: unknown): { url: string; fileName: string; mimeType: string } | null {
  if (!item || typeof item !== 'object') return null;
  const fileObj = item as GradioFileLike;
  let url = typeof fileObj.url === 'string' ? fileObj.url.trim() : '';
  if (!url && typeof fileObj.path === 'string' && fileObj.path.trim()) {
    const cleanPath = fileObj.path.trim();
    url = `${ACE_STEP_SPACE_HOST}/gradio_api/file=${encodeURIComponent(cleanPath)}`;
  }
  if (!url) return null;
  if (url.startsWith('/')) {
    url = `${ACE_STEP_SPACE_HOST}${url}`;
  }
  const rawName = (fileObj.orig_name || fileObj.path || 'ai_song.mp3').split('/').pop() || 'ai_song.mp3';
  const ext = rawName.toLowerCase().endsWith('.flac')
    ? 'flac'
    : rawName.toLowerCase().endsWith('.wav')
      ? 'wav'
      : 'mp3';
  const mimeType =
    fileObj.mime_type && fileObj.mime_type.startsWith('audio/')
      ? fileObj.mime_type
      : ext === 'flac'
        ? 'audio/flac'
        : ext === 'wav'
          ? 'audio/wav'
          : 'audio/mpeg';
  return {
    url,
    fileName: rawName.includes('.') ? rawName : `${rawName}.${ext}`,
    mimeType,
  };
}

function friendlyGradioError(raw: string): string {
  const msg = (raw || '').trim();
  const lower = msg.toLowerCase();
  if (lower.includes('zerogpu') || lower.includes('quota') || lower.includes('exceeded')) {
    return 'The free Hugging Face Space daily GPU limit was reached. Wait a bit and retry, or add a free Hugging Face token under Advanced Options.';
  }
  if (lower.includes('queue') && lower.includes('full')) {
    return 'The free Hugging Face Space queue is full right now. Please try again in a minute.';
  }
  if (lower.includes('429') || lower.includes('rate limit')) {
    return 'Too many requests to the free Hugging Face Space. Please wait a minute and try again.';
  }
  if (lower.includes('failed to fetch') || lower.includes('networkerror')) {
    return 'Could not reach the Hugging Face Space right now. It may be sleeping or restarting—try again in a moment.';
  }
  if (lower.includes('401') || lower.includes('invalid') && lower.includes('token')) {
    return 'Your Hugging Face token was rejected. Clear it or enter a valid token under Advanced Options.';
  }
  return msg ? msg.slice(0, 260) : 'Generation failed on the Hugging Face Space. Please try again.';
}

export async function generateMusicWithAceStep(
  input: GenerateAiMusicInput
): Promise<GeneratedAiMusicResult> {
  const prompt = input.prompt.trim();
  const lyrics = input.instrumental ? '[Instrumental]' : input.lyrics.trim();
  if (!prompt) {
    throw new Error('Please describe the style or genre of your song.');
  }

  const duration = Math.max(15, Math.min(240, Math.round(input.durationSeconds || 90)));
  const bpm = Math.max(0, Math.min(300, Math.round(input.bpm || 0)));
  const seedRaw = (input.seed || '').trim();
  const useRandomSeed = !seedRaw || seedRaw === '-1';
  const vocalLang = input.instrumental ? 'unknown' : input.vocalLanguage || 'sv';

  // Exact 49-argument payload verified against ACE-Music/Ace-Step-v1.5 /gradio_api/info (Gradio 6.2.0)
  const payloadArgs: unknown[] = [
    input.modelId, // 0: selected_model
    'custom', // 1: generation_mode
    '', // 2: simple_query_input
    vocalLang, // 3: simple_vocal_language
    prompt, // 4: Prompt
    lyrics, // 5: Lyrics
    bpm, // 6: BPM (optional, 0 = auto)
    '', // 7: Key Signature (optional)
    '', // 8: Time Signature (optional)
    vocalLang, // 9: Vocal Language
    8, // 10: DiT Inference Steps (turbo default = 8)
    7, // 11: guidance_scale
    useRandomSeed, // 12: Random Seed
    useRandomSeed ? '-1' : seedRaw, // 13: Seed
    null, // 14: Reference Audio (optional)
    duration, // 15: Audio Duration (seconds)
    1, // 16: batch size (1 for faster generation & lower ZeroGPU usage)
    null, // 17: Source Audio
    null, // 18: Audio Codes
    0, // 19: Start (seconds)
    -1, // 20: End (seconds, -1 for end)
    'Fill the audio semantic mask based on the given conditions:', // 21: instruction
    1, // 22: audio_cover_strength
    'text2music', // 23: task_type
    false, // 24: use_adg
    0, // 25: cfg_interval_start
    1, // 26: cfg_interval_end
    3, // 27: shift
    'ode', // 28: infer_method
    '', // 29: custom_timesteps
    'mp3', // 30: audio_format
    0.85, // 31: lm_temperature
    true, // 32: think_checkbox
    2, // 33: lm_cfg_scale
    0, // 34: lm_top_k
    0.9, // 35: lm_top_p
    'NO USER INPUT', // 36: lm_negative_prompt
    true, // 37: use_cot_metas
    true, // 38: use_cot_caption
    true, // 39: use_cot_language
    false, // 40: constrained_decoding_debug (param_41)
    true, // 41: allow_lm_batch (param_42)
    false, // 42: auto_score (param_43)
    false, // 43: auto_lrc (param_44)
    0.5, // 44: score_scale (param_45)
    8, // 45: lm_batch_chunk_size (param_46)
    null, // 46: track_name (param_47)
    [], // 47: complete_track_classes (param_48)
    false, // 48: param_49
  ];

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const token = (input.hfToken || '').trim();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  input.onStatus?.('Connecting to ACE-Step 1.5 on Hugging Face...');

  let callRes: Response;
  try {
    callRes = await fetch(`${ACE_STEP_SPACE_HOST}/gradio_api/call/generation_wrapper`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ data: payloadArgs }),
      signal: input.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Generation cancelled.');
    }
    throw new Error(friendlyGradioError(err instanceof Error ? err.message : String(err)));
  }

  if (!callRes.ok) {
    const errText = await callRes.text().catch(() => '');
    throw new Error(friendlyGradioError(errText || `HTTP ${callRes.status}`));
  }

  const callJson = (await callRes.json().catch(() => null)) as { event_id?: string } | null;
  const eventId = callJson?.event_id;
  if (!eventId) {
    throw new Error('Hugging Face Space did not return a job ID. Try again in a moment.');
  }

  input.onStatus?.('Queued on free Hugging Face GPU. Generating your track...');

  const streamHeaders: Record<string, string> = {};
  if (token) {
    streamHeaders.Authorization = `Bearer ${token}`;
  }

  let streamRes: Response;
  try {
    streamRes = await fetch(`${ACE_STEP_SPACE_HOST}/gradio_api/call/generation_wrapper/${eventId}`, {
      method: 'GET',
      headers: streamHeaders,
      signal: input.signal,
    });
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

      const blocks = buffer.split(/\r?\n\r?\n/);
      buffer = blocks.pop() || '';

      for (const block of blocks) {
        let eventName = 'message';
        const dataLines: string[] = [];
        for (const line of block.split(/\r?\n/)) {
          if (line.startsWith('event:')) {
            eventName = line.slice(6).trim();
          } else if (line.startsWith('data:')) {
            dataLines.push(line.slice(5).trim());
          }
        }
        const dataStr = dataLines.join('\n');

        if (eventName === 'heartbeat') {
          input.onStatus?.('Still composing your song on Hugging Face GPU...');
        } else if (eventName === 'generating') {
          input.onStatus?.('Synthesizing vocals & instrumentation...');
        } else if (eventName === 'error') {
          let parsedErr = dataStr;
          try {
            const j = JSON.parse(dataStr);
            if (typeof j === 'string') parsedErr = j;
            else if (j && typeof j.message === 'string') parsedErr = j.message;
          } catch {
            // Keep raw string
          }
          throw new Error(friendlyGradioError(parsedErr));
        } else if (eventName === 'complete') {
          try {
            const parsed = JSON.parse(dataStr);
            if (Array.isArray(parsed)) {
              completeOutputs = parsed;
            }
          } catch {
            throw new Error('Received an unreadable response from the Hugging Face Space.');
          }
        }
      }
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Generation cancelled.');
    }
    throw err;
  }

  if (!completeOutputs) {
    throw new Error('The Hugging Face Space disconnected before finishing. Please try again.');
  }

  // Output[0] is Generated Music (Sample 1), Output[8] is All Generated Files array
  let audioInfo = extractAudioUrlFromOutput(completeOutputs[0]);
  if (!audioInfo && Array.isArray(completeOutputs[8]) && completeOutputs[8].length > 0) {
    audioInfo = extractAudioUrlFromOutput(completeOutputs[8][0]);
  }
  if (!audioInfo) {
    const statusText = typeof completeOutputs[10] === 'string' ? completeOutputs[10] : '';
    throw new Error(
      friendlyGradioError(statusText || 'No audio file was returned by the Hugging Face Space.')
    );
  }

  input.onStatus?.('Downloading generated MP3...');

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

  const blob =
    rawBlob.type && rawBlob.type.startsWith('audio/')
      ? rawBlob
      : new Blob([rawBlob], { type: audioInfo.mimeType });
  const measuredDuration = await measureAudioBlobDuration(blob, duration);
  const seedUsed =
    typeof completeOutputs[11] === 'string' && completeOutputs[11].trim()
      ? completeOutputs[11].trim().slice(0, 32)
      : useRandomSeed
        ? '-1'
        : seedRaw.slice(0, 32);
  const details =
    typeof completeOutputs[9] === 'string' ? completeOutputs[9].trim() : '';

  return {
    blob,
    fileName: audioInfo.fileName.slice(0, 140),
    mimeType: blob.type || audioInfo.mimeType,
    durationSeconds: measuredDuration,
    seedUsed,
    details,
  };
}
