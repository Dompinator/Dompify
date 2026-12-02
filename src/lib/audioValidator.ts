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

  if (file.size > 100 * 1024 * 1024) {
    return {
      ok: false,
      error: 'File exceeds the 100 MB maximum limit.',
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

export function extractAudioDuration(file: File): Promise<number> {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const audio = new Audio();
    audio.preload = 'metadata';

    let settled = false;
    const finish = (seconds: number) => {
      if (settled) return;
      settled = true;
      URL.revokeObjectURL(objectUrl);
      resolve(Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds) : 120);
    };

    audio.onloadedmetadata = () => finish(audio.duration);
    audio.onerror = () => finish(120);
    setTimeout(() => finish(120), 4000);

    audio.src = objectUrl;
  });
}
