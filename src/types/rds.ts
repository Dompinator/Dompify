export type PlanTier = 'standard' | 'pro';
export type PatternBlock = 'song' | 'talk' | 'ad_break';
export type TrackKind = 'song' | 'talk';
export type TrackVisibility = 'channel_only' | 'public';
export type StorageMode = 'firestore_chunks' | 'local_indexeddb' | 'synth_preset';
export type CoverType = 'emerald_shield' | 'podcast_mic' | 'hex_grid';
export type AdBreakDurationSeconds = 60 | 180 | 300;
export type AdSelectionMode = 'random' | 'selected';
export type SongSourceMode = 'playlist' | 'trending';

export const AD_BREAK_DURATION_OPTIONS: { value: AdBreakDurationSeconds; label: string }[] = [
  { value: 60, label: '1 minute' },
  { value: 180, label: '3 minutes' },
  { value: 300, label: '5 minutes' },
];

export const MAX_AD_DURATION_SECONDS = 30;
export const MAX_INTRO_DURATION_SECONDS = 30;
export const MAX_WAV_DURATION_SECONDS = 20;
export const MIN_SONG_DURATION_SECONDS = 60;

export const RADIO_GENRES = ['All', 'Electronic', 'Pop', 'Rock', 'Hardstyle', 'Dubstep'] as const;
export type RadioGenre = (typeof RADIO_GENRES)[number];
export const GENRE_FILTER_OPTIONS = RADIO_GENRES;

export function normalizeRadioGenre(value: string | undefined | null): RadioGenre {
  const trimmed = (value || '').trim().toLowerCase();
  const matched = RADIO_GENRES.find((g) => g.toLowerCase() === trimmed);
  return matched || 'Electronic';
}

export function normalizeAdBreakSeconds(value: unknown): AdBreakDurationSeconds {
  const num = Number(value);
  if (num === 180) return 180;
  if (num === 300) return 300;
  return 60;
}

export function normalizeSongSourceMode(value: unknown): SongSourceMode {
  return value === 'trending' ? 'trending' : 'playlist';
}

export function getUtcDateKey(ms = Date.now()): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function getTrackLast7DaysStreams(track: AudioTrack, nowMs = Date.now()): number {
  const map = track.recentStreamsByDay;
  if (!map || typeof map !== 'object') return 0;
  let total = 0;
  for (let d = 0; d < 7; d++) {
    const key = getUtcDateKey(nowMs - d * 86_400_000);
    const val = Number(map[key] || 0);
    if (Number.isFinite(val) && val > 0) {
      total += val;
    }
  }
  return total;
}

export function pruneRecentStreamsMap(
  existing: Record<string, number> | undefined,
  nowMs = Date.now()
): Record<string, number> {
  const allowedKeys = new Set<string>();
  for (let d = 0; d < 14; d++) {
    allowedKeys.add(getUtcDateKey(nowMs - d * 86_400_000));
  }
  const next: Record<string, number> = {};
  if (existing && typeof existing === 'object') {
    for (const [k, v] of Object.entries(existing)) {
      if (allowedKeys.has(k) && typeof v === 'number' && Number.isFinite(v) && v > 0) {
        next[k] = Math.floor(v);
      }
    }
  }
  return next;
}

export function getTrendingTopNSongs(
  publicSongs: AudioTrack[],
  limit = 30,
  nowMs = Date.now()
): AudioTrack[] {
  return publicSongs
    .filter((t) => t.kind === 'song' && t.visibility === 'public')
    .map((track) => ({
      track,
      streams7d: getTrackLast7DaysStreams(track, nowMs),
    }))
    .sort((a, b) => {
      if (b.streams7d !== a.streams7d) return b.streams7d - a.streams7d;
      if (b.track.playCount !== a.track.playCount) return b.track.playCount - a.track.playCount;
      if (b.track.createdAtMs !== a.track.createdAtMs) {
        return b.track.createdAtMs - a.track.createdAtMs;
      }
      return a.track.id.localeCompare(b.track.id);
    })
    .slice(0, limit)
    .map((entry) => entry.track);
}

