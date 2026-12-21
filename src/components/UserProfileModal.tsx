import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Ban,
  Camera,
  Check,
  Crown,
  Disc3,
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
  Plus,
  Power,
  Radio,
  RotateCcw,
  ShieldAlert,
  Trash2,
  Unlock,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { validateAudioFileFormat, validateAudioUploadForRole } from '../lib/audioValidator';
import { formatDuration } from '../lib/cooldowns';
import { compressSquareImageToDataUrl, isUserCurrentlyBanned } from '../services/rdsService';
import {
  CREATOR_MILESTONE_BADGES,
  getCreatorMilestoneBadge,
  getNextCreatorMilestoneBadge,
  MIN_ALBUM_SONGS,
  type Album,
  type AudioAd,
  type AudioTrack,
  type Podcast,
  type RadioChannel,
  type SongReactionRecord,
  type SongReactionValue,
  type TopFanRecord,
  type TrackVisibility,
  type UserProfile,
} from '../types/rds';
import { ChannelShieldCover, CreatorBadgeIcon, SongCoverArt } from './HexShieldArt';
import { ShareButton } from './ShareButton';
import { SongReactionButtons } from './SongReactionButtons';
import { ProfileAvatarBubble } from './SidebarLayout';

type ProfileSectionTab = 'songs' | 'radio_podcasts' | 'ads';
type BanDurationPreset = '15m' | '1h' | '24h' | '7d' | '30d' | 'infinite' | 'custom';

interface UserProfileModalProps {
  profile: UserProfile | null;
  isOwnProfile: boolean;
  viewerIsDompinator: boolean;
  userSongs: AudioTrack[];
  userAlbums: Album[];
  allKnownTracksById?: Record<string, AudioTrack>;
  userChannels: RadioChannel[];
  userPodcasts: Podcast[];
  userAds: AudioAd[];
  topFans?: TopFanRecord[];
  favoriteChannelIds: Set<string>;
  trueListenersByChannelId?: Record<string, number>;
  onOpenUserProfileByUid?: (uid: string) => void;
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
  onCreateAlbum: (input: {
    title: string;
    trackIds: string[];
    coverImageURL?: string;
    isPublic?: boolean;
  }) => Promise<void>;
  onUpdateAlbum: (
    album: Album,
    updates: {
      title: string;
      trackIds: string[];
      coverImageURL?: string;
      isPublic: boolean;
    }
  ) => Promise<void>;
  onPlayAlbum: (album: Album, orderedTracks: AudioTrack[]) => void;
  onRequestDeleteAlbum?: (album: Album) => void;
  onToggleSongVisibility: (track: AudioTrack, next: TrackVisibility) => Promise<void>;
  onPlaySong: (track: AudioTrack) => void;
  onOpenSongMenu?: (track: AudioTrack) => void;
  onRequestDeleteSong?: (track: AudioTrack) => void;
  songReactions?: Record<string, SongReactionRecord>;
  onReactToSong?: (track: AudioTrack, reaction: SongReactionValue) => void;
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
  userAlbums,
  allKnownTracksById = {},
  userChannels,
  userPodcasts,
  userAds,
  topFans = [],
  favoriteChannelIds,
  trueListenersByChannelId = {},
  onOpenUserProfileByUid,
  onClose,
  onPromotePro,
  onSendWarning,
  onBanUser,
  onUnbanUser,
  onRequestRemoveAccount,
  onChangePfpFile,
  onChangeUsername,
  onUploadSongToProfile,
  onCreateAlbum,
  onUpdateAlbum,
  onPlayAlbum,
  onRequestDeleteAlbum,
  onToggleSongVisibility,
  onPlaySong,
  onOpenSongMenu,
  onRequestDeleteSong,
  songReactions = {},
  onReactToSong,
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
  const [showTopFans, setShowTopFans] = useState(false);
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

  // Profile Songs & Albums Upload form state
  const [songBoxMode, setSongBoxMode] = useState<'song' | 'album'>('song');
  const [songFile, setSongFile] = useState<File | null>(null);
  const [songTitle, setSongTitle] = useState('');
  const [songArtist, setSongArtist] = useState('');
  const [songVisibility, setSongVisibility] = useState<TrackVisibility>('public');
  const [songCoverURL, setSongCoverURL] = useState<string | undefined>(undefined);
  const [songErr, setSongErr] = useState<string | null>(null);
  const [songNotice, setSongNotice] = useState<string | null>(null);
  const [uploadingSong, setUploadingSong] = useState(false);

