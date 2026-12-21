import React, { useMemo, useState } from 'react';
import { Play, Plus, Search, Trash2 } from 'lucide-react';
import { formatDuration } from '../lib/cooldowns';
import {
  getTrackLast7DaysStreams,
  type AudioTrack,
  type RadioChannel,
  type SongReactionRecord,
  type SongReactionValue,
  type UserPlaylist,
} from '../types/rds';
import { AddToPlaylistMenu } from './AddToPlaylistMenu';
import { SongCoverArt } from './HexShieldArt';
import { ShareButton } from './ShareButton';
import { SongReactionButtons } from './SongReactionButtons';

interface SongBrowserViewProps {
  publicSongs: AudioTrack[];
  myChannels: RadioChannel[];
  activeTrackId: string | null;
  currentUserId?: string | null;
  viewerIsDompinator?: boolean;
  songReactions?: Record<string, SongReactionRecord>;
  playlists?: UserPlaylist[];
  onReactToSong?: (track: AudioTrack, reaction: SongReactionValue) => void;
  onRequireAuth?: () => void;
  onAddToPlaylist?: (playlist: UserPlaylist, trackId: string) => Promise<void>;
  onCreatePlaylistWithTrack?: (title: string, trackId: string) => Promise<void>;
  onPlaySong: (track: AudioTrack) => void;
  onOpenSongMenu: (track: AudioTrack) => void;
  onRequestDeleteSong?: (track: AudioTrack) => void;
  onAddSongToChannel: (channel: RadioChannel, track: AudioTrack) => Promise<void>;
}

