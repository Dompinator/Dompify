import type { AudioTrack, PatternBlock, UniversalSyncState, UnrolledSlot } from '../types/rds';

// Universal fixed epoch so every listener worldwide computes identical 24/7 broadcast timestamps
export const RDS_UNIVERSAL_EPOCH_MS = 1735689600000; // 2025-01-01T00:00:00.000Z

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickRandomTrack(
  pool: AudioTrack[],
  lastTrackId: string | null,
  rand: () => number
): AudioTrack {
  if (pool.length === 1) return pool[0];
  let idx = Math.floor(rand() * pool.length);
  if (pool[idx].id === lastTrackId) {
    idx = (idx + 1 + Math.floor(rand() * (pool.length - 1))) % pool.length;
  }
  return pool[idx];
}

export function buildUnrolledSchedule(
  songs: AudioTrack[],
  talks: AudioTrack[],
  layoutPattern: PatternBlock[],
  channelSeedKey: string | number = 'rds',
  adsActive = true
): { slots: UnrolledSlot[]; cycleDurationSeconds: number } {
  const pattern: PatternBlock[] =
    layoutPattern.length > 0 ? layoutPattern : ['song', 'talk', 'song', 'ad_break'];

  // Sort deterministically by track ID so every client worldwide builds the identical schedule
  const sortedSongs = [...songs].sort((a, b) => a.id.localeCompare(b.id));
  const sortedTalks = [...talks].sort((a, b) => a.id.localeCompare(b.id));

  const hasSongs = sortedSongs.length > 0;
  const hasTalks = sortedTalks.length > 0;

  if (!hasSongs && !hasTalks) {
    return { slots: [], cycleDurationSeconds: 0 };
  }

  const seedStr = `${String(channelSeedKey)}|${sortedSongs.map((s) => s.id).join(',')}|${sortedTalks
    .map((t) => t.id)
    .join(',')}|${pattern.join(',')}`;
  const rand = mulberry32(hashString(seedStr));

  // Unroll 32 pattern passes with deterministic random selection so every listener stays 100% synced
  const totalPasses = 32;
  const slots: UnrolledSlot[] = [];
  let timeCursor = 0;
  let pendingAdSkip = false;
  let lastSongId: string | null = null;
  let lastTalkId: string | null = null;

  for (let pass = 0; pass < totalPasses; pass++) {
    for (let pIdx = 0; pIdx < pattern.length; pIdx++) {
      const block = pattern[pIdx];

      if (block === 'ad_break') {
        if (adsActive) {
          // Currently AD BREAK skips immediately to the next block when active
          pendingAdSkip = true;
        }
        continue;
      }

      if (block === 'song') {
        if (!hasSongs) continue;
        const track = pickRandomTrack(sortedSongs, lastSongId, rand);
        lastSongId = track.id;
        const dur = Math.max(15, Math.round(track.durationSeconds || 120));
        slots.push({
          slotIndex: slots.length,
          patternIndex: pIdx,
          kind: 'song',
          track,
          startSec: timeCursor,
          durationSec: dur,
          skippedAdBefore: pendingAdSkip,
        });
        pendingAdSkip = false;
        timeCursor += dur;
      } else if (block === 'talk') {
        if (!hasTalks) continue;
        const track = pickRandomTrack(sortedTalks, lastTalkId, rand);
        lastTalkId = track.id;
        const dur = Math.max(15, Math.round(track.durationSeconds || 90));
        slots.push({
          slotIndex: slots.length,
          patternIndex: pIdx,
          kind: 'talk',
          track,
          startSec: timeCursor,
          durationSec: dur,
          skippedAdBefore: pendingAdSkip,
        });
        pendingAdSkip = false;
        timeCursor += dur;
      }
    }
  }

  // Fallback if layoutPattern only contained talk (with no talk tracks) or only song (with no songs)
  if (slots.length === 0) {
    const fallbackTracks = hasSongs ? sortedSongs : sortedTalks;
    const fallbackKind: 'song' | 'talk' = hasSongs ? 'song' : 'talk';
    for (let i = 0; i < fallbackTracks.length; i++) {
      const track = fallbackTracks[i];
      const dur = Math.max(15, Math.round(track.durationSeconds || 120));
      slots.push({
        slotIndex: i,
        patternIndex: 0,
        kind: fallbackKind,
        track,
        startSec: timeCursor,
        durationSec: dur,
        skippedAdBefore: false,
      });
      timeCursor += dur;
    }
  }

  if (pendingAdSkip && slots.length > 0) {
    slots[0] = { ...slots[0], skippedAdBefore: true };
  }

  return {
    slots,
    cycleDurationSeconds: timeCursor,
  };
}

export function computeUniversalSyncState(
  songs: AudioTrack[],
  talks: AudioTrack[],
  layoutPattern: PatternBlock[],
  nowMs = Date.now(),
  channelSeedKey: string | number = 0,
  adsActive = true
): UniversalSyncState {
  const { slots, cycleDurationSeconds } = buildUnrolledSchedule(
    songs,
    talks,
    layoutPattern,
    channelSeedKey,
    adsActive
  );

  if (slots.length === 0 || cycleDurationSeconds <= 0) {
    return {
      isEmpty: true,
      currentSlot: null,
      nextSlot: null,
      offsetSeconds: 0,
      durationSeconds: 0,
      remainingSeconds: 0,
      cycleDurationSeconds: 0,
      upcomingSlots: [],
      skippedAdBeforeCurrent: false,
    };
  }

  const offsetModMs =
    typeof channelSeedKey === 'string'
      ? hashString(channelSeedKey) % 86_400_000
      : channelSeedKey % 86_400_000;
  const anchorMs = RDS_UNIVERSAL_EPOCH_MS + offsetModMs;
  const elapsedSec = Math.max(0, (nowMs - anchorMs) / 1000);
  const posInCycle = elapsedSec % cycleDurationSeconds;

  let currentIndex = 0;
  for (let i = 0; i < slots.length; i++) {
    const s = slots[i];
    if (posInCycle >= s.startSec && posInCycle < s.startSec + s.durationSec) {
      currentIndex = i;
      break;
    }
  }

  const currentSlot = slots[currentIndex];
  const nextSlot = slots[(currentIndex + 1) % slots.length];
  const offsetSeconds = Math.max(0, posInCycle - currentSlot.startSec);
  const remainingSeconds = Math.max(0, currentSlot.durationSec - offsetSeconds);

  const upcomingSlots: UnrolledSlot[] = [];
  const count = Math.min(4, slots.length);
  for (let i = 1; i <= count; i++) {
    upcomingSlots.push(slots[(currentIndex + i) % slots.length]);
  }

  return {
    isEmpty: false,
    currentSlot,
    nextSlot,
    offsetSeconds,
    durationSeconds: currentSlot.durationSec,
    remainingSeconds,
    cycleDurationSeconds,
    upcomingSlots,
    skippedAdBeforeCurrent: currentSlot.skippedAdBefore,
  };
}
