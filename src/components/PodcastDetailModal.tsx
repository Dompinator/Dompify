import React from 'react';
import { Mic, Play, X } from 'lucide-react';
import { formatDuration } from '../lib/cooldowns';
import type { Podcast, UserProfile } from '../types/rds';
import { ProfileAvatarBubble } from './SidebarLayout';

interface PodcastDetailModalProps {
  podcast: Podcast | null;
  creatorProfile: UserProfile | null;
  onClose: () => void;
  onOpenCreatorProfile: (creatorId: string) => void;
  onPlayAudio: (podcast: Podcast) => void;
}

export function PodcastDetailModal({
  podcast,
  creatorProfile,
  onClose,
  onOpenCreatorProfile,
  onPlayAudio,
}: PodcastDetailModalProps) {
  if (!podcast) return null;

  const creatorName = creatorProfile?.username || podcast.ownerUsername;
  const creatorPhoto = creatorProfile?.photoURL || podcast.ownerPhotoURL;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={podcast.title}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="rds-emerald-surface rounded-2xl max-w-lg w-full p-6 space-y-5 relative">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close podcast menu"
          className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-start gap-4 pr-6">
          <div className="w-16 h-16 rounded-xl rds-emerald-material text-slate-950 flex items-center justify-center shrink-0">
            <Mic className="w-7 h-7" />
          </div>
          <div className="min-w-0">
            <div className="text-xs text-emerald-300 font-medium">
              {podcast.category} · {formatDuration(podcast.durationSeconds)}
            </div>
            <h2 className="font-display text-xl font-bold text-white mt-0.5">
              {podcast.title}
            </h2>
            <div className="font-mono tabular-nums text-xs text-slate-400 mt-1">
              {podcast.plays.toLocaleString()} plays
            </div>
          </div>
        </div>

        <p className="text-sm text-slate-300 leading-relaxed">
          {podcast.description}
        </p>

        {/* Created by + Account PFP clickable to open Profile */}
        <div className="rounded-xl border border-emerald-500/20 bg-[#080E0C] p-4 flex items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="text-xs text-slate-400">Created by</div>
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
                <div className="text-sm font-semibold text-white group-hover:text-emerald-300 transition">
                  {creatorName}
                </div>
                <div className="text-[11px] text-slate-400">Open creator profile</div>
              </div>
            </button>
          </div>

          <button
            type="button"
            onClick={() => onPlayAudio(podcast)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg rds-emerald-material text-slate-950 font-semibold text-xs hover:brightness-110 cursor-pointer shrink-0"
          >
            <Play className="w-3.5 h-3.5" />
            Play
          </button>
        </div>
      </div>
    </div>
  );
}
