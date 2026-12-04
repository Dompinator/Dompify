import React, { useEffect, useId, useState } from 'react';
import { Music, Radio } from 'lucide-react';
import { getCoverImage } from '../lib/assets';
import {
  getCreatorMilestoneBadge,
  type CoverType,
  type CreatorBadgeTier,
} from '../types/rds';

const BADGE_MATERIAL_PALETTES: Record<
  CreatorBadgeTier,
  {
    edgeStops: [string, string, string];
    coreStops: [string, string];
    discFill: string;
    ringStroke: string;
    pulseStroke: string;
    playStops: [string, string, string];
  }
> = {
  bronze: {
    edgeStops: ['#FDBA74', '#CD7F32', '#7C2D12'],
    coreStops: ['#2D1609', '#140903'],
    discFill: '#1E0E05',
    ringStroke: '#D97706',
    pulseStroke: '#FED7AA',
    playStops: ['#FDE68A', '#D97706', '#9A3412'],
  },
  silver: {
    edgeStops: ['#FFFFFF', '#CBD5E1', '#475569'],
    coreStops: ['#1E293B', '#090D14'],
    discFill: '#0F172A',
    ringStroke: '#CBD5E1',
    pulseStroke: '#F8FAFC',
    playStops: ['#FFFFFF', '#CBD5E1', '#64748B'],
  },
  gold: {
    edgeStops: ['#FEF08A', '#FACC15', '#A16207'],
    coreStops: ['#2C1E05', '#120C02'],
    discFill: '#1D1403',
    ringStroke: '#FACC15',
    pulseStroke: '#FEF9C3',
    playStops: ['#FEF9C3', '#FACC15', '#CA8A04'],
  },
  diamond: {
    edgeStops: ['#F0F9FF', '#67E8F9', '#0284C7'],
    coreStops: ['#0C2D48', '#051322'],
    discFill: '#082035',
    ringStroke: '#7DD3FC',
    pulseStroke: '#E0F2FE',
    playStops: ['#FFFFFF', '#BAE6FD', '#38BDF8'],
  },
  platinum: {
    edgeStops: ['#FFFFFF', '#E2E8F0', '#64748B'],
    coreStops: ['#334155', '#0F172A'],
    discFill: '#1E293B',
    ringStroke: '#F8FAFC',
    pulseStroke: '#FFFFFF',
    playStops: ['#FFFFFF', '#E2E8F0', '#94A3B8'],
  },
  ruby: {
    edgeStops: ['#FFE4E6', '#FB7185', '#9F1239'],
    coreStops: ['#3B0718', '#160208'],
    discFill: '#270510',
    ringStroke: '#F43F5E',
    pulseStroke: '#FECDD3',
    playStops: ['#FFE4E6', '#FB7185', '#BE123C'],
  },
};

export function CreatorBadgeIcon({
  totalStreams,
  tierOverride,
  size = 18,
  showLabel = false,
}: {
  totalStreams: number;
  tierOverride?: CreatorBadgeTier;
  size?: number;
  showLabel?: boolean;
}) {
  const uid = useId().replace(/:/g, '');
  const badge = tierOverride
    ? {
        tier: tierOverride,
        label: tierOverride.charAt(0).toUpperCase() + tierOverride.slice(1),
        threshold:
          tierOverride === 'bronze'
            ? 100
            : tierOverride === 'silver'
            ? 500
            : tierOverride === 'gold'
            ? 1000
            : tierOverride === 'diamond'
            ? 1500
            : tierOverride === 'platinum'
            ? 2000
            : 2500,
      }
    : getCreatorMilestoneBadge(totalStreams);

  if (!badge) return null;

  const palette = BADGE_MATERIAL_PALETTES[badge.tier];
  const labelText = `${badge.label} Creator Badge · ${badge.threshold.toLocaleString()}+ Streams`;

  return (
    <span
      title={labelText}
      aria-label={labelText}
      className="inline-flex items-center gap-1 shrink-0"
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0 drop-shadow-[0_1px_3px_rgba(0,0,0,0.45)]"
      >
        <defs>
          <linearGradient id={`${uid}-edge`} x1="5" y1="4" x2="43" y2="44" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={palette.edgeStops[0]} />
            <stop offset="50%" stopColor={palette.edgeStops[1]} />
            <stop offset="100%" stopColor={palette.edgeStops[2]} />
          </linearGradient>
          <linearGradient id={`${uid}-core`} x1="24" y1="4" x2="24" y2="44" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={palette.coreStops[0]} />
            <stop offset="100%" stopColor={palette.coreStops[1]} />
          </linearGradient>
          <linearGradient id={`${uid}-play`} x1="18" y1="14" x2="34" y2="33" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={palette.playStops[0]} />
            <stop offset="45%" stopColor={palette.playStops[1]} />
            <stop offset="100%" stopColor={palette.playStops[2]} />
          </linearGradient>
        </defs>
        <path
          d="M24 2.5L43 13V32.5L24 45.5L5 32.5V13L24 2.5Z"
          fill={`url(#${uid}-core)`}
          stroke={`url(#${uid}-edge)`}
          strokeWidth="2.4"
        />
        <circle
          cx="24"
          cy="24"
          r="12.5"
          fill={palette.discFill}
          stroke={palette.ringStroke}
          strokeOpacity="0.65"
          strokeWidth="1.5"
        />
        <path
          d="M15 16.5C17.2 13.8 20.4 12.2 24 12.2C27.6 12.2 30.8 13.8 33 16.5"
          stroke={palette.pulseStroke}
          strokeOpacity="0.7"
          strokeWidth="1.3"
          strokeLinecap="round"
        />
        <path
          d="M20.2 16.8C20.2 16.1 21 15.7 21.6 16.1L32.4 23.3C32.9 23.6 32.9 24.4 32.4 24.7L21.6 31.9C21 32.3 20.2 31.9 20.2 31.2V16.8Z"
          fill={`url(#${uid}-play)`}
        />
      </svg>
      {showLabel && (
        <span className="text-[11px] font-semibold text-slate-200 whitespace-nowrap">
          {badge.label}
        </span>
      )}
    </span>
  );
}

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
