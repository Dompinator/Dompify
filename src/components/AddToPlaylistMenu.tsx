import React, { useEffect, useRef, useState } from 'react';
import { Check, ListPlus, Plus } from 'lucide-react';
import type { AudioTrack, UserPlaylist } from '../types/rds';

interface AddToPlaylistMenuProps {
  track: AudioTrack;
  playlists: UserPlaylist[];
  isSignedIn: boolean;
  onRequireAuth: () => void;
  onAddToPlaylist: (playlist: UserPlaylist, trackId: string) => Promise<void>;
  onCreatePlaylistWithTrack: (title: string, trackId: string) => Promise<void>;
  compact?: boolean;
}

export const AddToPlaylistMenu: React.FC<AddToPlaylistMenuProps> = ({
  track,
  playlists,
  isSignedIn,
  onRequireAuth,
  onAddToPlaylist,
  onCreatePlaylistWithTrack,
  compact = true,
}) => {
  const [open, setOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', onOutside);
    return () => window.removeEventListener('mousedown', onOutside);
  }, [open]);

  const handleToggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!isSignedIn) {
      onRequireAuth();
      return;
    }
    setOpen((prev) => !prev);
  };

  const handleAdd = async (playlist: UserPlaylist) => {
    if (busyId) return;
    setBusyId(playlist.id);
    try {
      await onAddToPlaylist(playlist, track.id);
      setFeedback(`Added to ${playlist.title}`);
      window.setTimeout(() => setFeedback(null), 1600);
    } finally {
      setBusyId(null);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newName.trim();
    if (clean.length < 2 || busyId) return;
    setBusyId('__new__');
    try {
      await onCreatePlaylistWithTrack(clean, track.id);
      setNewName('');
      setFeedback(`Created "${clean}"`);
      window.setTimeout(() => setFeedback(null), 1800);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div
      ref={containerRef}
      className="relative inline-flex shrink-0"
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        onClick={handleToggle}
        title="Add to playlist"
        aria-label="Add to playlist"
        className={
          compact
            ? 'w-7 h-7 rounded-full bg-white/[0.04] hover:bg-emerald-500/15 text-zinc-400 hover:text-emerald-200 border border-white/[0.08] hover:border-emerald-400/40 flex items-center justify-center transition-colors cursor-pointer'
            : 'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold bg-white/[0.05] hover:bg-emerald-500/15 text-zinc-200 hover:text-emerald-200 border border-white/[0.1] hover:border-emerald-400/40 transition-colors cursor-pointer'
        }
      >
        <ListPlus className={compact ? 'w-3.5 h-3.5' : 'w-3.5 h-3.5'} />
        {!compact && <span>Playlist</span>}
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-2 z-50 w-60 rounded-2xl bg-[#0d1411] border border-white/[0.12] shadow-2xl p-2.5 space-y-2">
          <div className="flex items-center justify-between px-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
              Add to Playlist
            </span>
            {feedback && (
              <span className="text-[10px] font-semibold text-emerald-300 truncate max-w-[110px]">
                {feedback}
              </span>
            )}
          </div>

          <div className="max-h-40 overflow-y-auto space-y-1">
            {playlists.length === 0 ? (
              <p className="text-[11px] text-zinc-500 px-1.5 py-2">
                No playlists yet. Create one below.
              </p>
            ) : (
              playlists.map((pl) => {
                const alreadyIn = pl.trackIds.includes(track.id);
                return (
                  <button
                    key={pl.id}
                    type="button"
                    disabled={alreadyIn || busyId === pl.id}
                    onClick={() => handleAdd(pl)}
                    className={`w-full px-2.5 py-1.5 rounded-xl text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      alreadyIn
                        ? 'bg-emerald-500/10 text-emerald-300 border border-emerald-400/20 cursor-default'
                        : 'hover:bg-white/[0.06] text-zinc-200 border border-transparent'
                    }`}
                  >
                    <span className="truncate font-medium">{pl.title}</span>
                    {alreadyIn ? (
                      <Check className="w-3.5 h-3.5 shrink-0 text-emerald-300" />
                    ) : (
                      <Plus className="w-3.5 h-3.5 shrink-0 text-zinc-400" />
                    )}
                  </button>
                );
              })
            )}
          </div>

          <form onSubmit={handleCreate} className="pt-1.5 border-t border-white/[0.08] flex gap-1.5">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="New playlist..."
              maxLength={80}
              className="flex-1 min-w-0 rounded-lg bg-black/50 border border-white/[0.1] px-2 py-1 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-400/50"
            />
            <button
              type="submit"
              disabled={newName.trim().length < 2 || busyId === '__new__'}
              className="px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-black text-xs font-bold cursor-pointer shrink-0"
            >
              Add
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
