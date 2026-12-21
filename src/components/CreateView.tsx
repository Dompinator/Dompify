import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  Loader2,
  Music2,
  Pause,
  Pencil,
  Play,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { AiGeneratedSong, AudioTrack, UserProfile } from '../types/rds';
import {
  MUSIC_ENGINES,
  QUALITY_MODE_PRESETS,
  STYLE_PRESETS,
  VOCAL_LANGUAGE_OPTIONS,
  generateMusicWithAi,
  getEngineOption,
  loadSavedHfToken,
  saveHfToken,
  type MusicEngineId,
  type MusicQualityMode,
} from '../lib/hfMusicGen';
import { resolveAiSongAudioBlob } from '../services/rdsService';

type SongsFilter = 'all' | 'kept' | 'expiring';

interface CreateViewProps {
  currentUser: UserProfile | null;
  aiSongs: AiGeneratedSong[];
  nowMs: number;
  onRequireAuth: () => void;
  onSaveGeneratedSong: (input: {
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
  }) => Promise<AiGeneratedSong>;
  onToggleKeep: (song: AiGeneratedSong, keep: boolean) => Promise<void>;
  onRenameSong: (song: AiGeneratedSong, newTitle: string) => Promise<void>;
  onDeleteSong: (song: AiGeneratedSong) => Promise<void>;
  onPublishSong: (song: AiGeneratedSong) => Promise<AudioTrack>;
  onOpenPublishedSong?: (trackId: string) => void;
  onNotify: (msg: string) => void;
}

