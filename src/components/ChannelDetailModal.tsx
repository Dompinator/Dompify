import React, { useEffect, useState } from 'react';
import { ArrowRight, Camera, Check, Crown, Globe, Headphones, Heart, Lock, Play, Trash2, X } from 'lucide-react';
import { compressSquareImageToDataUrl } from '../services/rdsService';
import {
  AD_BREAK_DURATION_OPTIONS,
  normalizeAdBreakSeconds,
  normalizeRadioGenre,
  normalizeSongSourceMode,
  RADIO_GENRES,
  type AdBreakDurationSeconds,
  type AdSelectionMode,
  type CoverType,
  type PatternBlock,
  type RadioChannel,
  type RadioGenre,
  type SongSourceMode,
  type UserProfile,
} from '../types/rds';
import { ChannelShieldCover, CreatorBadgeIcon } from './HexShieldArt';
import { ShareButton } from './ShareButton';
import { ProfileAvatarBubble } from './SidebarLayout';

interface ChannelDetailModalProps {
  channel: RadioChannel | null;
  creatorProfile: UserProfile | null;
  isOwner: boolean;
  viewerIsDompinator?: boolean;
  isFavorite?: boolean;
  trueListenerCount?: number;
  onClose: () => void;
  onOpenCreatorProfile: (creatorId: string) => void;
  onTuneIn: (channel: RadioChannel) => void;
  onToggleFavorite?: (channel: RadioChannel) => void;
  onOpenDashboard: (channelId: string) => void;
  onRequestDeleteChannel?: (channel: RadioChannel) => void;
  onUpdateChannel: (
    channel: RadioChannel,
    updates: {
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
    }
  ) => Promise<void>;
}

