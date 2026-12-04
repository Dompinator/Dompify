import React, { useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Ban,
  Camera,
  Check,
  Crown,
  Globe,
  Headphones,
  Heart,
  Image as ImageIcon,
  Lock,
  LogOut,
  Megaphone,
  Mic,
  Music,
  Pencil,
  Play,
  Power,
  Radio,
  RotateCcw,
  ShieldAlert,
  Trash2,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import { validateAudioFileFormat, validateAudioUploadForRole } from '../lib/audioValidator';
import { formatDuration } from '../lib/cooldowns';
import { compressSquareImageToDataUrl, isUserCurrentlyBanned } from '../services/rdsService';
import type { AudioAd, AudioTrack, Podcast, RadioChannel, TrackVisibility, UserProfile } from '../types/rds';
import { ChannelShieldCover, SongCoverArt } from './HexShieldArt';
import { ProfileAvatarBubble } from './SidebarLayout';

type ProfileSectionTab = 'songs' | 'radio_podcasts' | 'ads';
type BanDurationPreset = '15m' | '1h' | '24h' | '7d' | '30d' | 'infinite' | 'custom';

interface UserProfileModalProps {
  profile: UserProfile | null;
  isOwnProfile: boolean;
  viewerIsDompinator: boolean;
  userSongs: AudioTrack[];
  userChannels: RadioChannel[];
  userPodcasts: Podcast[];
  userAds: AudioAd[];
  favoriteChannelIds: Set<string>;
  trueListenersByChannelId?: Record<string, number>;
  onClose: () => void;
  onPromotePro: (targetUser: UserProfile, nextTier: 'pro' | 'standard') => Promise<void>;
  onSendWarning: (targetUser: UserProfile, message: string) => Promise<void>;
  onBanUser: (targetUser: UserProfile, message: string, durationMinutes: number | null) => Promise<void>;
  onUnbanUser: (targetUser: UserProfile) => Promise<void>;
  onRequestRemoveAccount: (targetUser: UserProfile) => void;
  onChangePfpFile: (file: File) => Promise<void>;
  onChangeUsername: (newUsername: string) => Promise<void>;
  onUploadSongToProfile: (
    file: File,
    title: string,
    artist: string,
    visibility: TrackVisibility,
    coverImageURL?: string
  ) => Promise<void>;
  onToggleSongVisibility: (track: AudioTrack, next: TrackVisibility) => Promise<void>;
  onPlaySong: (track: AudioTrack) => void;
  onOpenSongMenu?: (track: AudioTrack) => void;
  onRequestDeleteSong?: (track: AudioTrack) => void;
  onTuneInChannel: (channel: RadioChannel) => void;
  onToggleFavoriteChannel: (channel: RadioChannel) => void;
  onOpenChannelMenu?: (channel: RadioChannel) => void;
  onRequestDeleteChannel?: (channel: RadioChannel) => void;
  onPlayPodcast: (podcast: Podcast) => void;
  onUploadAd: (
    file: File,
    title: string,
    sponsorName: string,
    startActive: boolean,
    coverImageURL?: string
  ) => Promise<void>;
  onToggleAdActive: (ad: AudioAd, nextActive: boolean) => Promise<void>;
  onPlayAd: (ad: AudioAd) => void;
  onRequestDeleteAd: (ad: AudioAd) => void;
  onRequestResetStats?: () => void;
  onSignOut?: () => Promise<void>;
}

export function UserProfileModal({
  profile,
  isOwnProfile,
  viewerIsDompinator,
  userSongs,
  userChannels,
  userPodcasts,
  userAds,
  favoriteChannelIds,
  trueListenersByChannelId,
  onClose,
  onPromotePro,
  onSendWarning,
  onBanUser,
  onUnbanUser,
  onRequestRemoveAccount,
  onChangePfpFile,
  onChangeUsername,
  onUploadSongToProfile,
  onToggleSongVisibility,
  onPlaySong,
  onOpenSongMenu,
  onRequestDeleteSong,
  onTuneInChannel,
  onToggleFavoriteChannel,
  onOpenChannelMenu,
  onRequestDeleteChannel,
  onPlayPodcast,
  onUploadAd,
  onToggleAdActive,
  onPlayAd,
  onRequestDeleteAd,
  onRequestResetStats,
  onSignOut,
}: UserProfileModalProps) {
  const [activeTab, setActiveTab] = useState<ProfileSectionTab>('songs');
  const [pfpBusy, setPfpBusy] = useState(false);
  const [pfpError, setPfpError] = useState<string | null>(null);
  const [promoteBusy, setPromoteBusy] = useState(false);

  // Admin Moderation state (Dompinator only)
  const [warnMessage, setWarnMessage] = useState('');
  const [warnBusy, setWarnBusy] = useState(false);
  const [banMessage, setBanMessage] = useState('');
  const [banPreset, setBanPreset] = useState<BanDurationPreset>('24h');
  const [banCustomValue, setBanCustomValue] = useState('1');
  const [banCustomUnit, setBanCustomUnit] = useState<'minutes' | 'hours' | 'days'>('hours');
  const [banBusy, setBanBusy] = useState(false);
  const [modNotice, setModNotice] = useState<string | null>(null);
  const [modError, setModError] = useState<string | null>(null);

  // Username editing state
  const [editingUsername, setEditingUsername] = useState(false);
  const [usernameDraft, setUsernameDraft] = useState('');
  const [usernameBusy, setUsernameBusy] = useState(false);
  const [usernameError, setUsernameError] = useState<string | null>(null);

  // Profile Songs Upload form state
  const [songFile, setSongFile] = useState<File | null>(null);
  const [songTitle, setSongTitle] = useState('');
  const [songArtist, setSongArtist] = useState('');
  const [songVisibility, setSongVisibility] = useState<TrackVisibility>('public');
  const [songCoverURL, setSongCoverURL] = useState<string | undefined>(undefined);
  const [songErr, setSongErr] = useState<string | null>(null);
  const [songNotice, setSongNotice] = useState<string | null>(null);
  const [uploadingSong, setUploadingSong] = useState(false);

  // Profile ADS Upload form state
  const [adFile, setAdFile] = useState<File | null>(null);
  const [adDurationDetected, setAdDurationDetected] = useState<number | null>(null);
  const [adTitle, setAdTitle] = useState('');
  const [adSponsor, setAdSponsor] = useState('');
  const [adStartActive, setAdStartActive] = useState(true);
  const [adCoverURL, setAdCoverURL] = useState<string | undefined>(undefined);
  const [adErr, setAdErr] = useState<string | null>(null);
  const [adNotice, setAdNotice] = useState<string | null>(null);
  const [uploadingAd, setUploadingAd] = useState(false);

  if (!profile) return null;

  const targetIsDompinator = profile.username.toLowerCase() === 'dompinator';
  const showAdminModeration = viewerIsDompinator && !isOwnProfile && !targetIsDompinator && !profile.isStarterDemo;
  const targetCurrentlyBanned = isUserCurrentlyBanned(profile);
  const maxActiveAds = profile.planTier === 'pro' ? 3 : 1;
  const activeAdCount = userAds.filter((a) => a.isActive).length;

  const handlePfpPick = async (file: File | null) => {
    if (!file) return;
    setPfpError(null);
    setPfpBusy(true);
    try {
      await onChangePfpFile(file);
    } catch (err) {
      setPfpError(err instanceof Error ? err.message : 'Unable to update PFP.');
    } finally {
      setPfpBusy(false);
    }
  };

  const handleSongFilePick = async (file: File | null) => {
    setSongErr(null);
    setSongNotice(null);
    if (!file) {
      setSongFile(null);
      return;
    }
    const check = validateAudioFileFormat(file, 'song');
    if (!check.ok) {
      setSongFile(null);
      setSongErr(check.error || 'Only .mp3 and .m4a files over 1 minute are allowed.');
      return;
    }
    try {
      await validateAudioUploadForRole(file, 'song');
      setSongFile(file);
      if (!songTitle.trim()) {
        setSongTitle(file.name.replace(/\.(mp3|m4a)$/i, ''));
      }
    } catch (err) {
      setSongFile(null);
      setSongErr(err instanceof Error ? err.message : 'Songs must be over 1 minute.');
    }
  };

  const handleAdFilePick = async (file: File | null) => {
    setAdErr(null);
    setAdNotice(null);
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

  const handleAdCoverPick = async (file: File | null) => {
    if (!file) return;
    setAdErr(null);
    try {
      const dataUrl = await compressSquareImageToDataUrl(file, 192);
      setAdCoverURL(dataUrl);
    } catch (err) {
      setAdErr(err instanceof Error ? err.message : 'Unable to process AD picture.');
    }
  };

  const handleUploadAdSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adFile) {
      setAdErr('Choose an AD audio file first (.mp3/.m4a max 30s, or .wav under 20s).');
      return;
    }
    const effectiveActive = activeAdCount >= maxActiveAds ? false : adStartActive;
    setAdErr(null);
    setAdNotice(null);
    setUploadingAd(true);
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
      setAdNotice(
        effectiveActive
          ? 'AD created and activated!'
          : 'AD uploaded as Inactive (active limit reached or unchecked).'
      );
    } catch (err) {
      setAdErr(err instanceof Error ? err.message : 'Unable to create AD.');
    } finally {
      setUploadingAd(false);
    }
  };

  const handleSongCoverPick = async (file: File | null) => {
    if (!file) return;
    setSongErr(null);
    try {
      const dataUrl = await compressSquareImageToDataUrl(file, 192);
      setSongCoverURL(dataUrl);
    } catch (err) {
      setSongErr(err instanceof Error ? err.message : 'Unable to process song picture.');
    }
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!songFile) {
      setSongErr('Choose an .mp3 or .m4a file first.');
      return;
    }
    setSongErr(null);
    setSongNotice(null);
    setUploadingSong(true);
    try {
      await onUploadSongToProfile(
        songFile,
        songTitle.trim() || songFile.name.replace(/\.(mp3|m4a)$/i, ''),
        songArtist.trim() || profile.username,
        songVisibility,
        songCoverURL
      );
      setSongFile(null);
      setSongTitle('');
      setSongArtist('');
      setSongCoverURL(undefined);
      setSongNotice('Song uploaded to your profile.');
    } catch (err) {
      setSongErr(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploadingSong(false);
    }
  };

  const handlePromote = async () => {
    setPromoteBusy(true);
    try {
      await onPromotePro(profile, profile.planTier === 'pro' ? 'standard' : 'pro');
    } finally {
      setPromoteBusy(false);
    }
  };

  const resolveBanMinutes = (): number | null => {
    if (banPreset === 'infinite') return null;
    if (banPreset === '15m') return 15;
    if (banPreset === '1h') return 60;
    if (banPreset === '24h') return 24 * 60;
    if (banPreset === '7d') return 7 * 24 * 60;
    if (banPreset === '30d') return 30 * 24 * 60;
    const rawNum = Number(banCustomValue);
    if (!Number.isFinite(rawNum) || rawNum <= 0) {
      throw new Error('Enter a valid positive ban duration.');
    }
    if (banCustomUnit === 'minutes') return rawNum;
    if (banCustomUnit === 'hours') return rawNum * 60;
    return rawNum * 24 * 60;
  };

  const handleSendWarn = async (e: React.FormEvent) => {
    e.preventDefault();
    setModError(null);
    setModNotice(null);
    setWarnBusy(true);
    try {
      await onSendWarning(profile, warnMessage);
      setWarnMessage('');
      setModNotice(`Warning sent to ${profile.username}. It will pop up until they close it.`);
    } catch (err) {
      setModError(err instanceof Error ? err.message : 'Unable to send warning.');
    } finally {
      setWarnBusy(false);
    }
  };

  const handleBanSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setModError(null);
    setModNotice(null);
    setBanBusy(true);
    try {
      const minutes = resolveBanMinutes();
      await onBanUser(profile, banMessage, minutes);
      setModNotice(
        minutes === null
          ? `Banned ${profile.username} INFINITELY (until unbanned).`
          : `Banned ${profile.username}.`
      );
    } catch (err) {
      setModError(err instanceof Error ? err.message : 'Unable to ban account.');
    } finally {
      setBanBusy(false);
    }
  };

  const handleUnban = async () => {
    setModError(null);
    setModNotice(null);
    setBanBusy(true);
    try {
      await onUnbanUser(profile);
      setModNotice(`Unbanned ${profile.username}.`);
    } catch (err) {
      setModError(err instanceof Error ? err.message : 'Unable to unban account.');
    } finally {
      setBanBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${profile.username} profile`}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="rds-emerald-surface rounded-2xl max-w-2xl w-full p-6 space-y-6 my-8 relative">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close profile"
          className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header: PFP Bubble, Username, Plan Tier, Promote PRO (Dompinator only) */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pr-8">
          <div className="flex items-center gap-4">
            <div className="relative">
              <ProfileAvatarBubble
                photoURL={profile.photoURL}
                username={profile.username}
                sizeClass="w-16 h-16"
              />
              {isOwnProfile && !profile.isStarterDemo && (
                <label
                  title="Change PFP"
                  className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full rds-emerald-material text-slate-950 flex items-center justify-center cursor-pointer hover:brightness-110 shadow"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => void handlePfpPick(e.target.files?.[0] || null)}
                    className="hidden"
                  />
                </label>
              )}
            </div>

            <div>
              {editingUsername && isOwnProfile && !profile.isStarterDemo ? (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setUsernameError(null);
                    setUsernameBusy(true);
                    try {
                      await onChangeUsername(usernameDraft);
                      setEditingUsername(false);
                    } catch (err) {
                      setUsernameError(
                        err instanceof Error ? err.message : 'Unable to update username.'
                      );
                    } finally {
                      setUsernameBusy(false);
                    }
                  }}
                  className="flex flex-wrap items-center gap-2"
                >
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={32}
                    pattern="[a-zA-Z0-9_-]{2,32}"
                    value={usernameDraft}
                    onChange={(e) => setUsernameDraft(e.target.value)}
                    placeholder="New username"
                    aria-label="New username"
                    className="px-2.5 py-1 rounded-lg bg-[#080E0C] border border-emerald-500/35 text-sm font-semibold text-white focus:outline-none focus:border-emerald-400"
                  />
                  <button
                    type="submit"
                    disabled={usernameBusy}
                    className="px-2.5 py-1 rounded-lg rds-emerald-material text-slate-950 font-semibold text-xs hover:brightness-110 disabled:opacity-50 cursor-pointer"
                  >
                    {usernameBusy ? 'Saving...' : 'Save'}
                  </button>
                  <button
                    type="button"
                    disabled={usernameBusy}
                    onClick={() => {
                      setEditingUsername(false);
                      setUsernameError(null);
                    }}
                    className="px-2.5 py-1 rounded-lg border border-emerald-500/25 text-xs text-slate-300 hover:text-white cursor-pointer"
                  >
                    Cancel
                  </button>
                </form>
              ) : (
                <div className="flex items-center gap-2">
                  <h2 className="font-display text-2xl font-bold text-white">
                    {profile.username}
                  </h2>
                  {isOwnProfile && !profile.isStarterDemo && (
                    <button
                      type="button"
                      title="Change username"
                      aria-label="Change username"
                      onClick={() => {
                        setUsernameDraft(profile.username);
                        setUsernameError(null);
                        setEditingUsername(true);
                      }}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-emerald-500/25 text-[11px] font-medium text-emerald-300 hover:border-emerald-400 hover:text-emerald-200 cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" />
                      Edit
                    </button>
                  )}
                  {profile.planTier === 'pro' && (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-300">
                      <Crown className="w-3.5 h-3.5" />
                      PRO
                    </span>
                  )}
                  {targetCurrentlyBanned && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-500/20 border border-red-500/40 text-[11px] font-semibold text-red-300">
                      <Ban className="w-3 h-3" />
                      BANNED
                    </span>
                  )}
                </div>
              )}
              <div className="text-xs text-slate-400 mt-0.5">
                {profile.planTier === 'pro'
                  ? 'PRO Broadcaster · Up to 6 Channels'
                  : 'Standard Broadcaster · 1 Channel Max'}
              </div>
              {isOwnProfile && (
                <div className="text-[11px] text-emerald-300 mt-1">
                  {pfpBusy ? 'Updating PFP...' : 'Click the camera icon to change your PFP'}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isOwnProfile && viewerIsDompinator && !profile.isStarterDemo && onRequestResetStats && (
              <button
                type="button"
                onClick={onRequestResetStats}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-red-500/35 text-xs font-semibold text-red-200 hover:bg-red-950/50 cursor-pointer transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset All Plays &amp; Streams
              </button>
            )}

            {viewerIsDompinator && !profile.isStarterDemo && (
              <button
                type="button"
                disabled={promoteBusy}
                onClick={() => void handlePromote()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg rds-emerald-material text-slate-950 font-semibold text-xs hover:brightness-110 disabled:opacity-50 cursor-pointer transition"
              >
                <Crown className="w-3.5 h-3.5" />
                {promoteBusy
                  ? 'Updating...'
                  : profile.planTier === 'pro'
                  ? 'Remove PRO'
                  : 'Promote PRO'}
              </button>
            )}

            {isOwnProfile && onSignOut && (
              <button
                type="button"
                onClick={() => void onSignOut()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-emerald-500/25 text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            )}
          </div>
        </div>

        {(pfpError || usernameError) && (
          <div className="rounded-lg border border-red-500/40 bg-red-950/40 px-3.5 py-2 text-xs text-red-200">
            {usernameError || pfpError}
          </div>
        )}

        {/* Required Number Views: Plays & Streams */}
        <div className="grid grid-cols-2 gap-4">
          <div className="rounded-xl border border-emerald-500/20 bg-[#080E0C] p-4">
            <div className="text-xs text-slate-400">Plays (Radio &amp; Podcasts)</div>
            <div className="font-mono tabular-nums text-3xl font-bold text-white mt-1">
              {profile.totalPlays.toLocaleString()}
            </div>
          </div>
          <div className="rounded-xl border border-emerald-500/20 bg-[#080E0C] p-4">
            <div className="text-xs text-slate-400">Streams (Songs)</div>
            <div className="font-mono tabular-nums text-3xl font-bold text-emerald-300 mt-1">
              {profile.totalStreams.toLocaleString()}
            </div>
          </div>
        </div>

        {/* Dompinator Admin Moderation Controls (Warn / Ban / Unban / Permanent Remove) */}
        {showAdminModeration && (
          <div className="rounded-xl border border-amber-500/30 bg-[#0B0F0E] p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-amber-200">
                <ShieldAlert className="w-4 h-4 text-amber-400" />
                <span>Dompinator Admin Moderation</span>
              </div>
              <button
                type="button"
                onClick={() => onRequestRemoveAccount(profile)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600/90 hover:bg-red-500 text-white font-semibold text-xs cursor-pointer transition"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Remove Account
              </button>
            </div>

            {modError && (
              <div className="rounded-lg border border-red-500/40 bg-red-950/40 px-3 py-2 text-xs text-red-200">
                {modError}
              </div>
            )}
            {modNotice && (
              <div className="rounded-lg border border-emerald-500/35 bg-emerald-950/40 px-3 py-2 text-xs text-emerald-200">
                {modNotice}
              </div>
            )}

            {/* Current Ban Status + Unban Button */}
            {targetCurrentlyBanned && (
              <div className="rounded-lg border border-red-500/35 bg-red-950/35 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs text-red-100 space-y-0.5">
                  <div className="font-semibold text-red-300">
                    {Number(profile.banExpiresAtMs || 0) === 0
                      ? 'Currently Banned: INFINITE (until unbanned)'
                      : `Banned until ${new Date(Number(profile.banExpiresAtMs)).toLocaleString()}`}
                  </div>
                  {profile.banMessage && (
                    <div className="text-slate-300">Reason: {profile.banMessage}</div>
                  )}
                </div>
                <button
                  type="button"
                  disabled={banBusy}
                  onClick={() => void handleUnban()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs cursor-pointer disabled:opacity-50 shrink-0"
                >
                  <Unlock className="w-3.5 h-3.5" />
                  {banBusy ? 'Unbanning...' : 'Unban Account'}
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* WARN USER */}
              <form onSubmit={handleSendWarn} className="space-y-2 rounded-lg border border-amber-500/20 bg-[#080E0C] p-3">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-200">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
                  <span>Send Persistent Warning</span>
                </div>
                <textarea
                  rows={2}
                  required
                  maxLength={500}
                  value={warnMessage}
                  onChange={(e) => setWarnMessage(e.target.value)}
                  placeholder="Warning message (stays on screen until closed)..."
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#0B1210] border border-amber-500/25 text-xs text-white focus:outline-none focus:border-amber-400 resize-none"
                />
                <button
                  type="submit"
                  disabled={warnBusy || !warnMessage.trim()}
                  className="w-full py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold text-xs cursor-pointer disabled:opacity-50 transition"
                >
                  {warnBusy ? 'Sending...' : 'Warn User'}
                </button>
              </form>

              {/* BAN USER */}
              <form onSubmit={handleBanSubmit} className="space-y-2 rounded-lg border border-red-500/20 bg-[#080E0C] p-3">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-200">
                  <Ban className="w-3.5 h-3.5 text-red-400" />
                  <span>{targetCurrentlyBanned ? 'Update Ban' : 'Ban Account'}</span>
                </div>
                <textarea
                  rows={2}
                  maxLength={500}
                  value={banMessage}
                  onChange={(e) => setBanMessage(e.target.value)}
                  placeholder="Ban message shown to user..."
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#0B1210] border border-red-500/25 text-xs text-white focus:outline-none focus:border-red-400 resize-none"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Ban duration"
                    value={banPreset}
                    onChange={(e) => setBanPreset(e.target.value as BanDurationPreset)}
                    className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#0B1210] border border-red-500/25 text-xs text-white focus:outline-none focus:border-red-400"
                  >
                    <option value="15m">15 Minutes</option>
                    <option value="1h">1 Hour</option>
                    <option value="24h">24 Hours</option>
                    <option value="7d">7 Days</option>
                    <option value="30d">30 Days</option>
                    <option value="infinite">INFINITE (Until Unbanned)</option>
                    <option value="custom">Custom Time...</option>
                  </select>
                  {banPreset === 'custom' && (
                    <div className="flex items-center gap-1.5 w-full">
                      <input
                        type="number"
                        min={1}
                        max={9999}
                        value={banCustomValue}
                        onChange={(e) => setBanCustomValue(e.target.value)}
                        className="w-20 px-2 py-1 rounded bg-[#0B1210] border border-red-500/25 text-xs text-white"
                      />
                      <select
                        value={banCustomUnit}
                        onChange={(e) =>
                          setBanCustomUnit(e.target.value as 'minutes' | 'hours' | 'days')
                        }
                        className="flex-1 px-2 py-1 rounded bg-[#0B1210] border border-red-500/25 text-xs text-white"
                      >
                        <option value="minutes">Minutes</option>
                        <option value="hours">Hours</option>
                        <option value="days">Days</option>
                      </select>
                    </div>
                  )}
                </div>
                <button
                  type="submit"
                  disabled={banBusy}
                  className="w-full py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white font-semibold text-xs cursor-pointer disabled:opacity-50 transition"
                >
                  {banBusy
                    ? 'Applying...'
                    : banPreset === 'infinite'
                    ? 'Ban INFINITE'
                    : 'Ban Account'}
                </button>
              </form>
            </div>
          </div>
        )}

        {/* 3 Profile Sections: Songs | Radio & Podcasts | ADS (soon) */}
        <div className="space-y-4 pt-2 border-t border-emerald-500/15">
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#080E0C] border border-emerald-500/20 w-fit">
            <button
              type="button"
              onClick={() => setActiveTab('songs')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-semibold cursor-pointer transition ${
                activeTab === 'songs'
                  ? 'bg-emerald-500/20 text-emerald-200'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Music className="w-3.5 h-3.5" />
              <span>Songs ({userSongs.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('radio_podcasts')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-semibold cursor-pointer transition ${
                activeTab === 'radio_podcasts'
                  ? 'bg-emerald-500/20 text-emerald-200'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Radio className="w-3.5 h-3.5" />
              <span>Radio &amp; Podcasts ({userChannels.length + userPodcasts.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('ads')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-semibold cursor-pointer transition ${
                activeTab === 'ads'
                  ? 'bg-emerald-500/20 text-emerald-200'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Megaphone className="w-3.5 h-3.5" />
              <span>ADS ({userAds.length})</span>
            </button>
          </div>

          {/* SECTION 1: SONGS */}
          {activeTab === 'songs' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg font-semibold text-white">
                  Songs ({userSongs.length})
                </h3>
                <span className="text-xs text-slate-400">
                  {isOwnProfile ? 'Upload .mp3 or .m4a (Over 1 minute)' : `Public songs by ${profile.username}`}
                </span>
              </div>

              {/* Upload Song to Profile Form (Own Profile only) */}
              {isOwnProfile && !profile.isStarterDemo && (
                <form
                  onSubmit={handleUploadSubmit}
                  className="rounded-xl border border-emerald-500/20 bg-[#080E0C] p-4 space-y-3"
                >
                  {songErr && (
                    <div className="flex items-start gap-2 rounded-lg border border-red-500/40 bg-red-950/40 px-3 py-2 text-xs text-red-200">
                      <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                      <span>{songErr}</span>
                    </div>
                  )}
                  {songNotice && (
                    <div className="flex items-center gap-2 rounded-lg border border-emerald-500/35 bg-emerald-950/40 px-3 py-2 text-xs text-emerald-200">
                      <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>{songNotice}</span>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-3 rounded-lg border border-dashed border-emerald-500/30 px-3 py-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Upload className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span className="text-xs text-slate-300 truncate">
                        {songFile ? songFile.name : 'Pick .mp3 or .m4a song (over 1m)...'}
                      </span>
                    </div>
                    <input
                      type="file"
                      accept=".mp3,.m4a,audio/mpeg,audio/mp4,audio/x-m4a"
                      onChange={(e) => void handleSongFilePick(e.target.files?.[0] || null)}
                      className="text-xs text-slate-300 file:mr-2 file:py-1 file:px-2.5 file:rounded file:border-0 file:text-xs file:font-semibold file:bg-emerald-500/20 file:text-emerald-200 cursor-pointer"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      maxLength={100}
                      value={songTitle}
                      onChange={(e) => setSongTitle(e.target.value)}
                      placeholder="Song title"
                      className="px-3 py-2 rounded-lg bg-[#0B1210] border border-emerald-500/20 text-xs text-white focus:outline-none focus:border-emerald-400"
                    />
                    <input
                      type="text"
                      maxLength={80}
                      value={songArtist}
                      onChange={(e) => setSongArtist(e.target.value)}
                      placeholder={`Artist (default: ${profile.username})`}
                      className="px-3 py-2 rounded-lg bg-[#0B1210] border border-emerald-500/20 text-xs text-white focus:outline-none focus:border-emerald-400"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-3">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-500/25 bg-[#0B1210] text-xs text-emerald-200 hover:border-emerald-400 cursor-pointer">
                        <ImageIcon className="w-3.5 h-3.5" />
                        <span>{songCoverURL ? 'Picture Added' : 'Add Song Picture'}</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={(e) => void handleSongCoverPick(e.target.files?.[0] || null)}
                          className="hidden"
                        />
                      </label>
                      {songCoverURL && (
                        <button
                          type="button"
                          onClick={() => setSongCoverURL(undefined)}
                          className="text-xs text-slate-400 hover:text-red-300 cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-4 text-xs text-slate-300">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="radio"
                          name="profile_song_vis"
                          checked={songVisibility === 'public'}
                          onChange={() => setSongVisibility('public')}
                          className="accent-emerald-400"
                        />
                        <span>Public (Song Browser)</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="radio"
                          name="profile_song_vis"
                          checked={songVisibility === 'channel_only'}
                          onChange={() => setSongVisibility('channel_only')}
                          className="accent-emerald-400"
                        />
                        <span>Private</span>
                      </label>
                    </div>

                    <button
                      type="submit"
                      disabled={uploadingSong || !songFile}
                      className="px-4 py-1.5 rounded-lg rds-emerald-material text-slate-950 font-semibold text-xs hover:brightness-110 disabled:opacity-50 cursor-pointer"
                    >
                      {uploadingSong ? 'Uploading...' : 'Upload Song'}
                    </button>
                  </div>
                </form>
              )}

              {/* Uploaded Songs List */}
              {userSongs.length === 0 ? (
                <p className="text-xs text-slate-400 py-3">
                  No songs uploaded yet.
                </p>
              ) : (
                <div className="divide-y divide-emerald-500/10 max-h-60 overflow-y-auto">
                  {userSongs.map((track) => (
                    <div
                      key={track.id}
                      className="py-2.5 flex items-center justify-between gap-3 text-sm"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <SongCoverArt
                          coverImageURL={track.coverImageURL}
                          alt={track.title}
                          className="w-9 h-9 rounded-md"
                          iconClassName="w-4 h-4"
                        />
                        <div className="min-w-0">
                          {onOpenSongMenu ? (
                            <button
                              type="button"
                              onClick={() => onOpenSongMenu(track)}
                              className="font-medium text-slate-100 hover:text-emerald-300 hover:underline truncate block text-left cursor-pointer"
                            >
                              {track.title}
                            </button>
                          ) : (
                            <div className="font-medium text-slate-100 truncate">
                              {track.title}
                            </div>
                          )}
                          <div className="text-xs text-slate-400 font-mono tabular-nums">
                            {formatDuration(track.durationSeconds)} · {track.playCount} streams ·{' '}
                            {track.visibility === 'public' ? 'Public' : 'Private'}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => onPlaySong(track)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-500/15 text-emerald-200 text-xs font-medium hover:bg-emerald-500/25 cursor-pointer"
                        >
                          <Play className="w-3 h-3" />
                          Play
                        </button>

                        {isOwnProfile && !track.isStarterDemo && (
                          <button
                            type="button"
                            onClick={() =>
                              void onToggleSongVisibility(
                                track,
                                track.visibility === 'public' ? 'channel_only' : 'public'
                              )
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-emerald-500/25 text-xs text-slate-200 hover:border-emerald-400 cursor-pointer"
                          >
                            {track.visibility === 'public' ? (
                              <>
                                <Lock className="w-3 h-3" />
                                Private
                              </>
                            ) : (
                              <>
                                <Globe className="w-3 h-3 text-emerald-400" />
                                Make Public
                              </>
                            )}
                          </button>
                        )}

                        {(isOwnProfile || viewerIsDompinator) && !track.isStarterDemo && onRequestDeleteSong && (
                          <button
                            type="button"
                            onClick={() => onRequestDeleteSong(track)}
                            title={`Delete ${track.title}`}
                            aria-label={`Delete ${track.title}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-red-500/30 text-xs text-red-300 hover:bg-red-950/50 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            Delete
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* SECTION 2: RADIO & PODCASTS */}
          {activeTab === 'radio_podcasts' && (
            <div className="space-y-5">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-base font-semibold text-white">
                    Radio Channels ({userChannels.length})
                  </h3>
                  <span className="text-xs text-slate-400">24/7 Synchronized Stations</span>
                </div>

                {userChannels.length === 0 ? (
                  <p className="text-xs text-slate-400 py-2">
                    No radio channels created yet.
                  </p>
                ) : (
                  <div className="divide-y divide-emerald-500/10 max-h-56 overflow-y-auto">
                    {userChannels.map((ch) => {
                      const isFav = favoriteChannelIds.has(ch.id);
                      return (
                        <div
                          key={ch.id}
                          className="py-2.5 flex items-center justify-between gap-3 text-sm"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <ChannelShieldCover
                              coverType={ch.coverType}
                              coverImageURL={ch.coverImageURL}
                              alt={ch.name}
                              className="w-10 h-10 rounded-md"
                            />
                            <div className="min-w-0">
                              {onOpenChannelMenu ? (
                                <button
                                  type="button"
                                  onClick={() => onOpenChannelMenu(ch)}
                                  className="font-medium text-slate-100 hover:text-emerald-300 hover:underline truncate block text-left cursor-pointer"
                                >
                                  {ch.name}
                                </button>
                              ) : (
                                <div className="font-medium text-slate-100 truncate">{ch.name}</div>
                              )}
                              <div className="text-xs text-slate-400 font-mono tabular-nums flex items-center gap-2">
                                <span>{ch.frequency}</span>
                                <span aria-hidden="true">·</span>
                                <span>{ch.genre}</span>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-1">
                                  <Headphones className="w-3 h-3 text-emerald-400" />
                                  {trueListenersByChannelId?.[ch.id] ?? ch.activeListeners}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>{ch.totalPlays.toLocaleString()} plays</span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => onToggleFavoriteChannel(ch)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-xs cursor-pointer ${
                                isFav
                                  ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-200'
                                  : 'border-emerald-500/25 text-slate-300 hover:border-emerald-400'
                              }`}
                            >
                              <Heart className={`w-3 h-3 ${isFav ? 'fill-emerald-400 text-emerald-400' : ''}`} />
                              <span>{isFav ? 'Following' : 'Follow'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onTuneInChannel(ch)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md rds-emerald-material text-slate-950 text-xs font-semibold cursor-pointer"
                            >
                              <Play className="w-3 h-3" />
                              Tune In
                            </button>
                            {(isOwnProfile || viewerIsDompinator) && !ch.isStarterDemo && onRequestDeleteChannel && (
                              <button
                                type="button"
                                onClick={() => onRequestDeleteChannel(ch)}
                                title={`Delete ${ch.name}`}
                                aria-label={`Delete ${ch.name}`}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-red-500/30 text-xs text-red-300 hover:bg-red-950/50 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="space-y-3 pt-3 border-t border-emerald-500/15">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-base font-semibold text-white">
                    Podcasts ({userPodcasts.length})
                  </h3>
                  <span className="text-xs text-slate-400">Click to open episode list</span>
                </div>

                {userPodcasts.length === 0 ? (
                  <p className="text-xs text-slate-400 py-1">
                    No podcasts published yet. Create one in Discover → Podcasts.
                  </p>
                ) : (
                  <div className="divide-y divide-emerald-500/10 max-h-44 overflow-y-auto">
                    {userPodcasts.map((pod) => (
                      <div
                        key={pod.id}
                        className="py-2.5 flex items-center justify-between gap-3 text-sm"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {pod.coverImageURL ? (
                            <img
                              src={pod.coverImageURL}
                              alt={pod.title}
                              className="w-9 h-9 rounded-md object-cover border border-emerald-500/30 shrink-0"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-md rds-emerald-material text-slate-950 flex items-center justify-center shrink-0">
                              <Mic className="w-4 h-4" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="font-medium text-slate-100 truncate">{pod.title}</div>
                            <div className="text-xs text-slate-400 font-mono tabular-nums">
                              {pod.category} · {pod.episodeCount} ep{pod.episodeCount === 1 ? '' : 's'} ·{' '}
                              {pod.totalPlays.toLocaleString()} plays
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onPlayPodcast(pod)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md rds-emerald-material text-slate-950 text-xs font-semibold cursor-pointer shrink-0"
                        >
                          <Play className="w-3 h-3" />
                          Episodes
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SECTION 3: ADS */}
          {activeTab === 'ads' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-lg font-semibold text-white">
                    ADS ({userAds.length})
                  </h3>
                  <p className="text-xs text-slate-400">
                    {isOwnProfile
                      ? `MAX ${maxActiveAds} active AD${maxActiveAds > 1 ? 'S' : ''} (${
                          profile.planTier === 'pro' ? 'PRO: 3 ADS' : 'Standard: 1 AD'
                        }) · Max 30s (.mp3/.m4a) or under 20s (.wav)`
                      : `Active ADS created by ${profile.username}`}
                  </p>
                </div>
                {isOwnProfile && (
                  <span className="font-mono tabular-nums text-xs px-2.5 py-1 rounded-md border border-emerald-500/30 bg-[#080E0C] text-emerald-300">
                    {activeAdCount} / {maxActiveAds} Active ON
                  </span>
                )}
              </div>

              {adErr && (
                <div className="flex items-start gap-2 rounded-lg border border-red-500/40 bg-red-950/40 px-3 py-2 text-xs text-red-200">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <span>{adErr}</span>
                </div>
              )}
              {adNotice && (
                <div className="flex items-center gap-2 rounded-lg border border-emerald-500/35 bg-emerald-950/40 px-3 py-2 text-xs text-emerald-200">
                  <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>{adNotice}</span>
                </div>
              )}

              {isOwnProfile && !profile.isStarterDemo && (
                <form
                  onSubmit={handleUploadAdSubmit}
                  className="rounded-xl border border-emerald-500/20 bg-[#080E0C] p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-3 rounded-lg border border-dashed border-emerald-500/30 px-3 py-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Upload className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span className="text-xs text-slate-300 truncate">
                        {adFile
                          ? `${adFile.name}${
                              adDurationDetected ? ` (${adDurationDetected}s)` : ''
                            }`
                          : 'Pick AD audio (.mp3/.m4a ≤30s or .wav <20s)...'}
                      </span>
                    </div>
                    <input
                      type="file"
                      accept=".mp3,.m4a,.wav,audio/mpeg,audio/mp4,audio/x-m4a,audio/wav,audio/x-wav"
                      onChange={(e) => void handleAdFilePick(e.target.files?.[0] || null)}
                      className="text-xs text-slate-300 file:mr-2 file:py-1 file:px-2.5 file:rounded file:border-0 file:text-xs file:font-semibold file:bg-emerald-500/20 file:text-emerald-200 cursor-pointer"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      maxLength={100}
                      value={adTitle}
                      onChange={(e) => setAdTitle(e.target.value)}
                      placeholder="AD Title"
                      className="px-3 py-2 rounded-lg bg-[#0B1210] border border-emerald-500/20 text-xs text-white focus:outline-none focus:border-emerald-400"
                    />
                    <input
                      type="text"
                      maxLength={80}
                      value={adSponsor}
                      onChange={(e) => setAdSponsor(e.target.value)}
                      placeholder={`Sponsor / Brand (default: ${profile.username})`}
                      className="px-3 py-2 rounded-lg bg-[#0B1210] border border-emerald-500/20 text-xs text-white focus:outline-none focus:border-emerald-400"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-3">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-500/25 bg-[#0B1210] text-xs text-emerald-200 hover:border-emerald-400 cursor-pointer">
                        <ImageIcon className="w-3.5 h-3.5" />
                        <span>{adCoverURL ? 'Picture Added' : 'Add AD Picture'}</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={(e) => void handleAdCoverPick(e.target.files?.[0] || null)}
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
                        checked={activeAdCount >= maxActiveAds ? false : adStartActive}
                        disabled={activeAdCount >= maxActiveAds}
                        onChange={(e) => setAdStartActive(e.target.checked)}
                        className="accent-emerald-400"
                      />
                      <span>
                        {activeAdCount >= maxActiveAds
                          ? 'Upload as Inactive (limit reached)'
                          : 'Set Active immediately'}
                      </span>
                    </label>

                    <button
                      type="submit"
                      disabled={uploadingAd || !adFile}
                      className="px-4 py-1.5 rounded-lg rds-emerald-material text-slate-950 font-semibold text-xs hover:brightness-110 disabled:opacity-50 cursor-pointer"
                    >
                      {uploadingAd ? 'Uploading...' : 'Create & Upload AD'}
                    </button>
                  </div>
                </form>
              )}

              {userAds.length === 0 ? (
                <p className="text-xs text-slate-400 py-3">
                  No ADS uploaded yet.
                </p>
              ) : (
                <div className="divide-y divide-emerald-500/10 max-h-64 overflow-y-auto">
                  {userAds.map((ad) => (
                    <div
                      key={ad.id}
                      className={`py-2.5 flex items-center justify-between gap-3 text-sm ${
                        !ad.isActive ? 'opacity-65' : ''
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <SongCoverArt
                          coverImageURL={ad.coverImageURL}
                          alt={ad.title}
                          className="w-9 h-9 rounded-md"
                          iconClassName="w-4 h-4"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-slate-100 truncate">{ad.title}</span>
                            <span
                              className={`text-[10px] font-mono uppercase px-1.5 py-0.5 rounded shrink-0 ${
                                ad.isActive
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : 'bg-slate-800 text-slate-300'
                              }`}
                            >
                              {ad.isActive ? 'Active' : 'Inactive'}
                            </span>
                          </div>
                          <div className="text-xs text-slate-400 font-mono tabular-nums truncate">
                            {ad.sponsorName} · {formatDuration(ad.durationSeconds)} · {ad.playCount}{' '}
                            plays
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => onPlayAd(ad)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-500/15 text-emerald-200 text-xs font-medium hover:bg-emerald-500/25 cursor-pointer"
                        >
                          <Play className="w-3 h-3" />
                          Play
                        </button>

                        {isOwnProfile && (
                          <button
                            type="button"
                            onClick={async () => {
                              setAdErr(null);
                              setAdNotice(null);
                              try {
                                await onToggleAdActive(ad, !ad.isActive);
                              } catch (err) {
                                setAdErr(
                                  err instanceof Error ? err.message : 'Unable to toggle AD status.'
                                );
                              }
                            }}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-xs cursor-pointer ${
                              ad.isActive
                                ? 'border-amber-500/35 text-amber-200 hover:border-amber-400'
                                : 'border-emerald-500/35 text-emerald-200 hover:border-emerald-400'
                            }`}
                          >
                            <Power className="w-3 h-3" />
                            {ad.isActive ? 'Inactivate' : 'Activate'}
                          </button>
                        )}

                        {(isOwnProfile || viewerIsDompinator) && (
                          <button
                            type="button"
                            onClick={() => onRequestDeleteAd(ad)}
                            title={`Delete ${ad.title}`}
                            aria-label={`Delete ${ad.title}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-red-500/30 text-xs text-red-300 hover:bg-red-950/50 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            Delete
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