function formatDuration(sec: number): string {
  const safe = Math.max(0, Math.round(sec || 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

function formatExpiryCountdown(expiresAtMs: number, nowMs: number): string {
  const diff = expiresAtMs - nowMs;
  if (diff <= 0) return 'Expiring soon';
  const totalMin = Math.floor(diff / 60_000);
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (hours > 0) return `Deletes in ${hours}h ${mins}m`;
  if (mins > 0) return `Deletes in ${mins}m`;
  return 'Deletes in <1m';
}

function formatRelativeTime(createdAtMs: number, nowMs: number): string {
  const diffSec = Math.max(0, Math.floor((nowMs - createdAtMs) / 1000));
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

export const CreateView: React.FC<CreateViewProps> = ({
  currentUser,
  aiSongs,
  nowMs,
  onRequireAuth,
  onSaveGeneratedSong,
  onToggleKeep,
  onRenameSong,
  onDeleteSong,
  onPublishSong,
  onOpenPublishedSong,
  onNotify,
}) => {
  // Generator form state
  const [title, setTitle] = useState('');
  const [prompt, setPrompt] = useState(STYLE_PRESETS[0].prompt);
  const [lyrics, setLyrics] = useState('');
  const [vocalLanguage, setVocalLanguage] = useState('sv');
  const [instrumental, setInstrumental] = useState(false);
  const [engineId, setEngineId] = useState<MusicEngineId>('acestep-xl-sft');
  const [qualityMode, setQualityMode] = useState<MusicQualityMode>('balanced');
  const [durationSeconds, setDurationSeconds] = useState(120);
  const [bpm, setBpm] = useState<number>(0);
  const [seed, setSeed] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [hfToken, setHfToken] = useState(() => loadSavedHfToken());

  const activeEngine = useMemo(() => getEngineOption(engineId), [engineId]);

  // Generation status
  const [generating, setGenerating] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [progressPct, setProgressPct] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Right-side songs list state
  const [filter, setFilter] = useState<SongsFilter>('all');
  const [expandedSongId, setExpandedSongId] = useState<string | null>(null);
  const [busySongId, setBusySongId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Inline audio player state for generated songs
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const [playingSongId, setPlayingSongId] = useState<string | null>(null);
  const [loadingPlayId, setLoadingPlayId] = useState<string | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [audioCurrentSec, setAudioCurrentSec] = useState(0);
  const [audioDurationSec, setAudioDurationSec] = useState(0);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = '';
      }
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
    };
  }, []);

  const keptCount = useMemo(() => aiSongs.filter((s) => s.isKept).length, [aiSongs]);
  const expiringCount = useMemo(() => aiSongs.filter((s) => !s.isKept).length, [aiSongs]);

  const filteredSongs = useMemo(() => {
    if (filter === 'kept') return aiSongs.filter((s) => s.isKept);
    if (filter === 'expiring') return aiSongs.filter((s) => !s.isKept);
    return aiSongs;
  }, [aiSongs, filter]);

  const handleInsertTag = (tag: string) => {
    setLyrics((prev) => {
      const trimmed = prev.trimEnd();
      if (!trimmed) return `${tag}\n`;
      return `${trimmed}\n\n${tag}\n`;
    });
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    if (!prompt.trim()) {
      setErrorMessage('Add a style prompt (genre, mood, instruments) first.');
      return;
    }
    if (!instrumental && !lyrics.trim()) {
      setErrorMessage('Write some lyrics (or turn on Instrumental mode).');
      return;
    }

    setErrorMessage(null);
    setGenerating(true);
    setStatusMessage('Starting generation...');
    setProgressPct(null);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const result = await generateMusicWithAi({
        engineId,
        qualityMode,
        prompt: prompt.trim(),
        lyrics: lyrics.trim(),
        vocalLanguage,
        durationSeconds,
        bpm,
        seed,
        instrumental,
        hfToken,
        signal: controller.signal,
        onStatus: (msg, pct) => {
          setStatusMessage(msg);
          if (pct !== undefined) setProgressPct(pct);
        },
      });

      setStatusMessage('Saving song to your account...');
      setProgressPct(99);
      const finalTitle =
        title.trim() ||
        (lyrics.trim().split('\n').find((line) => line.trim() && !line.trim().startsWith('[')) || '')
          .trim()
          .slice(0, 48) ||
        `AI Track ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;

      const saved = await onSaveGeneratedSong({
        title: finalTitle,
        prompt: prompt.trim(),
        lyrics: instrumental ? '' : lyrics.trim(),
        vocalLanguage: instrumental ? 'unknown' : activeEngine.supportsLanguageSelect ? vocalLanguage : 'en',
        modelId: result.modelId,
        durationSeconds: result.durationSeconds,
        bpm: activeEngine.supportsBpm ? bpm : 0,
        seed: result.seedUsed,
        blob: result.blob,
        fileName: result.fileName,
        mimeType: result.mimeType,
      });

      setStatusMessage(null);
      setProgressPct(null);
      onNotify(`Generated "${saved.title}"! Press KEEP within 24 hours to save it permanently.`);
      void handleTogglePlay(saved);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Generation failed. Please try again.';
      setErrorMessage(msg);
      setStatusMessage(null);
      setProgressPct(null);
    } finally {
      setGenerating(false);
      abortRef.current = null;
    }
  };

  const handleTogglePlay = async (song: AiGeneratedSong) => {
    if (playingSongId === song.id && audioRef.current) {
      if (audioRef.current.paused) {
        try {
          await audioRef.current.play();
          setIsPaused(false);
        } catch {
          setErrorMessage('Could not resume playback in this browser.');
        }
      } else {
        audioRef.current.pause();
        setIsPaused(true);
      }
      return;
    }

    setLoadingPlayId(song.id);
    try {
      const blob = await resolveAiSongAudioBlob(song);
      if (!blob) {
        onNotify('Audio file could not be loaded for this song.');
        return;
      }

      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = '';
      }
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }

      const url = URL.createObjectURL(blob);
      objectUrlRef.current = url;
      const audio = new Audio(url);
      audioRef.current = audio;

      audio.onloadedmetadata = () => {
        setAudioDurationSec(Number.isFinite(audio.duration) ? audio.duration : song.durationSeconds);
      };
      audio.ontimeupdate = () => {
        setAudioCurrentSec(audio.currentTime || 0);
      };
      audio.onended = () => {
        setIsPaused(true);
        setAudioCurrentSec(0);
      };

      setPlayingSongId(song.id);
      setAudioCurrentSec(0);
      setAudioDurationSec(song.durationSeconds || 0);
      setIsPaused(false);
      await audio.play();
    } catch {
      onNotify('Could not play this audio track.');
    } finally {
      setLoadingPlayId(null);
    }
  };

  const handleSeek = (val: number) => {
    if (!audioRef.current) return;
    audioRef.current.currentTime = val;
    setAudioCurrentSec(val);
  };

  const handleDownload = async (song: AiGeneratedSong) => {
    setBusySongId(song.id);
    try {
      const blob = await resolveAiSongAudioBlob(song);
      if (!blob) {
        onNotify('Audio file is unavailable to download.');
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const safeName = song.title.replace(/[^a-zA-Z0-9åäöÅÄÖ _-]/g, '').trim() || 'ai-song';
      const ext = song.fileName.toLowerCase().endsWith('.flac')
        ? 'flac'
        : song.fileName.toLowerCase().endsWith('.wav')
          ? 'wav'
          : 'mp3';
      a.href = url;
      a.download = `${safeName}.${ext}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } finally {
      setBusySongId(null);
    }
  };

  const handleKeepToggle = async (song: AiGeneratedSong) => {
    setBusySongId(song.id);
    try {
      await onToggleKeep(song, !song.isKept);
    } finally {
      setBusySongId(null);
    }
  };

  const handleDelete = async (song: AiGeneratedSong) => {
    setBusySongId(song.id);
    try {
      if (playingSongId === song.id && audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = '';
        setPlayingSongId(null);
      }
      await onDeleteSong(song);
      setConfirmDeleteId(null);
    } finally {
      setBusySongId(null);
    }
  };

  const handlePublish = async (song: AiGeneratedSong) => {
    if (song.durationSeconds <= 60) {
      onNotify('Dompify public songs must be over 1 minute long. Generate at least 65s+ to publish.');
      return;
    }
    setBusySongId(song.id);
    try {
      const published = await onPublishSong(song);
      onNotify(`Published "${published.title}" to Dompify (and kept in your AI songs)!`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not publish song.');
    } finally {
      setBusySongId(null);
    }
  };

  const handleSaveRename = async (song: AiGeneratedSong) => {
    const clean = renameDraft.trim();
    if (!clean) {
      setRenamingId(null);
      return;
    }
    setBusySongId(song.id);
    try {
      await onRenameSong(song, clean);
      setRenamingId(null);
    } finally {
      setBusySongId(null);
    }
  };

  return (
    <div className="space-y-6 pb-32">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight flex items-center gap-2.5">
            <Sparkles className="w-6 h-6 text-emerald-400" />
            <span>Create AI Music</span>
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Studio-grade open models on Hugging Face—led by <span className="text-emerald-300 font-semibold">ACE-Step 1.5 XL</span> (51 languages including Swedish), <span className="text-slate-200">DiffRhythm 2</span>, and <span className="text-slate-200">YuE2</span>.
            Press <span className="text-emerald-300 font-semibold">KEEP</span> on tracks you want to save—others delete after 24 hours.
          </p>
        </div>
      </div>

      {/* 2-Section Studio Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT SECTION: Lyrics, Prompt & Settings */}
        <section className="lg:col-span-5 rounded-xl border border-emerald-500/20 bg-[#08100D]/90 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-bold text-white">Song Studio</h2>
            <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 whitespace-nowrap">
              {activeEngine.shortLabel}
            </span>
          </div>

          {!currentUser && (
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200 flex items-center justify-between gap-3">
              <span>Sign in to generate and save songs to your account.</span>
              <button
                type="button"
                onClick={onRequireAuth}
                className="px-3 py-1 rounded-md rds-emerald-material text-slate-950 font-semibold whitespace-nowrap cursor-pointer"
              >
                Sign In
              </button>
            </div>
          )}

          <form onSubmit={handleGenerate} className="space-y-4">
            {/* AI Engine Selector */}
            <div className="rounded-lg border border-emerald-500/20 bg-[#060C0A] p-3 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-200">AI Model Engine</label>
                <span className="text-[10px] font-medium text-emerald-300">{activeEngine.badge}</span>
              </div>
              <select
                value={engineId}
                onChange={(e) => {
                  const nextId = e.target.value as MusicEngineId;
                  setEngineId(nextId);
                  const next = getEngineOption(nextId);
                  if (durationSeconds < next.minDuration || durationSeconds > next.maxDuration) {
                    setDurationSeconds(next.defaultDuration);
                  }
                }}
                className="w-full rounded-lg border border-emerald-500/25 bg-[#050A08] px-3 py-2 text-xs font-medium text-white focus:outline-none focus:border-emerald-400"
              >
                {MUSIC_ENGINES.map((eng) => (
                  <option key={eng.id} value={eng.id}>
                    {eng.name} — {eng.badge}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-slate-400 leading-relaxed">{activeEngine.description}</p>
              {activeEngine.needsHfTokenHint && !hfToken.trim() && (
                <p className="text-[11px] text-amber-300">
                  Tip: Add a free Hugging Face token under Advanced Options so YuE2 passes ZeroGPU limits.
                </p>
              )}
              {!activeEngine.bestForSwedish && vocalLanguage === 'sv' && !instrumental && (
                <p className="text-[11px] text-amber-300">
                  Heads up: {activeEngine.shortLabel} sings English best. For Swedish lyrics, ACE-Step 1.5 XL is recommended.
                </p>
              )}
            </div>

            {/* Title */}
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Title <span className="text-slate-500">(optional)</span>
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={100}
                placeholder="e.g. Sommarnatt i Stockholm"
                className="w-full rounded-lg border border-emerald-500/25 bg-[#050A08] px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-400"
              />
            </div>

            {/* Vocal Language + Instrumental */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Vocal Language
                </label>
                <select
                  value={vocalLanguage}
                  onChange={(e) => setVocalLanguage(e.target.value)}
                  disabled={instrumental || !activeEngine.supportsLanguageSelect}
                  className="w-full rounded-lg border border-emerald-500/25 bg-[#050A08] px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-400 disabled:opacity-50"
                >
                  {VOCAL_LANGUAGE_OPTIONS.map((opt) => (
                    <option key={opt.code} value={opt.code}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                {!activeEngine.supportsLanguageSelect && !instrumental && (
                  <p className="text-[10px] text-slate-500 mt-1">Auto-detected from lyrics (best in English)</p>
                )}
              </div>

              <div className="flex flex-col justify-end">
                <label className="flex items-center gap-2.5 rounded-lg border border-emerald-500/25 bg-[#050A08] px-3 py-2 text-sm text-slate-200 cursor-pointer hover:border-emerald-400/50 transition">
                  <input
                    type="checkbox"
                    checked={instrumental}
                    onChange={(e) => setInstrumental(e.target.checked)}
                    className="accent-emerald-400 w-4 h-4"
                  />
                  <span>Instrumental only</span>
                </label>
              </div>
            </div>

            {/* Style Prompt */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-medium text-slate-300">Style &amp; Vibe Prompt</label>
                <span className="text-[11px] text-slate-500">{prompt.length}/1000</span>
              </div>
              <textarea
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                maxLength={1000}
                rows={3}
                placeholder="Describe genre, mood, voice, instruments..."
                className="w-full rounded-lg border border-emerald-500/25 bg-[#050A08] px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-400 resize-y"
              />
              <div className="flex flex-wrap gap-1.5 mt-2">
                {STYLE_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setPrompt(preset.prompt);
                      setBpm(preset.bpm);
                    }}
                    className="text-[11px] px-2.5 py-1 rounded border border-emerald-500/25 bg-[#0B1612] text-emerald-200/90 hover:border-emerald-400 hover:text-white cursor-pointer transition"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Lyrics */}
            {!instrumental && (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-slate-300">Lyrics</label>
                  <span className="text-[11px] text-slate-500">{lyrics.length}/20000</span>
                </div>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {['[Verse]', '[Chorus]', '[Bridge]', '[Outro]'].map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => handleInsertTag(tag)}
                      className="text-[11px] px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 hover:bg-emerald-500/20 cursor-pointer transition"
                    >
                      + {tag}
                    </button>
                  ))}
                </div>
                <textarea
                  value={lyrics}
                  onChange={(e) => setLyrics(e.target.value)}
                  maxLength={20000}
                  rows={7}
                  placeholder={`[Verse]\nSkriv dina svenska rader här...\n\n[Chorus]\nOch refrängen som fastnar...`}
                  className="w-full rounded-lg border border-emerald-500/25 bg-[#050A08] px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-400 font-mono text-[13px] leading-relaxed resize-y"
                />
              </div>
            )}

            {/* Duration Slider & Quality Mode */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-slate-300">Duration</label>
                  <span className="text-xs font-semibold text-emerald-300">
                    {activeEngine.supportsDuration
                      ? `${formatDuration(durationSeconds)} (${durationSeconds}s)`
                      : 'Auto (~2:00)'}
                  </span>
                </div>
                {activeEngine.supportsDuration ? (
                  <>
                    <input
                      type="range"
                      min={activeEngine.minDuration}
                      max={activeEngine.maxDuration}
                      step={5}
                      value={durationSeconds}
                      onChange={(e) => setDurationSeconds(Number(e.target.value))}
                      className="w-full accent-emerald-400"
                    />
                    <div className="flex justify-between text-[10px] text-slate-500 mt-0.5">
                      <span>{activeEngine.minDuration}s</span>
                      <span>60s+ to publish</span>
                      <span>{formatDuration(activeEngine.maxDuration)}</span>
                    </div>
                  </>
                ) : (
                  <p className="text-[11px] text-slate-500 rounded-lg border border-emerald-500/15 bg-[#050A08] px-2.5 py-2">
                    Length follows your lyrics structure automatically.
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Quality Preset</label>
                <select
                  value={qualityMode}
                  onChange={(e) => setQualityMode(e.target.value as MusicQualityMode)}
                  className="w-full rounded-lg border border-emerald-500/25 bg-[#050A08] px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-400"
                >
                  {QUALITY_MODE_PRESETS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label} — {m.hint}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Collapsible Advanced Options */}
            <div className="rounded-lg border border-emerald-500/15 bg-[#060B09]">
              <button
                type="button"
                onClick={() => setShowAdvanced((v) => !v)}
                className="w-full px-3 py-2 flex items-center justify-between text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-400" />
                  Advanced Options
                </span>
                {showAdvanced ? (
                  <ChevronUp className="w-4 h-4 text-slate-400" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-400" />
                )}
              </button>
              {showAdvanced && (
                <div className="px-3 pb-3 pt-1 border-t border-emerald-500/10 space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        BPM (0 = auto)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={240}
                        value={bpm}
                        onChange={(e) => setBpm(Math.max(0, Math.min(240, Number(e.target.value) || 0)))}
                        className="w-full rounded border border-emerald-500/25 bg-[#050A08] px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-400"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        Seed (blank = random)
                      </label>
                      <input
                        type="text"
                        value={seed}
                        onChange={(e) => setSeed(e.target.value.replace(/[^0-9-]/g, '').slice(0, 16))}
                        placeholder="-1"
                        className="w-full rounded border border-emerald-500/25 bg-[#050A08] px-2.5 py-1.5 text-xs text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-400"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Optional Hugging Face Token{' '}
                      <span className="text-slate-500">(saved in browser only—unlocks more ZeroGPU quota &amp; YuE2 Studio)</span>
                    </label>
                    <input
                      type="password"
                      value={hfToken}
                      onChange={(e) => {
                        setHfToken(e.target.value);
                        saveHfToken(e.target.value);
                      }}
                      placeholder="hf_..."
                      autoComplete="off"
                      className="w-full rounded border border-emerald-500/25 bg-[#050A08] px-2.5 py-1.5 text-xs text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-400"
                    />
                  </div>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    Audio is saved as native MP3 (or 192 kbps MP3 for WAV outputs). Free ZeroGPU Spaces share daily limits across users; for unlimited queue-free Swedish ACE-Step 1.5 XL (~$0.005–$0.012/song), you can later connect a deAPI or fal.ai proxy.
                  </p>
                </div>
              )}
            </div>

            {errorMessage && (
              <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200 leading-relaxed">
                {errorMessage}
              </div>
            )}

            {statusMessage && (
              <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Loader2 className="w-4 h-4 animate-spin shrink-0 text-emerald-300" />
                    <span className="truncate">{statusMessage}</span>
                  </div>
                  {typeof progressPct === 'number' && (
                    <span className="font-mono text-[11px] text-emerald-300 shrink-0">
                      {progressPct}%
                    </span>
                  )}
                </div>
                {typeof progressPct === 'number' && (
                  <div className="h-1.5 w-full rounded-full bg-[#050A08] overflow-hidden">
                    <div
                      className="h-full rds-emerald-material transition-all duration-300"
                      style={{ width: `${Math.max(2, Math.min(100, progressPct))}%` }}
                    />
                  </div>
                )}
              </div>
            )}

            <div className="flex gap-2">
              <button
                type="submit"
                disabled={generating}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg rds-emerald-material text-slate-950 font-display font-bold text-sm hover:brightness-110 disabled:opacity-60 cursor-pointer transition"
              >
                {generating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Generating...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>Generate Song</span>
                  </>
                )}
              </button>
              {generating && (
                <button
                  type="button"
                  onClick={() => abortRef.current?.abort()}
                  className="px-3.5 py-2.5 rounded-lg border border-slate-600 text-slate-200 hover:bg-slate-800 text-xs font-semibold cursor-pointer transition"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>
        </section>

        {/* RIGHT SECTION: All Account-Saved AI Songs */}
        <section className="lg:col-span-7 rounded-xl border border-emerald-500/20 bg-[#08100D]/90 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-white">Your AI Songs</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                {keptCount} kept · {expiringCount} expiring after 24h
              </p>
            </div>

            <div className="inline-flex rounded-lg border border-emerald-500/20 bg-[#050A08] p-1 gap-1 self-start sm:self-auto">
              {(
                [
                  { id: 'all', label: `All (${aiSongs.length})` },
                  { id: 'kept', label: `Kept (${keptCount})` },
                  { id: 'expiring', label: `Expiring (${expiringCount})` },
                ] as { id: SongsFilter; label: string }[]
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setFilter(t.id)}
                  className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer transition whitespace-nowrap ${
                    filter === t.id
                      ? 'bg-emerald-500/25 text-emerald-200'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {!currentUser ? (
            <div className="rounded-lg border border-dashed border-emerald-500/25 bg-[#050A08]/60 py-14 px-6 text-center space-y-3">
              <Music2 className="w-8 h-8 text-emerald-400/60 mx-auto" />
              <p className="text-sm text-slate-300 font-medium">Sign in to view your generated songs</p>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                Generated tracks save to your Dompify account. Press KEEP to keep a track permanently; unkept tracks clean up automatically after 1 day.
              </p>
            </div>
          ) : filteredSongs.length === 0 ? (
            <div className="rounded-lg border border-dashed border-emerald-500/25 bg-[#050A08]/60 py-14 px-6 text-center space-y-2">
              <Music2 className="w-8 h-8 text-emerald-400/60 mx-auto" />
              <p className="text-sm text-slate-300 font-medium">
                {aiSongs.length === 0
                  ? 'No AI songs generated yet'
                  : filter === 'kept'
                    ? 'No kept songs yet—press KEEP on a track to save it permanently'
                    : 'No expiring songs right now'}
              </p>
              <p className="text-xs text-slate-500">
                Write your lyrics &amp; style prompt on the left, then hit Generate Song.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredSongs.map((song) => {
                const isActive = playingSongId === song.id;
                const isLoadingThis = loadingPlayId === song.id;
                const isBusy = busySongId === song.id;
                const isExpanded = expandedSongId === song.id;
                const isRenaming = renamingId === song.id;
                const isConfirmingDelete = confirmDeleteId === song.id;
                const dur = isActive && audioDurationSec > 0 ? audioDurationSec : song.durationSeconds;

                return (
                  <article
                    key={song.id}
                    className={`rounded-xl border p-4 space-y-3 transition ${
                      song.isKept
                        ? 'border-emerald-400/40 bg-[#0A1713]/90'
                        : 'border-emerald-500/15 bg-[#060C0A]'
                    }`}
                  >
                    {/* Top Row: Play button + Title/Meta + KEEP button */}
                    <div className="flex items-start gap-3">
                      <button
                        type="button"
                        onClick={() => void handleTogglePlay(song)}
                        disabled={isLoadingThis}
                        aria-label={isActive && !isPaused ? `Pause ${song.title}` : `Play ${song.title}`}
                        className="w-11 h-11 rounded-lg rds-emerald-material text-slate-950 flex items-center justify-center shrink-0 hover:brightness-110 cursor-pointer transition disabled:opacity-60"
                      >
                        {isLoadingThis ? (
                          <Loader2 className="w-5 h-5 animate-spin" />
                        ) : isActive && !isPaused ? (
                          <Pause className="w-5 h-5 fill-current" />
                        ) : (
                          <Play className="w-5 h-5 fill-current ml-0.5" />
                        )}
                      </button>

                      <div className="flex-1 min-w-0">
                        {isRenaming ? (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={renameDraft}
                              onChange={(e) => setRenameDraft(e.target.value)}
                              maxLength={100}
                              autoFocus
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') void handleSaveRename(song);
                                if (e.key === 'Escape') setRenamingId(null);
                              }}
                              className="flex-1 min-w-0 rounded border border-emerald-400 bg-[#050A08] px-2 py-1 text-sm text-white focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => void handleSaveRename(song)}
                              className="p-1.5 rounded bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30 cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setRenamingId(null)}
                              className="p-1.5 rounded text-slate-400 hover:text-white cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2 min-w-0">
                            <h3 className="font-display font-bold text-sm sm:text-base text-white truncate">
                              {song.title}
                            </h3>
                            <button
                              type="button"
                              title="Rename song"
                              onClick={() => {
                                setRenamingId(song.id);
                                setRenameDraft(song.title);
                              }}
                              className="text-slate-500 hover:text-emerald-300 cursor-pointer shrink-0"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-400 mt-1">
                          <span>{formatDuration(song.durationSeconds)}</span>
                          <span>·</span>
                          <span className="uppercase">{song.vocalLanguage}</span>
                          <span>·</span>
                          <span>
                            {MUSIC_ENGINES.find((e) => e.id === song.modelId)?.shortLabel || song.modelId}
                          </span>
                          <span>·</span>
                          <span>{formatFileSize(song.fileSizeBytes)}</span>
                          <span>·</span>
                          <span>{formatRelativeTime(song.createdAtMs, nowMs)}</span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 mt-2">
                          {song.isKept ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/35">
                              <BookmarkCheck className="w-3 h-3" />
                              Kept permanently
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded bg-amber-500/15 text-amber-200 border border-amber-400/35">
                              <Clock className="w-3 h-3" />
                              {formatExpiryCountdown(song.expiresAtMs, nowMs)}
                            </span>
                          )}

                          {song.publishedTrackId && (
                            <button
                              type="button"
                              onClick={() => onOpenPublishedSong?.(song.publishedTrackId!)}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded bg-sky-500/15 text-sky-200 border border-sky-400/35 hover:bg-sky-500/25 cursor-pointer"
                            >
                              Published
                            </button>
                          )}

                          {song.storageMode === 'local_indexeddb' && (
                            <span className="text-[11px] text-slate-400">Saved on this device</span>
                          )}
                        </div>
                      </div>

                      {/* Prominent KEEP / Kept toggle button */}
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleKeepToggle(song)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-display font-bold whitespace-nowrap cursor-pointer transition shrink-0 disabled:opacity-60 ${
                          song.isKept
                            ? 'border border-emerald-400/50 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/10'
                            : 'rds-emerald-material text-slate-950 hover:brightness-110'
                        }`}
                      >
                        {song.isKept ? (
                          <>
                            <BookmarkCheck className="w-3.5 h-3.5" />
                            <span>KEPT</span>
                          </>
                        ) : (
                          <>
                            <Bookmark className="w-3.5 h-3.5" />
                            <span>KEEP</span>
                          </>
                        )}
                      </button>
                    </div>

                    {/* Inline Scrubber when active */}
                    {isActive && (
                      <div className="flex items-center gap-2.5 pt-1">
                        <span className="text-[11px] font-mono text-emerald-300 w-9 text-right">
                          {formatDuration(audioCurrentSec)}
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={Math.max(1, dur)}
                          step={0.1}
                          value={Math.min(audioCurrentSec, Math.max(1, dur))}
                          onChange={(e) => handleSeek(Number(e.target.value))}
                          className="flex-1 accent-emerald-400 h-1.5"
                        />
                        <span className="text-[11px] font-mono text-slate-400 w-9">
                          {formatDuration(dur)}
                        </span>
                      </div>
                    )}

                    {/* Action Row */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-emerald-500/10">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setExpandedSongId(isExpanded ? null : song.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-emerald-500/20 text-[11px] text-slate-300 hover:text-white hover:border-emerald-400/50 cursor-pointer transition"
                        >
                          {isExpanded ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                          <span>Prompt &amp; Lyrics</span>
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDownload(song)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-emerald-500/20 text-[11px] text-slate-300 hover:text-white hover:border-emerald-400/50 cursor-pointer transition disabled:opacity-50"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Download</span>
                        </button>

                        {!song.publishedTrackId && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handlePublish(song)}
                            title={
                              song.durationSeconds <= 60
                                ? 'Public songs must be over 60 seconds'
                                : 'Publish straight to Dompify with lyrics'
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 text-[11px] font-medium text-emerald-200 hover:bg-emerald-500/20 cursor-pointer transition disabled:opacity-50"
                          >
                            <Upload className="w-3.5 h-3.5" />
                            <span>Publish</span>
                          </button>
                        )}
                      </div>

                      {isConfirmingDelete ? (
                        <div className="inline-flex items-center gap-1.5">
                          <span className="text-[11px] text-red-300">Delete?</span>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleDelete(song)}
                            className="px-2 py-0.5 rounded bg-red-600 text-white text-[11px] font-semibold hover:bg-red-500 cursor-pointer"
                          >
                            Yes
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-0.5 rounded border border-slate-600 text-slate-300 text-[11px] hover:text-white cursor-pointer"
                          >
                            No
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(song.id)}
                          aria-label={`Delete ${song.title}`}
                          className="p-1.5 rounded-md text-slate-500 hover:text-red-300 hover:bg-red-500/10 cursor-pointer transition"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    {/* Expandable Prompt & Lyrics */}
                    {isExpanded && (
                      <div className="pt-2 space-y-2 border-t border-emerald-500/10 text-xs">
                        <div>
                          <div className="text-[10px] uppercase tracking-wider text-slate-500 mb-0.5">
                            Style Prompt
                          </div>
                          <p className="text-slate-300 leading-relaxed">{song.prompt}</p>
                        </div>
                        {song.lyrics && (
                          <div>
                            <div className="text-[10px] uppercase tracking-wider text-slate-500 mb-0.5">
                              Lyrics
                            </div>
                            <pre className="whitespace-pre-wrap font-sans text-slate-200 leading-relaxed max-h-60 overflow-y-auto rounded-lg bg-[#040807] border border-emerald-500/10 p-3">
                              {song.lyrics}
                            </pre>
                          </div>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