  // Album creation & viewing state
  const [selectedAlbumId, setSelectedAlbumId] = useState<string | null>(null);
  const [editingAlbumId, setEditingAlbumId] = useState<string | null>(null);
  const [albumTitle, setAlbumTitle] = useState('');
  const [albumCoverURL, setAlbumCoverURL] = useState<string | undefined>(undefined);
  const [albumIsPublic, setAlbumIsPublic] = useState(true);
  const [albumSelectedTrackIds, setAlbumSelectedTrackIds] = useState<string[]>([]);
  const [albumErr, setAlbumErr] = useState<string | null>(null);
  const [albumNotice, setAlbumNotice] = useState<string | null>(null);
  const [uploadingAlbum, setUploadingAlbum] = useState(false);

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

  useEffect(() => {
    setSelectedAlbumId(null);
    setEditingAlbumId(null);
    setSongBoxMode('song');
    setShowTopFans(false);
    setAlbumErr(null);
    setAlbumNotice(null);
    setSongErr(null);
    setSongNotice(null);
    setEditingUsername(false);
    setUsernameError(null);
  }, [profile?.uid]);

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

  const handleAlbumCoverPick = async (file: File | null) => {
    if (!file) return;
    setAlbumErr(null);
    try {
      const dataUrl = await compressSquareImageToDataUrl(file, 256);
      setAlbumCoverURL(dataUrl);
    } catch (err) {
      setAlbumErr(err instanceof Error ? err.message : 'Unable to process album photo.');
    }
  };

  const toggleAlbumTrackSelection = (trackId: string) => {
    setAlbumSelectedTrackIds((prev) =>
      prev.includes(trackId) ? prev.filter((id) => id !== trackId) : [...prev, trackId]
    );
  };

  const openCreateAlbumBox = () => {
    setAlbumErr(null);
    setAlbumNotice(null);
    setEditingAlbumId(null);
    setAlbumTitle('');
    setAlbumCoverURL(undefined);
    setAlbumIsPublic(true);
    setAlbumSelectedTrackIds([]);
    setSelectedAlbumId(null);
    setSongBoxMode('album');
  };

  const openEditAlbumBox = (album: Album) => {
    setAlbumErr(null);
    setAlbumNotice(null);
    setEditingAlbumId(album.id);
    setAlbumTitle(album.title);
    setAlbumCoverURL(album.coverImageURL);
    setAlbumIsPublic(album.isPublic);
    setAlbumSelectedTrackIds(album.trackIds);
    setSelectedAlbumId(null);
    setSongBoxMode('album');
  };

