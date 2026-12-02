import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowUpDown,
  BarChart3,
  Camera,
  Check,
  FastForward,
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
  Trash2,
  Upload,
} from 'lucide-react';
import { validateAudioFileFormat } from '../lib/audioValidator';
import { formatDuration } from '../lib/cooldowns';
import { computeUniversalSyncState } from '../lib/universalSync';
import { compressSquareImageToDataUrl } from '../services/rdsService';
import {
  normalizeRadioGenre,
  RADIO_GENRES,
  type AudioTrack,
  type ChannelListener,
  type CoverType,
  type PatternBlock,
  type PlaylistItem,
  type RadioChannel,
  type RadioGenre,
  type TrackKind,
  type TrackVisibility,
} from '../types/rds';
import { ChannelShieldCover, SongCoverArt } from './HexShieldArt';

export type DashboardMenu = 'overview' | 'songs' | 'talk' | 'ads' | 'settings';

interface ChannelDashboardProps {
  channel: RadioChannel;
  playlistItems: PlaylistItem[];
  tracksById: Record<string, AudioTrack>;
  publicTracks: AudioTrack[];
  listeners: ChannelListener[];
  nowMs: number;
  onBack: () => void;
  onTuneIn: (channel: RadioChannel) => void;
  onPreviewTrack: (track: AudioTrack) => void;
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
  }) => Promise<void>;
  onDeleteChannel: () => Promise<void>;
}

