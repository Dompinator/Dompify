export type PlanTier = 'standard' | 'pro';
export type PatternBlock = 'song' | 'talk' | 'ad_break';
export type TrackKind = 'song' | 'talk';
export type TrackVisibility = 'channel_only' | 'public';
export type StorageMode = 'firestore_chunks' | 'local_indexeddb' | 'synth_preset';
export type CoverType = 'emerald_shield' | 'podcast_mic' | 'hex_grid';
export type AdBreakDurationSeconds = 60 | 180 | 300;
export type AdSelectionMode = 'random' | 'selected';

export const AD_BREAK_DURATION_OPTIONS: { value: AdBreakDurationSeconds; label: string }[] = [
  { value: 60, label: '1 minute' },
  { value: 180, label: '3 minutes' },
  { value: 300, label: '5 minutes' },
];

export const MAX_AD_DURATION_SECONDS = 30;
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

export interface UserProfile {
  uid: string;
  username: string;
  displayName: string;
  photoURL?: string;
  planTier: PlanTier;
  channelCount: number;
  activeAdCount?: number;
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
  adsActive?: boolean;
  adBreakSeconds: AdBreakDurationSeconds;
  adSelectionMode?: AdSelectionMode;
  selectedAdIds?: string[];
  activeListeners: number;
  totalPlays: number;
  songCount: number;
  talkCount: number;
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
  ownerUsername: string;
  ownerPhotoURL?: string;
  title: string;
  description: string;
  category: string;
  durationSeconds: number;
  plays: number;
  synthPresetId?: string;
  isStarterDemo?: boolean;
  createdAtMs: number;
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
  isStarterDemo?: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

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
