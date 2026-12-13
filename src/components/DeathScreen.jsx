import { useEffect, useState } from 'react';
import { Clock, Crown, LogOut, Play, Shield, Skull, Swords, Trophy, Tv } from 'lucide-react';
import { GoldCoinIcon } from './CoinUI.jsx';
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
    <div className="fixed inset-0 z-50 bg-[#090D16]/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div
        className={`cartoon-panel animate-cartoon-pop my-auto w-full max-w-md max-h-[94dvh] overflow-y-auto custom-scroll rounded-3xl p-5 sm:p-7 [@media(max-height:520px)]:p-4 text-center relative ${
          isVictory
            ? '!border-[#FFD426]'
            : isMatchEnd
            ? '!border-[#38BDF8]'
            : '!border-[#FB7185]'
        }`}
      >
        {/* Title Badge */}
        {isMatchEnd ? (
          <div
            className={`cartoon-btn-sm relative inline-flex items-center gap-2 px-4 py-1.5 rounded-full font-display font-bold text-xs uppercase tracking-wider mb-4 ${
              isVictory
                ? 'bg-[#FFD426] text-[#2E1900]'
                : 'bg-[#38BDF8] text-[#082032]'
            }`}
          >
            <Crown className={`w-4 h-4 ${isVictory ? 'animate-bounce' : ''}`} />
            <span>{isVictory ? '#1 Victory · Only One Winner' : 'Match Ended · 1 Winner'}</span>
          </div>
        ) : (
          <div className="cartoon-btn-sm relative inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[#EF4444] text-[#FFFDF7] font-display font-bold text-xs uppercase tracking-wider mb-4 comic-stroke-sm">
            <Skull className="w-4 h-4 animate-pulse" />
            <span>{respawnLocked ? 'Eliminated · Final 30s' : 'Combat Defeated'}</span>
          </div>
        )}

        {/* Spotlight Card */}
        <div className="cartoon-card rounded-3xl p-4 mb-4 text-center">
          <div
            className={`text-[11px] font-extrabold uppercase tracking-wider mb-2.5 flex items-center justify-center gap-1.5 ${
              isVictory ? 'text-[#FFD426]' : isMatchEnd ? 'text-[#38BDF8]' : 'text-rose-300'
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
                className="w-16 h-16 rounded-2xl object-cover border-[3px] border-[#101521] shadow-[0_3px_0_#0A0E17]"
              />
            ) : (
              <div className="w-16 h-16 rounded-2xl bg-[#141C2E] border-[3px] border-[#101521] flex items-center justify-center shadow-[0_3px_0_#0A0E17]">
                <Shield className="w-7 h-7 text-rose-400" />
              </div>
            )}
            <div className="text-left">
              <div className="font-display font-bold text-xl text-[#FFFDF7] tracking-wide comic-stroke-sm">
                {isMatchEnd ? deathData.winnerName || 'Blade Champion' : deathData.killerName}
              </div>
              <div className={`text-xs font-extrabold ${isVictory ? 'text-[#FFD426]' : isMatchEnd ? 'text-sky-300' : 'text-rose-300'}`}>
                {isMatchEnd ? 'Last Warrior Standing' : 'Blademaster Rival'}
              </div>
            </div>
          </div>

          <div className="cartoon-well rounded-2xl px-4 py-3">
            <p className="font-display text-sm sm:text-base font-bold text-[#FFD426] italic comic-stroke-sm">
              "{deathData.deathMessage || (isVictory ? 'Undisputed Arena Champion!' : 'Too slow!')}"
            </p>
          </div>
        </div>

        {isNewRecord && (
          <div className="cartoon-btn-sm mb-4 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-2xl bg-[#FFD426] text-[#2E1900] text-xs font-extrabold animate-bounce">
            <Trophy className="w-4 h-4" />
            <span>New Personal Best Record!</span>
          </div>
        )}

        {/* Stats Grid */}
        <div className="grid grid-cols-2 gap-3 mb-5">
          <div className="cartoon-card rounded-2xl p-3.5 text-center">
            <div className="text-[11px] font-extrabold text-slate-300 uppercase tracking-wider mb-1 flex items-center justify-center gap-1">
              <Clock className="w-3.5 h-3.5 text-sky-300" />
              <span>Match Time</span>
            </div>
            <div className="font-display text-xl font-bold text-[#FFFDF7] tracking-wide comic-stroke-sm">
              {formatTime(deathData.survivalTime)}
            </div>
          </div>

          <div className="cartoon-card rounded-2xl p-3.5 text-center">
            <div className="text-[11px] font-extrabold text-slate-300 uppercase tracking-wider mb-1 flex items-center justify-center gap-1">
              <Trophy className="w-3.5 h-3.5 text-[#FFD426]" />
              <span>Score</span>
            </div>
            <div className="font-display text-xl font-bold text-[#FF8A1E] tracking-wide comic-stroke-sm">
              {deathData.score || 0}
            </div>
          </div>

          <div className="cartoon-card rounded-2xl p-3.5 text-center">
            <div className="text-[11px] font-extrabold text-slate-300 uppercase tracking-wider mb-1 flex items-center justify-center gap-1">
              <Skull className="w-3.5 h-3.5 text-rose-400" />
              <span>Kills</span>
            </div>
            <div className="font-display text-xl font-bold text-rose-300 tracking-wide flex items-center justify-center gap-1 comic-stroke-sm">
              {deathData.kills || 0}
            </div>
          </div>

          <div className="cartoon-card !bg-[#3D2E14] rounded-2xl p-3.5 text-center">
            <div className="text-[11px] font-extrabold text-[#FEF08A] uppercase tracking-wider mb-1 flex items-center justify-center gap-1.5">
              <GoldCoinIcon className="w-4 h-4" />
              <span>Coins Earned</span>
            </div>
            <div className="font-display text-xl font-bold text-[#FFD426] tracking-wide flex items-center justify-center gap-1 comic-stroke-sm">
              +{deathData.coins || 0}
            </div>
          </div>
        </div>

        {(hasAdblock || adNotice) && !isMatchEnd && !respawnLocked && (
          <div className="cartoon-card !bg-[#4A3012] mb-4 px-3.5 py-2.5 rounded-2xl text-xs font-bold text-amber-200">
            {hasAdblock
              ? 'Rewarded ads are unavailable while AdBlocker is enabled. Use Coins or Leave Arena.'
              : adNotice}
          </div>
        )}

        {respawnLocked && (
          <div className="cartoon-card !bg-[#4A1C28] mb-4 px-3.5 py-2.5 rounded-2xl text-xs font-extrabold text-rose-200">
            Final 30 seconds — respawn is locked so only 1 survivor wins!
          </div>
        )}

        {/* Action Buttons */}
        {isMatchEnd || respawnLocked ? (
          <div className="flex flex-col gap-3">
            {onPlayAgain && (
              <button
                onClick={onPlayAgain}
                className="cartoon-btn w-full h-13 rounded-2xl bg-gradient-to-b from-[#FF8E2B] to-[#EA580C] text-[#FFFDF7] font-display font-bold text-base flex items-center justify-center gap-2 cursor-pointer comic-stroke-sm"
              >
                <Play className="w-5 h-5 fill-current" />
                <span>Play New Match</span>
              </button>
            )}
            <button
              onClick={onLeaveArena}
              className="cartoon-btn-sm w-full h-12 rounded-2xl bg-[#253352] hover:bg-[#31446D] text-slate-200 hover:text-white font-display font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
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
              className="cartoon-btn w-full h-14 rounded-2xl bg-gradient-to-b from-[#FFD426] to-[#F59E0B] disabled:opacity-40 disabled:cursor-not-allowed text-[#2E1900] font-display font-bold text-base flex items-center justify-center gap-2.5 cursor-pointer"
            >
              <GoldCoinIcon className="w-7 h-7" />
              <div className="flex flex-col text-left">
                <span className="leading-tight">Instant Respawn</span>
                <span className="text-[11px] font-extrabold font-mono-num">
                  {respawnCoinCost} Coins · Balance {coins.toLocaleString()}
                </span>
              </div>
            </button>

            {/* Secondary Buttons Row */}
            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={onRespawnWithAd}
                disabled={adDisabled}
                className="cartoon-btn-sm w-full h-12 rounded-2xl bg-gradient-to-b from-[#38BDF8] to-[#0284C7] disabled:opacity-40 disabled:cursor-not-allowed text-[#FFFDF7] font-display font-bold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                {adCooldownSec > 0 ? <Clock className="w-4 h-4 shrink-0" /> : <Tv className="w-4 h-4 shrink-0" />}
                <span>{adCooldownSec > 0 ? `Ad Ready (${adCooldownSec}s)` : 'Watch Ad Respawn'}</span>
              </button>

              <button
                onClick={onLeaveArena}
                className="cartoon-btn-sm w-full h-12 rounded-2xl bg-[#253352] hover:bg-[#31446D] text-slate-200 hover:text-white font-display font-bold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer"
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
