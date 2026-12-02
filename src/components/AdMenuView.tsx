import React from 'react';
import { FastForward, Megaphone, Sliders } from 'lucide-react';

export function AdMenuView({ onGoToMyChannels }: { onGoToMyChannels: () => void }) {
  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-28">
      <div className="border-b border-emerald-500/15 pb-5">
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
          RDS Public AD MENU
        </h1>
        <p className="text-sm text-slate-400 mt-1">
          Community sponsor spots and cross-promotion directory for RDS broadcasters.
        </p>
      </div>

      <div className="rds-emerald-surface rounded-2xl p-6 sm:p-8 space-y-5">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-lg rds-emerald-material text-slate-950 flex items-center justify-center">
              <Megaphone className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-semibold text-white">
                Public Ad Selection Exchange (Coming Soon)
              </h2>
              <p className="text-xs text-slate-400">
                Available inside every Radio Channel Dashboard under the ADS menu
              </p>
            </div>
          </div>
          <span className="font-mono text-xs text-emerald-300 shrink-0">Phase 2</span>
        </div>

        <p className="text-sm text-slate-300 leading-relaxed">
          Broadcasters will be able to browse public ads submitted by other RDS creators and assign them directly to their channel&apos;s AD BREAK slots.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
          <div className="rounded-xl border border-emerald-500/20 bg-[#080E0C] p-4 space-y-1.5">
            <div className="flex items-center gap-2 text-sm font-medium text-white">
              <FastForward className="w-4 h-4 text-emerald-400" />
              <span>Immediate Skip Active</span>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Right now, any AD BREAK block in a station&apos;s recurring pattern is automatically skipped during 24/7 synced broadcasts.
            </p>
          </div>

          <div className="rounded-xl border border-emerald-500/20 bg-[#080E0C] p-4 space-y-1.5">
            <div className="flex items-center gap-2 text-sm font-medium text-white">
              <Sliders className="w-4 h-4 text-emerald-400" />
              <span>Pattern Ready</span>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Configure your recurring layout (e.g., Song → Talk → Song → 1m Ad Break) inside your Channel Dashboard Settings today.
            </p>
          </div>
        </div>

        <div className="pt-2">
          <button
            type="button"
            onClick={onGoToMyChannels}
            className="px-5 py-2.5 rounded-lg rds-emerald-material text-slate-950 font-semibold text-sm hover:brightness-110 cursor-pointer transition"
          >
            Open My Channels
          </button>
        </div>
      </div>
    </div>
  );
}
