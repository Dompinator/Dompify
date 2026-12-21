import React, { useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Globe,
  Heart,
  Library,
  ListMusic,
  Lock,
  Music2,
  Play,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AudioTrack,
  ListenProgressRecord,
  SongReactionRecord,
  SongReactionValue,
  UserPlaylist,
  UserProfile,
} from '../types/rds';
import { ContinueListeningStrip } from './ContinueListeningStrip';
import { SongReactionButtons } from './SongReactionButtons';
import { ShareButton } from './ShareButton';
import { AddToPlaylistMenu } from './AddToPlaylistMenu';

type LibraryTab = 'all' | 'continue' | 'liked' | 'playlists';

interface MyLibraryViewProps {
  currentUser: UserProfile | null;
  allSongs: AudioTrack[];
  listenProgress: ListenProgressRecord[];
  songReactions: Record<string, SongReactionRecord>;
  playlists: UserPlaylist[];
  activeTrackId?: string | null;
  onRequireAuth: () => void;
  onResumeProgress: (item: ListenProgressRecord) => void;
  onDismissProgress: (itemId: string) => void;
  onPlayTrack: (track: AudioTrack, queue?: AudioTrack[]) => void;
  onOpenSongDetail: (track: AudioTrack) => void;
  onReactToSong: (track: AudioTrack, reaction: SongReactionValue) => void;
  onCreatePlaylist: (input: {
    title: string;
    description?: string;
    isPublic: boolean;
    trackIds?: string[];
  }) => Promise<UserPlaylist | null>;
  onUpdatePlaylist: (
    playlistId: string,
    updates: { title?: string; description?: string; isPublic?: boolean }
  ) => Promise<void>;
  onAddTrackToPlaylist: (playlist: UserPlaylist, trackId: string) => Promise<void>;
  onRemoveTrackFromPlaylist: (playlist: UserPlaylist, trackId: string) => Promise<void>;
  onDeletePlaylist: (playlistId: string) => Promise<void>;
  onCreatePlaylistWithTrack: (title: string, trackId: string) => Promise<void>;
}

