import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowRight,
  Crown,
  Globe,
  Image as ImageIcon,
  Lock,
  Mic,
  Plus,
  Radio,
  ShieldCheck,
} from 'lucide-react';
import { compressSquareImageToDataUrl } from '../services/rdsService';
import {
  AD_BREAK_DURATION_OPTIONS,
  normalizeSongSourceMode,
  PODCAST_CATEGORIES,
  RADIO_GENRES,
  type AdBreakDurationSeconds,
  type AdSelectionMode,
  type CoverType,
  type PatternBlock,
  type Podcast,
  type RadioChannel,
  type RadioGenre,
  type SongSourceMode,
  type UserProfile,
} from '../types/rds';
import { ChannelShieldCover } from './HexShieldArt';
import { ShareButton } from './ShareButton';

interface MyChannelsViewProps {
  user: User | null;
  profile: UserProfile | null;
  myChannels: RadioChannel[];
  myPodcasts: Podcast[];
  showCreateForm: boolean;
  onToggleCreateForm: (show: boolean) => void;
  onOpenAuth: () => void;
  onCreateChannel: (input: {
    name: string;
    tagline: string;
    genre: string;
    frequency: string;
    coverType: CoverType;
    coverImageURL?: string;
    isPublic: boolean;
    layoutPattern: PatternBlock[];
    songSourceMode: SongSourceMode;
    adBreakSeconds: AdBreakDurationSeconds;
    adSelectionMode: AdSelectionMode;
  }) => Promise<string>;
  onCreatePodcast: (input: {
    title: string;
    category: string;
    description: string;
    coverImageURL?: string;
  }) => Promise<Podcast>;
  onOpenDashboard: (channelId: string) => void;
  onOpenChannelMenu?: (channel: RadioChannel) => void;
  onOpenPodcast: (podcast: Podcast) => void;
  onTuneIn: (channel: RadioChannel) => void;
}

const PATTERN_PRESETS: { label: string; pattern: PatternBlock[] }[] = [
  {
    label: 'Song · Talk · Song · Ad Break',
    pattern: ['song', 'talk', 'song', 'ad_break'],
  },
  {
    label: 'Song · Song · Talk · Song · Ad Break',
    pattern: ['song', 'song', 'talk', 'song', 'ad_break'],
  },
  {
    label: 'Talk · Song · Song · Ad Break',
    pattern: ['talk', 'song', 'song', 'ad_break'],
  },
];

