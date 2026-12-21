import React, { useMemo, useState } from 'react';
import { Heart, Crown, Flame, Headphones, Play, Podcast as PodcastIcon, Radio, Trophy, Users } from 'lucide-react';
import { formatDuration } from '../lib/cooldowns';
import {
  getPodcastLast7DaysPlays,
  getTrackLast7DaysStreams,
  getTrendingTopNPodcasts,
  getTrendingTopNSongs,
  type AudioTrack,
  type Podcast,
  type RadioChannel,
  type SongReactionRecord,
  type SongReactionValue,
  type UserProfile,
} from '../types/rds';
import { ChannelShieldCover, CreatorBadgeIcon, SongCoverArt } from './HexShieldArt';
import { ShareButton } from './ShareButton';
import { SongReactionButtons } from './SongReactionButtons';
import { ProfileAvatarBubble } from './SidebarLayout';

type LeaderboardTab = 'songs' | 'users' | 'radios' | 'podcasts';

interface LeaderboardViewProps {
  publicSongs: AudioTrack[];
  users: UserProfile[];
  channels: RadioChannel[];
  podcasts: Podcast[];
  trueListenersByChannelId: Record<string, number>;
  activeChannelId: string | null;
  activeTrackId: string | null;
  nowMs: number;
  favoriteChannelIds?: Set<string>;
  songReactions?: Record<string, SongReactionRecord>;
  onReactToSong?: (track: AudioTrack, reaction: SongReactionValue) => void;
  onToggleFavorite?: (channel: RadioChannel) => void;
  onPlaySong: (track: AudioTrack) => void;
  onOpenSongMenu: (track: AudioTrack) => void;
  onOpenUserProfile: (user: UserProfile) => void;
  onTuneIn: (channel: RadioChannel) => void;
  onOpenChannelMenu: (channel: RadioChannel) => void;
  onOpenPodcast: (podcast: Podcast) => void;
}

