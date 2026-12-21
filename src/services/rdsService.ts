import {
  createUserWithEmailAndPassword,
  deleteUser,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentReference,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../lib/firebase';
import { validateAudioUploadForRole } from '../lib/audioValidator';
import {
  base64ChunksToBlob,
  deleteLocalAudioBlob,
  fileToBase64Chunks,
  getLocalAudioBlob,
  MAX_FIRESTORE_AUDIO_BYTES,
  MAX_FIRESTORE_CHUNKS,
  saveAudioBlobLocally,
} from '../lib/indexedDbAudio';
import {
  canCountChannelPlay,
  canCountTrackStream,
  clearAllCooldowns,
  getChannelCooldownRemainingMs,
  getTrackCooldownRemainingMs,
  markChannelPlayed,
  markTrackStreamed,
} from '../lib/cooldowns';
import { STARTER_CHANNELS } from '../lib/seedData';
import {
  AI_SONG_EXPIRY_MS,
  createEmptyWrappedStats,
  getUtcDateKey,
  MIN_ALBUM_SONGS,
  normalizeAdBreakSeconds,
  normalizeRadioGenre,
  normalizeSongSourceMode,
  pruneRecentStreamsMap,
  type AdBreakDurationSeconds,
  type AdSelectionMode,
  type AiGeneratedSong,
  type Album,
  type AudioAd,
  type AudioTrack,
  type ChannelListener,
  type ChannelLiveBroadcastState,
  type ChannelSongRequest,
  type CoverType,
  type LiveBroadcastChunk,
  type LiveChatMessage,
  type ListenProgressItemType,
  type ListenProgressRecord,
  type PatternBlock,
  type PlanTier,
  type PlaylistItem,
  type Podcast,
  type PodcastEpisode,
  type RadioChannel,
  type SongReactionRecord,
  type SongReactionValue,
  type SongRequestStatus,
  type SongRequestVote,
  type SongSourceMode,
  type TopFanRecord,
  type TrackKind,
  type TrackVisibility,
  type UserPlaylist,
  type UserProfile,
  type UserTasteProfile,
  type UserWarning,
  type UserWrappedStats,
  type WrappedArtistEntry,
  type WrappedChannelEntry,
  type WrappedPodcastEntry,
  type WrappedTrackEntry,
} from '../types/rds';

function tsToMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`;
}

function sanitizeUsername(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);
  return cleaned.length >= 2 ? cleaned : `rds_${Math.random().toString(36).slice(2, 6)}`;
}

export function normalizeFrequencyKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 32);
}

async function assertFrequencyAvailable(
  frequency: string,
  excludeChannelId?: string
): Promise<string> {
  const freqKey = normalizeFrequencyKey(frequency);
  if (freqKey.length < 2) {
    throw new Error('Enter a valid FM frequency (e.g. 101.7 FM).');
  }
  const starterCollision = STARTER_CHANNELS.find(
    (sc) => sc.id !== excludeChannelId && normalizeFrequencyKey(sc.frequency) === freqKey
  );
  if (starterCollision) {
    throw new Error(
      `Frequency "${frequency.trim()}" is already taken by "${starterCollision.name}".`
    );
  }
  const existingFreq = await getDoc(doc(db, 'frequencies', freqKey));
  if (existingFreq.exists() && existingFreq.data().channelId !== excludeChannelId) {
    throw new Error(`Frequency "${frequency.trim()}" is already taken by another radio.`);
  }
  return freqKey;
}

export function isDompinatorAccount(
  profile: UserProfile | null,
  user: User | null
): boolean {
  if (profile?.username?.toLowerCase() === 'dompinator') return true;
  if (user?.email?.toLowerCase() === 'codompic@gmail.com' && user.emailVerified) return true;
  return false;
}

function mapUserDoc(uid: string, d: Record<string, unknown>): UserProfile {
  const fallbackName = String(d.displayName || 'Dompify Broadcaster');
  return {
    uid: String(d.uid || uid),
    username: String(d.username || sanitizeUsername(fallbackName)),
    displayName: fallbackName,
    photoURL: d.photoURL ? String(d.photoURL) : undefined,
    planTier: (d.planTier as PlanTier) || 'standard',
    channelCount: Number(d.channelCount || 0),
    activeAdCount: Number(d.activeAdCount || 0),
    podcastCount: Number(d.podcastCount || 0),
    totalPlays: Number(d.totalPlays || 0),
    totalStreams: Number(d.totalStreams || 0),
    isBanned: Boolean(d.isBanned),
    banMessage: d.banMessage ? String(d.banMessage) : '',
    banExpiresAtMs: Number(d.banExpiresAtMs || 0),
    createdAtMs: tsToMs(d.createdAt),
    updatedAtMs: tsToMs(d.updatedAt),
  };
}

export function isUserCurrentlyBanned(
  profile: UserProfile | null | undefined,
  nowMs = Date.now()
): boolean {
  if (!profile?.isBanned) return false;
  const expiresAt = Number(profile.banExpiresAtMs || 0);
  if (expiresAt === 0) return true; // Infinite ban until unbanned
  return nowMs < expiresAt;
}

export async function checkAndEnforceRemovedAccount(user: User): Promise<boolean> {
  try {
    const removedSnap = await getDoc(doc(db, 'removedAccounts', user.uid));
    if (removedSnap.exists()) {
      try {
        await deleteUser(user);
      } catch {
        await signOut(auth);
      }
      return true;
    }
  } catch {
    // Non-fatal check
  }
  return false;
}

export async function signInWithEmailPassword(email: string, password: string): Promise<User> {
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  await ensureUserProfile(cred.user);
  return cred.user;
}

export async function createAccountWithEmailPassword(
  usernameRaw: string,
  email: string,
  password: string
): Promise<User> {
  const username = usernameRaw.trim();
  if (!/^[a-zA-Z0-9_-]{2,32}$/.test(username)) {
    throw new Error('Username must be 2–32 characters using letters, numbers, _ or -.');
  }

  const lower = username.toLowerCase();
  const existingNameSnap = await getDoc(doc(db, 'usernames', lower));
  if (existingNameSnap.exists()) {
    throw new Error(`Username "${username}" is already taken.`);
  }

  const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
  await updateProfile(cred.user, { displayName: username });
  await ensureUserProfile(cred.user, username);
  return cred.user;
}

export async function signInWithGooglePopup(): Promise<User> {
  const cred = await signInWithPopup(auth, googleProvider);
  await ensureUserProfile(cred.user);
  return cred.user;
}

export async function ensureUserProfile(
  user: User,
  preferredUsername?: string
): Promise<UserProfile> {
  const path = `users/${user.uid}`;
  try {
    const isRemoved = await checkAndEnforceRemovedAccount(user);
    if (isRemoved) {
      throw new Error('This account has been permanently removed.');
    }

    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const d = snap.data();
      if (user.email?.toLowerCase() === 'codompic@gmail.com' && user.emailVerified) {
        try {
          const domResSnap = await getDoc(doc(db, 'usernames', 'dompinator'));
          if (!domResSnap.exists() || domResSnap.data()?.uid !== user.uid) {
            await setDoc(doc(db, 'usernames', 'dompinator'), {
              uid: user.uid,
              username: String(d.username || 'Dompinator').slice(0, 32),
            });
          }
        } catch {
          // Non-fatal username reservation sync
        }
      }
      if (!d.username || d.totalPlays === undefined || d.totalStreams === undefined) {
        const candidate = sanitizeUsername(
          String(d.username || d.displayName || user.email?.split('@')[0] || `rds_${user.uid.slice(0, 6)}`)
        );
        await updateDoc(ref, {
          username: d.username || candidate,
          totalPlays: typeof d.totalPlays === 'number' ? d.totalPlays : 0,
          totalStreams: typeof d.totalStreams === 'number' ? d.totalStreams : 0,
          updatedAt: serverTimestamp(),
        });
        await setDoc(doc(db, 'usernames', candidate.toLowerCase()), {
          uid: user.uid,
          username: candidate,
        });
        return mapUserDoc(snap.id, {
          ...d,
          username: d.username || candidate,
          totalPlays: typeof d.totalPlays === 'number' ? d.totalPlays : 0,
          totalStreams: typeof d.totalStreams === 'number' ? d.totalStreams : 0,
        });
      }
      return mapUserDoc(snap.id, d);
    }

    const rawBase =
      preferredUsername ||
      user.displayName ||
      user.email?.split('@')[0] ||
      `rds_${user.uid.slice(0, 6)}`;
    let candidate = sanitizeUsername(rawBase);

    // Ensure unique username reservation
    const resSnap = await getDoc(doc(db, 'usernames', candidate.toLowerCase()));
    if (resSnap.exists() && resSnap.data().uid !== user.uid) {
      candidate = `${candidate.slice(0, 24)}_${user.uid.slice(0, 4)}`;
    }

    const batch = writeBatch(db);
    const profileData = {
      uid: user.uid,
      username: candidate,
      displayName: (user.displayName || candidate).slice(0, 80),
      ...(user.photoURL ? { photoURL: user.photoURL.slice(0, 500) } : {}),
      planTier: 'standard' as PlanTier,
      channelCount: 0,
      activeAdCount: 0,
      podcastCount: 0,
      totalPlays: 0,
      totalStreams: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    batch.set(ref, profileData);
    batch.set(doc(db, 'usernames', candidate.toLowerCase()), {
      uid: user.uid,
      username: candidate,
    });
    await batch.commit();

    return {
      uid: profileData.uid,
      username: profileData.username,
      displayName: profileData.displayName,
      photoURL: profileData.photoURL,
      planTier: profileData.planTier,
      channelCount: 0,
      activeAdCount: 0,
      podcastCount: 0,
      totalPlays: 0,
      totalStreams: 0,
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    if (error instanceof Error && error.message.includes('permanently removed')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeUserProfile(
  uid: string,
  onData: (profile: UserProfile | null) => void
): Unsubscribe {
  const path = `users/${uid}`;
  return onSnapshot(
    doc(db, 'users', uid),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(mapUserDoc(snap.id, snap.data()));
    },
    (error) => handleFirestoreError(error, OperationType.GET, path)
  );
}

export function subscribeAllUsers(onData: (users: UserProfile[]) => void): Unsubscribe {
  const path = 'users';
  return onSnapshot(
    collection(db, 'users'),
    (snap) => {
      const list = snap.docs.map((d) => mapUserDoc(d.id, d.data()));
      list.sort((a, b) => b.totalPlays + b.totalStreams - (a.totalPlays + a.totalStreams));
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function updateUserPlanTier(uid: string, planTier: PlanTier): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      planTier,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function changeUsername(
  user: User,
  profile: UserProfile,
  newUsernameRaw: string
): Promise<string> {
  const newUsername = newUsernameRaw.trim();
  if (!/^[a-zA-Z0-9_-]{2,32}$/.test(newUsername)) {
    throw new Error('Username must be 2–32 characters using letters, numbers, _ or -.');
  }
  if (newUsername === profile.username) {
    return newUsername;
  }

  const oldLower = profile.username.toLowerCase();
  const newLower = newUsername.toLowerCase();
  const path = `users/${user.uid}`;

  try {
    const targetSnap = await getDoc(doc(db, 'usernames', newLower));
    if (targetSnap.exists() && targetSnap.data().uid !== user.uid) {
      throw new Error(`Username "${newUsername}" is already taken.`);
    }

    const oldSnap = oldLower !== newLower ? await getDoc(doc(db, 'usernames', oldLower)) : null;

    const batch = writeBatch(db);
    if (oldLower !== newLower && oldSnap?.exists() && oldSnap.data().uid === user.uid) {
      batch.delete(doc(db, 'usernames', oldLower));
    }
    batch.set(doc(db, 'usernames', newLower), {
      uid: user.uid,
      username: newUsername,
    });
    batch.update(doc(db, 'users', user.uid), {
      username: newUsername,
      displayName: newUsername.slice(0, 80),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    try {
      await updateProfile(user, { displayName: newUsername });
    } catch {
      // Non-fatal auth displayName sync
    }

    return newUsername;
  } catch (error) {
    if (error instanceof Error && error.message.includes('already taken')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

function mapChannelDoc(id: string, d: Record<string, unknown>): RadioChannel {
  return {
    id,
    ownerId: String(d.ownerId || ''),
    ownerName: String(d.ownerName || 'Broadcaster'),
    name: String(d.name || 'Untitled Radio'),
    tagline: String(d.tagline || ''),
    genre: String(d.genre || 'Electronic'),
    frequency: String(d.frequency || '100.0 FM'),
    coverType: (d.coverType as CoverType) || 'emerald_shield',
    coverImageURL: d.coverImageURL ? String(d.coverImageURL) : undefined,
    isPublic: Boolean(d.isPublic),
    layoutPattern: Array.isArray(d.layoutPattern)
      ? (d.layoutPattern as PatternBlock[])
      : ['song', 'talk', 'song', 'ad_break'],
    songSourceMode: normalizeSongSourceMode(d.songSourceMode),
    adsActive: d.adsActive !== false,
    adBreakSeconds: normalizeAdBreakSeconds(d.adBreakSeconds),
    adSelectionMode: d.adSelectionMode === 'selected' ? 'selected' : 'random',
    selectedAdIds: Array.isArray(d.selectedAdIds)
      ? d.selectedAdIds.map(String).filter(Boolean).slice(0, 20)
      : [],
    activeListeners: Number(d.activeListeners || 0),
    totalPlays: Number(d.totalPlays || 0),
    followerCount: Math.max(0, Number(d.followerCount || 0)),
    songCount: Number(d.songCount || 0),
    talkCount: Number(d.talkCount || 0),
    introEnabled: Boolean(d.introEnabled),
    introId: d.introId ? String(d.introId) : undefined,
    introTitle: d.introTitle ? String(d.introTitle) : undefined,
    introFileName: d.introFileName ? String(d.introFileName) : undefined,
    introMimeType: d.introMimeType ? String(d.introMimeType) : undefined,
    introDurationSeconds:
      d.introDurationSeconds !== undefined ? Number(d.introDurationSeconds) : undefined,
    introChunkCount:
      d.introChunkCount !== undefined ? Number(d.introChunkCount) : undefined,
    createdAtMs: tsToMs(d.createdAt),
    updatedAtMs: tsToMs(d.updatedAt),
  };
}

function mapTrackDoc(id: string, d: Record<string, unknown>): AudioTrack {
  return {
    id,
    ownerId: String(d.ownerId || ''),
    ownerName: String(d.ownerName || 'Creator'),
    channelId: String(d.channelId || ''),
    channelName: String(d.channelName || ''),
    channelIsPublic: Boolean(d.channelIsPublic),
    kind: (d.kind as TrackKind) || 'song',
    title: String(d.title || 'Untitled'),
    artistOrHost: String(d.artistOrHost || 'Unknown'),
    fileName: String(d.fileName || 'audio.mp3'),
    mimeType: String(d.mimeType || 'audio/mpeg'),
    fileSizeBytes: Number(d.fileSizeBytes || 0),
    durationSeconds: Number(d.durationSeconds || 120),
    visibility: (d.visibility as TrackVisibility) || 'channel_only',
    storageMode: (d.storageMode as AudioTrack['storageMode']) || 'local_indexeddb',
    chunkCount: Number(d.chunkCount || 0),
    synthPresetId: d.synthPresetId ? String(d.synthPresetId) : undefined,
    coverImageURL: d.coverImageURL ? String(d.coverImageURL) : undefined,
    playCount: Number(d.playCount || 0),
    likeCount: Math.max(0, Number(d.likeCount || 0)),
    dislikeCount: Math.max(0, Number(d.dislikeCount || 0)),
    lyrics: typeof d.lyrics === 'string' && d.lyrics.length > 0 ? d.lyrics : undefined,
    recentStreamsByDay: pruneRecentStreamsMap(
      (d.recentStreamsByDay as Record<string, number> | undefined) || undefined
    ),
    createdAtMs: tsToMs(d.createdAt),
    updatedAtMs: tsToMs(d.updatedAt),
  };
}

export function subscribePublicChannels(onData: (channels: RadioChannel[]) => void): Unsubscribe {
  const path = 'channels';
  const q = query(collection(db, 'channels'), where('isPublic', '==', true));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((docSnap) => mapChannelDoc(docSnap.id, docSnap.data()));
      list.sort((a, b) => b.totalPlays - a.totalPlays);
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export function subscribeMyChannels(uid: string, onData: (channels: RadioChannel[]) => void): Unsubscribe {
  const path = 'channels';
  const q = query(collection(db, 'channels'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((docSnap) => mapChannelDoc(docSnap.id, docSnap.data()));
      list.sort((a, b) => a.createdAtMs - b.createdAtMs);
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export function subscribePublicSongs(onData: (tracks: AudioTrack[]) => void): Unsubscribe {
  const path = 'tracks';
  const q = query(collection(db, 'tracks'), where('visibility', '==', 'public'));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((docSnap) => mapTrackDoc(docSnap.id, docSnap.data()))
        .filter((t) => t.kind === 'song');
      list.sort((a, b) => b.playCount - a.playCount);
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export function subscribeChannelTracksAndPlaylist(
  channelId: string,
  isOwnerOrAdmin: boolean,
  onData: (items: PlaylistItem[], tracksById: Record<string, AudioTrack>) => void
): Unsubscribe {
  const playlistPath = `channels/${channelId}/playlistItems`;
  const tracksPath = 'tracks';

  let cancelled = false;
  let latestItems: PlaylistItem[] = [];
  const tracksMap: Record<string, AudioTrack> = {};

  const emit = () => {
    if (cancelled) return;
    onData([...latestItems], { ...tracksMap });
  };

  // Non-owners & guests MUST filter by channelIsPublic == true to satisfy Firestore list rules
  const itemsQuery = isOwnerOrAdmin
    ? query(collection(db, 'channels', channelId, 'playlistItems'))
    : query(
        collection(db, 'channels', channelId, 'playlistItems'),
        where('channelIsPublic', '==', true)
      );

  const unsubItems = onSnapshot(
    itemsQuery,
    async (snap) => {
      if (cancelled) return;
      latestItems = snap.docs
        .map((d) => {
          const raw = d.data();
          return {
            id: d.id,
            channelId: String(raw.channelId),
            ownerId: String(raw.ownerId),
            channelIsPublic: Boolean(raw.channelIsPublic),
            trackId: String(raw.trackId),
            kind: (raw.kind as TrackKind) || 'song',
            orderIndex: Number(raw.orderIndex || 0),
            isActive: raw.isActive !== false,
            addedAtMs: tsToMs(raw.addedAt),
          };
        })
        .sort((a, b) => a.orderIndex - b.orderIndex);

      const missingIds = Array.from(
        new Set(latestItems.map((it) => it.trackId).filter((tid) => !tracksMap[tid]))
      );
      if (missingIds.length > 0) {
        await Promise.all(
          missingIds.map(async (tid) => {
            try {
              const tSnap = await getDoc(doc(db, 'tracks', tid));
              if (tSnap.exists()) {
                tracksMap[tid] = mapTrackDoc(tSnap.id, tSnap.data());
              }
            } catch {
              // Track deleted or unavailable
            }
          })
        );
      }
      emit();
    },
    (error) => {
      console.error(`Firestore subscription error on ${playlistPath}:`, error);
    }
  );

  const homeTracksQuery = isOwnerOrAdmin
    ? query(collection(db, 'tracks'), where('channelId', '==', channelId))
    : query(
        collection(db, 'tracks'),
        where('channelId', '==', channelId),
        where('channelIsPublic', '==', true)
      );

  const unsubHomeTracks = onSnapshot(
    homeTracksQuery,
    (snap) => {
      if (cancelled) return;
      for (const d of snap.docs) {
        tracksMap[d.id] = mapTrackDoc(d.id, d.data());
      }
      emit();
    },
    (error) => {
      console.error(`Firestore subscription error on ${tracksPath} (${channelId}):`, error);
    }
  );

  return () => {
    cancelled = true;
    unsubItems();
    unsubHomeTracks();
  };
}

export const ACTIVE_LISTENER_TTL_MS = 55_000;

export function subscribeChannelListeners(
  channelId: string,
  ownerId: string,
  isDompinator: boolean,
  onData: (listeners: ChannelListener[]) => void,
  channelIsPublic = false
): Unsubscribe {
  const path = `channels/${channelId}/listeners`;
  const q = isDompinator
    ? collection(db, 'channels', channelId, 'listeners')
    : channelIsPublic
    ? query(
        collection(db, 'channels', channelId, 'listeners'),
        where('channelIsPublic', '==', true)
      )
    : query(collection(db, 'channels', channelId, 'listeners'), where('ownerId', '==', ownerId));
  return onSnapshot(
    q,
    (snap) => {
      const now = Date.now();
      const list = snap.docs
        .map((d) => {
          const raw = d.data();
          return {
            listenerId: d.id,
            channelId: String(raw.channelId),
            ownerId: String(raw.ownerId),
            channelIsPublic: Boolean(raw.channelIsPublic),
            displayName: String(raw.displayName || 'Listener'),
            lastSeenAtMs: tsToMs(raw.lastSeenAt),
          };
        })
        .filter((l) => now - l.lastSeenAtMs < ACTIVE_LISTENER_TTL_MS);
      onData(list);
    },
    (error) => {
      console.warn(`Listener subscription warning on ${path}:`, error);
      onData([]);
    }
  );
}

export async function createRadioChannel(
  user: User,
  profile: UserProfile,
  input: {
    name: string;
    tagline: string;
    genre: string;
    frequency: string;
    coverType: CoverType;
    coverImageURL?: string;
    isPublic: boolean;
    layoutPattern: PatternBlock[];
    songSourceMode?: SongSourceMode;
    adBreakSeconds?: AdBreakDurationSeconds;
    adSelectionMode?: AdSelectionMode;
    selectedAdIds?: string[];
  }
): Promise<string> {
  const maxAllowed = profile.planTier === 'pro' ? 6 : 1;
  if (profile.channelCount >= maxAllowed) {
    throw new Error(
      profile.planTier === 'pro'
        ? 'PRO accounts can create up to 6 radio channels maximum.'
        : 'Standard accounts can create 1 radio channel maximum.'
    );
  }

  const freqKey = await assertFrequencyAvailable(input.frequency);
  const channelId = makeId('ch');
  const path = `channels/${channelId}`;
  const cleanSelectedAds = (input.selectedAdIds || [])
    .filter((id) => /^[a-zA-Z0-9_-]{1,128}$/.test(id))
    .slice(0, 20);
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'frequencies', freqKey), {
      channelId,
      ownerId: user.uid,
      frequency: input.frequency.trim().slice(0, 16),
    });
    batch.set(doc(db, 'channels', channelId), {
      id: channelId,
      ownerId: user.uid,
      ownerName: profile.username.slice(0, 80),
      name: input.name.trim().slice(0, 64),
      tagline: input.tagline.trim().slice(0, 140),
      genre: normalizeRadioGenre(input.genre),
      frequency: input.frequency.trim().slice(0, 16),
      coverType: input.coverType,
      ...(input.coverImageURL ? { coverImageURL: input.coverImageURL.slice(0, 149000) } : {}),
      isPublic: input.isPublic,
      layoutPattern: input.layoutPattern.slice(0, 12),
      songSourceMode: normalizeSongSourceMode(input.songSourceMode),
      adsActive: true,
      adBreakSeconds: normalizeAdBreakSeconds(input.adBreakSeconds),
      adSelectionMode: input.adSelectionMode === 'selected' ? 'selected' : 'random',
      selectedAdIds: cleanSelectedAds,
      activeListeners: 0,
      totalPlays: 0,
      songCount: 0,
      talkCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', user.uid), {
      channelCount: profile.channelCount + 1,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return channelId;
  } catch (error) {
    if (error instanceof Error && error.message.includes('already taken')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateChannelSettings(
  channel: RadioChannel,
  updates: {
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
    adBreakSeconds?: AdBreakDurationSeconds;
    adSelectionMode?: AdSelectionMode;
    selectedAdIds?: string[];
  }
): Promise<void> {
  const oldFreqKey = normalizeFrequencyKey(channel.frequency);
  const newFreqKey = await assertFrequencyAvailable(updates.frequency, channel.id);
  const path = `channels/${channel.id}`;
  try {
    const batch = writeBatch(db);
    if (oldFreqKey && oldFreqKey !== newFreqKey) {
      const oldSnap = await getDoc(doc(db, 'frequencies', oldFreqKey));
      if (oldSnap.exists() && oldSnap.data().channelId === channel.id) {
        batch.delete(doc(db, 'frequencies', oldFreqKey));
      }
    }
    batch.set(doc(db, 'frequencies', newFreqKey), {
      channelId: channel.id,
      ownerId: channel.ownerId,
      frequency: updates.frequency.trim().slice(0, 16),
    });

    const cleanSelectedAds =
      updates.selectedAdIds !== undefined
        ? updates.selectedAdIds
            .filter((id) => /^[a-zA-Z0-9_-]{1,128}$/.test(id))
            .slice(0, 20)
        : undefined;

    batch.update(doc(db, 'channels', channel.id), {
      name: updates.name.trim().slice(0, 64),
      tagline: updates.tagline.trim().slice(0, 140),
      genre: normalizeRadioGenre(updates.genre),
      frequency: updates.frequency.trim().slice(0, 16),
      coverType: updates.coverType,
      ...(updates.coverImageURL !== undefined
        ? { coverImageURL: updates.coverImageURL.slice(0, 149000) }
        : {}),
      isPublic: updates.isPublic,
      layoutPattern: updates.layoutPattern.slice(0, 12),
      songSourceMode: normalizeSongSourceMode(updates.songSourceMode ?? channel.songSourceMode),
      ...(updates.adsActive !== undefined ? { adsActive: updates.adsActive } : {}),
      adBreakSeconds: normalizeAdBreakSeconds(updates.adBreakSeconds ?? channel.adBreakSeconds),
      ...(updates.adSelectionMode !== undefined
        ? { adSelectionMode: updates.adSelectionMode === 'selected' ? 'selected' : 'random' }
        : {}),
      ...(cleanSelectedAds !== undefined ? { selectedAdIds: cleanSelectedAds } : {}),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();

    if (updates.isPublic !== channel.isPublic) {
      const pendingUpdates: Array<{ ref: DocumentReference; data: Record<string, unknown> }> = [];
      const [playlistSnap, ownerTracksSnap, introChunksSnap] = await Promise.all([
        getDocs(
          query(
            collection(db, 'channels', channel.id, 'playlistItems'),
            where('ownerId', '==', channel.ownerId)
          )
        ),
        getDocs(query(collection(db, 'tracks'), where('ownerId', '==', channel.ownerId))),
        getDocs(
          query(
            collection(db, 'channels', channel.id, 'introChunks'),
            where('ownerId', '==', channel.ownerId)
          )
        ),
      ]);
      for (const itemDoc of playlistSnap.docs) {
        pendingUpdates.push({ ref: itemDoc.ref, data: { channelIsPublic: updates.isPublic } });
      }
      for (const trackDoc of ownerTracksSnap.docs) {
        if (trackDoc.data().channelId === channel.id) {
          pendingUpdates.push({
            ref: trackDoc.ref,
            data: { channelIsPublic: updates.isPublic, updatedAt: serverTimestamp() },
          });
        }
      }
      for (const introChunkDoc of introChunksSnap.docs) {
        pendingUpdates.push({ ref: introChunkDoc.ref, data: { isReadablePublic: updates.isPublic } });
      }
      await commitUpdatesChunked(pendingUpdates);
    }
  } catch (error) {
    if (error instanceof Error && error.message.includes('already taken')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleChannelAdsActive(
  channel: RadioChannel,
  adsActive: boolean
): Promise<void> {
  const path = `channels/${channel.id}`;
  try {
    await updateDoc(doc(db, 'channels', channel.id), {
      adsActive,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// Keep batch writes <= 8 docs so security rules never hit Firestore's 20 get()/exists() limit per batch
const SAFE_BATCH_LIMIT = 8;

async function commitDeletesChunked(refs: DocumentReference[]): Promise<void> {
  for (let start = 0; start < refs.length; start += SAFE_BATCH_LIMIT) {
    const batch = writeBatch(db);
    const slice = refs.slice(start, start + SAFE_BATCH_LIMIT);
    for (const r of slice) {
      batch.delete(r);
    }
    await batch.commit();
  }
}

async function commitUpdatesChunked(
  items: Array<{ ref: DocumentReference; data: Record<string, unknown> }>,
  batchSize = SAFE_BATCH_LIMIT
): Promise<void> {
  const step = Math.max(1, Math.min(SAFE_BATCH_LIMIT, batchSize));
  for (let start = 0; start < items.length; start += step) {
    const batch = writeBatch(db);
    const slice = items.slice(start, start + step);
    for (const item of slice) {
      batch.update(item.ref, item.data);
    }
    await batch.commit();
  }
}

export async function deleteRadioChannel(
  actorProfile: UserProfile | null,
  channel: RadioChannel
): Promise<void> {
  const path = `channels/${channel.id}`;
  const actorIsAdmin = isDompinatorAccount(actorProfile, auth.currentUser);
  try {
    const playlistQuery = actorIsAdmin
      ? query(collection(db, 'channels', channel.id, 'playlistItems'))
      : query(
          collection(db, 'channels', channel.id, 'playlistItems'),
          where('ownerId', '==', channel.ownerId)
        );
    const listenersQuery = actorIsAdmin
      ? query(collection(db, 'channels', channel.id, 'listeners'))
      : query(
          collection(db, 'channels', channel.id, 'listeners'),
          where('ownerId', '==', channel.ownerId)
        );
    const tracksQuery = actorIsAdmin
      ? query(collection(db, 'tracks'), where('channelId', '==', channel.id))
      : query(collection(db, 'tracks'), where('ownerId', '==', channel.ownerId));
    const introChunksQuery = actorIsAdmin
      ? query(collection(db, 'channels', channel.id, 'introChunks'))
      : query(
          collection(db, 'channels', channel.id, 'introChunks'),
          where('ownerId', '==', channel.ownerId)
        );

    const [
      playlistSnap,
      listenersSnap,
      ownerSnap,
      rawTracksSnap,
      introChunksSnap,
      songReqSnap,
      songVoteSnap,
      msgsSnap,
      liveStateSnap,
      liveChunksSnap,
    ] = await Promise.all([
      getDocs(playlistQuery),
      getDocs(listenersQuery),
      getDoc(doc(db, 'users', channel.ownerId)),
      getDocs(tracksQuery),
      getDocs(introChunksQuery),
      getDocs(collection(db, 'channels', channel.id, 'songRequests')).catch(() => null),
      getDocs(collection(db, 'channels', channel.id, 'songRequestVotes')).catch(() => null),
      getDocs(collection(db, 'channels', channel.id, 'messages')).catch(() => null),
      getDocs(collection(db, 'channels', channel.id, 'liveBroadcast')).catch(() => null),
      getDocs(collection(db, 'channels', channel.id, 'liveBroadcastChunks')).catch(() => null),
    ]);

    const channelTracksDocs = rawTracksSnap.docs.filter(
      (tDoc) => tDoc.data().channelId === channel.id
    );

    const freqKey = normalizeFrequencyKey(channel.frequency);
    const freqSnap = freqKey ? await getDoc(doc(db, 'frequencies', freqKey)) : null;

    const subRefs: DocumentReference[] = [];
    for (const item of playlistSnap.docs) subRefs.push(item.ref);
    for (const listener of listenersSnap.docs) subRefs.push(listener.ref);
    for (const ic of introChunksSnap.docs) subRefs.push(ic.ref);
    songReqSnap?.docs.forEach((d) => subRefs.push(d.ref));
    songVoteSnap?.docs.forEach((d) => subRefs.push(d.ref));
    msgsSnap?.docs.forEach((d) => subRefs.push(d.ref));
    liveStateSnap?.docs.forEach((d) => subRefs.push(d.ref));
    liveChunksSnap?.docs.forEach((d) => subRefs.push(d.ref));

    const deletedTrackIds: string[] = [];
    for (const tDoc of channelTracksDocs) {
      if (tDoc.data().visibility !== 'public') {
        const chunksQuery = actorIsAdmin
          ? query(collection(db, 'tracks', tDoc.id, 'chunks'))
          : query(
              collection(db, 'tracks', tDoc.id, 'chunks'),
              where('ownerId', '==', channel.ownerId)
            );
        const chunksSnap = await getDocs(chunksQuery);
        for (const c of chunksSnap.docs) subRefs.push(c.ref);
        subRefs.push(tDoc.ref);
        deletedTrackIds.push(tDoc.id);
      }
    }

    if (subRefs.length > 0) {
      await commitDeletesChunked(subRefs);
    }

    const finalBatch = writeBatch(db);
    if (freqSnap?.exists() && freqSnap.data().channelId === channel.id) {
      finalBatch.delete(freqSnap.ref);
    }
    finalBatch.delete(doc(db, 'channels', channel.id));
    if (ownerSnap.exists()) {
      const currentCount = Number(ownerSnap.data().channelCount || 0);
      if (currentCount > 0) {
        finalBatch.update(ownerSnap.ref, {
          channelCount: currentCount - 1,
          updatedAt: serverTimestamp(),
        });
      }
    }
    await finalBatch.commit();

    if (channel.introId) {
      await deleteLocalAudioBlob(channel.introId);
    }
    for (const tid of deletedTrackIds) {
      await deleteLocalAudioBlob(tid);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteAudioTrack(track: AudioTrack): Promise<void> {
  const path = `tracks/${track.id}`;
  const actorIsAdmin = isDompinatorAccount(null, auth.currentUser);
  try {
    const delRefs: DocumentReference[] = [];
    const chunksQuery = actorIsAdmin
      ? query(collection(db, 'tracks', track.id, 'chunks'))
      : query(
          collection(db, 'tracks', track.id, 'chunks'),
          where('ownerId', '==', track.ownerId)
        );
    const chunksSnap = await getDocs(chunksQuery);
    for (const c of chunksSnap.docs) delRefs.push(c.ref);

    // Clean up playlist references inside the track's own channel & owner's channels
    const candidateChannelIds = new Set<string>();
    if (track.channelId && track.channelId !== 'profile') {
      candidateChannelIds.add(track.channelId);
    }
    if (track.ownerId) {
      const ownerChannelsSnap = await getDocs(
        query(collection(db, 'channels'), where('ownerId', '==', track.ownerId))
      );
      ownerChannelsSnap.docs.forEach((c) => candidateChannelIds.add(c.id));
    }

    for (const chId of candidateChannelIds) {
      try {
        const chSnap = await getDoc(doc(db, 'channels', chId));
        if (!chSnap.exists()) continue;
        const chData = chSnap.data();
        const itemsQuery = actorIsAdmin
          ? query(collection(db, 'channels', chId, 'playlistItems'))
          : query(
              collection(db, 'channels', chId, 'playlistItems'),
              where('ownerId', '==', String(chData.ownerId || track.ownerId))
            );
        const itemsSnap = await getDocs(itemsQuery);
        const matchingItems = itemsSnap.docs.filter((d) => d.data().trackId === track.id);
        if (matchingItems.length > 0) {
          let removedSongs = 0;
          let removedTalks = 0;
          for (const it of matchingItems) {
            delRefs.push(it.ref);
            if (it.data().kind === 'talk') removedTalks += 1;
            else removedSongs += 1;
          }
          await updateDoc(doc(db, 'channels', chId), {
            songCount: Math.max(0, Number(chData.songCount || 0) - removedSongs),
            talkCount: Math.max(0, Number(chData.talkCount || 0) - removedTalks),
            updatedAt: serverTimestamp(),
          });
        }
      } catch {
        // Skip channels where cleanup is unnecessary
      }
    }

    delRefs.push(doc(db, 'tracks', track.id));
    await commitDeletesChunked(delRefs);
    await deleteLocalAudioBlob(track.id);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

async function writeTrackChunksBatched(
  trackId: string,
  ownerId: string,
  isReadablePublic: boolean,
  chunks: string[]
): Promise<void> {
  const BATCH_CHUNK_COUNT = 8; // ~5.6 MB max per Firestore batch (well below 10 MiB limit)
  for (let start = 0; start < chunks.length; start += BATCH_CHUNK_COUNT) {
    const batch = writeBatch(db);
    const end = Math.min(start + BATCH_CHUNK_COUNT, chunks.length);
    for (let idx = start; idx < end; idx++) {
      batch.set(doc(db, 'tracks', trackId, 'chunks', `chunk_${idx}`), {
        trackId,
        ownerId,
        isReadablePublic,
        index: idx,
        dataBase64: chunks[idx],
      });
    }
    await batch.commit();
  }
}

export async function uploadAudioTrackToChannel(
  user: User,
  profile: UserProfile,
  channel: RadioChannel,
  file: File,
  kind: TrackKind,
  title: string,
  artistOrHost: string,
  visibility: TrackVisibility,
  existingOrderCount: number,
  coverImageURL?: string
): Promise<AudioTrack> {
  if (file.size > MAX_FIRESTORE_AUDIO_BYTES) {
    throw new Error('Audio file exceeds the 65 MB limit.');
  }

  const { normalizedMimeType, durationSeconds } = await validateAudioUploadForRole(file, kind);

  // Talk parts are strictly private to their channel
  const effectiveVisibility: TrackVisibility = kind === 'talk' ? 'channel_only' : visibility;

  const chunks = await fileToBase64Chunks(file);
  if (chunks.length === 0 || chunks.length > MAX_FIRESTORE_CHUNKS) {
    throw new Error('Audio file is empty or exceeds the maximum chunk count (150 chunks).');
  }

  const trackId = makeId('trk');
  const itemId = makeId('pli');
  const path = `tracks/${trackId}`;
  const storageMode: AudioTrack['storageMode'] = 'firestore_chunks';
  const chunkCount = chunks.length;

  await saveAudioBlobLocally(trackId, file);

  try {
    await setDoc(doc(db, 'tracks', trackId), {
      id: trackId,
      ownerId: user.uid,
      ownerName: profile.username.slice(0, 80),
      channelId: channel.id,
      channelName: channel.name.slice(0, 64),
      channelIsPublic: channel.isPublic,
      kind,
      title: title.trim().slice(0, 100),
      artistOrHost: (kind === 'talk' ? channel.ownerName : artistOrHost).trim().slice(0, 80) || channel.ownerName.slice(0, 80),
      fileName: file.name.slice(0, 140),
      mimeType: normalizedMimeType,
      fileSizeBytes: file.size,
      durationSeconds,
      visibility: effectiveVisibility,
      storageMode,
      chunkCount,
      ...(coverImageURL ? { coverImageURL: coverImageURL.slice(0, 149000) } : {}),
      playCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const isReadablePublic = effectiveVisibility === 'public' || channel.isPublic;
    await writeTrackChunksBatched(trackId, user.uid, isReadablePublic, chunks);

    const batch = writeBatch(db);
    batch.set(doc(db, 'channels', channel.id, 'playlistItems', itemId), {
      id: itemId,
      channelId: channel.id,
      ownerId: user.uid,
      channelIsPublic: channel.isPublic,
      trackId,
      kind,
      orderIndex: existingOrderCount,
      isActive: true,
      addedAt: serverTimestamp(),
    });

    batch.update(doc(db, 'channels', channel.id), {
      ...(kind === 'song'
        ? { songCount: channel.songCount + 1 }
        : { talkCount: channel.talkCount + 1 }),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();

    return {
      id: trackId,
      ownerId: user.uid,
      ownerName: profile.username,
      channelId: channel.id,
      channelName: channel.name,
      channelIsPublic: channel.isPublic,
      kind,
      title: title.trim(),
      artistOrHost: (kind === 'talk' ? channel.ownerName : artistOrHost).trim() || channel.ownerName,
      fileName: file.name,
      mimeType: normalizedMimeType,
      fileSizeBytes: file.size,
      durationSeconds,
      visibility: effectiveVisibility,
      storageMode,
      chunkCount,
      coverImageURL,
      playCount: 0,
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateTrackDetails(
  track: AudioTrack,
  updates: {
    title: string;
    artistOrHost: string;
    visibility: TrackVisibility;
    coverImageURL?: string;
    lyrics?: string;
  }
): Promise<void> {
  const effectiveVisibility: TrackVisibility =
    track.kind === 'talk' ? 'channel_only' : updates.visibility;
  const path = `tracks/${track.id}`;
  const actorIsAdmin = isDompinatorAccount(null, auth.currentUser);
  try {
    const cleanLyrics =
      updates.lyrics !== undefined ? updates.lyrics.trim().slice(0, 20000) : undefined;
    await updateDoc(doc(db, 'tracks', track.id), {
      title: updates.title.trim().slice(0, 100),
      artistOrHost: updates.artistOrHost.trim().slice(0, 80),
      visibility: effectiveVisibility,
      ...(updates.coverImageURL !== undefined
        ? { coverImageURL: updates.coverImageURL.slice(0, 149000) }
        : {}),
      ...(cleanLyrics !== undefined && track.kind === 'song' ? { lyrics: cleanLyrics } : {}),
      updatedAt: serverTimestamp(),
    });

    if (
      effectiveVisibility !== track.visibility &&
      track.storageMode === 'firestore_chunks' &&
      track.chunkCount > 0
    ) {
      const chunksQuery = actorIsAdmin
        ? query(collection(db, 'tracks', track.id, 'chunks'))
        : query(
            collection(db, 'tracks', track.id, 'chunks'),
            where('ownerId', '==', track.ownerId)
          );
      const chunksSnap = await getDocs(chunksQuery);
      const readable = effectiveVisibility === 'public' || track.channelIsPublic;
      await commitUpdatesChunked(
        chunksSnap.docs.map((c) => ({ ref: c.ref, data: { isReadablePublic: readable } }))
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleTrackVisibility(
  track: AudioTrack,
  newVisibility: TrackVisibility
): Promise<void> {
  if (track.kind === 'talk') return; // Talk parts stay per-channel
  const path = `tracks/${track.id}`;
  const actorIsAdmin = isDompinatorAccount(null, auth.currentUser);
  try {
    await updateDoc(doc(db, 'tracks', track.id), {
      visibility: newVisibility,
      updatedAt: serverTimestamp(),
    });

    if (track.storageMode === 'firestore_chunks' && track.chunkCount > 0) {
      const chunksQuery = actorIsAdmin
        ? query(collection(db, 'tracks', track.id, 'chunks'))
        : query(
            collection(db, 'tracks', track.id, 'chunks'),
            where('ownerId', '==', track.ownerId)
          );
      const chunksSnap = await getDocs(chunksQuery);
      const readable = newVisibility === 'public' || track.channelIsPublic;
      await commitUpdatesChunked(
        chunksSnap.docs.map((c) => ({ ref: c.ref, data: { isReadablePublic: readable } }))
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function attachPublicTrackToChannel(
  user: User,
  channel: RadioChannel,
  track: AudioTrack,
  existingOrderCount: number
): Promise<void> {
  const itemId = makeId('pli');
  const path = `channels/${channel.id}/playlistItems/${itemId}`;
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'channels', channel.id, 'playlistItems', itemId), {
      id: itemId,
      channelId: channel.id,
      ownerId: user.uid,
      channelIsPublic: channel.isPublic,
      trackId: track.id,
      kind: track.kind,
      orderIndex: existingOrderCount,
      isActive: true,
      addedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'channels', channel.id), {
      ...(track.kind === 'song'
        ? { songCount: channel.songCount + 1 }
        : { talkCount: channel.talkCount + 1 }),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function togglePlaylistItemActive(
  channelId: string,
  item: PlaylistItem,
  isActive: boolean
): Promise<void> {
  const path = `channels/${channelId}/playlistItems/${item.id}`;
  try {
    await updateDoc(doc(db, 'channels', channelId, 'playlistItems', item.id), {
      isActive,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removePlaylistItemFromChannel(
  channel: RadioChannel,
  item: PlaylistItem,
  alsoDeleteTrackIfOwned: boolean,
  currentUid?: string
): Promise<void> {
  const path = `channels/${channel.id}/playlistItems/${item.id}`;
  const actorIsAdmin = isDompinatorAccount(null, auth.currentUser);
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'channels', channel.id, 'playlistItems', item.id));
    batch.update(doc(db, 'channels', channel.id), {
      ...(item.kind === 'song'
        ? { songCount: Math.max(0, channel.songCount - 1) }
        : { talkCount: Math.max(0, channel.talkCount - 1) }),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    if (alsoDeleteTrackIfOwned && currentUid) {
      const trackSnap = await getDoc(doc(db, 'tracks', item.trackId));
      if (
        trackSnap.exists() &&
        (trackSnap.data().ownerId === currentUid || actorIsAdmin) &&
        trackSnap.data().channelId === channel.id &&
        trackSnap.data().visibility !== 'public'
      ) {
        const trackOwnerId = String(trackSnap.data().ownerId || currentUid);
        const chunksQuery = actorIsAdmin
          ? query(collection(db, 'tracks', item.trackId, 'chunks'))
          : query(
              collection(db, 'tracks', item.trackId, 'chunks'),
              where('ownerId', '==', trackOwnerId)
            );
        const chunksSnap = await getDocs(chunksQuery);
        const delRefs: DocumentReference[] = chunksSnap.docs.map((c) => c.ref);
        delRefs.push(doc(db, 'tracks', item.trackId));
        await commitDeletesChunked(delRefs);
        await deleteLocalAudioBlob(item.trackId);
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

async function recordTopFanListen(
  creatorId: string,
  category: 'song' | 'radio' | 'podcast',
  actorProfile?: UserProfile | null
): Promise<void> {
  const fan = auth.currentUser;
  if (!fan || !creatorId || fan.uid === creatorId) return;
  try {
    const ref = doc(db, 'users', creatorId, 'topFans', fan.uid);
    const snap = await getDoc(ref);
    const fanUsername =
      (actorProfile?.username || fan.displayName || fan.email?.split('@')[0] || 'Listener')
        .trim()
        .slice(0, 80) || 'Listener';
    const fanPhotoURL = actorProfile?.photoURL
      ? actorProfile.photoURL.slice(0, 149000)
      : undefined;

    if (!snap.exists()) {
      await setDoc(ref, {
        fanId: fan.uid,
        creatorId,
        fanUsername,
        ...(fanPhotoURL ? { fanPhotoURL } : {}),
        listenCount: 1,
        songStreams: category === 'song' ? 1 : 0,
        radioPlays: category === 'radio' ? 1 : 0,
        podcastPlays: category === 'podcast' ? 1 : 0,
        lastListenedAt: serverTimestamp(),
      });
    } else {
      const prev = snap.data();
      await updateDoc(ref, {
        fanUsername,
        ...(fanPhotoURL ? { fanPhotoURL } : {}),
        listenCount: Math.max(1, Number(prev.listenCount || 0) + 1),
        songStreams: Number(prev.songStreams || 0) + (category === 'song' ? 1 : 0),
        radioPlays: Number(prev.radioPlays || 0) + (category === 'radio' ? 1 : 0),
        podcastPlays: Number(prev.podcastPlays || 0) + (category === 'podcast' ? 1 : 0),
        lastListenedAt: serverTimestamp(),
      });
    }
  } catch {
    // Non-fatal Top Fan tracking
  }
}

export async function recordChannelPlayWithCooldown(
  channel: RadioChannel,
  actorProfile?: UserProfile | null
): Promise<{ counted: boolean; isSelfOwned?: boolean; cooldownRemainingMs: number }> {
  if (auth.currentUser && auth.currentUser.uid === channel.ownerId) {
    return { counted: false, isSelfOwned: true, cooldownRemainingMs: 0 };
  }

  const remaining = getChannelCooldownRemainingMs(channel.id);
  if (!canCountChannelPlay(channel.id)) {
    return { counted: false, cooldownRemainingMs: remaining };
  }

  markChannelPlayed(channel.id);
  if (!channel.isStarterDemo && auth.currentUser) {
    try {
      await updateDoc(doc(db, 'channels', channel.id), {
        totalPlays: increment(1),
        updatedAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'users', channel.ownerId), {
        totalPlays: increment(1),
        updatedAt: serverTimestamp(),
      });
      await recordTopFanListen(channel.ownerId, 'radio', actorProfile);
    } catch {
      // Non-fatal counter update
    }
  }
  return { counted: true, cooldownRemainingMs: 0 };
}

export async function recordPodcastEpisodePlayWithCooldown(
  podcast: Podcast,
  episode: PodcastEpisode,
  actorProfile?: UserProfile | null
): Promise<{ counted: boolean; isSelfOwned?: boolean; cooldownRemainingMs: number }> {
  if (auth.currentUser && auth.currentUser.uid === episode.ownerId) {
    return { counted: false, isSelfOwned: true, cooldownRemainingMs: 0 };
  }

  const remaining = getChannelCooldownRemainingMs(episode.id);
  if (!canCountChannelPlay(episode.id)) {
    return { counted: false, cooldownRemainingMs: remaining };
  }

  markChannelPlayed(episode.id);
  if (!podcast.isStarterDemo && auth.currentUser) {
    try {
      const todayKey = getUtcDateKey();
      const pruned = pruneRecentStreamsMap(podcast.recentPlaysByDay);
      const nextRecent = {
        ...pruned,
        [todayKey]: (pruned[todayKey] || 0) + 1,
      };
      await updateDoc(doc(db, 'podcasts', podcast.id, 'episodes', episode.id), {
        playCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'podcasts', podcast.id), {
        totalPlays: increment(1),
        recentPlaysByDay: nextRecent,
        updatedAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'users', episode.ownerId), {
        totalPlays: increment(1),
        updatedAt: serverTimestamp(),
      });
      await recordTopFanListen(episode.ownerId, 'podcast', actorProfile);
    } catch {
      // Non-fatal counter update
    }
  }
  return { counted: true, cooldownRemainingMs: 0 };
}

export async function recordTrackStreamWithCooldown(
  track: AudioTrack,
  actorProfile?: UserProfile | null
): Promise<{ counted: boolean; isSelfOwned?: boolean; cooldownRemainingMs: number }> {
  if (auth.currentUser && auth.currentUser.uid === track.ownerId) {
    return { counted: false, isSelfOwned: true, cooldownRemainingMs: 0 };
  }

  const remaining = getTrackCooldownRemainingMs(track.id);
  if (!canCountTrackStream(track.id)) {
    return { counted: false, cooldownRemainingMs: remaining };
  }

  markTrackStreamed(track.id);
  if (!track.isStarterDemo && auth.currentUser) {
    try {
      const todayKey = getUtcDateKey();
      const pruned = pruneRecentStreamsMap(track.recentStreamsByDay);
      const nextRecent = {
        ...pruned,
        [todayKey]: (pruned[todayKey] || 0) + 1,
      };
      await updateDoc(doc(db, 'tracks', track.id), {
        playCount: increment(1),
        recentStreamsByDay: nextRecent,
        updatedAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'users', track.ownerId), {
        totalStreams: increment(1),
        updatedAt: serverTimestamp(),
      });
      await recordTopFanListen(track.ownerId, 'song', actorProfile);
    } catch {
      // Non-fatal counter update
    }
  }
  return { counted: true, cooldownRemainingMs: 0 };
}

async function syncChannelListenerCountField(channel: RadioChannel): Promise<void> {
  if (channel.isStarterDemo || !auth.currentUser) return;
  try {
    const q = channel.isPublic
      ? query(
          collection(db, 'channels', channel.id, 'listeners'),
          where('channelIsPublic', '==', true)
        )
      : query(
          collection(db, 'channels', channel.id, 'listeners'),
          where('ownerId', '==', channel.ownerId)
        );
    const snap = await getDocs(q);
    const now = Date.now();
    const activeCount = snap.docs.filter(
      (d) => now - tsToMs(d.data().lastSeenAt) < ACTIVE_LISTENER_TTL_MS
    ).length;
    await updateDoc(doc(db, 'channels', channel.id), {
      activeListeners: activeCount,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal active listener count sync
  }
}

export async function joinChannelPresence(
  channel: RadioChannel,
  user: User | null,
  displayNameOverride?: string
): Promise<void> {
  if (!user) return;
  try {
    await setDoc(doc(db, 'channels', channel.id, 'listeners', user.uid), {
      listenerId: user.uid,
      channelId: channel.id,
      ownerId: channel.ownerId,
      channelIsPublic: channel.isPublic,
      displayName: (displayNameOverride || user.displayName || 'Dompify Listener').slice(0, 80),
      lastSeenAt: serverTimestamp(),
    });
    await syncChannelListenerCountField(channel);
  } catch {
    // Non-fatal presence update
  }
}

export async function heartbeatChannelPresence(
  channel: RadioChannel,
  user: User | null,
  displayNameOverride?: string
): Promise<void> {
  if (!user) return;
  try {
    await setDoc(doc(db, 'channels', channel.id, 'listeners', user.uid), {
      listenerId: user.uid,
      channelId: channel.id,
      ownerId: channel.ownerId,
      channelIsPublic: channel.isPublic,
      displayName: (displayNameOverride || user.displayName || 'Dompify Listener').slice(0, 80),
      lastSeenAt: serverTimestamp(),
    });
    await syncChannelListenerCountField(channel);
  } catch {
    // Non-fatal heartbeat update
  }
}

export async function leaveChannelPresence(
  channel: RadioChannel,
  user: User | null
): Promise<void> {
  if (!user) return;
  try {
    await deleteDoc(doc(db, 'channels', channel.id, 'listeners', user.uid));
    await syncChannelListenerCountField(channel);
  } catch {
    // Ignore cleanup errors
  }
}

// ---------- Channel LIVE Chat Messages ----------

export function subscribeChannelMessages(
  channelId: string,
  channelIsPublic: boolean,
  ownerId: string,
  isDompinator: boolean,
  onData: (messages: LiveChatMessage[]) => void
): Unsubscribe {
  const path = `channels/${channelId}/messages`;
  const q =
    isDompinator || (auth.currentUser && auth.currentUser.uid === ownerId)
      ? collection(db, 'channels', channelId, 'messages')
      : channelIsPublic
      ? query(
          collection(db, 'channels', channelId, 'messages'),
          where('channelIsPublic', '==', true)
        )
      : query(collection(db, 'channels', channelId, 'messages'), where('senderId', '==', auth.currentUser?.uid || 'none'));

  return onSnapshot(
    q,
    (snap) => {
      const list: LiveChatMessage[] = snap.docs
        .map((d) => {
          const raw = d.data();
          return {
            id: d.id,
            channelId: String(raw.channelId || channelId),
            channelIsPublic: Boolean(raw.channelIsPublic),
            senderId: String(raw.senderId || ''),
            senderName: String(raw.senderName || 'Listener'),
            senderPhotoURL: raw.senderPhotoURL ? String(raw.senderPhotoURL) : undefined,
            text: String(raw.text || ''),
            createdAtMs: tsToMs(raw.createdAt),
          };
        })
        .sort((a, b) => a.createdAtMs - b.createdAtMs)
        .slice(-80);
      onData(list);
    },
    (error) => {
      console.warn(`LIVE Chat subscription warning on ${path}:`, error);
    }
  );
}

export async function sendChannelChatMessage(
  channel: RadioChannel,
  user: User,
  profile: UserProfile,
  text: string
): Promise<void> {
  const cleanText = text.trim().slice(0, 280);
  if (!cleanText) return;
  const messageId = makeId('msg');
  const path = `channels/${channel.id}/messages/${messageId}`;
  try {
    await setDoc(doc(db, 'channels', channel.id, 'messages', messageId), {
      id: messageId,
      channelId: channel.id,
      channelIsPublic: channel.isPublic,
      senderId: user.uid,
      senderName: profile.username.slice(0, 80),
      ...(profile.photoURL ? { senderPhotoURL: profile.photoURL.slice(0, 149000) } : {}),
      text: cleanText,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteChannelChatMessage(
  channelId: string,
  messageId: string
): Promise<void> {
  const path = `channels/${channelId}/messages/${messageId}`;
  try {
    await deleteDoc(doc(db, 'channels', channelId, 'messages', messageId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function updateTrackDuration(
  trackId: string,
  durationSeconds: number
): Promise<void> {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return;
  try {
    await updateDoc(doc(db, 'tracks', trackId), {
      durationSeconds: Math.ceil(durationSeconds),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal duration sync
  }
}

async function resolveChunkedAudio(
  id: string,
  collectionPath: ['tracks' | 'ads', string] | ['podcasts', string, 'episodes', string],
  storageMode: string,
  chunkCount: number,
  mimeType: string,
  title: string,
  synthPresetId?: string
): Promise<{ kind: 'url'; url: string; revoke: boolean } | { kind: 'synth'; presetId: string }> {
  if (storageMode === 'synth_preset') {
    return { kind: 'synth', presetId: synthPresetId || 'emerald_pulse' };
  }

  const localBlob = await getLocalAudioBlob(id);
  if (localBlob) {
    return { kind: 'url', url: URL.createObjectURL(localBlob), revoke: true };
  }

  if (storageMode === 'firestore_chunks' && chunkCount > 0) {
    const chunks: string[] = new Array(chunkCount);
    const CONCURRENCY = 8;
    for (let start = 0; start < chunkCount; start += CONCURRENCY) {
      const end = Math.min(start + CONCURRENCY, chunkCount);
      const batchPromises: Promise<void>[] = [];
      for (let i = start; i < end; i++) {
        const chunkRef =
          collectionPath.length === 2
            ? doc(db, collectionPath[0], collectionPath[1], 'chunks', `chunk_${i}`)
            : doc(
                db,
                collectionPath[0],
                collectionPath[1],
                collectionPath[2],
                collectionPath[3],
                'chunks',
                `chunk_${i}`
              );
        batchPromises.push(
          getDoc(chunkRef).then((snap) => {
            if (!snap.exists()) {
              throw new Error(`Missing audio chunk ${i} for "${title}".`);
            }
            chunks[i] = String(snap.data().dataBase64 || '');
          })
        );
      }
      await Promise.all(batchPromises);
    }

    if (chunks.length > 0 && chunks.every((c) => c.length > 0)) {
      const blob = base64ChunksToBlob(chunks, mimeType);
      await saveAudioBlobLocally(id, blob);
      return { kind: 'url', url: URL.createObjectURL(blob), revoke: true };
    }
  }

  throw new Error(
    `Audio data for "${title}" could not be loaded on this device. Please re-upload it so it syncs across devices.`
  );
}

export async function resolveTrackAudioSource(
  track: AudioTrack
): Promise<{ kind: 'url'; url: string; revoke: boolean } | { kind: 'synth'; presetId: string }> {
  return resolveChunkedAudio(
    track.id,
    ['tracks', track.id],
    track.storageMode,
    track.chunkCount,
    track.mimeType,
    track.title,
    track.synthPresetId
  );
}

export async function resolveAdAudioSource(
  ad: AudioAd
): Promise<{ kind: 'url'; url: string; revoke: boolean } | { kind: 'synth'; presetId: string }> {
  return resolveChunkedAudio(
    ad.id,
    ['ads', ad.id],
    ad.storageMode,
    ad.chunkCount,
    ad.mimeType,
    ad.title
  );
}

export async function resolvePodcastEpisodeAudioSource(
  podcastId: string,
  episode: PodcastEpisode
): Promise<{ kind: 'url'; url: string; revoke: boolean } | { kind: 'synth'; presetId: string }> {
  return resolveChunkedAudio(
    episode.id,
    ['podcasts', podcastId, 'episodes', episode.id],
    episode.storageMode,
    episode.chunkCount,
    episode.mimeType,
    episode.title,
    episode.synthPresetId
  );
}

export async function resolveChannelIntroAudioSource(
  channel: RadioChannel
): Promise<{ kind: 'url'; url: string; revoke: boolean }> {
  const introId = channel.introId;
  const chunkCount = Number(channel.introChunkCount || 0);
  if (!introId || chunkCount <= 0) {
    throw new Error(`No intro audio configured for "${channel.name}".`);
  }

  const localBlob = await getLocalAudioBlob(introId);
  if (localBlob) {
    return { kind: 'url', url: URL.createObjectURL(localBlob), revoke: true };
  }

  const chunks: string[] = new Array(chunkCount);
  const CONCURRENCY = 8;
  for (let start = 0; start < chunkCount; start += CONCURRENCY) {
    const end = Math.min(start + CONCURRENCY, chunkCount);
    const batchPromises: Promise<void>[] = [];
    for (let i = start; i < end; i++) {
      const chunkRef = doc(db, 'channels', channel.id, 'introChunks', `chunk_${i}`);
      batchPromises.push(
        getDoc(chunkRef).then((snap) => {
          if (!snap.exists()) {
            throw new Error(`Missing intro chunk ${i} for "${channel.name}".`);
          }
          chunks[i] = String(snap.data().dataBase64 || '');
        })
      );
    }
    await Promise.all(batchPromises);
  }

  if (chunks.length > 0 && chunks.every((c) => c.length > 0)) {
    const blob = base64ChunksToBlob(chunks, channel.introMimeType || 'audio/mpeg');
    await saveAudioBlobLocally(introId, blob);
    return { kind: 'url', url: URL.createObjectURL(blob), revoke: true };
  }

  throw new Error(`Radio Intro audio for "${channel.name}" could not be loaded.`);
}

export async function saveChannelIntro(
  user: User,
  channel: RadioChannel,
  file: File,
  title: string
): Promise<void> {
  const MAX_INTRO_BYTES = 20 * 1024 * 1024;
  if (file.size > MAX_INTRO_BYTES) {
    throw new Error('Radio Intro file exceeds the 20 MB limit.');
  }

  const { normalizedMimeType, durationSeconds } = await validateAudioUploadForRole(file, 'intro');
  const chunks = await fileToBase64Chunks(file);
  if (chunks.length === 0 || chunks.length > MAX_FIRESTORE_CHUNKS) {
    throw new Error('Radio Intro audio is empty or exceeds the maximum chunk count.');
  }

  const introId = makeId('intro');
  const cleanTitle =
    title.trim().slice(0, 100) ||
    file.name.replace(/\.(mp3|m4a|wav)$/i, '').slice(0, 100) ||
    `${channel.name} Intro`;
  const path = `channels/${channel.id}`;
  const actorIsAdmin = isDompinatorAccount(null, auth.currentUser);

  await saveAudioBlobLocally(introId, file);

  try {
    const existingChunksQuery = actorIsAdmin
      ? query(collection(db, 'channels', channel.id, 'introChunks'))
      : query(
          collection(db, 'channels', channel.id, 'introChunks'),
          where('ownerId', '==', channel.ownerId)
        );
    const existingChunksSnap = await getDocs(existingChunksQuery);
    if (!existingChunksSnap.empty) {
      await commitDeletesChunked(existingChunksSnap.docs.map((c) => c.ref));
    }

    await updateDoc(doc(db, 'channels', channel.id), {
      introEnabled: true,
      introId,
      introTitle: cleanTitle,
      introFileName: file.name.slice(0, 140),
      introMimeType: normalizedMimeType,
      introDurationSeconds: durationSeconds,
      introChunkCount: chunks.length,
      updatedAt: serverTimestamp(),
    });

    const BATCH_CHUNK_COUNT = 8;
    for (let start = 0; start < chunks.length; start += BATCH_CHUNK_COUNT) {
      const batch = writeBatch(db);
      const end = Math.min(start + BATCH_CHUNK_COUNT, chunks.length);
      for (let idx = start; idx < end; idx++) {
        batch.set(doc(db, 'channels', channel.id, 'introChunks', `chunk_${idx}`), {
          introId,
          channelId: channel.id,
          ownerId: user.uid,
          isReadablePublic: channel.isPublic,
          index: idx,
          dataBase64: chunks[idx],
        });
      }
      await batch.commit();
    }

    if (channel.introId && channel.introId !== introId) {
      await deleteLocalAudioBlob(channel.introId);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleChannelIntroEnabled(
  channel: RadioChannel,
  enabled: boolean
): Promise<void> {
  const path = `channels/${channel.id}`;
  try {
    await updateDoc(doc(db, 'channels', channel.id), {
      introEnabled: enabled,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteChannelIntro(channel: RadioChannel): Promise<void> {
  const path = `channels/${channel.id}`;
  const actorIsAdmin = isDompinatorAccount(null, auth.currentUser);
  try {
    const existingChunksQuery = actorIsAdmin
      ? query(collection(db, 'channels', channel.id, 'introChunks'))
      : query(
          collection(db, 'channels', channel.id, 'introChunks'),
          where('ownerId', '==', channel.ownerId)
        );
    const existingChunksSnap = await getDocs(existingChunksQuery);
    if (!existingChunksSnap.empty) {
      await commitDeletesChunked(existingChunksSnap.docs.map((c) => c.ref));
    }

    await updateDoc(doc(db, 'channels', channel.id), {
      introEnabled: false,
      introId: '',
      introTitle: '',
      introFileName: '',
      introMimeType: '',
      introDurationSeconds: 0,
      introChunkCount: 0,
      updatedAt: serverTimestamp(),
    });

    if (channel.introId) {
      await deleteLocalAudioBlob(channel.introId);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ---------- Podcasts & Episodes (Audio File Upload or Mic Recording) ----------

function mapPodcastDoc(id: string, d: Record<string, unknown>): Podcast {
  return {
    id,
    ownerId: String(d.ownerId || ''),
    ownerName: String(d.ownerName || 'Creator'),
    ownerPhotoURL: d.ownerPhotoURL ? String(d.ownerPhotoURL) : undefined,
    title: String(d.title || 'Untitled Podcast'),
    description: String(d.description || ''),
    category: String(d.category || 'Talk & Culture'),
    coverImageURL: d.coverImageURL ? String(d.coverImageURL) : undefined,
    episodeCount: Number(d.episodeCount || 0),
    totalPlays: Number(d.totalPlays || 0),
    recentPlaysByDay: pruneRecentStreamsMap(
      (d.recentPlaysByDay as Record<string, number> | undefined) || undefined
    ),
    createdAtMs: tsToMs(d.createdAt),
    updatedAtMs: tsToMs(d.updatedAt),
  };
}

function mapPodcastEpisodeDoc(id: string, d: Record<string, unknown>): PodcastEpisode {
  return {
    id,
    podcastId: String(d.podcastId || ''),
    ownerId: String(d.ownerId || ''),
    ownerName: String(d.ownerName || 'Creator'),
    title: String(d.title || 'Untitled Episode'),
    description: String(d.description || ''),
    episodeNumber: Number(d.episodeNumber || 1),
    fileName: String(d.fileName || 'episode.mp3'),
    mimeType: String(d.mimeType || 'audio/mpeg'),
    fileSizeBytes: Number(d.fileSizeBytes || 0),
    durationSeconds: Number(d.durationSeconds || 30),
    storageMode: (d.storageMode as PodcastEpisode['storageMode']) || 'firestore_chunks',
    chunkCount: Number(d.chunkCount || 0),
    synthPresetId: d.synthPresetId ? String(d.synthPresetId) : undefined,
    playCount: Number(d.playCount || 0),
    createdAtMs: tsToMs(d.createdAt),
    updatedAtMs: tsToMs(d.updatedAt),
  };
}

export function subscribePodcasts(onData: (podcasts: Podcast[]) => void): Unsubscribe {
  const path = 'podcasts';
  return onSnapshot(
    collection(db, 'podcasts'),
    (snap) => {
      const list = snap.docs
        .map((d) => mapPodcastDoc(d.id, d.data()))
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      onData(list);
    },
    (error) => {
      console.warn(`Podcasts subscription warning (${path}):`, error);
    }
  );
}

export function subscribePodcastEpisodes(
  podcastId: string,
  onData: (episodes: PodcastEpisode[]) => void
): Unsubscribe {
  const path = `podcasts/${podcastId}/episodes`;
  const q = query(
    collection(db, 'podcasts', podcastId, 'episodes'),
    where('podcastId', '==', podcastId)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapPodcastEpisodeDoc(d.id, d.data()))
        .sort((a, b) => a.episodeNumber - b.episodeNumber || a.createdAtMs - b.createdAtMs);
      onData(list);
    },
    (error) => {
      console.warn(`Episodes subscription warning (${path}):`, error);
    }
  );
}

export async function createPodcastShow(
  user: User,
  profile: UserProfile,
  input: {
    title: string;
    description: string;
    category: string;
    coverImageURL?: string;
  }
): Promise<Podcast> {
  const podcastId = makeId('pod');
  const path = `podcasts/${podcastId}`;
  const cleanTitle = input.title.trim().slice(0, 80);
  if (cleanTitle.length < 2) {
    throw new Error('Podcast title must be at least 2 characters.');
  }
  const cleanDesc = input.description.trim().slice(0, 400);
  const cleanCat = input.category.trim().slice(0, 40) || 'Talk & Culture';

  const userRef = doc(db, 'users', user.uid);
  const [userSnap, ownedPodsSnap] = await Promise.all([
    getDoc(userRef),
    getDocs(query(collection(db, 'podcasts'), where('ownerId', '==', user.uid))),
  ]);

  const maxPodcasts = 3;
  const storedCount = Number(userSnap.data()?.podcastCount ?? profile.podcastCount ?? 0);
  const effectiveUsed = Math.max(storedCount, ownedPodsSnap.size);

  if (effectiveUsed >= maxPodcasts) {
    throw new Error('Accounts can create up to 3 podcasts maximum.');
  }

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'podcasts', podcastId), {
      id: podcastId,
      ownerId: user.uid,
      ownerName: profile.username.slice(0, 80),
      ...(profile.photoURL ? { ownerPhotoURL: profile.photoURL.slice(0, 149000) } : {}),
      title: cleanTitle,
      description: cleanDesc,
      category: cleanCat,
      ...(input.coverImageURL ? { coverImageURL: input.coverImageURL.slice(0, 149000) } : {}),
      episodeCount: 0,
      totalPlays: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(userRef, {
      podcastCount: storedCount + 1,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return {
      id: podcastId,
      ownerId: user.uid,
      ownerName: profile.username,
      ownerPhotoURL: profile.photoURL,
      title: cleanTitle,
      description: cleanDesc,
      category: cleanCat,
      coverImageURL: input.coverImageURL,
      episodeCount: 0,
      totalPlays: 0,
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function createPodcastEpisode(
  user: User,
  profile: UserProfile,
  podcast: Podcast,
  file: File,
  title: string,
  description: string
): Promise<PodcastEpisode> {
  const { normalizedMimeType, durationSeconds } = await validateAudioUploadForRole(file, 'podcast');

  if (file.size > MAX_FIRESTORE_AUDIO_BYTES) {
    throw new Error(
      'Audio file exceeds the cross-device cloud limit (~14 MB). Compress to .mp3 / .m4a or shorten recording.'
    );
  }
  const chunks = await fileToBase64Chunks(file);
  if (chunks.length > MAX_FIRESTORE_CHUNKS) {
    throw new Error('Episode audio requires too many chunks for cloud storage.');
  }

  const episodeId = makeId('ep');
  const path = `podcasts/${podcast.id}/episodes/${episodeId}`;
  await saveAudioBlobLocally(episodeId, file);

  const cleanTitle =
    title.trim().slice(0, 100) ||
    file.name.replace(/\.(mp3|m4a|wav)$/i, '').slice(0, 100) ||
    `Episode ${podcast.episodeCount + 1}`;
  const cleanDesc = description.trim().slice(0, 400);
  const nextEpisodeNum = Math.max(1, podcast.episodeCount + 1);

  try {
    const podcastSnap = await getDoc(doc(db, 'podcasts', podcast.id));
    const currentCount = podcastSnap.exists() ? Number(podcastSnap.data().episodeCount || 0) : 0;

    const batch = writeBatch(db);
    batch.set(doc(db, 'podcasts', podcast.id, 'episodes', episodeId), {
      id: episodeId,
      podcastId: podcast.id,
      ownerId: user.uid,
      ownerName: profile.username.slice(0, 80),
      title: cleanTitle,
      description: cleanDesc,
      episodeNumber: Math.max(1, currentCount + 1),
      fileName: file.name.slice(0, 140),
      mimeType: normalizedMimeType,
      fileSizeBytes: file.size,
      durationSeconds,
      storageMode: 'firestore_chunks',
      chunkCount: chunks.length,
      playCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'podcasts', podcast.id), {
      episodeCount: currentCount + 1,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    const CHUNK_BATCH = 6;
    for (let start = 0; start < chunks.length; start += CHUNK_BATCH) {
      const cBatch = writeBatch(db);
      const end = Math.min(start + CHUNK_BATCH, chunks.length);
      for (let i = start; i < end; i++) {
        cBatch.set(doc(db, 'podcasts', podcast.id, 'episodes', episodeId, 'chunks', `chunk_${i}`), {
          podcastId: podcast.id,
          episodeId,
          ownerId: user.uid,
          isReadablePublic: true,
          index: i,
          dataBase64: chunks[i],
        });
      }
      await cBatch.commit();
    }

    return {
      id: episodeId,
      podcastId: podcast.id,
      ownerId: user.uid,
      ownerName: profile.username,
      title: cleanTitle,
      description: cleanDesc,
      episodeNumber: nextEpisodeNum,
      fileName: file.name,
      mimeType: normalizedMimeType,
      fileSizeBytes: file.size,
      durationSeconds,
      storageMode: 'firestore_chunks',
      chunkCount: chunks.length,
      playCount: 0,
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deletePodcastEpisode(
  podcast: Podcast,
  episode: PodcastEpisode
): Promise<void> {
  const path = `podcasts/${podcast.id}/episodes/${episode.id}`;
  try {
    const chunksSnap = await getDocs(
      collection(db, 'podcasts', podcast.id, 'episodes', episode.id, 'chunks')
    );
    if (!chunksSnap.empty) {
      await commitDeletesChunked(chunksSnap.docs.map((c) => c.ref));
    }

    const podRef = doc(db, 'podcasts', podcast.id);
    const podSnap = await getDoc(podRef);
    const currentCount = podSnap.exists() ? Number(podSnap.data().episodeCount || 0) : 0;

    const batch = writeBatch(db);
    batch.delete(doc(db, 'podcasts', podcast.id, 'episodes', episode.id));
    if (podSnap.exists()) {
      batch.update(podRef, {
        episodeCount: Math.max(0, currentCount - 1),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    await deleteLocalAudioBlob(episode.id);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deletePodcastShow(podcast: Podcast): Promise<void> {
  const path = `podcasts/${podcast.id}`;
  try {
    const [epsSnap, ownerSnap] = await Promise.all([
      getDocs(
        query(collection(db, 'podcasts', podcast.id, 'episodes'), where('podcastId', '==', podcast.id))
      ),
      getDoc(doc(db, 'users', podcast.ownerId)),
    ]);
    const delRefs: DocumentReference[] = [];
    for (const epDoc of epsSnap.docs) {
      const cSnap = await getDocs(
        collection(db, 'podcasts', podcast.id, 'episodes', epDoc.id, 'chunks')
      );
      cSnap.docs.forEach((c) => delRefs.push(c.ref));
      delRefs.push(epDoc.ref);
      await deleteLocalAudioBlob(epDoc.id);
    }
    if (delRefs.length > 0) {
      await commitDeletesChunked(delRefs);
    }

    const finalBatch = writeBatch(db);
    finalBatch.delete(doc(db, 'podcasts', podcast.id));
    if (ownerSnap.exists()) {
      const currentPodcasts = Number(ownerSnap.data()?.podcastCount || 0);
      if (currentPodcasts > 0) {
        finalBatch.update(ownerSnap.ref, {
          podcastCount: currentPodcasts - 1,
          updatedAt: serverTimestamp(),
        });
      }
    }
    await finalBatch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function compressSquareImageToDataUrl(file: File, size = 192): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported image format.'));
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas unavailable.'));
          return;
        }
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export async function compressAvatarToDataUrl(file: File): Promise<string> {
  return compressSquareImageToDataUrl(file, 128);
}

export async function updateUserProfilePhoto(uid: string, photoURL: string): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      photoURL: photoURL.slice(0, 149000),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeUserSongs(
  uid: string,
  includePrivate: boolean,
  onData: (songs: AudioTrack[]) => void
): Unsubscribe {
  const path = 'tracks';
  const q = includePrivate
    ? query(collection(db, 'tracks'), where('ownerId', '==', uid))
    : query(
        collection(db, 'tracks'),
        where('ownerId', '==', uid),
        where('visibility', '==', 'public')
      );
  return onSnapshot(
    q,
    (snap) => {
      const songs = snap.docs
        .map((d) => mapTrackDoc(d.id, d.data()))
        .filter((t) => t.kind === 'song')
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      onData(songs);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function uploadSongToProfile(
  user: User,
  profile: UserProfile,
  file: File,
  title: string,
  artist: string,
  visibility: TrackVisibility,
  coverImageURL?: string
): Promise<AudioTrack> {
  if (file.size > MAX_FIRESTORE_AUDIO_BYTES) {
    throw new Error('Audio file exceeds the 65 MB limit.');
  }

  const { normalizedMimeType, durationSeconds } = await validateAudioUploadForRole(file, 'song');

  const chunks = await fileToBase64Chunks(file);
  if (chunks.length === 0 || chunks.length > MAX_FIRESTORE_CHUNKS) {
    throw new Error('Audio file is empty or exceeds the maximum chunk count (150 chunks).');
  }

  const trackId = makeId('trk');
  const path = `tracks/${trackId}`;
  const storageMode: AudioTrack['storageMode'] = 'firestore_chunks';
  const chunkCount = chunks.length;

  await saveAudioBlobLocally(trackId, file);

  try {
    await setDoc(doc(db, 'tracks', trackId), {
      id: trackId,
      ownerId: user.uid,
      ownerName: profile.username.slice(0, 80),
      channelId: 'profile',
      channelName: `@${profile.username}`.slice(0, 64),
      channelIsPublic: false,
      kind: 'song',
      title: title.trim().slice(0, 100),
      artistOrHost: artist.trim().slice(0, 80),
      fileName: file.name.slice(0, 140),
      mimeType: normalizedMimeType,
      fileSizeBytes: file.size,
      durationSeconds,
      visibility,
      storageMode,
      chunkCount,
      ...(coverImageURL ? { coverImageURL: coverImageURL.slice(0, 149000) } : {}),
      playCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const isReadablePublic = visibility === 'public';
    await writeTrackChunksBatched(trackId, user.uid, isReadablePublic, chunks);

    return {
      id: trackId,
      ownerId: user.uid,
      ownerName: profile.username,
      channelId: 'profile',
      channelName: `@${profile.username}`,
      channelIsPublic: false,
      kind: 'song',
      title: title.trim(),
      artistOrHost: artist.trim(),
      fileName: file.name,
      mimeType: normalizedMimeType,
      fileSizeBytes: file.size,
      durationSeconds,
      visibility,
      storageMode,
      chunkCount,
      coverImageURL,
      playCount: 0,
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

// ---------- User Song Albums (displayed above Songs in User Profile, >= 4 songs) ----------

function mapAlbumDoc(id: string, d: Record<string, unknown>): Album {
  const rawTrackIds = Array.isArray(d.trackIds) ? d.trackIds : [];
  const trackIds = rawTrackIds
    .map((x) => String(x || '').trim())
    .filter((x) => /^[a-zA-Z0-9_-]{1,128}$/.test(x));
  return {
    id,
    ownerId: String(d.ownerId || ''),
    ownerName: String(d.ownerName || 'Creator'),
    title: String(d.title || 'Untitled Album'),
    coverImageURL: d.coverImageURL ? String(d.coverImageURL) : undefined,
    trackIds,
    isPublic: d.isPublic !== false,
    createdAtMs: tsToMs(d.createdAt),
    updatedAtMs: tsToMs(d.updatedAt),
  };
}

export function subscribeUserAlbums(
  uid: string,
  includePrivate: boolean,
  onData: (albums: Album[]) => void
): Unsubscribe {
  const path = 'albums';
  const q = includePrivate
    ? query(collection(db, 'albums'), where('ownerId', '==', uid))
    : query(
        collection(db, 'albums'),
        where('ownerId', '==', uid),
        where('isPublic', '==', true)
      );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapAlbumDoc(d.id, d.data()))
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function createAlbum(
  user: User,
  profile: UserProfile,
  input: {
    title: string;
    trackIds: string[];
    coverImageURL?: string;
    isPublic?: boolean;
  }
): Promise<Album> {
  const cleanTitle = input.title.trim().slice(0, 80);
  if (cleanTitle.length < 2) {
    throw new Error('Album title must be at least 2 characters.');
  }
  const cleanTrackIds = Array.from(
    new Set(
      input.trackIds
        .map((id) => id.trim())
        .filter((id) => /^[a-zA-Z0-9_-]{1,128}$/.test(id))
    )
  ).slice(0, 50);
  if (cleanTrackIds.length < MIN_ALBUM_SONGS) {
    throw new Error(`Every album requires at least ${MIN_ALBUM_SONGS} songs.`);
  }

  const albumId = makeId('alb');
  const path = `albums/${albumId}`;
  const isPublic = input.isPublic !== false;

  try {
    await setDoc(doc(db, 'albums', albumId), {
      id: albumId,
      ownerId: user.uid,
      ownerName: profile.username.slice(0, 80),
      ...(input.coverImageURL ? { coverImageURL: input.coverImageURL.slice(0, 149000) } : {}),
      title: cleanTitle,
      trackIds: cleanTrackIds,
      isPublic,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return {
      id: albumId,
      ownerId: user.uid,
      ownerName: profile.username,
      title: cleanTitle,
      coverImageURL: input.coverImageURL,
      trackIds: cleanTrackIds,
      isPublic,
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateAlbum(
  album: Album,
  updates: {
    title: string;
    trackIds: string[];
    coverImageURL?: string;
    isPublic: boolean;
  }
): Promise<void> {
  const cleanTitle = updates.title.trim().slice(0, 80);
  if (cleanTitle.length < 2) {
    throw new Error('Album title must be at least 2 characters.');
  }
  const cleanTrackIds = Array.from(
    new Set(
      updates.trackIds
        .map((id) => id.trim())
        .filter((id) => /^[a-zA-Z0-9_-]{1,128}$/.test(id))
    )
  ).slice(0, 50);
  if (cleanTrackIds.length < MIN_ALBUM_SONGS) {
    throw new Error(`Every album requires at least ${MIN_ALBUM_SONGS} songs.`);
  }

  const path = `albums/${album.id}`;
  try {
    await updateDoc(doc(db, 'albums', album.id), {
      title: cleanTitle,
      trackIds: cleanTrackIds,
      coverImageURL: updates.coverImageURL ? updates.coverImageURL.slice(0, 149000) : '',
      isPublic: updates.isPublic,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAlbum(album: Album): Promise<void> {
  const path = `albums/${album.id}`;
  try {
    await deleteDoc(doc(db, 'albums', album.id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------- User-Created Audio ADS (.mp3/.m4a max 30s, or .wav < 20s; cap 1 Standard / 3 PRO) ----------

function mapAdDoc(id: string, d: Record<string, unknown>): AudioAd {
  return {
    id,
    ownerId: String(d.ownerId || ''),
    ownerName: String(d.ownerName || 'Creator'),
    title: String(d.title || 'Untitled Ad'),
    sponsorName: String(d.sponsorName || d.ownerName || 'Sponsor'),
    fileName: String(d.fileName || 'ad.mp3'),
    mimeType: String(d.mimeType || 'audio/mpeg'),
    fileSizeBytes: Number(d.fileSizeBytes || 0),
    durationSeconds: Number(d.durationSeconds || 15),
    isActive: d.isActive !== false,
    storageMode: (d.storageMode as AudioAd['storageMode']) || 'firestore_chunks',
    chunkCount: Number(d.chunkCount || 0),
    coverImageURL: d.coverImageURL ? String(d.coverImageURL) : undefined,
    playCount: Number(d.playCount || 0),
    createdAtMs: tsToMs(d.createdAt),
    updatedAtMs: tsToMs(d.updatedAt),
  };
}

export function subscribeActiveAds(onData: (ads: AudioAd[]) => void): Unsubscribe {
  const path = 'ads';
  const q = query(collection(db, 'ads'), where('isActive', '==', true));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapAdDoc(d.id, d.data()))
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export function subscribeUserAds(
  uid: string,
  includeInactive: boolean,
  onData: (ads: AudioAd[]) => void
): Unsubscribe {
  const path = 'ads';
  const q = includeInactive
    ? query(collection(db, 'ads'), where('ownerId', '==', uid))
    : query(collection(db, 'ads'), where('ownerId', '==', uid), where('isActive', '==', true));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapAdDoc(d.id, d.data()))
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

async function writeAdChunksBatched(
  adId: string,
  ownerId: string,
  isReadablePublic: boolean,
  chunks: string[]
): Promise<void> {
  const BATCH_CHUNK_COUNT = 8;
  for (let start = 0; start < chunks.length; start += BATCH_CHUNK_COUNT) {
    const batch = writeBatch(db);
    const end = Math.min(start + BATCH_CHUNK_COUNT, chunks.length);
    for (let idx = start; idx < end; idx++) {
      batch.set(doc(db, 'ads', adId, 'chunks', `chunk_${idx}`), {
        adId,
        ownerId,
        isReadablePublic,
        index: idx,
        dataBase64: chunks[idx],
      });
    }
    await batch.commit();
  }
}

export async function createAudioAd(
  user: User,
  profile: UserProfile,
  file: File,
  title: string,
  sponsorName: string,
  startActive: boolean,
  coverImageURL?: string
): Promise<AudioAd> {
  const MAX_AD_BYTES = 20 * 1024 * 1024;
  if (file.size > MAX_AD_BYTES) {
    throw new Error('AD audio file exceeds the 20 MB limit.');
  }

  const { normalizedMimeType, durationSeconds } = await validateAudioUploadForRole(file, 'ad');

  const userRef = doc(db, 'users', user.uid);
  const userSnap = await getDoc(userRef);
  const currentActiveAds = Number(userSnap.data()?.activeAdCount ?? profile.activeAdCount ?? 0);
  const planTier = (userSnap.data()?.planTier as PlanTier) || profile.planTier;
  const maxActiveAds = planTier === 'pro' ? 3 : 1;

  if (startActive && currentActiveAds >= maxActiveAds) {
    throw new Error(
      planTier === 'pro'
        ? 'PRO accounts can have MAX 3 active ADS at a time. Inactivate one first or upload as Inactive.'
        : 'Standard accounts can have MAX 1 active AD at a time (PRO allows 3). Inactivate your current AD first or upload as Inactive.'
    );
  }

  const chunks = await fileToBase64Chunks(file);
  if (chunks.length === 0 || chunks.length > MAX_FIRESTORE_CHUNKS) {
    throw new Error('AD audio file is empty or exceeds the maximum chunk count.');
  }

  const adId = makeId('ad');
  const path = `ads/${adId}`;
  await saveAudioBlobLocally(adId, file);

  const cleanTitle = title.trim().slice(0, 100) || file.name.replace(/\.(mp3|m4a|wav)$/i, '').slice(0, 100);
  const cleanSponsor = sponsorName.trim().slice(0, 80) || profile.username.slice(0, 80);

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'ads', adId), {
      id: adId,
      ownerId: user.uid,
      ownerName: profile.username.slice(0, 80),
      title: cleanTitle,
      sponsorName: cleanSponsor,
      fileName: file.name.slice(0, 140),
      mimeType: normalizedMimeType,
      fileSizeBytes: file.size,
      durationSeconds,
      isActive: startActive,
      storageMode: 'firestore_chunks',
      chunkCount: chunks.length,
      ...(coverImageURL ? { coverImageURL: coverImageURL.slice(0, 149000) } : {}),
      playCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (startActive) {
      batch.update(userRef, {
        activeAdCount: currentActiveAds + 1,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();

    await writeAdChunksBatched(adId, user.uid, startActive, chunks);

    return {
      id: adId,
      ownerId: user.uid,
      ownerName: profile.username,
      title: cleanTitle,
      sponsorName: cleanSponsor,
      fileName: file.name,
      mimeType: normalizedMimeType,
      fileSizeBytes: file.size,
      durationSeconds,
      isActive: startActive,
      storageMode: 'firestore_chunks',
      chunkCount: chunks.length,
      coverImageURL,
      playCount: 0,
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleAdActive(ad: AudioAd, nextActive: boolean): Promise<void> {
  if (ad.isActive === nextActive) return;
  const path = `ads/${ad.id}`;
  const actorIsAdmin = isDompinatorAccount(null, auth.currentUser);
  try {
    const ownerRef = doc(db, 'users', ad.ownerId);
    const ownerSnap = await getDoc(ownerRef);
    const currentActive = Number(ownerSnap.data()?.activeAdCount || 0);
    const ownerTier = (ownerSnap.data()?.planTier as PlanTier) || 'standard';
    const maxActiveAds = ownerTier === 'pro' ? 3 : 1;

    if (nextActive && currentActive >= maxActiveAds) {
      throw new Error(
        ownerTier === 'pro'
          ? 'PRO accounts can have MAX 3 active ADS on at a time. Inactivate another AD first.'
          : 'Standard accounts can have MAX 1 active AD on at a time (PRO unlocks 3 ADS). Inactivate your other AD first.'
      );
    }

    const batch = writeBatch(db);
    batch.update(doc(db, 'ads', ad.id), {
      isActive: nextActive,
      updatedAt: serverTimestamp(),
    });
    if (ownerSnap.exists()) {
      batch.update(ownerRef, {
        activeAdCount: nextActive ? currentActive + 1 : Math.max(0, currentActive - 1),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();

    if (ad.storageMode === 'firestore_chunks' && ad.chunkCount > 0) {
      const chunksQuery = actorIsAdmin
        ? query(collection(db, 'ads', ad.id, 'chunks'))
        : query(collection(db, 'ads', ad.id, 'chunks'), where('ownerId', '==', ad.ownerId));
      const chunksSnap = await getDocs(chunksQuery);
      await commitUpdatesChunked(
        chunksSnap.docs.map((c) => ({ ref: c.ref, data: { isReadablePublic: nextActive } }))
      );
    }
  } catch (error) {
    if (error instanceof Error && error.message.includes('MAX')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAudioAd(ad: AudioAd): Promise<void> {
  const path = `ads/${ad.id}`;
  const actorIsAdmin = isDompinatorAccount(null, auth.currentUser);
  try {
    const chunksQuery = actorIsAdmin
      ? query(collection(db, 'ads', ad.id, 'chunks'))
      : query(collection(db, 'ads', ad.id, 'chunks'), where('ownerId', '==', ad.ownerId));
    const chunksSnap = await getDocs(chunksQuery);
    if (!chunksSnap.empty) {
      await commitDeletesChunked(chunksSnap.docs.map((c) => c.ref));
    }

    const ownerRef = doc(db, 'users', ad.ownerId);
    const ownerSnap = await getDoc(ownerRef);
    const currentActive = Number(ownerSnap.data()?.activeAdCount || 0);

    const batch = writeBatch(db);
    if (ad.isActive && ownerSnap.exists() && currentActive > 0) {
      batch.update(ownerRef, {
        activeAdCount: currentActive - 1,
        updatedAt: serverTimestamp(),
      });
    }
    batch.delete(doc(db, 'ads', ad.id));
    await batch.commit();
    await deleteLocalAudioBlob(ad.id);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function recordAdStreamWithCooldown(ad: AudioAd): Promise<void> {
  if (auth.currentUser && auth.currentUser.uid === ad.ownerId) return;
  if (!canCountTrackStream(ad.id)) return;
  markTrackStreamed(ad.id);
  if (auth.currentUser && ad.isActive) {
    try {
      await updateDoc(doc(db, 'ads', ad.id), {
        playCount: increment(1),
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Non-fatal counter update
    }
  }
}

export async function addAdToChannel(channel: RadioChannel, ad: AudioAd): Promise<void> {
  const path = `channels/${channel.id}`;
  const currentSelected = channel.selectedAdIds || [];
  if (currentSelected.includes(ad.id) && channel.adSelectionMode === 'selected') {
    return;
  }
  const nextSelected = Array.from(new Set([...currentSelected, ad.id])).slice(0, 20);
  try {
    await updateDoc(doc(db, 'channels', channel.id), {
      adSelectionMode: 'selected',
      selectedAdIds: nextSelected,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

const LOCAL_FAV_KEY = 'rds_favorite_channels_v1';

export function loadLocalFavoriteChannelIds(): string[] {
  try {
    const raw = localStorage.getItem(LOCAL_FAV_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export function saveLocalFavoriteChannelIds(ids: string[]): void {
  try {
    localStorage.setItem(LOCAL_FAV_KEY, JSON.stringify(ids));
  } catch {
    // Ignore storage errors
  }
}

export function subscribeMyFavoriteChannelIds(
  uid: string,
  onData: (ids: string[]) => void
): Unsubscribe {
  const path = `users/${uid}/favorites`;
  const q = query(collection(db, 'users', uid, 'favorites'), where('userId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const ids = snap.docs.map((d) => d.id);
      saveLocalFavoriteChannelIds(ids);
      onData(ids);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function setFavoriteChannel(
  uid: string,
  channelId: string,
  isFavorite: boolean
): Promise<number | null> {
  const path = `users/${uid}/favorites/${channelId}`;
  try {
    const favRef = doc(db, 'users', uid, 'favorites', channelId);
    const chanRef = doc(db, 'channels', channelId);
    let updatedFollowerCount: number | null = null;
    await runTransaction(db, async (tx) => {
      const [favSnap, chanSnap] = await Promise.all([tx.get(favRef), tx.get(chanRef)]);
      const alreadyFav = favSnap.exists();
      const hasChannel = chanSnap.exists();
      const currentCount = hasChannel ? Math.max(0, Number(chanSnap.data().followerCount || 0)) : 0;

      if (isFavorite) {
        if (!alreadyFav) {
          tx.set(favRef, {
            channelId,
            userId: uid,
            createdAt: serverTimestamp(),
          });
          if (hasChannel) {
            updatedFollowerCount = currentCount + 1;
            tx.update(chanRef, {
              followerCount: updatedFollowerCount,
              updatedAt: serverTimestamp(),
            });
          }
        } else if (hasChannel) {
          updatedFollowerCount = currentCount;
        }
      } else {
        if (alreadyFav) {
          tx.delete(favRef);
          if (hasChannel && currentCount > 0) {
            updatedFollowerCount = currentCount - 1;
            tx.update(chanRef, {
              followerCount: updatedFollowerCount,
              updatedAt: serverTimestamp(),
            });
          } else if (hasChannel) {
            updatedFollowerCount = 0;
          }
        } else if (hasChannel) {
          updatedFollowerCount = currentCount;
        }
      }
    });
    return updatedFollowerCount;
  } catch (error) {
    handleFirestoreError(error, isFavorite ? OperationType.CREATE : OperationType.DELETE, path);
    return null;
  }
}

// ---------- Admin Moderation: Warnings, Bans, Unbans, Permanent Account Removal ----------

export async function sendUserWarning(
  targetUid: string,
  message: string,
  issuedBy: string
): Promise<void> {
  const cleanMsg = message.trim().slice(0, 500);
  if (!cleanMsg) {
    throw new Error('Enter a warning message first.');
  }
  const warningId = makeId('warn');
  const path = `users/${targetUid}/warnings/${warningId}`;
  try {
    await setDoc(doc(db, 'users', targetUid, 'warnings', warningId), {
      id: warningId,
      userId: targetUid,
      message: cleanMsg,
      issuedBy: issuedBy.trim().slice(0, 80) || 'Dompinator',
      dismissed: false,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeMyActiveWarnings(
  uid: string,
  onData: (warnings: UserWarning[]) => void
): Unsubscribe {
  const path = `users/${uid}/warnings`;
  const q = query(
    collection(db, 'users', uid, 'warnings'),
    where('userId', '==', uid),
    where('dismissed', '==', false)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: UserWarning[] = snap.docs
        .map((d) => {
          const raw = d.data();
          return {
            id: d.id,
            userId: String(raw.userId || uid),
            message: String(raw.message || ''),
            issuedBy: String(raw.issuedBy || 'Dompinator'),
            dismissed: Boolean(raw.dismissed),
            createdAtMs: tsToMs(raw.createdAt),
            dismissedAtMs: raw.dismissedAt ? tsToMs(raw.dismissedAt) : undefined,
          };
        })
        .sort((a, b) => a.createdAtMs - b.createdAtMs);
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function dismissUserWarning(uid: string, warningId: string): Promise<void> {
  const path = `users/${uid}/warnings/${warningId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'warnings', warningId), {
      dismissed: true,
      dismissedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function banUserAccount(
  targetUid: string,
  banMessage: string,
  durationMinutes: number | null
): Promise<void> {
  const path = `users/${targetUid}`;
  const cleanMsg =
    banMessage.trim().slice(0, 500) || 'Your account has been banned by an administrator.';
  const banExpiresAtMs =
    durationMinutes === null || durationMinutes <= 0
      ? 0
      : Date.now() + Math.round(durationMinutes * 60 * 1000);
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      isBanned: true,
      banMessage: cleanMsg,
      banExpiresAtMs,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function unbanUserAccount(targetUid: string): Promise<void> {
  const path = `users/${targetUid}`;
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      isBanned: false,
      banMessage: '',
      banExpiresAtMs: 0,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function clearExpiredBan(uid: string): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      isBanned: false,
      banMessage: '',
      banExpiresAtMs: 0,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal auto-clear
  }
}

export async function permanentlyRemoveAccount(targetUser: UserProfile): Promise<void> {
  const path = `users/${targetUser.uid}`;
  try {
    const [
      channelsSnap,
      tracksSnap,
      adsSnap,
      albumsSnap,
      favsSnap,
      warnsSnap,
      topFansSnap,
      wrappedSnap,
    ] = await Promise.all([
      getDocs(query(collection(db, 'channels'), where('ownerId', '==', targetUser.uid))),
      getDocs(query(collection(db, 'tracks'), where('ownerId', '==', targetUser.uid))),
      getDocs(query(collection(db, 'ads'), where('ownerId', '==', targetUser.uid))),
      getDocs(query(collection(db, 'albums'), where('ownerId', '==', targetUser.uid))),
      getDocs(collection(db, 'users', targetUser.uid, 'favorites')),
      getDocs(collection(db, 'users', targetUser.uid, 'warnings')),
      getDocs(collection(db, 'users', targetUser.uid, 'topFans')).catch(() => null),
      getDocs(collection(db, 'users', targetUser.uid, 'wrapped')).catch(() => null),
    ]);

    const refsToDelete: DocumentReference[] = [];
    const deletedAudioIds: string[] = [];

    for (const chDoc of channelsSnap.docs) {
      const [plSnap, lsSnap, icSnap, srSnap, svSnap, msgSnap, lbSnap, lbcSnap] = await Promise.all([
        getDocs(collection(db, 'channels', chDoc.id, 'playlistItems')),
        getDocs(collection(db, 'channels', chDoc.id, 'listeners')),
        getDocs(collection(db, 'channels', chDoc.id, 'introChunks')),
        getDocs(collection(db, 'channels', chDoc.id, 'songRequests')).catch(() => null),
        getDocs(collection(db, 'channels', chDoc.id, 'songRequestVotes')).catch(() => null),
        getDocs(collection(db, 'channels', chDoc.id, 'messages')).catch(() => null),
        getDocs(collection(db, 'channels', chDoc.id, 'liveBroadcast')).catch(() => null),
        getDocs(collection(db, 'channels', chDoc.id, 'liveBroadcastChunks')).catch(() => null),
      ]);
      plSnap.docs.forEach((d) => refsToDelete.push(d.ref));
      lsSnap.docs.forEach((d) => refsToDelete.push(d.ref));
      icSnap.docs.forEach((d) => refsToDelete.push(d.ref));
      srSnap?.docs.forEach((d) => refsToDelete.push(d.ref));
      svSnap?.docs.forEach((d) => refsToDelete.push(d.ref));
      msgSnap?.docs.forEach((d) => refsToDelete.push(d.ref));
      lbSnap?.docs.forEach((d) => refsToDelete.push(d.ref));
      lbcSnap?.docs.forEach((d) => refsToDelete.push(d.ref));
      if (chDoc.data().introId) {
        deletedAudioIds.push(String(chDoc.data().introId));
      }

      const freqKey = normalizeFrequencyKey(String(chDoc.data().frequency || ''));
      if (freqKey) {
        const freqSnap = await getDoc(doc(db, 'frequencies', freqKey));
        if (freqSnap.exists() && freqSnap.data().channelId === chDoc.id) {
          refsToDelete.push(freqSnap.ref);
        }
      }
    }

    for (const tDoc of tracksSnap.docs) {
      const chunksSnap = await getDocs(collection(db, 'tracks', tDoc.id, 'chunks'));
      chunksSnap.docs.forEach((c) => refsToDelete.push(c.ref));
      refsToDelete.push(tDoc.ref);
      deletedAudioIds.push(tDoc.id);
    }

    for (const adDoc of adsSnap.docs) {
      const chunksSnap = await getDocs(collection(db, 'ads', adDoc.id, 'chunks'));
      chunksSnap.docs.forEach((c) => refsToDelete.push(c.ref));
      deletedAudioIds.push(adDoc.id);
    }

    albumsSnap.docs.forEach((d) => refsToDelete.push(d.ref));
    favsSnap.docs.forEach((d) => refsToDelete.push(d.ref));
    warnsSnap.docs.forEach((d) => refsToDelete.push(d.ref));
    topFansSnap?.docs.forEach((d) => refsToDelete.push(d.ref));
    wrappedSnap?.docs.forEach((d) => refsToDelete.push(d.ref));

    const tasteSnap = await getDoc(doc(db, 'tasteProfiles', targetUser.uid)).catch(() => null);
    if (tasteSnap?.exists()) {
      refsToDelete.push(tasteSnap.ref);
    }

    if (targetUser.username) {
      const unameSnap = await getDoc(doc(db, 'usernames', targetUser.username.toLowerCase()));
      if (unameSnap.exists() && unameSnap.data().uid === targetUser.uid) {
        refsToDelete.push(unameSnap.ref);
      }
    }

    if (refsToDelete.length > 0) {
      await commitDeletesChunked(refsToDelete);
    }

    // Write tombstone + delete user doc, owned channels, & owned ads atomically so !existsAfter(users/{uid}) passes
    const finalBatch = writeBatch(db);
    finalBatch.set(doc(db, 'removedAccounts', targetUser.uid), {
      uid: targetUser.uid,
      removedAt: serverTimestamp(),
    });
    for (const chDoc of channelsSnap.docs) {
      finalBatch.delete(chDoc.ref);
    }
    for (const adDoc of adsSnap.docs) {
      finalBatch.delete(adDoc.ref);
    }
    finalBatch.delete(doc(db, 'users', targetUser.uid));
    await finalBatch.commit();

    for (const id of deletedAudioIds) {
      await deleteLocalAudioBlob(id);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

const CURRENT_STATS_RESET_EPOCH = 1;
let activeStatsResetPromise: Promise<boolean> | null = null;

async function commitStatsResetsSafe(
  items: Array<{ ref: DocumentReference; data: Record<string, unknown> }>,
  pathLabel: string
): Promise<void> {
  const step = 4;
  for (let start = 0; start < items.length; start += step) {
    const slice = items.slice(start, start + step);
    try {
      await commitUpdatesChunked(slice, step);
    } catch {
      for (const item of slice) {
        try {
          await updateDoc(item.ref, item.data);
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `${pathLabel}/${item.ref.id}`);
        }
      }
    }
  }
}

export async function resetAllPlaysAndStreams(
  actorProfile: UserProfile | null,
  actorUser: User | null
): Promise<void> {
  if (!isDompinatorAccount(actorProfile, actorUser) || !actorUser) {
    throw new Error('Only Dompinator can reset all plays and streams.');
  }

  let currentOp: OperationType = OperationType.LIST;
  let currentPath = 'users';

  try {
    currentOp = OperationType.LIST;
    currentPath = 'users';
    const usersSnap = await getDocs(collection(db, 'users'));
    currentPath = 'channels';
    const channelsSnap = await getDocs(collection(db, 'channels'));
    currentPath = 'tracks';
    const tracksSnap = await getDocs(collection(db, 'tracks'));
    currentPath = 'ads';
    const adsSnap = await getDocs(collection(db, 'ads'));
    currentPath = 'podcasts';
    const podcastsSnap = await getDocs(collection(db, 'podcasts'));

    const userUpdates: Array<{ ref: DocumentReference; data: Record<string, unknown> }> = [];
    const channelUpdates: Array<{ ref: DocumentReference; data: Record<string, unknown> }> = [];
    const trackUpdates: Array<{ ref: DocumentReference; data: Record<string, unknown> }> = [];
    const adUpdates: Array<{ ref: DocumentReference; data: Record<string, unknown> }> = [];
    const podcastUpdates: Array<{ ref: DocumentReference; data: Record<string, unknown> }> = [];
    const episodeUpdates: Array<{ ref: DocumentReference; data: Record<string, unknown> }> = [];

    for (const uDoc of usersSnap.docs) {
      const d = uDoc.data();
      if (Number(d.totalPlays || 0) !== 0 || Number(d.totalStreams || 0) !== 0) {
        userUpdates.push({
          ref: uDoc.ref,
          data: { totalPlays: 0, totalStreams: 0, updatedAt: serverTimestamp() },
        });
      }
    }

    // Put the signed-in Dompinator's own profile doc first
    userUpdates.sort((a, b) =>
      a.ref.id === actorUser.uid ? -1 : b.ref.id === actorUser.uid ? 1 : 0
    );

    for (const cDoc of channelsSnap.docs) {
      const d = cDoc.data();
      if (Number(d.totalPlays || 0) !== 0) {
        channelUpdates.push({
          ref: cDoc.ref,
          data: { totalPlays: 0, updatedAt: serverTimestamp() },
        });
      }
    }

    for (const tDoc of tracksSnap.docs) {
      const d = tDoc.data();
      const recent = d.recentStreamsByDay as Record<string, unknown> | undefined;
      if (Number(d.playCount || 0) !== 0 || (recent && Object.keys(recent).length > 0)) {
        trackUpdates.push({
          ref: tDoc.ref,
          data: { playCount: 0, recentStreamsByDay: {}, updatedAt: serverTimestamp() },
        });
      }
    }

    for (const aDoc of adsSnap.docs) {
      const d = aDoc.data();
      if (Number(d.playCount || 0) !== 0) {
        adUpdates.push({
          ref: aDoc.ref,
          data: { playCount: 0, updatedAt: serverTimestamp() },
        });
      }
    }

    for (const pDoc of podcastsSnap.docs) {
      const d = pDoc.data();
      const recentP = d.recentPlaysByDay as Record<string, unknown> | undefined;
      if (Number(d.totalPlays || 0) !== 0 || (recentP && Object.keys(recentP).length > 0)) {
        podcastUpdates.push({
          ref: pDoc.ref,
          data: { totalPlays: 0, recentPlaysByDay: {}, updatedAt: serverTimestamp() },
        });
      }
      const epsSnap = await getDocs(collection(db, 'podcasts', pDoc.id, 'episodes'));
      for (const eDoc of epsSnap.docs) {
        if (Number(eDoc.data().playCount || 0) !== 0) {
          episodeUpdates.push({
            ref: eDoc.ref,
            data: { playCount: 0, updatedAt: serverTimestamp() },
          });
        }
      }
    }

    currentOp = OperationType.UPDATE;
    if (userUpdates.length > 0) {
      currentPath = 'users';
      await commitStatsResetsSafe(userUpdates, 'users');
    }
    if (channelUpdates.length > 0) {
      currentPath = 'channels';
      await commitStatsResetsSafe(channelUpdates, 'channels');
    }
    if (trackUpdates.length > 0) {
      currentPath = 'tracks';
      await commitStatsResetsSafe(trackUpdates, 'tracks');
    }
    if (adUpdates.length > 0) {
      currentPath = 'ads';
      await commitStatsResetsSafe(adUpdates, 'ads');
    }
    if (podcastUpdates.length > 0) {
      currentPath = 'podcasts';
      await commitStatsResetsSafe(podcastUpdates, 'podcasts');
    }
    if (episodeUpdates.length > 0) {
      currentPath = 'podcasts/episodes';
      await commitStatsResetsSafe(episodeUpdates, 'podcasts/episodes');
    }

    currentOp = OperationType.WRITE;
    currentPath = 'appState/statsReset';
    await setDoc(doc(db, 'appState', 'statsReset'), {
      epoch: CURRENT_STATS_RESET_EPOCH,
      resetBy: actorUser.uid,
      resetAt: serverTimestamp(),
    });

    clearAllCooldowns();
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('{')) {
      throw error;
    }
    handleFirestoreError(error, currentOp, currentPath);
  }
}

export async function ensureGlobalStatsResetOnce(
  actorProfile: UserProfile | null,
  actorUser: User | null
): Promise<boolean> {
  if (!isDompinatorAccount(actorProfile, actorUser) || !actorUser) {
    return false;
  }
  if (activeStatsResetPromise) {
    return activeStatsResetPromise;
  }
  activeStatsResetPromise = (async () => {
    try {
      const markerSnap = await getDoc(doc(db, 'appState', 'statsReset'));
      const epoch = markerSnap.exists() ? Number(markerSnap.data()?.epoch || 0) : 0;
      if (epoch >= CURRENT_STATS_RESET_EPOCH) {
        return false;
      }
      await resetAllPlaysAndStreams(actorProfile, actorUser);
      return true;
    } catch {
      return false;
    } finally {
      activeStatsResetPromise = null;
    }
  })();
  return activeStatsResetPromise;
}

// ---------- Radio Channel Song Requests (+ button in LIVE Chat & Upvote/Downvote) ----------

export function subscribeChannelSongRequests(
  channelId: string,
  channelIsPublic: boolean,
  ownerId: string,
  isDompinator: boolean,
  onData: (requests: ChannelSongRequest[]) => void
): Unsubscribe {
  const path = `channels/${channelId}/songRequests`;
  const q =
    isDompinator || (auth.currentUser && auth.currentUser.uid === ownerId)
      ? collection(db, 'channels', channelId, 'songRequests')
      : channelIsPublic
      ? query(
          collection(db, 'channels', channelId, 'songRequests'),
          where('channelIsPublic', '==', true)
        )
      : query(
          collection(db, 'channels', channelId, 'songRequests'),
          where('requesterId', '==', auth.currentUser?.uid || 'none')
        );

  return onSnapshot(
    q,
    (snap) => {
      const list: ChannelSongRequest[] = snap.docs
        .map((d) => {
          const raw = d.data();
          return {
            id: d.id,
            channelId: String(raw.channelId || channelId),
            channelIsPublic: Boolean(raw.channelIsPublic),
            ownerId: String(raw.ownerId || ownerId),
            requesterId: String(raw.requesterId || ''),
            requesterName: String(raw.requesterName || 'Listener'),
            requesterPhotoURL: raw.requesterPhotoURL
              ? String(raw.requesterPhotoURL)
              : undefined,
            trackId: String(raw.trackId || ''),
            trackTitle: String(raw.trackTitle || 'Requested Track'),
            trackArtist: String(raw.trackArtist || 'Artist'),
            trackDurationSeconds: Math.max(1, Number(raw.trackDurationSeconds || 120)),
            trackCoverURL: raw.trackCoverURL ? String(raw.trackCoverURL) : undefined,
            afterSlotIndex: Math.max(0, Math.floor(Number(raw.afterSlotIndex || 0))),
            status: (raw.status as SongRequestStatus) || 'pending',
            createdAtMs: tsToMs(raw.createdAt),
            updatedAtMs: tsToMs(raw.updatedAt),
          };
        })
        .sort((a, b) => a.createdAtMs - b.createdAtMs);
      onData(list);
    },
    (error) => {
      console.warn(`Song requests subscription warning on ${path}:`, error);
    }
  );
}

export function subscribeChannelSongRequestVotes(
  channelId: string,
  channelIsPublic: boolean,
  ownerId: string,
  isDompinator: boolean,
  onData: (votes: SongRequestVote[]) => void
): Unsubscribe {
  const path = `channels/${channelId}/songRequestVotes`;
  const q =
    isDompinator || (auth.currentUser && auth.currentUser.uid === ownerId)
      ? collection(db, 'channels', channelId, 'songRequestVotes')
      : channelIsPublic
      ? query(
          collection(db, 'channels', channelId, 'songRequestVotes'),
          where('channelIsPublic', '==', true)
        )
      : query(
          collection(db, 'channels', channelId, 'songRequestVotes'),
          where('voterId', '==', auth.currentUser?.uid || 'none')
        );

  return onSnapshot(
    q,
    (snap) => {
      const list: SongRequestVote[] = snap.docs.map((d) => {
        const raw = d.data();
        return {
          id: d.id,
          channelId: String(raw.channelId || channelId),
          channelIsPublic: Boolean(raw.channelIsPublic),
          ownerId: String(raw.ownerId || ownerId),
          requestId: String(raw.requestId || ''),
          voterId: String(raw.voterId || ''),
          vote: raw.vote === 'down' ? 'down' : 'up',
          updatedAtMs: tsToMs(raw.updatedAt),
        };
      });
      onData(list);
    },
    (error) => {
      console.warn(`Song request votes subscription warning on ${path}:`, error);
    }
  );
}

export async function submitChannelSongRequest(
  channel: RadioChannel,
  user: User,
  profile: UserProfile,
  track: AudioTrack,
  afterSlotIndex: number
): Promise<ChannelSongRequest> {
  const requestId = makeId('req');
  const path = `channels/${channel.id}/songRequests/${requestId}`;
  const cleanTitle = track.title.trim().slice(0, 100) || 'Untitled Song';
  const cleanArtist = track.artistOrHost.trim().slice(0, 80) || track.ownerName.slice(0, 80) || 'Artist';
  const durationSec = Math.max(1, Number(track.durationSeconds || 120));
  const safeSlotIdx = Math.max(0, Math.floor(afterSlotIndex));

  try {
    await setDoc(doc(db, 'channels', channel.id, 'songRequests', requestId), {
      id: requestId,
      channelId: channel.id,
      channelIsPublic: channel.isPublic,
      ownerId: channel.ownerId,
      requesterId: user.uid,
      requesterName: profile.username.slice(0, 80),
      ...(profile.photoURL ? { requesterPhotoURL: profile.photoURL.slice(0, 149000) } : {}),
      trackId: track.id,
      trackTitle: cleanTitle,
      trackArtist: cleanArtist,
      trackDurationSeconds: durationSec,
      ...(track.coverImageURL ? { trackCoverURL: track.coverImageURL.slice(0, 149000) } : {}),
      afterSlotIndex: safeSlotIdx,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      id: requestId,
      channelId: channel.id,
      channelIsPublic: channel.isPublic,
      ownerId: channel.ownerId,
      requesterId: user.uid,
      requesterName: profile.username,
      requesterPhotoURL: profile.photoURL,
      trackId: track.id,
      trackTitle: cleanTitle,
      trackArtist: cleanArtist,
      trackDurationSeconds: durationSec,
      trackCoverURL: track.coverImageURL,
      afterSlotIndex: safeSlotIdx,
      status: 'pending',
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function voteOnSongRequest(
  channel: RadioChannel,
  requestId: string,
  user: User,
  vote: 'up' | 'down',
  existingVote?: SongRequestVote | null
): Promise<void> {
  const voteId = `${requestId}_${user.uid}`;
  const path = `channels/${channel.id}/songRequestVotes/${voteId}`;
  const ref = doc(db, 'channels', channel.id, 'songRequestVotes', voteId);
  try {
    if (existingVote && existingVote.vote === vote) {
      await deleteDoc(ref);
      return;
    }
    await setDoc(ref, {
      id: voteId,
      channelId: channel.id,
      channelIsPublic: channel.isPublic,
      ownerId: channel.ownerId,
      requestId,
      voterId: user.uid,
      vote,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateSongRequestStatus(
  channelId: string,
  requestId: string,
  status: SongRequestStatus
): Promise<void> {
  try {
    await updateDoc(doc(db, 'channels', channelId, 'songRequests', requestId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal state transition
  }
}

// ---------- Private Creator Top Fans (ONLY the account owner can list & view) ----------

export function subscribeMyTopFans(
  uid: string,
  onData: (fans: TopFanRecord[]) => void
): Unsubscribe {
  const path = `users/${uid}/topFans`;
  const q = query(collection(db, 'users', uid, 'topFans'), where('creatorId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const list: TopFanRecord[] = snap.docs
        .map((d) => {
          const raw = d.data();
          return {
            fanId: d.id,
            creatorId: String(raw.creatorId || uid),
            fanUsername: String(raw.fanUsername || 'Listener'),
            fanPhotoURL: raw.fanPhotoURL ? String(raw.fanPhotoURL) : undefined,
            listenCount: Number(raw.listenCount || 0),
            songStreams: Number(raw.songStreams || 0),
            radioPlays: Number(raw.radioPlays || 0),
            podcastPlays: Number(raw.podcastPlays || 0),
            lastListenedAtMs: tsToMs(raw.lastListenedAt),
          };
        })
        .sort((a, b) => {
          if (b.listenCount !== a.listenCount) return b.listenCount - a.listenCount;
          if (b.songStreams !== a.songStreams) return b.songStreams - a.songStreams;
          return b.lastListenedAtMs - a.lastListenedAtMs;
        });
      onData(list);
    },
    (error) => {
      console.warn(`Top Fans subscription warning on ${path}:`, error);
    }
  );
}

// ---------- Dompify WRAPPED Personal Listening Analytics ----------

const LOCAL_WRAPPED_PREFIX = 'rds_wrapped_v1_';

function pruneWrappedRecordMap<T extends { plays: number; seconds: number }>(
  map: Record<string, T>,
  maxEntries: number
): Record<string, T> {
  const entries = Object.entries(map);
  if (entries.length <= maxEntries) return map;
  entries.sort((a, b) => {
    if (b[1].plays !== a[1].plays) return b[1].plays - a[1].plays;
    return b[1].seconds - a[1].seconds;
  });
  return Object.fromEntries(entries.slice(0, maxEntries));
}

function pruneGenresMap(
  map: Record<string, number>,
  maxEntries: number
): Record<string, number> {
  const entries = Object.entries(map);
  if (entries.length <= maxEntries) return map;
  entries.sort((a, b) => b[1] - a[1]);
  return Object.fromEntries(entries.slice(0, maxEntries));
}

export function sanitizeWrappedStatsForStorage(
  stats: UserWrappedStats,
  userId: string
): UserWrappedStats {
  const artistsMap: Record<string, WrappedArtistEntry> = {};
  for (const [k, v] of Object.entries(stats.artistsMap || {})) {
    if (!v || !v.name) continue;
    artistsMap[k.slice(0, 64)] = {
      name: String(v.name).slice(0, 80),
      plays: Math.max(0, Math.floor(Number(v.plays || 0))),
      seconds: Math.max(0, Math.floor(Number(v.seconds || 0))),
    };
  }

  const tracksMap: Record<string, WrappedTrackEntry> = {};
  for (const [k, v] of Object.entries(stats.tracksMap || {})) {
    if (!v || !v.title) continue;
    tracksMap[k.slice(0, 128)] = {
      id: String(v.id || k).slice(0, 128),
      title: String(v.title).slice(0, 100),
      artist: String(v.artist || 'Artist').slice(0, 80),
      plays: Math.max(0, Math.floor(Number(v.plays || 0))),
      seconds: Math.max(0, Math.floor(Number(v.seconds || 0))),
    };
  }

  const channelsMap: Record<string, WrappedChannelEntry> = {};
  for (const [k, v] of Object.entries(stats.channelsMap || {})) {
    if (!v || !v.name) continue;
    channelsMap[k.slice(0, 128)] = {
      id: String(v.id || k).slice(0, 128),
      name: String(v.name).slice(0, 64),
      genre: String(v.genre || 'Electronic').slice(0, 40),
      plays: Math.max(0, Math.floor(Number(v.plays || 0))),
      seconds: Math.max(0, Math.floor(Number(v.seconds || 0))),
    };
  }

  const podcastsMap: Record<string, WrappedPodcastEntry> = {};
  for (const [k, v] of Object.entries(stats.podcastsMap || {})) {
    if (!v || !v.title) continue;
    podcastsMap[k.slice(0, 128)] = {
      id: String(v.id || k).slice(0, 128),
      title: String(v.title).slice(0, 100),
      ownerName: String(v.ownerName || 'Host').slice(0, 80),
      category: String(v.category || 'Podcast').slice(0, 60),
      plays: Math.max(0, Math.floor(Number(v.plays || 0))),
      seconds: Math.max(0, Math.floor(Number(v.seconds || 0))),
    };
  }

  const genresMap: Record<string, number> = {};
  for (const [k, v] of Object.entries(stats.genresMap || {})) {
    const num = Math.max(0, Math.floor(Number(v || 0)));
    if (k && num > 0) {
      genresMap[k.slice(0, 40)] = num;
    }
  }

  return {
    userId,
    totalListens: Math.max(0, Math.floor(Number(stats.totalListens || 0))),
    totalSecondsListened: Math.max(0, Math.floor(Number(stats.totalSecondsListened || 0))),
    songPlaysCount: Math.max(0, Math.floor(Number(stats.songPlaysCount || 0))),
    radioTuneInsCount: Math.max(0, Math.floor(Number(stats.radioTuneInsCount || 0))),
    podcastPlaysCount: Math.max(0, Math.floor(Number(stats.podcastPlaysCount || 0))),
    artistsMap: pruneWrappedRecordMap(artistsMap, 25),
    tracksMap: pruneWrappedRecordMap(tracksMap, 25),
    channelsMap: pruneWrappedRecordMap(channelsMap, 18),
    podcastsMap: pruneWrappedRecordMap(podcastsMap, 18),
    genresMap: pruneGenresMap(genresMap, 14),
    updatedAtMs: stats.updatedAtMs || Date.now(),
  };
}

export function loadLocalWrappedStats(userId = 'guest'): UserWrappedStats {
  try {
    const raw = localStorage.getItem(`${LOCAL_WRAPPED_PREFIX}${userId}`);
    if (!raw) return createEmptyWrappedStats(userId);
    const parsed = JSON.parse(raw) as Partial<UserWrappedStats>;
    return sanitizeWrappedStatsForStorage(
      { ...createEmptyWrappedStats(userId), ...parsed },
      userId
    );
  } catch {
    return createEmptyWrappedStats(userId);
  }
}

export function saveLocalWrappedStats(userId: string, stats: UserWrappedStats): void {
  try {
    localStorage.setItem(
      `${LOCAL_WRAPPED_PREFIX}${userId}`,
      JSON.stringify(sanitizeWrappedStatsForStorage(stats, userId))
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function mergeWrappedStats(a: UserWrappedStats, b: UserWrappedStats): UserWrappedStats {
  return (b.totalListens > a.totalListens ||
    b.totalSecondsListened > a.totalSecondsListened ||
    b.updatedAtMs > a.updatedAtMs)
    ? b
    : a;
}

export function subscribeMyWrappedStats(
  uid: string,
  onData: (stats: UserWrappedStats) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'users', uid, 'wrapped', 'summary'),
    (snap) => {
      if (!snap.exists()) {
        onData(loadLocalWrappedStats(uid));
        return;
      }
      const raw = snap.data();
      const cloud = sanitizeWrappedStatsForStorage(
        {
          userId: uid,
          totalListens: Number(raw.totalListens || 0),
          totalSecondsListened: Number(raw.totalSecondsListened || 0),
          songPlaysCount: Number(raw.songPlaysCount || 0),
          radioTuneInsCount: Number(raw.radioTuneInsCount || 0),
          podcastPlaysCount: Number(raw.podcastPlaysCount || 0),
          artistsMap: (raw.artistsMap as UserWrappedStats['artistsMap']) || {},
          tracksMap: (raw.tracksMap as UserWrappedStats['tracksMap']) || {},
          channelsMap: (raw.channelsMap as UserWrappedStats['channelsMap']) || {},
          podcastsMap: (raw.podcastsMap as UserWrappedStats['podcastsMap']) || {},
          genresMap: (raw.genresMap as Record<string, number>) || {},
          updatedAtMs: tsToMs(raw.updatedAt),
        },
        uid
      );
      const local = loadLocalWrappedStats(uid);
      const merged = mergeWrappedStats(local, cloud);
      saveLocalWrappedStats(uid, merged);
      onData(merged);
    },
    (error) => {
      console.warn('Wrapped subscription warning:', error);
    }
  );
}

export async function saveWrappedStatsToFirestore(
  uid: string,
  stats: UserWrappedStats
): Promise<void> {
  if (!auth.currentUser || auth.currentUser.uid !== uid) return;
  const clean = sanitizeWrappedStatsForStorage(stats, uid);
  try {
    await setDoc(doc(db, 'users', uid, 'wrapped', 'summary'), {
      userId: clean.userId,
      totalListens: clean.totalListens,
      totalSecondsListened: clean.totalSecondsListened,
      songPlaysCount: clean.songPlaysCount,
      radioTuneInsCount: clean.radioTuneInsCount,
      podcastPlaysCount: clean.podcastPlaysCount,
      artistsMap: clean.artistsMap,
      tracksMap: clean.tracksMap,
      channelsMap: clean.channelsMap,
      podcastsMap: clean.podcastsMap,
      genresMap: clean.genresMap,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal wrapped persistence
  }
}

export function applySongPlayToWrapped(
  prev: UserWrappedStats,
  track: AudioTrack,
  genreHint?: string
): UserWrappedStats {
  const artistName = (track.artistOrHost || track.ownerName || 'Artist').trim().slice(0, 80);
  const artistKey = artistName.toLowerCase().replace(/[^a-z0-9_-]/g, '_').slice(0, 64) || 'artist';
  const prevArtist = prev.artistsMap[artistKey] || { name: artistName, plays: 0, seconds: 0 };
  const prevTrack = prev.tracksMap[track.id] || {
    id: track.id,
    title: track.title.slice(0, 100),
    artist: artistName,
    plays: 0,
    seconds: 0,
  };
  const genresNext = { ...prev.genresMap };
  if (genreHint) {
    const g = genreHint.slice(0, 40);
    genresNext[g] = (genresNext[g] || 0) + 1;
  }
  return sanitizeWrappedStatsForStorage(
    {
      ...prev,
      totalListens: prev.totalListens + 1,
      songPlaysCount: prev.songPlaysCount + 1,
      artistsMap: {
        ...prev.artistsMap,
        [artistKey]: { ...prevArtist, name: artistName, plays: prevArtist.plays + 1 },
      },
      tracksMap: {
        ...prev.tracksMap,
        [track.id]: {
          ...prevTrack,
          title: track.title.slice(0, 100),
          artist: artistName,
          plays: prevTrack.plays + 1,
        },
      },
      genresMap: genresNext,
      updatedAtMs: Date.now(),
    },
    prev.userId
  );
}

export function applyRadioTuneInToWrapped(
  prev: UserWrappedStats,
  channel: RadioChannel
): UserWrappedStats {
  const prevCh = prev.channelsMap[channel.id] || {
    id: channel.id,
    name: channel.name.slice(0, 64),
    genre: (channel.genre || 'Electronic').slice(0, 40),
    plays: 0,
    seconds: 0,
  };
  const g = (channel.genre || 'Electronic').slice(0, 40);
  return sanitizeWrappedStatsForStorage(
    {
      ...prev,
      totalListens: prev.totalListens + 1,
      radioTuneInsCount: prev.radioTuneInsCount + 1,
      channelsMap: {
        ...prev.channelsMap,
        [channel.id]: {
          ...prevCh,
          name: channel.name.slice(0, 64),
          genre: g,
          plays: prevCh.plays + 1,
        },
      },
      genresMap: {
        ...prev.genresMap,
        [g]: (prev.genresMap[g] || 0) + 1,
      },
      updatedAtMs: Date.now(),
    },
    prev.userId
  );
}

export function applyPodcastPlayToWrapped(
  prev: UserWrappedStats,
  podcast: Podcast
): UserWrappedStats {
  const prevPod = prev.podcastsMap[podcast.id] || {
    id: podcast.id,
    title: podcast.title.slice(0, 100),
    ownerName: podcast.ownerName.slice(0, 80),
    category: (podcast.category || 'Podcast').slice(0, 60),
    plays: 0,
    seconds: 0,
  };
  const hostName = (podcast.ownerName || 'Host').trim().slice(0, 80);
  const hostKey = hostName.toLowerCase().replace(/[^a-z0-9_-]/g, '_').slice(0, 64) || 'host';
  const prevHost = prev.artistsMap[hostKey] || { name: hostName, plays: 0, seconds: 0 };
  const cat = (podcast.category || 'Podcast').slice(0, 40);
  return sanitizeWrappedStatsForStorage(
    {
      ...prev,
      totalListens: prev.totalListens + 1,
      podcastPlaysCount: prev.podcastPlaysCount + 1,
      podcastsMap: {
        ...prev.podcastsMap,
        [podcast.id]: {
          ...prevPod,
          title: podcast.title.slice(0, 100),
          ownerName: hostName,
          category: cat,
          plays: prevPod.plays + 1,
        },
      },
      artistsMap: {
        ...prev.artistsMap,
        [hostKey]: { ...prevHost, name: hostName, plays: prevHost.plays + 1 },
      },
      genresMap: {
        ...prev.genresMap,
        [cat]: (prev.genresMap[cat] || 0) + 1,
      },
      updatedAtMs: Date.now(),
    },
    prev.userId
  );
}

export function applyListeningSecondsToWrapped(
  prev: UserWrappedStats,
  secondsDelta: number,
  context: {
    track?: AudioTrack;
    channel?: RadioChannel;
    podcast?: Podcast;
  }
): UserWrappedStats {
  const add = Math.max(0, Math.floor(secondsDelta));
  if (add <= 0) return prev;
  const next: UserWrappedStats = {
    ...prev,
    totalSecondsListened: prev.totalSecondsListened + add,
    artistsMap: { ...prev.artistsMap },
    tracksMap: { ...prev.tracksMap },
    channelsMap: { ...prev.channelsMap },
    podcastsMap: { ...prev.podcastsMap },
    updatedAtMs: Date.now(),
  };

  if (context.track && context.track.channelId !== 'ads' && context.track.channelId !== 'podcast') {
    const t = context.track;
    const artistName = (t.artistOrHost || t.ownerName || 'Artist').trim().slice(0, 80);
    const artistKey =
      artistName.toLowerCase().replace(/[^a-z0-9_-]/g, '_').slice(0, 64) || 'artist';
    const existingArtist = next.artistsMap[artistKey] || { name: artistName, plays: 1, seconds: 0 };
    next.artistsMap[artistKey] = {
      ...existingArtist,
      seconds: existingArtist.seconds + add,
    };
    const existingTrack = next.tracksMap[t.id] || {
      id: t.id,
      title: t.title.slice(0, 100),
      artist: artistName,
      plays: 1,
      seconds: 0,
    };
    next.tracksMap[t.id] = {
      ...existingTrack,
      seconds: existingTrack.seconds + add,
    };
  }

  if (context.channel) {
    const ch = context.channel;
    const existingCh = next.channelsMap[ch.id] || {
      id: ch.id,
      name: ch.name.slice(0, 64),
      genre: (ch.genre || 'Electronic').slice(0, 40),
      plays: 1,
      seconds: 0,
    };
    next.channelsMap[ch.id] = {
      ...existingCh,
      seconds: existingCh.seconds + add,
    };
  }

  if (context.podcast) {
    const pod = context.podcast;
    const existingPod = next.podcastsMap[pod.id] || {
      id: pod.id,
      title: pod.title.slice(0, 100),
      ownerName: pod.ownerName.slice(0, 80),
      category: (pod.category || 'Podcast').slice(0, 60),
      plays: 1,
      seconds: 0,
    };
    next.podcastsMap[pod.id] = {
      ...existingPod,
      seconds: existingPod.seconds + add,
    };
  }

  return sanitizeWrappedStatsForStorage(next, prev.userId);
}

// ---------- Radio Owner LIVE Mic Broadcast (Everyone Hears + Track Paused) ----------

export function subscribeChannelLiveBroadcastState(
  channelId: string,
  onData: (state: ChannelLiveBroadcastState | null) => void
): Unsubscribe {
  const path = `channels/${channelId}/liveBroadcast/state`;
  return onSnapshot(
    doc(db, 'channels', channelId, 'liveBroadcast', 'state'),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const raw = snap.data();
      onData({
        channelId: String(raw.channelId || channelId),
        channelIsPublic: Boolean(raw.channelIsPublic),
        ownerId: String(raw.ownerId || ''),
        sessionId: String(raw.sessionId || ''),
        isLive: Boolean(raw.isLive),
        startedAtMs: tsToMs(raw.startedAt),
        updatedAtMs: tsToMs(raw.updatedAt),
      });
    },
    (error) => {
      console.warn(`Live broadcast state warning on ${path}:`, error);
    }
  );
}

export function subscribeChannelLiveBroadcastChunks(
  channelId: string,
  channelIsPublic: boolean,
  ownerId: string,
  isDompinator: boolean,
  sessionId: string,
  onChunks: (chunks: LiveBroadcastChunk[]) => void
): Unsubscribe {
  const path = `channels/${channelId}/liveBroadcastChunks`;
  const q =
    isDompinator || (auth.currentUser && auth.currentUser.uid === ownerId)
      ? collection(db, 'channels', channelId, 'liveBroadcastChunks')
      : channelIsPublic
      ? query(
          collection(db, 'channels', channelId, 'liveBroadcastChunks'),
          where('channelIsPublic', '==', true)
        )
      : query(
          collection(db, 'channels', channelId, 'liveBroadcastChunks'),
          where('ownerId', '==', ownerId)
        );

  return onSnapshot(
    q,
    (snap) => {
      const list: LiveBroadcastChunk[] = snap.docs
        .map((d) => {
          const raw = d.data();
          return {
            id: d.id,
            channelId: String(raw.channelId || channelId),
            channelIsPublic: Boolean(raw.channelIsPublic),
            ownerId: String(raw.ownerId || ownerId),
            sessionId: String(raw.sessionId || ''),
            seq: Number(raw.seq || 0),
            sampleRate: Number(raw.sampleRate || 16000),
            dataBase64: String(raw.dataBase64 || ''),
            createdAtMs: tsToMs(raw.createdAt),
          };
        })
        .filter((c) => c.sessionId === sessionId && c.dataBase64.length > 0)
        .sort((a, b) => a.seq - b.seq);
      onChunks(list);
    },
    (error) => {
      console.warn(`Live broadcast chunks warning on ${path}:`, error);
    }
  );
}

export async function startChannelLiveBroadcast(
  channel: RadioChannel,
  user: User
): Promise<string> {
  if (channel.ownerId !== user.uid) {
    throw new Error('Only the radio owner can start a LIVE Mic broadcast.');
  }
  const sessionId = makeId('mic');
  const statePath = `channels/${channel.id}/liveBroadcast/state`;
  try {
    const oldChunks = await getDocs(
      query(
        collection(db, 'channels', channel.id, 'liveBroadcastChunks'),
        where('ownerId', '==', user.uid)
      )
    ).catch(() => null);
    if (oldChunks && !oldChunks.empty) {
      await commitDeletesChunked(oldChunks.docs.map((d) => d.ref)).catch(() => {
        // Non-fatal cleanup
      });
    }

    await setDoc(doc(db, 'channels', channel.id, 'liveBroadcast', 'state'), {
      channelId: channel.id,
      channelIsPublic: channel.isPublic,
      ownerId: user.uid,
      sessionId,
      isLive: true,
      startedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return sessionId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, statePath);
  }
}

export async function sendLiveBroadcastChunk(
  channel: RadioChannel,
  user: User,
  sessionId: string,
  seq: number,
  sampleRate: number,
  dataBase64: string
): Promise<void> {
  if (channel.ownerId !== user.uid || !dataBase64) return;
  const chunkId = `${sessionId}_${seq}`;
  try {
    await setDoc(doc(db, 'channels', channel.id, 'liveBroadcastChunks', chunkId), {
      id: chunkId,
      channelId: channel.id,
      channelIsPublic: channel.isPublic,
      ownerId: user.uid,
      sessionId,
      seq: Math.max(0, Math.floor(seq)),
      sampleRate: Math.max(8000, Math.min(48000, Math.round(sampleRate))),
      dataBase64: dataBase64.slice(0, 249000),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal drop if network drops a single frame
  }
}

export async function stopChannelLiveBroadcast(
  channel: RadioChannel,
  user: User,
  sessionId: string
): Promise<void> {
  if (channel.ownerId !== user.uid) return;
  try {
    await setDoc(doc(db, 'channels', channel.id, 'liveBroadcast', 'state'), {
      channelId: channel.id,
      channelIsPublic: channel.isPublic,
      ownerId: user.uid,
      sessionId: sessionId || makeId('mic'),
      isLive: false,
      startedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const oldChunks = await getDocs(
      query(
        collection(db, 'channels', channel.id, 'liveBroadcastChunks'),
        where('ownerId', '==', user.uid)
      )
    ).catch(() => null);
    if (oldChunks && !oldChunks.empty) {
      await commitDeletesChunked(oldChunks.docs.map((d) => d.ref)).catch(() => {
        // Ignore cleanup failures
      });
    }
  } catch {
    // Non-fatal stop update
  }
}

// ---------- WRAPPED-Compare Privacy-Preserving Hashed Taste Vectors ----------

async function sha256Prefix12(raw: string): Promise<string> {
  const normalized = raw.trim().toLowerCase();
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(normalized));
      const bytes = Array.from(new Uint8Array(buf)).slice(0, 6);
      return bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
    }
  } catch {
    // Fallback deterministic FNV-1a 48-bit hex
  }
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < normalized.length; i++) {
    const c = normalized.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0)
    .toString(16)
    .padStart(8, '0')}`.slice(0, 12);
}

export async function buildHashedTasteProfile(
  uid: string,
  stats: UserWrappedStats
): Promise<UserTasteProfile> {
  const rawVector: Record<string, number> = {};

  const topArtists = Object.values(stats.artistsMap || {})
    .sort((a, b) => b.plays * 3 + b.seconds / 60 - (a.plays * 3 + a.seconds / 60))
    .slice(0, 25);
  const topTracks = Object.values(stats.tracksMap || {})
    .sort((a, b) => b.plays * 3 + b.seconds / 60 - (a.plays * 3 + a.seconds / 60))
    .slice(0, 25);
  const topGenres = Object.entries(stats.genresMap || {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, 15);

  await Promise.all([
    ...topArtists.map(async (a) => {
      const h = await sha256Prefix12(`artist:${a.name}`);
      const w = Math.max(0.1, a.plays * 3 + a.seconds / 60);
      rawVector[`a_${h}`] = (rawVector[`a_${h}`] || 0) + w;
    }),
    ...topTracks.map(async (t) => {
      const h = await sha256Prefix12(`track:${t.id}`);
      const w = Math.max(0.1, t.plays * 3 + t.seconds / 60);
      rawVector[`t_${h}`] = (rawVector[`t_${h}`] || 0) + w;
    }),
    ...topGenres.map(async ([genre, score]) => {
      const h = await sha256Prefix12(`genre:${genre}`);
      const w = Math.max(0.1, Number(score || 0) * 2);
      rawVector[`g_${h}`] = (rawVector[`g_${h}`] || 0) + w;
    }),
  ]);

  // Normalize per bucket so stored map exposes zero raw counts or identities
  const vectorHashes: Record<string, number> = {};
  for (const prefix of ['a_', 't_', 'g_']) {
    const entries = Object.entries(rawVector).filter(([k]) => k.startsWith(prefix));
    const norm = Math.sqrt(entries.reduce((acc, [, v]) => acc + v * v, 0));
    if (norm > 0) {
      for (const [k, v] of entries) {
        vectorHashes[k] = Number((v / norm).toFixed(4));
      }
    }
  }

  return {
    userId: uid,
    vectorHashes,
    hasData: Object.keys(vectorHashes).length > 0 && stats.totalListens > 0,
    updatedAtMs: Date.now(),
  };
}

export async function syncMyTasteProfile(uid: string, stats: UserWrappedStats): Promise<void> {
  if (!auth.currentUser || auth.currentUser.uid !== uid) return;
  try {
    const hashed = await buildHashedTasteProfile(uid, stats);
    await setDoc(doc(db, 'tasteProfiles', uid), {
      userId: uid,
      vectorHashes: hashed.vectorHashes,
      hasData: hashed.hasData,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal hashed taste sync
  }
}

export async function fetchUserTasteProfile(targetUid: string): Promise<UserTasteProfile | null> {
  try {
    const snap = await getDoc(doc(db, 'tasteProfiles', targetUid));
    if (!snap.exists()) return null;
    const raw = snap.data();
    const rawVec =
      raw.vectorHashes && typeof raw.vectorHashes === 'object'
        ? (raw.vectorHashes as Record<string, unknown>)
        : {};
    const vectorHashes: Record<string, number> = {};
    for (const [k, v] of Object.entries(rawVec)) {
      const num = Number(v);
      if (Number.isFinite(num) && num > 0) {
        vectorHashes[k] = num;
      }
    }
    return {
      userId: String(raw.userId || targetUid),
      vectorHashes,
      hasData: Boolean(raw.hasData) && Object.keys(vectorHashes).length > 0,
      updatedAtMs: tsToMs(raw.updatedAt),
    };
  } catch {
    return null;
  }
}

function bucketCosineSimilarity(
  vecA: Record<string, number>,
  vecB: Record<string, number>,
  prefix: string
): { hasBoth: boolean; score: number } {
  const keysA = Object.keys(vecA).filter((k) => k.startsWith(prefix));
  const keysB = Object.keys(vecB).filter((k) => k.startsWith(prefix));
  if (keysA.length === 0 || keysB.length === 0) {
    return { hasBoth: false, score: 0 };
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (const k of keysA) {
    const va = vecA[k] || 0;
    normA += va * va;
    if (vecB[k]) {
      dot += va * vecB[k];
    }
  }
  for (const k of keysB) {
    const vb = vecB[k] || 0;
    normB += vb * vb;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return {
    hasBoth: true,
    score: denom > 0 ? Math.max(0, Math.min(1, dot / denom)) : 0,
  };
}

export function computeTasteSimilarityPercent(
  mine: UserTasteProfile,
  theirs: UserTasteProfile
): number {
  const artists = bucketCosineSimilarity(mine.vectorHashes, theirs.vectorHashes, 'a_');
  const tracks = bucketCosineSimilarity(mine.vectorHashes, theirs.vectorHashes, 't_');
  const genres = bucketCosineSimilarity(mine.vectorHashes, theirs.vectorHashes, 'g_');

  const weights: Array<{ active: boolean; w: number; score: number }> = [
    { active: artists.hasBoth, w: 0.45, score: artists.score },
    { active: tracks.hasBoth, w: 0.30, score: tracks.score },
    { active: genres.hasBoth, w: 0.25, score: genres.score },
  ];

  let totalWeight = 0;
  let weightedSum = 0;
  for (const item of weights) {
    if (item.active) {
      totalWeight += item.w;
      weightedSum += item.w * item.score;
    }
  }

  if (totalWeight <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((weightedSum / totalWeight) * 100)));
}

const VALID_DOC_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

export async function fetchUserProfileById(uid: string): Promise<UserProfile | null> {
  const cleanId = uid.trim();
  if (!VALID_DOC_ID_RE.test(cleanId)) return null;
  try {
    const snap = await getDoc(doc(db, 'users', cleanId));
    if (!snap.exists()) return null;
    return mapUserDoc(snap.id, snap.data());
  } catch {
    return null;
  }
}

export async function fetchChannelById(channelId: string): Promise<RadioChannel | null> {
  const cleanId = channelId.trim();
  if (!VALID_DOC_ID_RE.test(cleanId)) return null;
  try {
    const snap = await getDoc(doc(db, 'channels', cleanId));
    if (!snap.exists()) return null;
    return mapChannelDoc(snap.id, snap.data());
  } catch {
    return null;
  }
}

export async function fetchTrackById(trackId: string): Promise<AudioTrack | null> {
  const cleanId = trackId.trim();
  if (!VALID_DOC_ID_RE.test(cleanId)) return null;
  try {
    const snap = await getDoc(doc(db, 'tracks', cleanId));
    if (!snap.exists()) return null;
    return mapTrackDoc(snap.id, snap.data());
  } catch {
    return null;
  }
}

export async function fetchPodcastById(podcastId: string): Promise<Podcast | null> {
  const cleanId = podcastId.trim();
  if (!VALID_DOC_ID_RE.test(cleanId)) return null;
  try {
    const snap = await getDoc(doc(db, 'podcasts', cleanId));
    if (!snap.exists()) return null;
    return mapPodcastDoc(snap.id, snap.data());
  } catch {
    return null;
  }
}

// ---------- Song Likes & Dislikes ----------

export function subscribeMySongReactions(
  uid: string,
  onData: (reactions: Record<string, SongReactionRecord>) => void
): Unsubscribe {
  const path = `users/${uid}/songReactions`;
  const q = query(collection(db, 'users', uid, 'songReactions'), where('userId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const map: Record<string, SongReactionRecord> = {};
      snap.docs.forEach((docSnap) => {
        const d = docSnap.data();
        const rx = d.reaction === 'like' || d.reaction === 'dislike' ? d.reaction : null;
        if (!rx) return;
        map[docSnap.id] = {
          trackId: String(d.trackId || docSnap.id),
          userId: String(d.userId || uid),
          reaction: rx,
          updatedAtMs: tsToMs(d.updatedAt),
        };
      });
      onData(map);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function setSongReaction(
  uid: string,
  trackId: string,
  nextReaction: SongReactionValue | null
): Promise<{ likeCount: number; dislikeCount: number; reaction: SongReactionValue | null } | null> {
  const cleanTrackId = trackId.trim();
  if (!VALID_DOC_ID_RE.test(cleanTrackId)) return null;
  const reactionPath = `users/${uid}/songReactions/${cleanTrackId}`;
  try {
    const reactionRef = doc(db, 'users', uid, 'songReactions', cleanTrackId);
    const trackRef = doc(db, 'tracks', cleanTrackId);
    let result: { likeCount: number; dislikeCount: number; reaction: SongReactionValue | null } | null = null;
    await runTransaction(db, async (tx) => {
      const [reactionSnap, trackSnap] = await Promise.all([tx.get(reactionRef), tx.get(trackRef)]);
      if (!trackSnap.exists()) {
        return;
      }
      const prevRaw = reactionSnap.exists() ? reactionSnap.data().reaction : null;
      const prevReaction: SongReactionValue | null =
        prevRaw === 'like' || prevRaw === 'dislike' ? prevRaw : null;

      let likeCount = Math.max(0, Number(trackSnap.data().likeCount || 0));
      let dislikeCount = Math.max(0, Number(trackSnap.data().dislikeCount || 0));

      if (prevReaction === nextReaction) {
        result = { likeCount, dislikeCount, reaction: prevReaction };
        return;
      }

      if (nextReaction === null) {
        tx.delete(reactionRef);
        let shouldUpdateTrack = false;
        if (prevReaction === 'like' && likeCount > 0) {
          likeCount -= 1;
          shouldUpdateTrack = true;
        } else if (prevReaction === 'dislike' && dislikeCount > 0) {
          dislikeCount -= 1;
          shouldUpdateTrack = true;
        }
        if (shouldUpdateTrack) {
          tx.update(trackRef, {
            likeCount,
            dislikeCount,
            updatedAt: serverTimestamp(),
          });
        }
        result = { likeCount, dislikeCount, reaction: null };
        return;
      }

      if (nextReaction === 'like') {
        likeCount += 1;
        if (prevReaction === 'dislike' && dislikeCount > 0) {
          dislikeCount -= 1;
        }
      } else {
        dislikeCount += 1;
        if (prevReaction === 'like' && likeCount > 0) {
          likeCount -= 1;
        }
      }

      tx.set(reactionRef, {
        trackId: cleanTrackId,
        userId: uid,
        reaction: nextReaction,
        updatedAt: serverTimestamp(),
      });
      tx.update(trackRef, {
        likeCount,
        dislikeCount,
        updatedAt: serverTimestamp(),
      });
      result = { likeCount, dislikeCount, reaction: nextReaction };
    });
    return result;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, reactionPath);
    return null;
  }
}

// ---------- Continue Listening & Auto-Resume ----------

function listenProgressStorageKey(uid?: string | null): string {
  return `dompify_listen_progress_v1_${uid && uid.trim() ? uid.trim() : 'guest'}`;
}

export function loadLocalListenProgress(uid?: string | null): ListenProgressRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(listenProgressStorageKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is ListenProgressRecord =>
          Boolean(item) &&
          typeof item.itemId === 'string' &&
          (item.itemType === 'song' || item.itemType === 'podcast_episode') &&
          typeof item.positionSeconds === 'number' &&
          typeof item.durationSeconds === 'number' &&
          item.durationSeconds > 0
      )
      .sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0))
      .slice(0, 30);
  } catch {
    return [];
  }
}

export function saveLocalListenProgress(
  uid: string | null | undefined,
  records: ListenProgressRecord[]
): void {
  if (typeof window === 'undefined') return;
  try {
    const trimmed = [...records]
      .sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0))
      .slice(0, 30);
    window.localStorage.setItem(listenProgressStorageKey(uid), JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota issues
  }
}

export function subscribeMyListenProgress(
  uid: string,
  onData: (records: ListenProgressRecord[]) => void
): Unsubscribe {
  const path = `users/${uid}/listenProgress`;
  const q = query(collection(db, 'users', uid, 'listenProgress'), where('userId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const list: ListenProgressRecord[] = snap.docs
        .map((docSnap) => {
          const d = docSnap.data();
          const itemType: ListenProgressItemType =
            d.itemType === 'podcast_episode' ? 'podcast_episode' : 'song';
          return {
            itemId: String(d.itemId || docSnap.id),
            userId: String(d.userId || uid),
            itemType,
            title: String(d.title || 'Untitled'),
            subtitle: d.subtitle ? String(d.subtitle) : undefined,
            podcastId: d.podcastId ? String(d.podcastId) : undefined,
            episodeNumber:
              d.episodeNumber !== undefined ? Number(d.episodeNumber) : undefined,
            coverImageURL: d.coverImageURL ? String(d.coverImageURL) : undefined,
            positionSeconds: Math.max(0, Number(d.positionSeconds || 0)),
            durationSeconds: Math.max(1, Number(d.durationSeconds || 1)),
            updatedAtMs: tsToMs(d.updatedAt),
          };
        })
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
        .slice(0, 30);
      saveLocalListenProgress(uid, list);
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function saveListenProgress(
  uid: string,
  record: Omit<ListenProgressRecord, 'userId' | 'updatedAtMs'>
): Promise<void> {
  const cleanItemId = record.itemId.trim();
  if (!VALID_DOC_ID_RE.test(cleanItemId)) return;
  if (!Number.isFinite(record.durationSeconds) || record.durationSeconds <= 0) return;
  const clampedPos = Math.max(0, Math.min(record.durationSeconds, Number(record.positionSeconds || 0)));
  const path = `users/${uid}/listenProgress/${cleanItemId}`;
  try {
    const payload: Record<string, unknown> = {
      itemId: cleanItemId,
      userId: uid,
      itemType: record.itemType,
      title: record.title.trim().slice(0, 120) || 'Untitled',
      positionSeconds: Math.round(clampedPos * 10) / 10,
      durationSeconds: Math.round(record.durationSeconds * 10) / 10,
      updatedAt: serverTimestamp(),
    };
    if (record.subtitle?.trim()) {
      payload.subtitle = record.subtitle.trim().slice(0, 120);
    }
    if (record.podcastId?.trim()) {
      payload.podcastId = record.podcastId.trim().slice(0, 128);
    }
    if (typeof record.episodeNumber === 'number' && Number.isFinite(record.episodeNumber) && record.episodeNumber >= 0) {
      payload.episodeNumber = Math.floor(record.episodeNumber);
    }
    if (record.coverImageURL && record.coverImageURL.length <= 150000) {
      payload.coverImageURL = record.coverImageURL;
    }
    await setDoc(doc(db, 'users', uid, 'listenProgress', cleanItemId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function clearListenProgress(uid: string, itemId: string): Promise<void> {
  const cleanItemId = itemId.trim();
  if (!VALID_DOC_ID_RE.test(cleanItemId)) return;
  const path = `users/${uid}/listenProgress/${cleanItemId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'listenProgress', cleanItemId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------- Personal Playlists (No 4-song minimum; shareable via ?playlist=<id>) ----------

function mapPlaylistDoc(id: string, d: Record<string, unknown>): UserPlaylist {
  return {
    id,
    ownerId: String(d.ownerId || ''),
    ownerName: String(d.ownerName || 'Listener'),
    title: String(d.title || 'Untitled Playlist'),
    description: d.description ? String(d.description) : undefined,
    coverImageURL: d.coverImageURL ? String(d.coverImageURL) : undefined,
    trackIds: Array.isArray(d.trackIds)
      ? d.trackIds.map(String).filter(Boolean).slice(0, 200)
      : [],
    isPublic: d.isPublic !== false,
    createdAtMs: tsToMs(d.createdAt),
    updatedAtMs: tsToMs(d.updatedAt),
  };
}

export function subscribeMyPlaylists(
  uid: string,
  onData: (playlists: UserPlaylist[]) => void
): Unsubscribe {
  const path = 'playlists';
  const q = query(collection(db, 'playlists'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((docSnap) => mapPlaylistDoc(docSnap.id, docSnap.data()))
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function createUserPlaylist(
  owner: { uid: string; username: string },
  input: {
    title: string;
    description?: string;
    coverImageURL?: string;
    trackIds?: string[];
    isPublic?: boolean;
  }
): Promise<UserPlaylist> {
  const cleanTitle = input.title.trim().slice(0, 80);
  if (cleanTitle.length < 2) {
    throw new Error('Playlist name must be at least 2 characters.');
  }
  const cleanDesc = (input.description || '').trim().slice(0, 300);
  const uniqueTracks = Array.from(
    new Set((input.trackIds || []).map((id) => id.trim()).filter(Boolean))
  ).slice(0, 200);
  const id = makeId('pl');
  const path = `playlists/${id}`;
  const isPublic = input.isPublic !== false;
  try {
    const payload: Record<string, unknown> = {
      id,
      ownerId: owner.uid,
      ownerName: owner.username.trim().slice(0, 80) || 'Listener',
      title: cleanTitle,
      trackIds: uniqueTracks,
      isPublic,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (cleanDesc) payload.description = cleanDesc;
    if (input.coverImageURL && input.coverImageURL.length <= 150000) {
      payload.coverImageURL = input.coverImageURL;
    }
    await setDoc(doc(db, 'playlists', id), payload);
    const now = Date.now();
    return {
      id,
      ownerId: owner.uid,
      ownerName: owner.username.trim().slice(0, 80) || 'Listener',
      title: cleanTitle,
      description: cleanDesc || undefined,
      coverImageURL: input.coverImageURL,
      trackIds: uniqueTracks,
      isPublic,
      createdAtMs: now,
      updatedAtMs: now,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
    throw error;
  }
}

export async function updateUserPlaylist(
  playlistId: string,
  updates: {
    title?: string;
    description?: string;
    coverImageURL?: string;
    trackIds?: string[];
    isPublic?: boolean;
  }
): Promise<void> {
  const cleanId = playlistId.trim();
  const path = `playlists/${cleanId}`;
  try {
    const payload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (updates.title !== undefined) {
      const cleanTitle = updates.title.trim().slice(0, 80);
      if (cleanTitle.length < 2) {
        throw new Error('Playlist name must be at least 2 characters.');
      }
      payload.title = cleanTitle;
    }
    if (updates.description !== undefined) {
      payload.description = updates.description.trim().slice(0, 300);
    }
    if (updates.coverImageURL !== undefined && updates.coverImageURL.length <= 150000) {
      payload.coverImageURL = updates.coverImageURL;
    }
    if (updates.trackIds !== undefined) {
      payload.trackIds = Array.from(
        new Set(updates.trackIds.map((id) => id.trim()).filter(Boolean))
      ).slice(0, 200);
    }
    if (updates.isPublic !== undefined) {
      payload.isPublic = Boolean(updates.isPublic);
    }
    await updateDoc(doc(db, 'playlists', cleanId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
    throw error;
  }
}

export async function addTrackToUserPlaylist(
  playlist: UserPlaylist,
  trackId: string
): Promise<boolean> {
  const cleanTrackId = trackId.trim();
  if (!cleanTrackId) return false;
  if (playlist.trackIds.includes(cleanTrackId)) return false;
  if (playlist.trackIds.length >= 200) {
    throw new Error('Playlist reached the maximum of 200 songs.');
  }
  await updateUserPlaylist(playlist.id, {
    trackIds: [...playlist.trackIds, cleanTrackId],
  });
  return true;
}

export async function removeTrackFromUserPlaylist(
  playlist: UserPlaylist,
  trackId: string
): Promise<void> {
  const nextIds = playlist.trackIds.filter((id) => id !== trackId);
  await updateUserPlaylist(playlist.id, { trackIds: nextIds });
}

export async function deleteUserPlaylist(playlistId: string): Promise<void> {
  const cleanId = playlistId.trim();
  const path = `playlists/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'playlists', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
    throw error;
  }
}

export async function fetchUserPlaylistById(playlistId: string): Promise<UserPlaylist | null> {
  const cleanId = playlistId.trim();
  if (!VALID_DOC_ID_RE.test(cleanId)) return null;
  try {
    const snap = await getDoc(doc(db, 'playlists', cleanId));
    if (!snap.exists()) return null;
    return mapPlaylistDoc(snap.id, snap.data());
  } catch {
    return null;
  }
}

// ============================================================================
// AI Generated Songs (+ Create Studio; unkept songs expire after 24 hours)
// ============================================================================

function mapAiSongDoc(id: string, d: Record<string, unknown>): AiGeneratedSong {
  return {
    id,
    userId: String(d.userId || ''),
    title: String(d.title || 'Untitled AI Track'),
    prompt: String(d.prompt || ''),
    lyrics: String(d.lyrics || ''),
    vocalLanguage: String(d.vocalLanguage || 'sv'),
    modelId: String(d.modelId || 'acestep-v15-xl-turbo'),
    durationSeconds: Number(d.durationSeconds || 0),
    bpm: Math.max(0, Math.round(Number(d.bpm || 0))),
    seed: String(d.seed || '-1'),
    fileName: String(d.fileName || 'ai_song.mp3'),
    mimeType: String(d.mimeType || 'audio/mpeg'),
    fileSizeBytes: Math.max(0, Math.round(Number(d.fileSizeBytes || 0))),
    storageMode: d.storageMode === 'local_indexeddb' ? 'local_indexeddb' : 'firestore_chunks',
    chunkCount: Math.max(0, Math.round(Number(d.chunkCount || 0))),
    isKept: d.isKept === true,
    expiresAtMs: Number(d.expiresAtMs || 0),
    publishedTrackId: d.publishedTrackId ? String(d.publishedTrackId) : undefined,
    createdAtMs: tsToMs(d.createdAt),
    updatedAtMs: tsToMs(d.updatedAt),
  };
}

function normalizeAiMimeType(mime: string, fileName: string): string {
  const lower = (mime || '').toLowerCase();
  if (lower.includes('flac') || fileName.toLowerCase().endsWith('.flac')) return 'audio/flac';
  if (lower.includes('wav') || fileName.toLowerCase().endsWith('.wav')) return 'audio/wav';
  if (lower.includes('mp4') || lower.includes('m4a') || fileName.toLowerCase().endsWith('.m4a')) return 'audio/mp4';
  if (lower === 'audio/mp3') return 'audio/mp3';
  return 'audio/mpeg';
}

export function subscribeMyAiSongs(
  uid: string,
  onData: (songs: AiGeneratedSong[]) => void
): Unsubscribe {
  const path = `users/${uid}/aiSongs`;
  const q = query(collection(db, 'users', uid, 'aiSongs'), where('userId', '==', uid), limit(60));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((docSnap) => mapAiSongDoc(docSnap.id, docSnap.data()))
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function saveGeneratedAiSong(
  uid: string,
  input: {
    title: string;
    prompt: string;
    lyrics: string;
    vocalLanguage: string;
    modelId: string;
    durationSeconds: number;
    bpm: number;
    seed: string;
    blob: Blob;
    fileName: string;
    mimeType: string;
  }
): Promise<AiGeneratedSong> {
  const songId = makeId('aisong');
  const cleanTitle = input.title.trim().slice(0, 100) || 'Untitled AI Track';
  const cleanPrompt = input.prompt.trim().slice(0, 1000) || 'music';
  const cleanLyrics = input.lyrics.slice(0, 20000);
  const cleanLang = (input.vocalLanguage || 'sv').trim().slice(0, 16) || 'sv';
  const cleanModel = (input.modelId || 'acestep-v15-xl-turbo').trim().slice(0, 64);
  const cleanSeed = (input.seed || '-1').trim().slice(0, 32);
  const cleanFileName = (input.fileName || 'ai_song.mp3').slice(0, 140).padEnd(5, '0');
  const normalizedMime = normalizeAiMimeType(input.mimeType, cleanFileName);
  const file = new File([input.blob], cleanFileName, { type: normalizedMime });
  const durationSeconds = Math.max(0, Math.min(600, Number(input.durationSeconds || 0)));
  const bpm = Math.max(0, Math.min(300, Math.round(Number(input.bpm || 0))));
  const now = Date.now();
  const expiresAtMs = now + AI_SONG_EXPIRY_MS;

  await saveAudioBlobLocally(`ai_${songId}`, input.blob);

  const chunks = await fileToBase64Chunks(file);
  const canUseFirestoreChunks =
    input.blob.size <= MAX_FIRESTORE_AUDIO_BYTES &&
    chunks.length > 0 &&
    chunks.length <= MAX_FIRESTORE_CHUNKS;

  const storageMode: AiGeneratedSong['storageMode'] = canUseFirestoreChunks
    ? 'firestore_chunks'
    : 'local_indexeddb';
  const chunkCount = canUseFirestoreChunks ? chunks.length : 0;
  const docPath = `users/${uid}/aiSongs/${songId}`;

  try {
    await setDoc(doc(db, 'users', uid, 'aiSongs', songId), {
      id: songId,
      userId: uid,
      title: cleanTitle,
      prompt: cleanPrompt,
      lyrics: cleanLyrics,
      vocalLanguage: cleanLang,
      modelId: cleanModel,
      durationSeconds,
      bpm,
      seed: cleanSeed,
      fileName: cleanFileName,
      mimeType: normalizedMime,
      fileSizeBytes: Math.max(0, Math.min(68157440, input.blob.size)),
      storageMode,
      chunkCount,
      isKept: false,
      expiresAtMs,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (canUseFirestoreChunks) {
      const BATCH_SIZE = 5;
      for (let i = 0; i < chunks.length; i += BATCH_SIZE) {
        const batch = writeBatch(db);
        for (let j = i; j < Math.min(i + BATCH_SIZE, chunks.length); j++) {
          const chunkId = `chunk_${j}`;
          batch.set(doc(db, 'users', uid, 'aiSongs', songId, 'chunks', chunkId), {
            songId,
            userId: uid,
            index: j,
            dataBase64: chunks[j],
          });
        }
        await batch.commit();
      }
    }

    return {
      id: songId,
      userId: uid,
      title: cleanTitle,
      prompt: cleanPrompt,
      lyrics: cleanLyrics,
      vocalLanguage: cleanLang,
      modelId: cleanModel,
      durationSeconds,
      bpm,
      seed: cleanSeed,
      fileName: cleanFileName,
      mimeType: normalizedMime,
      fileSizeBytes: input.blob.size,
      storageMode,
      chunkCount,
      isKept: false,
      expiresAtMs,
      createdAtMs: now,
      updatedAtMs: now,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
    throw error;
  }
}

export async function setAiSongKept(
  uid: string,
  songId: string,
  keep: boolean
): Promise<void> {
  const path = `users/${uid}/aiSongs/${songId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'aiSongs', songId), {
      isKept: keep,
      expiresAtMs: keep ? 0 : Date.now() + AI_SONG_EXPIRY_MS,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
    throw error;
  }
}

export async function renameAiSong(
  uid: string,
  songId: string,
  title: string
): Promise<void> {
  const cleanTitle = title.trim().slice(0, 100);
  if (!cleanTitle) throw new Error('Title cannot be empty.');
  const path = `users/${uid}/aiSongs/${songId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'aiSongs', songId), {
      title: cleanTitle,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
    throw error;
  }
}

export async function deleteAiSong(uid: string, songId: string): Promise<void> {
  const path = `users/${uid}/aiSongs/${songId}`;
  try {
    const chunksSnap = await getDocs(collection(db, 'users', uid, 'aiSongs', songId, 'chunks'));
    const chunkRefs = chunksSnap.docs.map((c) => c.ref);
    for (let i = 0; i < chunkRefs.length; i += 250) {
      const batch = writeBatch(db);
      chunkRefs.slice(i, i + 250).forEach((ref) => batch.delete(ref));
      await batch.commit();
    }
    await deleteDoc(doc(db, 'users', uid, 'aiSongs', songId));
    await deleteLocalAudioBlob(`ai_${songId}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
    throw error;
  }
}

export async function cleanupExpiredAiSongs(uid: string): Promise<number> {
  try {
    const q = query(
      collection(db, 'users', uid, 'aiSongs'),
      where('userId', '==', uid),
      where('isKept', '==', false),
      limit(50)
    );
    const snap = await getDocs(q);
    const now = Date.now();
    let deletedCount = 0;
    for (const docSnap of snap.docs) {
      const d = docSnap.data();
      const expiresAtMs = Number(d.expiresAtMs || 0);
      if (expiresAtMs > 0 && expiresAtMs <= now) {
        await deleteAiSong(uid, docSnap.id);
        deletedCount++;
      }
    }
    return deletedCount;
  } catch {
    return 0;
  }
}

export async function resolveAiSongAudioBlob(song: AiGeneratedSong): Promise<Blob | null> {
  const cached = await getLocalAudioBlob(`ai_${song.id}`);
  if (cached && cached.size > 0) {
    return cached;
  }
  if (song.storageMode !== 'firestore_chunks' || song.chunkCount <= 0) {
    return null;
  }
  try {
    const q = query(
      collection(db, 'users', song.userId, 'aiSongs', song.id, 'chunks'),
      where('userId', '==', song.userId)
    );
    const snap = await getDocs(q);
    if (snap.empty) return null;
    const sorted = snap.docs
      .map((d) => ({
        index: Number(d.data().index || 0),
        dataBase64: String(d.data().dataBase64 || ''),
      }))
      .sort((a, b) => a.index - b.index);
    const blob = base64ChunksToBlob(
      sorted.map((c) => c.dataBase64),
      song.mimeType || 'audio/mpeg'
    );
    if (blob.size > 0) {
      await saveAudioBlobLocally(`ai_${song.id}`, blob);
      return blob;
    }
    return null;
  } catch {
    return null;
  }
}

export async function publishAiSongToDompify(
  user: User,
  profile: UserProfile,
  song: AiGeneratedSong,
  options?: { title?: string; artist?: string; visibility?: TrackVisibility }
): Promise<AudioTrack> {
  const blob = await resolveAiSongAudioBlob(song);
  if (!blob) {
    throw new Error('Audio data could not be loaded for publishing.');
  }
  const mp3Name = song.fileName.toLowerCase().endsWith('.mp3')
    ? song.fileName
    : `${song.fileName.replace(/\.[^.]+$/, '')}.mp3`;
  const file = new File([blob], mp3Name, { type: 'audio/mpeg' });
  const track = await uploadSongToProfile(
    user,
    profile,
    file,
    (options?.title || song.title).trim(),
    (options?.artist || profile.username).trim(),
    options?.visibility || 'public'
  );
  if (song.lyrics && song.lyrics.trim()) {
    await updateTrackDetails(track, {
      title: track.title,
      artistOrHost: track.artistOrHost,
      visibility: track.visibility,
      lyrics: song.lyrics.trim(),
    });
    track.lyrics = song.lyrics.trim();
  }
  await updateDoc(doc(db, 'users', user.uid, 'aiSongs', song.id), {
    publishedTrackId: track.id,
    isKept: true,
    updatedAt: serverTimestamp(),
  });
  return track;
}




