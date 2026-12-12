import { useEffect, useState } from 'react';
import { Clock, Coins, Crown, LogOut, Play, Shield, Skull, Swords, Trophy, Tv } from 'lucide-react';
import { CHARACTERS } from '../data/gameConfig.js';

function formatTime(sec) {
  const m = Math.floor((sec || 0) / 60);
  const s = Math.floor((sec || 0) % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function DeathScreen({
  deathData,
  bestScore,
  coins = 0,
  respawnCoinCost = 40,
  adCooldownUntil = 0,
  hasAdblock = false,
  adNotice = '',
  onRespawnWithAd,
  onRespawnWithCoins,
  onPlayAgain,
  onLeaveArena,
}) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    setNowMs(Date.now());
    if (!adCooldownUntil || adCooldownUntil <= Date.now()) return undefined;
    const id = setInterval(() => setNowMs(Date.now()), 500);
    return () => clearInterval(id);
  }, [adCooldownUntil]);

  if (!deathData) return null;

  const isMatchEnd = Boolean(deathData.isMatchEnd);
  const isVictory = Boolean(deathData.isVictory);
  const respawnLocked = !isMatchEnd && deathData.canRespawn === false;

  const featuredCharId = isMatchEnd ? deathData.winnerCharacterId : deathData.killerCharacterId;
  const featuredChar = CHARACTERS.find((c) => c.id === featuredCharId) || CHARACTERS[0];
  const isNewRecord = (deathData.score || 0) > (bestScore || 0);
  const canCoinRespawn = coins >= respawnCoinCost;
  const adCooldownSec = Math.max(0, Math.ceil((adCooldownUntil - nowMs) / 1000));
  const adDisabled = hasAdblock || adCooldownSec > 0;

  return (
    <div className="fixed inset-0 z-50 bg-[#070A10]/90 backdrop-blur-xl flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-fadeIn">
      <div
        className={`my-auto w-full max-w-md max-h-[94dvh] overflow-y-auto custom-scroll bg-gradient-to-b from-[#131C2E] to-[#0D1320] border rounded-3xl p-5 sm:p-7 [@media(max-height:520px)]:p-4 text-center relative ${
          isVictory
            ? 'border-amber-400/60 shadow-[0_0_55px_rgba(251,191,36,0.28)]'
            : isMatchEnd
            ? 'border-sky-400/50 shadow-[0_0_50px_rgba(56,189,248,0.2)]'
            : 'border-rose-500/40 shadow-[0_0_50px_rgba(239,68,68,0.2)]'
        }`}
      >
        {/* Ambient glow header */}
        <div
          className={`absolute top-0 left-1/2 -translate-x-1/2 w-48 h-20 blur-3xl pointer-events-none rounded-full ${
            isVictory ? 'bg-amber-400/25' : isMatchEnd ? 'bg-sky-400/20' : 'bg-rose-500/20'
          }`}
        />

        {/* Title Badge */}
        {isMatchEnd ? (
          <div
            className={`relative inline-flex items-center gap-2 px-4 py-1.5 rounded-full font-display font-bold text-xs uppercase tracking-wider mb-4 shadow-lg ${
              isVictory
                ? 'bg-amber-500/20 border border-amber-400/60 text-amber-300'
                : 'bg-sky-500/15 border border-sky-400/45 text-sky-300'
            }`}
          >
            <Crown className={`w-4 h-4 ${isVictory ? 'text-amber-400 animate-bounce' : 'text-sky-400'}`} />
            <span>{isVictory ? '#1 Victory · Only One Winner' : 'Match Ended · 1 Winner'}</span>
          </div>
        ) : (
          <div className="relative inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-rose-500/15 border border-rose-500/40 text-rose-300 font-display font-bold text-xs uppercase tracking-wider mb-4 shadow-lg">
            <Skull className="w-4 h-4 animate-pulse text-rose-400" />
            <span>{respawnLocked ? 'Eliminated · Final 30s' : 'Combat Defeated'}</span>
          </div>
        )}

        {/* Spotlight Card */}
        <div
          className={`relative bg-[#182236]/90 border rounded-2xl p-4 mb-4 text-center shadow-inner ${
            isVictory ? 'border-amber-400/45' : isMatchEnd ? 'border-sky-400/35' : 'border-rose-500/30'
          }`}
        >
          <div
            className={`text-[11px] font-semibold uppercase tracking-wider mb-2.5 flex items-center justify-center gap-1.5 ${
              isVictory ? 'text-amber-300' : isMatchEnd ? 'text-sky-300' : 'text-rose-400/90'
            }`}
          >
            {isMatchEnd ? <Trophy className="w-3.5 h-3.5" /> : <Swords className="w-3.5 h-3.5" />}
            <span>
              {isVictory
                ? 'You Survived All Rivals!'
                : isMatchEnd
                ? `Champion: ${deathData.winnerName || 'Blade Champion'}`
                : `Slain By ${deathData.killerName}`}
            </span>
          </div>

          <div className="flex items-center justify-center gap-3.5 mb-3.5">
            {featuredChar.portrait ? (
              <img
                src={featuredChar.portrait}
                alt={featuredChar.name}
                referrerPolicy="no-referrer"
                className={`w-16 h-16 rounded-2xl object-cover border-2 shadow-md ${
                  isVictory ? 'border-amber-400 shadow-amber-400/30' : isMatchEnd ? 'border-sky-400/70 shadow-sky-400/20' : 'border-rose-500/50 shadow-rose-500/20'
                }`}
              />
            ) : (
              <div className="w-16 h-16 rounded-2xl bg-slate-800 border-2 border-rose-500/50 flex items-center justify-center shadow-md">
                <Shield className="w-7 h-7 text-rose-400" />
              </div>
            )}
            <div className="text-left">
              <div className="font-display font-bold text-lg text-white tracking-wide">
                {isMatchEnd ? deathData.winnerName || 'Blade Champion' : deathData.killerName}
              </div>
              <div className={`text-xs font-medium ${isVictory ? 'text-amber-300' : isMatchEnd ? 'text-sky-300/90' : 'text-rose-300/80'}`}>
                {isMatchEnd ? 'Last Warrior Standing' : 'Blademaster Rival'}
              </div>
            </div>
          </div>

          <div className="bg-[#0B0F17]/90 border border-slate-700/60 rounded-xl px-4 py-3 shadow-sm">
            <p className="font-display text-sm sm:text-base font-bold text-amber-300 italic">
              "{deathData.deathMessage || (isVictory ? 'Undisputed Arena Champion!' : 'Better luck next time!')}"
            </p>
          </div>
        </div>

        {isNewRecord && (
          <div className="mb-4 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-amber-500/20 border border-amber-500/50 text-xs font-bold text-amber-300 shadow-lg animate-bounce">
            <Trophy className="w-4 h-4 text-amber-400" />
            <span>New Personal Best Record!</span>
          </div>
        )}

        {/* Stats Grid */}
        <div className="grid grid-cols-2 gap-3 mb-5">
          <div className="bg-[#162033] border border-slate-800/80 rounded-2xl p-3.5 text-center shadow-sm">
            <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1 flex items-center justify-center gap-1">
              <Clock className="w-3.5 h-3.5 text-cyan-400" />
              <span>Match Time</span>
            </div>
            <div className="font-mono-num text-xl font-bold text-white tracking-wide">{formatTime(deathData.survivalTime)}</div>
          </div>

          <div className="bg-[#162033] border border-slate-800/80 rounded-2xl p-3.5 text-center shadow-sm">
            <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1 flex items-center justify-center gap-1">
              <Trophy className="w-3.5 h-3.5 text-amber-400" />
              <span>Score</span>
            </div>
            <div className="font-mono-num text-xl font-bold text-orange-400 tracking-wide">{deathData.score || 0}</div>
          </div>

          <div className="bg-[#162033] border border-slate-800/80 rounded-2xl p-3.5 text-center shadow-sm">
            <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1 flex items-center justify-center gap-1">
              <Skull className="w-3.5 h-3.5 text-rose-400" />
              <span>Kills</span>
            </div>
            <div className="font-mono-num text-xl font-bold text-rose-400 tracking-wide flex items-center justify-center gap-1">
              {deathData.kills || 0}
            </div>
          </div>

          <div className="bg-[#162033] border border-slate-800/80 rounded-2xl p-3.5 text-center shadow-sm">
            <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1 flex items-center justify-center gap-1">
              <Coins className="w-3.5 h-3.5 text-amber-400" />
              <span>Coins Earned</span>
            </div>
            <div className="font-mono-num text-xl font-bold text-amber-400 tracking-wide flex items-center justify-center gap-1">
              +{deathData.coins || 0}
            </div>
          </div>
        </div>

        {(hasAdblock || adNotice) && !isMatchEnd && !respawnLocked && (
          <div className="mb-4 px-3.5 py-2.5 rounded-2xl bg-amber-500/12 border border-amber-500/40 text-xs text-amber-200">
            {hasAdblock
              ? 'Rewarded ads are unavailable while AdBlocker is enabled. Use Coins or Leave Arena.'
              : adNotice}
          </div>
        )}

        {respawnLocked && (
          <div className="mb-4 px-3.5 py-2.5 rounded-2xl bg-rose-500/15 border border-rose-500/45 text-xs font-semibold text-rose-200">
            Final 30 seconds — respawn is locked so only 1 survivor wins!
          </div>
        )}

        {/* Action Buttons */}
        {isMatchEnd || respawnLocked ? (
          <div className="flex flex-col gap-3">
            {onPlayAgain && (
              <button
                onClick={onPlayAgain}
                className="w-full h-13 rounded-2xl bg-gradient-to-r from-orange-500 to-red-600 hover:brightness-110 border border-orange-400/50 text-white font-display font-bold text-sm sm:text-base flex items-center justify-center gap-2 shadow-xl shadow-orange-500/25 active:scale-[0.98] transition-all cursor-pointer"
              >
                <Play className="w-5 h-5 fill-current" />
                <span>Play New Match</span>
              </button>
            )}
            <button
              onClick={onLeaveArena}
              className="w-full h-12 rounded-2xl bg-[#1B2230] hover:bg-[#242E42] border border-slate-700/80 text-slate-300 hover:text-white font-display font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md active:scale-[0.98] transition-all cursor-pointer"
            >
              <LogOut className="w-4 h-4 shrink-0 text-rose-400" />
              <span>Leave Arena</span>
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {/* Primary Coin Respawn Button */}
            <button
              onClick={onRespawnWithCoins}
              disabled={!canCoinRespawn}
              className="w-full h-14 rounded-2xl bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 hover:brightness-110 disabled:opacity-40 disabled:cursor-not-allowed border border-amber-400/50 text-white font-display font-bold text-sm sm:text-base flex items-center justify-center gap-2.5 shadow-xl shadow-orange-500/25 active:scale-[0.98] transition-all cursor-pointer"
            >
              <Coins className="w-5 h-5 shrink-0 text-amber-100 animate-pulse" />
              <div className="flex flex-col text-left">
                <span>Instant Respawn</span>
                <span className="text-[11px] font-medium text-amber-100/80">
                  Cost: {respawnCoinCost} Coins (You have {coins})
                </span>
              </div>
            </button>

            {/* Secondary Buttons Row */}
            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={onRespawnWithAd}
                disabled={adDisabled}
                className="w-full h-12 rounded-2xl bg-[#1D283D] hover:bg-[#25334D] disabled:opacity-40 disabled:cursor-not-allowed border border-slate-700/80 text-white font-display font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md active:scale-[0.98] transition-all cursor-pointer"
              >
                {adCooldownSec > 0 ? <Clock className="w-4 h-4 shrink-0 text-amber-400" /> : <Tv className="w-4 h-4 shrink-0 text-cyan-400" />}
                <span>{adCooldownSec > 0 ? `Ad Ready (${adCooldownSec}s)` : 'Watch Ad Respawn'}</span>
              </button>

              <button
                onClick={onLeaveArena}
                className="w-full h-12 rounded-2xl bg-[#1B2230] hover:bg-[#242E42] border border-slate-700/80 text-slate-300 hover:text-white font-display font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md active:scale-[0.98] transition-all cursor-pointer"
              >
                <LogOut className="w-4 h-4 shrink-0 text-rose-400" />
                <span>Leave Arena</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
