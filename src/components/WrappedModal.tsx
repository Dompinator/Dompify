import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Clock,
  Headphones,
  Lock,
  Mic,
  Music,
  Play,
  Radio,
  Sparkles,
  User,
  Users,
  X,
} from 'lucide-react';
import type {
  AudioTrack,
  Podcast,
  RadioChannel,
  UserProfile,
  UserWrappedStats,
} from '../types/rds';
import { ChannelShieldCover, SongCoverArt } from './HexShieldArt';
import { ProfileAvatarBubble } from './SidebarLayout';

export type WrappedCompareResult =
  | { status: 'ok'; matchPercent: number }
  | { status: 'missing_self' }
  | { status: 'missing_target' };

interface WrappedModalProps {
  open: boolean;
  onClose: () => void;
  stats: UserWrappedStats;
  profile: UserProfile | null;
  isSignedIn: boolean;
  allUsers: UserProfile[];
  tracksById: Record<string, AudioTrack>;
  channels: RadioChannel[];
  podcasts: Podcast[];
  onPlaySong: (track: AudioTrack) => void;
  onTuneIn: (channel: RadioChannel) => void;
  onOpenPodcast: (podcast: Podcast) => void;
  onOpenAuth: () => void;
  onCompareTaste: (targetUser: UserProfile) => Promise<WrappedCompareResult>;
}

function formatListeningTime(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const remSec = sec % 60;
  if (hours > 0) return `${hours}h ${mins}m`;
  if (mins > 0) return `${mins}m ${remSec}s`;
  return `${remSec}s`;
}

function getTasteMatchVerdict(pct: number): string {
  if (pct >= 85) return 'Sonic Twins — Nearly identical music taste';
  if (pct >= 60) return 'Strong Match — Heavy overlap in vibes & artists';
  if (pct >= 35) return 'Balanced Mix — Shared favorites with fresh picks';
  if (pct >= 15) return 'Different Lanes — Distinct palettes, a few overlaps';
  return 'Opposite Worlds — Ready to trade recommendations';
}

