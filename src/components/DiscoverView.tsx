import React, { useMemo, useState } from 'react';
import { Ban, Crown, Headphones, Heart, Mic, Play, Radio, Search, Trash2, Users } from 'lucide-react';
import { RDS_IMAGES } from '../lib/assets';
import { formatDuration } from '../lib/cooldowns';
import { computeUniversalSyncState } from '../lib/universalSync';
import { isUserCurrentlyBanned } from '../services/rdsService';
import { GENRE_FILTER_OPTIONS, type AudioAd, type AudioTrack, type PlaylistItem, type Podcast, type RadioChannel, type UserProfile } from '../types/rds';
import { ChannelShieldCover } from './HexShieldArt';
import { ProfileAvatarBubble } from './SidebarLayout';

type DiscoverCategory = 'radio' | 'users' | 'podcasts';

interface DiscoverViewProps {
  channels: RadioChannel[];
  users: UserProfile[];
  podcasts: Podcast[];
  activeAds: AudioAd[];
  channelPlaylists: Record<string, PlaylistItem[]>;
  tracksById: Record<string, AudioTrack>;
  activeChannelId: string | null;
  favoriteChannelIds: Set<string>;
  viewerIsDompinator?: boolean;
  nowMs: number;
  onTuneIn: (channel: RadioChannel) => void;
  onToggleFavorite: (channel: RadioChannel) => void;
  onOpenChannelMenu: (channel: RadioChannel) => void;
  onRequestDeleteChannel?: (channel: RadioChannel) => void;
  onRequestResetStats?: () => void;
  onOpenUserProfile: (user: UserProfile) => void;
  onPlayPodcast: (podcast: Podcast) => void;
  onCreateChannelClick: () => void;
  onOpenSongBrowser: () => void;
}

