import React, { useEffect, useState } from 'react';
import { Music, Radio } from 'lucide-react';
import { getCoverImage } from '../lib/assets';
import type { CoverType } from '../types/rds';

export function RDSLogo({ size = 36 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="RDS Shield Logo"
      className="shrink-0"
    >
      <defs>
        <linearGradient id="rdsShieldEdge" x1="6" y1="3" x2="42" y2="45" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#34D399" />
          <stop offset="50%" stopColor="#10B981" />
          <stop offset="100%" stopColor="#047857" />
        </linearGradient>
        <linearGradient id="rdsShieldCore" x1="24" y1="4" x2="24" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#101815" />
          <stop offset="100%" stopColor="#050807" />
        </linearGradient>
      </defs>
      {/* Outer Black Sci-Fi Shield Hexagon */}
      <path
        d="M24 2.5L43 13V32.5L24 45.5L5 32.5V13L24 2.5Z"
        fill="url(#rdsShieldCore)"
        stroke="url(#rdsShieldEdge)"
        strokeWidth="2.2"
      />
      {/* Inner Faceted Hexagon Frame */}
      <path
        d="M24 7.5L38.5 15.6V30.4L24 40.2L9.5 30.4V15.6L24 7.5Z"
        stroke="#10B981"
        strokeOpacity="0.35"
        strokeWidth="1"
      />
      {/* RDS Monogram */}
      <text
        x="24"
        y="27.5"
        textAnchor="middle"
        fill="#ECFDF5"
        fontSize="12.5"
        fontWeight="700"
        letterSpacing="0.08em"
        style={{ fontFamily: 'Outfit, sans-serif' }}
      >
        RDS
      </text>
    </svg>
  );
}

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
