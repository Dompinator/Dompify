import React from 'react';
import { ThumbsDown, ThumbsUp } from 'lucide-react';
import type { AudioTrack, SongReactionValue } from '../types/rds';

interface SongReactionButtonsProps {
  track: AudioTrack;
  myReaction?: SongReactionValue | null;
  onReact: (track: AudioTrack, reaction: SongReactionValue) => void;
  size?: 'compact' | 'default';
  busy?: boolean;
}

export const SongReactionButtons: React.FC<SongReactionButtonsProps> = ({
  track,
  myReaction = null,
  onReact,
  size = 'compact',
  busy = false,
}) => {
  const likes = Math.max(0, Number(track.likeCount || 0));
  const dislikes = Math.max(0, Number(track.dislikeCount || 0));
  const isCompact = size === 'compact';

  const baseBtn = isCompact
    ? 'inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-semibold transition-all cursor-pointer tabular-nums'
    : 'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer tabular-nums';

  const iconCls = isCompact ? 'w-3 h-3' : 'w-3.5 h-3.5';

  return (
    <div
      className="inline-flex items-center gap-1 shrink-0"
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        disabled={busy}
        onClick={() => onReact(track, 'like')}
        title={myReaction === 'like' ? 'Remove like' : 'Like song'}
        aria-label={myReaction === 'like' ? 'Remove like' : 'Like song'}
        aria-pressed={myReaction === 'like'}
        className={`${baseBtn} ${
          myReaction === 'like'
            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/50 shadow-[0_0_10px_rgba(16,185,129,0.2)]'
            : 'bg-white/[0.04] hover:bg-emerald-500/15 text-zinc-400 hover:text-emerald-200 border border-white/[0.08] hover:border-emerald-400/35'
        } ${busy ? 'opacity-60 cursor-wait' : ''}`}
      >
        <ThumbsUp className={`${iconCls} ${myReaction === 'like' ? 'fill-current' : ''}`} />
        <span>{likes}</span>
      </button>

      <button
        type="button"
        disabled={busy}
        onClick={() => onReact(track, 'dislike')}
        title={myReaction === 'dislike' ? 'Remove dislike' : 'Dislike song'}
        aria-label={myReaction === 'dislike' ? 'Remove dislike' : 'Dislike song'}
        aria-pressed={myReaction === 'dislike'}
        className={`${baseBtn} ${
          myReaction === 'dislike'
            ? 'bg-rose-500/20 text-rose-300 border border-rose-400/50 shadow-[0_0_10px_rgba(244,63,94,0.2)]'
            : 'bg-white/[0.04] hover:bg-rose-500/15 text-zinc-400 hover:text-rose-200 border border-white/[0.08] hover:border-rose-400/35'
        } ${busy ? 'opacity-60 cursor-wait' : ''}`}
      >
        <ThumbsDown className={`${iconCls} ${myReaction === 'dislike' ? 'fill-current' : ''}`} />
        <span>{dislikes}</span>
      </button>
    </div>
  );
};