export function DiscoverView({
  channels,
  users,
  podcasts,
  activeAds,
  channelPlaylists,
  tracksById,
  activeChannelId,
  favoriteChannelIds,
  viewerIsDompinator = false,
  nowMs,
  onTuneIn,
  onToggleFavorite,
  onOpenChannelMenu,
  onRequestDeleteChannel,
  onRequestResetStats,
  onOpenUserProfile,
  onPlayPodcast,
  onCreateChannelClick,
  onOpenSongBrowser,
}: DiscoverViewProps) {
  const [category, setCategory] = useState<DiscoverCategory>('radio');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedGenre, setSelectedGenre] = useState('All');

  const filteredChannels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = channels.filter((ch) => {
      const matchesGenre =
        selectedGenre === 'All' || ch.genre.toLowerCase() === selectedGenre.toLowerCase();
      const matchesQuery =
        !q ||
        ch.name.toLowerCase().includes(q) ||
        ch.tagline.toLowerCase().includes(q) ||
        ch.ownerName.toLowerCase().includes(q) ||
        ch.frequency.toLowerCase().includes(q);
      return matchesGenre && matchesQuery;
    });
    return [...list].sort((a, b) => {
      const aFav = favoriteChannelIds.has(a.id) ? 1 : 0;
      const bFav = favoriteChannelIds.has(b.id) ? 1 : 0;
      if (aFav !== bFav) return bFav - aFav;
      return b.totalPlays - a.totalPlays;
    });
  }, [channels, searchQuery, selectedGenre, favoriteChannelIds]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users.filter((u) => {
      if (!q) return true;
      return (
        u.username.toLowerCase().includes(q) ||
        u.displayName.toLowerCase().includes(q)
      );
    });
  }, [users, searchQuery]);

  const filteredPodcasts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return podcasts.filter((p) => {
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.ownerUsername.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [podcasts, searchQuery]);

  return (
    <div className="space-y-9 pb-28">
      {/* Hero Section with Generated Emerald Hex Material Texture */}
      <section className="relative overflow-hidden rounded-2xl border border-emerald-500/20 bg-[#090F0D]">
        <img
          src={RDS_IMAGES.heroEmeraldHex}
          alt="DompicRadioSystem hexagonal broadcast shield texture"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-55"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#060908]/95 via-[#060908]/80 to-[#060908]/45"
        />

        <div className="relative z-10 px-6 py-9 sm:px-10 sm:py-12 max-w-3xl space-y-4">
          <div className="text-xs font-medium text-emerald-300 tracking-wide">
            DompicRadioSystem · 24/7 Synchronized Radio &amp; Podcast Network
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-white tracking-tight leading-[1.12] text-balance">
            Launch a live radio station or tune into universal broadcasts
          </h1>
          <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-2xl">
            Every RDS channel broadcasts on a universal clock so listeners worldwide hear the exact same second in sync. Explore live Radio stations, creator Profiles, and Podcasts.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={onCreateChannelClick}
              className="px-5 py-2.5 rounded-lg rds-emerald-material text-slate-950 font-semibold text-sm hover:brightness-110 transition whitespace-nowrap shrink-0 cursor-pointer"
            >
              Launch Radio Channel
            </button>
            <button
              type="button"
              onClick={onOpenSongBrowser}
              className="px-5 py-2.5 rounded-lg border border-emerald-500/30 bg-[#0A120F]/90 text-slate-100 font-medium text-sm hover:border-emerald-400/60 transition whitespace-nowrap shrink-0 cursor-pointer"
            >
              Open Song Browser
            </button>
            {viewerIsDompinator && onRequestResetStats && (
              <button
                type="button"
                onClick={onRequestResetStats}
                className="px-5 py-2.5 rounded-lg border border-red-500/40 bg-red-500/10 text-red-300 font-medium text-sm hover:border-red-400/70 transition whitespace-nowrap shrink-0 cursor-pointer"
              >
                Admin: Reset All Plays &amp; Streams
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Discover Search Switcher: Radio | Users | Podcasts */}
      <section className="space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-emerald-500/15 pb-4">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0C1411] border border-emerald-500/20 w-fit">
            <button
              type="button"
              onClick={() => setCategory('radio')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer transition ${
                category === 'radio'
                  ? 'bg-emerald-500/20 text-emerald-200'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Radio className="w-3.5 h-3.5" />
              Radio
            </button>
            <button
              type="button"
              onClick={() => setCategory('users')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer transition ${
                category === 'users'
                  ? 'bg-emerald-500/20 text-emerald-200'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              Users
            </button>
            <button
              type="button"
              onClick={() => setCategory('podcasts')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer transition ${
                category === 'podcasts'
                  ? 'bg-emerald-500/20 text-emerald-200'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Mic className="w-3.5 h-3.5" />
              Podcasts
            </button>
          </div>

          <div className="flex flex-col items-stretch md:items-end gap-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  category === 'radio'
                    ? 'Search radio stations...'
                    : category === 'users'
                    ? 'Search creators by username...'
                    : 'Search podcasts...'
                }
                aria-label="Search Discover"
                className="pl-9 pr-3 py-2 w-full md:w-72 rounded-lg bg-[#0C1411] border border-emerald-500/20 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-400"
              />
            </div>

            {category === 'radio' && (
              <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#0C1411] border border-emerald-500/15">
                {GENRE_FILTER_OPTIONS.map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setSelectedGenre(g)}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition cursor-pointer ${
                      selectedGenre === g
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* TAB 1: RADIO CHANNELS */}
        {category === 'radio' && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredChannels.map((ch) => {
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

              const channelAdsPool =
                ch.adSelectionMode === 'selected'
                  ? activeAds.filter((ad) => (ch.selectedAdIds || []).includes(ad.id))
                  : activeAds;

              const sync = computeUniversalSyncState(
                songs,
                talks,
                ch.layoutPattern,
                nowMs,
                ch.id,
                ch.adsActive !== false,
                ch.adBreakSeconds,
                channelAdsPool
              );

              const isTuned = activeChannelId === ch.id;
              const isFavorite = favoriteChannelIds.has(ch.id);

              return (
                <article
                  key={ch.id}
                  className={`rds-emerald-surface rounded-xl p-5 flex flex-col justify-between gap-4 transition ${
                    isTuned
                      ? 'ring-1 ring-emerald-400/70'
                      : isFavorite
                      ? 'border-emerald-400/50'
                      : 'hover:border-emerald-400/35'
                  }`}
                >
                  <div className="space-y-4">
                    <div className="flex items-start gap-4">
                      <ChannelShieldCover
                        coverType={ch.coverType}
                        coverImageURL={ch.coverImageURL}
                        alt={ch.name}
                        className="w-16 h-16 rounded-lg"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenChannelMenu(ch)}
                            className="font-display text-lg font-semibold text-white hover:text-emerald-300 hover:underline transition truncate text-left cursor-pointer"
                          >
                            {ch.name}
                          </button>
                          <span className="font-mono tabular-nums text-xs text-emerald-300 shrink-0">
                            {ch.frequency}
                          </span>
                        </div>
                        <div className="text-xs text-slate-400 mt-0.5 truncate">
                          {ch.genre} · Hosted by {ch.ownerName}
                        </div>
                        <p className="text-xs text-slate-300 mt-2 line-clamp-2 leading-relaxed">
                          {ch.tagline || '24/7 synchronized music and talk broadcast.'}
                        </p>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-emerald-500/15 space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-400">
                          {sync.currentSlot?.kind === 'talk'
                            ? 'Talk Break'
                            : sync.currentSlot?.kind === 'ad'
                            ? 'Ad Break (24/7 Sync)'
                            : 'On Air (24/7 Sync)'}
                        </span>
                        {sync.currentSlot && (
                          <span className="font-mono tabular-nums text-emerald-300">
                            {sync.currentSlot.kind === 'talk' || sync.currentSlot.kind === 'ad'
                              ? `${formatDuration(sync.remainingSeconds)} left`
                              : `${formatDuration(sync.offsetSeconds)} / ${formatDuration(
                                  sync.durationSeconds
                                )}`}
                          </span>
                        )}
                      </div>
                      <div className="text-sm font-medium text-slate-100 truncate">
                        {sync.currentSlot
                          ? sync.currentSlot.kind === 'talk'
                            ? 'Talk Break'
                            : sync.currentSlot.kind === 'ad'
                            ? `Ad: ${sync.currentSlot.track.title}`
                            : sync.currentSlot.track.title
                          : 'Awaiting playlist uploads'}
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-emerald-500/15 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 text-xs text-slate-400 font-mono tabular-nums min-w-0">
                      <span className="inline-flex items-center gap-1">
                        <Headphones className="w-3.5 h-3.5 text-emerald-400" />
                        {ch.activeListeners}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{ch.totalPlays.toLocaleString()} plays</span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onToggleFavorite(ch)}
                        aria-label={isFavorite ? `Unfollow ${ch.name}` : `Follow ${ch.name}`}
                        title={isFavorite ? 'Following (Pinned at top)' : 'Follow Favorite Radio'}
                        className={`inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border text-xs font-medium transition cursor-pointer ${
                          isFavorite
                            ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-200'
                            : 'border-emerald-500/20 bg-[#0A1310] text-slate-300 hover:border-emerald-400/50 hover:text-white'
                        }`}
                      >
                        <Heart className={`w-3.5 h-3.5 ${isFavorite ? 'fill-emerald-400 text-emerald-400' : ''}`} />
                        <span>{isFavorite ? 'Following' : 'Follow'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onTuneIn(ch)}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition cursor-pointer ${
                          isTuned
                            ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/50'
                            : 'rds-emerald-material text-slate-950 hover:brightness-110'
                        }`}
                      >
                        <Play className="w-3.5 h-3.5" />
                        {isTuned ? 'Tuned In' : 'Tune In'}
                      </button>

                      {viewerIsDompinator && !ch.isStarterDemo && onRequestDeleteChannel && (
                        <button
                          type="button"
                          onClick={() => onRequestDeleteChannel(ch)}
                          title={`Delete ${ch.name}`}
                          aria-label={`Delete ${ch.name}`}
                          className="inline-flex items-center justify-center p-2 rounded-lg border border-red-500/30 text-red-300 hover:bg-red-950/50 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
            {filteredChannels.length === 0 && (
              <div className="col-span-full rds-emerald-surface rounded-xl p-10 text-center text-sm text-slate-400">
                No matching radio channels found.
              </div>
            )}
          </div>
        )}

        {/* TAB 2: USERS */}
        {category === 'users' && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredUsers.map((u) => (
              <button
                key={u.uid}
                type="button"
                onClick={() => onOpenUserProfile(u)}
                className="rds-emerald-surface rounded-xl p-5 text-left hover:border-emerald-400/45 transition cursor-pointer flex items-center justify-between gap-4"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <ProfileAvatarBubble
                    photoURL={u.photoURL}
                    username={u.username}
                    sizeClass="w-12 h-12"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-display font-semibold text-base text-white truncate">
                        {u.username}
                      </span>
                      {u.planTier === 'pro' && (
                        <Crown className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      )}
                      {isUserCurrentlyBanned(u, nowMs) && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-red-500/20 border border-red-500/35 text-[10px] font-semibold text-red-300 shrink-0">
                          <Ban className="w-2.5 h-2.5" />
                          BANNED
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-400 mt-0.5 font-mono tabular-nums">
                      {u.totalPlays.toLocaleString()} plays · {u.totalStreams.toLocaleString()} streams
                    </div>
                  </div>
                </div>
                <span className="text-xs text-emerald-300 font-medium shrink-0">
                  Profile
                </span>
              </button>
            ))}
            {filteredUsers.length === 0 && (
              <div className="col-span-full rds-emerald-surface rounded-xl p-10 text-center text-sm text-slate-400">
                No users match your search.
              </div>
            )}
          </div>
        )}

        {/* TAB 3: PODCASTS */}
        {category === 'podcasts' && (
          <div className="space-y-4">
            <div className="text-xs text-slate-400">
              Full Podcast creator tools are coming soon. Listen to featured RDS podcasts below and click Play to open episode details and creator profiles.
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {filteredPodcasts.map((pod) => (
                <article
                  key={pod.id}
                  className="rds-emerald-surface rounded-xl p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-start gap-4">
                      <div className="w-14 h-14 rounded-xl rds-emerald-material text-slate-950 flex items-center justify-center shrink-0">
                        <Mic className="w-6 h-6" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs text-emerald-300 font-medium">
                          {pod.category} · {formatDuration(pod.durationSeconds)}
                        </div>
                        <h3 className="font-display text-lg font-semibold text-white mt-0.5 truncate">
                          {pod.title}
                        </h3>
                        <p className="text-xs text-slate-300 mt-1.5 line-clamp-2 leading-relaxed">
                          {pod.description}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-emerald-500/15 flex items-center justify-between gap-3">
                    <div className="text-xs text-slate-400 font-mono tabular-nums">
                      By {pod.ownerUsername} · {pod.plays.toLocaleString()} plays
                    </div>

                    <button
                      type="button"
                      onClick={() => onPlayPodcast(pod)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg rds-emerald-material text-slate-950 font-semibold text-xs whitespace-nowrap shrink-0 hover:brightness-110 transition cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" />
                      Play
                    </button>
                  </div>
                </article>
              ))}
              {filteredPodcasts.length === 0 && (
                <div className="col-span-full rds-emerald-surface rounded-xl p-10 text-center text-sm text-slate-400">
                  No podcasts match your search.
                </div>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
