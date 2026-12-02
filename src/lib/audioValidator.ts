export interface ValidatedAudioFile {
  ok: boolean;
  error?: string;
  normalizedMimeType?: 'audio/mpeg' | 'audio/mp4' | 'audio/x-m4a';
  durationSeconds?: number;
}

const ALLOWED_EXTENSIONS = ['.mp3', '.m4a'];
const ALLOWED_MIME_TYPES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/mp4',
  'audio/x-m4a',
  'audio/aac',
]);

export function validateAudioFileFormat(file: File): ValidatedAudioFile {
  const lowerName = file.name.toLowerCase().trim();
  const lowerType = (file.type || '').toLowerCase().trim();

  if (lowerName.endsWith('.wav') || lowerType.includes('wav') || lowerType.includes('wave')) {
    return {
      ok: false,
      error: 'WAV files (.wav) are not supported. Upload .mp3 or .m4a files only.',
    };
  }

  const hasAllowedExt = ALLOWED_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
  if (!hasAllowedExt) {
    return {
      ok: false,
      error: `Unsupported file "${file.name}". Only .mp3 and .m4a audio files are accepted.`,
    };
  }

  if (lowerType && !ALLOWED_MIME_TYPES.has(lowerType)) {
    return {
      ok: false,
      error: `Unsupported audio MIME type (${file.type}). Only .mp3 and .m4a are accepted.`,
    };
  }

  if (file.size > 65 * 1024 * 1024) {
    return {
      ok: false,
      error: 'File exceeds the 65 MB maximum upload limit.',
    };
  }

  const normalizedMimeType = lowerName.endsWith('.m4a')
    ? (lowerType === 'audio/x-m4a' ? 'audio/x-m4a' : 'audio/mp4')
    : 'audio/mpeg';

  return {
    ok: true,
    normalizedMimeType,
  };
}

async function decodeDurationWithAudioContext(file: File): Promise<number | null> {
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
        return Math.ceil(decoded.duration);
      }
      return null;
    } finally {
      void ctx.close().catch(() => {});
    }
  } catch {
    return null;
  }
}

export function extractAudioDuration(file: File): Promise<number> {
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
        resolve(Math.max(1, Math.ceil(rawSeconds)));
        return;
      }
      const decoded = await decodeDurationWithAudioContext(file);
      resolve(decoded && decoded > 0 ? decoded : 180);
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
