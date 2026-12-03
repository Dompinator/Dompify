import React, { useEffect, useRef, useState } from 'react';
import { Mic, RotateCcw, Square, Check, AlertCircle } from 'lucide-react';
import { formatDuration } from '../lib/cooldowns';
import { startMicRecording, type MicRecordingSession } from '../lib/micRecorder';

interface MicRecorderWidgetProps {
  maxSeconds?: number;
  preferWavUnder20s?: boolean;
  fileNameBase?: string;
  helperLabel?: string;
  onRecordedFile: (file: File, durationSeconds: number) => void;
  hasReadyFile?: boolean;
  readyFileName?: string;
}

export function MicRecorderWidget({
  maxSeconds,
  preferWavUnder20s = false,
  fileNameBase = 'mic_recording',
  helperLabel,
  onRecordedFile,
  hasReadyFile = false,
  readyFileName,
}: MicRecorderWidgetProps) {
  const [status, setStatus] = useState<'idle' | 'recording' | 'encoding' | 'ready'>('idle');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [level, setLevel] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const sessionRef = useRef<MicRecordingSession | null>(null);
  const timerRef = useRef<number | null>(null);
  const startedAtRef = useRef<number>(0);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      sessionRef.current?.cancel();
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const clearTimer = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const handleStart = async () => {
    setError(null);
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
    }
    try {
      const session = await startMicRecording({
        preferWavUnder20s,
        fileNameBase,
        onLevel: (lv) => setLevel(lv),
      });
      sessionRef.current = session;
      startedAtRef.current = Date.now();
      setElapsedSec(0);
      setStatus('recording');

      timerRef.current = window.setInterval(() => {
        const secs = Math.floor((Date.now() - startedAtRef.current) / 1000);
        setElapsedSec(secs);
        if (maxSeconds && secs >= maxSeconds) {
          void handleStop();
        }
      }, 250);
    } catch (err) {
      setStatus('idle');
      setError(
        err instanceof Error
          ? err.message
          : 'Microphone access denied or unavailable in this browser.'
      );
    }
  };

  const handleStop = async () => {
    const session = sessionRef.current;
    if (!session) return;
    sessionRef.current = null;
    clearTimer();
    setStatus('encoding');
    setLevel(0);
    try {
      const result = await session.stop();
      const url = URL.createObjectURL(result.file);
      setPreviewUrl(url);
      setStatus('ready');
      onRecordedFile(result.file, result.durationSeconds);
    } catch (err) {
      setStatus('idle');
      setError(err instanceof Error ? err.message : 'Unable to encode microphone audio.');
    }
  };

  const handleReset = () => {
    clearTimer();
    sessionRef.current?.cancel();
    sessionRef.current = null;
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
    }
    setElapsedSec(0);
    setLevel(0);
    setError(null);
    setStatus('idle');
  };

  return (
    <div className="rounded-xl border border-emerald-500/25 bg-[#080E0C] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
              status === 'recording'
                ? 'bg-red-500/20 border border-red-500/50 text-red-300'
                : 'bg-emerald-500/15 border border-emerald-500/30 text-emerald-300'
            }`}
          >
            <Mic className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-white">
              {status === 'recording'
                ? 'Recording Microphone Audio'
                : status === 'encoding'
                ? 'Preparing Audio File...'
                : status === 'ready' && hasReadyFile
                ? `Recorded: ${readyFileName || 'mic_recording'}`
                : 'Record Directly from Microphone'}
            </div>
            <div className="text-[11px] text-slate-400 truncate">
              {helperLabel ||
                (maxSeconds
                  ? `Record up to ${maxSeconds}s in your browser.`
                  : 'Record voice directly in your browser and preview before saving.')}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="font-mono tabular-nums text-xs text-emerald-300 px-2 py-1 rounded bg-[#0C1512] border border-emerald-500/20">
            {formatDuration(elapsedSec)}
            {maxSeconds ? ` / ${formatDuration(maxSeconds)}` : ''}
          </span>

          {status === 'idle' && (
            <button
              type="button"
              onClick={() => void handleStart()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg rds-emerald-material text-slate-950 text-xs font-semibold hover:brightness-110 cursor-pointer"
            >
              <Mic className="w-3.5 h-3.5" />
              Start Recording
            </button>
          )}

          {status === 'recording' && (
            <button
              type="button"
              onClick={() => void handleStop()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold cursor-pointer"
            >
              <Square className="w-3.5 h-3.5" />
              Stop
            </button>
          )}

          {status === 'ready' && (
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-emerald-500/30 text-xs text-slate-200 hover:text-white cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Record Again
            </button>
          )}
        </div>
      </div>

      {/* Live Mic Input Level Bar */}
      {status === 'recording' && (
        <div className="h-2 rounded-full bg-[#0D1613] overflow-hidden border border-emerald-500/20">
          <div
            className="h-full bg-emerald-400 transition-[width] duration-75"
            style={{ width: `${Math.max(4, Math.round(level * 100))}%` }}
          />
        </div>
      )}

      {status === 'ready' && previewUrl && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1 border-t border-emerald-500/15">
          <div className="inline-flex items-center gap-1.5 text-xs text-emerald-300 shrink-0">
            <Check className="w-3.5 h-3.5" />
            <span>Mic recording ready to save</span>
          </div>
          <audio
            controls
            src={previewUrl}
            className="h-8 w-full sm:max-w-[260px]"
          />
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-red-500/40 bg-red-950/40 px-3 py-2 text-xs text-red-200">
          <AlertCircle className="w-3.5 h-3.5 text-red-400 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}
