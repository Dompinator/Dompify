import React, { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { auth, testConnection } from './lib/firebase';
import {
  STARTER_CHANNELS,
  STARTER_PLAYLIST_ITEMS,
  STARTER_PODCASTS,
  STARTER_TRACKS,
  STARTER_USERS,
} from './lib/seedData';
import { computeUniversalSyncState } from './lib/universalSync';
import {
  attachPublicTrackToChannel,
  changeUsername,
  compressAvatarToDataUrl,
  createAccountWithEmailPassword,
  createRadioChannel,
  deleteRadioChannel,
  ensureUserProfile,
  isDompinatorAccount,
  joinChannelPresence,
  leaveChannelPresence,
  recordChannelPlayWithCooldown,
  recordPodcastPlayWithCooldown,
  recordTrackStreamWithCooldown,
  removePlaylistItemFromChannel,
  resolveTrackAudioSource,
  signInWithEmailPassword,
  signInWithGooglePopup,
  subscribeAllUsers,
  subscribeChannelListeners,
  subscribeChannelTracksAndPlaylist,
  subscribeMyChannels,
  subscribePublicChannels,
  subscribePublicSongs,
  subscribeUserProfile,
  subscribeUserSongs,
  toggleChannelAdsActive,
  togglePlaylistItemActive,
  toggleTrackVisibility,
  updateChannelSettings,
  updateTrackDetails,
  updateUserPlanTier,
  updateUserProfilePhoto,
  uploadAudioTrackToChannel,
  uploadSongToProfile,
} from './services/rdsService';
import type {
  AudioTrack,
  ChannelListener,
  CoverType,
  PatternBlock,
  PlaylistItem,
  Podcast,
  RadioChannel,
  TrackVisibility,
  UserProfile,
} from './types/rds';
import { AdMenuView } from './components/AdMenuView';
import { AuthModal } from './components/AuthModal';
import { ChannelDashboard } from './components/ChannelDashboard';
import { ChannelDetailModal } from './components/ChannelDetailModal';
import { DiscoverView } from './components/DiscoverView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LivePlayerDock, type ActivePlayback } from './components/LivePlayerDock';
import { MyChannelsView } from './components/MyChannelsView';
import { PodcastDetailModal } from './components/PodcastDetailModal';
import { SidebarLayout, type AppSection } from './components/SidebarLayout';
import { SongBrowserView } from './components/SongBrowserView';
import { SongDetailModal } from './components/SongDetailModal';
import { UserProfileModal } from './components/UserProfileModal';

function RDSAppContent() {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [activeSection, setActiveSection] = useState<AppSection>('discover');
  const [selectedDashboardChannelId, setSelectedDashboardChannelId] = useState<string | null>(null);
  const [showCreateChannelForm, setShowCreateChannelForm] = useState(false);

  // Modals
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [viewingProfile, setViewingProfile] = useState<UserProfile | null>(null);
  const [viewingProfileSongs, setViewingProfileSongs] = useState<AudioTrack[]>([]);
  const [activePodcastDetail, setActivePodcastDetail] = useState<Podcast | null>(null);
  const [activeSongMenu, setActiveSongMenu] = useState<AudioTrack | null>(null);
  const [activeChannelMenu, setActiveChannelMenu] = useState<RadioChannel | null>(null);

  // Firestore collections
  const [firestorePublicChannels, setFirestorePublicChannels] = useState<RadioChannel[]>([]);
  const [myChannels, setMyChannels] = useState<RadioChannel[]>([]);
  const [firestorePublicSongs, setFirestorePublicSongs] = useState<AudioTrack[]>([]);
  const [firestoreUsers, setFirestoreUsers] = useState<UserProfile[]>([]);
  const [podcasts, setPodcasts] = useState<Podcast[]>(STARTER_PODCASTS);

  // Per-channel playlists & tracks cache
  const [channelPlaylists, setChannelPlaylists] = useState<Record<string, PlaylistItem[]>>({
    ...STARTER_PLAYLIST_ITEMS,
  });
  const [tracksById, setTracksById] = useState<Record<string, AudioTrack>>(() => {
    const map: Record<string, AudioTrack> = {};
    STARTER_TRACKS.forEach((t) => {
      map[t.id] = t;
    });
    return map;
  });
  const [dashboardListeners, setDashboardListeners] = useState<ChannelListener[]>([]);

  // Universal 24/7 Clock
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Playback state
  const [playback, setPlayback] = useState<ActivePlayback | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const activeChannelRef = useRef<RadioChannel | null>(null);
  const lastLoadedTrackIdRef = useRef<string | null>(null);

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
            if (p) setProfile(p);
          });
        } catch (err) {
          console.error(err);
        }
      } else {
        setProfile(null);
        setMyChannels([]);
        setSelectedDashboardChannelId(null);
      }
    });
    return () => {
      unsubAuth();
      unsubProfile?.();
    };
  }, []);

  // Subscribe to public channels, public songs, and public user profiles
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
    const unsubUsers = subscribeAllUsers(setFirestoreUsers);
    return () => {
      unsubCh();
      unsubSongs();
      unsubUsers();
    };
  }, []);

  // Subscribe to owned channels when signed in
  useEffect(() => {
    if (!user) return;
    return subscribeMyChannels(user.uid, setMyChannels);
  }, [user?.uid]);

  // Subscribe to songs for whichever profile modal is open
  useEffect(() => {
    if (!viewingProfile) {
      setViewingProfileSongs([]);
      return;
    }
    if (viewingProfile.isStarterDemo) {
      setViewingProfileSongs(
        STARTER_TRACKS.filter(
          (t) => t.kind === 'song' && t.ownerId === viewingProfile.uid
        )
      );
      return;
    }
    return subscribeUserSongs(viewingProfile.uid, setViewingProfileSongs);
  }, [viewingProfile?.uid, viewingProfile?.isStarterDemo]);

  // Keep viewingProfile synced with live Firestore updates
  const allUsers = useMemo(() => {
    const merged = [...firestoreUsers, ...STARTER_USERS];
    const seen = new Set<string>();
    return merged.filter((u) => {
      if (seen.has(u.uid)) return false;
      seen.add(u.uid);
      return true;
    });
  }, [firestoreUsers]);

  const syncedViewingProfile = useMemo(() => {
    if (!viewingProfile) return null;
    if (profile && viewingProfile.uid === profile.uid) return profile;
    return allUsers.find((u) => u.uid === viewingProfile.uid) || viewingProfile;
  }, [viewingProfile, profile, allUsers]);

  const publicChannels = useMemo(() => {
    const merged = [...firestorePublicChannels, ...STARTER_CHANNELS];
    const seen = new Set<string>();
    return merged.filter((ch) => {
      if (seen.has(ch.id)) return false;
      seen.add(ch.id);
      return true;
    });
  }, [firestorePublicChannels]);

  const publicSongs = useMemo(() => {
    const merged = [...firestorePublicSongs, ...STARTER_TRACKS.filter((t) => t.kind === 'song')];
    const seen = new Set<string>();
    return merged.filter((t) => {
      if (t.kind !== 'song' || seen.has(t.id)) return false;
      seen.add(t.id);
      return true;
    });
  }, [firestorePublicSongs]);

  const allFirestoreChannelIds = useMemo(() => {
    const ids = new Set<string>();
    firestorePublicChannels.forEach((c) => ids.add(c.id));
    myChannels.forEach((c) => ids.add(c.id));
    return Array.from(ids);
  }, [firestorePublicChannels, myChannels]);

  useEffect(() => {
    const unsubs = allFirestoreChannelIds.map((chId) =>
      subscribeChannelTracksAndPlaylist(chId, (items, newTracks) => {
        setChannelPlaylists((prev) => ({ ...prev, [chId]: items }));
        setTracksById((prev) => ({ ...prev, ...newTracks }));
      })
    );
    return () => {
      unsubs.forEach((u) => u());
    };
  }, [allFirestoreChannelIds.join(',')]);

  useEffect(() => {
    if (!selectedDashboardChannelId) {
      setDashboardListeners([]);
      return;
    }
    const ch = myChannels.find((c) => c.id === selectedDashboardChannelId);
    if (!ch || ch.isStarterDemo) return;
    return subscribeChannelListeners(ch.id, setDashboardListeners);
  }, [selectedDashboardChannelId, myChannels]);

  // Global 24/7 Wall-Clock Tick
  useEffect(() => {
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 500);
    return () => window.clearInterval(id);
  }, []);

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
    const songs = items
      .filter((it) => it.kind === 'song')
      .map((it) => tracksById[it.trackId])
      .filter(Boolean);
    const talks = items
      .filter((it) => it.kind === 'talk')
      .map((it) => tracksById[it.trackId])
      .filter(Boolean);

    const nextSync = computeUniversalSyncState(
      songs,
      talks,
      ch.layoutPattern,
      nowMs,
      ch.id,
      ch.adsActive !== false
    );

    const nextTrack = nextSync.currentSlot?.track || null;
    if (nextTrack && nextTrack.id !== lastLoadedTrackIdRef.current) {
      lastLoadedTrackIdRef.current = nextTrack.id;
      setPlayback((prev) =>
        prev ? { ...prev, syncState: nextSync, isLoading: true } : null
      );

      if (isPlaying) {
        void recordTrackStreamWithCooldown(nextTrack);
      }

      void resolveTrackAudioSource(nextTrack).then((src) => {
        setPlayback((prev) => {
          if (!prev || prev.mode !== 'channel' || prev.channel?.id !== ch.id) return prev;
          return {
            ...prev,
            channel: ch,
            syncState: nextSync,
            audioUrl: src.kind === 'url' ? src.url : null,
            synthPresetId: src.kind === 'synth' ? src.presetId : null,
            revokeOnCleanup: src.kind === 'url' ? src.revoke : false,
            isLoading: false,
          };
        });
      });
    } else {
      setPlayback((prev) =>
        prev && prev.mode === 'channel'
          ? { ...prev, channel: ch, syncState: nextSync }
          : prev
      );
    }
  }, [nowMs, playback?.mode, playback?.channel?.id, channelPlaylists, tracksById, isPlaying]);

  const showNotice = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((curr) => (curr === msg ? null : curr));
    }, 4500);
  };

  const handleSignOut = async () => {
    if (activeChannelRef.current) {
      await leaveChannelPresence(activeChannelRef.current, user);
    }
    await signOut(auth);
    setViewingProfile(null);
    setActiveSection('discover');
  };

  const handleTuneIn = async (channel: RadioChannel) => {
    if (activeChannelRef.current && activeChannelRef.current.id !== channel.id) {
      await leaveChannelPresence(activeChannelRef.current, user);
    }
    activeChannelRef.current = channel;
    lastLoadedTrackIdRef.current = null;

    const items = (channelPlaylists[channel.id] || []).filter(
      (it) => it.isActive !== false
    );
    const songs = items
      .filter((it) => it.kind === 'song')
      .map((it) => tracksById[it.trackId])
      .filter(Boolean);
    const talks = items
      .filter((it) => it.kind === 'talk')
      .map((it) => tracksById[it.trackId])
      .filter(Boolean);

    const sync = computeUniversalSyncState(
      songs,
      talks,
      channel.layoutPattern,
      Date.now(),
      channel.id,
      channel.adsActive !== false
    );

    setPlayback({
      mode: 'channel',
      channel,
      syncState: sync,
      audioUrl: null,
      synthPresetId: null,
      revokeOnCleanup: false,
      isLoading: Boolean(sync.currentSlot),
    });
    setIsPlaying(true);

    const playRes = await recordChannelPlayWithCooldown(channel);
    if (!playRes.counted) {
      const mins = Math.ceil(playRes.cooldownRemainingMs / 60000);
      showNotice(`Tuned into ${channel.name} (24/7 synced). Next Play count in ${mins}m.`);
    } else {
      showNotice(`Tuned into ${channel.name} · +1 Play counted (24/7 synced).`);
    }

    await joinChannelPresence(channel, user);

    if (sync.currentSlot) {
      lastLoadedTrackIdRef.current = sync.currentSlot.track.id;
      void recordTrackStreamWithCooldown(sync.currentSlot.track);
      const src = await resolveTrackAudioSource(sync.currentSlot.track);
      setPlayback((prev) => {
        if (!prev || prev.mode !== 'channel' || prev.channel?.id !== channel.id) return prev;
        return {
          ...prev,
          audioUrl: src.kind === 'url' ? src.url : null,
          synthPresetId: src.kind === 'synth' ? src.presetId : null,
          revokeOnCleanup: src.kind === 'url' ? src.revoke : false,
          isLoading: false,
        };
      });
    }
  };

  const handlePlaySong = async (track: AudioTrack) => {
    if (activeChannelRef.current) {
      await leaveChannelPresence(activeChannelRef.current, user);
      activeChannelRef.current = null;
    }
    lastLoadedTrackIdRef.current = track.id;

    setPlayback({
      mode: 'track',
      track,
      audioUrl: null,
      synthPresetId: null,
      revokeOnCleanup: false,
      isLoading: true,
    });
    setIsPlaying(true);

    const streamRes = await recordTrackStreamWithCooldown(track);
    if (!streamRes.counted) {
      const secs = Math.ceil(streamRes.cooldownRemainingMs / 1000);
      showNotice(`Streaming "${track.title}". Next stream count in ${secs}s.`);
    }

    const src = await resolveTrackAudioSource(track);
    setPlayback((prev) => {
      if (!prev || prev.mode !== 'track' || prev.track?.id !== track.id) return prev;
      return {
        ...prev,
        audioUrl: src.kind === 'url' ? src.url : null,
        synthPresetId: src.kind === 'synth' ? src.presetId : null,
        revokeOnCleanup: src.kind === 'url' ? src.revoke : false,
        isLoading: false,
      };
    });
  };

  const handlePlayPodcast = async (podcast: Podcast) => {
    setActivePodcastDetail(podcast);

    if (activeChannelRef.current) {
      await leaveChannelPresence(activeChannelRef.current, user);
      activeChannelRef.current = null;
    }
    lastLoadedTrackIdRef.current = podcast.id;

    const syntheticTrack: AudioTrack = {
      id: podcast.id,
      ownerId: podcast.ownerId,
      ownerName: podcast.ownerUsername,
      channelId: 'podcast',
      channelName: 'RDS Podcast',
      channelIsPublic: true,
      kind: 'talk',
      title: podcast.title,
      artistOrHost: podcast.ownerUsername,
      fileName: 'podcast.m4a',
      mimeType: 'audio/mp4',
      fileSizeBytes: 0,
      durationSeconds: podcast.durationSeconds,
      visibility: 'public',
      storageMode: 'synth_preset',
      chunkCount: 0,
      synthPresetId: podcast.synthPresetId || 'shield_signal_talk',
      playCount: podcast.plays,
      isStarterDemo: true,
      createdAtMs: podcast.createdAtMs,
      updatedAtMs: podcast.createdAtMs,
    };

    setPlayback({
      mode: 'track',
      track: syntheticTrack,
      audioUrl: null,
      synthPresetId: podcast.synthPresetId || 'shield_signal_talk',
      revokeOnCleanup: false,
      isLoading: false,
    });
    setIsPlaying(true);

    const res = await recordPodcastPlayWithCooldown(podcast);
    if (res.counted) {
      setPodcasts((prev) =>
        prev.map((p) => (p.id === podcast.id ? { ...p, plays: p.plays + 1 } : p))
      );
      setActivePodcastDetail((curr) =>
        curr && curr.id === podcast.id ? { ...curr, plays: curr.plays + 1 } : curr
      );
    }
  };

  const handleStopPlayback = async () => {
    if (activeChannelRef.current) {
      await leaveChannelPresence(activeChannelRef.current, user);
      activeChannelRef.current = null;
    }
    lastLoadedTrackIdRef.current = null;
    setIsPlaying(false);
    setPlayback(null);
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

  const handleOpenTrackOrPodcastMenu = (t: AudioTrack) => {
    if (t.channelId === 'podcast') {
      const pod = podcasts.find((p) => p.id === t.id);
      if (pod) {
        setActivePodcastDetail(pod);
        return;
      }
    }
    setActiveSongMenu(t);
  };

  const viewerIsDompinator = isDompinatorAccount(profile, user);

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
            channelPlaylists={channelPlaylists}
            tracksById={tracksById}
            activeChannelId={playback?.mode === 'channel' ? playback.channel?.id || null : null}
            nowMs={nowMs}
            onTuneIn={(ch) => void handleTuneIn(ch)}
            onOpenChannelMenu={(ch) => setActiveChannelMenu(ch)}
            onOpenUserProfile={(u) => setViewingProfile(u)}
            onPlayPodcast={(pod) => void handlePlayPodcast(pod)}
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
          />
        )}

        {activeSection === 'song_browser' && (
          <SongBrowserView
            publicSongs={publicSongs}
            myChannels={myChannels}
            activeTrackId={playback?.mode === 'track' ? playback.track?.id || null : null}
            onPlaySong={(t) => void handlePlaySong(t)}
            onOpenSongMenu={(t) => setActiveSongMenu(t)}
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

        {activeSection === 'ad_menu' && (
          <AdMenuView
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
            showCreateForm={showCreateChannelForm}
            onToggleCreateForm={setShowCreateChannelForm}
            onOpenAuth={() => setAuthModalOpen(true)}
            onCreateChannel={async (input) => {
              if (!user || !profile) throw new Error('Sign in required.');
              return createRadioChannel(user, profile, input);
            }}
            onOpenDashboard={(chId) => setSelectedDashboardChannelId(chId)}
            onOpenChannelMenu={(ch) => setActiveChannelMenu(ch)}
            onTuneIn={(ch) => void handleTuneIn(ch)}
          />
        )}

        {activeSection === 'my_channels' && dashboardChannel && user && profile && (
          <ChannelDashboard
            channel={dashboardChannel}
            playlistItems={channelPlaylists[dashboardChannel.id] || []}
            tracksById={tracksById}
            publicTracks={publicSongs}
            listeners={dashboardListeners}
            nowMs={nowMs}
            onBack={() => setSelectedDashboardChannelId(null)}
            onTuneIn={(ch) => void handleTuneIn(ch)}
            onPreviewTrack={(t) => void handlePlaySong(t)}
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

      <LivePlayerDock
        playback={playback}
        isPlaying={isPlaying}
        onTogglePlayPause={() => setIsPlaying((p) => !p)}
        onStop={() => void handleStopPlayback()}
        onTrackEnded={() => {
          if (playback?.mode === 'track') {
            setIsPlaying(false);
          }
        }}
        onOpenChannelMenu={(ch) => setActiveChannelMenu(ch)}
        onOpenTrackMenu={(t) => handleOpenTrackOrPodcastMenu(t)}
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
        podcast={activePodcastDetail}
        creatorProfile={
          activePodcastDetail
            ? allUsers.find((u) => u.uid === activePodcastDetail.ownerId) || null
            : null
        }
        onClose={() => setActivePodcastDetail(null)}
        onOpenCreatorProfile={(creatorId) => {
          const found = allUsers.find((u) => u.uid === creatorId);
          setActivePodcastDetail(null);
          if (found) setViewingProfile(found);
        }}
        onPlayAudio={(pod) => void handlePlayPodcast(pod)}
      />

      <SongDetailModal
        track={syncedSongMenu}
        creatorProfile={
          syncedSongMenu
            ? allUsers.find((u) => u.uid === syncedSongMenu.ownerId) || null
            : null
        }
        isOwner={Boolean(user && syncedSongMenu && user.uid === syncedSongMenu.ownerId)}
        onClose={() => setActiveSongMenu(null)}
        onOpenCreatorProfile={(creatorId) => {
          const found = allUsers.find((u) => u.uid === creatorId);
          setActiveSongMenu(null);
          if (found) setViewingProfile(found);
        }}
        onPlayAudio={(t) => void handlePlaySong(t)}
        onUpdateTrack={async (track, updates) => {
          await updateTrackDetails(track, updates);
          setTracksById((prev) => ({
            ...prev,
            [track.id]: {
              ...track,
              title: updates.title,
              artistOrHost: updates.artistOrHost,
              visibility: track.kind === 'talk' ? 'channel_only' : updates.visibility,
              coverImageURL: updates.coverImageURL || undefined,
              updatedAtMs: Date.now(),
            },
          }));
          setPlayback((prev) =>
            prev && prev.track?.id === track.id
              ? {
                  ...prev,
                  track: {
                    ...prev.track,
                    title: updates.title,
                    artistOrHost: updates.artistOrHost,
                    coverImageURL: updates.coverImageURL || undefined,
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
        onClose={() => setActiveChannelMenu(null)}
        onOpenCreatorProfile={(creatorId) => {
          const found = allUsers.find((u) => u.uid === creatorId);
          setActiveChannelMenu(null);
          if (found) setViewingProfile(found);
        }}
        onTuneIn={(ch) => void handleTuneIn(ch)}
        onOpenDashboard={(chId) => {
          setActiveSection('my_channels');
          setSelectedDashboardChannelId(chId);
        }}
        onUpdateChannel={async (channel, updates) => {
          await updateChannelSettings(channel, updates);
          showNotice(`Updated channel "${updates.name}".`);
        }}
      />

      <UserProfileModal
        profile={syncedViewingProfile}
        isOwnProfile={Boolean(
          user && syncedViewingProfile && user.uid === syncedViewingProfile.uid
        )}
        viewerIsDompinator={viewerIsDompinator}
        userSongs={viewingProfileSongs}
        onClose={() => setViewingProfile(null)}
        onPromotePro={async (target, nextTier) => {
          await updateUserPlanTier(target.uid, nextTier);
          showNotice(
            nextTier === 'pro'
              ? `Promoted ${target.username} to PRO (up to 3 radio channels).`
              : `Updated ${target.username} back to Standard.`
          );
        }}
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
        onSignOut={handleSignOut}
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
