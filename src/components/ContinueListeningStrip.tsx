import React from 'react';
import { Clock, Headphones, Music2, Play, X } from 'lucide-react';
import type { ListenProgressRecord } from '../types/rds';

interface ContinueListeningStripProps {
  items: ListenProgressRecord[];
  onResume: (item: ListenProgressRecord) => void;
  onDismiss: (itemId: string) => void;
  title?: string;
  compact?: boolean;
}

function formatClock(sec: number): string {
  const safe = Math.max(0, Math.floor(sec || 0));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const ContinueListeningStrip: React.FC<ContinueListeningStripProps> = ({
  items,
  onResume,
  onDismiss,
  title = 'Continue Listening',
  compact = false,
}) => {
  if (items.length === 0) return null;

  const visible = compact ? items.slice(0, 6) : items;

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4 text-emerald-400" />
          <h2 className="text-sm font-bold text-white tracking-tight">{title}</h2>
          <span className="text-[11px] font-semibold text-zinc-500 tabular-nums">
            {items.length}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {visible.map((item) => {
          const pct = Math.max(
            2,
            Math.min(100, Math.round((item.positionSeconds / Math.max(1, item.durationSeconds)) * 100))
          );
          const remaining = Math.max(0, item.durationSeconds - item.positionSeconds);
          const isPodcast = item.itemType === 'podcast_episode';

          return (
            <div
              key={item.itemId}
              className="group relative rounded-2xl bg-[#0b100e] border border-white/[0.08] hover:border-emerald-400/40 p-3 flex items-center gap-3 transition-all"
            >
              <button
                type="button"
                onClick={() => onResume(item)}
                className="relative w-12 h-12 rounded-xl overflow-hidden shrink-0 bg-[#101916] border border-white/[0.08] flex items-center justify-center cursor-pointer"
                title={`Resume ${item.title} at ${formatClock(item.positionSeconds)}`}
              >
                {item.coverImageURL ? (
                  <img
                    src={item.coverImageURL}
                    alt={item.title}
                    className="w-full h-full object-cover"
                  />
                ) : isPodcast ? (
                  <Headphones className="w-5 h-5 text-cyan-300" />
                ) : (
                  <Music2 className="w-5 h-5 text-emerald-300" />
                )}
                <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                  <Play className="w-4 h-4 text-emerald-300 fill-current ml-0.5" />
                </div>
              </button>

              <div className="min-w-0 flex-1 pr-5">
                <button
                  type="button"
                  onClick={() => onResume(item)}
                  className="block w-full text-left cursor-pointer"
                >
                  <p className="text-sm font-semibold text-white truncate group-hover:text-emerald-200 transition-colors">
                    {item.title}
                  </p>
                  <p className="text-[11px] text-zinc-400 truncate">
                    {isPodcast
                      ? `Podcast${item.episodeNumber ? ` • Ep ${item.episodeNumber}` : ''}${item.subtitle ? ` • ${item.subtitle}` : ''}`
                      : item.subtitle || 'Song'}
                  </p>
                </button>

                <div className="mt-2 space-y-1">
                  <div className="h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        isPodcast ? 'bg-cyan-400' : 'bg-emerald-400'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-zinc-500 tabular-nums">
                    <span>
                      {formatClock(item.positionSeconds)} / {formatClock(item.durationSeconds)}
                    </span>
                    <span className="text-emerald-300/90 font-medium">
                      {formatClock(remaining)} left
                    </span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDismiss(item.itemId);
                }}
                title="Remove from Continue Listening"
                aria-label="Remove from Continue Listening"
                className="absolute top-2 right-2 w-6 h-6 rounded-full bg-black/40 hover:bg-rose-500/20 text-zinc-500 hover:text-rose-300 flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
};
