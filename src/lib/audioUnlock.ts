// Tiny valid 44-byte silent WAV data URI (16-bit PCM digital zero) used strictly to unlock
// Chrome's <audio> element synchronously inside a user click gesture before async Firestore
// audio chunks finish downloading.
export const SILENT_UNLOCK_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

let sharedAudioEl: HTMLAudioElement | null = null;
let audioUnlocked = false;
let sharedAudioCtx: AudioContext | null = null;
let sharedAnalyser: AnalyserNode | null = null;
const connectedAudioEls = new WeakSet<HTMLAudioElement>();

function ensureSharedAnalyserConnected(el: HTMLAudioElement): void {
  try {
    if (!sharedAudioCtx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      sharedAudioCtx = new AudioCtx();
      sharedAnalyser = sharedAudioCtx.createAnalyser();
      sharedAnalyser.fftSize = 64;
      sharedAnalyser.smoothingTimeConstant = 0.78;
      sharedAnalyser.connect(sharedAudioCtx.destination);
    }
    if (sharedAudioCtx && sharedAnalyser && !connectedAudioEls.has(el)) {
      const srcNode = sharedAudioCtx.createMediaElementSource(el);
      srcNode.connect(sharedAnalyser);
      connectedAudioEls.add(el);
    }
  } catch {
    // Non-fatal analyser setup fallback
  }
}

export function resumeSharedAudioContext(): void {
  if (sharedAudioEl) {
    ensureSharedAnalyserConnected(sharedAudioEl);
  }
  if (sharedAudioCtx && sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume().catch(() => {
      // Ignore autoplay resume rejection
    });
  }
}

export function getSharedAudioFrequencyData(target: Uint8Array): boolean {
  if (
    !sharedAnalyser ||
    !sharedAudioEl ||
    sharedAudioEl.paused ||
    isSilentUnlockUri(sharedAudioEl.getAttribute('src'))
  ) {
    return false;
  }
  try {
    sharedAnalyser.getByteFrequencyData(target as Uint8Array<ArrayBuffer>);
    return true;
  } catch {
    return false;
  }
}

export function registerSharedAudioElement(el: HTMLAudioElement | null): void {
  sharedAudioEl = el;
}

export function isSilentUnlockUri(src: string | null | undefined): boolean {
  return Boolean(src && src.startsWith('data:audio/wav;base64,UklGRigAAABXQVZF'));
}

export function unlockAudioOnGesture(): void {
  resumeSharedAudioContext();
  const el = sharedAudioEl;
  if (!el || audioUnlocked) return;
  try {
    const currentSrc = el.getAttribute('src');
    // Only prime when idle (never interrupt an active playback stream)
    if (el.paused && (!currentSrc || currentSrc === SILENT_UNLOCK_URI)) {
      el.src = SILENT_UNLOCK_URI;
      const p = el.play();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          audioUnlocked = true;
          // Only pause/clear if no real track has replaced src in the meantime
          if (el.getAttribute('src') === SILENT_UNLOCK_URI) {
            el.pause();
            el.removeAttribute('src');
          }
        }).catch(() => {
          // Will fall back to Tap-to-Start button in LivePlayerDock if browser still blocks
        });
      }
    } else {
      audioUnlocked = true;
    }
  } catch {
    // Non-fatal unlock attempt
  }
}
