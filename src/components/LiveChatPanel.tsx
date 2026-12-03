import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Headphones,
  MessageSquare,
  Send,
  Trash2,
} from 'lucide-react';
import { getSharedAudioFrequencyData } from '../lib/audioUnlock';
import { synthPlayer } from '../lib/synthEngine';
import type { LiveChatMessage, RadioChannel, UserProfile } from '../types/rds';
import { ProfileAvatarBubble } from './SidebarLayout';

interface LiveChatPanelProps {
  channel: RadioChannel;
  messages: LiveChatMessage[];
  trueListenerCount: number;
  isAudioPlaying: boolean;
  isPlayingIntro?: boolean;
  isSignedIn: boolean;
  currentUserId: string | null;
  profile: UserProfile | null;
  viewerIsDompinator: boolean;
  isCurrentUserBanned: boolean;
  onSendMessage: (text: string) => Promise<void>;
  onDeleteMessage: (messageId: string) => Promise<void>;
  onOpenAuth: () => void;
  onOpenUserProfileByUid?: (uid: string) => void;
}

function formatChatTime(ms: number): string {
  try {
    return new Date(ms).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function LiveChatPanel({
  channel,
  messages,
  trueListenerCount,
  isAudioPlaying,
  isPlayingIntro = false,
  isSignedIn,
  currentUserId,
  profile,
  viewerIsDompinator,
  isCurrentUserBanned,
  onSendMessage,
  onDeleteMessage,
  onOpenAuth,
  onOpenUserProfileByUid,
}: LiveChatPanelProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const spectrumCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!collapsed) {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages.length, collapsed, channel.id]);

  // Smooth Live Audio Visualizer fixed smoothly across the top edge of the LIVE Chat box
  useEffect(() => {
    const canvas = spectrumCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const barCount = 28;
    const smoothed = new Float32Array(barCount).fill(0.12);
    const bins = new Uint8Array(32);

    const draw = () => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      let hasLiveSignal = false;
      let hasNonZeroBins = false;

      if (isAudioPlaying) {
        hasLiveSignal =
          getSharedAudioFrequencyData(bins) || synthPlayer.getFrequencyData(bins);
        if (hasLiveSignal) {
          for (let b = 0; b < bins.length; b++) {
            if (bins[b] > 2) {
              hasNonZeroBins = true;
              break;
            }
          }
        }
      }

      const gap = 3;
      const barWidth = (w - gap * (barCount + 1)) / barCount;
      const t = performance.now() / 190;

      const grad = ctx.createLinearGradient(0, h, 0, 2);
      if (isAudioPlaying) {
        grad.addColorStop(0, '#059669');
        grad.addColorStop(0.55, '#10B981');
        grad.addColorStop(1, '#6EE7B7');
      } else {
        grad.addColorStop(0, '#12261E');
        grad.addColorStop(1, '#1E3F31');
      }
      ctx.fillStyle = grad;

      for (let i = 0; i < barCount; i++) {
        let target = 0.1;
        if (isAudioPlaying) {
          if (hasLiveSignal && hasNonZeroBins) {
            const binIdx = Math.min(bins.length - 1, Math.floor((i / barCount) * (bins.length * 0.8)));
            target = Math.max(0.14, (bins[binIdx] / 255) * 0.96);
          } else {
            const wave =
              0.24 +
              0.38 * Math.abs(Math.sin(t + i * 0.45)) +
              0.22 * Math.abs(Math.cos(t * 1.4 - i * 0.28));
            target = Math.min(0.92, wave);
          }
        }

        const rate = target > smoothed[i] ? 0.34 : 0.18;
        smoothed[i] = smoothed[i] + (target - smoothed[i]) * rate;

        const barH = Math.max(3, smoothed[i] * (h - 6));
        const x = gap + i * (barWidth + gap);
        const y = h - barH - 2;
        const r = Math.min(2, barWidth / 2);

        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barH, [r, r, 0, 0]);
        ctx.fill();
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [isAudioPlaying]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = draft.trim();
    if (!clean || sending || !isSignedIn || isCurrentUserBanned) return;
    setChatError(null);
    setSending(true);
    try {
      await onSendMessage(clean);
      setDraft('');
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setSending(false);
    }
  };

  return (
    <aside
      aria-label="LIVE Chat"
      className="fixed right-3 sm:right-5 bottom-[78px] z-40 w-[calc(100vw-24px)] sm:w-[340px] rounded-xl border border-emerald-500/35 bg-[#070D0B]/96 backdrop-blur-lg shadow-2xl overflow-hidden flex flex-col"
    >
      {/* Live Audio Visualizer smoothly seated across the top of the LIVE Chat box */}
      <div className="relative h-9 w-full bg-gradient-to-b from-[#0E1E18] via-[#0A1511] to-[#08100D] border-b border-emerald-500/20 px-2.5 pt-1 flex items-end overflow-hidden">
        <canvas
          ref={spectrumCanvasRef}
          width={320}
          height={32}
          aria-hidden="true"
          className="w-full h-7 block"
        />
        <span className="pointer-events-none absolute top-1 left-2.5 text-[9px] font-mono uppercase tracking-wider text-emerald-300/75">
          {isPlayingIntro ? 'Radio Intro' : isAudioPlaying ? 'Live Audio' : 'Standby'}
        </span>
      </div>

      {/* Header */}
      <div className="px-4 py-2.5 border-b border-emerald-500/20 bg-[#0A1310] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 flex items-center justify-center shrink-0">
            <MessageSquare className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-display text-sm font-bold text-white tracking-tight">
                LIVE Chat
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-mono tabular-nums text-emerald-300">
                <Headphones className="w-3 h-3" />
                {trueListenerCount}
              </span>
            </div>
            <div className="text-[11px] text-slate-400 truncate">
              {channel.name} · {channel.frequency}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          aria-label={collapsed ? 'Expand LIVE Chat' : 'Minimize LIVE Chat'}
          className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-emerald-500/10 cursor-pointer shrink-0"
        >
          {collapsed ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
      </div>

      {!collapsed && (
        <>
          {/* Message Feed */}
          <div className="h-64 sm:h-72 overflow-y-auto px-3.5 py-3 space-y-2.5">
            {messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-3 space-y-1.5">
                <MessageSquare className="w-5 h-5 text-emerald-400/60" />
                <p className="text-xs text-slate-300 font-medium">
                  Welcome to {channel.name} LIVE Chat
                </p>
                <p className="text-[11px] text-slate-400">
                  Be the first listener to drop a message while tuned in.
                </p>
              </div>
            ) : (
              messages.map((msg) => {
                const canDelete =
                  Boolean(currentUserId) &&
                  (msg.senderId === currentUserId ||
                    channel.ownerId === currentUserId ||
                    viewerIsDompinator);
                return (
                  <div
                    key={msg.id}
                    className="group flex items-start gap-2 text-xs leading-snug"
                  >
                    <ProfileAvatarBubble
                      photoURL={msg.senderPhotoURL}
                      username={msg.senderName}
                      sizeClass="w-6 h-6 mt-0.5"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <div className="flex items-baseline gap-1.5 min-w-0">
                          {onOpenUserProfileByUid ? (
                            <button
                              type="button"
                              onClick={() => onOpenUserProfileByUid(msg.senderId)}
                              className="font-semibold text-emerald-300 hover:underline truncate cursor-pointer text-left"
                            >
                              {msg.senderName}
                            </button>
                          ) : (
                            <span className="font-semibold text-emerald-300 truncate">
                              {msg.senderName}
                            </span>
                          )}
                          <span className="font-mono tabular-nums text-[10px] text-slate-500 shrink-0">
                            {formatChatTime(msg.createdAtMs)}
                          </span>
                        </div>

                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => void onDeleteMessage(msg.id)}
                            aria-label="Delete chat message"
                            className="opacity-70 sm:opacity-0 sm:group-hover:opacity-100 text-slate-400 hover:text-red-300 transition cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                      <p className="text-slate-200 break-words mt-0.5">{msg.text}</p>
                    </div>
                  </div>
                );
              })
            )}
            <div ref={scrollEndRef} />
          </div>

          {chatError && (
            <div className="px-3.5 py-1.5 bg-red-950/50 border-t border-red-500/30 text-[11px] text-red-200">
              {chatError}
            </div>
          )}

          {/* Input Footer */}
          <div className="p-2.5 border-t border-emerald-500/15 bg-[#09100E]">
            {isSignedIn && profile ? (
              isCurrentUserBanned ? (
                <div className="text-[11px] text-red-300 text-center py-1">
                  Banned accounts cannot send chat messages.
                </div>
              ) : (
                <form onSubmit={(e) => void handleSubmit(e)} className="flex items-center gap-2">
                  <input
                    type="text"
                    maxLength={280}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder={`Chat as ${profile.username}...`}
                    aria-label="LIVE Chat message"
                    className="flex-1 min-w-0 px-3 py-1.5 rounded-lg bg-[#0C1512] border border-emerald-500/25 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-400"
                  />
                  <button
                    type="submit"
                    disabled={sending || !draft.trim()}
                    aria-label="Send message"
                    className="w-8 h-8 rounded-lg rds-emerald-material text-slate-950 flex items-center justify-center hover:brightness-110 disabled:opacity-45 cursor-pointer shrink-0"
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                </form>
              )
            ) : (
              <button
                type="button"
                onClick={onOpenAuth}
                className="w-full py-2 rounded-lg border border-emerald-500/30 bg-[#0C1512] text-xs font-semibold text-emerald-200 hover:border-emerald-400 cursor-pointer transition"
              >
                Sign in with an account to join LIVE Chat
              </button>
            )}
          </div>
        </>
      )}
    </aside>
  );
}
