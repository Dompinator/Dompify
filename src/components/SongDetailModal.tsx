import React, { useEffect, useState } from 'react';
import { Camera, Check, Crown, Globe, Lock, Play, Trash2, X } from 'lucide-react';
import { formatDuration } from '../lib/cooldowns';
import { compressSquareImageToDataUrl } from '../services/rdsService';
import type { AudioTrack, TrackVisibility, UserProfile } from '../types/rds';
import { CreatorBadgeIcon, SongCoverArt } from './HexShieldArt';
import { ShareButton } from './ShareButton';
import { ProfileAvatarBubble } from './SidebarLayout';

interface SongDetailModalProps {
  track: AudioTrack | null;
  creatorProfile: UserProfile | null;
  isOwner: boolean;
  viewerIsDompinator?: boolean;
  onClose: () => void;
  onOpenCreatorProfile: (creatorId: string) => void;
  onPlayAudio: (track: AudioTrack) => void;
  onRequestDeleteTrack?: (track: AudioTrack) => void;
  onUpdateTrack: (
    track: AudioTrack,
    updates: {
      title: string;
      artistOrHost: string;
      visibility: TrackVisibility;
      coverImageURL?: string;
    }
  ) => Promise<void>;
}

export function SongDetailModal({
  track,
  creatorProfile,
  isOwner,
  viewerIsDompinator = false,
  onClose,
  onOpenCreatorProfile,
  onPlayAudio,
  onRequestDeleteTrack,
  onUpdateTrack,
}: SongDetailModalProps) {
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [visibility, setVisibility] = useState<TrackVisibility>('public');
  const [coverDraft, setCoverDraft] = useState<string | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!track) return;
    setTitle(track.title);
    setArtist(track.artistOrHost);
    setVisibility(track.visibility);
    setCoverDraft(track.coverImageURL);
    setErrorMsg(null);
    setSavedMsg(null);
  }, [track]);

  if (!track) return null;

  const creatorName = creatorProfile?.username || track.ownerName;
  const creatorPhoto = creatorProfile?.photoURL;
  const lowerName = track.fileName.toLowerCase();
  const ext = lowerName.endsWith('.wav') ? '.wav' : lowerName.endsWith('.m4a') ? '.m4a' : '.mp3';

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
    if (!title.trim()) {
      setErrorMsg('Title is required.');
      return;
    }
    setErrorMsg(null);
    setSavedMsg(null);
    setSaving(true);
    try {
      await onUpdateTrack(track, {
        title: title.trim(),
        artistOrHost: artist.trim() || creatorName,
        visibility: track.kind === 'talk' ? 'channel_only' : visibility,
        coverImageURL: coverDraft ?? '',
      });
      setSavedMsg('Changes saved.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update song.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={track.title}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="rds-emerald-surface rounded-2xl max-w-lg w-full p-6 space-y-5 my-8 relative">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close song menu"
          className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Song Header */}
        <div className="flex items-start gap-4 pr-6">
          <SongCoverArt
            coverImageURL={isOwner && !track.isStarterDemo ? coverDraft : track.coverImageURL}
            alt={track.title}
            className="w-20 h-20 rounded-xl"
            iconClassName="w-8 h-8"
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-emerald-300 font-medium">
              <span>{track.kind === 'talk' ? 'Talk Segment' : 'Song'}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{ext}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {formatDuration(track.durationSeconds)}
              </span>
            </div>
            <h2 className="font-display text-xl font-bold text-white mt-0.5 truncate">
              {track.title}
            </h2>
            <div className="text-xs text-slate-300 truncate">{track.artistOrHost}</div>
            <div className="flex items-center gap-2 font-mono tabular-nums text-xs text-slate-400 mt-1.5">
              <span className="text-emerald-300">
                {track.playCount.toLocaleString()} streams
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                {track.visibility === 'public' ? (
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

        {/* Creator Profile & Play */}
        <div className="rounded-xl border border-emerald-500/20 bg-[#080E0C] p-4 flex items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="text-xs text-slate-400">Uploaded by</div>
            <button
              type="button"
              onClick={() => onOpenCreatorProfile(track.ownerId)}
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
                <div className="text-[11px] text-slate-400">Open creator profile</div>
              </div>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <ShareButton type="song" id={track.id} itemName={track.title} />
            {(isOwner || viewerIsDompinator) && !track.isStarterDemo && onRequestDeleteTrack && (
              <button
                type="button"
                onClick={() => onRequestDeleteTrack(track)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-red-500/35 text-xs font-semibold text-red-300 hover:bg-red-950/50 cursor-pointer shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete
              </button>
            )}
            <button
              type="button"
              onClick={() => onPlayAudio(track)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg rds-emerald-material text-slate-950 font-semibold text-xs hover:brightness-110 cursor-pointer shrink-0"
            >
              <Play className="w-3.5 h-3.5" />
              Play
            </button>
          </div>
        </div>

        {/* Owner Quick Edit Controls */}
        {isOwner && !track.isStarterDemo && (
          <form
            onSubmit={handleSave}
            className="rounded-xl border border-emerald-500/20 bg-[#080E0C] p-4 space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-white">
                Edit Your {track.kind === 'talk' ? 'Talk Segment' : 'Song'}
              </h3>
              <span className="text-[11px] text-slate-400">Owner controls</span>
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
              <label className={`space-y-1 block ${track.kind === 'talk' ? 'sm:col-span-2' : ''}`}>
                <span className="text-[11px] text-slate-400">Title</span>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg bg-[#0B1210] border border-emerald-500/20 text-xs text-white focus:outline-none focus:border-emerald-400"
                />
              </label>

              {track.kind === 'song' && (
                <label className="space-y-1 block">
                  <span className="text-[11px] text-slate-400">Artist</span>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={artist}
                    onChange={(e) => setArtist(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg bg-[#0B1210] border border-emerald-500/20 text-xs text-white focus:outline-none focus:border-emerald-400"
                  />
                </label>
              )}
            </div>

            {track.kind === 'song' && (
              <div className="flex items-center gap-4 text-xs text-slate-300">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="song_detail_vis"
                    checked={visibility === 'public'}
                    onChange={() => setVisibility('public')}
                    className="accent-emerald-400"
                  />
                  <span>Public (Song Browser)</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="song_detail_vis"
                    checked={visibility === 'channel_only'}
                    onChange={() => setVisibility('channel_only')}
                    className="accent-emerald-400"
                  />
                  <span>Private</span>
                </label>
              </div>
            )}

            <div className="flex justify-end">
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