export function getTrendingTop30Songs(
  publicSongs: AudioTrack[],
  nowMs = Date.now()
): AudioTrack[] {
  return getTrendingTopNSongs(publicSongs, 30, nowMs);
}

export function getPodcastLast7DaysPlays(podcast: Podcast, nowMs = Date.now()): number {
  const map = podcast.recentPlaysByDay;
  if (!map || typeof map !== 'object') return 0;
  let total = 0;
  for (let d = 0; d < 7; d++) {
    const key = getUtcDateKey(nowMs - d * 86_400_000);
    const val = Number(map[key] || 0);
    if (Number.isFinite(val) && val > 0) {
      total += val;
    }
  }
  return total;
}

export function getTrendingTopNPodcasts(
  podcasts: Podcast[],
  limit = 50,
  nowMs = Date.now()
): Podcast[] {
  return [...podcasts]
    .map((podcast) => ({
      podcast,
      plays7d: getPodcastLast7DaysPlays(podcast, nowMs),
    }))
    .sort((a, b) => {
      if (b.plays7d !== a.plays7d) return b.plays7d - a.plays7d;
      if (b.podcast.totalPlays !== a.podcast.totalPlays) {
        return b.podcast.totalPlays - a.podcast.totalPlays;
      }
      if (b.podcast.episodeCount !== a.podcast.episodeCount) {
        return b.podcast.episodeCount - a.podcast.episodeCount;
      }
      if (b.podcast.createdAtMs !== a.podcast.createdAtMs) {
        return b.podcast.createdAtMs - a.podcast.createdAtMs;
      }
      return a.podcast.id.localeCompare(b.podcast.id);
    })
    .slice(0, limit)
    .map((entry) => entry.podcast);
}

export const PODCAST_CATEGORIES = [
  'Talk & Culture',
  'Music & Production',
  'Tech & Audio',
  'Comedy',
  'News & Commentary',
  'Stories',
] as const;

