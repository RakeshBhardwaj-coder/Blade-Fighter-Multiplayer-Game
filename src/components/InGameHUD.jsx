import { Clock, Coins, Crown, Flame, Pause, Play, Shield, Skull, Swords, Volume2, VolumeX, LogOut, Sparkles, UserPlus, Users, Zap } from 'lucide-react';
import {
  CHARACTERS,
  FINAL_SHOWDOWN_REMAINING_SECONDS,
  MATCH_DURATION_SECONDS,
  ZONE_SHRINK_AT_REMAINING_SECONDS,
} from '../data/gameConfig.js';

function formatTime(sec) {
  const m = Math.floor((sec || 0) / 60);
  const s = Math.floor((sec || 0) % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function InGameHUD({
  hud,
  killFeed,
  killConfirm,
  killerSpotlight,
  banner,
  paused,
  muted,
  canInvite,
  onCopyInvite,
  onOpenRoomModal,
  onBoostChange,
  onTogglePause,
  onToggleMute,
  onLeaveMatch,
}) {
  const xpPct = Math.max(0, Math.min(100, ((hud?.xp || 0) / Math.max(1, hud?.xpToNext || 1)) * 100));
  const swordCount = Math.max(0, hud?.swordCount ?? 2);
  const lowBlades = swordCount <= 1;
  const remainingSec = hud?.remainingTime ?? Math.max(0, MATCH_DURATION_SECONDS - (hud?.matchTime || 0));
  const isFinalShowdown = remainingSec <= FINAL_SHOWDOWN_REMAINING_SECONDS;
  const isShrinking = remainingSec <= ZONE_SHRINK_AT_REMAINING_SECONDS;
  const shrinkInSec = Math.max(0, remainingSec - ZONE_SHRINK_AT_REMAINING_SECONDS);
  const aliveCount = hud?.aliveCount ?? (Array.isArray(hud?.players) ? hud.players.filter((p) => p.alive).length : 0);
  const nitroVal = Math.max(0, Math.min(100, hud?.nitro ?? 100));
  const isBoosting = Boolean(hud?.boosting);

  return (
    <div className="pointer-events-none fixed inset-0 z-30 flex flex-col justify-between p-3 sm:p-5">
      {/* Top-Center: Compact Match Countdown Timer (non-intrusive) */}
      <div className="pointer-events-none fixed top-2.5 sm:top-4 left-1/2 -translate-x-1/2 z-30">
        <div
          className={`bg-[#0D121D]/94 border rounded-xl px-2.5 sm:px-3.5 py-1.5 shadow-md flex items-center gap-1.5 sm:gap-2.5 transition-colors ${
            isFinalShowdown
              ? 'border-rose-500/80 shadow-rose-500/20'
              : isShrinking
              ? 'border-amber-500/65'
              : 'border-slate-800'
          }`}
        >
          <Clock
            className={`w-3.5 h-3.5 shrink-0 ${
              isFinalShowdown ? 'text-rose-400 animate-pulse' : isShrinking ? 'text-amber-400' : 'text-sky-400'
            }`}
          />
          <span
            className={`font-mono-num font-extrabold text-xs sm:text-sm tracking-wide ${
              isFinalShowdown ? 'text-rose-300' : isShrinking ? 'text-amber-300' : 'text-white'
            }`}
          >
            {formatTime(remainingSec)}
          </span>
          <span className="text-slate-700 hidden sm:inline">|</span>
          {isFinalShowdown ? (
            <span className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-rose-400 whitespace-nowrap animate-pulse">
              1 Winner · {aliveCount}
            </span>
          ) : isShrinking ? (
            <span className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-amber-400 whitespace-nowrap">
              Shrinking
            </span>
          ) : (
            <span className="hidden sm:inline text-[10px] font-semibold uppercase tracking-wider text-slate-400 whitespace-nowrap">
              Shrink {formatTime(shrinkInSec)}
            </span>
          )}
        </div>
      </div>

      {/* Top HUD Bar */}
      <div className="flex items-start justify-between gap-3">
        {/* Top-left: Swords & Level Progress */}
        <div className="flex flex-col gap-2">
          <div className={`w-28 sm:w-48 bg-[#0D121D]/92 border rounded-xl p-2 sm:p-2.5 shadow-sm ${
            lowBlades ? 'border-red-500/60' : 'border-slate-800'
          }`}>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className={`font-semibold flex items-center gap-1.5 ${lowBlades ? 'text-red-400' : 'text-amber-400'}`}>
                <Swords className="w-3.5 h-3.5 shrink-0" />
                <span className="font-mono-num font-bold text-sm">{swordCount}</span>
              </span>
              <span className="text-[10px] text-slate-400 font-medium">
                {lowBlades ? 'Low Blades!' : 'Blades'}
              </span>
            </div>
            <div className="h-1.5 w-full bg-slate-800/80 rounded-full overflow-hidden">
              <div
                className="h-full bg-amber-500 transition-[width] duration-150"
                style={{ width: `${xpPct}%` }}
              />
            </div>
          </div>

          {/* Active Buffs (Compact) */}
          {(((hud?.shieldCount ?? 0) > 0 && (hud?.shieldTimer ?? 0) > 0) || (hud?.speedBoostTimer ?? 0) > 0) && (
            <div className="w-36 sm:w-48 bg-[#0D121D]/92 border border-slate-800 rounded-xl p-2 shadow-sm flex flex-col gap-1.5 text-xs">
              {(hud?.shieldCount ?? 0) > 0 && (hud?.shieldTimer ?? 0) > 0 && (
                <div className="flex items-center justify-between text-cyan-400">
                  <span className="flex items-center gap-1 font-medium">
                    <Shield className="w-3 h-3" />
                    <span>Shield ({hud.shieldCount})</span>
                  </span>
                  <span className="font-mono-num font-bold">{(hud.shieldTimer || 0).toFixed(0)}s</span>
                </div>
              )}
              {(hud?.speedBoostTimer ?? 0) > 0 && (
                <div className="flex items-center justify-between text-emerald-400">
                  <span className="flex items-center gap-1 font-medium">
                    <Zap className="w-3 h-3" />
                    <span>Speed</span>
                  </span>
                  <span className="font-mono-num font-bold">{(hud.speedBoostTimer || 0).toFixed(0)}s</span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Top-right: Kills, Coins, Friends, Pause */}
        <div className="flex items-center gap-2 pointer-events-auto">
          <div className="hidden sm:flex items-center gap-3 bg-[#0D121D]/92 border border-slate-800 rounded-xl px-3.5 py-2 text-xs font-semibold">
            <span className="flex items-center gap-1.5 text-slate-200 font-mono-num">
              <Skull className="w-3.5 h-3.5 text-red-400" />
              {hud?.kills ?? 0}
            </span>
            <span className="text-slate-700">|</span>
            <span className="flex items-center gap-1.5 text-amber-400 font-mono-num">
              <Coins className="w-3.5 h-3.5" />
              {hud?.coins ?? 0}
            </span>
          </div>

          {canInvite && (
            <button
              onClick={onOpenRoomModal || onCopyInvite}
              aria-label="Room & Invite"
              className="h-10 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 hover:text-white flex items-center gap-2 text-xs font-semibold transition cursor-pointer"
            >
              <UserPlus className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="hidden sm:inline">
                {hud?.roomCode ? `Room: ${hud.roomCode}` : 'Invite'}
              </span>
            </button>
          )}

          <button
            onClick={onToggleMute}
            aria-label="Toggle Sound"
            className="w-10 h-10 rounded-xl bg-[#0D121D]/92 border border-slate-800 flex items-center justify-center text-slate-300 hover:text-white hover:border-slate-700 transition cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4 text-red-400" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            onClick={onTogglePause}
            aria-label="Pause"
            className="w-10 h-10 rounded-xl bg-[#0D121D]/92 border border-slate-800 flex items-center justify-center text-slate-300 hover:text-white hover:border-slate-700 transition cursor-pointer"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Right side joined players indicator: compact & transparent on mobile */}
      <div className="fixed right-1.5 sm:right-4 top-12 sm:top-16 flex flex-col items-end pointer-events-none select-none z-20">
        {Array.isArray(hud?.players) && hud.players.length > 0 && (
          <div className="bg-transparent sm:bg-[#0B0F17]/35 border-0 sm:border sm:border-slate-800/40 rounded-lg px-1 py-0.5 sm:p-1.5 flex flex-col gap-0.5 w-28 sm:w-48">
            <div className="flex items-center justify-between text-[8px] sm:text-[9.5px] font-bold text-slate-300/70 sm:border-b sm:border-slate-700/40 pb-0.5 px-0.5 drop-shadow-[0_1px_1px_rgba(0,0,0,0.9)]">
              <span className="flex items-center gap-1">
                <Users className="w-2.5 h-2.5 text-amber-400/80" />
                <span>Arena</span>
              </span>
              <span className="font-mono-num text-[8px] sm:text-[9px] text-emerald-400/80">
                {hud.players.length}
              </span>
            </div>
            <div className="flex flex-col gap-[1px] max-h-32 sm:max-h-48 overflow-hidden">
              {hud.players.slice(0, 10).map((pl, idx) => {
                const isYou = pl.isLocal;
                const isFriend = !pl.isBot && !pl.isLocal;
                return (
                  <div
                    key={pl.id}
                    className={`flex items-center justify-between gap-1 text-[8px] sm:text-[9.5px] font-mono leading-none px-1 py-[1.5px] rounded drop-shadow-[0_1px_1px_rgba(0,0,0,0.9)] ${
                      isYou
                        ? 'bg-amber-500/10 text-amber-300/85 font-bold'
                        : isFriend
                        ? 'bg-emerald-500/10 text-emerald-300/85 font-bold'
                        : pl.alive
                        ? 'text-slate-200/65'
                        : 'text-slate-400/40 line-through'
                    }`}
                  >
                    <span className="truncate flex items-center gap-0.5 min-w-0">
                      {pl.isKing && <Crown className="w-2 h-2 text-amber-400/85 shrink-0" />}
                      <span className="truncate">
                        {idx + 1}.{pl.name}
                      </span>
                    </span>
                    <span className="flex items-center gap-0.5 shrink-0">
                      {isYou && (
                        <span className="hidden sm:inline text-[7.5px] font-sans font-extrabold text-amber-300/85 px-0.5 rounded bg-amber-400/10">
                          YOU
                        </span>
                      )}
                      {isFriend && (
                        <span className="hidden sm:inline text-[7.5px] font-sans font-extrabold text-emerald-300/85 px-0.5 rounded bg-emerald-400/10">
                          FR
                        </span>
                      )}
                      <span className="text-[8px] sm:text-[9.5px] font-mono-num font-bold text-sky-300/75">
                        Lv.{pl.level ?? 1}
                      </span>
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Kill Confirmation & Banners (Minimal & Centered just below Top Timer) */}
      {killConfirm && (
        <div className="pointer-events-none fixed top-14 sm:top-16 left-1/2 -translate-x-1/2 z-40 bg-[#111722]/95 border border-slate-700 rounded-xl px-4 py-2 flex items-center gap-2.5 shadow-xl">
          <Skull className="w-4 h-4 text-amber-400 shrink-0" />
          <div className="text-left">
            <div className="text-xs font-bold text-white tracking-wide uppercase">{killConfirm.title}</div>
            <div className="text-[11px] text-slate-400">
              Eliminated <span className="text-slate-200 font-semibold">{killConfirm.victimName}</span> · <span className="text-amber-400 font-mono-num font-bold">+{killConfirm.rewardScore}</span>
            </div>
          </div>
        </div>
      )}

      {banner && !killConfirm && (
        <div className="pointer-events-none fixed top-14 sm:top-16 left-1/2 -translate-x-1/2 z-40 bg-[#111722]/95 border border-slate-700 text-slate-200 px-4 py-1.5 rounded-xl font-display font-semibold text-xs shadow-xl flex items-center gap-2">
          <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span>{banner}</span>
        </div>
      )}

      {/* Bottom Center: 2-Second Killer Spotlight ("under who killed") before Game Over UI opens */}
      {killerSpotlight && (() => {
        const killerChar = CHARACTERS.find((c) => c.id === killerSpotlight.killerCharacterId) || CHARACTERS[0];
        return (
          <div className="pointer-events-none fixed bottom-4 sm:bottom-6 left-1/2 -translate-x-1/2 z-40 w-[92vw] max-w-sm bg-[#0D1320]/95 border border-rose-500/50 rounded-2xl p-3 shadow-2xl overflow-hidden">
            <div className="flex items-center gap-3">
              {killerChar.portrait ? (
                <img
                  src={killerChar.portrait}
                  alt={killerChar.name}
                  referrerPolicy="no-referrer"
                  className="w-11 h-11 rounded-xl object-cover border border-rose-400/60 shrink-0"
                />
              ) : (
                <div className="w-11 h-11 rounded-xl bg-slate-800 border border-rose-400/60 flex items-center justify-center shrink-0">
                  <Skull className="w-5 h-5 text-rose-400" />
                </div>
              )}
              <div className="min-w-0 flex-1 text-left">
                <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-rose-400">
                  <Swords className="w-3 h-3 shrink-0" />
                  <span>Eliminated By</span>
                </div>
                <div className="font-display font-bold text-sm sm:text-base text-white truncate">
                  {killerSpotlight.killerName || 'Blade Rival'}
                </div>
                {killerSpotlight.deathMessage && (
                  <div className="text-[11px] text-amber-300/90 italic truncate">
                    "{killerSpotlight.deathMessage}"
                  </div>
                )}
              </div>
            </div>
            <div className="mt-2.5 h-1 w-full bg-slate-800/90 rounded-full overflow-hidden">
              <div key={killerSpotlight.key || killerSpotlight.killerName} className="h-full bg-gradient-to-r from-rose-500 to-amber-400 animate-killer-bar" />
            </div>
          </div>
        );
      })()}

      {/* Bottom Right: Interactive Nitro Boost Button + Stamina Bar */}
      <div className="pointer-events-auto fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-30 select-none flex flex-col items-center gap-1.5">
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            onBoostChange?.(true);
          }}
          onPointerUp={(e) => {
            e.preventDefault();
            onBoostChange?.(false);
          }}
          onPointerLeave={() => onBoostChange?.(false)}
          onPointerCancel={() => onBoostChange?.(false)}
          onTouchStart={(e) => {
            e.preventDefault();
            onBoostChange?.(true);
          }}
          onTouchEnd={(e) => {
            e.preventDefault();
            onBoostChange?.(false);
          }}
          onContextMenu={(e) => e.preventDefault()}
          aria-label="Nitro Speed Boost"
          className={`relative group w-16 h-16 sm:w-20 sm:h-20 rounded-full flex flex-col items-center justify-center transition-all transform active:scale-90 cursor-pointer shadow-2xl backdrop-blur-md ${
            isBoosting
              ? 'bg-gradient-to-tr from-orange-600 to-red-500 border-2 border-amber-300 shadow-orange-500/60 scale-105'
              : nitroVal > 15
              ? 'bg-[#111827]/90 hover:bg-[#1f293d]/90 border-2 border-orange-500/70 hover:border-orange-400 shadow-orange-950/40'
              : 'bg-[#111827]/75 border-2 border-slate-700/60 opacity-60'
          }`}
        >
          {/* Circular SVG Stamina Meter Ring */}
          <svg className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none" viewBox="0 0 72 72">
            <circle
              cx="36"
              cy="36"
              r="32"
              fill="none"
              stroke="#1f2937"
              strokeWidth="3.5"
            />
            <circle
              cx="36"
              cy="36"
              r="32"
              fill="none"
              stroke={isBoosting ? '#fef08a' : nitroVal > 25 ? '#f97316' : '#ef4444'}
              strokeWidth="3.5"
              strokeDasharray={201.06}
              strokeDashoffset={201.06 * (1 - nitroVal / 100)}
              strokeLinecap="round"
              className="transition-[stroke-dashoffset] duration-75"
            />
          </svg>

          <Flame
            className={`w-6 h-6 sm:w-7 sm:h-7 transition-colors ${
              isBoosting ? 'text-yellow-200 animate-pulse' : nitroVal > 15 ? 'text-orange-400' : 'text-slate-500'
            }`}
          />
          <span className={`text-[10px] sm:text-[11px] font-black tracking-wider uppercase font-display leading-tight ${
            isBoosting ? 'text-white' : 'text-slate-200'
          }`}>
            NITRO
          </span>
          <span className="hidden sm:inline text-[8px] text-slate-400 font-bold leading-none">
            SPACE
          </span>
        </button>

        {/* Linear Mini Stamina Meter Badge */}
        <div className="w-16 sm:w-20 bg-[#0B0F17]/90 border border-slate-800 rounded-full h-2 overflow-hidden shadow-inner flex">
          <div
            className={`h-full transition-[width] duration-75 ${
              isBoosting
                ? 'bg-gradient-to-r from-yellow-300 to-orange-500 animate-pulse'
                : nitroVal > 30
                ? 'bg-gradient-to-r from-orange-500 to-amber-400'
                : 'bg-rose-500'
            }`}
            style={{ width: `${nitroVal}%` }}
          />
        </div>
      </div>

      {/* Pause Menu Modal */}
      {paused && (
        <div className="pointer-events-auto fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#111722] border border-slate-800 rounded-2xl p-6 shadow-2xl text-center">
            <h2 className="font-display text-xl font-bold text-white mb-1">Paused</h2>
            <p className="text-xs text-slate-400 mb-6 font-mono-num">
              Time: {formatTime(hud?.matchTime)} · Kills: {hud?.kills ?? 0}
            </p>
            <div className="flex flex-col gap-2.5">
              <button
                onClick={onTogglePause}
                className="w-full h-11 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <Play className="w-4 h-4 fill-slate-950" />
                Resume Game
              </button>
              <button
                onClick={() => {
                  onTogglePause?.();
                  onOpenRoomModal?.();
                }}
                className="w-full h-11 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white font-semibold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <UserPlus className="w-4 h-4 text-emerald-400" />
                {hud?.roomCode ? `Room Code: ${hud.roomCode}` : 'Room & Invite'}
              </button>
              <button
                onClick={onToggleMute}
                className="w-full h-11 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-semibold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
              >
                {muted ? <VolumeX className="w-4 h-4 text-red-400" /> : <Volume2 className="w-4 h-4" />}
                {muted ? 'Unmute Audio' : 'Mute Audio'}
              </button>
              <button
                onClick={onLeaveMatch}
                className="w-full h-11 rounded-xl bg-slate-900 hover:bg-slate-800 border border-red-500/40 text-red-400 font-semibold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                Leave Arena
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