export function WrappedModal({
  open,
  onClose,
  stats,
  profile,
  isSignedIn,
  allUsers,
  tracksById,
  channels,
  podcasts,
  onPlaySong,
  onTuneIn,
  onOpenPodcast,
  onOpenAuth,
  onCompareTaste,
}: WrappedModalProps) {
  const [compareOpen, setCompareOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState<UserProfile | null>(null);
  const [compareBusy, setCompareBusy] = useState(false);
  const [compareResult, setCompareResult] = useState<WrappedCompareResult | null>(null);
  const [compareError, setCompareError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setCompareOpen(false);
      setSelectedUser(null);
      setCompareBusy(false);
      setCompareResult(null);
      setCompareError(null);
    }
  }, [open]);

  const comparableUsers = useMemo(
    () =>
      allUsers.filter(
        (u) => !u.isStarterDemo && (!profile || u.uid !== profile.uid)
      ),
    [allUsers, profile]
  );

  const summary = useMemo(() => {
    const topArtists = Object.values(stats.artistsMap || {}).sort((a, b) => {
      if (b.plays !== a.plays) return b.plays - a.plays;
      return b.seconds - a.seconds;
    });
    const topTracks = Object.values(stats.tracksMap || {}).sort((a, b) => {
      if (b.plays !== a.plays) return b.plays - a.plays;
      return b.seconds - a.seconds;
    });
    const topChannels = Object.values(stats.channelsMap || {}).sort((a, b) => {
      if (b.plays !== a.plays) return b.plays - a.plays;
      return b.seconds - a.seconds;
    });
    const topPodcasts = Object.values(stats.podcastsMap || {}).sort((a, b) => {
      if (b.plays !== a.plays) return b.plays - a.plays;
      return b.seconds - a.seconds;
    });
    const topGenres = Object.entries(stats.genresMap || {})
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);

    return {
      topArtist: topArtists[0] || null,
      topArtists: topArtists.slice(0, 5),
      topTrack: topTracks[0] || null,
      topTracks: topTracks.slice(0, 5),
      topChannel: topChannels[0] || null,
      topChannels: topChannels.slice(0, 5),
      topPodcast: topPodcasts[0] || null,
      topPodcasts: topPodcasts.slice(0, 5),
      topGenres,
      maxGenreScore: topGenres[0]?.[1] || 1,
    };
  }, [stats]);

  if (!open) return null;

  const handleSelectCompareUser = async (target: UserProfile) => {
    setSelectedUser(target);
    setCompareBusy(true);
    setCompareError(null);
    setCompareResult(null);
    try {
      const res = await onCompareTaste(target);
      setCompareResult(res);
    } catch (err) {
      setCompareError(
        err instanceof Error ? err.message : 'Unable to calculate taste match right now.'
      );
    } finally {
      setCompareBusy(false);
    }
  };

  const resolvedTopTrack = summary.topTrack ? tracksById[summary.topTrack.id] : undefined;
  const resolvedTopChannel = summary.topChannel
    ? channels.find((c) => c.id === summary.topChannel!.id)
    : undefined;
  const resolvedTopPodcast = summary.topPodcast
    ? podcasts.find((p) => p.id === summary.topPodcast!.id)
    : undefined;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Dompify WRAPPED"
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="rds-emerald-surface rounded-2xl max-w-3xl w-full p-6 space-y-6 my-8 relative">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Dompify WRAPPED"
          className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 pr-10">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl rds-emerald-material text-slate-950 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-2xl font-bold text-white tracking-tight">
                Dompify WRAPPED
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Personal listening recap for{' '}
                <span className="text-emerald-300 font-semibold">
                  {profile ? `@${profile.username}` : 'Guest Listener'}
                </span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              if (!isSignedIn) {
                onClose();
                onOpenAuth();
                return;
              }
              setCompareOpen((o) => !o);
            }}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition ${
              compareOpen
                ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                : 'border-emerald-500/35 bg-[#0D1A15] text-emerald-200 hover:border-emerald-400'
            }`}
          >
            {compareOpen ? (
              <>
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to WRAPPED
              </>
            ) : (
              <>
                <Users className="w-3.5 h-3.5 text-emerald-300" />
                WRAPPED-Compare
              </>
            )}
          </button>
        </div>

        {compareOpen ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-emerald-500/25 bg-[#08100D] p-3.5 flex items-start gap-2.5 text-xs text-slate-300">
              <Lock className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold text-white">Strict Taste Privacy:</span>{' '}
                WRAPPED-Compare reveals only your overall compatibility{' '}
                <span className="text-emerald-300 font-semibold">%</span>. You cannot see the
                other user&apos;s top artists, songs, podcasts, radios, or listening stats.
              </div>
            </div>

            {comparableUsers.length === 0 ? (
              <div className="rounded-xl border border-emerald-500/15 bg-[#080E0C] p-8 text-center space-y-1.5">
                <Users className="w-6 h-6 text-slate-500 mx-auto" />
                <p className="text-sm font-medium text-white">
                  No other Dompify members available to compare yet
                </p>
                <p className="text-xs text-slate-400">
                  As soon as another listener joins Dompify, you can compare your music taste % here.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                  Choose a listener to compare tastes
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-52 overflow-y-auto pr-1">
                  {comparableUsers.map((u) => {
                    const active = selectedUser?.uid === u.uid;
                    return (
                      <button
                        key={u.uid}
                        type="button"
                        disabled={compareBusy}
                        onClick={() => void handleSelectCompareUser(u)}
                        className={`flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl border text-left transition cursor-pointer ${
                          active
                            ? 'border-emerald-400 bg-emerald-500/15'
                            : 'border-emerald-500/20 bg-[#080E0C] hover:border-emerald-400/50'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <ProfileAvatarBubble
                            photoURL={u.photoURL}
                            username={u.username}
                            sizeClass="w-8 h-8"
                          />
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-white truncate">
                              @{u.username}
                            </div>
                            <div className="text-[11px] text-slate-400 truncate">
                              Tap to compare taste %
                            </div>
                          </div>
                        </div>
                        <span className="px-2.5 py-1 rounded-md rds-emerald-material text-slate-950 font-semibold text-[11px] whitespace-nowrap shrink-0">
                          Compare
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {selectedUser && (
              <div className="rounded-xl border border-emerald-500/30 bg-[#070E0C] p-6 text-center space-y-4">
                <div className="flex items-center justify-center gap-4">
                  <div className="flex flex-col items-center gap-1.5 min-w-0">
                    <ProfileAvatarBubble
                      photoURL={profile?.photoURL}
                      username={profile?.username || 'You'}
                      sizeClass="w-11 h-11"
                    />
                    <span className="text-xs font-semibold text-emerald-300 truncate max-w-[110px]">
                      @{profile?.username || 'You'}
                    </span>
                  </div>

                  <span className="text-xs font-mono uppercase tracking-widest text-slate-500">
                    vs
                  </span>

                  <div className="flex flex-col items-center gap-1.5 min-w-0">
                    <ProfileAvatarBubble
                      photoURL={selectedUser.photoURL}
                      username={selectedUser.username}
                      sizeClass="w-11 h-11"
                    />
                    <span className="text-xs font-semibold text-white truncate max-w-[110px]">
                      @{selectedUser.username}
                    </span>
                  </div>
                </div>

                {compareBusy ? (
                  <p className="text-xs text-emerald-300 font-mono">
                    Calculating private taste overlap...
                  </p>
                ) : compareError ? (
                  <p className="text-xs text-red-300">{compareError}</p>
                ) : compareResult?.status === 'missing_self' ? (
                  <p className="text-xs text-slate-300 max-w-md mx-auto">
                    Stream a song, radio station, or podcast first so your own WRAPPED taste profile is ready to compare.
                  </p>
                ) : compareResult?.status === 'missing_target' ? (
                  <p className="text-xs text-slate-300 max-w-md mx-auto">
                    @{selectedUser.username} hasn&apos;t built enough WRAPPED listening activity yet. Try comparing again after they stream something!
                  </p>
                ) : compareResult?.status === 'ok' ? (
                  <div className="space-y-3 max-w-md mx-auto">
                    <div className="font-mono tabular-nums text-5xl font-bold text-emerald-300 tracking-tight">
                      {compareResult.matchPercent}%
                    </div>
                    <div className="text-sm font-semibold text-white">
                      {getTasteMatchVerdict(compareResult.matchPercent)}
                    </div>
                    <div className="h-2.5 rounded-full bg-[#10211B] overflow-hidden border border-emerald-500/20">
                      <div
                        className="h-full bg-gradient-to-r from-emerald-500 to-emerald-300 rounded-full transition-all duration-500"
                        style={{ width: `${Math.max(4, compareResult.matchPercent)}%` }}
                      />
                    </div>
                    <p className="text-[11px] text-slate-400">
                      All individual stats for @{selectedUser.username} stay completely private.
                    </p>
                  </div>
                ) : null}
              </div>
            )}
          </div>
        ) : (
          <>
            {/* Overall Listening Totals */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-xl border border-emerald-500/20 bg-[#080E0C] p-3.5">
                <div className="inline-flex items-center gap-1.5 text-[11px] text-slate-400">
                  <Clock className="w-3.5 h-3.5 text-emerald-400" />
                  Listening Time
                </div>
                <div className="font-mono tabular-nums text-xl font-bold text-white mt-1">
                  {formatListeningTime(stats.totalSecondsListened)}
                </div>
              </div>
              <div className="rounded-xl border border-emerald-500/20 bg-[#080E0C] p-3.5">
                <div className="inline-flex items-center gap-1.5 text-[11px] text-slate-400">
                  <Headphones className="w-3.5 h-3.5 text-emerald-400" />
                  Total Listens
                </div>
                <div className="font-mono tabular-nums text-xl font-bold text-emerald-300 mt-1">
                  {stats.totalListens.toLocaleString()}
                </div>
              </div>
              <div className="rounded-xl border border-emerald-500/20 bg-[#080E0C] p-3.5">
                <div className="inline-flex items-center gap-1.5 text-[11px] text-slate-400">
                  <Music className="w-3.5 h-3.5 text-emerald-400" />
                  Song Plays
                </div>
                <div className="font-mono tabular-nums text-xl font-bold text-white mt-1">
                  {stats.songPlaysCount.toLocaleString()}
                </div>
              </div>
              <div className="rounded-xl border border-emerald-500/20 bg-[#080E0C] p-3.5">
                <div className="inline-flex items-center gap-1.5 text-[11px] text-slate-400">
                  <Radio className="w-3.5 h-3.5 text-emerald-400" />
                  Radio &amp; Podcasts
                </div>
                <div className="font-mono tabular-nums text-xl font-bold text-white mt-1">
                  {(stats.radioTuneInsCount + stats.podcastPlaysCount).toLocaleString()}
                </div>
              </div>
            </div>

            {stats.totalListens === 0 ? (
          <div className="rounded-xl border border-emerald-500/20 bg-[#080E0C] p-8 text-center space-y-2">
            <Sparkles className="w-6 h-6 text-emerald-400 mx-auto" />
            <h3 className="font-display text-base font-bold text-white">
              Your Dompify WRAPPED starts with your first play
            </h3>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              Stream songs, tune into 24/7 radio channels, or listen to podcast episodes—your top
              artist, most viewed track, top radio station, and favorite podcast build live right
              here.
            </p>
          </div>
        ) : (
          <>
            {/* 4 Spotlight Cards: Most Listened Artist, Track, Radio & Podcast */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {/* #1 Most Listened Artist */}
              <div className="rounded-xl border border-emerald-500/25 bg-[#08100D] p-4 space-y-2">
                <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider text-emerald-300">
                  <span className="inline-flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5" />
                    Most Listened Artist
                  </span>
                  <span>#1</span>
                </div>
                {summary.topArtist ? (
                  <div>
                    <div className="font-display text-lg font-bold text-white truncate">
                      {summary.topArtist.name}
                    </div>
                    <div className="text-xs text-slate-400 font-mono tabular-nums mt-0.5">
                      {summary.topArtist.plays.toLocaleString()} plays ·{' '}
                      {formatListeningTime(summary.topArtist.seconds)} listened
                    </div>
                  </div>
                ) : (
                  <div className="text-xs text-slate-500">No artist plays yet.</div>
                )}
              </div>

              {/* #1 Most Viewed / Played Track */}
              <div className="rounded-xl border border-emerald-500/25 bg-[#08100D] p-4 space-y-2">
                <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider text-emerald-300">
                  <span className="inline-flex items-center gap-1.5">
                    <Music className="w-3.5 h-3.5" />
                    Most Viewed Track
                  </span>
                  <span>#1</span>
                </div>
                {summary.topTrack ? (
                  <div className="flex items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <SongCoverArt
                        coverImageURL={resolvedTopTrack?.coverImageURL}
                        alt={summary.topTrack.title}
                        className="w-10 h-10 rounded-md shrink-0"
                        iconClassName="w-4 h-4"
                      />
                      <div className="min-w-0">
                        <div className="font-display text-sm font-bold text-white truncate">
                          {summary.topTrack.title}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate">
                          {summary.topTrack.artist} · {summary.topTrack.plays} plays
                        </div>
                      </div>
                    </div>
                    {resolvedTopTrack && (
                      <button
                        type="button"
                        onClick={() => {
                          onPlaySong(resolvedTopTrack);
                          onClose();
                        }}
                        aria-label={`Play ${resolvedTopTrack.title}`}
                        className="w-8 h-8 rounded-lg rds-emerald-material text-slate-950 flex items-center justify-center hover:brightness-110 cursor-pointer shrink-0"
                      >
                        <Play className="w-3.5 h-3.5 ml-0.5" />
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="text-xs text-slate-500">No track plays yet.</div>
                )}
              </div>

              {/* #1 Most Listened Radio */}
              <div className="rounded-xl border border-emerald-500/25 bg-[#08100D] p-4 space-y-2">
                <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider text-emerald-300">
                  <span className="inline-flex items-center gap-1.5">
                    <Radio className="w-3.5 h-3.5" />
                    Most Listened Radio
                  </span>
                  <span>#1</span>
                </div>
                {summary.topChannel ? (
                  <div className="flex items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <ChannelShieldCover
                        coverType={resolvedTopChannel?.coverType || 'emerald_shield'}
                        coverImageURL={resolvedTopChannel?.coverImageURL}
                        alt={summary.topChannel.name}
                        className="w-10 h-10 rounded-md shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="font-display text-sm font-bold text-white truncate">
                          {summary.topChannel.name}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate font-mono tabular-nums">
                          {summary.topChannel.genre} · {summary.topChannel.plays} tune-ins
                          {summary.topChannel.seconds > 0 &&
                            ` · ${formatListeningTime(summary.topChannel.seconds)}`}
                        </div>
                      </div>
                    </div>
                    {resolvedTopChannel && (
                      <button
                        type="button"
                        onClick={() => {
                          onTuneIn(resolvedTopChannel);
                          onClose();
                        }}
                        className="px-2.5 py-1.5 rounded-lg rds-emerald-material text-slate-950 font-semibold text-[11px] whitespace-nowrap shrink-0 hover:brightness-110 cursor-pointer"
                      >
                        Tune In
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="text-xs text-slate-500">No radio tune-ins yet.</div>
                )}
              </div>

              {/* #1 Most Listened Podcast */}
              <div className="rounded-xl border border-emerald-500/25 bg-[#08100D] p-4 space-y-2">
                <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider text-emerald-300">
                  <span className="inline-flex items-center gap-1.5">
                    <Mic className="w-3.5 h-3.5" />
                    Most Listened Podcast
                  </span>
                  <span>#1</span>
                </div>
                {summary.topPodcast ? (
                  <div className="flex items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <SongCoverArt
                        coverImageURL={resolvedTopPodcast?.coverImageURL}
                        alt={summary.topPodcast.title}
                        className="w-10 h-10 rounded-md shrink-0"
                        iconClassName="w-4 h-4"
                      />
                      <div className="min-w-0">
                        <div className="font-display text-sm font-bold text-white truncate">
                          {summary.topPodcast.title}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate font-mono tabular-nums">
                          by {summary.topPodcast.ownerName} · {summary.topPodcast.plays} plays
                        </div>
                      </div>
                    </div>
                    {resolvedTopPodcast && (
                      <button
                        type="button"
                        onClick={() => {
                          onOpenPodcast(resolvedTopPodcast);
                          onClose();
                        }}
                        className="px-2.5 py-1.5 rounded-lg border border-emerald-500/35 bg-[#0D1A15] text-emerald-200 font-semibold text-[11px] whitespace-nowrap shrink-0 hover:border-emerald-400 cursor-pointer"
                      >
                        Open
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="text-xs text-slate-500">No podcast plays yet.</div>
                )}
              </div>
            </div>

            {/* Top Rankings Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Top 5 Tracks */}
              <div className="rounded-xl border border-emerald-500/15 bg-[#080E0C] p-4 space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                  Top Tracks
                </h3>
                {summary.topTracks.length === 0 ? (
                  <p className="text-xs text-slate-500">Play songs to rank your favorite tracks.</p>
                ) : (
                  <div className="space-y-2">
                    {summary.topTracks.map((t, idx) => (
                      <div key={t.id} className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-4 font-mono tabular-nums text-emerald-400 font-bold shrink-0">
                            {idx + 1}
                          </span>
                          <div className="min-w-0">
                            <div className="text-white font-medium truncate">{t.title}</div>
                            <div className="text-[10px] text-slate-400 truncate">{t.artist}</div>
                          </div>
                        </div>
                        <span className="font-mono tabular-nums text-[11px] text-slate-300 shrink-0">
                          {t.plays} plays
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Top 5 Artists */}
              <div className="rounded-xl border border-emerald-500/15 bg-[#080E0C] p-4 space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                  Top Artists &amp; Hosts
                </h3>
                {summary.topArtists.length === 0 ? (
                  <p className="text-xs text-slate-500">No artists ranked yet.</p>
                ) : (
                  <div className="space-y-2">
                    {summary.topArtists.map((a, idx) => (
                      <div key={a.name} className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-4 font-mono tabular-nums text-emerald-400 font-bold shrink-0">
                            {idx + 1}
                          </span>
                          <span className="text-white font-medium truncate">{a.name}</span>
                        </div>
                        <span className="font-mono tabular-nums text-[11px] text-slate-300 shrink-0">
                          {a.plays} plays · {formatListeningTime(a.seconds)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Top Genres & Categories */}
              <div className="rounded-xl border border-emerald-500/15 bg-[#080E0C] p-4 space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                  Top Vibes &amp; Genres
                </h3>
                {summary.topGenres.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Tune into radios or podcasts to unlock genre breakdown.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {summary.topGenres.map(([genre, score]) => {
                      const pct = Math.max(8, Math.round((score / summary.maxGenreScore) * 100));
                      return (
                        <div key={genre} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-slate-200 truncate">{genre}</span>
                            <span className="font-mono tabular-nums text-[11px] text-emerald-300">
                              {score}
                            </span>
                          </div>
                          <div className="h-1.5 rounded-full bg-[#11201A] overflow-hidden">
                            <div
                              className="h-full bg-emerald-400 rounded-full"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Top Radios & Podcasts */}
              <div className="rounded-xl border border-emerald-500/15 bg-[#080E0C] p-4 space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                  Top Stations &amp; Podcasts
                </h3>
                {summary.topChannels.length === 0 && summary.topPodcasts.length === 0 ? (
                  <p className="text-xs text-slate-500">No radio or podcast listens yet.</p>
                ) : (
                  <div className="space-y-2">
                    {summary.topChannels.slice(0, 3).map((ch) => (
                      <div key={ch.id} className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <Radio className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          <span className="text-white truncate">{ch.name}</span>
                        </div>
                        <span className="font-mono tabular-nums text-[11px] text-slate-300 shrink-0">
                          {ch.plays} tune-ins
                        </span>
                      </div>
                    ))}
                    {summary.topPodcasts.slice(0, 3).map((pod) => (
                      <div key={pod.id} className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <Mic className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          <span className="text-white truncate">{pod.title}</span>
                        </div>
                        <span className="font-mono tabular-nums text-[11px] text-slate-300 shrink-0">
                          {pod.plays} plays
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </>
        )}
          </>
        )}
      </div>
    </div>
  );
}
