import React, { useState } from 'react';
import {
  AlertCircle,
  Check,
  Crown,
  Headphones,
  Mic,
  Play,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { validateAudioUploadForRole } from '../lib/audioValidator';
import { formatDuration } from '../lib/cooldowns';
import type { Podcast, PodcastEpisode, UserProfile } from '../types/rds';
import { CreatorBadgeIcon } from './HexShieldArt';
import { MicRecorderWidget } from './MicRecorderWidget';
import { ShareButton } from './ShareButton';
import { ProfileAvatarBubble } from './SidebarLayout';

interface PodcastDetailModalProps {
  podcast: Podcast | null;
  episodes: PodcastEpisode[];
  creatorProfile: UserProfile | null;
  isOwner: boolean;
  viewerIsDompinator: boolean;
  isSignedIn: boolean;
  activeEpisodeId: string | null;
  onClose: () => void;
  onOpenCreatorProfile: (creatorId: string) => void;
  onPlayEpisode: (podcast: Podcast, episode: PodcastEpisode) => void;
  onCreateEpisode: (
    podcast: Podcast,
    file: File,
    title: string,
    description: string
  ) => Promise<void>;
  onRequestDeleteEpisode: (podcast: Podcast, episode: PodcastEpisode) => void;
  onRequestDeletePodcast: (podcast: Podcast) => void;
}

export function PodcastDetailModal({
  podcast,
  episodes,
  creatorProfile,
  isOwner,
  viewerIsDompinator,
  isSignedIn,
  activeEpisodeId,
  onClose,
  onOpenCreatorProfile,
  onPlayEpisode,
  onCreateEpisode,
  onRequestDeleteEpisode,
  onRequestDeletePodcast,
}: PodcastDetailModalProps) {
  const [sourceMode, setSourceMode] = useState<'file' | 'mic'>('file');
  const [showAddForm, setShowAddForm] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [epTitle, setEpTitle] = useState('');
  const [epDescription, setEpDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formNotice, setFormNotice] = useState<string | null>(null);

  if (!podcast) return null;

  const creatorName = creatorProfile?.username || podcast.ownerName;
  const creatorPhoto = creatorProfile?.photoURL || podcast.ownerPhotoURL;
  const canManage = isSignedIn && (isOwner || viewerIsDompinator);

  const handleFilePick = async (file: File | null) => {
    setFormError(null);
    setFormNotice(null);
    if (!file) {
      setSelectedFile(null);
      return;
    }
    try {
      await validateAudioUploadForRole(file, 'podcast');
      setSelectedFile(file);
      if (!epTitle.trim()) {
        setEpTitle(file.name.replace(/\.(mp3|m4a|wav)$/i, ''));
      }
    } catch (err) {
      setSelectedFile(null);
      setFormError(
        err instanceof Error
          ? err.message
          : 'Choose a valid .mp3, .m4a, or .wav (< 20s) file.'
      );
    }
  };

  const handleSaveEpisode = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormNotice(null);
    if (!selectedFile) {
      setFormError('Upload an audio file or record from your microphone first.');
      return;
    }
    setSaving(true);
    try {
      const cleanTitle =
        epTitle.trim() ||
        selectedFile.name.replace(/\.(mp3|m4a|wav)$/i, '') ||
        `Episode ${episodes.length + 1}`;
      await onCreateEpisode(podcast, selectedFile, cleanTitle, epDescription.trim());
      setSelectedFile(null);
      setEpTitle('');
      setEpDescription('');
      setFormNotice(`Saved episode "${cleanTitle}".`);
      setShowAddForm(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save episode.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={podcast.title}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="rds-emerald-surface rounded-2xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden relative">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close podcast menu"
          className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer z-10"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Podcast Show Header */}
        <div className="p-6 border-b border-emerald-500/15 space-y-4 shrink-0">
          <div className="flex items-start gap-4 pr-8">
            {podcast.coverImageURL ? (
              <img
                src={podcast.coverImageURL}
                alt={podcast.title}
                className="w-16 h-16 rounded-xl object-cover border border-emerald-500/30 shrink-0"
              />
            ) : (
              <div className="w-16 h-16 rounded-xl rds-emerald-material text-slate-950 flex items-center justify-center shrink-0">
                <Mic className="w-7 h-7" />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div className="text-xs text-emerald-300 font-medium">
                {podcast.category} ·{' '}
                <span className="font-mono tabular-nums">
                  {episodes.length} episode{episodes.length === 1 ? '' : 's'}
                </span>{' '}
                ·{' '}
                <span className="font-mono tabular-nums">
                  {podcast.totalPlays.toLocaleString()} plays
                </span>
              </div>
              <h2 className="font-display text-xl sm:text-2xl font-bold text-white mt-0.5 truncate">
                {podcast.title}
              </h2>
              {podcast.description && (
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed mt-1.5">
                  {podcast.description}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={() => onOpenCreatorProfile(podcast.ownerId)}
              className="inline-flex items-center gap-2.5 text-left group cursor-pointer"
            >
              <ProfileAvatarBubble
                photoURL={creatorPhoto}
                username={creatorName}
                sizeClass="w-8 h-8"
              />
              <div>
                <div className="flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-white group-hover:text-emerald-300 transition">
                  <span>{creatorName}</span>
                  {creatorProfile?.planTier === 'pro' && (
                    <Crown className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  )}
                  <CreatorBadgeIcon totalStreams={creatorProfile?.totalStreams || 0} size={16} />
                </div>
                <div className="text-[11px] text-slate-400">Open creator profile</div>
              </div>
            </button>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <ShareButton type="podcast" id={podcast.id} itemName={podcast.title} />
              {canManage && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setFormError(null);
                      setFormNotice(null);
                      setShowAddForm((v) => !v);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg rds-emerald-material text-slate-950 font-semibold text-xs hover:brightness-110 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {showAddForm ? 'Close Episode Form' : 'New Episode'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onRequestDeletePodcast(podcast)}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-red-500/35 text-xs font-medium text-red-300 hover:bg-red-950/50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete Show
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Scrollable Body: Create Episode Form + Episodes List */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {formNotice && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-500/35 bg-emerald-950/40 px-3.5 py-2 text-xs text-emerald-200">
              <Check className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{formNotice}</span>
            </div>
          )}

          {canManage && showAddForm && (
            <form
              onSubmit={(e) => void handleSaveEpisode(e)}
              className="rounded-xl border border-emerald-500/30 bg-[#080E0C] p-4 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-sm font-semibold text-white">
                  Create Podcast Episode
                </h3>
                <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0C1512] border border-emerald-500/20">
                  <button
                    type="button"
                    onClick={() => {
                      setSourceMode('file');
                      setFormError(null);
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                      sourceMode === 'file'
                        ? 'bg-emerald-500/20 text-emerald-200'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Sound File
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSourceMode('mic');
                      setFormError(null);
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                      sourceMode === 'mic'
                        ? 'bg-emerald-500/20 text-emerald-200'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Mic className="w-3.5 h-3.5" />
                    Record Mic
                  </button>
                </div>
              </div>

              {formError && (
                <div className="flex items-start gap-2 rounded-lg border border-red-500/40 bg-red-950/40 px-3 py-2 text-xs text-red-200">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              {sourceMode === 'file' ? (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-dashed border-emerald-500/35 bg-[#0B1210] px-4 py-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Upload className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span className="text-xs text-slate-300 truncate">
                      {selectedFile
                        ? selectedFile.name
                        : 'Choose sound file (.mp3, .m4a, or .wav < 20s)...'}
                    </span>
                  </div>
                  <input
                    type="file"
                    accept=".mp3,.m4a,.wav,audio/mpeg,audio/mp4,audio/x-m4a,audio/wav,audio/x-wav"
                    onChange={(e) => void handleFilePick(e.target.files?.[0] || null)}
                    className="text-xs text-slate-300 file:mr-2 file:py-1 file:px-2.5 file:rounded file:border-0 file:text-xs file:font-semibold file:bg-emerald-500/20 file:text-emerald-200 cursor-pointer"
                  />
                </div>
              ) : (
                <MicRecorderWidget
                  preferWavUnder20s={false}
                  fileNameBase={`podcast_ep_${episodes.length + 1}`}
                  helperLabel="Record your podcast episode directly in the browser (encoded to .mp3)."
                  hasReadyFile={Boolean(selectedFile)}
                  readyFileName={selectedFile?.name}
                  onRecordedFile={(file) => {
                    setFormError(null);
                    setSelectedFile(file);
                    if (!epTitle.trim()) {
                      setEpTitle(`Episode ${episodes.length + 1}`);
                    }
                  }}
                />
              )}

              <div className="space-y-3">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-300">Episode Title</span>
                  <input
                    type="text"
                    maxLength={100}
                    value={epTitle}
                    onChange={(e) => setEpTitle(e.target.value)}
                    placeholder={`Episode ${episodes.length + 1}: Studio Session`}
                    className="w-full px-3.5 py-2 rounded-lg bg-[#0B1210] border border-emerald-500/25 text-sm text-white focus:outline-none focus:border-emerald-400"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-300">Episode Description</span>
                  <textarea
                    rows={2}
                    maxLength={400}
                    value={epDescription}
                    onChange={(e) => setEpDescription(e.target.value)}
                    placeholder="What is this episode about?"
                    className="w-full px-3.5 py-2 rounded-lg bg-[#0B1210] border border-emerald-500/25 text-xs text-white focus:outline-none focus:border-emerald-400"
                  />
                </label>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={saving || !selectedFile}
                  className="px-5 py-2 rounded-lg rds-emerald-material text-slate-950 font-semibold text-xs hover:brightness-110 disabled:opacity-50 cursor-pointer"
                >
                  {saving ? 'Saving Episode...' : 'Save Episode'}
                </button>
              </div>
            </form>
          )}

          {/* Episodes List */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-white">
                Episodes ({episodes.length})
              </h3>
              <span className="text-xs text-slate-400">Click Play on any episode to listen</span>
            </div>

            {episodes.length === 0 ? (
              <div className="rounded-xl border border-emerald-500/15 bg-[#080E0C] p-6 text-center text-xs sm:text-sm text-slate-400">
                {canManage
                  ? 'No episodes published yet. Click "New Episode" above to upload an audio file or record with your mic.'
                  : 'This podcast has no episodes published yet.'}
              </div>
            ) : (
              <div className="divide-y divide-emerald-500/10 rounded-xl border border-emerald-500/20 bg-[#080E0C] overflow-hidden">
                {episodes.map((ep) => {
                  const isPlayingEp = activeEpisodeId === ep.id;
                  return (
                    <div
                      key={ep.id}
                      className={`p-4 flex items-start justify-between gap-4 hover:bg-emerald-500/5 ${
                        isPlayingEp ? 'bg-emerald-500/10' : ''
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono tabular-nums text-[11px] font-semibold text-emerald-300 shrink-0">
                            Ep #{ep.episodeNumber}
                          </span>
                          <span className="font-medium text-sm text-white truncate">
                            {ep.title}
                          </span>
                        </div>
                        {ep.description && (
                          <p className="text-xs text-slate-400 line-clamp-2 leading-relaxed">
                            {ep.description}
                          </p>
                        )}
                        <div className="flex items-center gap-3 text-[11px] text-slate-400 font-mono tabular-nums">
                          <span>{formatDuration(ep.durationSeconds)}</span>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1">
                            <Headphones className="w-3 h-3 text-emerald-400" />
                            {ep.playCount.toLocaleString()} plays
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => onPlayEpisode(podcast, ep)}
                          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition ${
                            isPlayingEp
                              ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/50'
                              : 'rds-emerald-material text-slate-950 hover:brightness-110'
                          }`}
                        >
                          <Play className="w-3.5 h-3.5" />
                          {isPlayingEp ? 'Playing' : 'Play'}
                        </button>

                        {canManage && (
                          <button
                            type="button"
                            onClick={() => onRequestDeleteEpisode(podcast, ep)}
                            aria-label={`Delete episode ${ep.title}`}
                            className="inline-flex items-center justify-center p-1.5 rounded-lg border border-red-500/30 text-red-300 hover:bg-red-950/50 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
