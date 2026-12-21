import React, { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { auth, testConnection } from './lib/firebase';
import { unlockAudioOnGesture } from './lib/audioUnlock';
import { liveMicBroadcaster, liveMicStreamPlayer } from './lib/liveMicAudio';
import {
  clearShareLinkFromLocation,
  parseShareLinkFromLocation,
  type ParsedShareLink,
} from './lib/shareLinks';
import { adToAudioTrack, computeUniversalSyncState } from './lib/universalSync';
import {
  ACTIVE_LISTENER_TTL_MS,
  addAdToChannel,
  applyListeningSecondsToWrapped,
  applyPodcastPlayToWrapped,
  applyRadioTuneInToWrapped,
  applySongPlayToWrapped,
  attachPublicTrackToChannel,
  banUserAccount,
  buildHashedTasteProfile,
  changeUsername,
  checkAndEnforceRemovedAccount,
  clearExpiredBan,
  addTrackToUserPlaylist,
  clearListenProgress,
  compressAvatarToDataUrl,
  computeTasteSimilarityPercent,
  createAccountWithEmailPassword,
  createAlbum,
  createAudioAd,
  createPodcastEpisode,
  createPodcastShow,
  createRadioChannel,
  createUserPlaylist,
  deleteAlbum,
  deleteAudioAd,
  deleteAudioTrack,
  deleteChannelChatMessage,
  deleteChannelIntro,
  deletePodcastEpisode,
  deletePodcastShow,
  deleteRadioChannel,
  deleteUserPlaylist,
  dismissUserWarning,
  ensureGlobalStatsResetOnce,
  ensureUserProfile,
  fetchChannelById,
  fetchPodcastById,
  fetchTrackById,
  fetchUserPlaylistById,
  fetchUserProfileById,
  fetchUserTasteProfile,
  heartbeatChannelPresence,
  isDompinatorAccount,
  isUserCurrentlyBanned,
  joinChannelPresence,
  leaveChannelPresence,
  loadLocalFavoriteChannelIds,
  loadLocalListenProgress,
  loadLocalWrappedStats,
  permanentlyRemoveAccount,
  recordAdStreamWithCooldown,
  recordChannelPlayWithCooldown,
  recordPodcastEpisodePlayWithCooldown,
  recordTrackStreamWithCooldown,
  removePlaylistItemFromChannel,
  removeTrackFromUserPlaylist,
  resetAllPlaysAndStreams,
  resolveAdAudioSource,
  resolveChannelIntroAudioSource,
  resolvePodcastEpisodeAudioSource,
  resolveTrackAudioSource,
  saveChannelIntro,
  saveListenProgress,
  saveLocalFavoriteChannelIds,
  saveLocalListenProgress,
  saveLocalWrappedStats,
  saveWrappedStatsToFirestore,
  sendChannelChatMessage,
  sendLiveBroadcastChunk,
  sendUserWarning,
  setFavoriteChannel,
  setSongReaction,
  signInWithEmailPassword,
  signInWithGooglePopup,
  startChannelLiveBroadcast,
  stopChannelLiveBroadcast,
  submitChannelSongRequest,
  subscribeActiveAds,
  subscribeAllUsers,
  subscribeChannelListeners,
  subscribeChannelLiveBroadcastChunks,
  subscribeChannelLiveBroadcastState,
  subscribeChannelMessages,
  subscribeChannelSongRequestVotes,
  subscribeChannelSongRequests,
  subscribeChannelTracksAndPlaylist,
  cleanupExpiredAiSongs,
  deleteAiSong,
  publishAiSongToDompify,
  renameAiSong,
  saveGeneratedAiSong,
  setAiSongKept,
  subscribeMyActiveWarnings,
  subscribeMyAiSongs,
  subscribeMyChannels,
  subscribeMyFavoriteChannelIds,
  subscribeMyListenProgress,
  subscribeMyPlaylists,
  subscribeMySongReactions,
  subscribeMyTopFans,
  subscribeMyWrappedStats,
  subscribePodcastEpisodes,
  subscribePodcasts,
  subscribePublicChannels,
  subscribePublicSongs,
  subscribeUserAds,
  subscribeUserAlbums,
  subscribeUserProfile,
  subscribeUserSongs,
  syncMyTasteProfile,
  toggleAdActive,
  toggleChannelAdsActive,
  toggleChannelIntroEnabled,
  togglePlaylistItemActive,
  toggleTrackVisibility,
  unbanUserAccount,
  updateAlbum,
  updateChannelSettings,
  updateSongRequestStatus,
  updateTrackDetails,
  updateTrackDuration,
  updateUserPlanTier,
  updateUserPlaylist,
  updateUserProfilePhoto,
  uploadAudioTrackToChannel,
  uploadSongToProfile,
  voteOnSongRequest,
} from './services/rdsService';
import {
  createEmptyWrappedStats,
  getTrendingTop30Songs,
  normalizeAdBreakSeconds,
  type AiGeneratedSong,
  type Album,
  type AudioAd,
  type AudioTrack,
  type ChannelListener,
  type ChannelLiveBroadcastState,
  type ChannelSongRequest,
  type ListenProgressRecord,
  type LiveChatMessage,
  type PlaylistItem,
  type Podcast,
  type PodcastEpisode,
  type RadioChannel,
  type SongReactionRecord,
  type SongReactionValue,
  type SongRequestVote,
  type TopFanRecord,
  type TrackVisibility,
  type UserPlaylist,
  type UserProfile,
  type UserWarning,
  type UserWrappedStats,
} from './types/rds';
import { AdMenuView } from './components/AdMenuView';
import { AuthModal } from './components/AuthModal';
import { ChannelDashboard } from './components/ChannelDashboard';
import { ChannelDetailModal } from './components/ChannelDetailModal';
import { ConfirmActionModal } from './components/ConfirmActionModal';
import { CreateView } from './components/CreateView';
import { DiscoverView } from './components/DiscoverView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LeaderboardView } from './components/LeaderboardView';
import { LiveChatPanel } from './components/LiveChatPanel';
import { LivePlayerDock, type ActivePlayback } from './components/LivePlayerDock';
import { BannedAccountOverlay, WarningPopupModal } from './components/ModerationOverlays';
import { MyChannelsView } from './components/MyChannelsView';
import { MyLibraryView } from './components/MyLibraryView';
import { PlaylistDetailModal } from './components/PlaylistDetailModal';
import { PodcastDetailModal } from './components/PodcastDetailModal';
import { SidebarLayout, type AppSection } from './components/SidebarLayout';
import { SongBrowserView } from './components/SongBrowserView';
import { SongDetailModal } from './components/SongDetailModal';
import { UserProfileModal } from './components/UserProfileModal';
import { WrappedModal } from './components/WrappedModal';

function RDSAppContent() {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [pendingShareLink, setPendingShareLink] = useState<ParsedShareLink | null>(() =>
    parseShareLinkFromLocation()
  );
  const [activeSection, setActiveSection] = useState<AppSection>('discover');
  const [selectedDashboardChannelId, setSelectedDashboardChannelId] = useState<string | null>(null);
  const [showCreateChannelForm, setShowCreateChannelForm] = useState(false);

  // Modals
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [viewingProfile, setViewingProfile] = useState<UserProfile | null>(null);
  const [viewingProfileSongs, setViewingProfileSongs] = useState<AudioTrack[]>([]);
  const [viewingProfileAlbums, setViewingProfileAlbums] = useState<Album[]>([]);
  const [viewingProfileAds, setViewingProfileAds] = useState<AudioAd[]>([]);
  const [activeAlbumQueue, setActiveAlbumQueue] = useState<AudioTrack[]>([]);
  const [activePodcastDetail, setActivePodcastDetail] = useState<Podcast | null>(null);
  const [activeSongMenu, setActiveSongMenu] = useState<AudioTrack | null>(null);
  const [activeChannelMenu, setActiveChannelMenu] = useState<RadioChannel | null>(null);
  const [wrappedModalOpen, setWrappedModalOpen] = useState(false);

  // Firestore collections
  const [firestorePublicChannels, setFirestorePublicChannels] = useState<RadioChannel[]>([]);
  const [myChannels, setMyChannels] = useState<RadioChannel[]>([]);
  const [firestorePublicSongs, setFirestorePublicSongs] = useState<AudioTrack[]>([]);
  const [activeAds, setActiveAds] = useState<AudioAd[]>([]);
  const [firestoreUsers, setFirestoreUsers] = useState<UserProfile[]>([]);
  const [podcasts, setPodcasts] = useState<Podcast[]>([]);
  const [activePodcastEpisodes, setActivePodcastEpisodes] = useState<PodcastEpisode[]>([]);

  // Favorite radio channels (persisted in Firestore when signed in + localStorage fallback)
  const [favoriteChannelIdsList, setFavoriteChannelIdsList] = useState<string[]>(() =>
    loadLocalFavoriteChannelIds()
  );

  // Personal library: Song reactions (like/dislike), Continue Listening progress, and custom Playlists
  const [mySongReactions, setMySongReactions] = useState<Record<string, SongReactionRecord>>({});
  const [listenProgressList, setListenProgressList] = useState<ListenProgressRecord[]>(() =>
    loadLocalListenProgress('guest')
  );
  const [myPlaylists, setMyPlaylists] = useState<UserPlaylist[]>([]);
  const [myAiSongs, setMyAiSongs] = useState<AiGeneratedSong[]>([]);
  const [activePlaylistModal, setActivePlaylistModal] = useState<UserPlaylist | null>(null);
  const lastProgressFirestoreSaveRef = useRef<{ itemId: string; atMs: number } | null>(null);

  // Per-channel playlists, live listeners, live chat, song requests, top fans & wrapped
  const [channelPlaylists, setChannelPlaylists] = useState<Record<string, PlaylistItem[]>>({});
  const [tracksById, setTracksById] = useState<Record<string, AudioTrack>>({});
  const [channelListenersMap, setChannelListenersMap] = useState<Record<string, ChannelListener[]>>({});
  const [liveChatMessages, setLiveChatMessages] = useState<LiveChatMessage[]>([]);
  const [channelSongRequests, setChannelSongRequests] = useState<ChannelSongRequest[]>([]);
  const [channelSongRequestVotes, setChannelSongRequestVotes] = useState<SongRequestVote[]>([]);
  const [myTopFans, setMyTopFans] = useState<TopFanRecord[]>([]);
  const [wrappedStats, setWrappedStats] = useState<UserWrappedStats>(() =>
    loadLocalWrappedStats('guest')
  );

  // Universal 24/7 Clock
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Moderation & Confirmations
  const [activeWarnings, setActiveWarnings] = useState<UserWarning[]>([]);
  const [confirmModal, setConfirmModal] = useState<
    | { kind: 'account'; user: UserProfile }
    | { kind: 'song'; track: AudioTrack }
    | { kind: 'album'; album: Album }
    | { kind: 'channel'; channel: RadioChannel }
    | { kind: 'ad'; ad: AudioAd }
    | { kind: 'podcast'; podcast: Podcast }
    | { kind: 'podcast_episode'; podcast: Podcast; episode: PodcastEpisode }
    | { kind: 'reset_stats' }
    | null
  >(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  // Playback state & LIVE Mic Broadcast
  const [playback, setPlayback] = useState<ActivePlayback | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [liveBroadcastState, setLiveBroadcastState] =
    useState<ChannelLiveBroadcastState | null>(null);
  const [isLiveRecording, setIsLiveRecording] = useState(false);
  const [liveMicError, setLiveMicError] = useState<string | null>(null);
  const activeChannelRef = useRef<RadioChannel | null>(null);
  const lastLoadedTrackIdRef = useRef<string | null>(null);
  const lastRadioSlotKeyRef = useRef<string | null>(null);
  const activeSongRequestRef = useRef<ChannelSongRequest | null>(null);
  const liveMicSessionRef = useRef<{
    channel: RadioChannel;
    sessionId: string;
    seq: number;
  } | null>(null);
  const playedLiveChunkIdsRef = useRef<Set<string>>(new Set());
  const liveMicJoinTimeRef = useRef<number>(Date.now());
  const clearedExpiredBanRef = useRef<string | null>(null);
  const statsResetCheckedRef = useRef<string | null>(null);
  const wrappedStatsRef = useRef<UserWrappedStats>(wrappedStats);
  wrappedStatsRef.current = wrappedStats;
  const wrappedFlushTimerRef = useRef<number | null>(null);
  const channelSongRequestsRef = useRef<ChannelSongRequest[]>(channelSongRequests);
  channelSongRequestsRef.current = channelSongRequests;
  const channelSongRequestVotesRef = useRef<SongRequestVote[]>(channelSongRequestVotes);
  channelSongRequestVotesRef.current = channelSongRequestVotes;

  const scheduleWrappedSync = (nextStats: UserWrappedStats) => {
    const uid = user?.uid;
    const storageKey = uid || 'guest';
    saveLocalWrappedStats(storageKey, nextStats);
    if (!uid) return;
    if (wrappedFlushTimerRef.current) {
      window.clearTimeout(wrappedFlushTimerRef.current);
    }
    wrappedFlushTimerRef.current = window.setTimeout(() => {
      wrappedFlushTimerRef.current = null;
      void saveWrappedStatsToFirestore(uid, wrappedStatsRef.current);
      void syncMyTasteProfile(uid, wrappedStatsRef.current);
    }, 1800);
  };

  const recordWrappedUpdate = (updater: (prev: UserWrappedStats) => UserWrappedStats) => {
    setWrappedStats((prev) => {
      const next = updater(prev);
      wrappedStatsRef.current = next;
      scheduleWrappedSync(next);
      return next;
    });
  };

  useEffect(() => {
    void testConnection();
  }, []);

  // Auth listener
  useEffect(() => {
    let unsubProfile: (() => void) | null = null;
    const unsubAuth = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      if (unsubProfile) {
        unsubProfile();
        unsubProfile = null;
      }
      if (u) {
        try {
          const prof = await ensureUserProfile(u);
          setProfile(prof);
          unsubProfile = subscribeUserProfile(u.uid, (p) => {
            if (p) {
              setProfile(p);
            } else {
              void checkAndEnforceRemovedAccount(u).then((removed) => {
                if (removed) {
                  setProfile(null);
                  setPlayback(null);
                  setIsPlaying(false);
                  showNotice('This account has been permanently removed.');
                }
              });
            }
          });
        } catch (err) {
          console.error(err);
          if (err instanceof Error && err.message.includes('permanently removed')) {
            setProfile(null);
            showNotice(err.message);
          }
        }
      } else {
        setProfile(null);
        setMyChannels([]);
        setActiveWarnings([]);
        setSelectedDashboardChannelId(null);
      }
      setAuthReady(true);
    });
    return () => {
      unsubAuth();
      unsubProfile?.();
    };
  }, []);

  // Listen for Share link copy notices & browser history deep links
  useEffect(() => {
    const handleShareCopied = (ev: Event) => {
      const custom = ev as CustomEvent<{ itemName?: string }>;
      const name = custom.detail?.itemName;
      showNotice(
        name ? `Copied share link for "${name}"!` : 'Copied share link to clipboard!'
      );
    };
    const handlePopState = () => {
      const parsed = parseShareLinkFromLocation();
      if (parsed) {
        setPendingShareLink(parsed);
      }
    };
    window.addEventListener('dompify:share-copied', handleShareCopied);
    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('dompify:share-copied', handleShareCopied);
      window.removeEventListener('popstate', handlePopState);
    };
  }, []);

  // Subscribe to public channels, public songs, active ADS, podcasts, and public user profiles
  useEffect(() => {
    const unsubCh = subscribePublicChannels(setFirestorePublicChannels);
    const unsubSongs = subscribePublicSongs((list) => {
      setFirestorePublicSongs(list);
      setTracksById((prev) => {
        const next = { ...prev };
        list.forEach((t) => {
          next[t.id] = t;
        });
        return next;
      });
    });
    const unsubAds = subscribeActiveAds(setActiveAds);
    const unsubUsers = subscribeAllUsers(setFirestoreUsers);
    const unsubPodcasts = subscribePodcasts(setPodcasts);
    return () => {
      unsubCh();
      unsubSongs();
      unsubAds();
      unsubUsers();
      unsubPodcasts();
    };
  }, []);

  // Subscribe to owned channels, favorite radio channels, reactions, progress, playlists, warnings & Wrapped stats when signed in
  useEffect(() => {
    if (!user) {
      setFavoriteChannelIdsList(loadLocalFavoriteChannelIds());
      setMySongReactions({});
      setListenProgressList(loadLocalListenProgress('guest'));
      setMyPlaylists([]);
      setMyAiSongs([]);
      setActiveWarnings([]);
      setWrappedStats(loadLocalWrappedStats('guest'));
      return;
    }
    setWrappedStats(loadLocalWrappedStats(user.uid));
    setListenProgressList(loadLocalListenProgress(user.uid));
    const unsubMyCh = subscribeMyChannels(user.uid, setMyChannels);
    const unsubFavs = subscribeMyFavoriteChannelIds(user.uid, setFavoriteChannelIdsList);
    const unsubReactions = subscribeMySongReactions(user.uid, setMySongReactions);
    const unsubProgress = subscribeMyListenProgress(user.uid, setListenProgressList);
    const unsubPlaylists = subscribeMyPlaylists(user.uid, setMyPlaylists);
    const unsubAiSongs = subscribeMyAiSongs(user.uid, setMyAiSongs);
    const unsubWarns = subscribeMyActiveWarnings(user.uid, setActiveWarnings);
    void cleanupExpiredAiSongs(user.uid);
    const unsubWrapped = subscribeMyWrappedStats(user.uid, (nextWrapped) => {
      setWrappedStats(nextWrapped);
      if (nextWrapped.totalListens > 0) {
        void syncMyTasteProfile(user.uid, nextWrapped);
      }
    });
    return () => {
      unsubMyCh();
      unsubFavs();
      unsubReactions();
      unsubProgress();
      unsubPlaylists();
      unsubAiSongs();
      unsubWarns();
      unsubWrapped();
    };
  }, [user?.uid]);

  const viewerIsDompinator = isDompinatorAccount(profile, user);

  useEffect(() => {
    if (!user || !profile || !viewerIsDompinator) return;
    if (statsResetCheckedRef.current === user.uid) return;
    statsResetCheckedRef.current = user.uid;
    void ensureGlobalStatsResetOnce(profile, user).then((didReset) => {
      if (didReset) {
        setTracksById((prev) => {
          const next: Record<string, AudioTrack> = {};
          for (const [id, t] of Object.entries(prev)) {
            next[id] = { ...t, playCount: 0, recentStreamsByDay: {} };
          }
          return next;
        });
        showNotice('All plays and streams across Dompify have been reset to 0.');
      }
    });
  }, [user, profile, viewerIsDompinator]);

  // Subscribe to songs, albums & ADS for whichever profile modal is open
  useEffect(() => {
    if (!viewingProfile) {
      setViewingProfileSongs([]);
      setViewingProfileAlbums([]);
      setViewingProfileAds([]);
      return;
    }
    const includePrivate = Boolean(
      user && (viewingProfile.uid === user.uid || viewerIsDompinator)
    );
    const unsubSongs = subscribeUserSongs(
      viewingProfile.uid,
      includePrivate,
      (list) => {
        setViewingProfileSongs(list);
        setTracksById((prev) => {
          const next = { ...prev };
          list.forEach((t) => {
            next[t.id] = t;
          });
          return next;
        });
      }
    );
    const unsubAlbums = subscribeUserAlbums(
      viewingProfile.uid,
      includePrivate,
      setViewingProfileAlbums
    );
    const unsubAds = subscribeUserAds(
      viewingProfile.uid,
      includePrivate,
      setViewingProfileAds
    );
    const unsubTopFans =
      user && viewingProfile.uid === user.uid
        ? subscribeMyTopFans(user.uid, setMyTopFans)
        : (() => {
            setMyTopFans([]);
            return undefined;
          })();
    return () => {
      unsubSongs();
      unsubAlbums();
      unsubAds();
      unsubTopFans?.();
    };
  }, [viewingProfile?.uid, user?.uid, viewerIsDompinator]);

  const favoriteChannelIds = useMemo(
    () => new Set(favoriteChannelIdsList),
    [favoriteChannelIdsList]
  );

  const allUsers = firestoreUsers;

  const syncedViewingProfile = useMemo(() => {
    if (!viewingProfile) return null;
    if (profile && viewingProfile.uid === profile.uid) return profile;
    return allUsers.find((u) => u.uid === viewingProfile.uid) || viewingProfile;
  }, [viewingProfile, profile, allUsers]);

  const publicChannels = firestorePublicChannels;
  const publicSongs = firestorePublicSongs;
  const trendingTop30Songs = useMemo(
    () => getTrendingTop30Songs(publicSongs, nowMs),
    [publicSongs, nowMs]
  );

  // Resolve shared deep links (?song=, ?podcast=, ?user=, ?radio=) cleanly after auth initializes
  useEffect(() => {
    if (!authReady || !pendingShareLink) return;
    const target = pendingShareLink;
    setPendingShareLink(null);
    clearShareLinkFromLocation();

    void (async () => {
      if (target.type === 'user') {
        const localUser =
          (profile?.uid === target.id ? profile : null) ||
          allUsers.find((u) => u.uid === target.id) ||
          null;
        const foundUser = localUser || (await fetchUserProfileById(target.id));
        if (foundUser) {
          setActiveSongMenu(null);
          setActiveChannelMenu(null);
          setActivePodcastDetail(null);
          setWrappedModalOpen(false);
          setViewingProfile(foundUser);
          showNotice(`Opened @${foundUser.username}'s profile.`);
        } else {
          showNotice('Shared user profile could not be found.');
        }
        return;
      }

      if (target.type === 'podcast') {
        const localPod = podcasts.find((p) => p.id === target.id) || null;
        const foundPod = localPod || (await fetchPodcastById(target.id));
        if (foundPod) {
          setViewingProfile(null);
          setActiveSongMenu(null);
          setActiveChannelMenu(null);
          setWrappedModalOpen(false);
          setSelectedDashboardChannelId(null);
          setActiveSection('discover');
          setActivePodcastDetail(foundPod);
          showNotice(`Opened podcast "${foundPod.title}".`);
        } else {
          showNotice('Shared podcast could not be found.');
        }
        return;
      }

      if (target.type === 'song') {
        const localSong =
          tracksById[target.id] ||
          publicSongs.find((t) => t.id === target.id) ||
          null;
        const foundSong = localSong || (await fetchTrackById(target.id));
        if (foundSong) {
          setTracksById((prev) => ({ ...prev, [foundSong.id]: foundSong }));
          setViewingProfile(null);
          setActivePodcastDetail(null);
          setActiveChannelMenu(null);
          setWrappedModalOpen(false);
          setSelectedDashboardChannelId(null);
          setActiveSection('song_browser');
          setActiveSongMenu(foundSong);
          showNotice(`Opened "${foundSong.title}" — click Play to listen.`);
        } else {
          showNotice('This song link is private or no longer available.');
        }
        return;
      }

      if (target.type === 'radio') {
        const localChannel =
          myChannels.find((c) => c.id === target.id) ||
          publicChannels.find((c) => c.id === target.id) ||
          null;
        const foundChannel = localChannel || (await fetchChannelById(target.id));
        if (foundChannel) {
          setViewingProfile(null);
          setActivePodcastDetail(null);
          setActiveSongMenu(null);
          setActivePlaylistModal(null);
          setWrappedModalOpen(false);
          setSelectedDashboardChannelId(null);
          setActiveSection('discover');
          setActiveChannelMenu(foundChannel);
          showNotice(`Opened radio "${foundChannel.name}" — click Tune In to listen live.`);
        } else {
          showNotice('This radio link is private or no longer available.');
        }
        return;
      }

      if (target.type === 'playlist') {
        const localPlaylist = myPlaylists.find((p) => p.id === target.id) || null;
        const foundPlaylist = localPlaylist || (await fetchUserPlaylistById(target.id));
        if (foundPlaylist) {
          setViewingProfile(null);
          setActivePodcastDetail(null);
          setActiveSongMenu(null);
          setActiveChannelMenu(null);
          setWrappedModalOpen(false);
          setSelectedDashboardChannelId(null);
          setActiveSection('library');
          setActivePlaylistModal(foundPlaylist);
          showNotice(`Opened playlist "${foundPlaylist.title}".`);
        } else {
          showNotice('This playlist link is private or no longer available.');
        }
      }
    })();
  }, [authReady, pendingShareLink]);

  const channelSubTargets = useMemo(() => {
    const map = new Map<string, boolean>();
    firestorePublicChannels.forEach((c) => {
      const isOwnerOrAdmin = viewerIsDompinator || Boolean(user && c.ownerId === user.uid);
      map.set(c.id, isOwnerOrAdmin);
    });
    myChannels.forEach((c) => {
      map.set(c.id, true);
    });
    return Array.from(map.entries()).map(([id, isOwnerOrAdmin]) => ({
      id,
      isOwnerOrAdmin,
    }));
  }, [firestorePublicChannels, myChannels, user?.uid, viewerIsDompinator]);

  const channelSubTargetsKey = channelSubTargets
    .map((t) => `${t.id}:${t.isOwnerOrAdmin ? '1' : '0'}`)
    .sort()
    .join(',');

  useEffect(() => {
    const unsubs = channelSubTargets.map(({ id, isOwnerOrAdmin }) =>
      subscribeChannelTracksAndPlaylist(id, isOwnerOrAdmin, (items, newTracks) => {
        setChannelPlaylists((prev) => ({ ...prev, [id]: items }));
        setTracksById((prev) => ({ ...prev, ...newTracks }));
      })
    );
    return () => {
      unsubs.forEach((u) => u());
    };
  }, [channelSubTargetsKey]);

  // Subscribe to episodes when a Podcast show modal is open
  useEffect(() => {
    if (!activePodcastDetail) {
      setActivePodcastEpisodes([]);
      return;
    }
    return subscribePodcastEpisodes(activePodcastDetail.id, setActivePodcastEpisodes);
  }, [activePodcastDetail?.id]);

  // Real-time live listeners subscriptions across all known public, owned, and active channels
  const listenerSubTargets = useMemo(() => {
    const map = new Map<string, { id: string; ownerId: string; isPublic: boolean }>();
    firestorePublicChannels.forEach((c) => {
      map.set(c.id, { id: c.id, ownerId: c.ownerId, isPublic: c.isPublic });
    });
    myChannels.forEach((c) => {
      map.set(c.id, { id: c.id, ownerId: c.ownerId, isPublic: c.isPublic });
    });
    if (playback?.mode === 'channel' && playback.channel) {
      map.set(playback.channel.id, {
        id: playback.channel.id,
        ownerId: playback.channel.ownerId,
        isPublic: playback.channel.isPublic,
      });
    }
    return Array.from(map.values());
  }, [firestorePublicChannels, myChannels, playback?.mode, playback?.channel?.id]);

  const listenerSubTargetsKey = listenerSubTargets
    .map((t) => `${t.id}:${t.isPublic ? '1' : '0'}:${t.ownerId}`)
    .sort()
    .join(',');

  useEffect(() => {
    const unsubs = listenerSubTargets.map((t) =>
      subscribeChannelListeners(
        t.id,
        t.ownerId,
        viewerIsDompinator,
        (list) => {
          setChannelListenersMap((prev) => ({ ...prev, [t.id]: list }));
        },
        t.isPublic
      )
    );
    return () => {
      unsubs.forEach((u) => u());
    };
  }, [listenerSubTargetsKey, viewerIsDompinator]);

  const trueListenersByChannelId = useMemo(() => {
    const result: Record<string, number> = {};
    const tunedChId = playback?.mode === 'channel' ? playback.channel?.id || null : null;
    for (const t of listenerSubTargets) {
      const raw = channelListenersMap[t.id] || [];
      const activeList = raw.filter((l) => nowMs - l.lastSeenAtMs < ACTIVE_LISTENER_TTL_MS);
      let count = activeList.length;
      if (tunedChId === t.id) {
        if (user) {
          if (!activeList.some((l) => l.listenerId === user.uid)) {
            count += 1;
          }
        } else {
          count = Math.max(1, count);
        }
      }
      result[t.id] = count;
    }
    return result;
  }, [listenerSubTargets, channelListenersMap, nowMs, playback?.mode, playback?.channel?.id, user?.uid]);

  // Subscribe to LIVE Chat messages, song requests, votes & live mic state when tuned into a radio
  useEffect(() => {
    if (playback?.mode !== 'channel' || !playback.channel) {
      setLiveChatMessages([]);
      setChannelSongRequests([]);
      setChannelSongRequestVotes([]);
      setLiveBroadcastState(null);
      setLiveMicError(null);
      liveMicStreamPlayer.stop();
      playedLiveChunkIdsRef.current.clear();
      return;
    }
    const ch = playback.channel;
    liveMicJoinTimeRef.current = Date.now();
    playedLiveChunkIdsRef.current.clear();

    const unsubChat = subscribeChannelMessages(
      ch.id,
      ch.isPublic,
      ch.ownerId,
      viewerIsDompinator,
      setLiveChatMessages
    );
    const unsubReq = subscribeChannelSongRequests(
      ch.id,
      ch.isPublic,
      ch.ownerId,
      viewerIsDompinator,
      setChannelSongRequests
    );
    const unsubVotes = subscribeChannelSongRequestVotes(
      ch.id,
      ch.isPublic,
      ch.ownerId,
      viewerIsDompinator,
      setChannelSongRequestVotes
    );
    const unsubLiveState = ch.isStarterDemo
      ? () => undefined
      : subscribeChannelLiveBroadcastState(ch.id, (nextState) => {
          setLiveBroadcastState(nextState);
          if (!nextState?.isLive) {
            liveMicStreamPlayer.stop();
          }
        });
    return () => {
      unsubChat();
      unsubReq();
      unsubVotes();
      unsubLiveState();
    };
  }, [playback?.mode, playback?.channel?.id, playback?.channel?.isPublic, viewerIsDompinator]);

  // Subscribe & play real-time owner LIVE Mic PCM frames for everyone listening (except owner's own local mic)
  useEffect(() => {
    if (
      playback?.mode !== 'channel' ||
      !playback.channel ||
      playback.channel.isStarterDemo ||
      !liveBroadcastState?.isLive ||
      !liveBroadcastState.sessionId
    ) {
      liveMicStreamPlayer.stop();
      return;
    }

    if (isLiveRecording && user && liveBroadcastState.ownerId === user.uid) {
      return;
    }

    const ch = playback.channel;
    const sessionId = liveBroadcastState.sessionId;
    liveMicJoinTimeRef.current = Date.now();
    liveMicStreamPlayer.unlock();

    return subscribeChannelLiveBroadcastChunks(
      ch.id,
      ch.isPublic,
      ch.ownerId,
      viewerIsDompinator,
      sessionId,
      (chunks) => {
        for (const c of chunks) {
          if (playedLiveChunkIdsRef.current.has(c.id)) continue;
          if (c.createdAtMs > 0 && c.createdAtMs < liveMicJoinTimeRef.current - 6000) {
            playedLiveChunkIdsRef.current.add(c.id);
            continue;
          }
          playedLiveChunkIdsRef.current.add(c.id);
          liveMicStreamPlayer.enqueuePcmBase64(c.dataBase64, c.sampleRate);
        }
      }
    );
  }, [
    playback?.mode,
    playback?.channel?.id,
    playback?.channel?.isPublic,
    liveBroadcastState?.isLive,
    liveBroadcastState?.sessionId,
    isLiveRecording,
    user?.uid,
    viewerIsDompinator,
  ]);

  // Accumulate real-time listening seconds for Dompify WRAPPED every 5 seconds while audio is playing
  useEffect(() => {
    if (!isPlaying || !playback || playback.isLoading || playback.playbackError) {
      return;
    }
    const id = window.setInterval(() => {
      const currentTrack = playback.isPlayingRequest
        ? playback.track
        : playback.mode === 'channel'
        ? playback.syncState?.currentSlot?.track
        : playback.track;
      const currentPodcast =
        playback.mode === 'track' && playback.track?.channelId === 'podcast'
          ? podcasts.find((p) => p.id === playback.track!.channelName)
          : undefined;
      recordWrappedUpdate((prev) =>
        applyListeningSecondsToWrapped(prev, 5, {
          track: playback.isPlayingIntro ? undefined : currentTrack,
          channel: playback.mode === 'channel' ? playback.channel : undefined,
          podcast: currentPodcast,
        })
      );
    }, 5000);
    return () => window.clearInterval(id);
  }, [
    isPlaying,
    playback?.mode,
    playback?.isLoading,
    playback?.playbackError,
    playback?.isPlayingIntro,
    playback?.isPlayingRequest,
    playback?.channel?.id,
    playback?.track?.id,
    playback?.syncState?.currentSlot?.track?.id,
    podcasts,
  ]);

  // Keep true live presence alive with a 20s heartbeat + clean leave & live-mic reset on tab close
  useEffect(() => {
    if (playback?.mode !== 'channel' || !playback.channel || !user) return;
    const ch = playback.channel;
    const interval = window.setInterval(() => {
      void heartbeatChannelPresence(ch, user, profile?.username);
    }, 20_000);
    const handleUnload = () => {
      if (liveMicSessionRef.current) {
        const active = liveMicSessionRef.current;
        liveMicBroadcaster.stop(false);
        liveMicSessionRef.current = null;
        void stopChannelLiveBroadcast(active.channel, user, active.sessionId);
      }
      if (activeChannelRef.current) {
        void leaveChannelPresence(activeChannelRef.current, user);
      }
    };
    window.addEventListener('pagehide', handleUnload);
    window.addEventListener('beforeunload', handleUnload);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('pagehide', handleUnload);
      window.removeEventListener('beforeunload', handleUnload);
    };
  }, [playback?.mode, playback?.channel?.id, user?.uid, profile?.username]);

  // Global 24/7 Wall-Clock Tick
  useEffect(() => {
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 500);
    return () => window.clearInterval(id);
  }, []);

  const currentUserIsBanned = isUserCurrentlyBanned(profile, nowMs);

  // Stop audio & live mic immediately if signed-in user is banned; auto-clear expired timed ban
  useEffect(() => {
    if (!profile) return;
    if (currentUserIsBanned) {
      void stopOwnerLiveBroadcast(false);
      liveMicStreamPlayer.stop();
      if (activeChannelRef.current) {
        void leaveChannelPresence(activeChannelRef.current, user);
        activeChannelRef.current = null;
      }
      if (playback || isPlaying) {
        setIsPlaying(false);
        setPlayback(null);
      }
      clearedExpiredBanRef.current = null;
      return;
    }
    const expiresAt = Number(profile.banExpiresAtMs || 0);
    if (profile.isBanned && expiresAt > 0 && nowMs >= expiresAt) {
      const key = `${profile.uid}_${expiresAt}`;
      if (clearedExpiredBanRef.current !== key) {
        clearedExpiredBanRef.current = key;
        void clearExpiredBan(profile.uid);
      }
    }
  }, [currentUserIsBanned, profile, nowMs, playback, isPlaying, user]);

  // Sync tuned radio playback & transitions
  useEffect(() => {
    if (!playback || playback.mode !== 'channel' || !playback.channel) return;
    const ch =
      publicChannels.find((c) => c.id === playback.channel!.id) ||
      myChannels.find((c) => c.id === playback.channel!.id) ||
      playback.channel;

    const items = (channelPlaylists[ch.id] || []).filter(
      (it) => it.isActive !== false
    );
    const playlistSongs = items
      .filter((it) => it.kind === 'song')
      .map((it) => tracksById[it.trackId])
      .filter(Boolean);
    const songs =
      ch.songSourceMode === 'trending' ? trendingTop30Songs : playlistSongs;
    const talks = items
      .filter((it) => it.kind === 'talk')
      .map((it) => tracksById[it.trackId])
      .filter(Boolean);

    const channelAdsPool =
      ch.adSelectionMode === 'selected'
        ? activeAds.filter((a) => (ch.selectedAdIds || []).includes(a.id))
        : activeAds;

    const nextSync = computeUniversalSyncState(
      songs,
      talks,
      ch.layoutPattern,
      nowMs,
      ch.id,
      ch.adsActive !== false,
      normalizeAdBreakSeconds(ch.adBreakSeconds),
      channelAdsPool
    );

    const nextTrack = nextSync.currentSlot?.track || null;
    if (playback.isPlayingIntro) {
      setPlayback((prev) =>
        prev && prev.mode === 'channel' && prev.isPlayingIntro
          ? { ...prev, channel: ch, syncState: nextSync }
          : prev
      );
      return;
    }

    if (playback.isPlayingRequest) {
      setPlayback((prev) =>
        prev && prev.mode === 'channel' && prev.isPlayingRequest
          ? { ...prev, channel: ch, syncState: nextSync }
          : prev
      );
      return;
    }

    const nextSlotKey = nextSync.currentSlot ? `${ch.id}_${nextSync.currentSlot.slotIndex}` : null;
    const prevSlotKey = lastRadioSlotKeyRef.current;

    // When a radio slot finishes and transitions to the next slot, evaluate pending song request votes
    if (prevSlotKey !== null && nextSlotKey !== null && prevSlotKey !== nextSlotKey) {
      const pendingReqs = channelSongRequestsRef.current.filter((r) => r.status === 'pending');
      const nextReq = pendingReqs[0];
      if (nextReq) {
        const votesForReq = channelSongRequestVotesRef.current.filter(
          (v) => v.requestId === nextReq.id
        );
        const up = votesForReq.filter((v) => v.vote === 'up').length;
        const down = votesForReq.filter((v) => v.vote === 'down').length;
        const approved = (up === 0 && down === 0) || up > down;

        if (!approved) {
          void updateSongRequestStatus(ch.id, nextReq.id, 'rejected');
          setChannelSongRequests((prev) =>
            prev.map((r) => (r.id === nextReq.id ? { ...r, status: 'rejected' } : r))
          );
          showNotice(`Song request "${nextReq.trackTitle}" was skipped (${up} up / ${down} down).`);
        } else {
          lastRadioSlotKeyRef.current = nextSlotKey;
          lastLoadedTrackIdRef.current = nextReq.trackId;
          activeSongRequestRef.current = nextReq;
          void updateSongRequestStatus(ch.id, nextReq.id, 'playing');
          setChannelSongRequests((prev) =>
            prev.map((r) => (r.id === nextReq.id ? { ...r, status: 'playing' } : r))
          );

          const requestedTrack: AudioTrack = tracksById[nextReq.trackId] || {
            id: nextReq.trackId,
            ownerId: ch.ownerId,
            ownerName: ch.ownerName,
            channelId: 'profile',
            channelName: ch.name,
            channelIsPublic: true,
            kind: 'song',
            title: nextReq.trackTitle,
            artistOrHost: nextReq.trackArtist,
            fileName: `${nextReq.trackTitle}.mp3`,
            mimeType: 'audio/mpeg',
            fileSizeBytes: 0,
            durationSeconds: nextReq.trackDurationSeconds || 120,
            visibility: 'public',
            storageMode: 'firestore_chunks',
            chunkCount: 1,
            coverImageURL: nextReq.trackCoverURL,
            playCount: 0,
            createdAtMs: nextReq.createdAtMs,
            updatedAtMs: nextReq.updatedAtMs,
          };

          setPlayback((prev) =>
            prev
              ? {
                  ...prev,
                  channel: ch,
                  syncState: nextSync,
                  isPlayingIntro: false,
                  isPlayingRequest: true,
                  requestByUsername: nextReq.requesterName,
                  track: requestedTrack,
                  audioUrl: null,
                  synthPresetId: null,
                  revokeOnCleanup: false,
                  isLoading: true,
                  playbackError: null,
                }
              : null
          );

          if (isPlaying) {
            void recordTrackStreamWithCooldown(requestedTrack, profile);
            recordWrappedUpdate((prev) => applySongPlayToWrapped(prev, requestedTrack, ch.genre));
          }
          showNotice(
            `Playing Song Request: "${requestedTrack.title}" (requested by @${nextReq.requesterName})`
          );

          void resolveTrackAudioSource(requestedTrack)
            .then((src) => {
              setPlayback((prev) => {
                if (
                  !prev ||
                  prev.mode !== 'channel' ||
                  prev.channel?.id !== ch.id ||
                  !prev.isPlayingRequest ||
                  activeSongRequestRef.current?.id !== nextReq.id
                ) {
                  return prev;
                }
                return {
                  ...prev,
                  channel: ch,
                  syncState: nextSync,
                  isPlayingRequest: true,
                  requestByUsername: nextReq.requesterName,
                  track: requestedTrack,
                  audioUrl: src.kind === 'url' ? src.url : null,
                  synthPresetId: src.kind === 'synth' ? src.presetId : null,
                  revokeOnCleanup: src.kind === 'url' ? src.revoke : false,
                  isLoading: false,
                  playbackError: null,
                };
              });
            })
            .catch(() => {
              activeSongRequestRef.current = null;
              void updateSongRequestStatus(ch.id, nextReq.id, 'completed');
              lastLoadedTrackIdRef.current = null;
              setPlayback((prev) =>
                prev && prev.mode === 'channel'
                  ? { ...prev, isPlayingRequest: false, requestByUsername: undefined, isLoading: true }
                  : prev
              );
            });
          return;
        }
      }
    }

    if (nextSlotKey) {
      lastRadioSlotKeyRef.current = nextSlotKey;
    }

    if (nextTrack && nextTrack.id !== lastLoadedTrackIdRef.current) {
      lastLoadedTrackIdRef.current = nextTrack.id;
      setPlayback((prev) =>
        prev
          ? {
              ...prev,
              channel: ch,
              syncState: nextSync,
              isPlayingIntro: false,
              isPlayingRequest: false,
              requestByUsername: undefined,
              isLoading: true,
              playbackError: null,
            }
          : null
      );

      const adSlot = nextSync.currentSlot?.kind === 'ad' ? nextSync.currentSlot.ad : undefined;
      if (isPlaying) {
        if (adSlot) {
          void recordAdStreamWithCooldown(adSlot);
        } else {
          void recordTrackStreamWithCooldown(nextTrack, profile);
          if (nextTrack.kind === 'song') {
            recordWrappedUpdate((prev) => applySongPlayToWrapped(prev, nextTrack, ch.genre));
          }
        }
      }

      const audioPromise = adSlot
        ? resolveAdAudioSource(adSlot)
        : resolveTrackAudioSource(nextTrack);

      void audioPromise
        .then((src) => {
          setPlayback((prev) => {
            if (
              !prev ||
              prev.mode !== 'channel' ||
              prev.channel?.id !== ch.id ||
              prev.isPlayingIntro ||
              prev.isPlayingRequest
            ) {
              return prev;
            }
            return {
              ...prev,
              channel: ch,
              syncState: nextSync,
              isPlayingIntro: false,
              isPlayingRequest: false,
              audioUrl: src.kind === 'url' ? src.url : null,
              synthPresetId: src.kind === 'synth' ? src.presetId : null,
              revokeOnCleanup: src.kind === 'url' ? src.revoke : false,
              isLoading: false,
              playbackError: null,
            };
          });
        })
        .catch((err) => {
          const errMsg =
            err instanceof Error ? err.message : 'Unable to load broadcast audio.';
          showNotice(errMsg);
          setPlayback((prev) =>
            prev
              ? {
                  ...prev,
                  isLoading: false,
                  audioUrl: null,
                  synthPresetId: null,
                  playbackError: errMsg,
                }
              : null
          );
        });
    } else {
      setPlayback((prev) =>
        prev && prev.mode === 'channel'
          ? { ...prev, channel: ch, syncState: nextSync }
          : prev
      );
    }
  }, [
    nowMs,
    playback?.mode,
    playback?.channel?.id,
    playback?.isPlayingIntro,
    playback?.isPlayingRequest,
    publicChannels,
    myChannels,
    channelPlaylists,
    tracksById,
    trendingTop30Songs,
    activeAds,
    isPlaying,
  ]);

  const showNotice = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((curr) => (curr === msg ? null : curr));
    }, 4500);
  };

  const openConfirmModal = (
    next:
      | { kind: 'account'; user: UserProfile }
      | { kind: 'song'; track: AudioTrack }
      | { kind: 'album'; album: Album }
      | { kind: 'channel'; channel: RadioChannel }
      | { kind: 'ad'; ad: AudioAd }
      | { kind: 'podcast'; podcast: Podcast }
      | { kind: 'podcast_episode'; podcast: Podcast; episode: PodcastEpisode }
      | { kind: 'reset_stats' }
  ) => {
    setConfirmError(null);
    setConfirmModal(next);
  };

  const stopOwnerLiveBroadcast = async (announce = false) => {
    const activeSession = liveMicSessionRef.current;
    liveMicBroadcaster.stop(true);
    liveMicSessionRef.current = null;
    setIsLiveRecording(false);
    if (activeSession && user) {
      await stopChannelLiveBroadcast(activeSession.channel, user, activeSession.sessionId);
      if (announce) {
        showNotice(`LIVE Mic ended — ${activeSession.channel.name} resumed.`);
      }
    }
  };

  const handleToggleLiveRecording = async () => {
    if (!user || !playback || playback.mode !== 'channel' || !playback.channel) return;
    const ch = playback.channel;
    if (ch.ownerId !== user.uid || ch.isStarterDemo || currentUserIsBanned) return;

    unlockAudioOnGesture();
    liveMicStreamPlayer.unlock();
    setLiveMicError(null);

    if (liveMicSessionRef.current) {
      await stopOwnerLiveBroadcast(true);
      return;
    }

    let activeSessionId: string | null = null;
    let seq = 0;

    try {
      await liveMicBroadcaster.start((dataBase64, sampleRate) => {
        if (!activeSessionId || !liveMicSessionRef.current) return;
        const nextSeq = seq++;
        liveMicSessionRef.current.seq = seq;
        void sendLiveBroadcastChunk(ch, user, activeSessionId, nextSeq, sampleRate, dataBase64);
      });

      const sessionId = await startChannelLiveBroadcast(ch, user);
      activeSessionId = sessionId;
      liveMicSessionRef.current = { channel: ch, sessionId, seq };
      setIsLiveRecording(true);
      showNotice(`LIVE Mic ON AIR on ${ch.name} — Station track paused for everyone.`);
    } catch (err) {
      liveMicBroadcaster.stop(false);
      if (activeSessionId) {
        void stopChannelLiveBroadcast(ch, user, activeSessionId);
      }
      liveMicSessionRef.current = null;
      setIsLiveRecording(false);
      const msg =
        err instanceof Error
          ? err.message
          : 'Microphone permission denied or unavailable.';
      setLiveMicError(msg);
      showNotice(msg);
    }
  };

  const handleSignOut = async () => {
    await stopOwnerLiveBroadcast(false);
    liveMicStreamPlayer.stop();
    if (activeChannelRef.current) {
      await leaveChannelPresence(activeChannelRef.current, user);
    }
    await signOut(auth);
    setViewingProfile(null);
    setActiveSection('discover');
  };

  const handleFinishChannelIntro = (expectedChannelId?: string) => {
    lastLoadedTrackIdRef.current = null;
    lastRadioSlotKeyRef.current = null;
    activeSongRequestRef.current = null;
    setPlayback((prev) => {
      if (!prev || prev.mode !== 'channel') return prev;
      if (expectedChannelId && prev.channel?.id !== expectedChannelId) return prev;
      return {
        ...prev,
        isPlayingIntro: false,
        isPlayingRequest: false,
        requestByUsername: undefined,
        audioUrl: null,
        synthPresetId: null,
        revokeOnCleanup: false,
        isLoading: Boolean(prev.syncState?.currentSlot),
        playbackError: null,
      };
    });
  };

  const handleFinishSongRequest = (expectedChannelId?: string) => {
    const req = activeSongRequestRef.current;
    activeSongRequestRef.current = null;
    lastLoadedTrackIdRef.current = null;
    lastRadioSlotKeyRef.current = null;
    if (req) {
      void updateSongRequestStatus(req.channelId, req.id, 'completed');
      setChannelSongRequests((prev) =>
        prev.map((r) => (r.id === req.id ? { ...r, status: 'completed' } : r))
      );
    }
    setPlayback((prev) => {
      if (!prev || prev.mode !== 'channel') return prev;
      if (expectedChannelId && prev.channel?.id !== expectedChannelId) return prev;
      return {
        ...prev,
        isPlayingRequest: false,
        requestByUsername: undefined,
        track: undefined,
        audioUrl: null,
        synthPresetId: null,
        revokeOnCleanup: false,
        isLoading: Boolean(prev.syncState?.currentSlot),
        playbackError: null,
      };
    });
  };

  const handlePreviewChannelIntro = async (channel: RadioChannel) => {
    unlockAudioOnGesture();
    setActiveAlbumQueue([]);
    if (!channel.introId || (channel.introChunkCount || 0) <= 0) return;

    if (activeChannelRef.current) {
      void leaveChannelPresence(activeChannelRef.current, user);
      activeChannelRef.current = null;
    }
    lastLoadedTrackIdRef.current = channel.introId;

    const previewTrack: AudioTrack = {
      id: channel.introId,
      ownerId: channel.ownerId,
      ownerName: channel.ownerName,
      channelId: channel.id,
      channelName: channel.name,
      channelIsPublic: channel.isPublic,
      kind: 'talk',
      title: `Intro: ${channel.introTitle || channel.name}`,
      artistOrHost: channel.name,
      fileName: channel.introFileName || 'intro.mp3',
      mimeType: channel.introMimeType || 'audio/mpeg',
      fileSizeBytes: 0,
      durationSeconds: channel.introDurationSeconds || 10,
      visibility: 'channel_only',
      storageMode: 'firestore_chunks',
      chunkCount: channel.introChunkCount || 1,
      coverImageURL: channel.coverImageURL,
      playCount: 0,
      createdAtMs: channel.updatedAtMs,
      updatedAtMs: channel.updatedAtMs,
    };

    setPlayback({
      mode: 'track',
      track: previewTrack,
      audioUrl: null,
      synthPresetId: null,
      revokeOnCleanup: false,
      isLoading: true,
      playbackError: null,
    });
    setIsPlaying(true);

    try {
      const src = await resolveChannelIntroAudioSource(channel);
      setPlayback((prev) => {
        if (!prev || prev.mode !== 'track' || prev.track?.id !== previewTrack.id) return prev;
        return {
          ...prev,
          audioUrl: src.url,
          synthPresetId: null,
          revokeOnCleanup: src.revoke,
          isLoading: false,
          playbackError: null,
        };
      });
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'Unable to preview Radio Intro.');
      setIsPlaying(false);
      setPlayback(null);
    }
  };

  const handleTuneIn = async (channel: RadioChannel) => {
    unlockAudioOnGesture();
    liveMicStreamPlayer.unlock();
    setActiveAlbumQueue([]);
    if (liveMicSessionRef.current && liveMicSessionRef.current.channel.id !== channel.id) {
      await stopOwnerLiveBroadcast(false);
    }

    if (activeChannelRef.current && activeChannelRef.current.id !== channel.id) {
      void leaveChannelPresence(activeChannelRef.current, user);
    }
    activeChannelRef.current = channel;
    lastLoadedTrackIdRef.current = null;
    lastRadioSlotKeyRef.current = null;
    activeSongRequestRef.current = null;

    const items = (channelPlaylists[channel.id] || []).filter(
      (it) => it.isActive !== false
    );
    const playlistSongs = items
      .filter((it) => it.kind === 'song')
      .map((it) => tracksById[it.trackId])
      .filter(Boolean);
    const songs =
      channel.songSourceMode === 'trending' ? trendingTop30Songs : playlistSongs;
    const talks = items
      .filter((it) => it.kind === 'talk')
      .map((it) => tracksById[it.trackId])
      .filter(Boolean);

    const channelAdsPool =
      channel.adSelectionMode === 'selected'
        ? activeAds.filter((a) => (channel.selectedAdIds || []).includes(a.id))
        : activeAds;

    const sync = computeUniversalSyncState(
      songs,
      talks,
      channel.layoutPattern,
      Date.now(),
      channel.id,
      channel.adsActive !== false,
      normalizeAdBreakSeconds(channel.adBreakSeconds),
      channelAdsPool
    );

    const hasActiveIntro = Boolean(
      channel.introEnabled &&
        channel.introId &&
        (channel.introChunkCount || 0) > 0 &&
        !channel.isStarterDemo
    );

    setPlayback({
      mode: 'channel',
      channel,
      syncState: sync,
      isPlayingIntro: hasActiveIntro,
      audioUrl: null,
      synthPresetId: null,
      revokeOnCleanup: false,
      isLoading: hasActiveIntro || Boolean(sync.currentSlot),
      playbackError: null,
    });
    setIsPlaying(true);

    if (hasActiveIntro) {
      void resolveChannelIntroAudioSource(channel)
        .then((src) => {
          setPlayback((prev) => {
            if (
              !prev ||
              prev.mode !== 'channel' ||
              prev.channel?.id !== channel.id ||
              !prev.isPlayingIntro
            ) {
              return prev;
            }
            return {
              ...prev,
              audioUrl: src.url,
              synthPresetId: null,
              revokeOnCleanup: src.revoke,
              isLoading: false,
              playbackError: null,
            };
          });
        })
        .catch(() => {
          handleFinishChannelIntro(channel.id);
        });
    }

    const playRes = await recordChannelPlayWithCooldown(channel, profile);
    recordWrappedUpdate((prev) => applyRadioTuneInToWrapped(prev, channel));
    if (playRes.isSelfOwned) {
      showNotice(`Tuned into ${channel.name} (24/7 synced · own radio plays are not counted).`);
    } else if (!playRes.counted) {
      const mins = Math.ceil(playRes.cooldownRemainingMs / 60000);
      showNotice(`Tuned into ${channel.name} (24/7 synced). Next Play count in ${mins}m.`);
    } else {
      showNotice(`Tuned into ${channel.name} · +1 Play counted (24/7 synced).`);
    }

    await joinChannelPresence(channel, user, profile?.username);
  };

  const handlePlaySong = async (
    track: AudioTrack,
    keepAlbumQueue = false,
    initialSeekSeconds = 0
  ) => {
    unlockAudioOnGesture();
    await stopOwnerLiveBroadcast(false);
    liveMicStreamPlayer.stop();
    if (!keepAlbumQueue) {
      setActiveAlbumQueue([]);
    }

    if (activeChannelRef.current) {
      void leaveChannelPresence(activeChannelRef.current, user);
      activeChannelRef.current = null;
    }
    lastLoadedTrackIdRef.current = track.id;
    lastRadioSlotKeyRef.current = null;
    activeSongRequestRef.current = null;

    setPlayback({
      mode: 'track',
      track,
      audioUrl: null,
      synthPresetId: null,
      revokeOnCleanup: false,
      isLoading: true,
      playbackError: null,
      initialSeekSeconds: initialSeekSeconds > 0 ? initialSeekSeconds : undefined,
    });
    setIsPlaying(true);

    const streamRes = await recordTrackStreamWithCooldown(track, profile);
    recordWrappedUpdate((prev) => applySongPlayToWrapped(prev, track));
    if (streamRes.isSelfOwned) {
      showNotice(`Streaming "${track.title}" (own song streams are not counted).`);
    } else if (!streamRes.counted) {
      const secs = Math.ceil(streamRes.cooldownRemainingMs / 1000);
      showNotice(`Streaming "${track.title}". Next stream count in ${secs}s.`);
    }

    try {
      const src = await resolveTrackAudioSource(track);
      setPlayback((prev) => {
        if (!prev || prev.mode !== 'track' || prev.track?.id !== track.id) return prev;
        return {
          ...prev,
          audioUrl: src.kind === 'url' ? src.url : null,
          synthPresetId: src.kind === 'synth' ? src.presetId : null,
          revokeOnCleanup: src.kind === 'url' ? src.revoke : false,
          isLoading: false,
          playbackError: null,
        };
      });
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'Unable to load this song.');
      setIsPlaying(false);
      setPlayback(null);
    }
  };

  const handlePlayAlbum = async (album: Album, orderedTracks: AudioTrack[]) => {
    if (orderedTracks.length === 0) {
      showNotice(`No playable songs found in album "${album.title}".`);
      return;
    }
    setActiveAlbumQueue(orderedTracks);
    await handlePlaySong(orderedTracks[0], true);
  };

  const handlePlayAd = async (ad: AudioAd) => {
    unlockAudioOnGesture();
    await stopOwnerLiveBroadcast(false);
    liveMicStreamPlayer.stop();
    setActiveAlbumQueue([]);

    if (activeChannelRef.current) {
      void leaveChannelPresence(activeChannelRef.current, user);
      activeChannelRef.current = null;
    }
    lastLoadedTrackIdRef.current = ad.id;
    const adTrack = adToAudioTrack(ad);

    setPlayback({
      mode: 'track',
      track: adTrack,
      audioUrl: null,
      synthPresetId: null,
      revokeOnCleanup: false,
      isLoading: true,
      playbackError: null,
    });
    setIsPlaying(true);
    void recordAdStreamWithCooldown(ad);

    try {
      const src = await resolveAdAudioSource(ad);
      setPlayback((prev) => {
        if (!prev || prev.mode !== 'track' || prev.track?.id !== ad.id) return prev;
        return {
          ...prev,
          audioUrl: src.kind === 'url' ? src.url : null,
          synthPresetId: null,
          revokeOnCleanup: src.kind === 'url' ? src.revoke : false,
          isLoading: false,
          playbackError: null,
        };
      });
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'Unable to load this AD audio.');
      setIsPlaying(false);
      setPlayback(null);
    }
  };

  const handleToggleFavoriteChannel = async (channel: RadioChannel) => {
    const currentlyFav = favoriteChannelIds.has(channel.id);
    const nextFav = !currentlyFav;
    const nextList = nextFav
      ? Array.from(new Set([...favoriteChannelIdsList, channel.id]))
      : favoriteChannelIdsList.filter((id) => id !== channel.id);
    setFavoriteChannelIdsList(nextList);
    saveLocalFavoriteChannelIds(nextList);

    const optimisticCount = Math.max(
      0,
      Number(channel.followerCount || 0) + (nextFav ? 1 : -1)
    );
    const patchChannelCount = (count: number) => {
      setFirestorePublicChannels((prev) =>
        prev.map((c) => (c.id === channel.id ? { ...c, followerCount: count } : c))
      );
      setMyChannels((prev) =>
        prev.map((c) => (c.id === channel.id ? { ...c, followerCount: count } : c))
      );
      setActiveChannelMenu((prev) =>
        prev && prev.id === channel.id ? { ...prev, followerCount: count } : prev
      );
    };

    if (user) {
      patchChannelCount(optimisticCount);
      try {
        const persisted = await setFavoriteChannel(user.uid, channel.id, nextFav);
        if (typeof persisted === 'number') {
          patchChannelCount(persisted);
        }
      } catch (err) {
        patchChannelCount(Math.max(0, Number(channel.followerCount || 0)));
        setFavoriteChannelIdsList(favoriteChannelIdsList);
        saveLocalFavoriteChannelIds(favoriteChannelIdsList);
        showNotice(err instanceof Error ? err.message : 'Could not update favorite radio.');
        return;
      }
    }
    showNotice(
      nextFav
        ? `Following "${channel.name}" — pinned to the top of Discover.`
        : `Unfollowed "${channel.name}".`
    );
  };

  const handleSetSongReaction = async (track: AudioTrack, clicked: SongReactionValue) => {
    if (!user) {
      setAuthModalOpen(true);
      showNotice('Sign in to like or dislike songs.');
      return;
    }
    if (track.isStarterDemo || track.channelId === 'ads' || track.channelId === 'podcast') {
      return;
    }
    const prevRx = mySongReactions[track.id]?.reaction || null;
    const nextRx: SongReactionValue | null = prevRx === clicked ? null : clicked;
    const prevLikes = Math.max(0, Number(track.likeCount || 0));
    const prevDislikes = Math.max(0, Number(track.dislikeCount || 0));
    let nextLikes = prevLikes;
    let nextDislikes = prevDislikes;
    if (prevRx === 'like') nextLikes = Math.max(0, nextLikes - 1);
    if (prevRx === 'dislike') nextDislikes = Math.max(0, nextDislikes - 1);
    if (nextRx === 'like') nextLikes += 1;
    if (nextRx === 'dislike') nextDislikes += 1;

    const patchTrackCounts = (likeCount: number, dislikeCount: number) => {
      setTracksById((prev) =>
        prev[track.id]
          ? { ...prev, [track.id]: { ...prev[track.id], likeCount, dislikeCount } }
          : prev
      );
      setFirestorePublicSongs((prev) =>
        prev.map((t) => (t.id === track.id ? { ...t, likeCount, dislikeCount } : t))
      );
      setViewingProfileSongs((prev) =>
        prev.map((t) => (t.id === track.id ? { ...t, likeCount, dislikeCount } : t))
      );
      setActiveSongMenu((prev) =>
        prev && prev.id === track.id ? { ...prev, likeCount, dislikeCount } : prev
      );
    };

    patchTrackCounts(nextLikes, nextDislikes);
    setMySongReactions((prev) => {
      const copy = { ...prev };
      if (nextRx === null) {
        delete copy[track.id];
      } else {
        copy[track.id] = {
          trackId: track.id,
          userId: user.uid,
          reaction: nextRx,
          updatedAtMs: Date.now(),
        };
      }
      return copy;
    });

    try {
      const res = await setSongReaction(user.uid, track.id, nextRx);
      if (res) {
        patchTrackCounts(res.likeCount, res.dislikeCount);
      }
    } catch (err) {
      patchTrackCounts(prevLikes, prevDislikes);
      setMySongReactions((prev) => {
        const copy = { ...prev };
        if (prevRx === null) {
          delete copy[track.id];
        } else {
          copy[track.id] = {
            trackId: track.id,
            userId: user.uid,
            reaction: prevRx,
            updatedAtMs: Date.now(),
          };
        }
        return copy;
      });
      showNotice(err instanceof Error ? err.message : 'Could not update song reaction.');
    }
  };

  const handleClearListenProgress = async (itemId: string) => {
    const uidKey = user?.uid || 'guest';
    setListenProgressList((prev) => {
      const next = prev.filter((item) => item.itemId !== itemId);
      saveLocalListenProgress(uidKey, next);
      return next;
    });
    if (user) {
      try {
        await clearListenProgress(user.uid, itemId);
      } catch {
        // Non-blocking
      }
    }
  };

  const handleSaveListenProgressTick = (
    track: AudioTrack,
    positionSeconds: number,
    durationSeconds: number,
    forceFirestore = false
  ) => {
    if (!track || track.channelId === 'ads') return;
    if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return;
    if (!Number.isFinite(positionSeconds) || positionSeconds < 0) return;

    const pct = positionSeconds / durationSeconds;
    if (pct >= 0.97) {
      void handleClearListenProgress(track.id);
      return;
    }
    if (positionSeconds < 3) return;

    const isPodcast = track.channelId === 'podcast';
    const uidKey = user?.uid || 'guest';
    const epMatch = isPodcast ? track.artistOrHost.match(/Ep #(\d+)/) : null;
    const record: ListenProgressRecord = {
      itemId: track.id,
      userId: uidKey,
      itemType: isPodcast ? 'podcast_episode' : 'song',
      title: track.title,
      subtitle: track.artistOrHost,
      podcastId: isPodcast ? track.channelName : undefined,
      episodeNumber: epMatch ? Number(epMatch[1]) : undefined,
      coverImageURL: track.coverImageURL,
      positionSeconds: Math.round(positionSeconds * 10) / 10,
      durationSeconds: Math.round(durationSeconds * 10) / 10,
      updatedAtMs: Date.now(),
    };

    setListenProgressList((prev) => {
      const next = [record, ...prev.filter((item) => item.itemId !== record.itemId)].slice(0, 30);
      saveLocalListenProgress(uidKey, next);
      return next;
    });

    if (user) {
      const now = Date.now();
      const prevSave = lastProgressFirestoreSaveRef.current;
      if (forceFirestore || !prevSave || prevSave.itemId !== track.id || now - prevSave.atMs >= 10000) {
        lastProgressFirestoreSaveRef.current = { itemId: track.id, atMs: now };
        void saveListenProgress(user.uid, {
          itemId: record.itemId,
          itemType: record.itemType,
          title: record.title,
          subtitle: record.subtitle,
          podcastId: record.podcastId,
          episodeNumber: record.episodeNumber,
          coverImageURL: record.coverImageURL,
          positionSeconds: record.positionSeconds,
          durationSeconds: record.durationSeconds,
        });
      }
    }
  };

  const handleResumeListenProgress = async (item: ListenProgressRecord) => {
    if (item.itemType === 'song') {
      const local =
        tracksById[item.itemId] || publicSongs.find((t) => t.id === item.itemId) || null;
      const found = local || (await fetchTrackById(item.itemId));
      if (!found) {
        showNotice('That song is no longer available.');
        void handleClearListenProgress(item.itemId);
        return;
      }
      await handlePlaySong(found, false, item.positionSeconds);
      return;
    }

    const podId = item.podcastId;
    if (!podId) {
      showNotice('Could not locate this podcast episode.');
      return;
    }
    const localPod = podcasts.find((p) => p.id === podId) || null;
    const foundPod = localPod || (await fetchPodcastById(podId));
    if (!foundPod) {
      showNotice('That podcast is no longer available.');
      void handleClearListenProgress(item.itemId);
      return;
    }

    const foundEp = await new Promise<PodcastEpisode | null>((resolve) => {
      let settled = false;
      const unsub = subscribePodcastEpisodes(foundPod.id, (eps) => {
        if (settled) return;
        settled = true;
        unsub();
        resolve(eps.find((e) => e.id === item.itemId) || null);
      });
      window.setTimeout(() => {
        if (settled) return;
        settled = true;
        unsub();
        resolve(null);
      }, 4000);
    });

    if (!foundEp) {
      showNotice('That podcast episode is no longer available.');
      void handleClearListenProgress(item.itemId);
      return;
    }
    await handlePlayPodcastEpisode(foundPod, foundEp, item.positionSeconds);
  };

  const handleCreatePlaylist = async (input: {
    title: string;
    description?: string;
    isPublic: boolean;
    trackIds?: string[];
  }): Promise<UserPlaylist | null> => {
    if (!user || !profile) {
      setAuthModalOpen(true);
      return null;
    }
    const created = await createUserPlaylist(
      { uid: user.uid, username: profile.username },
      input
    );
    showNotice(`Created playlist "${created.title}".`);
    return created;
  };

  const handleAddTrackToPlaylist = async (playlist: UserPlaylist, trackId: string) => {
    if (!user) {
      setAuthModalOpen(true);
      return;
    }
    const added = await addTrackToUserPlaylist(playlist, trackId);
    showNotice(
      added ? `Added song to "${playlist.title}".` : `Song is already in "${playlist.title}".`
    );
  };

  const handleCreatePlaylistWithTrack = async (title: string, trackId: string) => {
    const created = await handleCreatePlaylist({
      title,
      isPublic: true,
      trackIds: [trackId],
    });
    if (created) {
      showNotice(`Created "${created.title}" and added song.`);
    }
  };

  const handlePlayPodcastEpisode = async (
    podcast: Podcast,
    episode: PodcastEpisode,
    initialSeekSeconds = 0
  ) => {
    unlockAudioOnGesture();
    await stopOwnerLiveBroadcast(false);
    liveMicStreamPlayer.stop();
    setActiveAlbumQueue([]);

    if (activeChannelRef.current) {
      void leaveChannelPresence(activeChannelRef.current, user);
      activeChannelRef.current = null;
    }
    lastLoadedTrackIdRef.current = episode.id;

    const syntheticTrack: AudioTrack = {
      id: episode.id,
      ownerId: episode.ownerId,
      ownerName: episode.ownerName,
      channelId: 'podcast',
      channelName: podcast.id,
      channelIsPublic: true,
      kind: 'talk',
      title: episode.title,
      artistOrHost: `${podcast.title} · Ep #${episode.episodeNumber}`,
      fileName: episode.fileName,
      mimeType: episode.mimeType,
      fileSizeBytes: episode.fileSizeBytes,
      durationSeconds: episode.durationSeconds,
      visibility: 'public',
      storageMode: episode.storageMode,
      chunkCount: episode.chunkCount,
      synthPresetId: episode.synthPresetId,
      coverImageURL: podcast.coverImageURL,
      playCount: episode.playCount,
      isStarterDemo: podcast.isStarterDemo,
      createdAtMs: episode.createdAtMs,
      updatedAtMs: episode.updatedAtMs,
    };

    setPlayback({
      mode: 'track',
      track: syntheticTrack,
      audioUrl: null,
      synthPresetId: null,
      revokeOnCleanup: false,
      isLoading: true,
      playbackError: null,
      initialSeekSeconds: initialSeekSeconds > 0 ? initialSeekSeconds : undefined,
    });
    setIsPlaying(true);

    const res = await recordPodcastEpisodePlayWithCooldown(podcast, episode, profile);
    recordWrappedUpdate((prev) => applyPodcastPlayToWrapped(prev, podcast));
    if (res.isSelfOwned) {
      showNotice(`Playing "${episode.title}" (own podcast plays are not counted).`);
    } else if (res.counted) {
      setActivePodcastEpisodes((prev) =>
        prev.map((ep) =>
          ep.id === episode.id ? { ...ep, playCount: ep.playCount + 1 } : ep
        )
      );
      setPodcasts((prev) =>
        prev.map((p) =>
          p.id === podcast.id ? { ...p, totalPlays: p.totalPlays + 1 } : p
        )
      );
    }

    try {
      const src = await resolvePodcastEpisodeAudioSource(podcast.id, episode);
      setPlayback((prev) => {
        if (!prev || prev.mode !== 'track' || prev.track?.id !== episode.id) return prev;
        return {
          ...prev,
          audioUrl: src.kind === 'url' ? src.url : null,
          synthPresetId: src.kind === 'synth' ? src.presetId : null,
          revokeOnCleanup: src.kind === 'url' ? src.revoke : false,
          isLoading: false,
          playbackError: null,
        };
      });
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'Unable to load this episode audio.');
      setIsPlaying(false);
      setPlayback(null);
    }
  };

  const handleStopPlayback = async () => {
    await stopOwnerLiveBroadcast(false);
    liveMicStreamPlayer.stop();
    setActiveAlbumQueue([]);
    if (activeChannelRef.current) {
      await leaveChannelPresence(activeChannelRef.current, user);
      activeChannelRef.current = null;
    }
    lastLoadedTrackIdRef.current = null;
    lastRadioSlotKeyRef.current = null;
    activeSongRequestRef.current = null;
    setIsPlaying(false);
    setPlayback(null);
  };

  const handleConfirmDelete = async () => {
    if (!confirmModal) return;
    setConfirmBusy(true);
    setConfirmError(null);
    const safeStop = async () => {
      try {
        await handleStopPlayback();
      } catch {
        activeChannelRef.current = null;
        lastLoadedTrackIdRef.current = null;
        setIsPlaying(false);
        setPlayback(null);
      }
    };
    try {
      if (confirmModal.kind === 'song') {
        const track = confirmModal.track;
        await deleteAudioTrack(track);
        setTracksById((prev) => {
          const next = { ...prev };
          delete next[track.id];
          return next;
        });
        if (activeSongMenu?.id === track.id) setActiveSongMenu(null);
        if (
          playback?.track?.id === track.id ||
          playback?.syncState?.currentSlot?.track.id === track.id
        ) {
          await safeStop();
        }
        showNotice(`Deleted song "${track.title}".`);
      } else if (confirmModal.kind === 'album') {
        const album = confirmModal.album;
        await deleteAlbum(album);
        showNotice(`Deleted album "${album.title}". Your songs remain in your profile.`);
      } else if (confirmModal.kind === 'channel') {
        const channel = confirmModal.channel;
        await deleteRadioChannel(profile, channel);
        if (activeChannelMenu?.id === channel.id) setActiveChannelMenu(null);
        if (selectedDashboardChannelId === channel.id) setSelectedDashboardChannelId(null);
        if (playback?.mode === 'channel' && playback.channel?.id === channel.id) {
          await safeStop();
        }
        showNotice(`Deleted radio station "${channel.name}".`);
      } else if (confirmModal.kind === 'ad') {
        const ad = confirmModal.ad;
        await deleteAudioAd(ad);
        if (
          playback?.track?.id === ad.id ||
          playback?.syncState?.currentSlot?.ad?.id === ad.id
        ) {
          await safeStop();
        }
        showNotice(`Deleted AD "${ad.title}".`);
      } else if (confirmModal.kind === 'account') {
        const target = confirmModal.user;
        await permanentlyRemoveAccount(target);
        if (viewingProfile?.uid === target.uid) setViewingProfile(null);
        if (activeChannelMenu?.ownerId === target.uid) setActiveChannelMenu(null);
        if (activeSongMenu?.ownerId === target.uid) setActiveSongMenu(null);
        if (
          playback?.channel?.ownerId === target.uid ||
          playback?.track?.ownerId === target.uid
        ) {
          await safeStop();
        }
        showNotice(`Permanently removed account "${target.username}" and all its content.`);
      } else if (confirmModal.kind === 'podcast') {
        const pod = confirmModal.podcast;
        await deletePodcastShow(pod);
        if (activePodcastDetail?.id === pod.id) setActivePodcastDetail(null);
        if (playback?.track?.channelId === 'podcast' && playback.track.channelName === pod.id) {
          await safeStop();
        }
        showNotice(`Deleted podcast "${pod.title}".`);
      } else if (confirmModal.kind === 'podcast_episode') {
        const { podcast: pod, episode: ep } = confirmModal;
        await deletePodcastEpisode(pod, ep);
        if (playback?.track?.id === ep.id) {
          await safeStop();
        }
        showNotice(`Deleted episode "${ep.title}".`);
      } else if (confirmModal.kind === 'reset_stats') {
        await resetAllPlaysAndStreams(profile, user);
        setTracksById((prev) => {
          const next: Record<string, AudioTrack> = {};
          for (const [id, t] of Object.entries(prev)) {
            next[id] = { ...t, playCount: 0, recentStreamsByDay: {} };
          }
          return next;
        });
        showNotice('Reset all plays and streams across Dompify to 0.');
      }
      setConfirmModal(null);
      setConfirmError(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to complete action.';
      setConfirmError(msg);
      showNotice(msg);
    } finally {
      setConfirmBusy(false);
    }
  };

  const dashboardChannel = useMemo(
    () => myChannels.find((c) => c.id === selectedDashboardChannelId) || null,
    [myChannels, selectedDashboardChannelId]
  );

  const syncedSongMenu = useMemo(
    () => (activeSongMenu ? tracksById[activeSongMenu.id] || activeSongMenu : null),
    [activeSongMenu, tracksById]
  );

  const syncedChannelMenu = useMemo(() => {
    if (!activeChannelMenu) return null;
    return (
      myChannels.find((c) => c.id === activeChannelMenu.id) ||
      publicChannels.find((c) => c.id === activeChannelMenu.id) ||
      activeChannelMenu
    );
  }, [activeChannelMenu, myChannels, publicChannels]);

  const syncedPodcastDetail = useMemo(
    () =>
      activePodcastDetail
        ? podcasts.find((p) => p.id === activePodcastDetail.id) || activePodcastDetail
        : null,
    [activePodcastDetail, podcasts]
  );

  const handleOpenTrackOrPodcastMenu = (t: AudioTrack) => {
    if (t.channelId === 'podcast') {
      const pod = podcasts.find((p) => p.id === t.channelName || p.id === t.id);
      if (pod) {
        setActivePodcastDetail(pod);
        return;
      }
    }
    setActiveSongMenu(t);
  };

  const syncedProfileChannels = useMemo(() => {
    if (!syncedViewingProfile) return [];
    const uid = syncedViewingProfile.uid;
    const isOwnOrDom = Boolean(user && (user.uid === uid || viewerIsDompinator));
    const combined =
      user && user.uid === uid
        ? [...myChannels, ...publicChannels.filter((c) => c.ownerId === uid)]
        : publicChannels.filter((c) => c.ownerId === uid);
    const seen = new Set<string>();
    return combined.filter((c) => {
      if (seen.has(c.id)) return false;
      if (!c.isPublic && !isOwnOrDom) return false;
      seen.add(c.id);
      return true;
    });
  }, [syncedViewingProfile, user, viewerIsDompinator, myChannels, publicChannels]);

  const syncedProfilePodcasts = useMemo(() => {
    if (!syncedViewingProfile) return [];
    return podcasts.filter((p) => p.ownerId === syncedViewingProfile.uid);
  }, [syncedViewingProfile, podcasts]);

  const myPodcasts = useMemo(() => {
    if (!user) return [];
    return podcasts.filter((p) => p.ownerId === user.uid);
  }, [podcasts, user?.uid]);

  const breadcrumbLabel = dashboardChannel
    ? `My Channels / ${dashboardChannel.name}`
    : undefined;

  return (
    <>
      <SidebarLayout
        activeSection={activeSection}
        breadcrumbLabel={breadcrumbLabel}
        onNavigate={(sec) => {
          setSelectedDashboardChannelId(null);
          setActiveSection(sec);
        }}
        profile={profile}
        isSignedIn={Boolean(user)}
        onOpenAuth={() => setAuthModalOpen(true)}
        onOpenMyProfile={() => {
          if (profile) setViewingProfile(profile);
        }}
        onOpenWrapped={() => {
          setWrappedModalOpen(true);
          if (user) {
            void syncMyTasteProfile(user.uid, wrappedStatsRef.current);
          }
        }}
        onCreateChannelShortcut={() => {
          setSelectedDashboardChannelId(null);
          setActiveSection('my_channels');
          setShowCreateChannelForm(true);
        }}
      >
        {toastMsg && (
          <div className="mb-5 rounded-lg border border-emerald-500/35 bg-[#0B1713] px-4 py-2.5 text-xs sm:text-sm text-emerald-200">
            {toastMsg}
          </div>
        )}

        {activeSection === 'discover' && (
          <DiscoverView
            channels={publicChannels}
            users={allUsers}
            podcasts={podcasts}
            activeAds={activeAds}
            channelPlaylists={channelPlaylists}
            tracksById={tracksById}
            trueListenersByChannelId={trueListenersByChannelId}
            trendingTop30Songs={trendingTop30Songs}
            activeChannelId={playback?.mode === 'channel' ? playback.channel?.id || null : null}
            favoriteChannelIds={favoriteChannelIds}
            isSignedIn={Boolean(user)}
            viewerIsDompinator={viewerIsDompinator}
            nowMs={nowMs}
            onTuneIn={(ch) => void handleTuneIn(ch)}
            onToggleFavorite={(ch) => void handleToggleFavoriteChannel(ch)}
            onOpenChannelMenu={(ch) => setActiveChannelMenu(ch)}
            onRequestDeleteChannel={(ch) => openConfirmModal({ kind: 'channel', channel: ch })}
            onOpenUserProfile={(u) => setViewingProfile(u)}
            onOpenPodcast={(pod) => setActivePodcastDetail(pod)}
            onCreatePodcast={async (input) => {
              if (!user || !profile) throw new Error('Sign in required.');
              const created = await createPodcastShow(user, profile, input);
              showNotice(`Created podcast "${created.title}". Add your first episode now!`);
              return created;
            }}
            onCreateChannelClick={() => {
              if (!user) {
                setAuthModalOpen(true);
              } else {
                setSelectedDashboardChannelId(null);
                setActiveSection('my_channels');
                setShowCreateChannelForm(true);
              }
            }}
            onOpenSongBrowser={() => setActiveSection('song_browser')}
            onOpenAuth={() => setAuthModalOpen(true)}
            listenProgress={listenProgressList}
            onResumeProgress={(item) => void handleResumeListenProgress(item)}
            onDismissProgress={(itemId) => void handleClearListenProgress(itemId)}
          />
        )}

        {activeSection === 'leaderboard' && (
          <LeaderboardView
            publicSongs={publicSongs}
            users={allUsers}
            channels={publicChannels}
            podcasts={podcasts}
            trueListenersByChannelId={trueListenersByChannelId}
            activeChannelId={playback?.mode === 'channel' ? playback.channel?.id || null : null}
            activeTrackId={playback?.mode === 'track' ? playback.track?.id || null : null}
            nowMs={nowMs}
            favoriteChannelIds={favoriteChannelIds}
            songReactions={mySongReactions}
            onReactToSong={(t, rx) => void handleSetSongReaction(t, rx)}
            onToggleFavorite={(ch) => void handleToggleFavoriteChannel(ch)}
            onPlaySong={(t) => void handlePlaySong(t)}
            onOpenSongMenu={(t) => setActiveSongMenu(t)}
            onOpenUserProfile={(u) => setViewingProfile(u)}
            onTuneIn={(ch) => void handleTuneIn(ch)}
            onOpenChannelMenu={(ch) => setActiveChannelMenu(ch)}
            onOpenPodcast={(pod) => setActivePodcastDetail(pod)}
          />
        )}

        {activeSection === 'song_browser' && (
          <SongBrowserView
            publicSongs={publicSongs}
            myChannels={myChannels}
            activeTrackId={playback?.mode === 'track' ? playback.track?.id || null : null}
            currentUserId={user?.uid || null}
            viewerIsDompinator={viewerIsDompinator}
            songReactions={mySongReactions}
            playlists={myPlaylists}
            onReactToSong={(t, rx) => void handleSetSongReaction(t, rx)}
            onRequireAuth={() => setAuthModalOpen(true)}
            onAddToPlaylist={handleAddTrackToPlaylist}
            onCreatePlaylistWithTrack={handleCreatePlaylistWithTrack}
            onPlaySong={(t) => void handlePlaySong(t)}
            onOpenSongMenu={(t) => setActiveSongMenu(t)}
            onRequestDeleteSong={(t) => openConfirmModal({ kind: 'song', track: t })}
            onAddSongToChannel={async (ch, track) => {
              if (!user) {
                setAuthModalOpen(true);
                return;
              }
              const currentCount = (channelPlaylists[ch.id] || []).length;
              await attachPublicTrackToChannel(user, ch, track, currentCount);
            }}
          />
        )}

        {activeSection === 'library' && (
          <MyLibraryView
            currentUser={profile}
            allSongs={publicSongs}
            listenProgress={listenProgressList}
            songReactions={mySongReactions}
            playlists={myPlaylists}
            activeTrackId={playback?.mode === 'track' ? playback.track?.id || null : null}
            onRequireAuth={() => setAuthModalOpen(true)}
            onResumeProgress={(item) => void handleResumeListenProgress(item)}
            onDismissProgress={(itemId) => void handleClearListenProgress(itemId)}
            onPlayTrack={(track, queue) => {
              if (queue && queue.length > 0) {
                setActiveAlbumQueue(queue);
                void handlePlaySong(track, true);
              } else {
                void handlePlaySong(track);
              }
            }}
            onOpenSongDetail={(t) => setActiveSongMenu(t)}
            onReactToSong={(t, rx) => void handleSetSongReaction(t, rx)}
            onCreatePlaylist={handleCreatePlaylist}
            onUpdatePlaylist={async (playlistId, updates) => {
              await updateUserPlaylist(playlistId, updates);
              showNotice('Updated playlist.');
            }}
            onAddTrackToPlaylist={handleAddTrackToPlaylist}
            onRemoveTrackFromPlaylist={async (playlist, trackId) => {
              await removeTrackFromUserPlaylist(playlist, trackId);
              showNotice(`Removed song from "${playlist.title}".`);
            }}
            onDeletePlaylist={async (playlistId) => {
              await deleteUserPlaylist(playlistId);
              showNotice('Deleted playlist.');
            }}
            onCreatePlaylistWithTrack={handleCreatePlaylistWithTrack}
          />
        )}

        {activeSection === 'create' && (
          <CreateView
            currentUser={profile}
            aiSongs={myAiSongs}
            nowMs={nowMs}
            onRequireAuth={() => setAuthModalOpen(true)}
            onSaveGeneratedSong={async (input) => {
              if (!user) throw new Error('Sign in required.');
              return saveGeneratedAiSong(user.uid, input);
            }}
            onToggleKeep={async (song, keep) => {
              if (!user) return;
              await setAiSongKept(user.uid, song.id, keep);
              showNotice(
                keep
                  ? `Kept "${song.title}" permanently!`
                  : `"${song.title}" will auto-delete in 24 hours unless kept.`
              );
            }}
            onRenameSong={async (song, newTitle) => {
              if (!user) return;
              await renameAiSong(user.uid, song.id, newTitle);
              showNotice(`Renamed to "${newTitle}".`);
            }}
            onDeleteSong={async (song) => {
              if (!user) return;
              await deleteAiSong(user.uid, song.id);
              showNotice(`Deleted "${song.title}".`);
            }}
            onPublishSong={async (song) => {
              if (!user || !profile) throw new Error('Sign in required.');
              const published = await publishAiSongToDompify(user, profile, song, {
                visibility: 'public',
              });
              return published;
            }}
            onOpenPublishedSong={async (trackId) => {
              const found =
                publicSongs.find((t) => t.id === trackId) || (await fetchTrackById(trackId));
              if (found) setActiveSongMenu(found);
            }}
            onNotify={showNotice}
          />
        )}

        {activeSection === 'ad_menu' && (
          <AdMenuView
            activeAds={activeAds}
            myChannels={myChannels}
            isSignedIn={Boolean(user)}
            profile={profile}
            viewerIsDompinator={viewerIsDompinator}
            activeAdId={
              playback?.mode === 'track' && playback.track?.channelId === 'ads'
                ? playback.track.id
                : null
            }
            onPlayAd={(ad) => void handlePlayAd(ad)}
            onAddAdToChannel={async (ch, ad) => {
              await addAdToChannel(ch, ad);
            }}
            onOpenCreatorProfile={(creatorUid) => {
              const found = allUsers.find((u) => u.uid === creatorUid);
              if (found) setViewingProfile(found);
            }}
            onUploadAd={async (file, title, sponsorName, startActive, coverImageURL) => {
              if (!user || !profile) throw new Error('Sign in required.');
              await createAudioAd(user, profile, file, title, sponsorName, startActive, coverImageURL);
            }}
            onRequestDeleteAd={(ad) => openConfirmModal({ kind: 'ad', ad })}
            onOpenAuth={() => setAuthModalOpen(true)}
            onGoToMyChannels={() => {
              setSelectedDashboardChannelId(null);
              setActiveSection('my_channels');
            }}
          />
        )}

        {activeSection === 'my_channels' && !dashboardChannel && (
          <MyChannelsView
            user={user}
            profile={profile}
            myChannels={myChannels}
            myPodcasts={myPodcasts}
            showCreateForm={showCreateChannelForm}
            onToggleCreateForm={setShowCreateChannelForm}
            onOpenAuth={() => setAuthModalOpen(true)}
            onCreateChannel={async (input) => {
              if (!user || !profile) throw new Error('Sign in required.');
              return createRadioChannel(user, profile, input);
            }}
            onCreatePodcast={async (input) => {
              if (!user || !profile) throw new Error('Sign in required.');
              const created = await createPodcastShow(user, profile, input);
              showNotice(`Created podcast "${created.title}". Add your first episode now!`);
              return created;
            }}
            onOpenDashboard={(chId) => setSelectedDashboardChannelId(chId)}
            onOpenChannelMenu={(ch) => setActiveChannelMenu(ch)}
            onOpenPodcast={(pod) => setActivePodcastDetail(pod)}
            onTuneIn={(ch) => void handleTuneIn(ch)}
          />
        )}

        {activeSection === 'my_channels' && dashboardChannel && user && profile && (
          <ChannelDashboard
            channel={dashboardChannel}
            playlistItems={channelPlaylists[dashboardChannel.id] || []}
            tracksById={tracksById}
            publicTracks={publicSongs}
            trendingTop30Songs={trendingTop30Songs}
            activeAds={activeAds}
            listeners={(channelListenersMap[dashboardChannel.id] || []).filter(
              (l) => nowMs - l.lastSeenAtMs < ACTIVE_LISTENER_TTL_MS
            )}
            nowMs={nowMs}
            onBack={() => setSelectedDashboardChannelId(null)}
            onTuneIn={(ch) => void handleTuneIn(ch)}
            onPreviewTrack={(t) => void handlePlaySong(t)}
            onPreviewIntro={() => void handlePreviewChannelIntro(dashboardChannel)}
            onPlayAd={(ad) => void handlePlayAd(ad)}
            onOpenTrackMenu={(t) => setActiveSongMenu(t)}
            onOpenChannelMenu={(ch) => setActiveChannelMenu(ch)}
            onUploadTrack={async (file, kind, title, artistOrHost, visibility, coverImageURL) => {
              const orderIdx = (channelPlaylists[dashboardChannel.id] || []).length;
              await uploadAudioTrackToChannel(
                user,
                profile,
                dashboardChannel,
                file,
                kind,
                title,
                artistOrHost,
                visibility,
                orderIdx,
                coverImageURL
              );
            }}
            onSaveIntro={async (file, title) => {
              await saveChannelIntro(user, dashboardChannel, file, title);
              showNotice(`Saved Radio Intro for ${dashboardChannel.name}.`);
            }}
            onToggleIntroEnabled={async (enabled) => {
              await toggleChannelIntroEnabled(dashboardChannel, enabled);
              showNotice(enabled ? 'Radio Intro enabled.' : 'Radio Intro paused.');
            }}
            onDeleteIntro={async () => {
              await deleteChannelIntro(dashboardChannel);
              showNotice(`Removed Radio Intro from ${dashboardChannel.name}.`);
            }}
            onToggleTrackVisibility={async (track, nextVis) => {
              await toggleTrackVisibility(track, nextVis);
              showNotice(
                nextVis === 'public'
                  ? `"${track.title}" is now public in the Song Browser.`
                  : `"${track.title}" is now private to ${dashboardChannel.name}.`
              );
            }}
            onAttachPublicTrack={async (track) => {
              const orderIdx = (channelPlaylists[dashboardChannel.id] || []).length;
              await attachPublicTrackToChannel(user, dashboardChannel, track, orderIdx);
              showNotice(`Added "${track.title}" to ${dashboardChannel.name}.`);
            }}
            onTogglePlaylistItemActive={async (item, nextActive) => {
              await togglePlaylistItemActive(dashboardChannel.id, item, nextActive);
              showNotice(nextActive ? 'Activated in radio rotation.' : 'Inactivated in radio rotation.');
            }}
            onRemovePlaylistItem={async (item) => {
              await removePlaylistItemFromChannel(dashboardChannel, item, true, user.uid);
              showNotice('Removed from channel list.');
            }}
            onToggleAdsActive={async (nextActive) => {
              await toggleChannelAdsActive(dashboardChannel, nextActive);
              showNotice(nextActive ? 'ADS activated for channel.' : 'ADS inactivated for channel.');
            }}
            onUpdateSettings={async (updates) => {
              await updateChannelSettings(dashboardChannel, updates);
            }}
            onDeleteChannel={async () => {
              await deleteRadioChannel(profile, dashboardChannel);
              setSelectedDashboardChannelId(null);
              showNotice(`Deleted channel "${dashboardChannel.name}".`);
            }}
          />
        )}
      </SidebarLayout>

      {/* Automatically visible on right while listening to any radio channel */}
      {playback?.mode === 'channel' && playback.channel && (
        <LiveChatPanel
          channel={playback.channel}
          messages={liveChatMessages}
          trueListenerCount={
            trueListenersByChannelId[playback.channel.id] ?? playback.channel.activeListeners
          }
          isAudioPlaying={Boolean(isPlaying && !playback.isLoading && !playback.playbackError)}
          isPlayingIntro={Boolean(playback.isPlayingIntro)}
          isPlayingRequest={Boolean(playback.isPlayingRequest)}
          isLiveMicOnAir={Boolean(isLiveRecording || liveBroadcastState?.isLive)}
          canLiveRecord={Boolean(
            user &&
              !currentUserIsBanned &&
              playback.channel.ownerId === user.uid &&
              !playback.channel.isStarterDemo
          )}
          isLiveRecording={isLiveRecording}
          liveMicError={liveMicError}
          onToggleLiveRecording={() => void handleToggleLiveRecording()}
          isSignedIn={Boolean(user)}
          currentUserId={user?.uid || null}
          profile={profile}
          viewerIsDompinator={viewerIsDompinator}
          isCurrentUserBanned={currentUserIsBanned}
          searchableSongs={(() => {
            const merged = new Map<string, AudioTrack>();
            publicSongs.forEach((s) => {
              if (s.kind === 'song') merged.set(s.id, s);
            });
            Object.values(tracksById).forEach((s) => {
              if (s.kind === 'song' && s.channelId === playback.channel?.id) {
                merged.set(s.id, s);
              }
            });
            return Array.from(merged.values()).sort((a, b) => b.playCount - a.playCount);
          })()}
          songRequests={channelSongRequests}
          songRequestVotes={channelSongRequestVotes}
          onSendMessage={async (text) => {
            if (!user || !profile || !playback.channel) {
              setAuthModalOpen(true);
              return;
            }
            await sendChannelChatMessage(playback.channel, user, profile, text);
          }}
          onDeleteMessage={async (messageId) => {
            if (!playback.channel) return;
            await deleteChannelChatMessage(playback.channel.id, messageId);
          }}
          onSubmitSongRequest={async (track) => {
            if (!user || !profile || !playback.channel) {
              setAuthModalOpen(true);
              return;
            }
            const currentSlotIdx = playback.syncState?.currentSlot?.slotIndex ?? 0;
            await submitChannelSongRequest(
              playback.channel,
              user,
              profile,
              track,
              currentSlotIdx
            );
            showNotice(`Requested "${track.title}" to play next on ${playback.channel.name}.`);
          }}
          onVoteSongRequest={async (req, vote, existingVote) => {
            if (!user || !playback.channel) {
              setAuthModalOpen(true);
              return;
            }
            await voteOnSongRequest(playback.channel, req.id, user, vote, existingVote);
          }}
          onOpenAuth={() => setAuthModalOpen(true)}
          onOpenUserProfileByUid={(uid) => {
            const found = allUsers.find((u) => u.uid === uid);
            if (found) setViewingProfile(found);
          }}
        />
      )}

      <LivePlayerDock
        playback={playback}
        isPlaying={isPlaying}
        isLiveMicPaused={Boolean(
          playback?.mode === 'channel' && (isLiveRecording || liveBroadcastState?.isLive)
        )}
        onTogglePlayPause={() => setIsPlaying((p) => !p)}
        onStop={() => void handleStopPlayback()}
        onSkipIntro={() => handleFinishChannelIntro()}
        onTrackEnded={() => {
          if (playback?.mode === 'channel' && playback.isPlayingIntro) {
            handleFinishChannelIntro(playback.channel?.id);
          } else if (playback?.mode === 'channel' && playback.isPlayingRequest) {
            handleFinishSongRequest(playback.channel?.id);
          } else if (playback?.mode === 'track') {
            if (playback.track && playback.track.channelId !== 'ads') {
              void handleClearListenProgress(playback.track.id);
            }
            if (activeAlbumQueue.length > 0 && playback.track) {
              const idx = activeAlbumQueue.findIndex((t) => t.id === playback.track!.id);
              if (idx >= 0 && idx + 1 < activeAlbumQueue.length) {
                void handlePlaySong(activeAlbumQueue[idx + 1], true);
                return;
              }
              setActiveAlbumQueue([]);
            }
            setIsPlaying(false);
          }
        }}
        onOpenChannelMenu={(ch) => setActiveChannelMenu(ch)}
        onOpenTrackMenu={(t) => handleOpenTrackOrPodcastMenu(t)}
        onActualDurationDetected={(track, realDurationSec) => {
          if (track.channelId === 'ads' || track.channelId === 'podcast') return;
          const isWav = track.fileName.toLowerCase().endsWith('.wav');
          if (isWav && realDurationSec >= 20) return;
          setTracksById((prev) => ({
            ...prev,
            [track.id]: { ...track, durationSeconds: realDurationSec },
          }));
          if (user && track.ownerId === user.uid) {
            void updateTrackDuration(track.id, realDurationSec);
          }
        }}
        onProgressTick={(track, pos, dur) =>
          handleSaveListenProgressTick(track, pos, dur, false)
        }
        onProgressPauseOrStop={(track, pos, dur) =>
          handleSaveListenProgressTick(track, pos, dur, true)
        }
      />

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onEmailSignIn={async (email, password) => {
          await signInWithEmailPassword(email, password);
        }}
        onEmailCreateAccount={async (username, email, password) => {
          await createAccountWithEmailPassword(username, email, password);
        }}
        onGoogleSignIn={async () => {
          await signInWithGooglePopup();
        }}
      />

      <PodcastDetailModal
        podcast={syncedPodcastDetail}
        episodes={activePodcastEpisodes}
        creatorProfile={
          syncedPodcastDetail
            ? allUsers.find((u) => u.uid === syncedPodcastDetail.ownerId) || null
            : null
        }
        isOwner={Boolean(user && syncedPodcastDetail && user.uid === syncedPodcastDetail.ownerId)}
        viewerIsDompinator={viewerIsDompinator}
        isSignedIn={Boolean(user)}
        activeEpisodeId={
          playback?.mode === 'track' && playback.track?.channelId === 'podcast'
            ? playback.track.id
            : null
        }
        onClose={() => setActivePodcastDetail(null)}
        onOpenCreatorProfile={(creatorId) => {
          const found = allUsers.find((u) => u.uid === creatorId);
          setActivePodcastDetail(null);
          if (found) setViewingProfile(found);
        }}
        onPlayEpisode={(pod, ep) => void handlePlayPodcastEpisode(pod, ep)}
        onCreateEpisode={async (pod, file, title, description) => {
          if (!user || !profile) throw new Error('Sign in required.');
          await createPodcastEpisode(user, profile, pod, file, title, description);
          showNotice(`Saved episode "${title}" to "${pod.title}".`);
        }}
        onRequestDeleteEpisode={(pod, ep) =>
          openConfirmModal({ kind: 'podcast_episode', podcast: pod, episode: ep })
        }
        onRequestDeletePodcast={(pod) => openConfirmModal({ kind: 'podcast', podcast: pod })}
      />

      <SongDetailModal
        track={syncedSongMenu}
        creatorProfile={
          syncedSongMenu
            ? allUsers.find((u) => u.uid === syncedSongMenu.ownerId) || null
            : null
        }
        isOwner={Boolean(user && syncedSongMenu && user.uid === syncedSongMenu.ownerId)}
        viewerIsDompinator={viewerIsDompinator}
        isSignedIn={Boolean(user)}
        myReaction={syncedSongMenu ? mySongReactions[syncedSongMenu.id]?.reaction || null : null}
        playlists={myPlaylists}
        onReactToSong={(t, rx) => void handleSetSongReaction(t, rx)}
        onRequireAuth={() => setAuthModalOpen(true)}
        onAddToPlaylist={handleAddTrackToPlaylist}
        onCreatePlaylistWithTrack={handleCreatePlaylistWithTrack}
        onClose={() => setActiveSongMenu(null)}
        onOpenCreatorProfile={(creatorId) => {
          const found = allUsers.find((u) => u.uid === creatorId);
          setActiveSongMenu(null);
          if (found) setViewingProfile(found);
        }}
        onPlayAudio={(t) => void handlePlaySong(t)}
        onRequestDeleteTrack={(t) => openConfirmModal({ kind: 'song', track: t })}
        onUpdateTrack={async (track, updates) => {
          await updateTrackDetails(track, updates);
          const nextLyrics =
            updates.lyrics !== undefined && track.kind === 'song'
              ? updates.lyrics.trim() || undefined
              : track.lyrics;
          const patchedTrack: AudioTrack = {
            ...track,
            title: updates.title,
            artistOrHost: updates.artistOrHost,
            visibility: track.kind === 'talk' ? 'channel_only' : updates.visibility,
            coverImageURL: updates.coverImageURL || undefined,
            lyrics: nextLyrics,
            updatedAtMs: Date.now(),
          };
          setTracksById((prev) => ({
            ...prev,
            [track.id]: patchedTrack,
          }));
          setFirestorePublicSongs((prev) =>
            prev.map((t) => (t.id === track.id ? patchedTrack : t))
          );
          setViewingProfileSongs((prev) =>
            prev.map((t) => (t.id === track.id ? patchedTrack : t))
          );
          setActiveSongMenu((prev) => (prev && prev.id === track.id ? patchedTrack : prev));
          setPlayback((prev) =>
            prev && prev.track?.id === track.id
              ? {
                  ...prev,
                  track: {
                    ...prev.track,
                    title: updates.title,
                    artistOrHost: updates.artistOrHost,
                    coverImageURL: updates.coverImageURL || undefined,
                    lyrics: nextLyrics,
                  },
                }
              : prev
          );
          showNotice(`Updated "${updates.title}".`);
        }}
      />

      <ChannelDetailModal
        channel={syncedChannelMenu}
        creatorProfile={
          syncedChannelMenu
            ? allUsers.find((u) => u.uid === syncedChannelMenu.ownerId) || null
            : null
        }
        isOwner={Boolean(user && syncedChannelMenu && user.uid === syncedChannelMenu.ownerId)}
        viewerIsDompinator={viewerIsDompinator}
        isFavorite={Boolean(syncedChannelMenu && favoriteChannelIds.has(syncedChannelMenu.id))}
        trueListenerCount={
          syncedChannelMenu ? trueListenersByChannelId[syncedChannelMenu.id] : undefined
        }
        onClose={() => setActiveChannelMenu(null)}
        onOpenCreatorProfile={(creatorId) => {
          const found = allUsers.find((u) => u.uid === creatorId);
          setActiveChannelMenu(null);
          if (found) setViewingProfile(found);
        }}
        onTuneIn={(ch) => void handleTuneIn(ch)}
        onToggleFavorite={(ch) => void handleToggleFavoriteChannel(ch)}
        onOpenDashboard={(chId) => {
          setActiveSection('my_channels');
          setSelectedDashboardChannelId(chId);
        }}
        onRequestDeleteChannel={(ch) => openConfirmModal({ kind: 'channel', channel: ch })}
        onUpdateChannel={async (channel, updates) => {
          await updateChannelSettings(channel, updates);
          showNotice(`Updated channel "${updates.name}".`);
        }}
      />

      {activePlaylistModal && (
        <PlaylistDetailModal
          playlist={
            myPlaylists.find((p) => p.id === activePlaylistModal.id) || activePlaylistModal
          }
          tracks={activePlaylistModal.trackIds
            .map((id) => tracksById[id] || publicSongs.find((s) => s.id === id))
            .filter((t): t is AudioTrack => Boolean(t))}
          songReactions={mySongReactions}
          onClose={() => setActivePlaylistModal(null)}
          onPlayTrack={(track, queue) => {
            setActiveAlbumQueue(queue && queue.length > 0 ? queue : []);
            void handlePlaySong(track, Boolean(queue && queue.length > 0));
          }}
          onOpenSongDetail={(t) => {
            setActivePlaylistModal(null);
            setActiveSongMenu(t);
          }}
          onReactToSong={(t, rx) => void handleSetSongReaction(t, rx)}
        />
      )}

      <UserProfileModal
        profile={syncedViewingProfile}
        isOwnProfile={Boolean(
          user && syncedViewingProfile && user.uid === syncedViewingProfile.uid
        )}
        viewerIsDompinator={viewerIsDompinator}
        userSongs={viewingProfileSongs}
        userAlbums={viewingProfileAlbums}
        allKnownTracksById={tracksById}
        userChannels={syncedProfileChannels}
        userPodcasts={syncedProfilePodcasts}
        userAds={viewingProfileAds}
        topFans={
          user && syncedViewingProfile && user.uid === syncedViewingProfile.uid ? myTopFans : []
        }
        favoriteChannelIds={favoriteChannelIds}
        songReactions={mySongReactions}
        onReactToSong={(t, rx) => void handleSetSongReaction(t, rx)}
        trueListenersByChannelId={trueListenersByChannelId}
        onOpenUserProfileByUid={(uid) => {
          const found = allUsers.find((u) => u.uid === uid);
          if (found) setViewingProfile(found);
        }}
        onClose={() => setViewingProfile(null)}
        onPromotePro={async (target, nextTier) => {
          await updateUserPlanTier(target.uid, nextTier);
          showNotice(
            nextTier === 'pro'
              ? `Promoted ${target.username} to PRO (up to 6 radio channels & 3 active ADS).`
              : `Updated ${target.username} back to Standard.`
          );
        }}
        onSendWarning={async (target, msg) => {
          await sendUserWarning(target.uid, msg, profile?.username || 'Dompinator');
          showNotice(`Sent warning to ${target.username}.`);
        }}
        onBanUser={async (target, msg, durationMinutes) => {
          await banUserAccount(target.uid, msg, durationMinutes);
          showNotice(
            durationMinutes === null
              ? `Banned ${target.username} infinitely.`
              : `Banned ${target.username}.`
          );
        }}
        onUnbanUser={async (target) => {
          await unbanUserAccount(target.uid);
          showNotice(`Unbanned ${target.username}.`);
        }}
        onRequestRemoveAccount={(target) => openConfirmModal({ kind: 'account', user: target })}
        onChangePfpFile={async (file) => {
          if (!user) return;
          const dataUrl = await compressAvatarToDataUrl(file);
          await updateUserProfilePhoto(user.uid, dataUrl);
          showNotice('Profile picture updated.');
        }}
        onChangeUsername={async (newUsername) => {
          if (!user || !profile) return;
          const updated = await changeUsername(user, profile, newUsername);
          showNotice(`Username updated to ${updated}.`);
        }}
        onUploadSongToProfile={async (
          file,
          title,
          artist,
          visibility: TrackVisibility,
          coverImageURL
        ) => {
          if (!user || !profile) return;
          const created = await uploadSongToProfile(
            user,
            profile,
            file,
            title,
            artist,
            visibility,
            coverImageURL
          );
          setTracksById((prev) => ({ ...prev, [created.id]: created }));
        }}
        onCreateAlbum={async (input) => {
          if (!user || !profile) throw new Error('Sign in required.');
          const created = await createAlbum(user, profile, input);
          showNotice(`Created album "${created.title}".`);
        }}
        onUpdateAlbum={async (album, updates) => {
          await updateAlbum(album, updates);
          showNotice(`Updated album "${updates.title}".`);
        }}
        onPlayAlbum={(album, orderedTracks) => void handlePlayAlbum(album, orderedTracks)}
        onRequestDeleteAlbum={(album) => openConfirmModal({ kind: 'album', album })}
        onToggleSongVisibility={async (track, next) => {
          await toggleTrackVisibility(track, next);
          showNotice(
            next === 'public'
              ? `"${track.title}" published to Song Browser.`
              : `"${track.title}" set to private.`
          );
        }}
        onPlaySong={(t) => void handlePlaySong(t)}
        onOpenSongMenu={(t) => setActiveSongMenu(t)}
        onRequestDeleteSong={(t) => openConfirmModal({ kind: 'song', track: t })}
        onTuneInChannel={(ch) => {
          setViewingProfile(null);
          void handleTuneIn(ch);
        }}
        onToggleFavoriteChannel={(ch) => void handleToggleFavoriteChannel(ch)}
        onOpenChannelMenu={(ch) => {
          setViewingProfile(null);
          setActiveChannelMenu(ch);
        }}
        onRequestDeleteChannel={(ch) => openConfirmModal({ kind: 'channel', channel: ch })}
        onPlayPodcast={(pod) => {
          setViewingProfile(null);
          setActivePodcastDetail(pod);
        }}
        onUploadAd={async (file, title, sponsorName, startActive, coverImageURL) => {
          if (!user || !profile) return;
          await createAudioAd(user, profile, file, title, sponsorName, startActive, coverImageURL);
          showNotice(
            startActive
              ? `Created and activated AD "${title}".`
              : `Uploaded AD "${title}" as Inactive.`
          );
        }}
        onToggleAdActive={async (ad, nextActive) => {
          await toggleAdActive(ad, nextActive);
          showNotice(
            nextActive ? `Activated AD "${ad.title}".` : `Inactivated AD "${ad.title}".`
          );
        }}
        onPlayAd={(ad) => void handlePlayAd(ad)}
        onRequestDeleteAd={(ad) => openConfirmModal({ kind: 'ad', ad })}
        onRequestResetStats={() => openConfirmModal({ kind: 'reset_stats' })}
        onSignOut={handleSignOut}
      />

      <WrappedModal
        open={wrappedModalOpen}
        onClose={() => setWrappedModalOpen(false)}
        stats={wrappedStats}
        profile={profile}
        isSignedIn={Boolean(user)}
        allUsers={allUsers}
        tracksById={tracksById}
        channels={[...publicChannels, ...myChannels]}
        podcasts={podcasts}
        onPlaySong={(t) => void handlePlaySong(t)}
        onTuneIn={(ch) => void handleTuneIn(ch)}
        onOpenPodcast={(pod) => setActivePodcastDetail(pod)}
        onOpenAuth={() => setAuthModalOpen(true)}
        onCompareTaste={async (targetUser) => {
          if (!user) {
            return { status: 'missing_self' };
          }
          const myHashed = await buildHashedTasteProfile(user.uid, wrappedStatsRef.current);
          if (!myHashed.hasData) {
            return { status: 'missing_self' };
          }
          void syncMyTasteProfile(user.uid, wrappedStatsRef.current);
          const theirHashed = await fetchUserTasteProfile(targetUser.uid);
          if (!theirHashed || !theirHashed.hasData) {
            return { status: 'missing_target' };
          }
          const matchPercent = computeTasteSimilarityPercent(myHashed, theirHashed);
          return { status: 'ok', matchPercent };
        }}
      />

      {/* Persistent Account Warning Popup (stays until closed or re-appears next visit) */}
      {user && !currentUserIsBanned && activeWarnings.length > 0 && (
        <WarningPopupModal
          warnings={activeWarnings}
          onDismissWarning={async (w) => {
            await dismissUserWarning(user.uid, w.id);
          }}
        />
      )}

      {/* Banned Account Lock Screen (Infinite or Timed) */}
      {profile && currentUserIsBanned && (
        <BannedAccountOverlay
          profile={profile}
          nowMs={nowMs}
          onSignOut={handleSignOut}
        />
      )}

      {/* Accidental-Click Prevention Confirmation Modal */}
      <ConfirmActionModal
        open={Boolean(confirmModal)}
        busy={confirmBusy}
        errorMessage={confirmError}
        busyLabel={confirmModal?.kind === 'reset_stats' ? 'Resetting...' : 'Deleting...'}
        title={
          confirmModal?.kind === 'reset_stats'
            ? 'Reset All Plays & Streams to 0?'
            : confirmModal?.kind === 'account'
            ? `Permanently Remove "${confirmModal.user.username}"?`
            : confirmModal?.kind === 'channel'
            ? `Delete Radio Station "${confirmModal.channel.name}"?`
            : confirmModal?.kind === 'ad'
            ? `Delete AD "${confirmModal.ad.title}"?`
            : confirmModal?.kind === 'podcast'
            ? `Delete Podcast "${confirmModal.podcast.title}"?`
            : confirmModal?.kind === 'podcast_episode'
            ? `Delete Episode "${confirmModal.episode.title}"?`
            : confirmModal?.kind === 'song'
            ? `Delete Song "${confirmModal.track.title}"?`
            : confirmModal?.kind === 'album'
            ? `Delete Album "${confirmModal.album.title}"?`
            : 'Confirm Deletion'
        }
        description={
          confirmModal?.kind === 'reset_stats'
            ? 'This resets total plays, total song streams, AD plays, Podcast plays, and 7-day Trending stream buckets across all users, radio channels, songs, podcasts, and ADS back to 0. Self-plays and self-streams remain blocked.'
            : confirmModal?.kind === 'account'
            ? `This permanently deletes @${confirmModal.user.username}'s account, profile, radio stations, uploaded songs, ADS, and audio data from the server and website. This action cannot be undone.`
            : confirmModal?.kind === 'channel'
            ? `This permanently deletes the radio station "${confirmModal.channel.name}" (${confirmModal.channel.frequency}), frees its FM frequency, and removes its private segments from the server.`
            : confirmModal?.kind === 'ad'
            ? `This permanently deletes the AD "${confirmModal.ad.title}" and its audio data from the server and website.`
            : confirmModal?.kind === 'podcast'
            ? `This permanently deletes the podcast "${confirmModal.podcast.title}" and all of its episodes from the server and website.`
            : confirmModal?.kind === 'podcast_episode'
            ? `This permanently deletes the episode "${confirmModal.episode.title}" and its audio from "${confirmModal.podcast.title}".`
            : confirmModal?.kind === 'song'
            ? `This permanently deletes "${confirmModal.track.title}" and its audio data from the server and website.`
            : confirmModal?.kind === 'album'
            ? `This removes the album "${confirmModal.album.title}" from your profile. All songs inside it stay safely in your Songs list and Song Browser.`
            : ''
        }
        confirmLabel={
          confirmModal?.kind === 'reset_stats'
            ? 'Reset All to 0'
            : confirmModal?.kind === 'account'
            ? 'Yes, Remove Account'
            : confirmModal?.kind === 'channel'
            ? 'Delete Radio Station'
            : confirmModal?.kind === 'ad'
            ? 'Delete AD'
            : confirmModal?.kind === 'podcast'
            ? 'Delete Podcast'
            : confirmModal?.kind === 'podcast_episode'
            ? 'Delete Episode'
            : confirmModal?.kind === 'album'
            ? 'Delete Album'
            : 'Delete Song'
        }
        onCancel={() => {
          if (!confirmBusy) {
            setConfirmError(null);
            setConfirmModal(null);
          }
        }}
        onConfirm={handleConfirmDelete}
      />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <RDSAppContent />
    </ErrorBoundary>
  );
}
