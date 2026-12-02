import React, { useEffect, useRef, useState } from 'react';
import {
  FastForward,
  Pause,
  Play,
  Radio,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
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
  useEffect(() => {
    const audio = audioRef.current;
    if (!playback) {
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
      if (audio.src !== playback.audioUrl) {
        audio.src = playback.audioUrl;
      }
      const seekAndPlay = () => {
        const liveOffset = latestOffsetRef.current;
        if (liveOffset > 0 && Number.isFinite(audio.duration) && liveOffset < audio.duration - 0.5) {
          audio.currentTime = liveOffset;
        }
        if (isPlaying) {
          void audio.play().catch(() => {
            // Browser autoplay policy may wait for user click
          });
        } else {
          audio.pause();
        }
      };

      if (audio.readyState >= 1) {
        seekAndPlay();
      } else {
        audio.onloadedmetadata = seekAndPlay;
      }
    } else if (playback.synthPresetId) {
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
  }, [playback?.audioUrl, playback?.synthPresetId, playback?.isLoading, playback?.mode, playback?.syncState?.currentSlot?.track.id]);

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
        void audio.play().catch(() => {});
      } else {
        audio.pause();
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
        audio.currentTime < audio.duration - 3 &&
        Math.abs(audio.currentTime - expected) > 4.0
      ) {
        audio.currentTime = expected;
      }
    }
  }, [playback?.syncState?.offsetSeconds, isPlaying]);

  // Real-time spectrum visualizer bar drawing
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const bins = new Uint8Array(32);

    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const hasSynth = isPlaying && synthPlayer.getFrequencyData(bins);
      const barCount = 16;
      const gap = 3;
      const barWidth = (canvas.width - gap * (barCount - 1)) / barCount;

      for (let i = 0; i < barCount; i++) {
        let level = 0.14;
        if (isPlaying) {
          if (hasSynth) {
            level = Math.max(0.16, bins[i % bins.length] / 255);
          } else {
            const t = performance.now() / 220;
            level = 0.28 + 0.55 * Math.abs(Math.sin(t + i * 0.65));
          }
        }
        const h = Math.max(4, level * canvas.height);
        ctx.fillStyle = isPlaying ? '#10B981' : '#1F352C';
        ctx.fillRect(i * (barWidth + gap), canvas.height - h, barWidth, h);
      }

      rafId = requestAnimationFrame(draw);
    };

    draw();
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying]);

  if (!playback) {
    return null;
  }

  const isChannelMode = playback.mode === 'channel' && playback.channel;
  const activeTrack = isChannelMode
    ? playback.syncState?.currentSlot?.track
    : playback.track;

  const displayOffset = isChannelMode
    ? playback.syncState?.offsetSeconds ?? 0
    : trackPos;
  const displayDuration = isChannelMode
    ? playback.syncState?.durationSeconds ?? (activeTrack?.durationSeconds || 120)
    : trackDur || (activeTrack?.durationSeconds || 120);

  const progressPct =
    displayDuration > 0 ? Math.min(100, (displayOffset / displayDuration) * 100) : 0;

  return (
    <aside
      aria-label="RDS Live Broadcast Player"
      className="fixed bottom-0 inset-x-0 z-50 border-t border-emerald-500/25 bg-[#070C0A]/96 backdrop-blur-lg"
    >
      <audio
        ref={audioRef}
        onLoadedMetadata={(e) => {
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
          setTrackPos(e.currentTarget.currentTime);
          setTrackDur(e.currentTarget.duration || 0);
        }}
        onEnded={() => {
          onTrackEnded?.();
        }}
      />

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
                <span className="truncate">Tuning broadcast stream...</span>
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
              {isChannelMode && playback.syncState?.skippedAdBeforeCurrent && (
                <span className="hidden lg:inline-flex items-center gap-1 text-xs font-normal text-emerald-300 shrink-0">
                  <FastForward className="w-3 h-3" />
                  Ad Break Skipped
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-400 truncate">
              {isChannelMode && playback.channel ? (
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
                  <span className="hidden sm:inline">24/7 Universal Sync</span>
                </>
              ) : (
                <>
                  <span className="truncate">{activeTrack?.artistOrHost}</span>
                  <span aria-hidden="true">·</span>
                  <span className="hidden sm:inline">Public Catalog Stream</span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Center: Play/Pause, Stop, Live Spectrum & Time */}
        <div className="flex items-center gap-3 sm:gap-4 shrink-0">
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
            onClick={onTogglePlayPause}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            className="w-10 h-10 rounded-lg rds-emerald-material text-slate-950 flex items-center justify-center hover:brightness-110 transition cursor-pointer"
          >
            {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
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
                {playback.syncState.nextSlot.track.title}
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