const QUICK_PATTERNS: { label: string; blocks: PatternBlock[] }[] = [
  {
    label: 'Song · Talk · Song · 1m Ad Break',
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
  listeners,
  nowMs,
  onBack,
  onTuneIn,
  onPreviewTrack,
  onOpenTrackMenu,
  onOpenChannelMenu,
  onUploadTrack,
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

  // Public library import panel toggle
  const [showPublicImport, setShowPublicImport] = useState(false);

  // Settings form state
  const [editName, setEditName] = useState(channel.name);
  const [editTagline, setEditTagline] = useState(channel.tagline);
  const [editGenre, setEditGenre] = useState<RadioGenre>(normalizeRadioGenre(channel.genre));
  const [editFrequency, setEditFrequency] = useState(channel.frequency);
  const [editCover, setEditCover] = useState<CoverType>(channel.coverType);
  const [editCoverImageURL, setEditCoverImageURL] = useState<string | undefined>(channel.coverImageURL);
  const [editPublic, setEditPublic] = useState(channel.isPublic);
  const [editPattern, setEditPattern] = useState<PatternBlock[]>(channel.layoutPattern);
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsSavedMsg, setSettingsSavedMsg] = useState<string | null>(null);
  const [settingsErrorMsg, setSettingsErrorMsg] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setEditName(channel.name);
    setEditTagline(channel.tagline);
    setEditGenre(normalizeRadioGenre(channel.genre));
    setEditFrequency(channel.frequency);
    setEditCover(channel.coverType);
    setEditCoverImageURL(channel.coverImageURL);
    setEditPublic(channel.isPublic);
    setEditPattern(channel.layoutPattern);
  }, [channel.id, channel.updatedAtMs]);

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

  const syncState = useMemo(
    () =>
      computeUniversalSyncState(
        songs,
        talks,
        channel.layoutPattern,
        nowMs,
        channel.id,
        channel.adsActive !== false
      ),
    [songs, talks, channel.layoutPattern, nowMs, channel.id, channel.adsActive]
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
        track.artistOrHost.toLowerCase().includes(q) ||
        track.fileName.toLowerCase().includes(q)
      );
    });
  }, [playlistItems, tracksById, allSearchQuery, allSearchScope]);

  const handleFileChange = (file: File | null) => {
    setUploadError(null);
    setUploadNotice(null);
    if (!file) {
      setSelectedFile(null);
      return;
    }
    const check = validateAudioFileFormat(file);
    if (!check.ok) {
      setSelectedFile(null);
      setUploadError(check.error || 'Only .mp3 and .m4a files are allowed.');
      return;
    }
    setSelectedFile(file);
    if (!trackTitle.trim()) {
      setTrackTitle(file.name.replace(/\.(mp3|m4a)$/i, ''));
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
      setUploadError('Select a .mp3 or .m4a audio file first.');
      return;
    }
    setUploading(true);
    try {
      await onUploadTrack(
        selectedFile,
        kind,
        trackTitle.trim() || selectedFile.name.replace(/\.(mp3|m4a)$/i, ''),
        artistOrHost.trim() || channel.ownerName,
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
        {/* Upload Panel (.mp3 / .m4a ONLY, NO .WAV) */}
        <form
          onSubmit={(e) => void handleUploadSubmit(kind, e)}
          className="rds-emerald-surface rounded-xl p-6 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-semibold text-white">
                {kind === 'song' ? 'Upload Song (.mp3 or .m4a)' : 'Upload Talking Part (.mp3 or .m4a)'}
              </h2>
              <p className="text-xs text-slate-400">
                {kind === 'song'
                  ? 'Accepted formats: .mp3 and .m4a only. .wav files are strictly rejected.'
                  : 'Talk parts are exclusive to this radio channel. Accepted: .mp3 and .m4a only (NO .wav).'}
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
            <label className="sm:col-span-2 block">
              <span className="text-xs font-medium text-slate-300 block mb-1.5">
                Audio File (.mp3 / .m4a — NO .wav)
              </span>
              <div className="flex items-center justify-between gap-4 rounded-lg border border-dashed border-emerald-500/35 bg-[#080E0C] px-4 py-3">
                <div className="flex items-center gap-3 min-w-0">
                  <Upload className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="text-sm text-slate-300 truncate">
                    {selectedFile ? selectedFile.name : 'Choose an .mp3 or .m4a file...'}
                  </span>
                </div>
                <input
                  type="file"
                  accept=".mp3,.m4a,audio/mpeg,audio/mp4,audio/x-m4a"
                  onChange={(e) => handleFileChange(e.target.files?.[0] || null)}
                  className="text-xs text-slate-300 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-emerald-500/20 file:text-emerald-200 hover:file:bg-emerald-500/30 cursor-pointer"
                />
              </div>
            </label>

            <label className="space-y-1.5 block">
              <span className="text-xs font-medium text-slate-300">
                {kind === 'song' ? 'Song Title' : 'Segment Title'}
              </span>
              <input
                type="text"
                maxLength={100}
                value={trackTitle}
                onChange={(e) => setTrackTitle(e.target.value)}
                placeholder={kind === 'song' ? 'e.g. Midnight Emerald' : 'e.g. Morning Studio Intro'}
                className="w-full px-3.5 py-2 rounded-lg bg-[#09100E] border border-emerald-500/25 text-sm text-white focus:outline-none focus:border-emerald-400"
              />
            </label>

            <label className="space-y-1.5 block">
              <span className="text-xs font-medium text-slate-300">
                {kind === 'song' ? 'Artist' : 'Host / Speaker'}
              </span>
              <input
                type="text"
                maxLength={80}
                value={artistOrHost}
                onChange={(e) => setArtistOrHost(e.target.value)}
                placeholder={channel.ownerName}
                className="w-full px-3.5 py-2 rounded-lg bg-[#09100E] border border-emerald-500/25 text-sm text-white focus:outline-none focus:border-emerald-400"
              />
            </label>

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
                Add Songs from RDS Song Browser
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
                          <span>{track.artistOrHost}</span>
                          <span aria-hidden="true">·</span>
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
                            {track.kind === 'song' ? 'Song' : 'Talk'} · {track.artistOrHost} ·{' '}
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
                    {Math.max(channel.activeListeners, listeners.length)}
                  </div>
                </div>
                <div className="rds-emerald-surface rounded-xl p-4">
                  <div className="text-xs text-slate-400">Total Radio Plays</div>
                  <div className="font-mono tabular-nums text-2xl font-bold text-emerald-300 mt-1">
                    {channel.totalPlays.toLocaleString()}
                  </div>
                </div>
                <div className="rds-emerald-surface rounded-xl p-4">
                  <div className="text-xs text-slate-400">Songs in Rotation</div>
                  <div className="font-mono tabular-nums text-2xl font-bold text-white mt-1">
                    {songs.length}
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
                        isPublic: !channel.isPublic,
                        layoutPattern: channel.layoutPattern,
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
                          {syncState.currentSlot.kind === 'song' ? 'Now Playing Song' : 'Now Playing Talk'}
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

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                      <span>
                        Pattern: {channel.layoutPattern.map((b) => (b === 'ad_break' ? 'AD BREAK (Auto-Skip)' : b.toUpperCase())).join(' → ')}
                      </span>
                      {syncState.nextSlot && (
                        <span>Next: {syncState.nextSlot.track.title}</span>
                      )}
                    </div>
                  </div>
                )}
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

          {/* 4. ADS MENU */}
          {activeMenu === 'ads' && (
            <div className="rds-emerald-surface rounded-xl p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="space-y-1">
                  <h2 className="font-display text-xl font-semibold text-white">
                    AD MENU &amp; Ad Break Controls
                  </h2>
                  <p className="text-sm text-slate-300">
                    Manage AD BREAK slots in your channel pattern or temporarily inactivate all ADS without deleting your pattern slots.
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
                <FastForward className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                <div className="space-y-1 text-sm">
                  <div className="font-medium text-white">
                    {channel.adsActive === false
                      ? 'ADS Status: Inactive (Ad breaks disabled)'
                      : 'ADS Status: Active (Auto-Skipping until Public AD MENU launches)'}
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    You can Inactivate ADS globally above or remove individual AD BREAK blocks from your broadcast pattern below.
                  </p>
                </div>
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
                      onClick={() =>
                        void onUpdateSettings({
                          name: channel.name,
                          tagline: channel.tagline,
                          genre: channel.genre,
                          frequency: channel.frequency,
                          coverType: channel.coverType,
                          coverImageURL: channel.coverImageURL,
                          isPublic: channel.isPublic,
                          layoutPattern: [...channel.layoutPattern, 'ad_break'],
                        })
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-emerald-500/30 text-xs font-medium text-emerald-200 hover:border-emerald-400 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add 1m Ad Break
                    </button>
                  )}
                </div>

                {channel.layoutPattern.filter((b) => b === 'ad_break').length === 0 ? (
                  <p className="text-xs text-slate-400">
                    No AD BREAK blocks in your broadcast pattern.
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
                                Pattern Slot #{idx + 1} · 1m Ad Break
                              </div>
                              <div className="text-xs text-slate-400">
                                {channel.adsActive === false ? 'Inactive' : 'Active (Auto-Skip)'}
                              </div>
                            </div>
                          </div>

                          {channel.layoutPattern.length > 1 && (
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
                                  isPublic: channel.isPublic,
                                  layoutPattern: channel.layoutPattern.filter((_, i) => i !== idx),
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
          )}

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
                  <span>Publicly listed on RDS Discover (uncheck to keep private)</span>
                </label>
              </div>

              {/* Recurring Broadcast Layout Pattern Editor */}
              <div className="rds-emerald-surface rounded-xl p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-lg font-semibold text-white">
                      Recurring Broadcast Layout Pattern
                    </h3>
                    <p className="text-xs text-slate-400">
                      This pattern repeats 24/7. AD BREAK blocks automatically skip forward for now.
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
                          : '1m Ad Break (Skip)'}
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
                      + 1m Ad Break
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
                        onClick={() => void onDeleteChannel()}
                        className="px-3 py-1.5 rounded-md bg-red-600 text-white text-xs font-semibold cursor-pointer"
                      >
                        Yes, Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(false)}
                        className="text-xs text-slate-400 hover:text-white cursor-pointer"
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