  const handleUploadAlbumSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAlbumErr(null);
    setAlbumNotice(null);
    const cleanTitle = albumTitle.trim();
    if (cleanTitle.length < 2) {
      setAlbumErr('Album title must be at least 2 characters.');
      return;
    }
    if (albumSelectedTrackIds.length < MIN_ALBUM_SONGS) {
      setAlbumErr(`Select at least ${MIN_ALBUM_SONGS} songs for your album.`);
      return;
    }
    setUploadingAlbum(true);
    try {
      const editingTarget = editingAlbumId
        ? userAlbums.find((a) => a.id === editingAlbumId) || null
        : null;
      if (editingTarget) {
        await onUpdateAlbum(editingTarget, {
          title: cleanTitle,
          trackIds: albumSelectedTrackIds,
          coverImageURL: albumCoverURL,
          isPublic: albumIsPublic,
        });
        setAlbumNotice(`Updated album "${cleanTitle}".`);
      } else {
        await onCreateAlbum({
          title: cleanTitle,
          trackIds: albumSelectedTrackIds,
          coverImageURL: albumCoverURL,
          isPublic: albumIsPublic,
        });
        setAlbumNotice(`Uploaded album "${cleanTitle}" (${albumSelectedTrackIds.length} songs).`);
      }
      setEditingAlbumId(null);
      setAlbumTitle('');
      setAlbumCoverURL(undefined);
      setAlbumSelectedTrackIds([]);
      setSongBoxMode('song');
    } catch (err) {
      setAlbumErr(err instanceof Error ? err.message : 'Could not save album.');
    } finally {
      setUploadingAlbum(false);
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
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-2xl font-bold text-white">
                    {profile.username}
                  </h2>
                  {profile.planTier === 'pro' && (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-300">
                      <Crown className="w-3.5 h-3.5" />
                      PRO
                    </span>
                  )}
                  <CreatorBadgeIcon totalStreams={profile.totalStreams} size={22} />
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
            {!profile.isStarterDemo && (
              <ShareButton
                type="user"
                id={profile.uid}
                label="Share"
                itemName={`@${profile.username}`}
              />
            )}
            {isOwnProfile && !profile.isStarterDemo && (
              <button
                type="button"
                onClick={() => setShowTopFans((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border text-xs font-semibold whitespace-nowrap cursor-pointer transition ${
                  showTopFans
                    ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                    : 'border-emerald-500/35 bg-[#080E0C] text-emerald-300 hover:border-emerald-400'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                Top Fans
              </button>
            )}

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

        {/* Private Top Fans Panel (Strictly visible ONLY to the profile owner) */}
        {isOwnProfile && showTopFans && (
          <div
            aria-label="Private Top Fans"
            className="rounded-xl border border-emerald-500/35 bg-[#08100D] p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-emerald-300" />
                <h3 className="font-display text-sm font-bold text-white">Your Top Fans</h3>
                <span className="inline-flex items-center gap-1 text-[11px] text-emerald-300/90">
                  <Lock className="w-3 h-3" />
                  Only you can see this
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowTopFans(false)}
                className="text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Close
              </button>
            </div>

            {topFans.length === 0 ? (
              <p className="text-xs text-slate-400 py-2">
                No fan listens recorded yet. When other members stream your songs, tune into your radio stations, or play your podcasts, your top supporters will appear privately here.
              </p>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {topFans.map((fan, index) => (
                  <div
                    key={fan.fanId}
                    className="flex items-center justify-between gap-3 rounded-lg border border-emerald-500/15 bg-[#0B1511] px-3 py-2"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-6 text-xs font-mono tabular-nums font-bold text-emerald-300 shrink-0">
                        #{index + 1}
                      </span>
                      <ProfileAvatarBubble
                        photoURL={fan.fanPhotoURL}
                        username={fan.fanUsername}
                        sizeClass="w-8 h-8"
                      />
                      <div className="min-w-0">
                        {onOpenUserProfileByUid ? (
                          <button
                            type="button"
                            onClick={() => onOpenUserProfileByUid(fan.fanId)}
                            className="text-xs font-semibold text-white hover:text-emerald-300 hover:underline truncate block cursor-pointer text-left"
                          >
                            {fan.fanUsername}
                          </button>
                        ) : (
                          <div className="text-xs font-semibold text-white truncate">
                            {fan.fanUsername}
                          </div>
                        )}
                        <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                          {fan.songStreams} songs · {fan.radioPlays} radio · {fan.podcastPlays} podcasts
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="font-mono tabular-nums text-sm font-bold text-emerald-300">
                        {fan.listenCount.toLocaleString()}
                      </div>
                      <div className="text-[10px] text-slate-400">total listens</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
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

        {/* Creator Stream Milestone Badges */}
        {(() => {
          const currentBadge = getCreatorMilestoneBadge(profile.totalStreams);
          const nextBadge = getNextCreatorMilestoneBadge(profile.totalStreams);
          return (
            <div className="rounded-xl border border-emerald-500/15 bg-[#080E0C] px-4 py-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-200">
                  Creator Stream Badges
                  {currentBadge ? ` · ${currentBadge.label} Unlocked` : ' · Earn at 100 Streams'}
                </span>
                <span className="font-mono tabular-nums text-slate-400">
                  {nextBadge
                    ? `Next: ${nextBadge.label} (${profile.totalStreams.toLocaleString()} / ${nextBadge.threshold.toLocaleString()} streams)`
                    : 'Max Tier Reached (Ruby)'}
                </span>
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                {CREATOR_MILESTONE_BADGES.map((b) => {
                  const unlocked = profile.totalStreams >= b.threshold;
                  return (
                    <div
                      key={b.tier}
                      className={`rounded-lg border px-2 py-1.5 flex items-center gap-1.5 transition ${
                        unlocked
                          ? 'border-emerald-500/35 bg-emerald-500/10'
                          : 'border-emerald-500/10 bg-[#060A09] opacity-45'
                      }`}
                    >
                      <CreatorBadgeIcon totalStreams={b.threshold} tierOverride={b.tier} size={18} />
                      <div className="min-w-0 leading-tight">
                        <div className="text-[11px] font-semibold text-white truncate">
                          {b.label}
                        </div>
                        <div className="text-[10px] font-mono tabular-nums text-slate-400">
                          {b.threshold.toLocaleString()}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}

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

          {/* SECTION 1: SONGS & ALBUMS */}
          {activeTab === 'songs' && (() => {
            const trackMap: Record<string, AudioTrack> = { ...allKnownTracksById };
            userSongs.forEach((s) => {
              trackMap[s.id] = s;
            });

            const resolveAlbumTracks = (album: Album): AudioTrack[] => {
              const list: AudioTrack[] = [];
              for (const tid of album.trackIds) {
                const tr = trackMap[tid];
                if (!tr) continue;
                if (!isOwnProfile && !viewerIsDompinator && tr.visibility !== 'public') continue;
                list.push(tr);
              }
              return list;
            };

            const activeAlbum = selectedAlbumId
              ? userAlbums.find((a) => a.id === selectedAlbumId) || null
              : null;
            const activeAlbumTracks = activeAlbum ? resolveAlbumTracks(activeAlbum) : [];

            return (
              <div className="space-y-5">
                {/* ALBUMS STRIP (Above all songs, displayed as little square photos) */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-display text-base font-semibold text-white">
                        Albums ({userAlbums.length})
                      </h3>
                      <p className="text-xs text-slate-400">
                        {isOwnProfile
                          ? `Group at least ${MIN_ALBUM_SONGS} songs into an album · Songs stay in your Songs browser`
                          : `Albums by ${profile.username}`}
                      </p>
                    </div>

                    {isOwnProfile && !profile.isStarterDemo && (
                      <button
                        type="button"
                        onClick={() => {
                          if (songBoxMode === 'album') {
                            setEditingAlbumId(null);
                            setSongBoxMode('song');
                          } else {
                            openCreateAlbumBox();
                          }
                        }}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition ${
                          songBoxMode === 'album'
                            ? 'border border-emerald-500/35 bg-[#080E0C] text-emerald-200 hover:border-emerald-400'
                            : 'rds-emerald-material text-slate-950 hover:brightness-110'
                        }`}
                      >
                        <Plus className="w-3.5 h-3.5" />
                        {songBoxMode === 'album' ? 'Back to Upload Song' : 'Create Album'}
                      </button>
                    )}
                  </div>

                  {albumNotice && (
                    <div className="flex items-center gap-2 rounded-lg border border-emerald-500/35 bg-emerald-950/40 px-3 py-2 text-xs text-emerald-200">
                      <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>{albumNotice}</span>
                    </div>
                  )}

                  {/* Selected Album Detail List */}
                  {activeAlbum ? (
                    <div className="rounded-xl border border-emerald-500/25 bg-[#080E0C] p-4 space-y-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex items-center gap-3.5 min-w-0">
                          <div className="w-16 h-16 rounded-lg overflow-hidden border border-emerald-500/30 bg-[#0C1512] shrink-0 flex items-center justify-center">
                            {activeAlbum.coverImageURL ? (
                              <img
                                src={activeAlbum.coverImageURL}
                                alt={activeAlbum.title}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <Disc3 className="w-7 h-7 text-emerald-400" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="text-[11px] text-emerald-300 font-medium">
                              Album · {activeAlbum.isPublic ? 'Public' : 'Private'}
                            </div>
                            <h4 className="font-display text-lg font-bold text-white truncate">
                              {activeAlbum.title}
                            </h4>
                            <div className="text-xs text-slate-400 font-mono tabular-nums">
                              {activeAlbumTracks.length} song{activeAlbumTracks.length === 1 ? '' : 's'}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => setSelectedAlbumId(null)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-500/25 text-xs text-slate-300 hover:text-white cursor-pointer"
                          >
                            <ArrowLeft className="w-3.5 h-3.5" />
                            All Albums
                          </button>

                          {activeAlbumTracks.length > 0 && (
                            <button
                              type="button"
                              onClick={() => onPlayAlbum(activeAlbum, activeAlbumTracks)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg rds-emerald-material text-slate-950 font-semibold text-xs hover:brightness-110 cursor-pointer"
                            >
                              <Play className="w-3.5 h-3.5" />
                              Play Album
                            </button>
                          )}

                          {isOwnProfile && !profile.isStarterDemo && (
                            <button
                              type="button"
                              onClick={() => openEditAlbumBox(activeAlbum)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-500/25 text-xs text-emerald-200 hover:border-emerald-400 cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" />
                              Edit
                            </button>
                          )}

                          {(isOwnProfile || viewerIsDompinator) &&
                            !profile.isStarterDemo &&
                            onRequestDeleteAlbum && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedAlbumId(null);
                                  onRequestDeleteAlbum(activeAlbum);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-500/30 text-xs text-red-300 hover:bg-red-950/50 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                                Delete
                              </button>
                            )}
                        </div>
                      </div>

                      {activeAlbumTracks.length === 0 ? (
                        <p className="text-xs text-slate-400 py-2">
                          No playable songs available in this album.
                        </p>
                      ) : (
                        <div className="divide-y divide-emerald-500/10 max-h-56 overflow-y-auto">
                          {activeAlbumTracks.map((track, idx) => (
                            <div
                              key={`${activeAlbum.id}_${track.id}`}
                              className="py-2 flex items-center justify-between gap-3 text-sm"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span className="w-5 text-right font-mono tabular-nums text-xs text-slate-400 shrink-0">
                                  {idx + 1}.
                                </span>
                                <SongCoverArt
                                  coverImageURL={track.coverImageURL}
                                  alt={track.title}
                                  className="w-8 h-8 rounded-md"
                                  iconClassName="w-3.5 h-3.5"
                                />
                                <div className="min-w-0">
                                  {onOpenSongMenu ? (
                                    <button
                                      type="button"
                                      onClick={() => onOpenSongMenu(track)}
                                      className="font-medium text-slate-100 hover:text-emerald-300 hover:underline truncate block text-left cursor-pointer text-xs sm:text-sm"
                                    >
                                      {track.title}
                                    </button>
                                  ) : (
                                    <div className="font-medium text-slate-100 truncate text-xs sm:text-sm">
                                      {track.title}
                                    </div>
                                  )}
                                  <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                                    {formatDuration(track.durationSeconds)} · {track.playCount} streams
                                  </div>
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={() => onPlaySong(track)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-500/15 text-emerald-200 text-xs font-medium hover:bg-emerald-500/25 cursor-pointer shrink-0"
                              >
                                <Play className="w-3 h-3" />
                                Play
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : userAlbums.length === 0 ? (
                    <p className="text-xs text-slate-400 py-1">
                      {isOwnProfile
                        ? `No albums yet. Click "Create Album" to group at least ${MIN_ALBUM_SONGS} of your songs.`
                        : 'No albums published yet.'}
                    </p>
                  ) : (
                    <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-3">
                      {userAlbums.map((alb) => {
                        const albTracks = resolveAlbumTracks(alb);
                        return (
                          <button
                            key={alb.id}
                            type="button"
                            onClick={() => setSelectedAlbumId(alb.id)}
                            className="group text-left cursor-pointer space-y-1.5"
                          >
                            <div className="relative aspect-square w-full rounded-lg overflow-hidden border border-emerald-500/25 bg-[#0A1310] group-hover:border-emerald-400 transition">
                              {alb.coverImageURL ? (
                                <img
                                  src={alb.coverImageURL}
                                  alt={alb.title}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                                />
                              ) : (
                                <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-emerald-950 to-[#070B09] text-emerald-400">
                                  <Disc3 className="w-8 h-8" />
                                </div>
                              )}
                              <div
                                aria-hidden="true"
                                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent"
                              />
                              <span className="absolute bottom-1.5 right-1.5 font-mono tabular-nums text-[10px] font-semibold text-emerald-200">
                                {albTracks.length} songs
                              </span>
                            </div>
                            <div className="text-xs font-semibold text-slate-100 group-hover:text-emerald-300 truncate">
                              {alb.title}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Upload Song OR Upload Album Box (Own Profile only) */}
                {isOwnProfile && !profile.isStarterDemo && songBoxMode === 'song' && (
                  <form
                    onSubmit={handleUploadSubmit}
                    className="rounded-xl border border-emerald-500/20 bg-[#080E0C] p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-sm font-semibold text-white">
                        Upload Song
                      </span>
                      <span className="text-[11px] text-slate-400">
                        .mp3 or .m4a (Over 1 minute)
                      </span>
                    </div>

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

                {isOwnProfile && !profile.isStarterDemo && songBoxMode === 'album' && (
                  <form
                    onSubmit={handleUploadAlbumSubmit}
                    className="rounded-xl border border-emerald-400/35 bg-[#080E0C] p-4 space-y-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-sm font-semibold text-emerald-200">
                        {editingAlbumId ? 'Edit Album' : 'Upload Album'}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingAlbumId(null);
                          setSongBoxMode('song');
                        }}
                        className="text-xs text-slate-400 hover:text-white cursor-pointer"
                      >
                        Switch to Upload Song
                      </button>
                    </div>

                    {albumErr && (
                      <div className="flex items-start gap-2 rounded-lg border border-red-500/40 bg-red-950/40 px-3 py-2 text-xs text-red-200">
                        <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                        <span>{albumErr}</span>
                      </div>
                    )}

                    <div className="flex items-center gap-3.5">
                      <div className="w-16 h-16 rounded-lg overflow-hidden border border-emerald-500/30 bg-[#0B1210] shrink-0 flex items-center justify-center">
                        {albumCoverURL ? (
                          <img
                            src={albumCoverURL}
                            alt="Album cover preview"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Disc3 className="w-6 h-6 text-emerald-400/70" />
                        )}
                      </div>

                      <div className="flex-1 min-w-0 space-y-2">
                        <input
                          type="text"
                          required
                          minLength={2}
                          maxLength={80}
                          value={albumTitle}
                          onChange={(e) => setAlbumTitle(e.target.value)}
                          placeholder="Album title (e.g. Emerald Sessions)"
                          className="w-full px-3 py-2 rounded-lg bg-[#0B1210] border border-emerald-500/20 text-xs text-white focus:outline-none focus:border-emerald-400"
                        />
                        <div className="flex flex-wrap items-center gap-3">
                          <label className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-emerald-500/25 bg-[#0B1210] text-xs text-emerald-200 hover:border-emerald-400 cursor-pointer">
                            <ImageIcon className="w-3.5 h-3.5" />
                            <span>{albumCoverURL ? 'Change Square Photo' : 'Add Album Photo'}</span>
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              onChange={(e) => void handleAlbumCoverPick(e.target.files?.[0] || null)}
                              className="hidden"
                            />
                          </label>
                          {albumCoverURL && (
                            <button
                              type="button"
                              onClick={() => setAlbumCoverURL(undefined)}
                              className="text-xs text-slate-400 hover:text-red-300 cursor-pointer"
                            >
                              Remove Photo
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Choose Songs for Album (Minimum 4 required) */}
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-slate-200">
                          Choose Songs for Album (songs remain in your Songs browser)
                        </span>
                        <span
                          className={`font-mono tabular-nums font-semibold ${
                            albumSelectedTrackIds.length >= MIN_ALBUM_SONGS
                              ? 'text-emerald-300'
                              : 'text-amber-300'
                          }`}
                        >
                          {albumSelectedTrackIds.length} / {MIN_ALBUM_SONGS}+ selected
                        </span>
                      </div>

                      {userSongs.length < MIN_ALBUM_SONGS ? (
                        <div className="rounded-lg border border-amber-500/30 bg-amber-950/30 px-3 py-2.5 text-xs text-amber-200 flex flex-wrap items-center justify-between gap-2">
                          <span>
                            You have {userSongs.length} song{userSongs.length === 1 ? '' : 's'}. Upload at least {MIN_ALBUM_SONGS - userSongs.length} more song{MIN_ALBUM_SONGS - userSongs.length === 1 ? '' : 's'} first.
                          </span>
                          <button
                            type="button"
                            onClick={() => setSongBoxMode('song')}
                            className="px-2.5 py-1 rounded bg-amber-400/20 border border-amber-400/40 text-amber-100 font-semibold cursor-pointer"
                          >
                            Upload Songs
                          </button>
                        </div>
                      ) : (
                        <div className="max-h-48 overflow-y-auto divide-y divide-emerald-500/10 rounded-lg border border-emerald-500/20 bg-[#0B1210] px-2.5">
                          {userSongs.map((track) => {
                            const checked = albumSelectedTrackIds.includes(track.id);
                            return (
                              <label
                                key={track.id}
                                className="py-2 flex items-center justify-between gap-2.5 text-xs cursor-pointer"
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggleAlbumTrackSelection(track.id)}
                                    className="accent-emerald-400 shrink-0"
                                  />
                                  <SongCoverArt
                                    coverImageURL={track.coverImageURL}
                                    alt={track.title}
                                    className="w-7 h-7 rounded"
                                    iconClassName="w-3 h-3"
                                  />
                                  <div className="min-w-0">
                                    <div className="font-medium text-slate-100 truncate">
                                      {track.title}
                                    </div>
                                    <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                                      {formatDuration(track.durationSeconds)} ·{' '}
                                      {track.visibility === 'public' ? 'Public' : 'Private'}
                                    </div>
                                  </div>
                                </div>
                              </label>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <div className="flex items-center gap-4 text-xs text-slate-300">
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="radio"
                            name="album_vis"
                            checked={albumIsPublic}
                            onChange={() => setAlbumIsPublic(true)}
                            className="accent-emerald-400"
                          />
                          <span>Public Album</span>
                        </label>
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="radio"
                            name="album_vis"
                            checked={!albumIsPublic}
                            onChange={() => setAlbumIsPublic(false)}
                            className="accent-emerald-400"
                          />
                          <span>Private</span>
                        </label>
                      </div>

                      <button
                        type="submit"
                        disabled={
                          uploadingAlbum ||
                          albumTitle.trim().length < 2 ||
                          albumSelectedTrackIds.length < MIN_ALBUM_SONGS
                        }
                        className="px-4 py-1.5 rounded-lg rds-emerald-material text-slate-950 font-semibold text-xs hover:brightness-110 disabled:opacity-50 cursor-pointer"
                      >
                        {uploadingAlbum
                          ? 'Saving...'
                          : editingAlbumId
                          ? 'Save Album'
                          : 'Upload Album'}
                      </button>
                    </div>
                  </form>
                )}

                <div className="flex items-center justify-between pt-2 border-t border-emerald-500/15">
                  <h3 className="font-display text-lg font-semibold text-white">
                    Songs ({userSongs.length})
                  </h3>
                  <span className="text-xs text-slate-400">
                    {isOwnProfile ? 'All uploaded songs' : `Public songs by ${profile.username}`}
                  </span>
                </div>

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
                        {onReactToSong && !track.isStarterDemo && (
                          <SongReactionButtons
                            track={track}
                            myReaction={songReactions[track.id]?.reaction || null}
                            onReact={onReactToSong}
                            size="compact"
                          />
                        )}
                        <ShareButton type="song" id={track.id} itemName={track.title} compact />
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
            );
          })()}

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
                            <ShareButton type="radio" id={ch.id} itemName={ch.name} compact />
                            <div className="inline-flex items-center gap-1.5">
                              <span
                                className="text-xs font-mono font-semibold tabular-nums text-slate-300"
                                title={`${(ch.followerCount ?? 0).toLocaleString()} likes`}
                              >
                                {(ch.followerCount ?? 0).toLocaleString()}
                              </span>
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
                            </div>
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
                        <div className="flex items-center gap-2 shrink-0">
                          <ShareButton type="podcast" id={pod.id} itemName={pod.title} compact />
                          <button
                            type="button"
                            onClick={() => onPlayPodcast(pod)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md rds-emerald-material text-slate-950 text-xs font-semibold cursor-pointer shrink-0"
                          >
                            <Play className="w-3 h-3" />
                            Episodes
                          </button>
                        </div>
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
