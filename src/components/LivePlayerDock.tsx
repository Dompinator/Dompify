import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  FastForward,
  Pause,
  Play,
  Radio,
  Rewind,
  SkipForward,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  isSilentUnlockUri,
  registerSharedAudioElement,
  resumeSharedAudioContext,
  unlockAudioOnGesture,
} from '../lib/audioUnlock';
import { formatDuration } from '../lib/cooldowns';
import { synthPlayer } from '../lib/synthEngine';
import type { AudioTrack, RadioChannel, UniversalSyncState } from '../types/rds';
import { ChannelShieldCover, SongCoverArt } from './HexShieldArt';

export interface ActivePlayback {
  mode: 'channel' | 'track';
  channel?: RadioChannel;
  track?: AudioTrack;
  syncState?: UniversalSyncState;
  isPlayingIntro?: boolean;
  isPlayingRequest?: boolean;
  requestByUsername?: string;
  audioUrl: string | null;
  synthPresetId: string | null;
  revokeOnCleanup: boolean;
  isLoading: boolean;
  playbackError?: string | null;
  initialSeekSeconds?: number;
}

interface LivePlayerDockProps {
  playback: ActivePlayback | null;
  isPlaying: boolean;
  isLiveMicPaused?: boolean;
  onTogglePlayPause: () => void;
  onStop: () => void;
  onSkipIntro?: () => void;
  onTrackEnded?: () => void;
  onOpenChannelMenu?: (channel: RadioChannel) => void;
  onOpenTrackMenu?: (track: AudioTrack) => void;
  onActualDurationDetected?: (track: AudioTrack, realDurationSec: number) => void;
  onProgressTick?: (track: AudioTrack, positionSeconds: number, durationSeconds: number) => void;
  onProgressPauseOrStop?: (
    track: AudioTrack,
    positionSeconds: number,
    durationSeconds: number
  ) => void;
}

