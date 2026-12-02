// Tiny valid 44-byte silent WAV data URI (16-bit PCM digital zero) used strictly to unlock
// Chrome's <audio> element synchronously inside a user click gesture before async Firestore
// audio chunks finish downloading.
export const SILENT_UNLOCK_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

let sharedAudioEl: HTMLAudioElement | null = null;
let audioUnlocked = false;

export function registerSharedAudioElement(el: HTMLAudioElement | null): void {
  sharedAudioEl = el;
}

export function isSilentUnlockUri(src: string | null | undefined): boolean {
  return Boolean(src && src.startsWith('data:audio/wav;base64,UklGRigAAABXQVZF'));
}

export function unlockAudioOnGesture(): void {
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
