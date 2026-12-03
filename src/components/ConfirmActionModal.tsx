import React from 'react';
import { AlertTriangle, Trash2, X } from 'lucide-react';

interface ConfirmActionModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  busyLabel?: string;
  cancelLabel?: string;
  busy?: boolean;
  errorMessage?: string | null;
  onCancel: () => void;
  onConfirm: () => Promise<void> | void;
}

function formatActionError(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as {
        error?: string;
        path?: string;
        authInfo?: { email?: string | null; emailVerified?: boolean | null };
      };
      if (parsed.error) {
        const base = parsed.path ? `${parsed.error} (${parsed.path})` : parsed.error;
        if (parsed.error.toLowerCase().includes('permission') && parsed.authInfo?.emailVerified === false) {
          return `${base} — Note: your email sign-in is unverified. Sign in with "Continue with Google" using codompic@gmail.com to authorize Dompinator admin actions.`;
        }
        return base;
      }
    } catch {
      // Fall back to raw message
    }
  }
  return trimmed;
}

export function ConfirmActionModal({
  open,
  title,
  description,
  confirmLabel = 'Confirm Delete',
  busyLabel = 'Deleting...',
  cancelLabel = 'Cancel',
  busy = false,
  errorMessage = null,
  onCancel,
  onConfirm,
}: ConfirmActionModalProps) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-[80] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="rds-emerald-surface border-red-500/40 rounded-2xl max-w-md w-full p-6 space-y-5 relative">
        <button
          type="button"
          disabled={busy}
          onClick={onCancel}
          aria-label="Close confirmation"
          className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer disabled:opacity-50"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-start gap-3.5 pr-6">
          <div className="w-11 h-11 rounded-xl bg-red-500/15 border border-red-500/35 text-red-400 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-display text-lg font-bold text-white">{title}</h2>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">{description}</p>
          </div>
        </div>

        {errorMessage && (
          <div className="p-3 rounded-lg bg-red-500/15 border border-red-500/35 text-xs text-red-200 break-words">
            {formatActionError(errorMessage)}
          </div>
        )}

        <div className="flex items-center justify-end gap-3 pt-2 border-t border-emerald-500/15">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="px-4 py-2 rounded-lg border border-emerald-500/25 text-xs font-medium text-slate-300 hover:text-white cursor-pointer disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void onConfirm()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-white font-semibold text-xs cursor-pointer disabled:opacity-50 transition"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{busy ? busyLabel : confirmLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
