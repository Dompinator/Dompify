import React, { useState } from 'react';
import { AlertCircle, Lock, Mail, User as UserIcon, X } from 'lucide-react';
import { DompifyLogo } from './HexShieldArt';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onEmailSignIn: (email: string, password: string) => Promise<void>;
  onEmailCreateAccount: (username: string, email: string, password: string) => Promise<void>;
  onGoogleSignIn: () => Promise<void>;
}

export function AuthModal({
  open,
  onClose,
  onEmailSignIn,
  onEmailCreateAccount,
  onGoogleSignIn,
}: AuthModalProps) {
  const [mode, setMode] = useState<'signin' | 'create'>('signin');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!open) return null;

  const formatAuthError = (err: unknown): string => {
    const raw = err instanceof Error ? err.message : String(err);
    if (raw.includes('auth/operation-not-allowed')) {
      return 'Email/Password login is not enabled yet in Firebase Console (Authentication → Sign-in method → Email/Password → Enable). You can use Continue with Google below right away.';
    }
    if (raw.includes('auth/invalid-credential') || raw.includes('auth/wrong-password')) {
      return 'Incorrect email or password.';
    }
    if (raw.includes('auth/email-already-in-use')) {
      return 'An account with this email already exists.';
    }
    if (raw.includes('auth/weak-password')) {
      return 'Password must be at least 6 characters.';
    }
    return raw;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setBusy(true);
    try {
      if (mode === 'signin') {
        await onEmailSignIn(email, password);
      } else {
        await onEmailCreateAccount(username, email, password);
      }
      onClose();
    } catch (err) {
      setErrorMsg(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleGoogle = async () => {
    setErrorMsg(null);
    setBusy(true);
    try {
      await onGoogleSignIn();
      onClose();
    } catch (err) {
      setErrorMsg(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Sign In or Create Account"
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="rds-emerald-surface rounded-2xl max-w-md w-full p-6 space-y-5 relative">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close sign in dialog"
          className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3">
          <DompifyLogo size={38} />
          <div>
            <h2 className="font-display text-xl font-bold text-white">
              {mode === 'signin' ? 'Sign In to Dompify' : 'Create Dompify Account'}
            </h2>
            <p className="text-xs text-slate-400">
              Dompify · Broadcaster &amp; Listener Access
            </p>
          </div>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#080E0C] border border-emerald-500/15">
          <button
            type="button"
            onClick={() => {
              setMode('signin');
              setErrorMsg(null);
            }}
            className={`py-2 rounded-md text-xs font-semibold cursor-pointer transition ${
              mode === 'signin'
                ? 'bg-emerald-500/20 text-emerald-200'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('create');
              setErrorMsg(null);
            }}
            className={`py-2 rounded-md text-xs font-semibold cursor-pointer transition ${
              mode === 'create'
                ? 'bg-emerald-500/20 text-emerald-200'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Create Account
          </button>
        </div>

        {errorMsg && (
          <div className="flex items-start gap-2.5 rounded-lg border border-red-500/40 bg-red-950/40 px-3.5 py-2.5 text-xs text-red-200 leading-relaxed">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {mode === 'create' && (
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-300">Username</span>
              <div className="relative">
                <UserIcon className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={32}
                  pattern="[a-zA-Z0-9_\-]+"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="e.g. Dompinator"
                  className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#080E0C] border border-emerald-500/25 text-sm text-white focus:outline-none focus:border-emerald-400"
                />
              </div>
            </label>
          )}

          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-300">Email</span>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#080E0C] border border-emerald-500/25 text-sm text-white focus:outline-none focus:border-emerald-400"
              />
            </div>
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-300">Password</span>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#080E0C] border border-emerald-500/25 text-sm text-white focus:outline-none focus:border-emerald-400"
              />
            </div>
          </label>

          <button
            type="submit"
            disabled={busy}
            className="w-full py-2.5 rounded-lg rds-emerald-material text-slate-950 font-semibold text-sm hover:brightness-110 disabled:opacity-50 cursor-pointer transition"
          >
            {busy
              ? 'Please wait...'
              : mode === 'signin'
              ? 'Sign In with Email'
              : 'Create Account'}
          </button>
        </form>

        <div className="flex items-center gap-3 text-xs text-slate-500">
          <span className="h-px flex-1 bg-emerald-500/15" />
          <span>or</span>
          <span className="h-px flex-1 bg-emerald-500/15" />
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={() => void handleGoogle()}
          className="w-full py-2.5 rounded-lg border border-emerald-500/30 bg-[#0A1310] text-slate-100 hover:border-emerald-400 text-sm font-medium cursor-pointer transition disabled:opacity-50"
        >
          Continue with Google
        </button>
      </div>
    </div>
  );
}
