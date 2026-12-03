import React, { useEffect, useState } from 'react';
import { Music, Radio } from 'lucide-react';
import { getCoverImage } from '../lib/assets';
import type { CoverType } from '../types/rds';

export function DompifyLogo({ size = 36 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="Dompify Play Logo"
      className="shrink-0"
    >
      <defs>
        <linearGradient id="dompifyEdge" x1="5" y1="4" x2="43" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#6EE7B7" />
          <stop offset="50%" stopColor="#10B981" />
          <stop offset="100%" stopColor="#047857" />
        </linearGradient>
        <linearGradient id="dompifyCore" x1="24" y1="4" x2="24" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#12211B" />
          <stop offset="100%" stopColor="#050908" />
        </linearGradient>
        <linearGradient id="dompifyPlay" x1="18" y1="14" x2="34" y2="33" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#A7F3D0" />
          <stop offset="45%" stopColor="#34D399" />
          <stop offset="100%" stopColor="#10B981" />
        </linearGradient>
      </defs>
      {/* Outer Chamfered Sound Shield */}
      <path
        d="M24 2.5L43 13V32.5L24 45.5L5 32.5V13L24 2.5Z"
        fill="url(#dompifyCore)"
        stroke="url(#dompifyEdge)"
        strokeWidth="2.2"
      />
      {/* Circular Play Disc Ring */}
      <circle
        cx="24"
        cy="24"
        r="12.5"
        fill="#07120E"
        stroke="#10B981"
        strokeOpacity="0.45"
        strokeWidth="1.4"
      />
      {/* Broadcast Pulse Arc */}
      <path
        d="M15 16.5C17.2 13.8 20.4 12.2 24 12.2C27.6 12.2 30.8 13.8 33 16.5"
        stroke="#6EE7B7"
        strokeOpacity="0.55"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
      {/* Center Play Triangle */}
      <path
        d="M20.2 16.8C20.2 16.1 21 15.7 21.6 16.1L32.4 23.3C32.9 23.6 32.9 24.4 32.4 24.7L21.6 31.9C21 32.3 20.2 31.9 20.2 31.2V16.8Z"
        fill="url(#dompifyPlay)"
      />
    </svg>
  );
}

export const RDSLogo = DompifyLogo;

export function ChannelShieldCover({
  coverType,
  coverImageURL,
  alt,
  className = 'w-16 h-16',
}: {
  coverType: CoverType;
  coverImageURL?: string;
  alt: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const src = coverImageURL || getCoverImage(coverType);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  return (
    <div
      className={`relative overflow-hidden bg-[#0A110E] border border-emerald-500/25 shrink-0 ${className}`}
    >
      {!failed ? (
        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-emerald-950 to-slate-950 text-emerald-400">
          <Radio className="w-6 h-6" />
        </div>
      )}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent"
      />
    </div>
  );
}

export function SongCoverArt({
  coverImageURL,
  alt,
  className = 'w-10 h-10',
  iconClassName = 'w-4 h-4',
}: {
  coverImageURL?: string;
  alt: string;
  className?: string;
  iconClassName?: string;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [coverImageURL]);

  if (coverImageURL && !failed) {
    return (
      <div
        className={`relative overflow-hidden bg-[#0A110E] border border-emerald-500/25 shrink-0 ${className}`}
      >
        <img
          src={coverImageURL}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      className={`bg-emerald-950/70 border border-emerald-500/25 flex items-center justify-center text-emerald-400 shrink-0 ${className}`}
    >
      <Music className={iconClassName} />
    </div>
  );
}
