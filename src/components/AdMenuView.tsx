import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  Image as ImageIcon,
  Megaphone,
  Play,
  Plus,
  Search,
  Shuffle,
  Trash2,
  Upload,
} from 'lucide-react';
import { validateAudioUploadForRole } from '../lib/audioValidator';
import { formatDuration } from '../lib/cooldowns';
import { compressSquareImageToDataUrl } from '../services/rdsService';
import type { AudioAd, RadioChannel, UserProfile } from '../types/rds';
import { SongCoverArt } from './HexShieldArt';

interface AdMenuViewProps {
  activeAds: AudioAd[];
  myChannels: RadioChannel[];
  isSignedIn: boolean;
  profile: UserProfile | null;
  viewerIsDompinator: boolean;
  activeAdId: string | null;
  onPlayAd: (ad: AudioAd) => void;
  onAddAdToChannel: (channel: RadioChannel, ad: AudioAd) => Promise<void>;
  onOpenCreatorProfile: (creatorUid: string) => void;
  onUploadAd: (
    file: File,
    title: string,
    sponsorName: string,
    startActive: boolean,
    coverImageURL?: string
  ) => Promise<void>;
  onRequestDeleteAd: (ad: AudioAd) => void;
  onOpenAuth: () => void;
  onGoToMyChannels: () => void;
}