export function LeaderboardView({
  publicSongs,
  users,
  channels,
  podcasts,
  trueListenersByChannelId,
  activeChannelId,
  activeTrackId,
  nowMs,
  favoriteChannelIds,
  songReactions = {},
  onReactToSong,
  onToggleFavorite,
  onPlaySong,
  onOpenSongMenu,
  onOpenUserProfile,
  onTuneIn,
  onOpenChannelMenu,
  onOpenPodcast,
}: LeaderboardViewProps) {
  const [tab, setTab] = useState<LeaderboardTab>('songs');

  const top50TrendingSongs = useMemo(
    () => getTrendingTopNSongs(publicSongs, 50, nowMs),
    [publicSongs, nowMs]
  );

  const top50TrendingPodcasts = useMemo(
    () => getTrendingTopNPodcasts(podcasts, 50, nowMs),
    [podcasts, nowMs]
  );

  const rankedUsers = useMemo(() => {
    return [...users].sort((a, b) => {
      const aTotal = a.totalStreams + a.totalPlays;
      const bTotal = b.totalStreams + b.totalPlays;
      if (bTotal !== aTotal) return bTotal - aTotal;
      if (b.totalStreams !== a.totalStreams) return b.totalStreams - a.totalStreams;
      return b.totalPlays - a.totalPlays;
    });
  }, [users]);

  const trendingRadios = useMemo(() => {
    return [...channels].sort((a, b) => {
      const aLive = trueListenersByChannelId[a.id] ?? a.activeListeners;
      const bLive = trueListenersByChannelId[b.id] ?? b.activeListeners;
      const aScore = aLive * 10 + a.totalPlays;
      const bScore = bLive * 10 + b.totalPlays;
      if (bScore !== aScore) return bScore - aScore;
      return bLive - aLive;
    });
  }, [channels, trueListenersByChannelId]);

  return (
    <div className="space-y-6 pb-28">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-emerald-500/15 pb-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-300">
            <Trophy className="w-4 h-4" />
            <span>Dompify Rankings</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Leaderboard
          </h1>
          <p className="text-xs sm:text-sm text-slate-400">
            Top 50 Trending Songs, creator Streams &amp; Plays totals, Trending Radios, and Top 50 Trending Podcasts.
          </p>
        </div>

        {/* 4 Leaderboard Tabs */}
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#0C1411] border border-emerald-500/20 w-fit">
          <button
            type="button"
            onClick={() => setTab('songs')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-semibold cursor-pointer transition ${
              tab === 'songs'
                ? 'bg-emerald-500/20 text-emerald-200'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Flame className="w-3.5 h-3.5 text-amber-300" />
            Trending Songs (Top 50)
          </button>
          <button
            type="button"
            onClick={() => setTab('users')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-semibold cursor-pointer transition ${
              tab === 'users'
                ? 'bg-emerald-500/20 text-emerald-200'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Users (Streams &amp; Plays)
          </button>
          <button
            type="button"
            onClick={() => setTab('radios')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-semibold cursor-pointer transition ${
              tab === 'radios'
                ? 'bg-emerald-500/20 text-emerald-200'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Radio className="w-3.5 h-3.5" />
            Trending Radios
          </button>
          <button
            type="button"
            onClick={() => setTab('podcasts')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-semibold cursor-pointer transition ${
              tab === 'podcasts'
                ? 'bg-emerald-500/20 text-emerald-200'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <PodcastIcon className="w-3.5 h-3.5 text-emerald-300" />
            Trending Podcasts (Top 50)
          </button>
        </div>
      </div>

      {/* 1. TRENDING SONGS (TOP 50) */}
      {tab === 'songs' && (
        <div className="rds-emerald-surface rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-emerald-500/15 flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-white">
              Trending Songs (Top 50 · Last 7 Days)
            </h2>
            <span className="font-mono tabular-nums text-xs text-slate-400">
              {top50TrendingSongs.length} ranked
            </span>
          </div>

          {top50TrendingSongs.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-400">
              No public songs available yet. Upload public songs to enter the Top 50.
            </div>
          ) : (
            <div className="divide-y divide-emerald-500/10">
              {top50TrendingSongs.map((track, idx) => {
                const gained7d = getTrackLast7DaysStreams(track, nowMs);
                const isPlayingTrack = activeTrackId === track.id;
                return (
                  <div
                    key={track.id}
                    className={`px-5 py-3 flex items-center justify-between gap-4 hover:bg-emerald-500/5 ${
                      isPlayingTrack ? 'bg-emerald-500/10' : ''
                    }`}
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <span
                        className={`font-mono tabular-nums text-sm font-bold w-8 shrink-0 ${
                          idx < 3 ? 'text-emerald-300' : 'text-slate-400'
                        }`}
                      >
                        #{idx + 1}
                      </span>
                      <SongCoverArt
                        coverImageURL={track.coverImageURL}
                        alt={track.title}
                        className="w-10 h-10 rounded-md"
                        iconClassName="w-4 h-4"
                      />
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => onOpenSongMenu(track)}
                          className="font-medium text-sm text-white hover:text-emerald-300 hover:underline truncate block text-left cursor-pointer"
                        >
                          {track.title}
                        </button>
                        <div className="text-xs text-slate-400 truncate">
                          {track.artistOrHost} · by {track.ownerName}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right font-mono tabular-nums">
                        <div className="text-xs font-semibold text-emerald-300">
                          +{gained7d.toLocaleString()} (7d)
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {track.playCount.toLocaleString()} total · {formatDuration(track.durationSeconds)}
                        </div>
                      </div>
                      {onReactToSong && !track.isStarterDemo && (
                        <SongReactionButtons
                          track={track}
                          myReaction={songReactions[track.id]?.reaction || null}
                          onReact={onReactToSong}
                          size="compact"
                        />
                      )}
                      <ShareButton type="song" id={track.id} itemName={track.title} compact />
                      <button
                        type="button"
                        onClick={() => onPlaySong(track)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition ${
                          isPlayingTrack
                            ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/50'
                            : 'rds-emerald-material text-slate-950 hover:brightness-110'
                        }`}
                      >
                        <Play className="w-3.5 h-3.5" />
                        {isPlayingTrack ? 'Playing' : 'Play'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 2. USERS (STREAMS AND PLAYS TOTAL) */}
      {tab === 'users' && (
        <div className="rds-emerald-surface rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-emerald-500/15 flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-white">
              Users · Streams &amp; Plays Total
            </h2>
            <span className="font-mono tabular-nums text-xs text-slate-400">
              {rankedUsers.length} creators
            </span>
          </div>

          {rankedUsers.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-400">
              No creator profiles found yet.
            </div>
          ) : (
            <div className="divide-y divide-emerald-500/10">
              {rankedUsers.map((u, idx) => {
                const combinedTotal = u.totalStreams + u.totalPlays;
                return (
                  <div
                    key={u.uid}
                    role="button"
                    tabIndex={0}
                    onClick={() => onOpenUserProfile(u)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onOpenUserProfile(u);
                      }
                    }}
                    className="w-full px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-emerald-500/5 text-left cursor-pointer transition"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <span
                        className={`font-mono tabular-nums text-sm font-bold w-8 shrink-0 ${
                          idx < 3 ? 'text-emerald-300' : 'text-slate-400'
                        }`}
                      >
                        #{idx + 1}
                      </span>
                      <ProfileAvatarBubble
                        photoURL={u.photoURL}
                        username={u.username}
                        sizeClass="w-10 h-10"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-display font-semibold text-sm text-white truncate">
                            {u.username}
                          </span>
                          {u.planTier === 'pro' && (
                            <Crown className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          )}
                          <CreatorBadgeIcon totalStreams={u.totalStreams} size={16} />
                        </div>
                        <div className="text-xs text-slate-400 font-mono tabular-nums">
                          {u.totalStreams.toLocaleString()} streams · {u.totalPlays.toLocaleString()} plays
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right font-mono tabular-nums">
                        <div className="text-sm font-bold text-emerald-300">
                          {combinedTotal.toLocaleString()}
                        </div>
                        <div className="text-[11px] text-slate-400">Total</div>
                      </div>
                      <ShareButton type="user" id={u.uid} itemName={`@${u.username}`} compact />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 3. TRENDING RADIOS */}
      {tab === 'radios' && (
        <div className="rds-emerald-surface rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-emerald-500/15 flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-white">
              Trending Radios
            </h2>
            <span className="font-mono tabular-nums text-xs text-slate-400">
              {trendingRadios.length} public stations
            </span>
          </div>

          {trendingRadios.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-400">
              No public radio stations yet. Launch a station from My Channels to join the chart.
            </div>
          ) : (
            <div className="divide-y divide-emerald-500/10">
              {trendingRadios.map((ch, idx) => {
                const liveCount = trueListenersByChannelId[ch.id] ?? ch.activeListeners;
                const isTuned = activeChannelId === ch.id;
                return (
                  <div
                    key={ch.id}
                    className={`px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-emerald-500/5 ${
                      isTuned ? 'bg-emerald-500/10' : ''
                    }`}
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <span
                        className={`font-mono tabular-nums text-sm font-bold w-8 shrink-0 ${
                          idx < 3 ? 'text-emerald-300' : 'text-slate-400'
                        }`}
                      >
                        #{idx + 1}
                      </span>
                      <ChannelShieldCover
                        coverType={ch.coverType}
                        coverImageURL={ch.coverImageURL}
                        alt={ch.name}
                        className="w-10 h-10 rounded-md"
                      />
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => onOpenChannelMenu(ch)}
                          className="font-display font-semibold text-sm text-white hover:text-emerald-300 hover:underline truncate block text-left cursor-pointer"
                        >
                          {ch.name}
                        </button>
                        <div className="text-xs text-slate-400 truncate">
                          <span className="font-mono">{ch.frequency}</span> · {ch.genre} · Hosted by{' '}
                          {ch.ownerName}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right font-mono tabular-nums">
                        <div className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-300">
                          <Headphones className="w-3.5 h-3.5" />
                          <span>{liveCount} live</span>
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {ch.totalPlays.toLocaleString()} plays
                        </div>
                      </div>

                      <ShareButton type="radio" id={ch.id} itemName={ch.name} compact />
                      {onToggleFavorite && (
                        <div className="inline-flex items-center gap-1.5">
                          <span
                            className="text-xs font-mono font-semibold tabular-nums text-slate-300"
                            title={`${(ch.followerCount ?? 0).toLocaleString()} likes`}
                          >
                            {(ch.followerCount ?? 0).toLocaleString()}
                          </span>
                          <button
                            type="button"
                            onClick={() => onToggleFavorite(ch)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition ${
                              favoriteChannelIds?.has(ch.id)
                                ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-200'
                                : 'border-emerald-500/20 bg-[#0A1310] text-slate-300 hover:border-emerald-400/50 hover:text-white'
                            }`}
                          >
                            <Heart
                              className={`w-3.5 h-3.5 ${
                                favoriteChannelIds?.has(ch.id)
                                  ? 'fill-emerald-400 text-emerald-400'
                                  : ''
                              }`}
                            />
                            <span>{favoriteChannelIds?.has(ch.id) ? 'Following' : 'Follow'}</span>
                          </button>
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => onTuneIn(ch)}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition ${
                          isTuned
                            ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/50'
                            : 'rds-emerald-material text-slate-950 hover:brightness-110'
                        }`}
                      >
                        <Play className="w-3.5 h-3.5" />
                        {isTuned ? 'Tuned In' : 'Tune In'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 4. TRENDING PODCASTS (TOP 50) */}
      {tab === 'podcasts' && (
        <div className="rds-emerald-surface rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-emerald-500/15 flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-white">
              Trending Podcasts (Top 50 · Last 7 Days)
            </h2>
            <span className="font-mono tabular-nums text-xs text-slate-400">
              {top50TrendingPodcasts.length} ranked
            </span>
          </div>

          {top50TrendingPodcasts.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-400">
              No podcasts published yet. Create a Podcast from My Channels or Discover to enter the Top 50.
            </div>
          ) : (
            <div className="divide-y divide-emerald-500/10">
              {top50TrendingPodcasts.map((pod, idx) => {
                const gained7d = getPodcastLast7DaysPlays(pod, nowMs);
                return (
                  <div
                    key={pod.id}
                    className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-emerald-500/5"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <span
                        className={`font-mono tabular-nums text-sm font-bold w-8 shrink-0 ${
                          idx < 3 ? 'text-emerald-300' : 'text-slate-400'
                        }`}
                      >
                        #{idx + 1}
                      </span>
                      <SongCoverArt
                        coverImageURL={pod.coverImageURL}
                        alt={pod.title}
                        className="w-10 h-10 rounded-md"
                        iconClassName="w-4 h-4"
                      />
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => onOpenPodcast(pod)}
                          className="font-display font-semibold text-sm text-white hover:text-emerald-300 hover:underline truncate block text-left cursor-pointer"
                        >
                          {pod.title}
                        </button>
                        <div className="text-xs text-slate-400 truncate">
                          Hosted by {pod.ownerName} · {pod.category} · {pod.episodeCount}{' '}
                          {pod.episodeCount === 1 ? 'episode' : 'episodes'}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right font-mono tabular-nums">
                        <div className="text-xs font-semibold text-emerald-300">
                          +{gained7d.toLocaleString()} (7d)
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {pod.totalPlays.toLocaleString()} total plays
                        </div>
                      </div>

                      <ShareButton type="podcast" id={pod.id} itemName={pod.title} compact />
                      <button
                        type="button"
                        onClick={() => onOpenPodcast(pod)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg rds-emerald-material text-slate-950 text-xs font-semibold hover:brightness-110 cursor-pointer transition"
                      >
                        <Play className="w-3.5 h-3.5" />
                        Episodes
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
