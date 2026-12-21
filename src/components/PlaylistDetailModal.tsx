import React from 'react';
import { Globe, ListMusic, Lock, Music2, Play, X } from 'lucide-react';
import type { AudioTrack, SongReactionRecord, SongReactionValue, UserPlaylist } from '../types/rds';
import { ShareButton } from './ShareButton';
import { SongReactionButtons } from './SongReactionButtons';

interface PlaylistDetailModalProps {
  playlist: UserPlaylist;
  tracks: AudioTrack[];
  songReactions: Record<string, SongReactionRecord>;
  onClose: () => void;
  onPlayTrack: (track: AudioTrack, queue?: AudioTrack[]) => void;
  onOpenSongDetail: (track: AudioTrack) => void;
  onReactToSong: (track: AudioTrack, reaction: SongReactionValue) => void;
}

function formatDuration(sec: number): string {
  const safe = Math.max(0, Math.round(sec || 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const PlaylistDetailModal: React.FC<PlaylistDetailModalProps> = ({
  playlist,
  tracks,
  songReactions,
  onClose,
  onPlayTrack,
  onOpenSongDetail,
  onReactToSong,
}) => {
  const cover = playlist.coverImageURL || tracks[0]?.coverImageURL;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[85vh] overflow-y-auto rounded-3xl bg-[#0b100e] border border-white/[0.12] shadow-2xl p-5 sm:p-6 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-4 min-w-0">
            <div className="w-20 h-20 rounded-2xl overflow-hidden bg-[#121c18] border border-white/[0.1] shrink-0 flex items-center justify-center">
              {cover ? (
                <img src={cover} alt={playlist.title} className="w-full h-full object-cover" />
              ) : (
                <ListMusic className="w-8 h-8 text-emerald-400" />
              )}
            </div>
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300 mb-1">
                {playlist.isPublic ? (
                  <>
                    <Globe className="w-3.5 h-3.5" />
                    <span>Public Playlist</span>
                  </>
                ) : (
                  <>
                    <Lock className="w-3.5 h-3.5 text-zinc-400" />
                    <span className="text-zinc-400">Private Playlist</span>
                  </>
                )}
              </div>
              <h2 className="text-xl sm:text-2xl font-black text-white truncate">
                {playlist.title}
              </h2>
              <p className="text-xs text-zinc-400 mt-1">
                by @{playlist.ownerName} • {tracks.length} {tracks.length === 1 ? 'song' : 'songs'}
              </p>
              {playlist.description && (
                <p className="text-xs text-zinc-300 mt-2">{playlist.description}</p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer shrink-0"
            aria-label="Close playlist"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={tracks.length === 0}
            onClick={() => tracks[0] && onPlayTrack(tracks[0], tracks)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-black text-xs font-bold cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Play All</span>
          </button>

          {playlist.isPublic && (
            <ShareButton type="playlist" id={playlist.id} itemName={playlist.title} />
          )}
        </div>

        {tracks.length === 0 ? (
          <div className="rounded-2xl bg-black/30 border border-white/[0.06] p-6 text-center text-xs text-zinc-400">
            No playable songs in this playlist yet.
          </div>
        ) : (
          <div className="rounded-2xl bg-black/30 border border-white/[0.06] divide-y divide-white/[0.05]">
            {tracks.map((song, idx) => (
              <div
                key={song.id}
                className="flex items-center gap-3 p-3 hover:bg-white/[0.03] transition-colors"
              >
                <span className="w-5 text-center text-xs text-zinc-500 tabular-nums">
                  {idx + 1}
                </span>
                <button
                  type="button"
                  onClick={() => onPlayTrack(song, tracks)}
                  className="w-10 h-10 rounded-lg overflow-hidden bg-[#121c18] border border-white/[0.08] shrink-0 flex items-center justify-center cursor-pointer"
                >
                  {song.coverImageURL ? (
                    <img
                      src={song.coverImageURL}
                      alt={song.title}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Music2 className="w-4 h-4 text-emerald-300" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => onOpenSongDetail(song)}
                  className="min-w-0 flex-1 text-left cursor-pointer"
                >
                  <p className="text-sm font-semibold text-white truncate">{song.title}</p>
                  <p className="text-[11px] text-zinc-400 truncate">
                    {song.artistOrHost} • @{song.ownerName}
                  </p>
                </button>
                <span className="hidden sm:inline text-xs text-zinc-500 tabular-nums shrink-0">
                  {formatDuration(song.durationSeconds)}
                </span>
                <SongReactionButtons
                  track={song}
                  myReaction={songReactions[song.id]?.reaction || null}
                  onReact={onReactToSong}
                  size="compact"
                />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