export function ChannelDetailModal({
  channel,
  creatorProfile,
  isOwner,
  viewerIsDompinator = false,
  isFavorite = false,
  trueListenerCount,
  onClose,
  onOpenCreatorProfile,
  onTuneIn,
  onToggleFavorite,
  onOpenDashboard,
  onRequestDeleteChannel,
  onUpdateChannel,
}: ChannelDetailModalProps) {
  const [name, setName] = useState('');
  const [frequency, setFrequency] = useState('');
  const [genre, setGenre] = useState<RadioGenre>('Electronic');
  const [tagline, setTagline] = useState('');
  const [adBreakSeconds, setAdBreakSeconds] = useState<AdBreakDurationSeconds>(60);
  const [adSelectionMode, setAdSelectionMode] = useState<AdSelectionMode>('random');
  const [songSourceMode, setSongSourceMode] = useState<SongSourceMode>('playlist');
  const [isPublic, setIsPublic] = useState(true);
  const [coverDraft, setCoverDraft] = useState<string | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!channel) return;
    setName(channel.name);
    setFrequency(channel.frequency);
    setGenre(normalizeRadioGenre(channel.genre));
    setTagline(channel.tagline);
    setAdBreakSeconds(normalizeAdBreakSeconds(channel.adBreakSeconds));
    setAdSelectionMode(channel.adSelectionMode === 'selected' ? 'selected' : 'random');
    setSongSourceMode(normalizeSongSourceMode(channel.songSourceMode));
    setIsPublic(channel.isPublic);
    setCoverDraft(channel.coverImageURL);
    setErrorMsg(null);
    setSavedMsg(null);
  }, [channel]);

  if (!channel) return null;

  const creatorName = creatorProfile?.username || channel.ownerName;
  const creatorPhoto = creatorProfile?.photoURL;

  const handleCoverPick = async (file: File | null) => {
    if (!file) return;
    setErrorMsg(null);
    try {
      const dataUrl = await compressSquareImageToDataUrl(file, 192);
      setCoverDraft(dataUrl);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to process image.');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) {
      setErrorMsg('Channel name must be at least 2 characters.');
      return;
    }
    setErrorMsg(null);
    setSavedMsg(null);
    setSaving(true);
    try {
      await onUpdateChannel(channel, {
        name: name.trim(),
        tagline: tagline.trim(),
        genre,
        frequency: frequency.trim() || channel.frequency,
        coverType: channel.coverType,
        coverImageURL: coverDraft ?? '',
        isPublic,
        layoutPattern: channel.layoutPattern,
        songSourceMode,
        adBreakSeconds,
        adSelectionMode,
      });
      setSavedMsg('Radio channel updated.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update channel.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={channel.name}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="rds-emerald-surface rounded-2xl max-w-lg w-full p-6 space-y-5 my-8 relative">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close channel menu"
          className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Channel Header */}
        <div className="flex items-start gap-4 pr-6">
          <ChannelShieldCover
            coverType={channel.coverType}
            coverImageURL={isOwner && !channel.isStarterDemo ? coverDraft : channel.coverImageURL}
            alt={channel.name}
            className="w-20 h-20 rounded-xl"
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-xs text-emerald-300 font-medium">
              <span className="font-mono">{channel.frequency}</span>
              <span aria-hidden="true">·</span>
              <span>{channel.genre}</span>
            </div>
            <h2 className="font-display text-xl font-bold text-white mt-0.5 truncate">
              {channel.name}
            </h2>
            <p className="text-xs text-slate-300 mt-1 line-clamp-2">
              {channel.tagline || '24/7 synchronized Dompify radio broadcast.'}
            </p>
            <div className="flex flex-wrap items-center gap-2.5 font-mono tabular-nums text-xs text-slate-400 mt-2">
              <span className="inline-flex items-center gap-1" title="Live active listeners">
                <Headphones className="w-3.5 h-3.5 text-emerald-400" />
                {trueListenerCount ?? channel.activeListeners}
              </span>
              <span aria-hidden="true">·</span>
              <span className="text-emerald-300">
                {channel.totalPlays.toLocaleString()} plays
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                {channel.isPublic ? (
                  <>
                    <Globe className="w-3 h-3 text-emerald-400" />
                    Public
                  </>
                ) : (
                  <>
                    <Lock className="w-3 h-3 text-slate-400" />
                    Private
                  </>
                )}
              </span>
            </div>
          </div>
        </div>

        {/* Creator Profile & Tune In */}
        <div className="rounded-xl border border-emerald-500/20 bg-[#080E0C] p-4 flex items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="text-xs text-slate-400">Hosted by</div>
            <button
              type="button"
              onClick={() => onOpenCreatorProfile(channel.ownerId)}
              className="inline-flex items-center gap-2.5 text-left group cursor-pointer"
            >
              <ProfileAvatarBubble
                photoURL={creatorPhoto}
                username={creatorName}
                sizeClass="w-8 h-8"
              />
              <div>
                <div className="flex items-center gap-1.5 text-sm font-semibold text-white group-hover:text-emerald-300 transition">
                  <span>{creatorName}</span>
                  {creatorProfile?.planTier === 'pro' && (
                    <Crown className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  )}
                  <CreatorBadgeIcon totalStreams={creatorProfile?.totalStreams || 0} size={16} />
                </div>
                <div className="text-[11px] text-slate-400">Open broadcaster profile</div>
              </div>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <ShareButton type="radio" id={channel.id} itemName={channel.name} />
            {(isOwner || viewerIsDompinator) && !channel.isStarterDemo && onRequestDeleteChannel && (
              <button
                type="button"
                onClick={() => onRequestDeleteChannel(channel)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-red-500/35 text-xs font-semibold text-red-300 hover:bg-red-950/50 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete
              </button>
            )}
            {onToggleFavorite && (
              <div className="inline-flex items-center gap-1.5">
                <span
                  className="text-xs font-mono font-semibold tabular-nums text-slate-300"
                  title={`${(channel.followerCount ?? 0).toLocaleString()} likes`}
                >
                  {(channel.followerCount ?? 0).toLocaleString()}
                </span>
                <button
                  type="button"
                  onClick={() => onToggleFavorite(channel)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium cursor-pointer ${
                    isFavorite
                      ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-200'
                      : 'border-emerald-500/25 bg-[#0B1210] text-slate-300 hover:border-emerald-400'
                  }`}
                >
                  <Heart className={`w-3.5 h-3.5 ${isFavorite ? 'fill-emerald-400 text-emerald-400' : ''}`} />
                  <span>{isFavorite ? 'Following' : 'Follow'}</span>
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={() => onTuneIn(channel)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg rds-emerald-material text-slate-950 font-semibold text-xs hover:brightness-110 cursor-pointer shrink-0"
            >
              <Play className="w-3.5 h-3.5" />
              Tune In
            </button>
          </div>
        </div>

        {/* Owner Quick Edit Controls */}
        {isOwner && !channel.isStarterDemo && (
          <form
            onSubmit={handleSave}
            className="rounded-xl border border-emerald-500/20 bg-[#080E0C] p-4 space-y-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-sm font-semibold text-white">
                Edit Radio Channel
              </h3>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenDashboard(channel.id);
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-emerald-300 hover:text-emerald-200 cursor-pointer"
              >
                <span>Open Studio Dashboard</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {errorMsg && (
              <div className="rounded-lg border border-red-500/40 bg-red-950/40 px-3 py-2 text-xs text-red-200">
                {errorMsg}
              </div>
            )}
            {savedMsg && (
              <div className="flex items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-950/40 px-3 py-2 text-xs text-emerald-200">
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span>{savedMsg}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-500/30 bg-[#0B1210] text-xs font-medium text-emerald-200 hover:border-emerald-400 cursor-pointer">
                <Camera className="w-3.5 h-3.5" />
                <span>{coverDraft ? 'Change Picture' : 'Add Picture'}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => void handleCoverPick(e.target.files?.[0] || null)}
                  className="hidden"
                />
              </label>
              {coverDraft && (
                <button
                  type="button"
                  onClick={() => setCoverDraft('')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-500/25 text-xs text-red-300 hover:bg-red-950/40 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  Remove Picture
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1 block">
                <span className="text-[11px] text-slate-400">Channel Name</span>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={64}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg bg-[#0B1210] border border-emerald-500/20 text-xs text-white focus:outline-none focus:border-emerald-400"
                />
              </label>

              <label className="space-y-1 block">
                <span className="text-[11px] text-slate-400">Frequency</span>
                <input
                  type="text"
                  required
                  maxLength={16}
                  value={frequency}
                  onChange={(e) => setFrequency(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg bg-[#0B1210] border border-emerald-500/20 text-xs font-mono text-white focus:outline-none focus:border-emerald-400"
                />
              </label>

              <label className="space-y-1 block">
                <span className="text-[11px] text-slate-400">Genre</span>
                <select
                  value={genre}
                  onChange={(e) => setGenre(e.target.value as RadioGenre)}
                  className="w-full px-3 py-1.5 rounded-lg bg-[#0B1210] border border-emerald-500/20 text-xs text-white focus:outline-none focus:border-emerald-400"
                >
                  {RADIO_GENRES.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 block">
                <span className="text-[11px] text-slate-400">Tagline</span>
                <input
                  type="text"
                  maxLength={140}
                  value={tagline}
                  onChange={(e) => setTagline(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg bg-[#0B1210] border border-emerald-500/20 text-xs text-white focus:outline-none focus:border-emerald-400"
                />
              </label>

              <label className="space-y-1 block">
                <span className="text-[11px] text-slate-400">AD Break Duration</span>
                <select
                  value={adBreakSeconds}
                  onChange={(e) => setAdBreakSeconds(Number(e.target.value) as AdBreakDurationSeconds)}
                  className="w-full px-3 py-1.5 rounded-lg bg-[#0B1210] border border-emerald-500/20 text-xs text-white focus:outline-none focus:border-emerald-400"
                >
                  {AD_BREAK_DURATION_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 block">
                <span className="text-[11px] text-slate-400">AD Mode</span>
                <select
                  value={adSelectionMode}
                  onChange={(e) => setAdSelectionMode(e.target.value as AdSelectionMode)}
                  className="w-full px-3 py-1.5 rounded-lg bg-[#0B1210] border border-emerald-500/20 text-xs text-white focus:outline-none focus:border-emerald-400"
                >
                  <option value="random">RANDOM ADS</option>
                  <option value="selected">Selected ADS</option>
                </select>
              </label>

              <label className="space-y-1 block sm:col-span-2">
                <span className="text-[11px] text-slate-400">Song Source</span>
                <select
                  value={songSourceMode}
                  onChange={(e) => setSongSourceMode(normalizeSongSourceMode(e.target.value))}
                  className="w-full px-3 py-1.5 rounded-lg bg-[#0B1210] border border-emerald-500/20 text-xs text-white focus:outline-none focus:border-emerald-400"
                >
                  <option value="playlist">My Channel Songs</option>
                  <option value="trending">Trending (Top 30 Popular Songs · Last 7 Days)</option>
                </select>
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isPublic}
                  onChange={(e) => setIsPublic(e.target.checked)}
                  className="accent-emerald-400 w-3.5 h-3.5"
                />
                <span>Publicly listed on Discover</span>
              </label>

              <button
                type="submit"
                disabled={saving}
                className="px-4 py-1.5 rounded-lg rds-emerald-material text-slate-950 font-semibold text-xs hover:brightness-110 disabled:opacity-50 cursor-pointer"
              >
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