export function MyChannelsView({
  user,
  profile,
  myChannels,
  myPodcasts,
  showCreateForm,
  onToggleCreateForm,
  onOpenAuth,
  onCreateChannel,
  onCreatePodcast,
  onOpenDashboard,
  onOpenChannelMenu,
  onOpenPodcast,
  onTuneIn,
}: MyChannelsViewProps) {
  const [name, setName] = useState('');
  const [tagline, setTagline] = useState('');
  const [genre, setGenre] = useState<RadioGenre>('Electronic');
  const [frequency, setFrequency] = useState('101.7 FM');
  const [coverType, setCoverType] = useState<CoverType>('emerald_shield');
  const [coverImageURL, setCoverImageURL] = useState<string | undefined>(undefined);
  const [isPublic, setIsPublic] = useState(true);
  const [presetIdx, setPresetIdx] = useState(0);
  const [songSourceMode, setSongSourceMode] = useState<SongSourceMode>('playlist');
  const [adBreakSeconds, setAdBreakSeconds] = useState<AdBreakDurationSeconds>(60);
  const [adSelectionMode, setAdSelectionMode] = useState<AdSelectionMode>('random');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [quotaNotice, setQuotaNotice] = useState<string | null>(null);

  const [showCreatePodcastForm, setShowCreatePodcastForm] = useState(false);
  const [podTitle, setPodTitle] = useState('');
  const [podCategory, setPodCategory] = useState<string>(PODCAST_CATEGORIES[0]);
  const [podDescription, setPodDescription] = useState('');
  const [podCoverURL, setPodCoverURL] = useState<string | undefined>(undefined);
  const [podSubmitting, setPodSubmitting] = useState(false);
  const [podError, setPodError] = useState<string | null>(null);

  if (!user || !profile) {
    return (
      <div className="max-w-2xl mx-auto py-12 pb-28">
        <div className="rds-emerald-surface rounded-2xl p-8 text-center space-y-5">
          <div className="w-12 h-12 rounded-xl rds-emerald-material text-slate-950 flex items-center justify-center mx-auto">
            <Radio className="w-6 h-6" />
          </div>
          <h1 className="font-display text-2xl font-bold text-white">
            Sign in to Manage Radio Channels &amp; Podcasts
          </h1>
          <p className="text-sm text-slate-300 leading-relaxed max-w-md mx-auto">
            Create your 24/7 synchronized radio station, upload custom .mp3, .m4a, and .wav audio, and launch podcasts with file uploads or mic recordings. Standard accounts include 1 radio channel &amp; 3 podcasts; PRO accounts unlock up to 6 radio channels &amp; 3 podcasts.
          </p>
          <button
            type="button"
            onClick={onOpenAuth}
            className="px-6 py-2.5 rounded-lg rds-emerald-material text-slate-950 font-semibold text-sm hover:brightness-110 transition cursor-pointer"
          >
            Sign In / Create Account
          </button>
        </div>
      </div>
    );
  }

  const maxChannels = profile.planTier === 'pro' ? 6 : 1;
  const maxPodcasts = 3;
  const usedChannels = myChannels.length;
  const usedPodcasts = myPodcasts.length;
  const canCreateMore = usedChannels < maxChannels;
  const canCreateMorePodcasts = usedPodcasts < maxPodcasts;

  const handleCoverPick = async (file: File | null) => {
    if (!file) return;
    setErrorMsg(null);
    try {
      const dataUrl = await compressSquareImageToDataUrl(file, 192);
      setCoverImageURL(dataUrl);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to process channel picture.');
    }
  };

  const handlePodCoverPick = async (file: File | null) => {
    if (!file) return;
    setPodError(null);
    try {
      const dataUrl = await compressSquareImageToDataUrl(file, 192);
      setPodCoverURL(dataUrl);
    } catch (err) {
      setPodError(err instanceof Error ? err.message : 'Unable to process podcast picture.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (name.trim().length < 2) {
      setErrorMsg('Channel name must be at least 2 characters.');
      return;
    }
    setSubmitting(true);
    try {
      const newId = await onCreateChannel({
        name: name.trim(),
        tagline: tagline.trim() || '24/7 universally synced Dompify broadcast.',
        genre,
        frequency: frequency.trim() || '101.7 FM',
        coverType,
        coverImageURL,
        isPublic,
        layoutPattern: PATTERN_PRESETS[presetIdx].pattern,
        songSourceMode,
        adBreakSeconds,
        adSelectionMode,
      });
      setName('');
      setTagline('');
      setCoverImageURL(undefined);
      onToggleCreateForm(false);
      onOpenDashboard(newId);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not create channel.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreatePodcastSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPodError(null);
    if (podTitle.trim().length < 2) {
      setPodError('Podcast title must be at least 2 characters.');
      return;
    }
    setPodSubmitting(true);
    try {
      const created = await onCreatePodcast({
        title: podTitle.trim(),
        category: podCategory,
        description: podDescription.trim(),
        coverImageURL: podCoverURL,
      });
      setPodTitle('');
      setPodDescription('');
      setPodCoverURL(undefined);
      setShowCreatePodcastForm(false);
      onOpenPodcast(created);
    } catch (err) {
      setPodError(err instanceof Error ? err.message : 'Could not create podcast.');
    } finally {
      setPodSubmitting(false);
    }
  };

  return (
    <div className="space-y-8 pb-28">
      {/* Header & Quota Summary */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5 border-b border-emerald-500/15 pb-6">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
            Broadcaster Studio
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-sm text-slate-400">
            <span className="text-slate-200 font-medium">{profile.username}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-emerald-300">
              {profile.planTier === 'pro' ? 'PRO Account' : 'Standard Account'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {usedChannels} / {maxChannels} Channels
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {usedPodcasts} / {maxPodcasts} Podcasts
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setQuotaNotice(null);
              if (!canCreateMore) {
                setQuotaNotice(
                  profile.planTier === 'pro'
                    ? 'Maximum 6 radio channels reached for PRO accounts.'
                    : 'Standard accounts are limited to 1 radio channel. Only Dompinator can promote an account to PRO (up to 6 radio channels).'
                );
                return;
              }
              setShowCreatePodcastForm(false);
              onToggleCreateForm(!showCreateForm);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg rds-emerald-material text-slate-950 font-semibold text-sm whitespace-nowrap shrink-0 hover:brightness-110 transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            New Radio Channel
          </button>

          <button
            type="button"
            onClick={() => {
              setQuotaNotice(null);
              if (!canCreateMorePodcasts) {
                setQuotaNotice('Maximum 3 podcasts reached for your account.');
                return;
              }
              onToggleCreateForm(false);
              setPodError(null);
              setShowCreatePodcastForm((v) => !v);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-emerald-400/50 bg-[#0D1A15] text-emerald-200 font-semibold text-sm whitespace-nowrap shrink-0 hover:bg-emerald-500/15 hover:border-emerald-300 transition cursor-pointer"
          >
            <Mic className="w-4 h-4 text-emerald-400" />
            Create Podcast
          </button>
        </div>
      </div>

      {quotaNotice && (
        <div className="rounded-lg border border-amber-500/35 bg-amber-950/30 px-4 py-3 text-sm text-amber-200">
          {quotaNotice}
        </div>
      )}

      {/* Channel & Podcast Quota Info Strip */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rds-emerald-surface rounded-xl p-5 flex items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs text-slate-400">Standard Broadcaster</div>
            <div className="font-display text-lg font-semibold text-white">
              1 Radio Channel &amp; 3 Podcasts Max
            </div>
            <p className="text-xs text-slate-400">
              Full 5-menu channel dashboard, .mp3/.m4a/.wav uploads, 24/7 universal sync, and podcast episode recording.
            </p>
          </div>
          <span className="font-mono text-xs text-emerald-300 shrink-0">
            {profile.planTier === 'standard' ? 'Current Tier' : 'Included'}
          </span>
        </div>

        <div className="rds-emerald-surface rounded-xl p-5 flex items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-xs text-emerald-300">
              <Crown className="w-3.5 h-3.5" />
              <span>PRO Broadcaster</span>
            </div>
            <div className="font-display text-lg font-semibold text-white">
              Up to 6 Radio Channels &amp; 3 Podcasts
            </div>
            <p className="text-xs text-slate-400">
              Granted exclusively by the Dompinator account via user profile promotion.
            </p>
          </div>
          <span className="font-mono text-xs text-slate-400 shrink-0">
            {profile.planTier === 'pro' ? 'Active' : 'By Promotion'}
          </span>
        </div>
      </div>

      {/* Create Radio Channel Form */}
      {showCreateForm && canCreateMore && (
        <form
          onSubmit={handleSubmit}
          className="rds-emerald-surface rounded-xl p-6 space-y-5"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-semibold text-white">
              Create Radio Channel ({usedChannels + 1} of {maxChannels})
            </h2>
            <button
              type="button"
              onClick={() => onToggleCreateForm(false)}
              className="text-xs text-slate-400 hover:text-white cursor-pointer"
            >
              Close
            </button>
          </div>

          {errorMsg && (
            <div className="rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-2.5 text-sm text-red-200">
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="space-y-1.5 block">
              <span className="text-xs font-medium text-slate-300">Channel Name</span>
              <input
                type="text"
                required
                maxLength={64}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Emerald Horizon FM"
                className="w-full px-3.5 py-2 rounded-lg bg-[#09100E] border border-emerald-500/25 text-sm text-white focus:outline-none focus:border-emerald-400"
              />
            </label>

            <label className="space-y-1.5 block">
              <span className="text-xs font-medium text-slate-300">Frequency Label</span>
              <input
                type="text"
                required
                maxLength={16}
                value={frequency}
                onChange={(e) => setFrequency(e.target.value)}
                placeholder="e.g. 99.3 FM"
                className="w-full px-3.5 py-2 rounded-lg bg-[#09100E] border border-emerald-500/25 text-sm font-mono text-white focus:outline-none focus:border-emerald-400"
              />
            </label>

            <label className="space-y-1.5 block sm:col-span-2">
              <span className="text-xs font-medium text-slate-300">Station Tagline</span>
              <input
                type="text"
                maxLength={140}
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                placeholder="Describe your music and talk programming..."
                className="w-full px-3.5 py-2 rounded-lg bg-[#09100E] border border-emerald-500/25 text-sm text-white focus:outline-none focus:border-emerald-400"
              />
            </label>

            <label className="space-y-1.5 block">
              <span className="text-xs font-medium text-slate-300">Genre</span>
              <select
                value={genre}
                onChange={(e) => setGenre(e.target.value as RadioGenre)}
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
              <span className="text-xs font-medium text-slate-300">Shield Artwork</span>
              <select
                value={coverType}
                onChange={(e) => setCoverType(e.target.value as CoverType)}
                className="w-full px-3.5 py-2 rounded-lg bg-[#09100E] border border-emerald-500/25 text-sm text-white focus:outline-none focus:border-emerald-400"
              >
                <option value="emerald_shield">Emerald Hex Shield</option>
                <option value="podcast_mic">Podcast Condenser Mic</option>
                <option value="hex_grid">Obsidian Hex Array</option>
              </select>
            </label>

            <label className="space-y-1.5 block sm:col-span-2">
              <span className="text-xs font-medium text-slate-300">
                Recurring Broadcast Layout Pattern
              </span>
              <select
                value={presetIdx}
                onChange={(e) => setPresetIdx(Number(e.target.value))}
                className="w-full px-3.5 py-2 rounded-lg bg-[#09100E] border border-emerald-500/25 text-sm text-white focus:outline-none focus:border-emerald-400"
              >
                {PATTERN_PRESETS.map((p, idx) => (
                  <option key={p.label} value={idx}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1.5 block">
              <span className="text-xs font-medium text-slate-300">AD Break Duration</span>
              <select
                value={adBreakSeconds}
                onChange={(e) => setAdBreakSeconds(Number(e.target.value) as AdBreakDurationSeconds)}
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
              <span className="text-xs font-medium text-slate-300">AD Selection Mode</span>
              <select
                value={adSelectionMode}
                onChange={(e) => setAdSelectionMode(e.target.value as AdSelectionMode)}
                className="w-full px-3.5 py-2 rounded-lg bg-[#09100E] border border-emerald-500/25 text-sm text-white focus:outline-none focus:border-emerald-400"
              >
                <option value="random">RANDOM (Pick random active AD every break)</option>
                <option value="selected">Selected ADS (Pick in Dashboard ADS Menu)</option>
              </select>
            </label>

            <label className="space-y-1.5 block sm:col-span-2">
              <span className="text-xs font-medium text-slate-300">Song Rotation Mode</span>
              <select
                value={songSourceMode}
                onChange={(e) => setSongSourceMode(normalizeSongSourceMode(e.target.value))}
                className="w-full px-3.5 py-2 rounded-lg bg-[#09100E] border border-emerald-500/25 text-sm text-white focus:outline-none focus:border-emerald-400"
              >
                <option value="playlist">My Channel Songs (Use songs uploaded or added to this radio)</option>
                <option value="trending">Trending (Play Top 30 popular public songs randomly · Last 7 Days streams)</option>
              </select>
            </label>

            <div className="sm:col-span-2 flex flex-wrap items-center gap-4">
              <ChannelShieldCover
                coverType={coverType}
                coverImageURL={coverImageURL}
                alt="Channel preview"
                className="w-14 h-14 rounded-lg"
              />
              <div className="flex flex-wrap items-center gap-2.5">
                <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-emerald-500/30 bg-[#09100E] text-xs font-medium text-emerald-200 hover:border-emerald-400 cursor-pointer">
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>{coverImageURL ? 'Change Channel Picture' : 'Upload Channel Picture (Optional)'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => void handleCoverPick(e.target.files?.[0] || null)}
                    className="hidden"
                  />
                </label>
                {coverImageURL && (
                  <button
                    type="button"
                    onClick={() => setCoverImageURL(undefined)}
                    className="text-xs text-slate-400 hover:text-red-300 cursor-pointer"
                  >
                    Remove Picture
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-emerald-500/15">
            <label className="inline-flex items-center gap-2.5 text-sm text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={isPublic}
                onChange={(e) => setIsPublic(e.target.checked)}
                className="accent-emerald-400 w-4 h-4"
              />
              <span>Publish immediately to public Dompify Discover directory (you can toggle this later)</span>
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 rounded-lg rds-emerald-material text-slate-950 font-semibold text-sm hover:brightness-110 disabled:opacity-50 cursor-pointer transition"
            >
              {submitting ? 'Creating Channel...' : 'Create Channel & Open Dashboard'}
            </button>
          </div>
        </form>
      )}

      {/* Create Podcast Form */}
      {showCreatePodcastForm && canCreateMorePodcasts && (
        <form
          onSubmit={(e) => void handleCreatePodcastSubmit(e)}
          className="rds-emerald-surface rounded-xl p-6 space-y-5"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-semibold text-white">
              Create Podcast ({usedPodcasts + 1} of {maxPodcasts})
            </h2>
            <button
              type="button"
              onClick={() => setShowCreatePodcastForm(false)}
              className="text-xs text-slate-400 hover:text-white cursor-pointer"
            >
              Close
            </button>
          </div>

          {podError && (
            <div className="rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-2.5 text-sm text-red-200">
              {podError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="space-y-1.5 block">
              <span className="text-xs font-medium text-slate-300">Podcast Title</span>
              <input
                type="text"
                required
                maxLength={80}
                value={podTitle}
                onChange={(e) => setPodTitle(e.target.value)}
                placeholder="e.g. Late Night Broadcast Club"
                className="w-full px-3.5 py-2 rounded-lg bg-[#09100E] border border-emerald-500/25 text-sm text-white focus:outline-none focus:border-emerald-400"
              />
            </label>

            <label className="space-y-1.5 block">
              <span className="text-xs font-medium text-slate-300">Category</span>
              <select
                value={podCategory}
                onChange={(e) => setPodCategory(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg bg-[#09100E] border border-emerald-500/25 text-sm text-white focus:outline-none focus:border-emerald-400"
              >
                {PODCAST_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1.5 block sm:col-span-2">
              <span className="text-xs font-medium text-slate-300">Description</span>
              <textarea
                rows={3}
                maxLength={400}
                value={podDescription}
                onChange={(e) => setPodDescription(e.target.value)}
                placeholder="Describe what your podcast is about..."
                className="w-full px-3.5 py-2 rounded-lg bg-[#09100E] border border-emerald-500/25 text-sm text-white focus:outline-none focus:border-emerald-400"
              />
            </label>

            <div className="sm:col-span-2 flex flex-wrap items-center gap-4">
              {podCoverURL ? (
                <img
                  src={podCoverURL}
                  alt="Podcast cover preview"
                  className="w-14 h-14 rounded-lg object-cover border border-emerald-500/30"
                />
              ) : (
                <div className="w-14 h-14 rounded-lg rds-emerald-material text-slate-950 flex items-center justify-center shrink-0">
                  <Mic className="w-6 h-6" />
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2.5">
                <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-emerald-500/30 bg-[#09100E] text-xs font-medium text-emerald-200 hover:border-emerald-400 cursor-pointer">
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>{podCoverURL ? 'Change Podcast Cover' : 'Upload Podcast Cover (Optional)'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => void handlePodCoverPick(e.target.files?.[0] || null)}
                    className="hidden"
                  />
                </label>
                {podCoverURL && (
                  <button
                    type="button"
                    onClick={() => setPodCoverURL(undefined)}
                    className="text-xs text-slate-400 hover:text-red-300 cursor-pointer"
                  >
                    Remove Picture
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-emerald-500/15">
            <span className="text-xs text-slate-400">
              Your podcast appears publicly in Discover → Podcasts so listeners can play every episode.
            </span>

            <button
              type="submit"
              disabled={podSubmitting || podTitle.trim().length < 2}
              className="px-5 py-2.5 rounded-lg rds-emerald-material text-slate-950 font-semibold text-sm hover:brightness-110 disabled:opacity-50 cursor-pointer transition"
            >
              {podSubmitting ? 'Creating Podcast...' : 'Create Podcast & Open Episodes'}
            </button>
          </div>
        </form>
      )}

      {/* Owned Radio Channels List */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-semibold text-white">
            My Radio Channels
          </h2>
          <span className="font-mono text-xs text-slate-400 tabular-nums">
            {usedChannels} / {maxChannels}
          </span>
        </div>

        {myChannels.length === 0 ? (
          <div className="rds-emerald-surface rounded-xl p-10 text-center space-y-3">
            <ShieldCheck className="w-8 h-8 text-emerald-400 mx-auto" />
            <h3 className="font-display text-lg font-semibold text-white">
              You have not created a radio channel yet
            </h3>
            <p className="text-sm text-slate-400 max-w-md mx-auto">
              Create your first station to open its dedicated 5-menu Dashboard (Overview, Songs, Talk, ADS, Settings).
            </p>
            {!showCreateForm && canCreateMore && (
              <button
                type="button"
                onClick={() => {
                  setShowCreatePodcastForm(false);
                  onToggleCreateForm(true);
                }}
                className="px-5 py-2 rounded-lg rds-emerald-material text-slate-950 font-semibold text-sm cursor-pointer"
              >
                Create My First Radio Channel
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {myChannels.map((ch) => (
              <article
                key={ch.id}
                className="rds-emerald-surface rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="flex items-start gap-4">
                  <ChannelShieldCover
                    coverType={ch.coverType}
                    coverImageURL={ch.coverImageURL}
                    alt={ch.name}
                    className="w-16 h-16 rounded-lg"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      {onOpenChannelMenu ? (
                        <button
                          type="button"
                          onClick={() => onOpenChannelMenu(ch)}
                          className="font-display text-lg font-semibold text-white hover:text-emerald-300 hover:underline transition truncate text-left cursor-pointer"
                        >
                          {ch.name}
                        </button>
                      ) : (
                        <h3 className="font-display text-lg font-semibold text-white truncate">
                          {ch.name}
                        </h3>
                      )}
                      <span className="font-mono text-xs text-emerald-300 shrink-0">
                        {ch.frequency}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 text-xs text-slate-400 mt-1">
                      {ch.isPublic ? (
                        <>
                          <Globe className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Public On-Air</span>
                        </>
                      ) : (
                        <>
                          <Lock className="w-3.5 h-3.5 text-slate-400" />
                          <span>Private Studio</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {ch.songCount} songs · {ch.talkCount} talk
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-2 line-clamp-2">
                      {ch.tagline}
                    </p>
                  </div>
                </div>

                <div className="pt-3 border-t border-emerald-500/15 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onTuneIn(ch)}
                    className="text-xs font-medium text-emerald-300 hover:text-emerald-200 cursor-pointer"
                  >
                    Listen Synced
                  </button>
                  <div className="flex items-center gap-2 shrink-0">
                    <ShareButton type="radio" id={ch.id} itemName={ch.name} compact />
                    <button
                      type="button"
                      onClick={() => onOpenDashboard(ch.id)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg rds-emerald-material text-slate-950 font-semibold text-xs whitespace-nowrap shrink-0 hover:brightness-110 cursor-pointer transition"
                    >
                      Open Dashboard
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Owned Podcasts List */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-semibold text-white">
            My Podcasts
          </h2>
          <span className="font-mono text-xs text-slate-400 tabular-nums">
            {usedPodcasts} / {maxPodcasts}
          </span>
        </div>

        {myPodcasts.length === 0 ? (
          <div className="rds-emerald-surface rounded-xl p-10 text-center space-y-3">
            <Mic className="w-8 h-8 text-emerald-400 mx-auto" />
            <h3 className="font-display text-lg font-semibold text-white">
              You have not created a podcast yet
            </h3>
            <p className="text-sm text-slate-400 max-w-md mx-auto">
              Launch a podcast show and add episodes by uploading audio files or recording directly with your microphone.
            </p>
            {!showCreatePodcastForm && canCreateMorePodcasts && (
              <button
                type="button"
                onClick={() => {
                  onToggleCreateForm(false);
                  setPodError(null);
                  setShowCreatePodcastForm(true);
                }}
                className="px-5 py-2 rounded-lg border border-emerald-400/50 bg-[#0D1A15] text-emerald-200 font-semibold text-sm hover:bg-emerald-500/15 cursor-pointer transition"
              >
                Create My First Podcast
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {myPodcasts.map((pod) => (
              <article
                key={pod.id}
                className="rds-emerald-surface rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="flex items-start gap-4">
                  {pod.coverImageURL ? (
                    <img
                      src={pod.coverImageURL}
                      alt={pod.title}
                      className="w-16 h-16 rounded-lg object-cover border border-emerald-500/30 shrink-0"
                    />
                  ) : (
                    <div className="w-16 h-16 rounded-lg rds-emerald-material text-slate-950 flex items-center justify-center shrink-0">
                      <Mic className="w-7 h-7" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-xs text-emerald-300 font-medium truncate">
                      {pod.category}
                    </div>
                    <h3 className="font-display text-lg font-semibold text-white truncate mt-0.5">
                      {pod.title}
                    </h3>
                    <div className="text-xs text-slate-400 mt-1 font-mono tabular-nums">
                      {pod.episodeCount} episode{pod.episodeCount === 1 ? '' : 's'} · {pod.totalPlays.toLocaleString()} plays
                    </div>
                    <p className="text-xs text-slate-400 mt-2 line-clamp-2">
                      {pod.description || 'Open episodes to upload audio or record with your mic.'}
                    </p>
                  </div>
                </div>

                <div className="pt-3 border-t border-emerald-500/15 flex items-center justify-end gap-2">
                  <ShareButton type="podcast" id={pod.id} itemName={pod.title} compact />
                  <button
                    type="button"
                    onClick={() => onOpenPodcast(pod)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg rds-emerald-material text-slate-950 font-semibold text-xs whitespace-nowrap shrink-0 hover:brightness-110 cursor-pointer transition"
                  >
                    Manage &amp; Episodes
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