export interface UserProfile {
  uid: string;
  username: string;
  displayName: string;
  photoURL?: string;
  planTier: PlanTier;
  channelCount: number;
  activeAdCount?: number;
  podcastCount?: number;
  totalPlays: number;
  totalStreams: number;
  isBanned?: boolean;
  banMessage?: string;
  banExpiresAtMs?: number; // 0 = Infinite ban until unbanned
  isStarterDemo?: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface UserWarning {
  id: string;
  userId: string;
  message: string;
  issuedBy: string;
  dismissed: boolean;
  createdAtMs: number;
  dismissedAtMs?: number;
}

export interface RadioChannel {
  id: string;
  ownerId: string;
  ownerName: string;
  name: string;
  tagline: string;
  genre: string;
  frequency: string;
  coverType: CoverType;
  coverImageURL?: string;
  isPublic: boolean;
  layoutPattern: PatternBlock[];
  songSourceMode?: SongSourceMode;
  adsActive?: boolean;
  adBreakSeconds: AdBreakDurationSeconds;
  adSelectionMode?: AdSelectionMode;
  selectedAdIds?: string[];
  activeListeners: number;
  totalPlays: number;
  followerCount?: number;
  songCount: number;
  talkCount: number;
  introEnabled?: boolean;
  introId?: string;
  introTitle?: string;
  introFileName?: string;
  introMimeType?: string;
  introDurationSeconds?: number;
  introChunkCount?: number;
  isStarterDemo?: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface AudioAd {
  id: string;
  ownerId: string;
  ownerName: string;
  title: string;
  sponsorName: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  durationSeconds: number;
  isActive: boolean;
  storageMode: 'firestore_chunks' | 'local_indexeddb';
  chunkCount: number;
  coverImageURL?: string;
  playCount: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface Podcast {
  id: string;
  ownerId: string;
  ownerName: string;
  ownerPhotoURL?: string;
  title: string;
  description: string;
  category: string;
  coverImageURL?: string;
  episodeCount: number;
  totalPlays: number;
  recentPlaysByDay?: Record<string, number>;
  isStarterDemo?: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface PodcastEpisode {
  id: string;
  podcastId: string;
  ownerId: string;
  ownerName: string;
  title: string;
  description: string;
  episodeNumber: number;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  durationSeconds: number;
  storageMode: StorageMode;
  chunkCount: number;
  synthPresetId?: string;
  playCount: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface LiveChatMessage {
  id: string;
  channelId: string;
  channelIsPublic: boolean;
  senderId: string;
  senderName: string;
  senderPhotoURL?: string;
  text: string;
  createdAtMs: number;
}

export const MIN_ALBUM_SONGS = 4;

export type CreatorBadgeTier = 'bronze' | 'silver' | 'gold' | 'diamond' | 'platinum' | 'ruby';

export interface CreatorMilestoneBadge {
  tier: CreatorBadgeTier;
  label: string;
  threshold: number;
}

export const CREATOR_MILESTONE_BADGES: readonly CreatorMilestoneBadge[] = [
  { tier: 'bronze', label: 'Bronze', threshold: 100 },
  { tier: 'silver', label: 'Silver', threshold: 500 },
  { tier: 'gold', label: 'Gold', threshold: 1000 },
  { tier: 'diamond', label: 'Diamond', threshold: 1500 },
  { tier: 'platinum', label: 'Platinum', threshold: 2000 },
  { tier: 'ruby', label: 'Ruby', threshold: 2500 },
] as const;

export function getCreatorMilestoneBadge(totalStreams: number): CreatorMilestoneBadge | null {
  const streams = Number(totalStreams || 0);
  let achieved: CreatorMilestoneBadge | null = null;
  for (const badge of CREATOR_MILESTONE_BADGES) {
    if (streams >= badge.threshold) {
      achieved = badge;
    }
  }
  return achieved;
}

export function getNextCreatorMilestoneBadge(totalStreams: number): CreatorMilestoneBadge | null {
  const streams = Number(totalStreams || 0);
  return CREATOR_MILESTONE_BADGES.find((badge) => streams < badge.threshold) || null;
}

export interface Album {
  id: string;
  ownerId: string;
  ownerName: string;
  title: string;
  coverImageURL?: string;
  trackIds: string[];
  isPublic: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface AudioTrack {
  id: string;
  ownerId: string;
  ownerName: string;
  channelId: string;
  channelName: string;
  channelIsPublic: boolean;
  kind: TrackKind;
  title: string;
  artistOrHost: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  durationSeconds: number;
  visibility: TrackVisibility;
  storageMode: StorageMode;
  chunkCount: number;
  synthPresetId?: string;
  coverImageURL?: string;
  playCount: number;
  likeCount?: number;
  dislikeCount?: number;
  lyrics?: string;
  recentStreamsByDay?: Record<string, number>;
  isStarterDemo?: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export const MAX_TRACK_LYRICS_LENGTH = 20000;

export interface PlaylistItem {
  id: string;
  channelId: string;
  ownerId: string;
  channelIsPublic: boolean;
  trackId: string;
  kind: TrackKind;
  orderIndex: number;
  isActive?: boolean;
  addedAtMs: number;
}

export interface ChannelListener {
  listenerId: string;
  channelId: string;
  ownerId: string;
  channelIsPublic: boolean;
  displayName: string;
  lastSeenAtMs: number;
}

export interface UnrolledSlot {
  slotIndex: number;
  patternIndex: number;
  kind: 'song' | 'talk' | 'ad';
  track: AudioTrack;
  ad?: AudioAd;
  startSec: number;
  durationSec: number;
  skippedAdBefore: boolean;
}

export interface UniversalSyncState {
  isEmpty: boolean;
  currentSlot: UnrolledSlot | null;
  nextSlot: UnrolledSlot | null;
  offsetSeconds: number;
  durationSeconds: number;
  remainingSeconds: number;
  cycleDurationSeconds: number;
  upcomingSlots: UnrolledSlot[];
  skippedAdBeforeCurrent: boolean;
}

export type SongRequestStatus = 'pending' | 'playing' | 'completed' | 'rejected';

export interface ChannelSongRequest {
  id: string;
  channelId: string;
  channelIsPublic: boolean;
  ownerId: string;
  requesterId: string;
  requesterName: string;
  requesterPhotoURL?: string;
  trackId: string;
  trackTitle: string;
  trackArtist: string;
  trackDurationSeconds: number;
  trackCoverURL?: string;
  afterSlotIndex: number;
  status: SongRequestStatus;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface SongRequestVote {
  id: string;
  channelId: string;
  channelIsPublic: boolean;
  ownerId: string;
  requestId: string;
  voterId: string;
  vote: 'up' | 'down';
  updatedAtMs: number;
}

export interface TopFanRecord {
  fanId: string;
  creatorId: string;
  fanUsername: string;
  fanPhotoURL?: string;
  listenCount: number;
  songStreams: number;
  radioPlays: number;
  podcastPlays: number;
  lastListenedAtMs: number;
}

export interface WrappedArtistEntry {
  name: string;
  plays: number;
  seconds: number;
}

export interface WrappedTrackEntry {
  id: string;
  title: string;
  artist: string;
  plays: number;
  seconds: number;
}

export interface WrappedChannelEntry {
  id: string;
  name: string;
  genre: string;
  plays: number;
  seconds: number;
}

export interface WrappedPodcastEntry {
  id: string;
  title: string;
  ownerName: string;
  category: string;
  plays: number;
  seconds: number;
}

export interface UserWrappedStats {
  userId: string;
  totalListens: number;
  totalSecondsListened: number;
  songPlaysCount: number;
  radioTuneInsCount: number;
  podcastPlaysCount: number;
  artistsMap: Record<string, WrappedArtistEntry>;
  tracksMap: Record<string, WrappedTrackEntry>;
  channelsMap: Record<string, WrappedChannelEntry>;
  podcastsMap: Record<string, WrappedPodcastEntry>;
  genresMap: Record<string, number>;
  updatedAtMs: number;
}

export function createEmptyWrappedStats(userId = 'guest'): UserWrappedStats {
  return {
    userId,
    totalListens: 0,
    totalSecondsListened: 0,
    songPlaysCount: 0,
    radioTuneInsCount: 0,
    podcastPlaysCount: 0,
    artistsMap: {},
    tracksMap: {},
    channelsMap: {},
    podcastsMap: {},
    genresMap: {},
    updatedAtMs: Date.now(),
  };
}

export interface ChannelLiveBroadcastState {
  channelId: string;
  channelIsPublic: boolean;
  ownerId: string;
  sessionId: string;
  isLive: boolean;
  startedAtMs: number;
  updatedAtMs: number;
}

export interface LiveBroadcastChunk {
  id: string;
  channelId: string;
  channelIsPublic: boolean;
  ownerId: string;
  sessionId: string;
  seq: number;
  sampleRate: number;
  dataBase64: string;
  createdAtMs: number;
}

export interface UserTasteProfile {
  userId: string;
  vectorHashes: Record<string, number>;
  hasData: boolean;
  updatedAtMs: number;
}

export type SongReactionValue = 'like' | 'dislike';

export interface SongReactionRecord {
  trackId: string;
  userId: string;
  reaction: SongReactionValue;
  updatedAtMs: number;
}

export type ListenProgressItemType = 'song' | 'podcast_episode';

export interface ListenProgressRecord {
  itemId: string;
  userId: string;
  itemType: ListenProgressItemType;
  title: string;
  subtitle?: string;
  podcastId?: string;
  episodeNumber?: number;
  coverImageURL?: string;
  positionSeconds: number;
  durationSeconds: number;
  updatedAtMs: number;
}

export interface UserPlaylist {
  id: string;
  ownerId: string;
  ownerName: string;
  title: string;
  description?: string;
  coverImageURL?: string;
  trackIds: string[];
  isPublic: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export const AI_SONG_EXPIRY_MS = 24 * 60 * 60 * 1000; // 1 day unless user clicks KEEP

export interface AiGeneratedSong {
  id: string;
  userId: string;
  title: string;
  prompt: string;
  lyrics: string;
  vocalLanguage: string;
  modelId: string;
  durationSeconds: number;
  bpm: number;
  seed: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  storageMode: 'firestore_chunks' | 'local_indexeddb';
  chunkCount: number;
  isKept: boolean;
  expiresAtMs: number;
  publishedTrackId?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

