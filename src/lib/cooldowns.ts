export const RADIO_PLAY_COOLDOWN_MS = 5 * 60 * 1000; // 5 minutes for Radio Channel Plays
export const TRACK_STREAM_COOLDOWN_MS = 60 * 1000; // 1 minute for Song/Track Streams

const PLAY_PREFIX = 'rds_play_cd_';
const STREAM_PREFIX = 'rds_stream_cd_';

function readTimestamp(key: string): number {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return 0;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : 0;
  } catch {
    return 0;
  }
}

function writeTimestamp(key: string, ts: number): void {
  try {
    localStorage.setItem(key, String(ts));
  } catch {
    // Ignore storage quota errors
  }
}

export function getChannelCooldownRemainingMs(channelId: string, nowMs = Date.now()): number {
  const last = readTimestamp(`${PLAY_PREFIX}${channelId}`);
  if (!last) return 0;
  return Math.max(0, RADIO_PLAY_COOLDOWN_MS - (nowMs - last));
}

export function canCountChannelPlay(channelId: string, nowMs = Date.now()): boolean {
  return getChannelCooldownRemainingMs(channelId, nowMs) === 0;
}

export function markChannelPlayed(channelId: string, nowMs = Date.now()): void {
  writeTimestamp(`${PLAY_PREFIX}${channelId}`, nowMs);
}

export function getTrackCooldownRemainingMs(trackId: string, nowMs = Date.now()): number {
  const last = readTimestamp(`${STREAM_PREFIX}${trackId}`);
  if (!last) return 0;
  return Math.max(0, TRACK_STREAM_COOLDOWN_MS - (nowMs - last));
}

export function canCountTrackStream(trackId: string, nowMs = Date.now()): boolean {
  return getTrackCooldownRemainingMs(trackId, nowMs) === 0;
}

export function markTrackStreamed(trackId: string, nowMs = Date.now()): void {
  writeTimestamp(`${STREAM_PREFIX}${trackId}`, nowMs);
}

export function clearAllCooldowns(): void {
  try {
    const toRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && (key.startsWith(PLAY_PREFIX) || key.startsWith(STREAM_PREFIX))) {
        toRemove.push(key);
      }
    }
    for (const key of toRemove) {
      localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage errors
  }
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
