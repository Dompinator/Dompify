export type ShareEntityType = 'song' | 'podcast' | 'user' | 'radio' | 'playlist';

export interface ParsedShareLink {
  type: ShareEntityType;
  id: string;
}

const VALID_SHARE_ID = /^[a-zA-Z0-9_-]{1,128}$/;
const SHARE_TYPES: ShareEntityType[] = ['song', 'podcast', 'user', 'radio', 'playlist'];

export function buildShareUrl(type: ShareEntityType, id: string): string {
  const cleanId = id.trim();
  if (typeof window === 'undefined') {
    return `?${type}=${encodeURIComponent(cleanId)}`;
  }
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set(type, cleanId);
  return url.toString();
}

export function parseShareLinkFromLocation(): ParsedShareLink | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    for (const type of SHARE_TYPES) {
      const val = params.get(type)?.trim();
      if (val && VALID_SHARE_ID.test(val)) {
        return { type, id: val };
      }
    }
  } catch {
    // Ignore malformed query strings
  }
  return null;
}

export function clearShareLinkFromLocation(): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    let changed = false;
    for (const type of SHARE_TYPES) {
      if (url.searchParams.has(type)) {
        url.searchParams.delete(type);
        changed = true;
      }
    }
    if (!changed) return;
    const nextSearch = url.searchParams.toString();
    const nextUrl = `${url.pathname}${nextSearch ? `?${nextSearch}` : ''}${url.hash}`;
    window.history.replaceState({}, '', nextUrl);
  } catch {
    // Ignore history API restrictions
  }
}

export async function copyShareUrlToClipboard(url: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(url);
      return true;
    }
  } catch {
    // Fall through to execCommand fallback
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = url;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const copied = document.execCommand('copy');
    document.body.removeChild(textarea);
    return copied;
  } catch {
    return false;
  }
}