export function AdMenuView({
  activeAds,
  myChannels,
  isSignedIn,
  profile,
  viewerIsDompinator,
  activeAdId,
  onPlayAd,
  onAddAdToChannel,
  onOpenCreatorProfile,
  onUploadAd,
  onRequestDeleteAd,
  onOpenAuth,
  onGoToMyChannels,
}: AdMenuViewProps) {
  const [queryText, setQueryText] = useState('');
  const [pickingAd, setPickingAd] = useState<AudioAd | null>(null);
  const [busyChannelId, setBusyChannelId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Quick Create & Upload AD form
  const [showUpload, setShowUpload] = useState(false);
  const [adFile, setAdFile] = useState<File | null>(null);
  const [adDurationDetected, setAdDurationDetected] = useState<number | null>(null);
  const [adTitle, setAdTitle] = useState('');
  const [adSponsor, setAdSponsor] = useState('');
  const [adStartActive, setAdStartActive] = useState(true);
  const [adCoverURL, setAdCoverURL] = useState<string | undefined>(undefined);
  const [adErr, setAdErr] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const filteredAds = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return activeAds.filter((ad) => {
      if (!q) return true;
      return (
        ad.title.toLowerCase().includes(q) ||
        ad.sponsorName.toLowerCase().includes(q) ||
        ad.ownerName.toLowerCase().includes(q)
      );
    });
  }, [activeAds, queryText]);

  const maxActiveAds = profile?.planTier === 'pro' ? 3 : 1;
  const myActiveCount = profile
    ? activeAds.filter((a) => a.ownerId === profile.uid).length
    : 0;

  const handleAdFilePick = async (file: File | null) => {
    setAdErr(null);
    setAdDurationDetected(null);
    if (!file) {
      setAdFile(null);
      return;
    }
    try {
      const validated = await validateAudioUploadForRole(file, 'ad');
      setAdFile(file);
      setAdDurationDetected(validated.durationSeconds);
      if (!adTitle.trim()) {
        setAdTitle(file.name.replace(/\.(mp3|m4a|wav)$/i, ''));
      }
    } catch (err) {
      setAdFile(null);
      setAdErr(err instanceof Error ? err.message : 'Invalid AD audio file.');
    }
  };

  const handleCoverPick = async (file: File | null) => {
    if (!file) return;
    setAdErr(null);
    try {
      const url = await compressSquareImageToDataUrl(file, 192);
      setAdCoverURL(url);
    } catch (err) {
      setAdErr(err instanceof Error ? err.message : 'Unable to process picture.');
    }
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) {
      onOpenAuth();
      return;
    }
    if (!adFile) {
      setAdErr('Select an audio file first (.mp3/.m4a max 30s, or .wav under 20s).');
      return;
    }
    const effectiveActive = myActiveCount >= maxActiveAds ? false : adStartActive;
    setAdErr(null);
    setFeedback(null);
    setUploading(true);
    try {
      await onUploadAd(
        adFile,
        adTitle.trim() || adFile.name.replace(/\.(mp3|m4a|wav)$/i, ''),
        adSponsor.trim() || profile.username,
        effectiveActive,
        adCoverURL
      );
      setAdFile(null);
      setAdDurationDetected(null);
      setAdTitle('');
      setAdSponsor('');
      setAdCoverURL(undefined);
      setShowUpload(false);
      setFeedback(
        effectiveActive
          ? 'Your AD is live in the Public AD MENU and eligible for RANDOM radio breaks!'
          : 'Uploaded AD as Inactive (manage it inside your Profile ADS menu).'
      );
    } catch (err) {
      setAdErr(err instanceof Error ? err.message : 'Unable to create AD.');
    } finally {
      setUploading(false);
    }
  };

  const handleAttachToRadio = async (channel: RadioChannel, ad: AudioAd) => {
    setBusyChannelId(channel.id);
    setFeedback(null);
    try {
      await onAddAdToChannel(channel, ad);
      setFeedback(`Added AD "${ad.title}" to ${channel.name} (switched to Selected ADS mode).`);
      setPickingAd(null);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to add AD to radio.');
    } finally {
      setBusyChannelId(null);
    }
  };

  return (
    <div className="space-y-6 pb-28">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-emerald-500/15 pb-5">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
            Dompify Public AD MENU
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Browse active community ADS (.mp3/.m4a max 30s, or .wav under 20s). Add ADS to your radios or keep your radio on RANDOM to pick one automatically every 1m, 3m, or 5m break.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder="Search active ADS..."
              aria-label="Search ADS"
              className="pl-9 pr-3 py-2 w-60 rounded-lg bg-[#0C1411] border border-emerald-500/20 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-400"
            />
          </div>

          <button
            type="button"
            onClick={() => {
              if (!isSignedIn) {
                onOpenAuth();
              } else {
                setShowUpload((v) => !v);
              }
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg rds-emerald-material text-slate-950 font-semibold text-xs sm:text-sm hover:brightness-110 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            {showUpload ? 'Close AD Creator' : 'Create & Upload AD'}
          </button>
        </div>
      </div>

      {feedback && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-500/35 bg-emerald-950/40 px-4 py-2.5 text-sm text-emerald-200">
          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Quick Create & Upload AD Form */}
      {showUpload && isSignedIn && profile && (
        <form onSubmit={handleUploadSubmit} className="rds-emerald-surface rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-semibold text-white">
                Create &amp; Upload AD
              </h2>
              <p className="text-xs text-slate-400">
                Max 30s for .mp3/.m4a · Under 20s for .wav · Active quota: {myActiveCount} /{' '}
                {maxActiveAds} ({profile.planTier === 'pro' ? 'PRO: 3 ADS' : 'Standard: 1 AD'})
              </p>
            </div>
          </div>

          {adErr && (
            <div className="flex items-start gap-2 rounded-lg border border-red-500/40 bg-red-950/40 px-3.5 py-2.5 text-xs text-red-200">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span>{adErr}</span>
            </div>
          )}

          <div className="flex items-center justify-between gap-4 rounded-lg border border-dashed border-emerald-500/35 bg-[#080E0C] px-4 py-3">
            <div className="flex items-center gap-3 min-w-0">
              <Upload className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="text-sm text-slate-300 truncate">
                {adFile
                  ? `${adFile.name}${adDurationDetected ? ` (${adDurationDetected}s)` : ''}`
                  : 'Choose .mp3/.m4a (max 30s) or .wav (under 20s)...'}
              </span>
            </div>
            <input
              type="file"
              accept=".mp3,.m4a,.wav,audio/mpeg,audio/mp4,audio/x-m4a,audio/wav,audio/x-wav"
              onChange={(e) => void handleAdFilePick(e.target.files?.[0] || null)}
              className="text-xs text-slate-300 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-emerald-500/20 file:text-emerald-200 cursor-pointer"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <input
              type="text"
              maxLength={100}
              value={adTitle}
              onChange={(e) => setAdTitle(e.target.value)}
              placeholder="AD Title"
              className="px-3.5 py-2 rounded-lg bg-[#09100E] border border-emerald-500/25 text-sm text-white focus:outline-none focus:border-emerald-400"
            />
            <input
              type="text"
              maxLength={80}
              value={adSponsor}
              onChange={(e) => setAdSponsor(e.target.value)}
              placeholder={`Sponsor / Brand (default: ${profile.username})`}
              className="px-3.5 py-2 rounded-lg bg-[#09100E] border border-emerald-500/25 text-sm text-white focus:outline-none focus:border-emerald-400"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-500/25 bg-[#09100E] text-xs text-emerald-200 hover:border-emerald-400 cursor-pointer">
                <ImageIcon className="w-3.5 h-3.5" />
                <span>{adCoverURL ? 'Picture Added' : 'Add AD Picture (Optional)'}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => void handleCoverPick(e.target.files?.[0] || null)}
                  className="hidden"
                />
              </label>
              {adCoverURL && (
                <button
                  type="button"
                  onClick={() => setAdCoverURL(undefined)}
                  className="text-xs text-slate-400 hover:text-red-300 cursor-pointer"
                >
                  Remove
                </button>
              )}
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={myActiveCount >= maxActiveAds ? false : adStartActive}
                disabled={myActiveCount >= maxActiveAds}
                onChange={(e) => setAdStartActive(e.target.checked)}
                className="accent-emerald-400"
              />
              <span>
                {myActiveCount >= maxActiveAds
                  ? 'Upload as Inactive (active limit reached)'
                  : 'Set Active immediately'}
              </span>
            </label>

            <button
              type="submit"
              disabled={uploading || !adFile}
              className="px-5 py-2 rounded-lg rds-emerald-material text-slate-950 font-semibold text-sm hover:brightness-110 disabled:opacity-50 cursor-pointer"
            >
              {uploading ? 'Uploading...' : 'Publish AD'}
            </button>
          </div>
        </form>
      )}

      {/* Add AD to Channel Picker */}
      {pickingAd && (
        <div className="rds-emerald-surface rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                Add AD &ldquo;{pickingAd.title}&rdquo; to Your Radio
              </h2>
              <p className="text-xs text-slate-400">
                Select one of your channels to add this AD to its break rotation (or use RANDOM in Channel Dashboard ADS menu).
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPickingAd(null)}
              className="text-xs text-slate-400 hover:text-white cursor-pointer"
            >
              Cancel
            </button>
          </div>
          {myChannels.length === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-slate-300">
                Sign in and create a radio channel first to assign custom ADS.
              </p>
              <button
                type="button"
                onClick={onGoToMyChannels}
                className="px-4 py-1.5 rounded-lg rds-emerald-material text-slate-950 font-semibold text-xs cursor-pointer"
              >
                Open My Channels
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2.5">
              {myChannels.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  disabled={busyChannelId === ch.id}
                  onClick={() => void handleAttachToRadio(ch, pickingAd)}
                  className="px-4 py-2 rounded-lg border border-emerald-500/30 bg-[#0A1310] hover:border-emerald-400 text-sm text-slate-100 font-medium cursor-pointer disabled:opacity-50"
                >
                  {busyChannelId === ch.id ? 'Adding...' : `${ch.name} (${ch.frequency})`}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Active ADS Grid */}
      {filteredAds.length === 0 ? (
        <div className="rds-emerald-surface rounded-xl p-10 text-center space-y-3">
          <Megaphone className="w-8 h-8 text-emerald-400 mx-auto" />
          <h2 className="font-display text-lg font-semibold text-white">
            {queryText ? 'No matching active ADS' : 'No active community ADS yet'}
          </h2>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            Create an AD in your Profile ADS tab or click &ldquo;Create &amp; Upload AD&rdquo; above. Standard accounts can have 1 active AD on; PRO accounts can have 3 active ADS on.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredAds.map((ad) => {
            const isPlayingNow = activeAdId === ad.id;
            const ext = ad.fileName.toLowerCase().endsWith('.wav')
              ? '.wav'
              : ad.fileName.toLowerCase().endsWith('.m4a')
              ? '.m4a'
              : '.mp3';
            return (
              <article
                key={ad.id}
                className={`rds-emerald-surface rounded-xl p-5 flex flex-col justify-between gap-4 ${
                  isPlayingNow ? 'ring-1 ring-emerald-400/70' : ''
                }`}
              >
                <div className="flex items-start gap-3.5">
                  <SongCoverArt
                    coverImageURL={ad.coverImageURL}
                    alt={ad.title}
                    className="w-12 h-12 rounded-lg"
                    iconClassName="w-5 h-5"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display text-base font-semibold text-white truncate">
                        {ad.title}
                      </h3>
                      <span className="font-mono text-[11px] text-emerald-300 shrink-0">
                        {formatDuration(ad.durationSeconds)} · {ext}
                      </span>
                    </div>
                    <div className="text-xs text-slate-300 truncate mt-0.5">
                      Sponsor: {ad.sponsorName}
                    </div>
                    <div className="text-xs text-slate-400 mt-1 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenCreatorProfile(ad.ownerId)}
                        className="hover:text-emerald-300 hover:underline cursor-pointer truncate"
                      >
                        By {ad.ownerName}
                      </button>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{ad.playCount} plays</span>
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-emerald-500/15 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onPlayAd(ad)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 text-emerald-200 text-xs font-medium hover:bg-emerald-500/25 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    {isPlayingNow ? 'Playing' : 'Preview'}
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPickingAd(ad)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-emerald-500/30 text-xs font-medium text-slate-100 hover:border-emerald-400 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add to Radio
                    </button>

                    {(viewerIsDompinator || (profile && ad.ownerId === profile.uid)) && (
                      <button
                        type="button"
                        onClick={() => onRequestDeleteAd(ad)}
                        title={`Delete ${ad.title}`}
                        aria-label={`Delete ${ad.title}`}
                        className="p-1.5 rounded-lg border border-red-500/30 text-red-300 hover:bg-red-950/50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <div className="rounded-xl border border-emerald-500/20 bg-[#080E0C] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-xs text-slate-300">
          <Shuffle className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>
            Want automatic variety? Every radio defaults to RANDOM ADS mode (picks a random active AD each 1m, 3m, or 5m AD break).
          </span>
        </div>
        <button
          type="button"
          onClick={onGoToMyChannels}
          className="px-4 py-1.5 rounded-lg border border-emerald-500/30 text-xs font-medium text-emerald-200 hover:border-emerald-400 cursor-pointer shrink-0"
        >
          Open My Channels
        </button>
      </div>
    </div>
  );
}
