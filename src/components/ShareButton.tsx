import React, { useEffect, useRef, useState } from 'react';
import { Check, Share2 } from 'lucide-react';
import {
  buildShareUrl,
  copyShareUrlToClipboard,
  type ShareEntityType,
} from '../lib/shareLinks';

interface ShareButtonProps {
  type: ShareEntityType;
  id: string;
  label?: string;
  itemName?: string;
  compact?: boolean;
  className?: string;
  onCopied?: (url: string, itemName?: string) => void;
}

export function ShareButton({
  type,
  id,
  label = 'Share',
  itemName,
  compact = false,
  className = '',
  onCopied,
}: ShareButtonProps) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handleClick = async (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    const shareUrl = buildShareUrl(type, id);
    const ok = await copyShareUrlToClipboard(shareUrl);
    if (ok) {
      setCopied(true);
      if (timerRef.current) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => {
        setCopied(false);
      }, 2200);
      onCopied?.(shareUrl, itemName);
      window.dispatchEvent(
        new CustomEvent('dompify:share-copied', {
          detail: { type, id, itemName, shareUrl },
        })
      );
    }
  };

  const titleText = copied
    ? 'Share link copied!'
    : itemName
    ? `Copy share link for ${itemName}`
    : 'Copy share link';

  if (compact) {
    return (
      <button
        type="button"
        onClick={(e) => void handleClick(e)}
        title={titleText}
        aria-label={titleText}
        className={`inline-flex items-center justify-center p-2 rounded-lg border transition cursor-pointer shrink-0 ${
          copied
            ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
            : 'border-emerald-500/25 bg-[#0A1310] text-slate-300 hover:border-emerald-400/60 hover:text-emerald-200'
        } ${className}`}
      >
        {copied ? (
          <Check className="w-3.5 h-3.5 text-emerald-300" />
        ) : (
          <Share2 className="w-3.5 h-3.5" />
        )}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={(e) => void handleClick(e)}
      title={titleText}
      aria-label={titleText}
      className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 transition cursor-pointer ${
        copied
          ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
          : 'border-emerald-500/30 bg-[#0B1210] text-emerald-200 hover:border-emerald-400'
      } ${className}`}
    >
      {copied ? (
        <>
          <Check className="w-3.5 h-3.5 text-emerald-300" />
          <span>Copied!</span>
        </>
      ) : (
        <>
          <Share2 className="w-3.5 h-3.5" />
          <span>{label}</span>
        </>
      )}
    </button>
  );
}
