import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowUpDown,
  BarChart3,
  Camera,
  Check,
  Flame,
  Globe,
  Headphones,
  Image as ImageIcon,
  Lock,
  Megaphone,
  Mic,
  Music,
  Play,
  Plus,
  Power,
  Search,
  Settings,
  Shuffle,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { validateAudioUploadForRole } from '../lib/audioValidator';
import { formatDuration } from '../lib/cooldowns';
import { computeUniversalSyncState } from '../lib/universalSync';
import { compressSquareImageToDataUrl } from '../services/rdsService';
import {
  AD_BREAK_DURATION_OPTIONS,
  getTrackLast7DaysStreams,
  normalizeAdBreakSeconds,
  normalizeRadioGenre,
  normalizeSongSourceMode,
  RADIO_GENRES,
  type AdBreakDurationSeconds,
  type AdSelectionMode,
  type AudioAd,
  type AudioTrack,
  type ChannelListener,
  type CoverType,
  type PatternBlock,
  type PlaylistItem,
  type RadioChannel,
  type RadioGenre,
  type SongSourceMode,
  type TrackKind,
  type TrackVisibility,
} from '../types/rds';
import { ChannelShieldCover, SongCoverArt } from './HexShieldArt';
import { MicRecorderWidget } from './MicRecorderWidget';

export type DashboardMenu = 'overview' | 'songs' | 'talk' | 'intro' | 'ads' | 'settings';

interface ChannelDashboardProps {
  channel: RadioChannel;
  playlistItems: PlaylistItem[];
  tracksById: Record<string, AudioTrack>;
  publicTracks: AudioTrack[];
  trendingTop30Songs: AudioTrack[];
  activeAds: AudioAd[];
  listeners: ChannelListener[];
  nowMs: number;
  onBack: () => void;
  onTuneIn: (channel: RadioChannel) => void;
  onPreviewTrack: (track: AudioTrack) => void;
  onPreviewIntro: () => void;
  onPlayAd: (ad: AudioAd) => void;
  onOpenTrackMenu?: (track: AudioTrack) => void;
  onOpenChannelMenu?: (channel: RadioChannel) => void;
  onUploadTrack: (
    file: File,
    kind: TrackKind,
    title: string,
    artistOrHost: string,
    visibility: TrackVisibility,
    coverImageURL?: string
  ) => Promise<void>;
  onSaveIntro: (file: File, title: string) => Promise<void>;
  onToggleIntroEnabled: (enabled: boolean) => Promise<void>;
  onDeleteIntro: () => Promise<void>;
  onToggleTrackVisibility: (track: AudioTrack, next: TrackVisibility) => Promise<void>;
  onAttachPublicTrack: (track: AudioTrack) => Promise<void>;
  onTogglePlaylistItemActive: (item: PlaylistItem, nextActive: boolean) => Promise<void>;
  onRemovePlaylistItem: (item: PlaylistItem) => Promise<void>;
  onToggleAdsActive: (nextActive: boolean) => Promise<void>;
  onUpdateSettings: (updates: {
    name: string;
    tagline: string;
    genre: string;
    frequency: string;
    coverType: CoverType;
    coverImageURL?: string;
    isPublic: boolean;
    layoutPattern: PatternBlock[];
    songSourceMode?: SongSourceMode;
    adBreakSeconds?: AdBreakDurationSeconds;
    adSelectionMode?: AdSelectionMode;
    selectedAdIds?: string[];
  }) => Promise<void>;
  onDeleteChannel: () => Promise<void>;
}

const QUICK_PATTERNS: { label: string; blocks: PatternBlock[] }[] = [
  {
    label: 'Song · Talk · Song · Ad Break',
    blocks: ['song', 'talk', 'song', 'ad_break'],
  },
  {
    label: 'Song · Song · Talk · Song · Ad Break',
    blocks: ['song', 'song', 'talk', 'song', 'ad_break'],
  },
  {
    label: 'Talk · Song · Song · Ad Break',
    blocks: ['talk', 'song', 'song', 'ad_break'],
  },
];

