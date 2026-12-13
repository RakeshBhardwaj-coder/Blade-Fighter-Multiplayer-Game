import { Clock, Crown, Flame, Pause, Play, Shield, Skull, Swords, Volume2, VolumeX, LogOut, Sparkles, UserPlus, Users, Zap } from 'lucide-react';
import { GoldCoinIcon } from './CoinUI.jsx';
import {
  CHARACTERS,
  FINAL_SHOWDOWN_REMAINING_SECONDS,
  MATCH_DURATION_SECONDS,
  ZONE_SHRINK_AT_REMAINING_SECONDS,
  resolvePlayerColorTheme,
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
  const vfxTheme = resolvePlayerColorTheme(hud?.characterId, hud?.colorTheme);

  const outsideZoneRemaining = Math.max(0, hud?.outsideZoneRemaining ?? 0);
  const outsideZoneElapsed = Math.max(0, hud?.outsideZoneTimer ?? 0);
  const isOutsideZone = Boolean(hud?.alive && outsideZoneElapsed > 0.01);

  return (
    <div className="pointer-events-none fixed inset-0 z-30 flex flex-col justify-between p-2.5 sm:p-4 [@media(max-height:520px)]:p-2">
      {/* Top-Center: Compact Cartoon Match Countdown Timer */}
      <div className="pointer-events-none fixed top-2.5 sm:top-4 [@media(max-height:520px)]:top-1.5 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-1.5">
        <div
          className={`cartoon-card rounded-2xl px-3 sm:px-4 py-1.5 [@media(max-height:520px)]:px-2.5 [@media(max-height:520px)]:py-1 flex items-center gap-1.5 sm:gap-2.5 transition-colors ${
            isFinalShowdown
              ? '!bg-[#5C1A29] !border-rose-400'
              : isShrinking
              ? '!bg-[#4A3012] !border-amber-400'
              : ''
          }`}
        >
          <Clock
            className={`w-4 h-4 shrink-0 ${
              isFinalShowdown ? 'text-rose-300' : isShrinking ? 'text-amber-300' : 'text-sky-300'
            }`}
          />
          <span
            className={`font-display font-bold text-sm sm:text-base [@media(max-height:520px)]:text-xs tracking-wide comic-stroke-sm ${
              isFinalShowdown ? 'text-rose-200' : isShrinking ? 'text-amber-200' : 'text-[#FFFDF7]'
            }`}
          >
            {formatTime(remainingSec)}
          </span>
          <span className="text-slate-600 hidden sm:inline font-black">|</span>
          {isFinalShowdown ? (
            <span className="text-[10px] sm:text-xs font-extrabold uppercase tracking-wider text-rose-200 whitespace-nowrap">
              1 Winner · {aliveCount}
            </span>
          ) : isShrinking ? (
            <span className="text-[10px] sm:text-xs font-extrabold uppercase tracking-wider text-amber-200 whitespace-nowrap">
              Shrinking
            </span>
          ) : (
            <span className="hidden sm:inline [@media(max-height:520px)]:hidden text-[10px] font-extrabold uppercase tracking-wider text-slate-300 whitespace-nowrap">
              Shrink {formatTime(shrinkInSec)}
            </span>
          )}
        </div>

        {/* 5-Second Safe Zone Return Grace Countdown */}
        {isOutsideZone && (
          <div className="cartoon-card !bg-[#4A2511] rounded-2xl px-3.5 py-1.5 [@media(max-height:520px)]:px-2.5 [@media(max-height:520px)]:py-1 flex flex-col gap-1 min-w-[186px]">
            <div className="flex items-center justify-between gap-2 text-[10px] sm:text-xs font-extrabold text-amber-200">
              <span className="uppercase tracking-wider">Return to Safe Zone</span>
              <span className="font-mono-num text-[#FFFDF7]">{outsideZoneRemaining.toFixed(1)}s</span>
            </div>
            <div className="cartoon-well h-2 w-full rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#FFD426] to-[#FF6B1A] transition-[width] duration-75"
                style={{ width: `${Math.max(0, Math.min(100, (outsideZoneRemaining / 5) * 100))}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Top HUD Bar */}
      <div className="flex items-start justify-between gap-2 sm:gap-3">
        {/* Top-left: Blades & Level Progress */}
        <div className="flex flex-col gap-1.5 sm:gap-2">
          <div
            className={`cartoon-card w-28 sm:w-44 [@media(max-height:520px)]:w-28 rounded-2xl p-2 sm:p-2.5 [@media(max-height:520px)]:p-1.5 ${
              lowBlades ? '!bg-[#4C2217]' : ''
            }`}
          >
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="font-bold flex items-center gap-1.5 text-[#FFD426] comic-stroke-sm">
                <Swords className="w-4 h-4 shrink-0" />
                <span className="font-display font-bold text-sm sm:text-base [@media(max-height:520px)]:text-xs">{swordCount}</span>
              </span>
              <span className={`text-[10px] font-extrabold uppercase tracking-wide ${lowBlades ? 'text-rose-300' : 'text-slate-300'}`}>
                {lowBlades ? 'Low!' : 'Blades'}
              </span>
            </div>
            <div className="cartoon-well h-2 w-full rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#FF9F1C] to-[#FFD426] transition-[width] duration-150"
                style={{ width: `${xpPct}%` }}
              />
            </div>
          </div>

          {/* Active Buffs (Compact) */}
          {(((hud?.shieldCount ?? 0) > 0 && (hud?.shieldTimer ?? 0) > 0) || (hud?.speedBoostTimer ?? 0) > 0) && (
            <div className="cartoon-card w-32 sm:w-44 [@media(max-height:520px)]:w-32 rounded-2xl p-1.5 sm:p-2 flex flex-col gap-1 text-[11px] sm:text-xs">
              {(hud?.shieldCount ?? 0) > 0 && (hud?.shieldTimer ?? 0) > 0 && (
                <div className="flex items-center justify-between font-bold" style={{ color: vfxTheme.brightCss }}>
                  <span className="flex items-center gap-1">
                    <Shield className="w-3.5 h-3.5" style={{ color: vfxTheme.cssHex }} />
                    <span>Shield ({hud.shieldCount})</span>
                  </span>
                  <span className="font-mono-num">{(hud.shieldTimer || 0).toFixed(0)}s</span>
                </div>
              )}
              {(hud?.speedBoostTimer ?? 0) > 0 && (
                <div className="flex items-center justify-between text-emerald-300 font-bold">
                  <span className="flex items-center gap-1">
                    <Zap className="w-3.5 h-3.5" />
                    <span>Speed</span>
                  </span>
                  <span className="font-mono-num">{(hud.speedBoostTimer || 0).toFixed(0)}s</span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Top-right: Kills, Coins, Friends, Pause */}
        <div className="flex items-center gap-1.5 sm:gap-2 pointer-events-auto">
          <div className="cartoon-card hidden sm:flex [@media(max-height:520px)]:py-1 [@media(max-height:520px)]:px-2.5 items-center gap-2.5 rounded-2xl px-3.5 py-1.5 text-xs font-extrabold">
            <span className="flex items-center gap-1 text-[#FFFDF7] font-mono-num">
              <Skull className="w-4 h-4 text-rose-400" />
              {hud?.kills ?? 0}
            </span>
            <span className="text-slate-600">|</span>
            <span className="flex items-center gap-1.5 text-[#FEF08A] font-display font-bold text-sm comic-stroke-sm">
              <GoldCoinIcon className="w-5 h-5" />
              <span>{(hud?.coins ?? 0).toLocaleString()}</span>
            </span>
          </div>

          {canInvite && (
            <button
              onClick={onOpenRoomModal || onCopyInvite}
              aria-label="Room & Invite"
              className="cartoon-btn-sm h-9 sm:h-10 [@media(max-height:520px)]:h-8 px-2.5 sm:px-3.5 [@media(max-height:520px)]:px-2 rounded-2xl bg-[#273859] hover:bg-[#324770] text-[#FFFDF7] flex items-center gap-1.5 text-xs font-extrabold cursor-pointer"
            >
              <UserPlus className="w-4 h-4 [@media(max-height:520px)]:w-3.5 [@media(max-height:520px)]:h-3.5 text-[#34D399] shrink-0" />
              <span className="hidden sm:inline [@media(max-height:520px)]:hidden">
                {hud?.roomCode ? `Room: ${hud.roomCode}` : 'Invite'}
              </span>
            </button>
          )}

          <button
            onClick={onToggleMute}
            aria-label="Toggle Sound"
            className="cartoon-btn-sm w-9 h-9 sm:w-10 sm:h-10 [@media(max-height:520px)]:w-8 [@media(max-height:520px)]:h-8 rounded-2xl bg-[#253352] hover:bg-[#31446D] flex items-center justify-center text-[#FFFDF7] cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-[#FF8A1E]" />}
          </button>

          <button
            onClick={onTogglePause}
            aria-label="Pause"
            className="cartoon-btn-sm w-9 h-9 sm:w-10 sm:h-10 [@media(max-height:520px)]:w-8 [@media(max-height:520px)]:h-8 rounded-2xl bg-[#253352] hover:bg-[#31446D] flex items-center justify-center text-[#FFFDF7] cursor-pointer"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Right side joined players indicator: compact & height-safe on mobile landscape */}
      <div className="fixed right-1.5 sm:right-4 [@media(max-height:520px)]:right-2 top-12 sm:top-16 [@media(max-height:520px)]:top-11 flex flex-col items-end pointer-events-none select-none z-20">
        {Array.isArray(hud?.players) && hud.players.length > 0 && (
          <div className="bg-transparent sm:bg-[#0B0F17]/35 border-0 sm:border sm:border-slate-800/40 rounded-lg px-1 py-0.5 sm:p-1.5 flex flex-col gap-0.5 w-28 sm:w-44 [@media(max-height:520px)]:w-28 [@media(max-height:520px)]:p-1">
            <div className="flex items-center justify-between text-[8px] sm:text-[9.5px] font-bold text-slate-300/70 sm:border-b sm:border-slate-700/40 pb-0.5 px-0.5 drop-shadow-[0_1px_1px_rgba(0,0,0,0.9)]">
              <span className="flex items-center gap-1">
                <Users className="w-2.5 h-2.5 text-amber-400/80" />
                <span>Arena</span>
              </span>
              <span className="font-mono-num text-[8px] sm:text-[9px] text-emerald-400/80">
                {hud.players.length}
              </span>
            </div>
            <div className="flex flex-col gap-[1px] max-h-32 sm:max-h-44 [@media(max-height:520px)]:max-h-[calc(100dvh-165px)] overflow-hidden">
              {hud.players.slice(0, 10).map((pl, idx) => {
                const isYou = pl.isLocal;
                const isFriend = !pl.isBot && !pl.isLocal;
                return (
                  <div
                    key={pl.id}
                    className={`flex items-center justify-between gap-1 text-[8px] sm:text-[9.5px] [@media(max-height:520px)]:text-[8px] font-mono leading-none px-1 py-[1.5px] rounded drop-shadow-[0_1px_1px_rgba(0,0,0,0.9)] ${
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
                        <span className="hidden sm:inline [@media(max-height:520px)]:hidden text-[7.5px] font-sans font-extrabold text-amber-300/85 px-0.5 rounded bg-amber-400/10">
                          YOU
                        </span>
                      )}
                      {isFriend && (
                        <span className="hidden sm:inline [@media(max-height:520px)]:hidden text-[7.5px] font-sans font-extrabold text-emerald-300/85 px-0.5 rounded bg-emerald-400/10">
                          FR
                        </span>
                      )}
                      <span className="text-[8px] sm:text-[9.5px] [@media(max-height:520px)]:text-[8px] font-mono-num font-bold text-sky-300/75">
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

      {/* Kill Confirmation & Banners (Cartoon Pop Just Below Timer) */}
      {killConfirm && !isOutsideZone && (
        <div
          key={killConfirm.key || killConfirm.victimName}
          className="pointer-events-none fixed top-14 sm:top-16 [@media(max-height:520px)]:top-10 left-1/2 z-40 animate-kill-pop cartoon-card !bg-[#2A1D3D] rounded-2xl px-4 py-2 [@media(max-height:520px)]:px-3 [@media(max-height:520px)]:py-1 flex items-center gap-2.5"
        >
          <Skull className="w-4 h-4 text-[#FFD426] shrink-0" />
          <div className="text-left">
            <div className="font-display text-xs sm:text-sm [@media(max-height:520px)]:text-[11px] font-bold text-[#FFFDF7] tracking-wide uppercase comic-stroke-sm">
              {killConfirm.title}
            </div>
            <div className="text-[11px] [@media(max-height:520px)]:text-[10px] text-slate-200 font-bold">
              Eliminated <span className="text-[#FFFDF7] font-extrabold">{killConfirm.victimName}</span> · <span className="text-[#FFD426] font-mono-num font-extrabold">+{killConfirm.rewardScore}</span>
            </div>
          </div>
        </div>
      )}

      {banner && !killConfirm && !isOutsideZone && (
        <div className="pointer-events-none fixed top-14 sm:top-16 [@media(max-height:520px)]:top-10 left-1/2 -translate-x-1/2 z-40 cartoon-card rounded-2xl px-4 py-1.5 [@media(max-height:520px)]:px-3 [@media(max-height:520px)]:py-1 font-display font-bold text-xs sm:text-sm [@media(max-height:520px)]:text-[11px] text-[#FFFDF7] flex items-center gap-2 comic-stroke-sm">
          <Sparkles className="w-4 h-4 text-[#FFD426] shrink-0" />
          <span>{banner}</span>
        </div>
      )}

      {/* Bottom Center: 2-Second Killer Spotlight ("under who killed") before Game Over UI opens */}
      {killerSpotlight && (() => {
        const killerChar = CHARACTERS.find((c) => c.id === killerSpotlight.killerCharacterId) || CHARACTERS[0];
        return (
          <div className="pointer-events-none fixed bottom-4 sm:bottom-6 [@media(max-height:520px)]:bottom-2 left-1/2 -translate-x-1/2 z-40 w-[92vw] max-w-sm cartoon-panel !bg-[#2A1B2E] rounded-3xl p-3.5 [@media(max-height:520px)]:p-2.5 overflow-hidden">
            <div className="flex items-center gap-3">
              {killerChar.portrait ? (
                <img
                  src={killerChar.portrait}
                  alt={killerChar.name}
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 rounded-2xl object-cover border-[2.5px] border-[#101521] shadow-[0_2px_0_#0A0E17] shrink-0"
                />
              ) : (
                <div className="w-12 h-12 rounded-2xl bg-[#141C2E] border-[2.5px] border-[#101521] flex items-center justify-center shrink-0">
                  <Skull className="w-5 h-5 text-rose-400" />
                </div>
              )}
              <div className="min-w-0 flex-1 text-left">
                <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-rose-300">
                  <Swords className="w-3.5 h-3.5 shrink-0" />
                  <span>Eliminated By</span>
                </div>
                <div className="font-display font-bold text-base text-[#FFFDF7] truncate comic-stroke-sm">
                  {killerSpotlight.killerName || 'Blade Rival'}
                </div>
                {killerSpotlight.deathMessage && (
                  <div className="text-[11px] text-[#FFD426] font-extrabold italic truncate">
                    "{killerSpotlight.deathMessage}"
                  </div>
                )}
              </div>
            </div>
            <div className="cartoon-well mt-2.5 h-2 w-full rounded-full overflow-hidden">
              <div key={killerSpotlight.key || killerSpotlight.killerName} className="h-full bg-gradient-to-r from-[#FB7185] to-[#FFD426] animate-killer-bar" />
            </div>
          </div>
        );
      })()}

      {/* Bottom Left: Left-Hand Transparent Nitro Boost Button (Thumb-Positioned) */}
      <div className="pointer-events-auto fixed bottom-6 left-6 sm:bottom-8 sm:left-8 [@media(max-height:520px)]:bottom-4 [@media(max-height:520px)]:left-7 z-30 select-none touch-none flex flex-col items-center gap-1.5 [@media(max-height:520px)]:gap-1">
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            try {
              e.currentTarget.setPointerCapture?.(e.pointerId);
            } catch {}
            onBoostChange?.(true);
          }}
          onPointerUp={(e) => {
            e.preventDefault();
            e.stopPropagation();
            try {
              if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
                e.currentTarget.releasePointerCapture?.(e.pointerId);
              }
            } catch {}
            onBoostChange?.(false);
          }}
          onPointerCancel={(e) => {
            e.stopPropagation();
            onBoostChange?.(false);
          }}
          onPointerLeave={(e) => {
            if (!e.currentTarget.hasPointerCapture?.(e.pointerId)) {
              onBoostChange?.(false);
            }
          }}
          onContextMenu={(e) => e.preventDefault()}
          aria-label="Nitro Speed Boost"
          style={{
            backgroundColor: isBoosting
              ? vfxTheme.glowRgba
              : nitroVal > 15
              ? 'rgba(255,255,255,0.04)'
              : 'rgba(255,255,255,0.02)',
            borderColor: isBoosting ? vfxTheme.brightCss : nitroVal > 15 ? vfxTheme.cssHex : 'rgba(255,255,255,0.15)',
            boxShadow: isBoosting ? `0 0 22px ${vfxTheme.glowRgba}` : 'none',
          }}
          className={`relative group touch-none w-[68px] h-[68px] sm:w-[76px] sm:h-[76px] [@media(max-height:520px)]:w-[64px] [@media(max-height:520px)]:h-[64px] rounded-full flex flex-col items-center justify-center border transition-all transform active:scale-95 cursor-pointer ${
            isBoosting ? 'border-2 scale-105' : nitroVal > 15 ? '' : 'opacity-40'
          }`}
        >
          {/* Circular SVG Stamina Meter Ring */}
          <svg className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none" viewBox="0 0 72 72">
            <circle
              cx="36"
              cy="36"
              r="32"
              fill="none"
              stroke="rgba(255,255,255,0.14)"
              strokeWidth="3"
            />
            <circle
              cx="36"
              cy="36"
              r="32"
              fill="none"
              stroke={isBoosting ? vfxTheme.brightCss : nitroVal > 25 ? vfxTheme.cssHex : 'rgba(239,68,68,0.85)'}
              strokeWidth="3"
              strokeDasharray={201.06}
              strokeDashoffset={201.06 * (1 - nitroVal / 100)}
              strokeLinecap="round"
              className="transition-[stroke-dashoffset] duration-75"
            />
          </svg>

          <Flame
            style={{
              color: isBoosting ? vfxTheme.brightCss : nitroVal > 15 ? vfxTheme.cssHex : 'rgba(148,163,184,0.5)',
            }}
            className="w-6 h-6 sm:w-7 sm:h-7 [@media(max-height:520px)]:w-5 [@media(max-height:520px)]:h-5 transition-colors"
          />
          <span
            className={`text-[10px] [@media(max-height:520px)]:text-[9px] font-black tracking-wider uppercase font-display leading-tight ${
              isBoosting ? 'text-white' : 'text-white/75'
            }`}
          >
            NITRO
          </span>
          <span className="hidden sm:inline [@media(max-height:520px)]:hidden text-[7.5px] text-white/45 font-bold leading-none">
            SPACE
          </span>
        </button>

        {/* Transparent Linear Mini Stamina Meter */}
        <div className="w-16 sm:w-[72px] [@media(max-height:520px)]:w-14 bg-white/10 border border-white/15 rounded-full h-1.5 overflow-hidden flex">
          <div
            className="h-full transition-[width] duration-75"
            style={{
              width: `${nitroVal}%`,
              background:
                nitroVal > 30 || isBoosting
                  ? `linear-gradient(90deg, ${vfxTheme.cssHex}, ${vfxTheme.brightCss})`
                  : '#ef4444',
            }}
          />
        </div>
      </div>

      {/* Pause Menu Modal */}
      {paused && (
        <div className="pointer-events-auto fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="cartoon-panel animate-cartoon-pop my-auto w-full max-w-sm max-h-[92dvh] overflow-y-auto custom-scroll rounded-3xl p-5 sm:p-6 [@media(max-height:520px)]:p-4 text-center">
            <h2 className="font-display text-2xl [@media(max-height:520px)]:text-lg font-bold text-[#FFFDF7] comic-stroke-sm mb-1">
              Paused
            </h2>
            <p className="text-xs text-slate-300 font-bold mb-5 [@media(max-height:520px)]:mb-3 font-mono-num">
              Time: {formatTime(hud?.matchTime)} · Kills: {hud?.kills ?? 0}
            </p>
            <div className="flex flex-col gap-2.5 [@media(max-height:520px)]:gap-2">
              <button
                onClick={onTogglePause}
                className="cartoon-btn w-full h-11 [@media(max-height:520px)]:h-9 rounded-2xl bg-gradient-to-b from-[#FF8E2B] to-[#EA580C] text-[#FFFDF7] font-display font-bold text-base flex items-center justify-center gap-2 cursor-pointer comic-stroke-sm"
              >
                <Play className="w-4 h-4 fill-current" />
                Resume Game
              </button>
              <button
                onClick={() => {
                  onTogglePause?.();
                  onOpenRoomModal?.();
                }}
                className="cartoon-btn-sm w-full h-11 [@media(max-height:520px)]:h-9 rounded-2xl bg-[#273859] hover:bg-[#324770] text-[#FFFDF7] font-display font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <UserPlus className="w-4 h-4 text-[#34D399]" />
                {hud?.roomCode ? `Room Code: ${hud.roomCode}` : 'Room & Invite'}
              </button>
              <button
                onClick={onToggleMute}
                className="cartoon-btn-sm w-full h-11 [@media(max-height:520px)]:h-9 rounded-2xl bg-[#253352] hover:bg-[#31446D] text-[#FFFDF7] font-display font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-[#FF8A1E]" />}
                {muted ? 'Unmute Audio' : 'Mute Audio'}
              </button>
              <button
                onClick={onLeaveMatch}
                className="cartoon-btn-sm w-full h-11 [@media(max-height:520px)]:h-9 rounded-2xl bg-[#4A1C28] hover:bg-[#612334] text-rose-200 font-display font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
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
