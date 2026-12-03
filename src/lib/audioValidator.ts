export type AudioUploadRole = 'song' | 'talk' | 'ad' | 'podcast' | 'intro';

export interface ValidatedAudioFile {
  ok: boolean;
  error?: string;
  normalizedMimeType?: 'audio/mpeg' | 'audio/mp4' | 'audio/x-m4a' | 'audio/wav';
  isWav?: boolean;
  durationSeconds?: number;
}

const ALLOWED_EXTENSIONS = ['.mp3', '.m4a', '.wav'];
const ALLOWED_MIME_TYPES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/mp4',
  'audio/x-m4a',
  'audio/aac',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/vnd.wave',
]);

export function isWavFile(file: File): boolean {
  const lowerName = file.name.toLowerCase().trim();
  const lowerType = (file.type || '').toLowerCase().trim();
  return (
    lowerName.endsWith('.wav') ||
    lowerType === 'audio/wav' ||
    lowerType === 'audio/x-wav' ||
    lowerType === 'audio/wave' ||
    lowerType === 'audio/vnd.wave'
  );
}

export function validateAudioFileFormat(
  file: File,
  role: AudioUploadRole = 'talk'
): ValidatedAudioFile {
  const lowerName = file.name.toLowerCase().trim();
  const lowerType = (file.type || '').toLowerCase().trim();
  const wav = isWavFile(file);

  const hasAllowedExt = ALLOWED_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
  if (!hasAllowedExt) {
    return {
      ok: false,
      error: `Unsupported file "${file.name}". Only .mp3, .m4a, and .wav (under 20s) are accepted.`,
    };
  }

  if (lowerType && !ALLOWED_MIME_TYPES.has(lowerType)) {
    return {
      ok: false,
      error: `Unsupported audio MIME type (${file.type}). Only .mp3, .m4a, and .wav (under 20s) are accepted.`,
    };
  }

  if (wav && role === 'song') {
    return {
      ok: false,
      error:
        'Songs must be over 1 minute long, and .wav files are only supported for audio under 20 seconds. Upload an .mp3 or .m4a file for songs.',
    };
  }

  const maxBytes = role === 'ad' || role === 'intro' ? 20 * 1024 * 1024 : 65 * 1024 * 1024;
  if (file.size > maxBytes) {
    return {
      ok: false,
      error:
        role === 'ad'
          ? 'AD audio file exceeds the 20 MB maximum upload limit.'
          : role === 'intro'
          ? 'Radio Intro audio file exceeds the 20 MB maximum upload limit.'
          : 'File exceeds the 65 MB maximum upload limit.',
    };
  }

  const normalizedMimeType: ValidatedAudioFile['normalizedMimeType'] = wav
    ? 'audio/wav'
    : lowerName.endsWith('.m4a')
    ? lowerType === 'audio/x-m4a'
      ? 'audio/x-m4a'
      : 'audio/mp4'
    : 'audio/mpeg';

  return {
    ok: true,
    normalizedMimeType,
    isWav: wav,
  };
}

async function decodeRawDurationWithAudioContext(file: File): Promise<number | null> {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    const ctx = new AudioCtx();
    try {
      const buffer = await file.arrayBuffer();
      const decoded = await ctx.decodeAudioData(buffer.slice(0));
      if (Number.isFinite(decoded.duration) && decoded.duration > 0) {
        return decoded.duration;
      }
      return null;
    } finally {
      void ctx.close().catch(() => {});
    }
  } catch {
    return null;
  }
}

export function extractRawAudioDuration(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const audio = new Audio();
    audio.preload = 'metadata';

    let settled = false;
    const finish = async (rawSeconds: number | null) => {
      if (settled) return;
      settled = true;
      URL.revokeObjectURL(objectUrl);
      if (rawSeconds !== null && Number.isFinite(rawSeconds) && rawSeconds > 0) {
        resolve(rawSeconds);
        return;
      }
      const decoded = await decodeRawDurationWithAudioContext(file);
      resolve(decoded && decoded > 0 ? decoded : null);
    };

    audio.onloadedmetadata = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        void finish(audio.duration);
      }
    };
    audio.ondurationchange = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        void finish(audio.duration);
      }
    };
    audio.onerror = () => void finish(null);
    setTimeout(() => void finish(null), 12000);

    audio.src = objectUrl;
  });
}

export async function extractAudioDuration(file: File): Promise<number> {
  const raw = await extractRawAudioDuration(file);
  return raw && raw > 0 ? Math.max(1, Math.ceil(raw)) : 180;
}

export async function validateAudioUploadForRole(
  file: File,
  role: AudioUploadRole
): Promise<{
  normalizedMimeType: 'audio/mpeg' | 'audio/mp4' | 'audio/x-m4a' | 'audio/wav';
  durationSeconds: number;
  isWav: boolean;
}> {
  const format = validateAudioFileFormat(file, role);
  if (!format.ok || !format.normalizedMimeType) {
    throw new Error(format.error || 'Unsupported audio file.');
  }

  const rawSeconds = await extractRawAudioDuration(file);
  if (rawSeconds === null || !Number.isFinite(rawSeconds) || rawSeconds <= 0) {
    throw new Error(
      role === 'song'
        ? 'Unable to verify song duration. Please use a valid .mp3 or .m4a file over 1 minute.'
        : 'Unable to verify audio duration. Please choose a valid .mp3, .m4a, or .wav (<20s) file.'
    );
  }

  const wav = Boolean(format.isWav);

  if (wav && rawSeconds >= 20) {
    throw new Error(
      `WAV (.wav) files are ONLY supported for audio under 20 seconds (this file is ${rawSeconds.toFixed(
        1
      )}s). Use .mp3 or .m4a for longer audio.`
    );
  }

  if (role === 'song' && rawSeconds <= 60) {
    throw new Error(
      `Songs must be over 1 minute (over 60 seconds). This audio is ${Math.floor(rawSeconds)}s.`
    );
  }

  if (role === 'ad' && !wav && rawSeconds > 30.4) {
    throw new Error(
      `ADS cannot exceed 30 seconds (this file is ${Math.ceil(rawSeconds)}s).`
    );
  }

  if (role === 'intro' && !wav && rawSeconds > 30.4) {
    throw new Error(
      `Radio Intro cannot exceed 30 seconds (this file is ${Math.ceil(rawSeconds)}s).`
    );
  }

  if (role === 'podcast' && !wav && rawSeconds > 7200) {
    throw new Error('Podcast episodes cannot exceed 2 hours.');
  }

  let durationSeconds: number;
  if (wav) {
    durationSeconds = Math.min(19.99, Math.max(0.5, Number(rawSeconds.toFixed(2))));
  } else if (role === 'ad' || role === 'intro') {
    durationSeconds = Math.min(30, Math.max(1, Math.round(rawSeconds)));
  } else {
    durationSeconds = Math.max(1, Math.ceil(rawSeconds));
  }

  return {
    normalizedMimeType: format.normalizedMimeType,
    durationSeconds,
    isWav: wav,
  };
}
