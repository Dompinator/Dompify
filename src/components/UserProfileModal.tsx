import React, { useState } from 'react';
import {
  AlertCircle,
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
  Radio,
  Upload,
  X,
} from 'lucide-react';
import { validateAudioFileFormat } from '../lib/audioValidator';
import { formatDuration } from '../lib/cooldowns';
import { compressSquareImageToDataUrl } from '../services/rdsService';
import type { AudioTrack, Podcast, RadioChannel, TrackVisibility, UserProfile } from '../types/rds';
import { ChannelShieldCover, SongCoverArt } from './HexShieldArt';
import { ProfileAvatarBubble } from './SidebarLayout';

type ProfileSectionTab = 'songs' | 'radio_podcasts' | 'ads';

interface UserProfileModalProps {
  profile: UserProfile | null;
  isOwnProfile: boolean;
  viewerIsDompinator: boolean;
  userSongs: AudioTrack[];
  userChannels: RadioChannel[];
  userPodcasts: Podcast[];
  favoriteChannelIds: Set<string>;
  onClose: () => void;
  onPromotePro: (targetUser: UserProfile, nextTier: 'pro' | 'standard') => Promise<void>;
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
  onTuneInChannel: (channel: RadioChannel) => void;
  onToggleFavoriteChannel: (channel: RadioChannel) => void;
  onOpenChannelMenu?: (channel: RadioChannel) => void;
  onPlayPodcast: (podcast: Podcast) => void;
  onSignOut?: () => Promise<void>;
}

export function UserProfileModal({
  profile,
  isOwnProfile,
  viewerIsDompinator,
  userSongs,
  userChannels,
  userPodcasts,
  favoriteChannelIds,
  onClose,
  onPromotePro,
  onChangePfpFile,
  onChangeUsername,
  onUploadSongToProfile,
  onToggleSongVisibility,
  onPlaySong,
  onOpenSongMenu,
  onTuneInChannel,
  onToggleFavoriteChannel,
  onOpenChannelMenu,
  onPlayPodcast,
  onSignOut,
}: UserProfileModalProps) {
  const [activeTab, setActiveTab] = useState<ProfileSectionTab>('songs');
  const [pfpBusy, setPfpBusy] = useState(false);
  const [pfpError, setPfpError] = useState<string | null>(null);
  const [promoteBusy, setPromoteBusy] = useState(false);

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

  if (!profile) return null;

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

  const handleSongFilePick = (file: File | null) => {
    setSongErr(null);
    setSongNotice(null);
    if (!file) {
      setSongFile(null);
      return;
    }
    const check = validateAudioFileFormat(file);
    if (!check.ok) {
      setSongFile(null);
      setSongErr(check.error || 'Only .mp3 and .m4a files are allowed.');
      return;
    }
    setSongFile(file);
    if (!songTitle.trim()) {
      setSongTitle(file.name.replace(/\.(mp3|m4a)$/i, ''));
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
                </div>
              )}
              <div className="text-xs text-slate-400 mt-0.5">
                {profile.planTier === 'pro'
                  ? 'PRO Broadcaster · Up to 3 Channels'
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
              <span>ADS (soon)</span>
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
                  {isOwnProfile ? 'Upload .mp3 or .m4a (No .wav)' : `Public songs by ${profile.username}`}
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
                        {songFile ? songFile.name : 'Pick .mp3 or .m4a song...'}
                      </span>
                    </div>
                    <input
                      type="file"
                      accept=".mp3,.m4a,audio/mpeg,audio/mp4,audio/x-m4a"
                      onChange={(e) => handleSongFilePick(e.target.files?.[0] || null)}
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
                                  {ch.activeListeners}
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
                  <span className="text-xs text-slate-400">Full Podcast publishing coming soon</span>
                </div>

                {userPodcasts.length === 0 ? (
                  <p className="text-xs text-slate-400 py-1">
                    No podcasts published yet. Creator podcast uploads are coming soon.
                  </p>
                ) : (
                  <div className="divide-y divide-emerald-500/10 max-h-44 overflow-y-auto">
                    {userPodcasts.map((pod) => (
                      <div
                        key={pod.id}
                        className="py-2.5 flex items-center justify-between gap-3 text-sm"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-9 h-9 rounded-md rds-emerald-material text-slate-950 flex items-center justify-center shrink-0">
                            <Mic className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="font-medium text-slate-100 truncate">{pod.title}</div>
                            <div className="text-xs text-slate-400 font-mono tabular-nums">
                              {pod.category} · {formatDuration(pod.durationSeconds)} · {pod.plays.toLocaleString()} plays
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onPlayPodcast(pod)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md rds-emerald-material text-slate-950 text-xs font-semibold cursor-pointer shrink-0"
                        >
                          <Play className="w-3 h-3" />
                          Play
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SECTION 3: ADS (soon) */}
          {activeTab === 'ads' && (
            <div className="rounded-xl border border-emerald-500/20 bg-[#080E0C] p-6 text-center space-y-2.5">
              <div className="w-10 h-10 rounded-xl rds-emerald-material text-slate-950 flex items-center justify-center mx-auto">
                <Megaphone className="w-5 h-5" />
              </div>
              <h3 className="font-display text-lg font-semibold text-white">
                Creator ADS &amp; AD MENU (Coming Soon)
              </h3>
              <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
                Publish public audio sponsor spots on your profile for radio channels to pick inside their AD MENU. Right now, scheduled AD BREAK blocks automatically skip on air.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
