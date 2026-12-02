import React, { useState } from 'react';
import { AlertTriangle, Ban, LogOut, ShieldAlert, X } from 'lucide-react';
import type { UserProfile, UserWarning } from '../types/rds';

interface WarningPopupModalProps {
  warnings: UserWarning[];
  onDismissWarning: (warning: UserWarning) => Promise<void>;
}

export function WarningPopupModal({ warnings, onDismissWarning }: WarningPopupModalProps) {
  const [closing, setClosing] = useState(false);

  if (warnings.length === 0) return null;
  const current = warnings[0];

  const handleClose = async () => {
    setClosing(true);
    try {
      await onDismissWarning(current);
    } finally {
      setClosing(false);
    }
  };

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-label="Account Warning"
      className="fixed inset-0 z-[75] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="rounded-2xl max-w-md w-full p-6 space-y-5 bg-[#120E08] border border-amber-400/50 shadow-2xl relative">
        <button
          type="button"
          disabled={closing}
          onClick={() => void handleClose()}
          aria-label="Close warning"
          className="absolute top-4 right-4 p-1.5 rounded-lg text-amber-200/70 hover:text-white cursor-pointer disabled:opacity-50"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-start gap-3.5 pr-6">
          <div className="w-11 h-11 rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-300 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <div className="text-[11px] font-mono uppercase tracking-wider text-amber-300">
              Official Warning from {current.issuedBy}
            </div>
            <h2 className="font-display text-xl font-bold text-white">
              Account Warning
            </h2>
          </div>
        </div>

        <div className="rounded-xl border border-amber-500/25 bg-black/40 p-4 text-sm text-amber-50 leading-relaxed whitespace-pre-wrap">
          {current.message}
        </div>

        <div className="flex items-center justify-between gap-3 pt-1">
          <span className="text-[11px] text-slate-400">
            {warnings.length > 1
              ? `${warnings.length} unread warnings remaining`
              : `Issued ${new Date(current.createdAtMs).toLocaleString()}`}
          </span>
          <button
            type="button"
            disabled={closing}
            onClick={() => void handleClose()}
            className="px-5 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold text-xs cursor-pointer disabled:opacity-50 transition"
          >
            {closing ? 'Closing...' : 'Acknowledge & Close'}
          </button>
        </div>
      </div>
    </div>
  );
}

interface BannedAccountOverlayProps {
  profile: UserProfile;
  nowMs: number;
  onSignOut: () => Promise<void>;
}

function formatBanRemaining(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0 || days > 0) parts.push(`${hours}h`);
  if (mins > 0 || hours > 0 || days > 0) parts.push(`${mins}m`);
  parts.push(`${secs}s`);
  return parts.join(' ');
}

export function BannedAccountOverlay({
  profile,
  nowMs,
  onSignOut,
}: BannedAccountOverlayProps) {
  const expiresAt = Number(profile.banExpiresAtMs || 0);
  const isInfinite = expiresAt === 0;
  const remainingMs = isInfinite ? 0 : Math.max(0, expiresAt - nowMs);

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-label="Account Banned"
      className="fixed inset-0 z-[90] bg-[#060908]/95 backdrop-blur-md flex items-center justify-center p-4"
    >
      <div className="rounded-2xl max-w-lg w-full p-7 space-y-5 bg-[#12090A] border border-red-500/45 shadow-2xl">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-xl bg-red-500/20 border border-red-500/40 text-red-400 flex items-center justify-center shrink-0">
            <Ban className="w-6 h-6" />
          </div>
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-red-300">
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>DompicRadioSystem Moderation</span>
            </div>
            <h1 className="font-display text-2xl font-bold text-white mt-0.5">
              Account Banned
            </h1>
            <p className="text-xs text-slate-400 mt-0.5">
              @{profile.username} is currently restricted from accessing RDS.
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-red-500/25 bg-black/45 p-4 space-y-1.5">
          <div className="text-[11px] font-mono uppercase text-red-300">Reason / Message</div>
          <p className="text-sm text-slate-100 leading-relaxed whitespace-pre-wrap">
            {profile.banMessage || 'Your account has been banned by an administrator.'}
          </p>
        </div>

        <div className="rounded-xl border border-red-500/20 bg-black/35 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="text-xs text-slate-400">Ban Duration</div>
          {isInfinite ? (
            <div className="font-mono text-xs font-bold text-red-300">
              INFINITE (Until Unbanned)
            </div>
          ) : (
            <div className="text-right">
              <div className="font-mono text-sm font-bold text-red-200 tabular-nums">
                {formatBanRemaining(remainingMs)} remaining
              </div>
              <div className="text-[11px] text-slate-400">
                Ends {new Date(expiresAt).toLocaleString()}
              </div>
            </div>
          )}
        </div>

        <div className="flex justify-end pt-2 border-t border-red-500/15">
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-red-500/35 text-xs font-semibold text-red-100 hover:bg-red-950/60 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    </div>
  );
}