export function LivePlayerDock({
  playback,
  isPlaying,
  isLiveMicPaused = false,
  onTogglePlayPause,
  onStop,
  onSkipIntro,
  onTrackEnded,
  onOpenChannelMenu,
  onOpenTrackMenu,
  onActualDurationDetected,
  onProgressTick,
  onProgressPauseOrStop,
}: LivePlayerDockProps) {
  const effectivePlaying = isPlaying && !isLiveMicPaused;
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const initialSeekAppliedKeyRef = useRef<string | null>(null);
  const lastProgressEmitRef = useRef<{ trackId: string; pos: number; atMs: number } | null>(null);
  const latestTrackPosRef = useRef<{ track: AudioTrack | null; pos: number; dur: number }>({
    track: null,
    pos: 0,
    dur: 0,
  });
  const latestOffsetRef = useRef<number>(0);
  latestOffsetRef.current =
    playback?.mode === 'channel' &&
    !playback.isPlayingIntro &&
    !playback.isPlayingRequest &&
    playback.syncState
      ? playback.syncState.offsetSeconds
      : 0;
  const [volume, setVolume] = useState(0.75);
  const [muted, setMuted] = useState(false);
  const [trackPos, setTrackPos] = useState(0);
  const [trackDur, setTrackDur] = useState(0);
  const [scrubbingPos, setScrubbingPos] = useState<number | null>(null);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);

  const attemptAudioPlay = (audio: HTMLAudioElement) => {
    resumeSharedAudioContext();
    void audio
      .play()
      .then(() => {
        setAutoplayBlocked(false);
        setAudioError(null);
      })
      .catch((err: unknown) => {
        const name = err instanceof Error ? err.name : '';
        if (name === 'NotAllowedError') {
          setAutoplayBlocked(true);
        } else if (name !== 'AbortError') {
          setAudioError('Could not play stream. Click Play to retry.');
        }
      });
  };

  // Sync volume across native <audio> and Web Audio synth engine
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = volume;
      audioRef.current.muted = muted;
    }
    synthPlayer.setVolume(volume, muted);
  }, [volume, muted]);

  // Reset timeline scrubber when active track/episode switches
  useEffect(() => {
    const startAt =
      playback?.mode === 'track' &&
      playback.track &&
      typeof playback.initialSeekSeconds === 'number' &&
      playback.initialSeekSeconds > 0
        ? playback.initialSeekSeconds
        : 0;
    setTrackPos(startAt);
    setScrubbingPos(null);
    initialSeekAppliedKeyRef.current = null;
    lastProgressEmitRef.current = null;
  }, [
    playback?.track?.id,
    playback?.isPlayingIntro,
    playback?.isPlayingRequest,
    playback?.channel?.id,
    playback?.initialSeekSeconds,
  ]);

  // Advance timer for procedural synth tracks/episodes OR synth song requests when playing
  useEffect(() => {
    if (
      !effectivePlaying ||
      !playback ||
      (playback.mode !== 'track' && !playback.isPlayingRequest) ||
      playback.audioUrl ||
      !playback.synthPresetId ||
      playback.isLoading
    ) {
      return;
    }
    const maxDur = playback.track?.durationSeconds || 120;
    const id = window.setInterval(() => {
      setTrackPos((prev) => {
        const next = prev + 0.5;
        if (next >= maxDur) {
          onTrackEnded?.();
          return 0;
        }
        if (
          playback.mode === 'track' &&
          playback.track &&
          playback.track.channelId !== 'ads' &&
          onProgressTick
        ) {
          const now = Date.now();
          const prevEmit = lastProgressEmitRef.current;
          if (!prevEmit || prevEmit.trackId !== playback.track.id || now - prevEmit.atMs >= 5000) {
            lastProgressEmitRef.current = { trackId: playback.track.id, pos: next, atMs: now };
            onProgressTick(playback.track, next, maxDur);
          }
        }
        return next;
      });
    }, 500);
    return () => window.clearInterval(id);
  }, [
    effectivePlaying,
    playback?.mode,
    playback?.isPlayingRequest,
    playback?.audioUrl,
    playback?.synthPresetId,
    playback?.isLoading,
    playback?.track?.id,
  ]);

  // Revoke previous blob URL only when audioUrl actually changes or unmounts
  useEffect(() => {
    const urlToRevoke = playback?.revokeOnCleanup && playback.audioUrl ? playback.audioUrl : null;
    return () => {
      if (urlToRevoke) {
        URL.revokeObjectURL(urlToRevoke);
      }
    };
  }, [playback?.audioUrl, playback?.revokeOnCleanup]);

  // Handle switching audio source (URL vs procedural synth)
  const slotKey = playback?.isPlayingIntro
    ? `intro_${playback.channel?.id}_${playback.channel?.introId}`
    : playback?.isPlayingRequest
    ? `req_${playback.channel?.id}_${playback.track?.id}`
    : playback?.syncState?.currentSlot
    ? `${playback.syncState.currentSlot.slotIndex}_${playback.syncState.currentSlot.track.id}`
    : '';

  useEffect(() => {
    const audio = audioRef.current;
    if (!playback) {
      setAutoplayBlocked(false);
      setAudioError(null);
      setTrackPos(0);
      setTrackDur(0);
      setScrubbingPos(null);
      if (audio) {
        audio.pause();
        audio.removeAttribute('src');
      }
      synthPlayer.stop();
      return;
    }

    if (playback.isLoading) {
      return;
    }

    const desiredOffset = latestOffsetRef.current;

    if (playback.audioUrl && audio) {
      synthPlayer.stop();
      setAudioError(null);

      const sourceChanged = audio.getAttribute('src') !== playback.audioUrl;
      if (sourceChanged) {
        audio.src = playback.audioUrl;
        audio.load();
      }

      const seekAndPlay = () => {
        const liveOffset = latestOffsetRef.current;
        const seekKey = `${playback.track?.id || ''}_${playback.initialSeekSeconds || 0}`;
        if (
          playback.mode === 'channel' &&
          !playback.isPlayingIntro &&
          !playback.isPlayingRequest &&
          liveOffset > 0 &&
          Number.isFinite(audio.duration) &&
          liveOffset < audio.duration - 0.5
        ) {
          audio.currentTime = liveOffset;
        } else if (
          playback.mode === 'channel' &&
          !playback.isPlayingIntro &&
          !playback.isPlayingRequest &&
          audio.ended
        ) {
          audio.currentTime = liveOffset;
        } else if (
          playback.mode === 'track' &&
          playback.track &&
          typeof playback.initialSeekSeconds === 'number' &&
          playback.initialSeekSeconds > 0 &&
          initialSeekAppliedKeyRef.current !== seekKey &&
          Number.isFinite(audio.duration) &&
          playback.initialSeekSeconds < audio.duration - 1
        ) {
          initialSeekAppliedKeyRef.current = seekKey;
          audio.currentTime = playback.initialSeekSeconds;
          setTrackPos(playback.initialSeekSeconds);
        }
        if (effectivePlaying) {
          attemptAudioPlay(audio);
        } else {
          audio.pause();
        }
      };

      if (!sourceChanged && audio.readyState >= 1) {
        seekAndPlay();
        return;
      }

      audio.addEventListener('loadedmetadata', seekAndPlay, { once: true });
      return () => {
        audio.removeEventListener('loadedmetadata', seekAndPlay);
      };
    } else if (playback.synthPresetId) {
      setAutoplayBlocked(false);
      setAudioError(null);
      if (audio) {
        audio.pause();
        audio.removeAttribute('src');
      }
      const synthStart =
        playback.mode === 'track' &&
        typeof playback.initialSeekSeconds === 'number' &&
        playback.initialSeekSeconds > 0
          ? playback.initialSeekSeconds
          : desiredOffset;
      if (effectivePlaying) {
        synthPlayer.start(playback.synthPresetId, synthStart);
      } else {
        synthPlayer.stop();
      }
    }
  }, [
    playback?.audioUrl,
    playback?.synthPresetId,
    playback?.isLoading,
    playback?.mode,
    playback?.isPlayingIntro,
    playback?.isPlayingRequest,
    slotKey,
  ]);

  // Play / Pause / LIVE-Mic reaction (resumes at exact live universal sync position for channels)
  useEffect(() => {
    if (!playback || playback.isLoading) return;
    const audio = audioRef.current;
    if (playback.audioUrl && audio) {
      if (effectivePlaying) {
        const liveOffset = latestOffsetRef.current;
        if (
          playback.mode === 'channel' &&
          !playback.isPlayingIntro &&
          !playback.isPlayingRequest &&
          Number.isFinite(audio.duration) &&
          liveOffset < audio.duration - 0.5
        ) {
          audio.currentTime = liveOffset;
        }
        if (audio.readyState >= 1) {
          attemptAudioPlay(audio);
        }
      } else {
        audio.pause();
        setAutoplayBlocked(false);
        if (
          playback.mode === 'track' &&
          playback.track &&
          playback.track.channelId !== 'ads' &&
          onProgressPauseOrStop &&
          Number.isFinite(audio.duration) &&
          audio.duration > 0
        ) {
          onProgressPauseOrStop(playback.track, audio.currentTime, audio.duration);
        }
      }
    } else if (playback.synthPresetId) {
      if (effectivePlaying) {
        synthPlayer.start(
          playback.synthPresetId,
          playback.mode === 'track' || playback.isPlayingRequest ? trackPos : latestOffsetRef.current
        );
      } else {
        synthPlayer.stop();
      }
    }
  }, [effectivePlaying]);

  // Keep native <audio> drift synced in 24/7 Universal Sync mode without interrupting Radio Intros, Requests, or LIVE Mic
  useEffect(() => {
    if (
      playback?.mode === 'channel' &&
      !playback.isPlayingIntro &&
      !playback.isPlayingRequest &&
      playback.syncState &&
      playback.audioUrl &&
      audioRef.current &&
      effectivePlaying
    ) {
      const audio = audioRef.current;
      const expected = playback.syncState.offsetSeconds;
      if (
        Number.isFinite(audio.duration) &&
        expected < audio.duration - 3 &&
        ((audio.currentTime < audio.duration - 3 &&
          Math.abs(audio.currentTime - expected) > 4.0) ||
          (audio.ended && expected < audio.duration - 1))
      ) {
        audio.currentTime = expected;
        if (audio.paused && !autoplayBlocked) {
          attemptAudioPlay(audio);
        }
      }
    }
  }, [
    playback?.syncState?.offsetSeconds,
    playback?.isPlayingIntro,
    playback?.isPlayingRequest,
    effectivePlaying,
    autoplayBlocked,
  ]);

  // Real-time spectrum visualizer bar drawing
  const activelyHearing = effectivePlaying && !autoplayBlocked && !playback?.isLoading;
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const bins = new Uint8Array(32);

    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const hasSynth = activelyHearing && synthPlayer.getFrequencyData(bins);
      const barCount = 16;
      const gap = 3;
      const barWidth = (canvas.width - gap * (barCount - 1)) / barCount;

      for (let i = 0; i < barCount; i++) {
        let level = 0.14;
        if (activelyHearing) {
          if (hasSynth) {
            level = Math.max(0.16, bins[i % bins.length] / 255);
          } else {
            const t = performance.now() / 220;
            level = 0.28 + 0.55 * Math.abs(Math.sin(t + i * 0.65));
          }
        }
        const h = Math.max(4, level * canvas.height);
        ctx.fillStyle = activelyHearing ? '#10B981' : '#1F352C';
        ctx.fillRect(i * (barWidth + gap), canvas.height - h, barWidth, h);
      }

      rafId = requestAnimationFrame(draw);
    };

    draw();
    return () => cancelAnimationFrame(rafId);
  }, [activelyHearing]);

  const isChannelMode = Boolean(playback && playback.mode === 'channel' && playback.channel);
  const isPlayingIntro = Boolean(isChannelMode && playback?.isPlayingIntro);
  const isPlayingRequest = Boolean(isChannelMode && !isPlayingIntro && playback?.isPlayingRequest);
  const currentSlotKind =
    isChannelMode && !isPlayingIntro && !isPlayingRequest
      ? playback?.syncState?.currentSlot?.kind
      : undefined;
  const activeTrack = playback
    ? isPlayingRequest
      ? playback.track
      : isChannelMode
      ? playback.syncState?.currentSlot?.track
      : playback.track
    : undefined;
  const isPodcastMode = Boolean(!isChannelMode && activeTrack?.channelId === 'podcast');
  const isSeekableMode = Boolean(
    !isChannelMode && activeTrack && activeTrack.channelId !== 'ads'
  );
  latestTrackPosRef.current = {
    track: isSeekableMode && activeTrack ? activeTrack : null,
    pos: trackPos,
    dur: trackDur || activeTrack?.durationSeconds || 0,
  };

  // Always mount the shared <audio> element so Chrome gesture unlock works synchronously on first click
  const sharedAudioElement = (
    <audio
      ref={(el) => {
        audioRef.current = el;
        registerSharedAudioElement(el);
      }}
      preload="auto"
      playsInline
      onLoadedMetadata={(e) => {
        if (isSilentUnlockUri(e.currentTarget.getAttribute('src'))) return;
        const realDur = e.currentTarget.duration;
        setTrackDur(Number.isFinite(realDur) ? realDur : 0);
        if (
          !isPlayingIntro &&
          activeTrack &&
          onActualDurationDetected &&
          Number.isFinite(realDur) &&
          realDur > 0 &&
          Math.ceil(realDur) > Math.ceil(activeTrack.durationSeconds || 0)
        ) {
          onActualDurationDetected(activeTrack, Math.ceil(realDur));
        }
      }}
      onTimeUpdate={(e) => {
        if (isSilentUnlockUri(e.currentTarget.getAttribute('src'))) return;
        const curTime = e.currentTarget.currentTime;
        const dur = e.currentTarget.duration || 0;
        if (scrubbingPos === null) {
          setTrackPos(curTime);
        }
        setTrackDur(dur);
        if (
          playback?.mode === 'track' &&
          playback.track &&
          playback.track.channelId !== 'ads' &&
          onProgressTick &&
          Number.isFinite(dur) &&
          dur > 0
        ) {
          const now = Date.now();
          const prevEmit = lastProgressEmitRef.current;
          if (!prevEmit || prevEmit.trackId !== playback.track.id || now - prevEmit.atMs >= 5000) {
            lastProgressEmitRef.current = { trackId: playback.track.id, pos: curTime, atMs: now };
            onProgressTick(playback.track, curTime, dur);
          }
        }
      }}
      onError={(e) => {
        if (isSilentUnlockUri(e.currentTarget.getAttribute('src'))) return;
        if (playback?.isPlayingIntro && onSkipIntro) {
          onSkipIntro();
          return;
        }
        if (playback?.audioUrl) {
          setAudioError('Audio decoder error for this track.');
        }
      }}
      onEnded={(e) => {
        if (isSilentUnlockUri(e.currentTarget.getAttribute('src'))) return;
        onTrackEnded?.();
      }}
    />
  );

  if (!playback) {
    return sharedAudioElement;
  }

  const displayOffset =
    isPlayingIntro || isPlayingRequest
      ? trackPos
      : isChannelMode
      ? playback.syncState?.offsetSeconds ?? 0
      : scrubbingPos !== null
      ? scrubbingPos
      : trackPos;
  const displayDuration = isPlayingIntro
    ? trackDur || (playback.channel?.introDurationSeconds || 15)
    : isPlayingRequest
    ? trackDur || (activeTrack?.durationSeconds || 120)
    : isChannelMode
    ? playback.syncState?.durationSeconds ?? (activeTrack?.durationSeconds || 120)
    : trackDur || (activeTrack?.durationSeconds || 120);

  const safeMaxDuration = Math.max(1, displayDuration);
  const progressPct =
    displayDuration > 0 ? Math.min(100, (displayOffset / displayDuration) * 100) : 0;

  const visibleError = playback.playbackError || audioError;

  const seekTrackTo = (nextSeconds: number) => {
    if (!isSeekableMode || playback.isLoading) return;
    const clamped = Math.max(0, Math.min(safeMaxDuration, nextSeconds));
    setTrackPos(clamped);
    if (playback.audioUrl && audioRef.current) {
      audioRef.current.currentTime = clamped;
    } else if (playback.synthPresetId && isPlaying) {
      synthPlayer.start(playback.synthPresetId, clamped);
    }
    if (activeTrack && onProgressTick && safeMaxDuration > 0) {
      lastProgressEmitRef.current = { trackId: activeTrack.id, pos: clamped, atMs: Date.now() };
      onProgressTick(activeTrack, clamped, safeMaxDuration);
    }
  };

  const handlePrimaryPlayClick = () => {
    unlockAudioOnGesture();
    if (autoplayBlocked && audioRef.current && playback.audioUrl) {
      const liveOffset = latestOffsetRef.current;
      if (
        playback.mode === 'channel' &&
        !playback.isPlayingIntro &&
        !playback.isPlayingRequest &&
        Number.isFinite(audioRef.current.duration) &&
        liveOffset < audioRef.current.duration - 0.5
      ) {
        audioRef.current.currentTime = liveOffset;
      }
      attemptAudioPlay(audioRef.current);
      if (!isPlaying) onTogglePlayPause();
      return;
    }
    onTogglePlayPause();
  };

  return (
    <aside
      aria-label="Dompify Live Broadcast Player"
      className="fixed bottom-0 inset-x-0 z-50 border-t border-emerald-500/25 bg-[#070C0A]/96 backdrop-blur-lg"
    >
      {sharedAudioElement}

      {/* Slim top sync progress bar */}
      <div className="h-1 w-full bg-emerald-950/80">
        <div
          className="h-full bg-emerald-400 transition-[width] duration-150"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* Interactive Timeline Scrubber for Songs & Podcast Episodes */}
      {isSeekableMode && !playback.isLoading && (
        <div className="border-b border-emerald-500/15 bg-[#09120F]/90 px-4 sm:px-6 py-1.5">
          <div className="max-w-[1280px] mx-auto flex items-center gap-2.5 sm:gap-3">
            {isPodcastMode && (
              <button
                type="button"
                onClick={() => seekTrackTo(displayOffset - 15)}
                title="Rewind 15 seconds"
                aria-label="Rewind 15 seconds"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#0E1915] border border-emerald-500/25 text-[11px] font-mono text-emerald-200 hover:border-emerald-400 cursor-pointer shrink-0"
              >
                <Rewind className="w-3 h-3" />
                -15s
              </button>
            )}

            <span className="text-[11px] font-mono tabular-nums text-emerald-300 w-10 text-right shrink-0">
              {formatDuration(displayOffset)}
            </span>

            <input
              type="range"
              min={0}
              max={safeMaxDuration}
              step={0.5}
              value={Math.min(displayOffset, safeMaxDuration)}
              aria-label={isPodcastMode ? 'Podcast episode timeline' : 'Song timeline'}
              onChange={(e) => {
                const val = Number(e.target.value);
                setScrubbingPos(val);
              }}
              onMouseUp={(e) => {
                const val = Number(e.currentTarget.value);
                setScrubbingPos(null);
                seekTrackTo(val);
              }}
              onTouchEnd={(e) => {
                const val = Number(e.currentTarget.value);
                setScrubbingPos(null);
                seekTrackTo(val);
              }}
              onKeyUp={(e) => {
                const val = Number(e.currentTarget.value);
                setScrubbingPos(null);
                seekTrackTo(val);
              }}
              className="flex-1 h-1.5 accent-emerald-400 cursor-pointer"
            />

            <span className="text-[11px] font-mono tabular-nums text-slate-400 w-10 shrink-0">
              {formatDuration(displayDuration)}
            </span>

            {isPodcastMode && (
              <button
                type="button"
                onClick={() => seekTrackTo(displayOffset + 15)}
                title="Forward 15 seconds"
                aria-label="Forward 15 seconds"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#0E1915] border border-emerald-500/25 text-[11px] font-mono text-emerald-200 hover:border-emerald-400 cursor-pointer shrink-0"
              >
                +15s
                <FastForward className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      )}

      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-2.5 flex items-center justify-between gap-4">
        {/* Left: Active Channel / Track Info */}
        <div className="flex items-center gap-3 min-w-0 flex-1">
          {isChannelMode && playback.channel ? (
            <ChannelShieldCover
              coverType={playback.channel.coverType}
              coverImageURL={playback.channel.coverImageURL}
              alt={playback.channel.name}
              className="w-11 h-11 rounded-md hidden sm:block"
            />
          ) : activeTrack ? (
            <SongCoverArt
              coverImageURL={activeTrack.coverImageURL}
              alt={activeTrack.title}
              className="w-11 h-11 rounded-md hidden sm:flex"
              iconClassName="w-5 h-5"
            />
          ) : (
            <div className="w-11 h-11 rounded-md bg-emerald-950/70 border border-emerald-500/25 hidden sm:flex items-center justify-center text-emerald-400 shrink-0">
              <Radio className="w-5 h-5" />
            </div>
          )}

          <div className="min-w-0">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-100 truncate">
              {playback.isLoading ? (
                <span className="truncate">
                  {isPlayingIntro
                    ? `Loading ${playback.channel?.name || 'Radio'} Intro...`
                    : 'Loading synced broadcast audio...'}
                </span>
              ) : isPlayingIntro && playback.channel ? (
                <span className="inline-flex items-center gap-1.5 text-emerald-300 truncate">
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">
                    Radio Intro · {playback.channel.introTitle || playback.channel.name}
                  </span>
                </span>
              ) : currentSlotKind === 'talk' ? (
                <span className="truncate">Talk Break</span>
              ) : currentSlotKind === 'ad' && activeTrack ? (
                <span className="truncate">Ad: {activeTrack.title}</span>
              ) : !isChannelMode && activeTrack?.channelId === 'ads' ? (
                <span className="truncate">Ad: {activeTrack.title}</span>
              ) : activeTrack && onOpenTrackMenu ? (
                <button
                  type="button"
                  onClick={() => onOpenTrackMenu(activeTrack)}
                  title="Open details & edit"
                  className="truncate text-left hover:text-emerald-300 hover:underline transition cursor-pointer"
                >
                  {activeTrack.title}
                </button>
              ) : isChannelMode && playback.channel && onOpenChannelMenu ? (
                <button
                  type="button"
                  onClick={() => onOpenChannelMenu(playback.channel!)}
                  title="Open radio channel menu"
                  className="truncate text-left hover:text-emerald-300 hover:underline transition cursor-pointer"
                >
                  {playback.channel.name}
                </button>
              ) : (
                <span className="truncate">
                  {activeTrack?.title || playback.channel?.name || 'No Tracks Scheduled'}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-400 truncate">
              {visibleError ? (
                <span className="inline-flex items-center gap-1 text-amber-300 truncate">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{visibleError}</span>
                </span>
              ) : isChannelMode && playback.channel ? (
                <>
                  {onOpenChannelMenu ? (
                    <button
                      type="button"
                      onClick={() => onOpenChannelMenu(playback.channel!)}
                      title="Open radio channel menu"
                      className="text-emerald-300 hover:text-emerald-200 hover:underline font-medium truncate cursor-pointer"
                    >
                      {playback.channel.name}
                    </button>
                  ) : (
                    <span className="text-emerald-300 font-medium truncate">
                      {playback.channel.name}
                    </span>
                  )}
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{playback.channel.frequency}</span>
                  <span aria-hidden="true" className="hidden sm:inline">·</span>
                  <span className="hidden sm:inline font-mono tabular-nums">
                    {isLiveMicPaused
                      ? 'LIVE Mic On Air · Track Paused'
                      : isPlayingIntro
                      ? 'Joining 24/7 live broadcast next...'
                      : isPlayingRequest
                      ? `Song Request · by @${playback.requestByUsername || 'Listener'}`
                      : playback.syncState?.isEmpty
                      ? 'Waiting for active songs or talk parts'
                      : currentSlotKind === 'talk'
                      ? `${formatDuration(playback.syncState?.remainingSeconds ?? 0)} left`
                      : currentSlotKind === 'ad'
                      ? `Ad Break · ${formatDuration(playback.syncState?.remainingSeconds ?? 0)} left`
                      : '24/7 Universal Sync'}
                  </span>
                </>
              ) : (
                <>
                  <span className="truncate">{activeTrack?.artistOrHost}</span>
                  <span aria-hidden="true">·</span>
                  <span className="hidden sm:inline">
                    {activeTrack?.channelId === 'ads'
                      ? 'Dompify AD Preview'
                      : activeTrack?.channelId === 'podcast'
                      ? 'Dompify Podcast Episode'
                      : 'Public Catalog Stream'}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Center: Play/Pause, Skip Intro, Tap-to-Start if Chrome blocked autoplay, Stop, Live Spectrum & Time */}
        <div className="flex items-center gap-2.5 sm:gap-4 shrink-0">
          {isPlayingIntro && onSkipIntro && (
            <button
              type="button"
              onClick={onSkipIntro}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-500/35 bg-[#0D1512] text-emerald-200 hover:border-emerald-400 text-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              <SkipForward className="w-3.5 h-3.5" />
              Skip Intro
            </button>
          )}

          {autoplayBlocked && (
            <button
              type="button"
              onClick={handlePrimaryPlayClick}
              className="px-3 py-1.5 rounded-lg rds-emerald-material text-slate-950 font-semibold text-xs whitespace-nowrap hover:brightness-110 transition cursor-pointer"
            >
              Tap to Start Audio
            </button>
          )}

          <canvas
            ref={canvasRef}
            width={108}
            height={26}
            className="hidden md:block"
            aria-hidden="true"
          />

          <div className="hidden sm:block text-xs font-mono tabular-nums text-slate-300">
            {formatDuration(displayOffset)} / {formatDuration(displayDuration)}
          </div>

          <button
            type="button"
            onClick={handlePrimaryPlayClick}
            aria-label={isPlaying && !autoplayBlocked ? 'Pause' : 'Play'}
            className="w-10 h-10 rounded-lg rds-emerald-material text-slate-950 flex items-center justify-center hover:brightness-110 transition cursor-pointer"
          >
            {isPlaying && !autoplayBlocked ? (
              <Pause className="w-4 h-4" />
            ) : (
              <Play className="w-4 h-4 ml-0.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              if (
                latestTrackPosRef.current.track &&
                latestTrackPosRef.current.dur > 0 &&
                onProgressPauseOrStop
              ) {
                onProgressPauseOrStop(
                  latestTrackPosRef.current.track,
                  latestTrackPosRef.current.pos,
                  latestTrackPosRef.current.dur
                );
              }
              onStop();
            }}
            aria-label="Stop broadcast"
            className="w-10 h-10 rounded-lg border border-emerald-500/25 bg-[#0D1512] text-slate-300 hover:text-white hover:border-emerald-400/50 flex items-center justify-center transition cursor-pointer"
          >
            <Square className="w-4 h-4" />
          </button>
        </div>

        {/* Right: Next Up + Volume */}
        <div className="hidden lg:flex items-center gap-4 min-w-[210px] justify-end">
          {isChannelMode && playback.syncState?.nextSlot && !isPlayingIntro && (
            <div className="text-right max-w-[140px]">
              <div className="text-[11px] text-slate-400">Next Up</div>
              <div className="text-xs text-slate-200 truncate">
                {playback.syncState.nextSlot.kind === 'talk'
                  ? 'Talk Break'
                  : playback.syncState.nextSlot.kind === 'ad'
                  ? `Ad: ${playback.syncState.nextSlot.track.title}`
                  : playback.syncState.nextSlot.track.title}
              </div>
            </div>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              aria-label={muted ? 'Unmute' : 'Mute'}
              className="text-slate-300 hover:text-emerald-300 transition cursor-pointer"
            >
              {muted || volume === 0 ? (
                <VolumeX className="w-4 h-4" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={muted ? 0 : volume}
              onChange={(e) => {
                setVolume(Number(e.target.value));
                if (muted) setMuted(false);
              }}
              aria-label="Volume"
              className="w-20 accent-emerald-400 cursor-pointer"
            />
          </div>
        </div>
      </div>
    </aside>
  );
}
