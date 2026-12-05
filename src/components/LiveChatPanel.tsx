import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Headphones,
  MessageSquare,
  Mic,
  Plus,
  Search,
  Send,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  X,
} from 'lucide-react';
import { getSharedAudioFrequencyData } from '../lib/audioUnlock';
import { formatDuration } from '../lib/cooldowns';
import { liveMicBroadcaster, liveMicStreamPlayer } from '../lib/liveMicAudio';
import { synthPlayer } from '../lib/synthEngine';
import type {
  AudioTrack,
  ChannelSongRequest,
  LiveChatMessage,
  RadioChannel,
  SongRequestVote,
  UserProfile,
} from '../types/rds';
import { SongCoverArt } from './HexShieldArt';
import { ProfileAvatarBubble } from './SidebarLayout';

interface LiveChatPanelProps {
  channel: RadioChannel;
  messages: LiveChatMessage[];
  trueListenerCount: number;
  isAudioPlaying: boolean;
  isPlayingIntro?: boolean;
  isPlayingRequest?: boolean;
  isLiveMicOnAir?: boolean;
  canLiveRecord?: boolean;
  isLiveRecording?: boolean;
  liveMicError?: string | null;
  onToggleLiveRecording?: () => void;
  isSignedIn: boolean;
  currentUserId: string | null;
  profile: UserProfile | null;
  viewerIsDompinator: boolean;
  isCurrentUserBanned: boolean;
  searchableSongs: AudioTrack[];
  songRequests: ChannelSongRequest[];
  songRequestVotes: SongRequestVote[];
  onSendMessage: (text: string) => Promise<void>;
  onDeleteMessage: (messageId: string) => Promise<void>;
  onSubmitSongRequest: (track: AudioTrack) => Promise<void>;
  onVoteSongRequest: (
    request: ChannelSongRequest,
    vote: 'up' | 'down',
    existingVote?: SongRequestVote | null
  ) => Promise<void>;
  onOpenAuth: () => void;
  onOpenUserProfileByUid?: (uid: string) => void;
}