export function ChannelDashboard({
  channel,
  playlistItems,
  tracksById,
  publicTracks,
  trendingTop30Songs,
  activeAds,
  listeners,
  nowMs,
  onBack,
  onTuneIn,
  onPreviewTrack,
  onPreviewIntro,
  onPlayAd,
  onOpenTrackMenu,
  onOpenChannelMenu,
  onUploadTrack,
  onSaveIntro,
  onToggleIntroEnabled,
  onDeleteIntro,
  onToggleTrackVisibility,
  onAttachPublicTrack,
  onTogglePlaylistItemActive,
  onRemovePlaylistItem,
  onToggleAdsActive,
  onUpdateSettings,
  onDeleteChannel,
}: ChannelDashboardProps) {
  const [activeMenu, setActiveMenu] = useState<DashboardMenu>('overview');

  // Search states (All files, Songs menu, Talk menu, Song Browser import)
  const [allSearchQuery, setAllSearchQuery] = useState('');
  const [allSearchScope, setAllSearchScope] = useState<'all' | 'song' | 'talk'>('all');
  const [showAllBrowser, setShowAllBrowser] = useState(false);
  const [songsSearchQuery, setSongsSearchQuery] = useState('');
  const [talkSearchQuery, setTalkSearchQuery] = useState('');
  const [publicImportQuery, setPublicImportQuery] = useState('');

  // Upload states shared cleanly between Songs and Talk menus
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [trackTitle, setTrackTitle] = useState('');
  const [artistOrHost, setArtistOrHost] = useState('');
  const [uploadVisibility, setUploadVisibility] = useState<TrackVisibility>('channel_only');
  const [uploadCoverURL, setUploadCoverURL] = useState<string | undefined>(undefined);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [talkSourceMode, setTalkSourceMode] = useState<'file' | 'mic'>('file');

  // Radio Intro states
  const [introSourceMode, setIntroSourceMode] = useState<'file' | 'mic'>('file');
  const [introFile, setIntroFile] = useState<File | null>(null);
  const [introTitle, setIntroTitle] = useState('');
  const [introBusy, setIntroBusy] = useState(false);
  const [introError, setIntroError] = useState<string | null>(null);
  const [introNotice, setIntroNotice] = useState<string | null>(null);

  // Public library import panel toggle
  const [showPublicImport, setShowPublicImport] = useState(false);

  // Settings & AD configuration state
  const [editName, setEditName] = useState(channel.name);
  const [editTagline, setEditTagline] = useState(channel.tagline);
  const [editGenre, setEditGenre] = useState<RadioGenre>(normalizeRadioGenre(channel.genre));
  const [editFrequency, setEditFrequency] = useState(channel.frequency);
  const [editCover, setEditCover] = useState<CoverType>(channel.coverType);
  const [editCoverImageURL, setEditCoverImageURL] = useState<string | undefined>(channel.coverImageURL);
  const [editPublic, setEditPublic] = useState(channel.isPublic);
  const [editPattern, setEditPattern] = useState<PatternBlock[]>(channel.layoutPattern);
  const [editSongSourceMode, setEditSongSourceMode] = useState<SongSourceMode>(
    normalizeSongSourceMode(channel.songSourceMode)
  );
  const [editAdBreakSeconds, setEditAdBreakSeconds] = useState<AdBreakDurationSeconds>(
    normalizeAdBreakSeconds(channel.adBreakSeconds)
  );
  const [editAdSelectionMode, setEditAdSelectionMode] = useState<AdSelectionMode>(
    channel.adSelectionMode === 'selected' ? 'selected' : 'random'
  );
  const [adSearchQuery, setAdSearchQuery] = useState('');
  const [adSaving, setAdSaving] = useState(false);
  const [songSourceSaving, setSongSourceSaving] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsSavedMsg, setSettingsSavedMsg] = useState<string | null>(null);
  const [settingsErrorMsg, setSettingsErrorMsg] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deletingChannel, setDeletingChannel] = useState(false);

  useEffect(() => {
    setEditName(channel.name);
    setEditTagline(channel.tagline);
    setEditGenre(normalizeRadioGenre(channel.genre));
    setEditFrequency(channel.frequency);
    setEditCover(channel.coverType);
    setEditCoverImageURL(channel.coverImageURL);
    setEditPublic(channel.isPublic);
    setEditPattern(channel.layoutPattern);
    setEditSongSourceMode(normalizeSongSourceMode(channel.songSourceMode));
    setEditAdBreakSeconds(normalizeAdBreakSeconds(channel.adBreakSeconds));
    setEditAdSelectionMode(channel.adSelectionMode === 'selected' ? 'selected' : 'random');
  }, [
    channel.id,
    channel.updatedAtMs,
    channel.songSourceMode,
    channel.adBreakSeconds,
    channel.adSelectionMode,
  ]);

  const songItems = useMemo(
    () => playlistItems.filter((it) => it.kind === 'song'),
    [playlistItems]
  );
  const talkItems = useMemo(
    () => playlistItems.filter((it) => it.kind === 'talk'),
    [playlistItems]
  );

  const songs = useMemo(
    () =>
      songItems
        .filter((it) => it.isActive !== false)
        .map((it) => tracksById[it.trackId])
        .filter(Boolean),
    [songItems, tracksById]
  );
  const talks = useMemo(
    () =>
      talkItems
        .filter((it) => it.isActive !== false)
        .map((it) => tracksById[it.trackId])
        .filter(Boolean),
    [talkItems, tracksById]
  );

  const currentSongSourceMode = normalizeSongSourceMode(channel.songSourceMode);
  const effectiveSongs = currentSongSourceMode === 'trending' ? trendingTop30Songs : songs;

  const channelAdsPool = useMemo(() => {
    if (channel.adSelectionMode === 'selected') {
      const selectedSet = new Set(channel.selectedAdIds || []);
      return activeAds.filter((a) => selectedSet.has(a.id));
    }
    return activeAds;
  }, [activeAds, channel.adSelectionMode, channel.selectedAdIds]);

  const syncState = useMemo(
    () =>
      computeUniversalSyncState(
        effectiveSongs,
        talks,
        channel.layoutPattern,
        nowMs,
        channel.id,
        channel.adsActive !== false,
        normalizeAdBreakSeconds(channel.adBreakSeconds),
        channelAdsPool
      ),
    [
      effectiveSongs,
      talks,
      channel.layoutPattern,
      nowMs,
      channel.id,
      channel.adsActive,
      channel.adBreakSeconds,
      channelAdsPool,
    ]
  );

  const allFilteredItems = useMemo(() => {
    const q = allSearchQuery.trim().toLowerCase();
    return playlistItems.filter((item) => {
      if (allSearchScope !== 'all' && item.kind !== allSearchScope) return false;
      const track = tracksById[item.trackId];
      if (!track) return false;
      if (!q) return true;
      return (
        track.title.toLowerCase().includes(q) ||
        (track.kind === 'song' && track.artistOrHost.toLowerCase().includes(q)) ||
        track.fileName.toLowerCase().includes(q)
      );
    });
  }, [playlistItems, tracksById, allSearchQuery, allSearchScope]);

  const handleFileChange = async (file: File | null, kind: TrackKind) => {
    setUploadError(null);
    setUploadNotice(null);
    if (!file) {
      setSelectedFile(null);
      return;
    }
    try {
      await validateAudioUploadForRole(file, kind);
      setSelectedFile(file);
      if (!trackTitle.trim()) {
        setTrackTitle(file.name.replace(/\.(mp3|m4a|wav)$/i, ''));
      }
    } catch (err) {
      setSelectedFile(null);
      setUploadError(
        err instanceof Error
          ? err.message
          : kind === 'song'
          ? 'Songs require .mp3 or .m4a audio over 1 minute.'
          : 'Talk files must be .mp3, .m4a, or .wav under 20 seconds.'
      );
    }
  };

  const handleTrackCoverPick = async (file: File | null) => {
    if (!file) return;
    setUploadError(null);
    try {
      const dataUrl = await compressSquareImageToDataUrl(file, 192);
      setUploadCoverURL(dataUrl);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Unable to process picture.');
    }
  };

  const handleChannelCoverPick = async (file: File | null) => {
    if (!file) return;
    try {
      const dataUrl = await compressSquareImageToDataUrl(file, 192);
      setEditCoverImageURL(dataUrl);
    } catch {
      // Ignore invalid image
    }
  };

  const handleUploadSubmit = async (kind: TrackKind, e: React.FormEvent) => {
    e.preventDefault();
    setUploadError(null);
    setUploadNotice(null);
    if (!selectedFile) {
      setUploadError(
        kind === 'song'
          ? 'Select a .mp3 or .m4a song over 1 minute first.'
          : 'Select a .mp3, .m4a, or .wav (<20s) talk file first.'
      );
      return;
    }
    setUploading(true);
    try {
      await onUploadTrack(
        selectedFile,
        kind,
        trackTitle.trim() || selectedFile.name.replace(/\.(mp3|m4a|wav)$/i, ''),
        kind === 'talk' ? channel.ownerName : artistOrHost.trim() || channel.ownerName,
        uploadVisibility,
        kind === 'song' ? uploadCoverURL : undefined
      );
      setSelectedFile(null);
      setTrackTitle('');
      setArtistOrHost('');
      setUploadCoverURL(undefined);
      setUploadNotice(
        `Uploaded ${kind === 'song' ? 'song' : 'talking segment'} (${
          uploadVisibility === 'public' ? 'Public in Catalog' : 'Private to this Channel'
        }).`
      );
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleSongSourceModeSwitch = async (nextMode: SongSourceMode) => {
    if (nextMode === currentSongSourceMode) return;
    setSongSourceSaving(true);
    setSettingsErrorMsg(null);
    try {
      await onUpdateSettings({
        name: channel.name,
        tagline: channel.tagline,
        genre: channel.genre,
        frequency: channel.frequency,
        coverType: channel.coverType,
        coverImageURL: channel.coverImageURL,
        isPublic: channel.isPublic,
        layoutPattern: channel.layoutPattern,
        songSourceMode: nextMode,
        adBreakSeconds: normalizeAdBreakSeconds(channel.adBreakSeconds),
        adSelectionMode: channel.adSelectionMode === 'selected' ? 'selected' : 'random',
        selectedAdIds: channel.selectedAdIds || [],
      });
    } catch (err) {
      setSettingsErrorMsg(err instanceof Error ? err.message : 'Unable to switch song source mode.');
    } finally {
      setSongSourceSaving(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editPattern.length === 0) return;
    setSavingSettings(true);
    setSettingsSavedMsg(null);
    setSettingsErrorMsg(null);
    try {
      await onUpdateSettings({
        name: editName,
        tagline: editTagline,
        genre: editGenre,
        frequency: editFrequency,
        coverType: editCover,
        coverImageURL: editCoverImageURL ?? '',
        isPublic: editPublic,
        layoutPattern: editPattern,
        songSourceMode: editSongSourceMode,
        adBreakSeconds: editAdBreakSeconds,
        adSelectionMode: editAdSelectionMode,
      });
      setSettingsSavedMsg('Channel settings and 24/7 broadcast pattern saved.');
    } catch (err) {
      setSettingsErrorMsg(
        err instanceof Error ? err.message : 'Unable to update channel settings.'
      );
    } finally {
      setSavingSettings(false);
    }
  };

  const menus: { id: DashboardMenu; label: string; icon: React.ReactNode }[] = [
    { id: 'overview', label: 'Overview', icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'songs', label: 'Songs', icon: <Music className="w-4 h-4" /> },
    { id: 'talk', label: 'Talk', icon: <Mic className="w-4 h-4" /> },
    { id: 'intro', label: 'Radio Intro', icon: <Sparkles className="w-4 h-4" /> },
    { id: 'ads', label: 'ADS', icon: <Megaphone className="w-4 h-4" /> },
    { id: 'settings', label: 'Settings', icon: <Settings className="w-4 h-4" /> },
  ];

  const renderUploadAndTrackManager = (kind: TrackKind) => {
    const items = kind === 'song' ? songItems : talkItems;
    const activeQuery = (kind === 'song' ? songsSearchQuery : talkSearchQuery).trim().toLowerCase();
    const filteredItems = items.filter((item) => {
      const track = tracksById[item.trackId];
      if (!track) return false;
      if (!activeQuery) return true;
      return (
        track.title.toLowerCase().includes(activeQuery) ||
        track.artistOrHost.toLowerCase().includes(activeQuery) ||
        track.fileName.toLowerCase().includes(activeQuery)
      );
    });

    const importQ = publicImportQuery.trim().toLowerCase();
    const availablePublicSongs =
      kind === 'song'
        ? publicTracks.filter((t) => {
            if (t.kind !== 'song' || items.some((it) => it.trackId === t.id)) return false;
            if (!importQ) return true;
            return (
              t.title.toLowerCase().includes(importQ) ||
              t.artistOrHost.toLowerCase().includes(importQ) ||
              t.ownerName.toLowerCase().includes(importQ)
            );
          })
        : [];

    return (
      <div className="space-y-6">
        {kind === 'song' && (
          <div className="rds-emerald-surface rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-white">
                  Channel Song Source
                </h2>
                <p className="text-xs text-slate-400">
                  Play songs uploaded to this radio, or switch to Trending to randomly play the Top 30 popular public songs by streams gained in the last 7 days.
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 rounded-lg bg-[#09100E] border border-emerald-500/25 shrink-0">
                <button
                  type="button"
                  disabled={songSourceSaving}
                  onClick={() => void handleSongSourceModeSwitch('playlist')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer transition ${
                    currentSongSourceMode === 'playlist'
                      ? 'bg-emerald-500/20 text-emerald-200'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Music className="w-3.5 h-3.5" />
                  Channel Songs
                </button>
                <button
                  type="button"
                  disabled={songSourceSaving}
                  onClick={() => void handleSongSourceModeSwitch('trending')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer transition ${
                    currentSongSourceMode === 'trending'
                      ? 'bg-emerald-500/25 text-emerald-200'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Flame className="w-3.5 h-3.5 text-amber-300" />
                  Trending (Top 30)
                </button>
              </div>
            </div>

            {currentSongSourceMode === 'trending' && (
              <div className="rounded-lg border border-emerald-500/25 bg-[#080E0C] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-emerald-200">
                    <Flame className="w-4 h-4 text-amber-300" />
                    <span>
                      Trending Pool Active · Top {trendingTop30Songs.length} Public Songs (Last 7 Days Streams)
                    </span>
                  </div>
                  <span className="text-[11px] font-mono text-slate-400">Shuffled 24/7</span>
                </div>
                {trendingTop30Songs.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    No public songs available yet. Public songs will appear here automatically.
                  </p>
                ) : (
                  <div className="divide-y divide-emerald-500/10 max-h-60 overflow-y-auto">
                    {trendingTop30Songs.map((t, idx) => {
                      const gained7d = getTrackLast7DaysStreams(t, nowMs);
                      return (
                        <div
                          key={`trending_${t.id}`}
                          className="py-2 flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="font-mono tabular-nums text-emerald-300 w-6 shrink-0">
                              #{idx + 1}
                            </span>
                            <SongCoverArt
                              coverImageURL={t.coverImageURL}
                              alt={t.title}
                              className="w-7 h-7 rounded"
                              iconClassName="w-3 h-3"
                            />
                            <div className="min-w-0">
                              {onOpenTrackMenu ? (
                                <button
                                  type="button"
                                  onClick={() => onOpenTrackMenu(t)}
                                  className="font-medium text-slate-100 hover:text-emerald-300 hover:underline truncate block text-left cursor-pointer"
                                >
                                  {t.title}
                                </button>
                              ) : (
                                <div className="font-medium text-slate-100 truncate">{t.title}</div>
                              )}
                              <div className="text-slate-400 truncate">
                                {t.artistOrHost} · +{gained7d} streams (7d) · {t.playCount} total
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => onPreviewTrack(t)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25 cursor-pointer shrink-0"
                          >
                            <Play className="w-3 h-3" />
                            Preview
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Upload Panel (Songs: .mp3/.m4a >1m; Talk: .mp3/.m4a or .wav <20s) */}
        <form
          onSubmit={(e) => void handleUploadSubmit(kind, e)}
          className="rds-emerald-surface rounded-xl p-6 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-semibold text-white">
                {kind === 'song'
                  ? 'Upload Song (.mp3 or .m4a · > 1 minute)'
                  : 'Upload Talking Part (.mp3, .m4a, or .wav < 20s)'}
              </h2>
              <p className="text-xs text-slate-400">
                {kind === 'song'
                  ? 'Songs must be over 1 minute (.mp3 and .m4a only). .wav is only allowed under 20 seconds on Talk or ADS.'
                  : 'Talk parts are exclusive to this channel and their name stays hidden from listeners. Accepted: .mp3, .m4a, or .wav strictly under 20s.'}
              </p>
            </div>
            {kind === 'song' && (
              <button
                type="button"
                onClick={() => setShowPublicImport((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-emerald-500/30 text-xs font-medium text-emerald-200 hover:border-emerald-400 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                {showPublicImport ? 'Hide Song Browser' : 'Add from Song Browser'}
              </button>
            )}
          </div>

          {uploadError && (
            <div className="flex items-start gap-2.5 rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-200">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-red-400" />
              <span>{uploadError}</span>
            </div>
          )}

          {uploadNotice && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-500/35 bg-emerald-950/40 px-4 py-2.5 text-sm text-emerald-200">
              <Check className="w-4 h-4 shrink-0 text-emerald-400" />
              <span>{uploadNotice}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {kind === 'talk' && (
              <div className="sm:col-span-2 flex items-center gap-1 p-1 rounded-lg bg-[#080E0C] border border-emerald-500/20 w-fit">
                <button
                  type="button"
                  onClick={() => {
                    setTalkSourceMode('file');
                    setUploadError(null);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                    talkSourceMode === 'file'
                      ? 'bg-emerald-500/20 text-emerald-200'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Upload className="w-3.5 h-3.5" />
                  Upload Sound File
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTalkSourceMode('mic');
                    setUploadError(null);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                    talkSourceMode === 'mic'
                      ? 'bg-emerald-500/20 text-emerald-200'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Mic className="w-3.5 h-3.5" />
                  Record Mic
                </button>
              </div>
            )}

            {kind === 'talk' && talkSourceMode === 'mic' ? (
              <div className="sm:col-span-2">
                <MicRecorderWidget
                  preferWavUnder20s
                  fileNameBase="talk_recording"
                  helperLabel="Record voice directly in your browser (under 20s saved as .wav, 20s+ saved as .mp3)."
                  hasReadyFile={Boolean(selectedFile)}
                  readyFileName={selectedFile?.name}
                  onRecordedFile={(file) => {
                    setUploadError(null);
                    setUploadNotice(null);
                    setSelectedFile(file);
                    if (!trackTitle.trim()) {
                      setTrackTitle(file.name.replace(/\.(mp3|m4a|wav)$/i, ''));
                    }
                  }}
                />
              </div>
            ) : (
              <label className="sm:col-span-2 block">
                <span className="text-xs font-medium text-slate-300 block mb-1.5">
                  {kind === 'song'
                    ? 'Audio File (.mp3 / .m4a · over 1 minute)'
                    : 'Audio File (.mp3 / .m4a, or .wav under 20s)'}
                </span>
                <div className="flex items-center justify-between gap-4 rounded-lg border border-dashed border-emerald-500/35 bg-[#080E0C] px-4 py-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <Upload className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span className="text-sm text-slate-300 truncate">
                      {selectedFile
                        ? selectedFile.name
                        : kind === 'song'
                        ? 'Choose an .mp3 or .m4a file (> 1 min)...'
                        : 'Choose .mp3, .m4a, or .wav (< 20s)...'}
                    </span>
                  </div>
                  <input
                    type="file"
                    accept={
                      kind === 'song'
                        ? '.mp3,.m4a,audio/mpeg,audio/mp4,audio/x-m4a'
                        : '.mp3,.m4a,.wav,audio/mpeg,audio/mp4,audio/x-m4a,audio/wav,audio/x-wav'
                    }
                    onChange={(e) => void handleFileChange(e.target.files?.[0] || null, kind)}
                    className="text-xs text-slate-300 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-emerald-500/20 file:text-emerald-200 hover:file:bg-emerald-500/30 cursor-pointer"
                  />
                </div>
              </label>
            )}

            <label className={`space-y-1.5 block ${kind === 'talk' ? 'sm:col-span-2' : ''}`}>
              <span className="text-xs font-medium text-slate-300">
                {kind === 'song' ? 'Song Title' : 'Internal Talk Title (hidden publicly)'}
              </span>
              <input
                type="text"
                maxLength={100}
                value={trackTitle}
                onChange={(e) => setTrackTitle(e.target.value)}
                placeholder={kind === 'song' ? 'e.g. Midnight Emerald' : 'e.g. Studio Break Clip 1'}
                className="w-full px-3.5 py-2 rounded-lg bg-[#09100E] border border-emerald-500/25 text-sm text-white focus:outline-none focus:border-emerald-400"
              />
            </label>

            {kind === 'song' && (
              <label className="space-y-1.5 block">
                <span className="text-xs font-medium text-slate-300">Artist</span>
                <input
                  type="text"
                  maxLength={80}
                  value={artistOrHost}
                  onChange={(e) => setArtistOrHost(e.target.value)}
                  placeholder={channel.ownerName}
                  className="w-full px-3.5 py-2 rounded-lg bg-[#09100E] border border-emerald-500/25 text-sm text-white focus:outline-none focus:border-emerald-400"
                />
              </label>
            )}

            {kind === 'song' && (
              <div className="sm:col-span-2 flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-500/25 bg-[#09100E] text-xs text-emerald-200 hover:border-emerald-400 cursor-pointer">
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>{uploadCoverURL ? 'Song Picture Added' : 'Add Song Picture (Optional)'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => void handleTrackCoverPick(e.target.files?.[0] || null)}
                    className="hidden"
                  />
                </label>
                {uploadCoverURL && (
                  <button
                    type="button"
                    onClick={() => setUploadCoverURL(undefined)}
                    className="text-xs text-slate-400 hover:text-red-300 cursor-pointer"
                  >
                    Remove Picture
                  </button>
                )}
              </div>
            )}

            <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-4 pt-1">
              {kind === 'song' ? (
                <div className="flex items-center gap-4 text-sm">
                  <label className="inline-flex items-center gap-2 cursor-pointer text-slate-200">
                    <input
                      type="radio"
                      name={`vis_${kind}`}
                      checked={uploadVisibility === 'channel_only'}
                      onChange={() => setUploadVisibility('channel_only')}
                      className="accent-emerald-400"
                    />
                    <span>Just This Radio (Private)</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer text-slate-200">
                    <input
                      type="radio"
                      name={`vis_${kind}`}
                      checked={uploadVisibility === 'public'}
                      onChange={() => setUploadVisibility('public')}
                      className="accent-emerald-400"
                    />
                    <span>Publish to Song Browser</span>
                  </label>
                </div>
              ) : (
                <span className="text-xs text-slate-400">
                  Channel-specific talk segment (not listed in Song Browser)
                </span>
              )}

              <button
                type="submit"
                disabled={uploading || !selectedFile}
                className="px-5 py-2 rounded-lg rds-emerald-material text-slate-950 font-semibold text-sm hover:brightness-110 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
              >
                {uploading ? 'Uploading...' : `Upload ${kind === 'song' ? 'Song' : 'Talk'}`}
              </button>
            </div>
          </div>
        </form>

        {/* Import from Song Browser (Songs only) */}
        {kind === 'song' && showPublicImport && (
          <div className="rds-emerald-surface rounded-xl p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h3 className="font-display text-base font-semibold text-white">
                Add Songs from Dompify Song Browser
              </h3>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={publicImportQuery}
                  onChange={(e) => setPublicImportQuery(e.target.value)}
                  placeholder="Search Song Browser..."
                  className="pl-8 pr-3 py-1.5 w-full sm:w-56 rounded-lg bg-[#09100E] border border-emerald-500/20 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-400"
                />
              </div>
            </div>
            {availablePublicSongs.length === 0 ? (
              <p className="text-xs text-slate-400">
                {publicImportQuery
                  ? 'No matching public songs found.'
                  : 'All currently available public songs are already in this channel.'}
              </p>
            ) : (
              <div className="divide-y divide-emerald-500/10">
                {availablePublicSongs.map((t) => (
                  <div
                    key={t.id}
                    className="py-2.5 flex items-center justify-between gap-4 text-sm"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <SongCoverArt
                        coverImageURL={t.coverImageURL}
                        alt={t.title}
                        className="w-8 h-8 rounded-md"
                        iconClassName="w-3.5 h-3.5"
                      />
                      <div className="min-w-0">
                        <div className="font-medium text-slate-100 truncate">{t.title}</div>
                        <div className="text-xs text-slate-400 truncate">
                          {t.artistOrHost} · {formatDuration(t.durationSeconds)} · {t.playCount} streams
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void onAttachPublicTrack(t)}
                      className="px-3 py-1.5 rounded-md border border-emerald-500/30 text-xs font-medium text-emerald-200 hover:border-emerald-400 cursor-pointer shrink-0"
                    >
                      Add to Rotation
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Channel Track List with Search + Make Public / Private Later Toggle */}
        <div className="rds-emerald-surface rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-emerald-500/15 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-semibold text-white">
                {kind === 'song' ? `Channel Songs (${items.length})` : `Channel Talk Parts (${items.length})`}
              </h3>
              <span className="text-xs text-slate-400">
                Click any title to open its menu · Toggle visibility anytime
              </span>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={kind === 'song' ? songsSearchQuery : talkSearchQuery}
                onChange={(e) =>
                  kind === 'song'
                    ? setSongsSearchQuery(e.target.value)
                    : setTalkSearchQuery(e.target.value)
                }
                placeholder={kind === 'song' ? 'Search channel songs...' : 'Search channel talk parts...'}
                aria-label={kind === 'song' ? 'Search channel songs' : 'Search channel talk parts'}
                className="pl-8 pr-3 py-1.5 w-full sm:w-60 rounded-lg bg-[#09100E] border border-emerald-500/20 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-400"
              />
            </div>
          </div>

          {filteredItems.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">
              {items.length === 0
                ? `No ${kind === 'song' ? 'songs' : 'talking parts'} in this radio channel yet. Upload an .mp3/.m4a file above.`
                : `No ${kind === 'song' ? 'songs' : 'talk parts'} match "${activeQuery}".`}
            </div>
          ) : (
            <div className="divide-y divide-emerald-500/10">
              {filteredItems.map((item) => {
                const track = tracksById[item.trackId];
                if (!track) return null;
                const isOwnerTrack = track.ownerId === channel.ownerId;
                const itemActive = item.isActive !== false;
                return (
                  <div
                    key={item.id}
                    className={`px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-emerald-500/5 ${
                      !itemActive ? 'opacity-60' : ''
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {track.kind === 'song' ? (
                        <SongCoverArt
                          coverImageURL={track.coverImageURL}
                          alt={track.title}
                          className="w-10 h-10 rounded-md"
                          iconClassName="w-4 h-4"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-md bg-emerald-950/70 border border-emerald-500/25 flex items-center justify-center text-emerald-400 shrink-0">
                          <Mic className="w-4 h-4" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          {onOpenTrackMenu ? (
                            <button
                              type="button"
                              onClick={() => onOpenTrackMenu(track)}
                              className="font-medium text-sm text-slate-100 hover:text-emerald-300 hover:underline truncate block text-left cursor-pointer"
                            >
                              {track.title}
                            </button>
                          ) : (
                            <div className="font-medium text-sm text-slate-100 truncate">
                              {track.title}
                            </div>
                          )}
                          {!itemActive && (
                            <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 shrink-0">
                              Inactive
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-400 flex flex-wrap items-center gap-2 mt-0.5">
                          {track.kind === 'song' && (
                            <>
                              <span>{track.artistOrHost}</span>
                              <span aria-hidden="true">·</span>
                            </>
                          )}
                          <span className="font-mono tabular-nums">
                            {formatDuration(track.durationSeconds)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums text-emerald-300">
                            {track.playCount} streams
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {track.visibility === 'public' ? 'Public Catalog' : 'Just This Radio'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onPreviewTrack(track)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-emerald-500/15 text-emerald-200 text-xs font-medium hover:bg-emerald-500/25 cursor-pointer"
                      >
                        <Play className="w-3 h-3" />
                        Preview
                      </button>

                      <button
                        type="button"
                        onClick={() => void onTogglePlaylistItemActive(item, !itemActive)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border text-xs font-medium cursor-pointer ${
                          itemActive
                            ? 'border-amber-500/30 text-amber-200 hover:border-amber-400'
                            : 'border-emerald-500/35 text-emerald-200 hover:border-emerald-400'
                        }`}
                      >
                        <Power className="w-3 h-3" />
                        {itemActive ? 'Inactivate' : 'Activate'}
                      </button>

                      {kind === 'song' && isOwnerTrack && (
                        <button
                          type="button"
                          onClick={() =>
                            void onToggleTrackVisibility(
                              track,
                              track.visibility === 'public' ? 'channel_only' : 'public'
                            )
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-emerald-500/25 text-xs font-medium text-slate-200 hover:border-emerald-400 cursor-pointer"
                        >
                          {track.visibility === 'public' ? (
                            <>
                              <Lock className="w-3 h-3 text-slate-400" />
                              Set Private
                            </>
                          ) : (
                            <>
                              <Globe className="w-3 h-3 text-emerald-400" />
                              Make Public
                            </>
                          )}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => void onRemovePlaylistItem(item)}
                        aria-label={`Remove ${track.title}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-red-500/25 text-xs text-red-300 hover:bg-red-950/50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Remove
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6 pb-28">
      {/* Top Breadcrumb Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-emerald-500/15 pb-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-white cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            My Channels
          </button>
          <span className="text-slate-600">/</span>
          <ChannelShieldCover
            coverType={channel.coverType}
            coverImageURL={channel.coverImageURL}
            alt={channel.name}
            className="w-9 h-9 rounded-md"
          />
          <div className="min-w-0">
            {onOpenChannelMenu ? (
              <button
                type="button"
                onClick={() => onOpenChannelMenu(channel)}
                className="font-display text-lg sm:text-xl font-bold text-white hover:text-emerald-300 hover:underline truncate block text-left cursor-pointer"
              >
                {channel.name}
              </button>
            ) : (
              <h1 className="font-display text-lg sm:text-xl font-bold text-white truncate">
                {channel.name}
              </h1>
            )}
            <div className="text-xs text-slate-400 font-mono truncate">
              {channel.frequency} · {channel.isPublic ? 'Public On-Air' : 'Private Studio'}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onTuneIn(channel)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg rds-emerald-material text-slate-950 font-semibold text-xs sm:text-sm whitespace-nowrap shrink-0 hover:brightness-110 cursor-pointer"
        >
          <Play className="w-3.5 h-3.5" />
          Listen 24/7 Synced
        </button>
      </div>

      {/* Unified Dashboard File Search Bar (All / Songs / Talk) */}
      <div className="rds-emerald-surface rounded-xl p-4 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={allSearchQuery}
              onChange={(e) => {
                setAllSearchQuery(e.target.value);
                if (e.target.value.trim()) setShowAllBrowser(true);
              }}
              placeholder="Search songs, talk parts, or all channel files..."
              aria-label="Search all channel files"
              className="pl-10 pr-4 py-2 w-full rounded-lg bg-[#09100E] border border-emerald-500/25 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-400"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#09100E] border border-emerald-500/20">
              {(
                [
                  { id: 'all', label: `All (${playlistItems.length})` },
                  { id: 'song', label: `Songs (${songItems.length})` },
                  { id: 'talk', label: `Talk (${talkItems.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setAllSearchScope(tab.id);
                    setShowAllBrowser(true);
                  }}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition ${
                    allSearchScope === tab.id && (showAllBrowser || allSearchQuery.trim())
                      ? 'bg-emerald-500/20 text-emerald-200'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {(showAllBrowser || allSearchQuery.trim()) && (
              <button
                type="button"
                onClick={() => {
                  setShowAllBrowser(false);
                  setAllSearchQuery('');
                }}
                className="px-3 py-1.5 rounded-lg border border-emerald-500/20 text-xs text-slate-300 hover:text-white cursor-pointer"
              >
                Close Search
              </button>
            )}
          </div>
        </div>

        {(showAllBrowser || allSearchQuery.trim()) && (
          <div className="border-t border-emerald-500/15 pt-3">
            {allFilteredItems.length === 0 ? (
              <p className="text-xs text-slate-400 py-2">
                No channel files match your search.
              </p>
            ) : (
              <div className="divide-y divide-emerald-500/10 max-h-64 overflow-y-auto">
                {allFilteredItems.map((item) => {
                  const track = tracksById[item.trackId];
                  if (!track) return null;
                  return (
                    <div
                      key={`search_${item.id}`}
                      className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {track.kind === 'song' ? (
                          <SongCoverArt
                            coverImageURL={track.coverImageURL}
                            alt={track.title}
                            className="w-8 h-8 rounded-md"
                            iconClassName="w-3.5 h-3.5"
                          />
                        ) : (
                          <div className="w-8 h-8 rounded-md bg-emerald-950/70 border border-emerald-500/25 flex items-center justify-center text-emerald-400 shrink-0">
                            <Mic className="w-3.5 h-3.5" />
                          </div>
                        )}
                        <div className="min-w-0">
                          {onOpenTrackMenu ? (
                            <button
                              type="button"
                              onClick={() => onOpenTrackMenu(track)}
                              className="font-medium text-slate-100 hover:text-emerald-300 hover:underline truncate block text-left cursor-pointer"
                            >
                              {track.title}
                            </button>
                          ) : (
                            <div className="font-medium text-slate-100 truncate">
                              {track.title}
                            </div>
                          )}
                          <div className="text-xs text-slate-400 truncate">
                            {track.kind === 'song' ? `Song · ${track.artistOrHost}` : 'Talk'} ·{' '}
                            {formatDuration(track.durationSeconds)}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => onPreviewTrack(track)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-500/15 text-emerald-200 text-xs font-medium hover:bg-emerald-500/25 cursor-pointer"
                        >
                          <Play className="w-3 h-3" />
                          Preview
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void onTogglePlaylistItemActive(item, item.isActive === false)
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-amber-500/30 text-amber-200 text-xs font-medium hover:border-amber-400 cursor-pointer"
                        >
                          <Power className="w-3 h-3" />
                          {item.isActive === false ? 'Activate' : 'Inactivate'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void onRemovePlaylistItem(item)}
                          aria-label={`Remove ${track.title}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-red-500/25 text-xs text-red-300 hover:bg-red-950/50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Remove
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

      {/* 5-Menu Dashboard Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-[230px_1fr] gap-6 items-start">
        <aside className="rds-emerald-surface rounded-xl p-2 flex lg:flex-col gap-1 overflow-x-auto">
          {menus.map((m) => {
            const active = activeMenu === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setActiveMenu(m.id)}
                className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer transition ${
                  active
                    ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/35'
                    : 'text-slate-300 hover:text-white hover:bg-emerald-500/5 border border-transparent'
                }`}
              >
                {m.icon}
                <span>{m.label}</span>
              </button>
            );
          })}
        </aside>

        <main className="min-w-0">
          {/* 1. OVERVIEW MENU */}
          {activeMenu === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="rds-emerald-surface rounded-xl p-4">
                  <div className="text-xs text-slate-400">Active Listeners</div>
                  <div className="font-mono tabular-nums text-2xl font-bold text-white mt-1">
                    {listeners.length}
                  </div>
                </div>
                <div className="rds-emerald-surface rounded-xl p-4">
                  <div className="text-xs text-slate-400">Total Radio Plays</div>
                  <div className="font-mono tabular-nums text-2xl font-bold text-emerald-300 mt-1">
                    {channel.totalPlays.toLocaleString()}
                  </div>
                </div>
                <div className="rds-emerald-surface rounded-xl p-4">
                  <div className="text-xs text-slate-400">
                    {currentSongSourceMode === 'trending' ? 'Trending Song Pool' : 'Songs in Rotation'}
                  </div>
                  <div className="font-mono tabular-nums text-2xl font-bold text-white mt-1">
                    {currentSongSourceMode === 'trending'
                      ? `${trendingTop30Songs.length}/30`
                      : songs.length}
                  </div>
                </div>
                <div className="rds-emerald-surface rounded-xl p-4">
                  <div className="text-xs text-slate-400">Talk Parts</div>
                  <div className="font-mono tabular-nums text-2xl font-bold text-white mt-1">
                    {talks.length}
                  </div>
                </div>
              </div>

              {/* Universal 24/7 Sync Broadcast State */}
              <div className="rds-emerald-surface rounded-xl p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-lg font-semibold text-white">
                      24/7 Universal Broadcast State
                    </h2>
                    <p className="text-xs text-slate-400">
                      Every listener joining this channel hears this exact position in sync. Plays count +1 per join (5-minute cooldown).
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void onUpdateSettings({
                        name: channel.name,
                        tagline: channel.tagline,
                        genre: channel.genre,
                        frequency: channel.frequency,
                        coverType: channel.coverType,
                        coverImageURL: channel.coverImageURL,
                        isPublic: !channel.isPublic,
                        layoutPattern: channel.layoutPattern,
                        songSourceMode: currentSongSourceMode,
                        adBreakSeconds: normalizeAdBreakSeconds(channel.adBreakSeconds),
                        adSelectionMode: channel.adSelectionMode === 'selected' ? 'selected' : 'random',
                        selectedAdIds: channel.selectedAdIds || [],
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-emerald-500/30 text-xs font-medium text-slate-100 hover:border-emerald-400 cursor-pointer"
                  >
                    {channel.isPublic ? (
                      <>
                        <Lock className="w-3.5 h-3.5 text-slate-400" />
                        Set Channel Private
                      </>
                    ) : (
                      <>
                        <Globe className="w-3.5 h-3.5 text-emerald-400" />
                        Make Channel Public
                      </>
                    )}
                  </button>
                </div>

                {syncState.isEmpty || !syncState.currentSlot ? (
                  <p className="text-sm text-slate-300">
                    Upload at least one .mp3 or .m4a song or talk part in the Songs or Talk menu to start your 24/7 synced loop.
                  </p>
                ) : (
                  <div className="space-y-3 pt-2 border-t border-emerald-500/15">
                    <div className="flex items-center justify-between text-sm">
                      <div>
                        <span className="text-xs text-emerald-300 mr-2">
                          {syncState.currentSlot.kind === 'ad'
                            ? 'Now Playing Ad'
                            : syncState.currentSlot.kind === 'song'
                            ? 'Now Playing Song'
                            : 'Now Playing Talk'}
                        </span>
                        <span className="font-semibold text-white">
                          {syncState.currentSlot.track.title}
                        </span>
                      </div>
                      <span className="font-mono tabular-nums text-xs text-emerald-300">
                        {formatDuration(syncState.offsetSeconds)} / {formatDuration(syncState.durationSeconds)}
                      </span>
                    </div>

                    <div className="h-2 rounded-full bg-emerald-950/90 overflow-hidden">
                      <div
                        className="h-full bg-emerald-400 transition-[width] duration-300"
                        style={{
                          width: `${Math.min(
                            100,
                            (syncState.offsetSeconds / Math.max(1, syncState.durationSeconds)) * 100
                          )}%`,
                        }}
                      />
                    </div>

                    {syncState.nextSlot && (
                      <div className="flex items-center justify-end text-xs text-slate-400">
                        <span>
                          Next:{' '}
                          {syncState.nextSlot.kind === 'ad'
                            ? `Ad: ${syncState.nextSlot.track.title}`
                            : syncState.nextSlot.track.title}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Radio Intro Quick Card */}
              <div className="rds-emerald-surface rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-300 shrink-0">
                    <Sparkles className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-white">
                      Radio Join Intro{' '}
                      <span className="ml-1.5 text-[11px] font-mono text-emerald-300">
                        {channel.introId && (channel.introChunkCount || 0) > 0
                          ? channel.introEnabled
                            ? `Active (${formatDuration(channel.introDurationSeconds || 0)})`
                            : 'Paused'
                          : 'Not Set'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400">
                      {channel.introId && (channel.introChunkCount || 0) > 0
                        ? `"${channel.introTitle || 'Channel Intro'}" plays whenever anyone tunes into your station before joining live 24/7 audio.`
                        : 'Add a short jingle or welcome voice clip that plays every time someone joins this radio.'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveMenu('intro')}
                  className="px-3.5 py-2 rounded-lg border border-emerald-500/30 text-xs font-medium text-emerald-200 hover:border-emerald-400 cursor-pointer shrink-0"
                >
                  {channel.introId ? 'Manage Intro' : 'Add Radio Intro'}
                </button>
              </div>

              {/* Active Listeners Table */}
              <div className="rds-emerald-surface rounded-xl p-6 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-base font-semibold text-white">
                    Live Tuned Listeners
                  </h3>
                  <span className="text-xs text-slate-400 font-mono tabular-nums">
                    {listeners.length} active
                  </span>
                </div>
                {listeners.length === 0 ? (
                  <p className="text-sm text-slate-400">
                    Signed-in listeners tuned into this station appear here in real time.
                  </p>
                ) : (
                  <div className="divide-y divide-emerald-500/10 text-sm">
                    {listeners.map((l) => (
                      <div key={l.listenerId} className="py-2 flex items-center justify-between">
                        <span className="inline-flex items-center gap-2 text-slate-200">
                          <Headphones className="w-3.5 h-3.5 text-emerald-400" />
                          {l.displayName}
                        </span>
                        <span className="text-xs font-mono text-slate-400">Synced</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 2. SONGS MENU */}
          {activeMenu === 'songs' && renderUploadAndTrackManager('song')}

          {/* 3. TALK MENU */}
          {activeMenu === 'talk' && renderUploadAndTrackManager('talk')}

          {/* 4. RADIO INTRO MENU */}
          {activeMenu === 'intro' && (() => {
            const hasIntro = Boolean(channel.introId && (channel.introChunkCount || 0) > 0);
            const handleIntroFileSelect = async (file: File | null) => {
              setIntroError(null);
              setIntroNotice(null);
              if (!file) {
                setIntroFile(null);
                return;
              }
              try {
                await validateAudioUploadForRole(file, 'intro');
                setIntroFile(file);
                if (!introTitle.trim()) {
                  setIntroTitle(file.name.replace(/\.(mp3|m4a|wav)$/i, ''));
                }
              } catch (err) {
                setIntroFile(null);
                setIntroError(
                  err instanceof Error
                    ? err.message
                    : 'Radio Intro must be .mp3/.m4a up to 30s or .wav under 20s.'
                );
              }
            };

            const handleSaveIntroSubmit = async (e: React.FormEvent) => {
              e.preventDefault();
              if (!introFile) {
                setIntroError('Choose an audio file or record your mic first.');
                return;
              }
              setIntroError(null);
              setIntroNotice(null);
              setIntroBusy(true);
              try {
                await onSaveIntro(
                  introFile,
                  introTitle.trim() || `${channel.name} Intro`
                );
                setIntroFile(null);
                setIntroTitle('');
                setIntroNotice(
                  'Radio Intro saved & enabled! Every listener joining this radio will hear it first.'
                );
              } catch (err) {
                setIntroError(err instanceof Error ? err.message : 'Unable to save Radio Intro.');
              } finally {
                setIntroBusy(false);
              }
            };

            return (
              <div className="space-y-6">
                <div className="rds-emerald-surface rounded-xl p-6 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                    <div className="space-y-1">
                      <h2 className="font-display text-xl font-semibold text-white">
                        Radio Intro (Plays Every Time Someone Joins)
                      </h2>
                      <p className="text-sm text-slate-300">
                        Upload a short station intro (.mp3 or .m4a max 30s, or .wav under 20s) or record directly from your mic. Listeners hear it right when they tune in before smoothly entering your live 24/7 broadcast.
                      </p>
                    </div>
                    {hasIntro && (
                      <button
                        type="button"
                        disabled={introBusy}
                        onClick={() => {
                          setIntroError(null);
                          setIntroBusy(true);
                          void onToggleIntroEnabled(!channel.introEnabled)
                            .then(() =>
                              setIntroNotice(
                                !channel.introEnabled
                                  ? 'Radio Intro enabled for joining listeners.'
                                  : 'Radio Intro paused (audio kept saved).'
                              )
                            )
                            .catch((err) =>
                              setIntroError(
                                err instanceof Error ? err.message : 'Unable to toggle Radio Intro.'
                              )
                            )
                            .finally(() => setIntroBusy(false));
                        }}
                        className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer shrink-0 ${
                          channel.introEnabled
                            ? 'border border-amber-500/35 text-amber-200 hover:border-amber-400'
                            : 'rds-emerald-material text-slate-950'
                        }`}
                      >
                        <Power className="w-3.5 h-3.5" />
                        {channel.introEnabled ? 'Disable Intro' : 'Enable Intro'}
                      </button>
                    )}
                  </div>

                  {hasIntro ? (
                    <div className="rounded-lg border border-emerald-500/25 bg-[#080E0C] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 flex items-center justify-center shrink-0">
                          <Sparkles className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-sm text-white truncate">
                              {channel.introTitle || `${channel.name} Intro`}
                            </span>
                            <span
                              className={`text-[10px] font-mono uppercase px-1.5 py-0.5 rounded shrink-0 ${
                                channel.introEnabled
                                  ? 'bg-emerald-500/20 text-emerald-200'
                                  : 'bg-slate-800 text-slate-300'
                              }`}
                            >
                              {channel.introEnabled ? 'Enabled' : 'Disabled'}
                            </span>
                          </div>
                          <div className="text-xs text-slate-400 font-mono tabular-nums truncate mt-0.5">
                            {channel.introFileName || 'intro.mp3'} ·{' '}
                            {formatDuration(channel.introDurationSeconds || 0)}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={onPreviewIntro}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-emerald-500/15 text-emerald-200 text-xs font-medium hover:bg-emerald-500/25 cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5" />
                          Preview Intro
                        </button>
                        <button
                          type="button"
                          disabled={introBusy}
                          onClick={() => {
                            setIntroError(null);
                            setIntroBusy(true);
                            void onDeleteIntro()
                              .then(() => setIntroNotice('Removed Radio Intro.'))
                              .catch((err) =>
                                setIntroError(
                                  err instanceof Error ? err.message : 'Unable to delete intro.'
                                )
                              )
                              .finally(() => setIntroBusy(false));
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-red-500/30 text-xs text-red-300 hover:bg-red-950/50 cursor-pointer disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Remove
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-lg border border-dashed border-emerald-500/25 bg-[#080E0C] px-4 py-3 text-xs text-slate-400">
                      No Radio Intro uploaded yet. Add one below so every tuning listener hears your station welcome clip!
                    </div>
                  )}
                </div>

                <form
                  onSubmit={(e) => void handleSaveIntroSubmit(e)}
                  className="rds-emerald-surface rounded-xl p-6 space-y-4"
                >
                  <div>
                    <h3 className="font-display text-base font-semibold text-white">
                      {hasIntro ? 'Replace Radio Intro' : 'Upload or Record Radio Intro'}
                    </h3>
                    <p className="text-xs text-slate-400">
                      Accepted: .mp3 / .m4a (up to 30 seconds) or .wav (under 20 seconds).
                    </p>
                  </div>

                  {introError && (
                    <div className="flex items-start gap-2 rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-2.5 text-sm text-red-200">
                      <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-red-400" />
                      <span>{introError}</span>
                    </div>
                  )}

                  {introNotice && (
                    <div className="flex items-center gap-2 rounded-lg border border-emerald-500/35 bg-emerald-950/40 px-4 py-2.5 text-sm text-emerald-200">
                      <Check className="w-4 h-4 shrink-0 text-emerald-400" />
                      <span>{introNotice}</span>
                    </div>
                  )}

                  <div className="flex items-center gap-1 p-1 rounded-lg bg-[#080E0C] border border-emerald-500/20 w-fit">
                    <button
                      type="button"
                      onClick={() => {
                        setIntroSourceMode('file');
                        setIntroError(null);
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                        introSourceMode === 'file'
                          ? 'bg-emerald-500/20 text-emerald-200'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Upload Sound File
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIntroSourceMode('mic');
                        setIntroError(null);
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                        introSourceMode === 'mic'
                          ? 'bg-emerald-500/20 text-emerald-200'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <Mic className="w-3.5 h-3.5" />
                      Record Mic
                    </button>
                  </div>

                  {introSourceMode === 'mic' ? (
                    <MicRecorderWidget
                      preferWavUnder20s
                      fileNameBase="radio_intro"
                      helperLabel="Record your station intro jingle (under 20s saved as .wav, up to 30s saved as .mp3)."
                      hasReadyFile={Boolean(introFile)}
                      readyFileName={introFile?.name}
                      onRecordedFile={(file) => {
                        setIntroError(null);
                        setIntroNotice(null);
                        setIntroFile(file);
                        if (!introTitle.trim()) {
                          setIntroTitle(`${channel.name} Intro`);
                        }
                      }}
                    />
                  ) : (
                    <label className="block">
                      <span className="text-xs font-medium text-slate-300 block mb-1.5">
                        Intro Audio (.mp3 / .m4a max 30s, or .wav under 20s)
                      </span>
                      <div className="flex items-center justify-between gap-4 rounded-lg border border-dashed border-emerald-500/35 bg-[#080E0C] px-4 py-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <Upload className="w-4 h-4 text-emerald-400 shrink-0" />
                          <span className="text-sm text-slate-300 truncate">
                            {introFile
                              ? introFile.name
                              : 'Choose .mp3, .m4a (<=30s), or .wav (<20s)...'}
                          </span>
                        </div>
                        <input
                          type="file"
                          accept=".mp3,.m4a,.wav,audio/mpeg,audio/mp4,audio/x-m4a,audio/wav,audio/x-wav"
                          onChange={(e) => void handleIntroFileSelect(e.target.files?.[0] || null)}
                          className="text-xs text-slate-300 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-emerald-500/20 file:text-emerald-200 hover:file:bg-emerald-500/30 cursor-pointer"
                        />
                      </div>
                    </label>
                  )}

                  <label className="space-y-1.5 block">
                    <span className="text-xs font-medium text-slate-300">Intro Label</span>
                    <input
                      type="text"
                      maxLength={100}
                      value={introTitle}
                      onChange={(e) => setIntroTitle(e.target.value)}
                      placeholder={`e.g. Welcome to ${channel.name}`}
                      className="w-full px-3.5 py-2 rounded-lg bg-[#09100E] border border-emerald-500/25 text-sm text-white focus:outline-none focus:border-emerald-400"
                    />
                  </label>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={introBusy || !introFile}
                      className="px-5 py-2 rounded-lg rds-emerald-material text-slate-950 font-semibold text-sm hover:brightness-110 disabled:opacity-50 cursor-pointer"
                    >
                      {introBusy ? 'Saving Intro...' : hasIntro ? 'Replace & Enable Intro' : 'Save & Enable Intro'}
                    </button>
                  </div>
                </form>
              </div>
            );
          })()}

          {/* 5. ADS MENU */}
          {activeMenu === 'ads' && (() => {
            const currentBreakSec = normalizeAdBreakSeconds(channel.adBreakSeconds);
            const currentBreakMins = currentBreakSec / 60;
            const currentAdMode: AdSelectionMode =
              channel.adSelectionMode === 'selected' ? 'selected' : 'random';
            const selectedSet = new Set(channel.selectedAdIds || []);
            const qAd = adSearchQuery.trim().toLowerCase();
            const filteredCommunityAds = activeAds.filter((ad) => {
              if (!qAd) return true;
              return (
                ad.title.toLowerCase().includes(qAd) ||
                ad.sponsorName.toLowerCase().includes(qAd) ||
                ad.ownerName.toLowerCase().includes(qAd)
              );
            });

            const pushAdConfigUpdate = async (patch: {
              adBreakSeconds?: AdBreakDurationSeconds;
              adSelectionMode?: AdSelectionMode;
              selectedAdIds?: string[];
              layoutPattern?: PatternBlock[];
            }) => {
              setAdSaving(true);
              try {
                await onUpdateSettings({
                  name: channel.name,
                  tagline: channel.tagline,
                  genre: channel.genre,
                  frequency: channel.frequency,
                  coverType: channel.coverType,
                  coverImageURL: channel.coverImageURL,
                  isPublic: channel.isPublic,
                  layoutPattern: patch.layoutPattern ?? channel.layoutPattern,
                  songSourceMode: currentSongSourceMode,
                  adBreakSeconds: patch.adBreakSeconds ?? currentBreakSec,
                  adSelectionMode: patch.adSelectionMode ?? currentAdMode,
                  selectedAdIds: patch.selectedAdIds ?? (channel.selectedAdIds || []),
                });
              } finally {
                setAdSaving(false);
              }
            };

            return (
              <div className="rds-emerald-surface rounded-xl p-6 space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="space-y-1">
                    <h2 className="font-display text-xl font-semibold text-white">
                      Radio ADS &amp; Ad Break Controls
                    </h2>
                    <p className="text-sm text-slate-300">
                      Choose 1 minute, 3 minutes, or 5 minutes AD breaks, switch between RANDOM ADS or hand-picked ADS, or inactivate ADS anytime.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void onToggleAdsActive(channel.adsActive === false)}
                    className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer shrink-0 ${
                      channel.adsActive === false
                        ? 'rds-emerald-material text-slate-950'
                        : 'border border-amber-500/35 text-amber-200 hover:border-amber-400'
                    }`}
                  >
                    <Power className="w-3.5 h-3.5" />
                    {channel.adsActive === false ? 'Activate ADS' : 'Inactivate ADS'}
                  </button>
                </div>

                <div className="rounded-lg border border-emerald-500/20 bg-[#080E0C] p-4 flex items-start gap-3">
                  <Megaphone className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                  <div className="space-y-1 text-sm">
                    <div className="font-medium text-white">
                      {channel.adsActive === false
                        ? 'ADS Status: Inactive (Ad breaks turned off)'
                        : `ADS Status: Active · ${currentBreakMins}m Ad Break · ${
                            currentAdMode === 'selected'
                              ? `${channelAdsPool.length} Selected AD(s)`
                              : `RANDOM (${activeAds.length} Active Community ADS)`
                          }`}
                    </div>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      During every AD BREAK slot, the universal 24/7 broadcast clock plays whole community ADS (max 30s each) up to your chosen break length.
                    </p>
                  </div>
                </div>

                {/* AD Break Duration: 1 minute, 3 minutes, or 5 minutes */}
                <div className="space-y-2.5 pt-2 border-t border-emerald-500/15">
                  <h3 className="font-display text-sm font-semibold text-white">
                    AD Break Length
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    {AD_BREAK_DURATION_OPTIONS.map((opt) => {
                      const active = currentBreakSec === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          disabled={adSaving}
                          onClick={() => void pushAdConfigUpdate({ adBreakSeconds: opt.value })}
                          className={`px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer border transition ${
                            active
                              ? 'rds-emerald-material text-slate-950 border-transparent'
                              : 'border-emerald-500/25 bg-[#09100E] text-slate-200 hover:border-emerald-400'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* AD Selection Mode: RANDOM vs Selected ADS */}
                <div className="space-y-3 pt-2 border-t border-emerald-500/15">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-display text-sm font-semibold text-white">
                        AD Selection Mode
                      </h3>
                      <p className="text-xs text-slate-400">
                        Keep RANDOM to play a random active AD every break, or pick specific ADS from the community menu.
                      </p>
                    </div>
                    <div className="flex items-center gap-1 p-1 rounded-lg bg-[#09100E] border border-emerald-500/20">
                      <button
                        type="button"
                        disabled={adSaving}
                        onClick={() => void pushAdConfigUpdate({ adSelectionMode: 'random' })}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                          currentAdMode === 'random'
                            ? 'bg-emerald-500/20 text-emerald-200'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        <Shuffle className="w-3.5 h-3.5" />
                        RANDOM
                      </button>
                      <button
                        type="button"
                        disabled={adSaving}
                        onClick={() => void pushAdConfigUpdate({ adSelectionMode: 'selected' })}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                          currentAdMode === 'selected'
                            ? 'bg-emerald-500/20 text-emerald-200'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        Selected ADS ({selectedSet.size})
                      </button>
                    </div>
                  </div>

                  {currentAdMode === 'selected' && (
                    <div className="rounded-lg border border-emerald-500/20 bg-[#080E0C] p-4 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <span className="text-xs font-medium text-slate-200">
                          Choose Community ADS ({selectedSet.size} / 20 selected)
                        </span>
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="search"
                            value={adSearchQuery}
                            onChange={(e) => setAdSearchQuery(e.target.value)}
                            placeholder="Filter active ADS..."
                            className="pl-8 pr-3 py-1 w-full sm:w-52 rounded-md bg-[#09100E] border border-emerald-500/20 text-xs text-white focus:outline-none focus:border-emerald-400"
                          />
                        </div>
                      </div>

                      {filteredCommunityAds.length === 0 ? (
                        <p className="text-xs text-slate-400">
                          {activeAds.length === 0
                            ? 'No active community ADS uploaded yet.'
                            : 'No active ADS match your filter.'}
                        </p>
                      ) : (
                        <div className="divide-y divide-emerald-500/10 max-h-64 overflow-y-auto">
                          {filteredCommunityAds.map((ad) => {
                            const isSelected = selectedSet.has(ad.id);
                            return (
                              <div
                                key={ad.id}
                                className="py-2 flex items-center justify-between gap-3 text-xs"
                              >
                                <div className="min-w-0">
                                  <div className="font-medium text-slate-100 truncate">
                                    {ad.title}
                                  </div>
                                  <div className="text-slate-400 truncate">
                                    {ad.sponsorName} · By {ad.ownerName} ·{' '}
                                    {formatDuration(ad.durationSeconds)}
                                  </div>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => onPlayAd(ad)}
                                    className="px-2 py-1 rounded bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25 cursor-pointer"
                                  >
                                    Preview
                                  </button>
                                  <button
                                    type="button"
                                    disabled={adSaving || (!isSelected && selectedSet.size >= 20)}
                                    onClick={() => {
                                      const cur = channel.selectedAdIds || [];
                                      const next = isSelected
                                        ? cur.filter((id) => id !== ad.id)
                                        : [...cur, ad.id].slice(0, 20);
                                      void pushAdConfigUpdate({ selectedAdIds: next });
                                    }}
                                    className={`px-2.5 py-1 rounded border font-medium cursor-pointer ${
                                      isSelected
                                        ? 'border-red-500/35 text-red-300 hover:bg-red-950/40'
                                        : 'border-emerald-500/35 text-emerald-200 hover:border-emerald-400'
                                    }`}
                                  >
                                    {isSelected ? 'Remove' : 'Add'}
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

                {/* Scheduled Ad Break Slots List */}
                <div className="space-y-3 pt-2 border-t border-emerald-500/15">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-base font-semibold text-white">
                      Ad Break Slots in Pattern (
                      {channel.layoutPattern.filter((b) => b === 'ad_break').length})
                    </h3>
                    {channel.layoutPattern.length < 12 && (
                      <button
                        type="button"
                        disabled={adSaving}
                        onClick={() =>
                          void pushAdConfigUpdate({
                            layoutPattern: [...channel.layoutPattern, 'ad_break'],
                          })
                        }
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-emerald-500/30 text-xs font-medium text-emerald-200 hover:border-emerald-400 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add {currentBreakMins}m Ad Break
                      </button>
                    )}
                  </div>

                  {channel.layoutPattern.filter((b) => b === 'ad_break').length === 0 ? (
                    <p className="text-xs text-slate-400">
                      No AD BREAK blocks in your private broadcast timeline.
                    </p>
                  ) : (
                    <div className="divide-y divide-emerald-500/10">
                      {channel.layoutPattern.map((block, idx) => {
                        if (block !== 'ad_break') return null;
                        return (
                          <div
                            key={`ad_slot_${idx}`}
                            className="py-2.5 flex items-center justify-between gap-3 text-sm"
                          >
                            <div className="flex items-center gap-2.5">
                              <Megaphone className="w-4 h-4 text-emerald-400" />
                              <div>
                                <div className="font-medium text-slate-100">
                                  Pattern Slot #{idx + 1} · {currentBreakMins}m Ad Break
                                </div>
                                <div className="text-xs text-slate-400">
                                  {channel.adsActive === false
                                    ? 'Inactive'
                                    : currentAdMode === 'selected'
                                    ? `Active (Selected ADS: ${channelAdsPool.length})`
                                    : 'Active (RANDOM Community ADS)'}
                                </div>
                              </div>
                            </div>

                            {channel.layoutPattern.length > 1 && (
                              <button
                                type="button"
                                disabled={adSaving}
                                onClick={() =>
                                  void pushAdConfigUpdate({
                                    layoutPattern: channel.layoutPattern.filter(
                                      (_, i) => i !== idx
                                    ),
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-red-500/25 text-xs text-red-300 hover:bg-red-950/50 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                Remove
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

          {/* 5. SETTINGS MENU */}
          {activeMenu === 'settings' && (
            <form onSubmit={handleSaveSettings} className="space-y-6">
              <div className="rds-emerald-surface rounded-xl p-6 space-y-5">
                <h2 className="font-display text-lg font-semibold text-white">
                  Channel Identity &amp; Visibility
                </h2>

                {settingsErrorMsg && (
                  <div className="rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-2.5 text-sm text-red-200">
                    {settingsErrorMsg}
                  </div>
                )}

                {settingsSavedMsg && (
                  <div className="rounded-lg border border-emerald-500/35 bg-emerald-950/40 px-4 py-2.5 text-sm text-emerald-200">
                    {settingsSavedMsg}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="space-y-1.5 block">
                    <span className="text-xs font-medium text-slate-300">Channel Name</span>
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={64}
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-lg bg-[#09100E] border border-emerald-500/25 text-sm text-white focus:outline-none focus:border-emerald-400"
                    />
                  </label>

                  <label className="space-y-1.5 block">
                    <span className="text-xs font-medium text-slate-300">Frequency</span>
                    <input
                      type="text"
                      required
                      maxLength={16}
                      value={editFrequency}
                      onChange={(e) => setEditFrequency(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-lg bg-[#09100E] border border-emerald-500/25 text-sm font-mono text-white focus:outline-none focus:border-emerald-400"
                    />
                  </label>

                  <label className="space-y-1.5 block sm:col-span-2">
                    <span className="text-xs font-medium text-slate-300">Tagline</span>
                    <input
                      type="text"
                      maxLength={140}
                      value={editTagline}
                      onChange={(e) => setEditTagline(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-lg bg-[#09100E] border border-emerald-500/25 text-sm text-white focus:outline-none focus:border-emerald-400"
                    />
                  </label>

                  <label className="space-y-1.5 block">
                    <span className="text-xs font-medium text-slate-300">Genre</span>
                    <select
                      value={editGenre}
                      onChange={(e) => setEditGenre(e.target.value as RadioGenre)}
                      className="w-full px-3.5 py-2 rounded-lg bg-[#09100E] border border-emerald-500/25 text-sm text-white focus:outline-none focus:border-emerald-400"
                    >
                      {RADIO_GENRES.map((g) => (
                        <option key={g} value={g}>
                          {g}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="space-y-1.5 block">
                    <span className="text-xs font-medium text-slate-300">Shield Cover Style</span>
                    <select
                      value={editCover}
                      onChange={(e) => setEditCover(e.target.value as CoverType)}
                      className="w-full px-3.5 py-2 rounded-lg bg-[#09100E] border border-emerald-500/25 text-sm text-white focus:outline-none focus:border-emerald-400"
                    >
                      <option value="emerald_shield">Emerald Hex Shield</option>
                      <option value="podcast_mic">Podcast Condenser Mic</option>
                      <option value="hex_grid">Obsidian Hex Array</option>
                    </select>
                  </label>

                  <label className="space-y-1.5 block">
                    <span className="text-xs font-medium text-slate-300">AD Break Duration</span>
                    <select
                      value={editAdBreakSeconds}
                      onChange={(e) =>
                        setEditAdBreakSeconds(normalizeAdBreakSeconds(e.target.value))
                      }
                      className="w-full px-3.5 py-2 rounded-lg bg-[#09100E] border border-emerald-500/25 text-sm text-white focus:outline-none focus:border-emerald-400"
                    >
                      {AD_BREAK_DURATION_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>

                    <label className="space-y-1.5 block">
                    <span className="text-xs font-medium text-slate-300">AD Playback Pool</span>
                    <select
                      value={editAdSelectionMode}
                      onChange={(e) =>
                        setEditAdSelectionMode(
                          e.target.value === 'selected' ? 'selected' : 'random'
                        )
                      }
                      className="w-full px-3.5 py-2 rounded-lg bg-[#09100E] border border-emerald-500/25 text-sm text-white focus:outline-none focus:border-emerald-400"
                    >
                      <option value="random">RANDOM (Pick a random active AD)</option>
                      <option value="selected">Selected ADS Only</option>
                    </select>
                  </label>

                  <label className="space-y-1.5 block sm:col-span-2">
                    <span className="text-xs font-medium text-slate-300">Song Rotation Mode</span>
                    <select
                      value={editSongSourceMode}
                      onChange={(e) => setEditSongSourceMode(normalizeSongSourceMode(e.target.value))}
                      className="w-full px-3.5 py-2 rounded-lg bg-[#09100E] border border-emerald-500/25 text-sm text-white focus:outline-none focus:border-emerald-400"
                    >
                      <option value="playlist">My Channel Songs (Use songs added to this channel)</option>
                      <option value="trending">Trending (Play Top 30 public songs randomly · Last 7 Days streams)</option>
                    </select>
                  </label>

                  <div className="sm:col-span-2 flex flex-wrap items-center gap-4 pt-1">
                    <ChannelShieldCover
                      coverType={editCover}
                      coverImageURL={editCoverImageURL}
                      alt={editName}
                      className="w-16 h-16 rounded-lg"
                    />
                    <div className="flex flex-wrap items-center gap-2.5">
                      <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-emerald-500/30 bg-[#09100E] text-xs font-medium text-emerald-200 hover:border-emerald-400 cursor-pointer">
                        <Camera className="w-3.5 h-3.5" />
                        <span>{editCoverImageURL ? 'Change Channel Picture' : 'Upload Channel Picture'}</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={(e) => void handleChannelCoverPick(e.target.files?.[0] || null)}
                          className="hidden"
                        />
                      </label>
                      {editCoverImageURL && (
                        <button
                          type="button"
                          onClick={() => setEditCoverImageURL(undefined)}
                          className="text-xs text-slate-400 hover:text-red-300 cursor-pointer"
                        >
                          Remove Picture
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <label className="inline-flex items-center gap-2.5 text-sm text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editPublic}
                    onChange={(e) => setEditPublic(e.target.checked)}
                    className="accent-emerald-400 w-4 h-4"
                  />
                  <span>Publicly listed on Dompify Discover (uncheck to keep private)</span>
                </label>
              </div>

              {/* Recurring Broadcast Layout Pattern Editor (Private to Channel Owner) */}
              <div className="rds-emerald-surface rounded-xl p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-lg font-semibold text-white">
                      Private Broadcast Timeline Automation
                    </h3>
                    <p className="text-xs text-slate-400">
                      Private to your studio (not displayed publicly on radio cards). Repeats 24/7 with {editAdBreakSeconds / 60}m AD breaks.
                    </p>
                  </div>
                  <span className="font-mono text-xs text-emerald-300">
                    {editPattern.length} / 12 blocks
                  </span>
                </div>

                {/* Quick Presets */}
                <div className="flex flex-wrap gap-2">
                  {QUICK_PATTERNS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => setEditPattern([...preset.blocks])}
                      className="px-3 py-1.5 rounded-lg border border-emerald-500/25 bg-[#09100E] hover:border-emerald-400 text-xs text-slate-200 cursor-pointer"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                {/* Current Pattern Blocks */}
                <div className="flex flex-wrap items-center gap-2 pt-2">
                  {editPattern.map((block, idx) => (
                    <div
                      key={`${block}_${idx}`}
                      className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-emerald-500/30 bg-[#0A1310] text-xs font-medium text-slate-100"
                    >
                      <ArrowUpDown className="w-3 h-3 text-emerald-400" />
                      <span>
                        {idx + 1}.{' '}
                        {block === 'song'
                          ? 'Song'
                          : block === 'talk'
                          ? 'Talk'
                          : `${editAdBreakSeconds / 60}m Ad Break`}
                      </span>
                      {editPattern.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setEditPattern((prev) => prev.filter((_, i) => i !== idx))
                          }
                          aria-label="Remove pattern block"
                          className="text-slate-400 hover:text-red-300 cursor-pointer ml-1"
                        >
                          ×
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                {/* Add Block Controls */}
                {editPattern.length < 12 && (
                  <div className="flex flex-wrap items-center gap-2 pt-2">
                    <span className="text-xs text-slate-400 mr-1">Append block:</span>
                    <button
                      type="button"
                      onClick={() => setEditPattern((prev) => [...prev, 'song'])}
                      className="px-3 py-1.5 rounded-md bg-emerald-500/15 text-emerald-200 text-xs font-medium hover:bg-emerald-500/25 cursor-pointer"
                    >
                      + Song
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditPattern((prev) => [...prev, 'talk'])}
                      className="px-3 py-1.5 rounded-md bg-emerald-500/15 text-emerald-200 text-xs font-medium hover:bg-emerald-500/25 cursor-pointer"
                    >
                      + Talk
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditPattern((prev) => [...prev, 'ad_break'])}
                      className="px-3 py-1.5 rounded-md border border-emerald-500/25 text-slate-200 text-xs font-medium hover:border-emerald-400 cursor-pointer"
                    >
                      + {editAdBreakSeconds / 60}m Ad Break
                    </button>
                  </div>
                )}

                <div className="pt-4 border-t border-emerald-500/15 flex flex-wrap items-center justify-between gap-4">
                  <button
                    type="submit"
                    disabled={savingSettings}
                    className="px-5 py-2.5 rounded-lg rds-emerald-material text-slate-950 font-semibold text-sm hover:brightness-110 disabled:opacity-50 cursor-pointer"
                  >
                    {savingSettings ? 'Saving...' : 'Save Channel Settings'}
                  </button>

                  {!confirmDelete ? (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      className="text-xs text-red-400 hover:text-red-300 cursor-pointer"
                    >
                      Delete Channel
                    </button>
                  ) : (
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-red-300">Confirm permanent delete?</span>
                      <button
                        type="button"
                        disabled={deletingChannel}
                        onClick={() => {
                          setDeletingChannel(true);
                          setSettingsErrorMsg(null);
                          void Promise.resolve(onDeleteChannel())
                            .catch((err) => {
                              setSettingsErrorMsg(
                                err instanceof Error ? err.message : 'Unable to delete channel.'
                              );
                            })
                            .finally(() => {
                              setDeletingChannel(false);
                            });
                        }}
                        className="px-3 py-1.5 rounded-md bg-red-600 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {deletingChannel ? 'Deleting...' : 'Yes, Delete'}
                      </button>
                      <button
                        type="button"
                        disabled={deletingChannel}
                        onClick={() => setConfirmDelete(false)}
                        className="text-xs text-slate-400 hover:text-white cursor-pointer disabled:opacity-50"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </form>
          )}
        </main>
      </div>
    </div>
  );
}