export function SongBrowserView({
  publicSongs,
  myChannels,
  activeTrackId,
  currentUserId = null,
  viewerIsDompinator = false,
  songReactions = {},
  playlists = [],
  onReactToSong,
  onRequireAuth,
  onAddToPlaylist,
  onCreatePlaylistWithTrack,
  onPlaySong,
  onOpenSongMenu,
  onRequestDeleteSong,
  onAddSongToChannel,
}: SongBrowserViewProps) {
  const [queryText, setQueryText] = useState('');
  const [pickingSong, setPickingSong] = useState<AudioTrack | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busyChannelId, setBusyChannelId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return publicSongs.filter((t) => {
      if (t.kind !== 'song') return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.artistOrHost.toLowerCase().includes(q) ||
        t.channelName.toLowerCase().includes(q) ||
        t.ownerName.toLowerCase().includes(q)
      );
    });
  }, [publicSongs, queryText]);

  const handleAttach = async (channel: RadioChannel, song: AudioTrack) => {
    setBusyChannelId(channel.id);
    setFeedback(null);
    try {
      await onAddSongToChannel(channel, song);
      setFeedback(`Added "${song.title}" to ${channel.name}.`);
      setPickingSong(null);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to add song.');
    } finally {
      setBusyChannelId(null);
    }
  };

  return (
    <div className="space-y-6 pb-28">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-emerald-500/15 pb-5">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
            Song Browser
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Public .mp3 and .m4a songs (over 1 minute) shared by Dompify creators. Talk parts remain private to each individual radio channel. Each listen counts +1 Stream (1-minute cooldown).
          </p>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Search public songs..."
            aria-label="Search Song Browser"
            className="pl-9 pr-3 py-2 w-64 rounded-lg bg-[#0C1411] border border-emerald-500/20 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-400"
          />
        </div>
      </div>

      {feedback && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/40 px-4 py-2.5 text-sm text-emerald-200">
          {feedback}
        </div>
      )}

      {/* Channel Picker Dialog */}
      {pickingSong && (
        <div className="rds-emerald-surface rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                Add &ldquo;{pickingSong.title}&rdquo; to Radio Channel
              </h2>
              <p className="text-xs text-slate-400">
                Select one of your channels to include this song in its 24/7 rotation.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPickingSong(null)}
              className="text-xs text-slate-400 hover:text-white cursor-pointer"
            >
              Cancel
            </button>
          </div>
          {myChannels.length === 0 ? (
            <p className="text-sm text-slate-300">
              Sign in and create a radio channel first to use public songs in your rotation.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2.5">
              {myChannels.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  disabled={busyChannelId === ch.id}
                  onClick={() => void handleAttach(ch, pickingSong)}
                  className="px-4 py-2 rounded-lg border border-emerald-500/30 bg-[#0A1310] hover:border-emerald-400 text-sm text-slate-100 font-medium cursor-pointer disabled:opacity-50"
                >
                  {busyChannelId === ch.id ? 'Adding...' : `${ch.name} (${ch.frequency})`}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* High-density Song Table */}
      <div className="rds-emerald-surface rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-emerald-500/15 text-xs text-slate-400">
                <th className="py-3 px-4 font-medium">Song Title</th>
                <th className="py-3 px-4 font-medium">Artist</th>
                <th className="py-3 px-4 font-medium">Uploaded By</th>
                <th className="py-3 px-4 font-medium">Format</th>
                <th className="py-3 px-4 font-medium text-right">Duration</th>
                <th className="py-3 px-4 font-medium text-right">Streams</th>
                <th className="py-3 px-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-emerald-500/10 text-sm">
              {filtered.map((song) => {
                const isPlayingNow = activeTrackId === song.id;
                const ext = song.fileName.toLowerCase().endsWith('.m4a') ? '.m4a' : '.mp3';
                return (
                  <tr
                    key={song.id}
                    className={`transition-colors ${
                      isPlayingNow ? 'bg-emerald-500/10' : 'hover:bg-emerald-500/5'
                    }`}
                  >
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3">
                        <SongCoverArt
                          coverImageURL={song.coverImageURL}
                          alt={song.title}
                          className="w-9 h-9 rounded-md"
                          iconClassName="w-4 h-4"
                        />
                        <button
                          type="button"
                          onClick={() => onOpenSongMenu(song)}
                          className="font-medium text-slate-100 hover:text-emerald-300 hover:underline text-left cursor-pointer transition"
                        >
                          {song.title}
                        </button>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-slate-300">{song.artistOrHost}</td>
                    <td className="py-3 px-4 text-slate-400">{song.ownerName}</td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-400">{ext}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-300">
                      {formatDuration(song.durationSeconds)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-300">
                      {song.playCount.toLocaleString()}
                      {getTrackLast7DaysStreams(song) > 0 && (
                        <span className="block text-[10px] text-slate-400">
                          +{getTrackLast7DaysStreams(song)} (7d)
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        {onReactToSong && !song.isStarterDemo && (
                          <SongReactionButtons
                            track={song}
                            myReaction={songReactions[song.id]?.reaction || null}
                            onReact={onReactToSong}
                            size="compact"
                          />
                        )}
                        <button
                          type="button"
                          onClick={() => onPlaySong(song)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition"
                        >
                          <Play className="w-3 h-3" />
                          {isPlayingNow ? 'Playing' : 'Stream'}
                        </button>
                        {onAddToPlaylist && onCreatePlaylistWithTrack && onRequireAuth && (
                          <AddToPlaylistMenu
                            track={song}
                            playlists={playlists}
                            isSignedIn={Boolean(currentUserId)}
                            onRequireAuth={onRequireAuth}
                            onAddToPlaylist={onAddToPlaylist}
                            onCreatePlaylistWithTrack={onCreatePlaylistWithTrack}
                            compact
                          />
                        )}
                        <button
                          type="button"
                          onClick={() => setPickingSong(song)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md border border-emerald-500/25 hover:border-emerald-400/60 text-slate-200 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition"
                        >
                          <Plus className="w-3 h-3" />
                          Use in Radio
                        </button>
                        <ShareButton type="song" id={song.id} itemName={song.title} compact />
                        {(viewerIsDompinator || (currentUserId && song.ownerId === currentUserId)) &&
                          !song.isStarterDemo &&
                          onRequestDeleteSong && (
                            <button
                              type="button"
                              onClick={() => onRequestDeleteSong(song)}
                              title={`Delete ${song.title}`}
                              aria-label={`Delete ${song.title}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-red-500/30 text-red-300 hover:bg-red-950/50 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition"
                            >
                              <Trash2 className="w-3 h-3" />
                              Delete
                            </button>
                          )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-sm text-slate-400">
                    No public songs match your search.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