function formatChatTime(ms: number): string {
  try {
    return new Date(ms).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function LiveChatPanel({
  channel,
  messages,
  trueListenerCount,
  isAudioPlaying,
  isPlayingIntro = false,
  isPlayingRequest = false,
  isLiveMicOnAir = false,
  canLiveRecord = false,
  isLiveRecording = false,
  liveMicError = null,
  onToggleLiveRecording,
  isSignedIn,
  currentUserId,
  profile,
  viewerIsDompinator,
  isCurrentUserBanned,
  searchableSongs,
  songRequests,
  songRequestVotes,
  onSendMessage,
  onDeleteMessage,
  onSubmitSongRequest,
  onVoteSongRequest,
  onOpenAuth,
  onOpenUserProfileByUid,
}: LiveChatPanelProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [songQuery, setSongQuery] = useState('');
  const [requestBusyId, setRequestBusyId] = useState<string | null>(null);
  const [voteBusy, setVoteBusy] = useState(false);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const spectrumCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    setPickerOpen(false);
    setSongQuery('');
    setChatError(null);
  }, [channel.id]);

  useEffect(() => {
    if (!collapsed) {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages.length, collapsed, channel.id]);

  // Smooth Live Audio Visualizer fixed smoothly across the top edge of the LIVE Chat box
  useEffect(() => {
    const canvas = spectrumCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const barCount = 28;
    const smoothed = new Float32Array(barCount).fill(0.12);
    const bins = new Uint8Array(32);

    const draw = () => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      let hasLiveSignal = false;
      let hasNonZeroBins = false;
      const visualActive = isAudioPlaying || isLiveMicOnAir;

      if (isLiveMicOnAir) {
        hasLiveSignal =
          liveMicBroadcaster.getFrequencyData(bins) ||
          liveMicStreamPlayer.getFrequencyData(bins);
      } else if (isAudioPlaying) {
        hasLiveSignal =
          getSharedAudioFrequencyData(bins) || synthPlayer.getFrequencyData(bins);
      }

      if (hasLiveSignal) {
        for (let b = 0; b < bins.length; b++) {
          if (bins[b] > 2) {
            hasNonZeroBins = true;
            break;
          }
        }
      }

      const gap = 3;
      const barWidth = (w - gap * (barCount + 1)) / barCount;
      const t = performance.now() / 190;

      const grad = ctx.createLinearGradient(0, h, 0, 2);
      if (isLiveMicOnAir) {
        grad.addColorStop(0, '#DC2626');
        grad.addColorStop(0.55, '#EF4444');
        grad.addColorStop(1, '#FCA5A5');
      } else if (isAudioPlaying) {
        grad.addColorStop(0, '#059669');
        grad.addColorStop(0.55, '#10B981');
        grad.addColorStop(1, '#6EE7B7');
      } else {
        grad.addColorStop(0, '#12261E');
        grad.addColorStop(1, '#1E3F31');
      }
      ctx.fillStyle = grad;

      for (let i = 0; i < barCount; i++) {
        let target = 0.1;
        if (visualActive) {
          if (hasLiveSignal && hasNonZeroBins) {
            const binIdx = Math.min(
              bins.length - 1,
              Math.floor((i / barCount) * (bins.length * 0.8))
            );
            target = Math.max(0.14, (bins[binIdx] / 255) * 0.96);
          } else {
            const wave =
              0.24 +
              0.38 * Math.abs(Math.sin(t + i * 0.45)) +
              0.22 * Math.abs(Math.cos(t * 1.4 - i * 0.28));
            target = Math.min(0.92, wave);
          }
        }

        const rate = target > smoothed[i] ? 0.34 : 0.18;
        smoothed[i] = smoothed[i] + (target - smoothed[i]) * rate;

        const barH = Math.max(3, smoothed[i] * (h - 6));
        const x = gap + i * (barWidth + gap);
        const y = h - barH - 2;
        const r = Math.min(2, barWidth / 2);

        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barH, [r, r, 0, 0]);
        ctx.fill();
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [isAudioPlaying, isLiveMicOnAir]);

  const activeSongRequests = useMemo(() => {
    const playing = songRequests.find((r) => r.status === 'playing');
    const pending = songRequests.filter((r) => r.status === 'pending');
    return {
      featured: playing || pending[0] || null,
      queuedCount: pending.length,
    };
  }, [songRequests]);

  const featuredRequestVotes = useMemo(() => {
    const req = activeSongRequests.featured;
    if (!req) {
      return { up: 0, down: 0, myVote: null as SongRequestVote | null };
    }
    const relevant = songRequestVotes.filter((v) => v.requestId === req.id);
    let up = 0;
    let down = 0;
    let myVote: SongRequestVote | null = null;
    for (const v of relevant) {
      if (v.vote === 'up') up += 1;
      else down += 1;
      if (currentUserId && v.voterId === currentUserId) {
        myVote = v;
      }
    }
    return { up, down, myVote };
  }, [activeSongRequests.featured, songRequestVotes, currentUserId]);

  const filteredSongs = useMemo(() => {
    const q = songQuery.trim().toLowerCase();
    const base = searchableSongs.filter((t) => t.kind === 'song');
    if (!q) return base.slice(0, 24);
    return base
      .filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          t.artistOrHost.toLowerCase().includes(q) ||
          t.ownerName.toLowerCase().includes(q)
      )
      .slice(0, 24);
  }, [searchableSongs, songQuery]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = draft.trim();
    if (!clean || sending || !isSignedIn || isCurrentUserBanned) return;
    setChatError(null);
    setSending(true);
    try {
      await onSendMessage(clean);
      setDraft('');
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setSending(false);
    }
  };

  const handlePickSongRequest = async (track: AudioTrack) => {
    if (!isSignedIn || isCurrentUserBanned || requestBusyId) return;
    setChatError(null);
    setRequestBusyId(track.id);
    try {
      await onSubmitSongRequest(track);
      setPickerOpen(false);
      setSongQuery('');
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Unable to submit song request.');
    } finally {
      setRequestBusyId(null);
    }
  };

  const handleVoteClick = async (vote: 'up' | 'down') => {
    const req = activeSongRequests.featured;
    if (!req) return;
    if (!isSignedIn) {
      onOpenAuth();
      return;
    }
    if (isCurrentUserBanned || voteBusy) return;
    setChatError(null);
    setVoteBusy(true);
    try {
      await onVoteSongRequest(req, vote, featuredRequestVotes.myVote);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Unable to record vote.');
    } finally {
      setVoteBusy(false);
    }
  };

  const featured = activeSongRequests.featured;
  const isApproved =
    featuredRequestVotes.up > featuredRequestVotes.down ||
    (featuredRequestVotes.up === 0 && featuredRequestVotes.down === 0);

  return (
    <aside
      aria-label="LIVE Chat"
      className="fixed right-3 sm:right-5 bottom-[78px] z-40 w-[calc(100vw-24px)] sm:w-[340px] rounded-xl border border-emerald-500/35 bg-[#070D0B]/96 backdrop-blur-lg shadow-2xl overflow-hidden flex flex-col"
    >
      {/* Live Audio Visualizer smoothly seated across the top of the LIVE Chat box */}
      <div className="relative h-9 w-full bg-gradient-to-b from-[#0E1E18] via-[#0A1511] to-[#08100D] border-b border-emerald-500/20 px-2.5 pt-1 flex items-end overflow-hidden">
        <canvas
          ref={spectrumCanvasRef}
          width={320}
          height={32}
          aria-hidden="true"
          className="w-full h-7 block"
        />
        <span
          className={`pointer-events-none absolute top-1 left-2.5 text-[9px] font-mono uppercase tracking-wider ${
            isLiveMicOnAir ? 'text-red-300 font-semibold' : 'text-emerald-300/75'
          }`}
        >
          {isLiveMicOnAir
            ? 'LIVE MIC · ON AIR'
            : isPlayingIntro
            ? 'Radio Intro'
            : isPlayingRequest
            ? 'Song Request'
            : isAudioPlaying
            ? 'Live Audio'
            : 'Standby'}
        </span>
      </div>

      {/* LIVE Recording On-Air Indicator Banner */}
      {isLiveMicOnAir && (
        <div className="px-3 py-1.5 border-b border-red-500/30 bg-red-950/55 flex items-center justify-between gap-2 text-[11px]">
          <span className="inline-flex items-center gap-1.5 font-semibold text-red-200 truncate">
            <span className="w-2 h-2 rounded-full bg-red-400 animate-pulse shrink-0" />
            {isLiveRecording
              ? 'LIVE MIC ON AIR — Listeners hear you'
              : `@${channel.ownerName} LIVE on Mic`}
          </span>
          <span className="font-mono text-[10px] uppercase tracking-wider text-red-300 shrink-0">
            Track Paused
          </span>
        </div>
      )}

      {/* Song Request + Upvote / Downvote box directly underneath the Music Visualizer */}
      {featured && (
        <div
          aria-label="Requested song vote box"
          className="px-3 py-2 border-b border-emerald-500/25 bg-[#0A1713] flex items-center justify-between gap-2.5"
        >
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <SongCoverArt
              coverImageURL={featured.trackCoverURL}
              alt={featured.trackTitle}
              className="w-8 h-8 rounded shrink-0"
              iconClassName="w-3.5 h-3.5"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider">
                <span className={featured.status === 'playing' ? 'text-emerald-300 font-semibold' : 'text-emerald-400'}>
                  {featured.status === 'playing' ? 'Playing Request' : 'Next Request'}
                </span>
                <span className="text-slate-600">·</span>
                <span className={isApproved ? 'text-emerald-300' : 'text-amber-300'}>
                  {featured.status === 'playing'
                    ? 'On Air'
                    : isApproved
                    ? 'Yes (Plays Next)'
                    : 'No (Will Skip)'}
                </span>
              </div>
              <div className="text-xs font-semibold text-white truncate">
                {featured.trackTitle}
              </div>
              <div className="text-[10px] text-slate-400 truncate">
                {featured.trackArtist} · by @{featured.requesterName}
                {activeSongRequests.queuedCount > 1 && ` · +${activeSongRequests.queuedCount - 1} queued`}
              </div>
            </div>
          </div>

          {featured.status === 'pending' && (
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                disabled={voteBusy}
                onClick={() => void handleVoteClick('up')}
                aria-label="Upvote requested song"
                title="Upvote (play next)"
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-mono tabular-nums cursor-pointer transition ${
                  featuredRequestVotes.myVote?.vote === 'up'
                    ? 'border-emerald-400 bg-emerald-500/25 text-emerald-200'
                    : 'border-emerald-500/25 bg-[#0D1A15] text-slate-300 hover:border-emerald-400/60 hover:text-emerald-200'
                }`}
              >
                <ThumbsUp className="w-3 h-3" />
                <span>{featuredRequestVotes.up}</span>
              </button>
              <button
                type="button"
                disabled={voteBusy}
                onClick={() => void handleVoteClick('down')}
                aria-label="Downvote requested song"
                title="Downvote (skip)"
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-mono tabular-nums cursor-pointer transition ${
                  featuredRequestVotes.myVote?.vote === 'down'
                    ? 'border-red-400 bg-red-500/25 text-red-200'
                    : 'border-emerald-500/25 bg-[#0D1A15] text-slate-300 hover:border-red-400/60 hover:text-red-200'
                }`}
              >
                <ThumbsDown className="w-3 h-3" />
                <span>{featuredRequestVotes.down}</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Header */}
      <div className="px-4 py-2.5 border-b border-emerald-500/20 bg-[#0A1310] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 flex items-center justify-center shrink-0">
            <MessageSquare className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-display text-sm font-bold text-white tracking-tight">
                LIVE Chat
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-mono tabular-nums text-emerald-300">
                <Headphones className="w-3 h-3" />
                {trueListenerCount}
              </span>
            </div>
            <div className="text-[11px] text-slate-400 truncate">
              {channel.name} · {channel.frequency}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          aria-label={collapsed ? 'Expand LIVE Chat' : 'Minimize LIVE Chat'}
          className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-emerald-500/10 cursor-pointer shrink-0"
        >
          {collapsed ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
      </div>

      {!collapsed && (
        <>
          {/* Message Feed */}
          <div className="h-56 sm:h-64 overflow-y-auto px-3.5 py-3 space-y-2.5">
            {messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-3 space-y-1.5">
                <MessageSquare className="w-5 h-5 text-emerald-400/60" />
                <p className="text-xs text-slate-300 font-medium">
                  Welcome to {channel.name} LIVE Chat
                </p>
                <p className="text-[11px] text-slate-400">
                  Be the first listener to drop a message or press + to request the next song.
                </p>
              </div>
            ) : (
              messages.map((msg) => {
                const canDelete =
                  Boolean(currentUserId) &&
                  (msg.senderId === currentUserId ||
                    channel.ownerId === currentUserId ||
                    viewerIsDompinator);
                return (
                  <div
                    key={msg.id}
                    className="group flex items-start gap-2 text-xs leading-snug"
                  >
                    <ProfileAvatarBubble
                      photoURL={msg.senderPhotoURL}
                      username={msg.senderName}
                      sizeClass="w-6 h-6 mt-0.5"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <div className="flex items-baseline gap-1.5 min-w-0">
                          {onOpenUserProfileByUid ? (
                            <button
                              type="button"
                              onClick={() => onOpenUserProfileByUid(msg.senderId)}
                              className="font-semibold text-emerald-300 hover:underline truncate cursor-pointer text-left"
                            >
                              {msg.senderName}
                            </button>
                          ) : (
                            <span className="font-semibold text-emerald-300 truncate">
                              {msg.senderName}
                            </span>
                          )}
                          <span className="font-mono tabular-nums text-[10px] text-slate-500 shrink-0">
                            {formatChatTime(msg.createdAtMs)}
                          </span>
                        </div>

                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => void onDeleteMessage(msg.id)}
                            aria-label="Delete chat message"
                            className="opacity-70 sm:opacity-0 sm:group-hover:opacity-100 text-slate-400 hover:text-red-300 transition cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                      <p className="text-slate-200 break-words mt-0.5">{msg.text}</p>
                    </div>
                  </div>
                );
              })
            )}
            <div ref={scrollEndRef} />
          </div>

          {/* Searchable Song Request Picker Popover */}
          {pickerOpen && isSignedIn && !isCurrentUserBanned && (
            <div className="border-t border-emerald-500/25 bg-[#0A1511] p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-emerald-300">
                  Request a Song to Play Next
                </span>
                <button
                  type="button"
                  onClick={() => setPickerOpen(false)}
                  aria-label="Close song request search"
                  className="p-0.5 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={songQuery}
                  onChange={(e) => setSongQuery(e.target.value)}
                  placeholder="Search songs or artists..."
                  aria-label="Search songs to request"
                  className="w-full pl-8 pr-2.5 py-1.5 rounded-md bg-[#070D0B] border border-emerald-500/25 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-400"
                />
              </div>
              <div className="max-h-40 overflow-y-auto space-y-1 pr-0.5">
                {filteredSongs.length === 0 ? (
                  <div className="text-[11px] text-slate-400 text-center py-3">
                    No matching songs found.
                  </div>
                ) : (
                  filteredSongs.map((track) => (
                    <div
                      key={track.id}
                      className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-md bg-[#0D1A15] border border-emerald-500/15 hover:border-emerald-500/40"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <SongCoverArt
                          coverImageURL={track.coverImageURL}
                          alt={track.title}
                          className="w-7 h-7 rounded shrink-0"
                          iconClassName="w-3 h-3"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-white truncate">
                            {track.title}
                          </div>
                          <div className="text-[10px] text-slate-400 truncate">
                            {track.artistOrHost} · {formatDuration(track.durationSeconds)}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={requestBusyId === track.id}
                        onClick={() => void handlePickSongRequest(track)}
                        className="px-2 py-1 rounded rds-emerald-material text-slate-950 font-semibold text-[11px] whitespace-nowrap shrink-0 hover:brightness-110 disabled:opacity-50 cursor-pointer"
                      >
                        {requestBusyId === track.id ? '...' : 'Request'}
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {(chatError || liveMicError) && (
            <div className="px-3.5 py-1.5 bg-red-950/50 border-t border-red-500/30 text-[11px] text-red-200">
              {liveMicError || chatError}
            </div>
          )}

          {/* Input Footer (+ Song Request button + Owner-Only Red MIC button to the right of +) */}
          <div className="p-2.5 border-t border-emerald-500/15 bg-[#09100E]">
            {isSignedIn && profile ? (
              isCurrentUserBanned ? (
                <div className="text-[11px] text-red-300 text-center py-1">
                  Banned accounts cannot send chat messages.
                </div>
              ) : (
                <form onSubmit={(e) => void handleSubmit(e)} className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPickerOpen((o) => !o)}
                    aria-label="Request a song to play next"
                    title="Request a song to play next"
                    className={`w-8 h-8 rounded-lg border flex items-center justify-center transition cursor-pointer shrink-0 ${
                      pickerOpen
                        ? 'border-emerald-400 bg-emerald-500/25 text-emerald-200'
                        : 'border-emerald-500/30 bg-[#0C1512] text-emerald-300 hover:border-emerald-400 hover:text-emerald-200'
                    }`}
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                  {canLiveRecord && onToggleLiveRecording && (
                    <button
                      type="button"
                      onClick={onToggleLiveRecording}
                      aria-label={
                        isLiveRecording
                          ? 'Stop LIVE Mic Recording and resume track'
                          : 'Start LIVE Mic Recording (pauses track for everyone)'
                      }
                      title={
                        isLiveRecording
                          ? 'Stop LIVE Recording & Resume Track'
                          : 'Go LIVE on Mic (Pauses track for all listeners)'
                      }
                      className={`w-8 h-8 rounded-lg border flex items-center justify-center transition cursor-pointer shrink-0 ${
                        isLiveRecording
                          ? 'border-red-400 bg-red-600 text-white shadow-[0_0_12px_rgba(239,68,68,0.65)] animate-pulse'
                          : 'border-red-500/60 bg-red-950/60 text-red-400 hover:bg-red-500/25 hover:border-red-400 hover:text-red-300'
                      }`}
                    >
                      <Mic className="w-4 h-4" />
                    </button>
                  )}
                  <input
                    type="text"
                    maxLength={280}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder={`Chat as ${profile.username}...`}
                    aria-label="LIVE Chat message"
                    className="flex-1 min-w-0 px-3 py-1.5 rounded-lg bg-[#0C1512] border border-emerald-500/25 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-400"
                  />
                  <button
                    type="submit"
                    disabled={sending || !draft.trim()}
                    aria-label="Send message"
                    className="w-8 h-8 rounded-lg rds-emerald-material text-slate-950 flex items-center justify-center hover:brightness-110 disabled:opacity-45 cursor-pointer shrink-0"
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                </form>
              )
            ) : (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onOpenAuth}
                  aria-label="Sign in to request a song"
                  title="Sign in to request a song"
                  className="w-8 h-8 rounded-lg border border-emerald-500/30 bg-[#0C1512] text-emerald-300 hover:border-emerald-400 flex items-center justify-center cursor-pointer shrink-0"
                >
                  <Plus className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="flex-1 py-2 rounded-lg border border-emerald-500/30 bg-[#0C1512] text-xs font-semibold text-emerald-200 hover:border-emerald-400 cursor-pointer transition"
                >
                  Sign in with an account to join LIVE Chat
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </aside>
  );
}

