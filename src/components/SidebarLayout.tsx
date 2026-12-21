import React, { useState } from 'react';
import {
  Compass,
  Crown,
  Library,
  Megaphone,
  Menu,
  Music,
  Plus,
  Radio,
  Sparkles,
  Trophy,
  User as UserIcon,
  X,
} from 'lucide-react';
import type { UserProfile } from '../types/rds';
import { CreatorBadgeIcon, DompifyLogo } from './HexShieldArt';

export type AppSection = 'discover' | 'leaderboard' | 'song_browser' | 'library' | 'create' | 'my_channels' | 'ad_menu';

interface SidebarLayoutProps {
  activeSection: AppSection;
  breadcrumbLabel?: string;
  onNavigate: (section: AppSection) => void;
  profile: UserProfile | null;
  isSignedIn: boolean;
  onOpenAuth: () => void;
  onOpenMyProfile: () => void;
  onOpenWrapped: () => void;
  onCreateChannelShortcut: () => void;
  children: React.ReactNode;
}

export function ProfileAvatarBubble({
  photoURL,
  username,
  sizeClass = 'w-8 h-8',
}: {
  photoURL?: string;
  username: string;
  sizeClass?: string;
}) {
  const [imgErr, setImgErr] = useState(false);

  if (photoURL && !imgErr) {
    return (
      <img
        src={photoURL}
        alt={username}
        referrerPolicy="no-referrer"
        onError={() => setImgErr(true)}
        className={`${sizeClass} rounded-full object-cover border border-emerald-400/50 bg-[#0A1310] shrink-0`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} rounded-full rds-emerald-material text-slate-950 font-display font-bold text-xs flex items-center justify-center shrink-0`}
    >
      {username ? username.slice(0, 2).toUpperCase() : <UserIcon className="w-4 h-4" />}
    </div>
  );
}

export function SidebarLayout({
  activeSection,
  breadcrumbLabel,
  onNavigate,
  profile,
  isSignedIn,
  onOpenAuth,
  onOpenMyProfile,
  onOpenWrapped,
  onCreateChannelShortcut,
  children,
}: SidebarLayoutProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems: { id: AppSection; label: string; icon: React.ReactNode }[] = [
    { id: 'discover', label: 'Discover', icon: <Compass className="w-4 h-4" /> },
    { id: 'leaderboard', label: 'Leaderboard', icon: <Trophy className="w-4 h-4" /> },
    { id: 'song_browser', label: 'Song Browser', icon: <Music className="w-4 h-4" /> },
    { id: 'library', label: 'My Library', icon: <Library className="w-4 h-4" /> },
    { id: 'create', label: 'Create', icon: <Plus className="w-4 h-4" /> },
    { id: 'my_channels', label: 'My Channels', icon: <Radio className="w-4 h-4" /> },
    { id: 'ad_menu', label: 'Ad Menu', icon: <Megaphone className="w-4 h-4" /> },
  ];

  const sectionTitle =
    navItems.find((n) => n.id === activeSection)?.label || 'Discover';

  const sidebarContent = (
    <div className="flex flex-col h-full justify-between p-4">
      <div className="space-y-6">
        {/* Brand Header inside Left Sidebar */}
        <button
          type="button"
          onClick={() => {
            onNavigate('discover');
            setMobileOpen(false);
          }}
          className="flex items-center gap-3 px-2 py-1 text-left cursor-pointer"
        >
          <DompifyLogo size={36} />
          <div>
            <div className="font-display text-lg font-bold tracking-tight text-white leading-none">
              Dompify
            </div>
            <div className="text-[11px] text-slate-400 mt-1">Radio &amp; Music Network</div>
          </div>
        </button>

        {/* Left Sidebar Navigation Menus */}
        <nav aria-label="Primary Sidebar Navigation" className="space-y-1">
          {navItems.map((item) => {
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onNavigate(item.id);
                  setMobileOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium whitespace-nowrap cursor-pointer transition ${
                  active
                    ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/35'
                    : 'text-slate-300 hover:text-white hover:bg-emerald-500/10 border border-transparent'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom Create Channel Action */}
      <div className="pt-4 border-t border-emerald-500/15 space-y-2">
        <button
          type="button"
          onClick={() => {
            setMobileOpen(false);
            if (!isSignedIn) {
              onOpenAuth();
            } else {
              onCreateChannelShortcut();
            }
          }}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg rds-emerald-material text-slate-950 font-semibold text-sm hover:brightness-110 cursor-pointer transition"
        >
          <Plus className="w-4 h-4" />
          <span>Create Channel</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen rds-hex-bg flex">
      {/* Desktop Fixed Left Sidebar (256px) */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-emerald-500/15 bg-[#060A08]/95 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 w-64 max-w-[80vw] h-full bg-[#070C0A] border-r border-emerald-500/20">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation menu"
              className="absolute top-4 right-3 p-1.5 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Header: Breadcrumb on Left, Profile PFP Bubble (or Sign In) on Right */}
        <header className="sticky top-0 z-30 h-16 border-b border-emerald-500/15 bg-[#060908]/90 backdrop-blur-md px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 rounded-lg border border-emerald-500/20 text-slate-200 hover:border-emerald-400 cursor-pointer"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-slate-400">Dompify</span>
              <span className="text-slate-600">/</span>
              <span className="font-display font-semibold text-white truncate">
                {breadcrumbLabel || sectionTitle}
              </span>
            </div>
          </div>

          {/* Right Actions: Dompify WRAPPED button immediately to the left of Profile PFP Bubble */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenWrapped}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-emerald-400/40 bg-emerald-500/15 hover:bg-emerald-500/25 hover:border-emerald-300 text-xs font-display font-bold text-emerald-200 whitespace-nowrap shrink-0 cursor-pointer transition"
            >
              <Sparkles className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
              <span>Dompify WRAPPED</span>
            </button>

            {isSignedIn && profile ? (
              <button
                type="button"
                onClick={onOpenMyProfile}
                aria-label="Open your profile"
                className="inline-flex items-center gap-2.5 pl-1.5 pr-3.5 py-1.5 rounded-full border border-emerald-500/30 bg-[#0A1310] hover:border-emerald-400 transition cursor-pointer"
              >
                <ProfileAvatarBubble
                  photoURL={profile.photoURL}
                  username={profile.username}
                  sizeClass="w-7 h-7"
                />
                <span className="text-xs sm:text-sm font-medium text-slate-100 whitespace-nowrap max-w-[130px] truncate">
                  {profile.username}
                </span>
                {profile.planTier === 'pro' && (
                  <Crown className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                )}
                <CreatorBadgeIcon totalStreams={profile.totalStreams} size={16} />
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenAuth}
                className="px-4 py-2 rounded-lg rds-emerald-material text-slate-950 font-semibold text-xs sm:text-sm whitespace-nowrap shrink-0 hover:brightness-110 transition cursor-pointer"
              >
                Sign In
              </button>
            )}
          </div>
        </header>

        <div className="flex-1 max-w-[1200px] w-full mx-auto px-4 sm:px-8 pt-7">
          {children}
        </div>
      </div>
    </div>
  );
}