function formatDuration(sec: number): string {
  const safe = Math.max(0, Math.round(sec || 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const MyLibraryView: React.FC<MyLibraryViewProps> = ({
  currentUser,
  allSongs,
  listenProgress,
  songReactions,
  playlists,
  activeTrackId,
  onRequireAuth,
  onResumeProgress,
  onDismissProgress,
  onPlayTrack,
  onOpenSongDetail,
  onReactToSong,
  onCreatePlaylist,
  onUpdatePlaylist,
  onAddTrackToPlaylist,
  onRemoveTrackFromPlaylist,
  onDeletePlaylist,
  onCreatePlaylistWithTrack,
}) => {
  const [tab, setTab] = useState<LibraryTab>('all');
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newIsPublic, setNewIsPublic] = useState(true);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [addSongQuery, setAddSongQuery] = useState('');

  const songById = useMemo(() => {
    const map = new Map<string, AudioTrack>();
    allSongs.forEach((s) => map.set(s.id, s));
    return map;
  }, [allSongs]);

  const likedSongs = useMemo(() => {
    const entries = Object.values(songReactions)
      .filter((r) => r.reaction === 'like')
      .sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
    const list: AudioTrack[] = [];
    for (const entry of entries) {
      const song = songById.get(entry.trackId);
      if (song) list.push(song);
    }
    return list;
  }, [songReactions, songById]);

  const selectedPlaylist = useMemo(
    () => playlists.find((p) => p.id === selectedPlaylistId) || null,
    [playlists, selectedPlaylistId]
  );

  const selectedPlaylistTracks = useMemo(() => {
    if (!selectedPlaylist) return [];
    return selectedPlaylist.trackIds
      .map((id) => songById.get(id))
      .filter((t): t is AudioTrack => Boolean(t));
  }, [selectedPlaylist, songById]);

  const addableSongs = useMemo(() => {
    if (!selectedPlaylist) return [];
    const q = addSongQuery.trim().toLowerCase();
    return allSongs
      .filter((s) => !selectedPlaylist.trackIds.includes(s.id))
      .filter((s) => {
        if (!q) return true;
        return (
          s.title.toLowerCase().includes(q) ||
          s.artistOrHost.toLowerCase().includes(q) ||
          s.ownerName.toLowerCase().includes(q)
        );
      })
      .slice(0, 12);
  }, [selectedPlaylist, allSongs, addSongQuery]);

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    const clean = newTitle.trim();
    if (clean.length < 2) {
      setFormError('Give your playlist a name of at least 2 characters.');
      return;
    }
    setFormError(null);
    setCreating(true);
    try {
      const created = await onCreatePlaylist({
        title: clean,
        description: newDesc.trim() || undefined,
        isPublic: newIsPublic,
      });
      setNewTitle('');
      setNewDesc('');
      setShowCreateForm(false);
      if (created) {
        setSelectedPlaylistId(created.id);
        setTab('playlists');
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not create playlist.');
    } finally {
      setCreating(false);
    }
  };

  const tabBtn = (id: LibraryTab, label: string, count?: number) => {
    const active = tab === id;
    return (
      <button
        key={id}
        type="button"
        onClick={() => setTab(id)}
        className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer inline-flex items-center gap-1.5 ${
          active
            ? 'bg-emerald-500 text-black shadow-[0_0_16px_rgba(16,185,129,0.28)]'
            : 'bg-white/[0.04] hover:bg-white/[0.08] text-zinc-300 border border-white/[0.08]'
        }`}
      >
        <span>{label}</span>
        {typeof count === 'number' && (
          <span className={`tabular-nums text-[10px] ${active ? 'text-black/75' : 'text-zinc-500'}`}>
            {count}
          </span>
        )}
      </button>
    );
  };

  return (
    <div className="space-y-6 pb-10">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 text-emerald-300 text-xs font-semibold mb-1.5">
            <Library className="w-4 h-4" />
            <span>Personal Collection</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">My Library</h1>
          <p className="text-sm text-zinc-400 mt-1">
            Pick up where you left off, revisit your liked songs, and build custom playlists.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            if (!currentUser) {
              onRequireAuth();
              return;
            }
            setShowCreateForm((v) => !v);
            setTab('playlists');
          }}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold transition-colors cursor-pointer shrink-0 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>New Playlist</span>
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {tabBtn('all', 'Overview')}
        {tabBtn('continue', 'Continue Listening', listenProgress.length)}
        {tabBtn('liked', 'Liked Songs', likedSongs.length)}
        {tabBtn('playlists', 'My Playlists', playlists.length)}
      </div>

      {/* Continue Listening */}
      {(tab === 'all' || tab === 'continue') && (
        <div className="space-y-3">
          {listenProgress.length > 0 ? (
            <ContinueListeningStrip
              items={listenProgress}
              onResume={onResumeProgress}
              onDismiss={onDismissProgress}
              title="Continue Listening"
              compact={tab === 'all'}
            />
          ) : tab === 'continue' ? (
            <div className="rounded-2xl bg-[#0b100e] border border-white/[0.08] p-8 text-center">
              <Clock className="w-8 h-8 text-zinc-600 mx-auto mb-2.5" />
              <p className="text-sm font-semibold text-white">Nothing in progress yet</p>
              <p className="text-xs text-zinc-400 mt-1">
                Play any song or podcast episode and Dompify will save your spot automatically.
              </p>
            </div>
          ) : null}
        </div>
      )}

      {/* Liked Songs */}
      {(tab === 'all' || tab === 'liked') && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Heart className="w-4 h-4 text-emerald-400" />
              <h2 className="text-sm font-bold text-white tracking-tight">Liked Songs</h2>
              <span className="text-[11px] font-semibold text-zinc-500 tabular-nums">
                {likedSongs.length}
              </span>
            </div>
            {likedSongs.length > 0 && (
              <button
                type="button"
                onClick={() => onPlayTrack(likedSongs[0], likedSongs)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-emerald-200 text-xs font-semibold transition-colors cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Play All</span>
              </button>
            )}
          </div>

          {!currentUser ? (
            <div className="rounded-2xl bg-[#0b100e] border border-white/[0.08] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-white">Sign in to save Liked Songs</p>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Like or dislike songs across Dompify and sync your library across devices.
                </p>
              </div>
              <button
                type="button"
                onClick={onRequireAuth}
                className="px-4 py-2 rounded-full bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold cursor-pointer shrink-0"
              >
                Sign In
              </button>
            </div>
          ) : likedSongs.length === 0 ? (
            <div className="rounded-2xl bg-[#0b100e] border border-white/[0.08] p-8 text-center">
              <Heart className="w-8 h-8 text-zinc-600 mx-auto mb-2.5" />
              <p className="text-sm font-semibold text-white">No liked songs yet</p>
              <p className="text-xs text-zinc-400 mt-1">
                Tap thumbs-up on any song in Song Browser, Leaderboards, or a creator profile.
              </p>
            </div>
          ) : (
            <div className="rounded-2xl bg-[#0b100e] border border-white/[0.08] divide-y divide-white/[0.06] overflow-visible">
              {(tab === 'all' ? likedSongs.slice(0, 6) : likedSongs).map((song) => {
                const isActive = activeTrackId === song.id;
                return (
                  <div
                    key={song.id}
                    className={`flex items-center gap-3 p-3 transition-colors hover:bg-white/[0.03] ${
                      isActive ? 'bg-emerald-500/[0.07]' : ''
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onPlayTrack(song, likedSongs)}
                      className="relative w-10 h-10 rounded-lg overflow-hidden shrink-0 bg-[#121a17] border border-white/[0.08] flex items-center justify-center cursor-pointer group"
                      title={`Play ${song.title}`}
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
                      <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                        <Play className="w-3.5 h-3.5 text-emerald-300 fill-current ml-0.5" />
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenSongDetail(song)}
                      className="min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <p
                        className={`text-sm font-semibold truncate ${
                          isActive ? 'text-emerald-300' : 'text-white'
                        }`}
                      >
                        {song.title}
                      </p>
                      <p className="text-xs text-zinc-400 truncate">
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

                    <AddToPlaylistMenu
                      track={song}
                      playlists={playlists}
                      isSignedIn={Boolean(currentUser)}
                      onRequireAuth={onRequireAuth}
                      onAddToPlaylist={onAddTrackToPlaylist}
                      onCreatePlaylistWithTrack={onCreatePlaylistWithTrack}
                      compact
                    />

                    <ShareButton type="song" id={song.id} itemName={song.title} compact />
                  </div>
                );
              })}
              {tab === 'all' && likedSongs.length > 6 && (
                <button
                  type="button"
                  onClick={() => setTab('liked')}
                  className="w-full py-2.5 text-xs font-semibold text-emerald-300 hover:bg-white/[0.03] transition-colors cursor-pointer"
                >
                  View all {likedSongs.length} liked songs
                </button>
              )}
            </div>
          )}
        </section>
      )}

      {/* My Playlists */}
      {(tab === 'all' || tab === 'playlists') && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <ListMusic className="w-4 h-4 text-emerald-400" />
              <h2 className="text-sm font-bold text-white tracking-tight">My Playlists</h2>
              <span className="text-[11px] font-semibold text-zinc-500 tabular-nums">
                {playlists.length}
              </span>
            </div>
          </div>

          {showCreateForm && currentUser && (
            <form
              onSubmit={handleCreateSubmit}
              className="rounded-2xl bg-[#0d1512] border border-emerald-400/30 p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-white">Create Personal Playlist</h3>
                <button
                  type="button"
                  onClick={() => setShowCreateForm(false)}
                  className="text-zinc-500 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Playlist name (e.g. Late Night Mix)"
                  maxLength={80}
                  className="rounded-xl bg-black/50 border border-white/[0.1] px-3 py-2 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-400/50"
                />
                <input
                  type="text"
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Optional note or vibe"
                  maxLength={300}
                  className="rounded-xl bg-black/50 border border-white/[0.1] px-3 py-2 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-400/50"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setNewIsPublic((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-300 hover:text-white cursor-pointer"
                >
                  {newIsPublic ? (
                    <>
                      <Globe className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Public (shareable link)</span>
                    </>
                  ) : (
                    <>
                      <Lock className="w-3.5 h-3.5 text-zinc-400" />
                      <span>Private (only you)</span>
                    </>
                  )}
                </button>

                <div className="flex items-center gap-2">
                  {formError && <span className="text-xs text-rose-300">{formError}</span>}
                  <button
                    type="submit"
                    disabled={creating}
                    className="px-4 py-1.5 rounded-full bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-black text-xs font-bold cursor-pointer"
                  >
                    {creating ? 'Creating...' : 'Create'}
                  </button>
                </div>
              </div>
            </form>
          )}

          {!currentUser ? (
            <div className="rounded-2xl bg-[#0b100e] border border-white/[0.08] p-6 text-xs text-zinc-400">
              Sign in to create personal playlists with no minimum song count.
            </div>
          ) : playlists.length === 0 ? (
            <div className="rounded-2xl bg-[#0b100e] border border-white/[0.08] p-8 text-center">
              <ListMusic className="w-8 h-8 text-zinc-600 mx-auto mb-2.5" />
              <p className="text-sm font-semibold text-white">No playlists yet</p>
              <p className="text-xs text-zinc-400 mt-1">
                Unlike Albums, personal playlists have no 4-song minimum. Start with just one song.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {playlists.map((pl) => {
                const tracks = pl.trackIds
                  .map((id) => songById.get(id))
                  .filter((t): t is AudioTrack => Boolean(t));
                const cover = pl.coverImageURL || tracks[0]?.coverImageURL;
                const isSelected = selectedPlaylistId === pl.id;

                return (
                  <div
                    key={pl.id}
                    onClick={() => setSelectedPlaylistId(isSelected ? null : pl.id)}
                    className={`rounded-2xl p-4 border transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-[#0e1915] border-emerald-400/50 shadow-[0_0_24px_rgba(16,185,129,0.12)]'
                        : 'bg-[#0b100e] border-white/[0.08] hover:border-white/[0.18]'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <div className="w-14 h-14 rounded-xl overflow-hidden bg-[#121c18] border border-white/[0.08] shrink-0 flex items-center justify-center">
                        {cover ? (
                          <img src={cover} alt={pl.title} className="w-full h-full object-cover" />
                        ) : (
                          <ListMusic className="w-6 h-6 text-emerald-400/80" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-white truncate">{pl.title}</p>
                        {pl.description && (
                          <p className="text-xs text-zinc-400 truncate mt-0.5">{pl.description}</p>
                        )}
                        <div className="mt-1.5 flex items-center gap-2 text-[11px] text-zinc-500">
                          <span className="tabular-nums">
                            {tracks.length} {tracks.length === 1 ? 'song' : 'songs'}
                          </span>
                          <span>•</span>
                          <span className="inline-flex items-center gap-1">
                            {pl.isPublic ? (
                              <>
                                <Globe className="w-3 h-3 text-emerald-400" />
                                Public
                              </>
                            ) : (
                              <>
                                <Lock className="w-3 h-3 text-zinc-400" />
                                Private
                              </>
                            )}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div
                      className="mt-3 pt-3 border-t border-white/[0.06] flex items-center justify-between gap-2"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        disabled={tracks.length === 0}
                        onClick={() => tracks[0] && onPlayTrack(tracks[0], tracks)}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-black text-xs font-bold cursor-pointer"
                      >
                        <Play className="w-3 h-3 fill-current" />
                        <span>Play</span>
                      </button>

                      <div className="flex items-center gap-1.5">
                        {pl.isPublic && (
                          <ShareButton type="playlist" id={pl.id} itemName={pl.title} compact />
                        )}
                        <button
                          type="button"
                          onClick={() => setSelectedPlaylistId(isSelected ? null : pl.id)}
                          className="px-2.5 py-1 rounded-full bg-white/[0.05] hover:bg-white/[0.1] text-[11px] font-semibold text-zinc-300 cursor-pointer"
                        >
                          {isSelected ? 'Close' : 'Manage'}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Selected playlist manager */}
          {selectedPlaylist && (
            <div className="rounded-2xl bg-[#0b120f] border border-emerald-400/30 p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-lg font-black text-white">{selectedPlaylist.title}</h3>
                  {selectedPlaylist.description && (
                    <p className="text-xs text-zinc-400 mt-0.5">{selectedPlaylist.description}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdatePlaylist(selectedPlaylist.id, {
                        isPublic: !selectedPlaylist.isPublic,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] text-xs font-semibold text-zinc-200 cursor-pointer"
                  >
                    {selectedPlaylist.isPublic ? (
                      <>
                        <Globe className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Public</span>
                      </>
                    ) : (
                      <>
                        <Lock className="w-3.5 h-3.5 text-zinc-400" />
                        <span>Private</span>
                      </>
                    )}
                  </button>

                  {selectedPlaylist.isPublic && (
                    <ShareButton
                      type="playlist"
                      id={selectedPlaylist.id}
                      itemName={selectedPlaylist.title}
                    />
                  )}

                  <button
                    type="button"
                    onClick={async () => {
                      await onDeletePlaylist(selectedPlaylist.id);
                      setSelectedPlaylistId(null);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-rose-500/10 hover:bg-rose-500/20 border border-rose-400/30 text-xs font-semibold text-rose-300 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>

              {selectedPlaylistTracks.length === 0 ? (
                <p className="text-xs text-zinc-400 py-2">
                  This playlist is empty. Add songs below!
                </p>
              ) : (
                <div className="rounded-xl bg-black/30 border border-white/[0.06] divide-y divide-white/[0.05]">
                  {selectedPlaylistTracks.map((song, idx) => (
                    <div
                      key={song.id}
                      className="flex items-center gap-3 px-3 py-2 hover:bg-white/[0.03]"
                    >
                      <span className="w-5 text-center text-[11px] text-zinc-500 tabular-nums">
                        {idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => onPlayTrack(song, selectedPlaylistTracks)}
                        className="min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <p className="text-sm font-semibold text-white truncate">{song.title}</p>
                        <p className="text-[11px] text-zinc-400 truncate">
                          {song.artistOrHost} • @{song.ownerName}
                        </p>
                      </button>
                      <span className="text-[11px] text-zinc-500 tabular-nums shrink-0">
                        {formatDuration(song.durationSeconds)}
                      </span>
                      <button
                        type="button"
                        onClick={() => onRemoveTrackFromPlaylist(selectedPlaylist, song.id)}
                        title="Remove from playlist"
                        className="w-7 h-7 rounded-full hover:bg-rose-500/20 text-zinc-500 hover:text-rose-300 flex items-center justify-center cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="pt-2 border-t border-white/[0.06] space-y-2.5">
                <div className="flex items-center gap-2">
                  <Search className="w-3.5 h-3.5 text-zinc-500" />
                  <input
                    type="text"
                    value={addSongQuery}
                    onChange={(e) => setAddSongQuery(e.target.value)}
                    placeholder="Search songs to add to this playlist..."
                    className="flex-1 bg-transparent text-xs text-white placeholder-zinc-500 focus:outline-none"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-48 overflow-y-auto">
                  {addableSongs.map((song) => {
                    const inList = selectedPlaylist.trackIds.includes(song.id);
                    return (
                      <button
                        key={song.id}
                        type="button"
                        disabled={inList}
                        onClick={() => onAddTrackToPlaylist(selectedPlaylist, song.id)}
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-white/[0.03] hover:bg-emerald-500/15 border border-white/[0.06] hover:border-emerald-400/35 text-left transition-colors cursor-pointer"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-zinc-200 truncate">
                            {song.title}
                          </p>
                          <p className="text-[10px] text-zinc-500 truncate">{song.artistOrHost}</p>
                        </div>
                        {inList ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        ) : (
                          <Plus className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
};
