import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowRight,
  Crown,
  Globe,
  Image as ImageIcon,
  Lock,
  Plus,
  Radio,
  ShieldCheck,
} from 'lucide-react';
import { compressSquareImageToDataUrl } from '../services/rdsService';
import {
  AD_BREAK_DURATION_OPTIONS,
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
import { ChannelShieldCover } from './HexShieldArt';

interface MyChannelsViewProps {
  user: User | null;
  profile: UserProfile | null;
  myChannels: RadioChannel[];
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
  onOpenDashboard: (channelId: string) => void;
  onOpenChannelMenu?: (channel: RadioChannel) => void;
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
  showCreateForm,
  onToggleCreateForm,
  onOpenAuth,
  onCreateChannel,
  onOpenDashboard,
  onOpenChannelMenu,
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

  if (!user || !profile) {
    return (
      <div className="max-w-2xl mx-auto py-12 pb-28">
        <div className="rds-emerald-surface rounded-2xl p-8 text-center space-y-5">
          <div className="w-12 h-12 rounded-xl rds-emerald-material text-slate-950 flex items-center justify-center mx-auto">
            <Radio className="w-6 h-6" />
          </div>
          <h1 className="font-display text-2xl font-bold text-white">
            Sign in to Manage Radio Channels
          </h1>
          <p className="text-sm text-slate-300 leading-relaxed max-w-md mx-auto">
            Create your 24/7 synchronized radio station, upload custom .mp3 and .m4a songs or talk parts, and publish songs to the Dompify Song Browser. Standard accounts include 1 channel; PRO accounts (promoted by Dompinator) unlock up to 3 channels.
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

  const maxChannels = profile.planTier === 'pro' ? 3 : 1;
  const usedChannels = myChannels.length;
  const canCreateMore = usedChannels < maxChannels;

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

  return (
    <div className="space-y-8 pb-28">
      {/* Header & Channel Quota Summary */}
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
              {usedChannels} / {maxChannels} Channels Used
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            if (!canCreateMore) {
              setQuotaNotice(
                profile.planTier === 'pro'
                  ? 'Maximum 3 channels reached for PRO accounts.'
                  : 'Standard accounts are limited to 1 radio channel. Only Dompinator can promote an account to PRO (up to 3 channels).'
              );
              return;
            }
            onToggleCreateForm(!showCreateForm);
          }}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg rds-emerald-material text-slate-950 font-semibold text-sm whitespace-nowrap shrink-0 hover:brightness-110 transition cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          New Radio Channel
        </button>
      </div>

      {quotaNotice && (
        <div className="rounded-lg border border-amber-500/35 bg-amber-950/30 px-4 py-3 text-sm text-amber-200">
          {quotaNotice}
        </div>
      )}

      {/* Channel Quota Info Strip (No self-service Activate PRO) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rds-emerald-surface rounded-xl p-5 flex items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs text-slate-400">Standard Broadcaster</div>
            <div className="font-display text-lg font-semibold text-white">
              1 Radio Channel Max
            </div>
            <p className="text-xs text-slate-400">
              Full 5-menu dashboard, .mp3/.m4a uploads, 24/7 universal sync, and Song Browser publishing.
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
              Up to 3 Radio Channels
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

      {/* Create Channel Form */}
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

      {/* Owned Channels List */}
      {myChannels.length === 0 ? (
        <div className="rds-emerald-surface rounded-xl p-10 text-center space-y-3">
          <ShieldCheck className="w-8 h-8 text-emerald-400 mx-auto" />
          <h3 className="font-display text-lg font-semibold text-white">
            You have not created a radio channel yet
          </h3>
          <p className="text-sm text-slate-400 max-w-md mx-auto">
            Create your first station to open its dedicated 5-menu Dashboard (Overview, Songs, Talk, ADS, Settings).
          </p>
          {!showCreateForm && (
            <button
              type="button"
              onClick={() => onToggleCreateForm(true)}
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

              <div className="pt-3 border-t border-emerald-500/15 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => onTuneIn(ch)}
                  className="text-xs font-medium text-emerald-300 hover:text-emerald-200 cursor-pointer"
                >
                  Listen Synced
                </button>
                <button
                  type="button"
                  onClick={() => onOpenDashboard(ch.id)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg rds-emerald-material text-slate-950 font-semibold text-xs whitespace-nowrap shrink-0 hover:brightness-110 cursor-pointer transition"
                >
                  Open Dashboard
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
