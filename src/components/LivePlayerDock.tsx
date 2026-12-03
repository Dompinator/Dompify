import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Pause,
  Play,
  Radio,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  isSilentUnlockUri,
  registerSharedAudioElement,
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
  audioUrl: string | null;
  synthPresetId: string | null;
  revokeOnCleanup: boolean;
  isLoading: boolean;
  playbackError?: string | null;
}

interface LivePlayerDockProps {
  playback: ActivePlayback | null;
  isPlaying: boolean;
  onTogglePlayPause: () => void;
  onStop: () => void;
  onTrackEnded?: () => void;
  onOpenChannelMenu?: (channel: RadioChannel) => void;
  onOpenTrackMenu?: (track: AudioTrack) => void;
  onActualDurationDetected?: (track: AudioTrack, realDurationSec: number) => void;
}

export function LivePlayerDock({
  playback,
  isPlaying,
  onTogglePlayPause,
  onStop,
  onTrackEnded,
  onOpenChannelMenu,
  onOpenTrackMenu,
  onActualDurationDetected,
}: LivePlayerDockProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const latestOffsetRef = useRef<number>(0);
  latestOffsetRef.current =
    playback?.mode === 'channel' && playback.syncState
      ? playback.syncState.offsetSeconds
      : 0;
  const [volume, setVolume] = useState(0.75);
  const [muted, setMuted] = useState(false);
  const [trackPos, setTrackPos] = useState(0);
  const [trackDur, setTrackDur] = useState(0);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);

  const attemptAudioPlay = (audio: HTMLAudioElement) => {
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
  const slotKey = playback?.syncState?.currentSlot
    ? `${playback.syncState.currentSlot.slotIndex}_${playback.syncState.currentSlot.track.id}`
    : '';

  useEffect(() => {
    const audio = audioRef.current;
    if (!playback) {
      setAutoplayBlocked(false);
      setAudioError(null);
      setTrackPos(0);
      setTrackDur(0);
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
        if (
          playback.mode === 'channel' &&
          liveOffset > 0 &&
          Number.isFinite(audio.duration) &&
          liveOffset < audio.duration - 0.5
        ) {
          audio.currentTime = liveOffset;
        } else if (playback.mode === 'channel' && audio.ended) {
          audio.currentTime = liveOffset;
        }
        if (isPlaying) {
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
      if (isPlaying) {
        synthPlayer.start(playback.synthPresetId, desiredOffset);
      } else {
        synthPlayer.stop();
      }
    }
  }, [playback?.audioUrl, playback?.synthPresetId, playback?.isLoading, playback?.mode, slotKey]);

  // Play / Pause toggle reaction (resumes at exact live universal sync position)
  useEffect(() => {
    if (!playback || playback.isLoading) return;
    const audio = audioRef.current;
    if (playback.audioUrl && audio) {
      if (isPlaying) {
        const liveOffset = latestOffsetRef.current;
        if (
          playback.mode === 'channel' &&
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
      }
    } else if (playback.synthPresetId) {
      if (isPlaying) {
        synthPlayer.start(playback.synthPresetId, latestOffsetRef.current);
      } else {
        synthPlayer.stop();
      }
    }
  }, [isPlaying]);

  // Keep native <audio> drift synced in 24/7 Universal Sync mode without cutting off ends
  useEffect(() => {
    if (
      playback?.mode === 'channel' &&
      playback.syncState &&
      playback.audioUrl &&
      audioRef.current &&
      isPlaying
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
  }, [playback?.syncState?.offsetSeconds, isPlaying, autoplayBlocked]);

  // Real-time spectrum visualizer bar drawing
  const activelyHearing = isPlaying && !autoplayBlocked && !playback?.isLoading;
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
  const currentSlotKind = isChannelMode ? playback?.syncState?.currentSlot?.kind : undefined;
  const activeTrack = playback
    ? isChannelMode
      ? playback.syncState?.currentSlot?.track
      : playback.track
    : undefined;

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
        setTrackPos(e.currentTarget.currentTime);
        setTrackDur(e.currentTarget.duration || 0);
      }}
      onError={(e) => {
        if (isSilentUnlockUri(e.currentTarget.getAttribute('src'))) return;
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

  const displayOffset = isChannelMode
    ? playback.syncState?.offsetSeconds ?? 0
    : trackPos;
  const displayDuration = isChannelMode
    ? playback.syncState?.durationSeconds ?? (activeTrack?.durationSeconds || 120)
    : trackDur || (activeTrack?.durationSeconds || 120);

  const progressPct =
    displayDuration > 0 ? Math.min(100, (displayOffset / displayDuration) * 100) : 0;

  const visibleError = playback.playbackError || audioError;

  const handlePrimaryPlayClick = () => {
    unlockAudioOnGesture();
    if (autoplayBlocked && audioRef.current && playback.audioUrl) {
      const liveOffset = latestOffsetRef.current;
      if (
        playback.mode === 'channel' &&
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
          className="h-full bg-emerald-400 transition-[width] duration-300"
          style={{ width: `${progressPct}%` }}
        />
      </div>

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
                <span className="truncate">Loading synced broadcast audio...</span>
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
                    {playback.syncState?.isEmpty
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

        {/* Center: Play/Pause, Tap-to-Start if Chrome blocked autoplay, Stop, Live Spectrum & Time */}
        <div className="flex items-center gap-2.5 sm:gap-4 shrink-0">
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
            onClick={onStop}
            aria-label="Stop broadcast"
            className="w-10 h-10 rounded-lg border border-emerald-500/25 bg-[#0D1512] text-slate-300 hover:text-white hover:border-emerald-400/50 flex items-center justify-center transition cursor-pointer"
          >
            <Square className="w-4 h-4" />
          </button>
        </div>

        {/* Right: Next Up + Volume */}
        <div className="hidden lg:flex items-center gap-4 min-w-[210px] justify-end">
          {isChannelMode && playback.syncState?.nextSlot && (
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
