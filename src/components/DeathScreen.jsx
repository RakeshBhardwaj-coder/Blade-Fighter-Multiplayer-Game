import { useEffect, useState } from 'react';
import { Clock, Coins, LogOut, Shield, Skull, Swords, Trophy, Tv } from 'lucide-react';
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

  const killerChar = CHARACTERS.find((c) => c.id === deathData.killerCharacterId) || CHARACTERS[0];
  const isNewRecord = (deathData.score || 0) > (bestScore || 0);
  const canCoinRespawn = coins >= respawnCoinCost;
  const adCooldownSec = Math.max(0, Math.ceil((adCooldownUntil - nowMs) / 1000));
  const adDisabled = hasAdblock || adCooldownSec > 0;

  return (
    <div className="fixed inset-0 z-50 bg-[#070A10]/88 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-md bg-[#111826] border border-rose-500/40 rounded-2xl p-5 sm:p-6 shadow-2xl text-center">
        {/* Killer Spotlight & Custom Death Message */}
        <div className="bg-[#182032] border border-rose-500/30 rounded-xl p-4 mb-4 text-center">
          <div className="text-xs font-semibold uppercase tracking-wider text-rose-400 mb-2 flex items-center justify-center gap-1.5">
            <Swords className="w-3.5 h-3.5" />
            <span>Defeated By {deathData.killerName}</span>
          </div>

          <div className="flex flex-col items-center justify-center gap-2 mb-3">
            {killerChar.portrait ? (
              <img
                src={killerChar.portrait}
                alt={killerChar.name}
                referrerPolicy="no-referrer"
                className="w-16 h-16 rounded-xl object-cover border border-rose-400/50"
              />
            ) : (
              <div className="w-16 h-16 rounded-xl bg-slate-800 border border-rose-400/50 flex items-center justify-center">
                <Shield className="w-7 h-7 text-rose-400" />
              </div>
            )}
            <div className="text-center">
              <div className="font-display font-bold text-lg text-white">{deathData.killerName}</div>
            </div>
          </div>

          <div className="bg-[#0B0F17] border border-slate-700/70 rounded-lg px-3.5 py-2.5">
            <p className="font-display text-base sm:text-lg font-bold text-amber-300">
              "{deathData.deathMessage || 'Better luck next time!'}"
            </p>
          </div>
        </div>

        {isNewRecord && (
          <div className="mb-3 inline-flex items-center gap-1 text-xs font-bold text-amber-400">
            <Trophy className="w-3.5 h-3.5" />
            <span>New Personal Record</span>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2.5 mb-4">
          <div className="bg-[#161F30] border border-slate-800 rounded-xl p-3 text-center">
            <div className="text-[11px] text-slate-400">Survival Time</div>
            <div className="font-mono-num text-lg font-bold text-white">{formatTime(deathData.survivalTime)}</div>
          </div>
          <div className="bg-[#161F30] border border-slate-800 rounded-xl p-3 text-center">
            <div className="text-[11px] text-slate-400">Score</div>
            <div className="font-mono-num text-lg font-bold text-orange-400">{deathData.score || 0}</div>
          </div>
          <div className="bg-[#161F30] border border-slate-800 rounded-xl p-3 text-center">
            <div className="text-[11px] text-slate-400">Kills</div>
            <div className="font-mono-num text-lg font-bold text-rose-400 flex items-center justify-center gap-1.5">
              <Skull className="w-4 h-4" />
              {deathData.kills || 0}
            </div>
          </div>
          <div className="bg-[#161F30] border border-slate-800 rounded-xl p-3 text-center">
            <div className="text-[11px] text-slate-400">Coins Earned</div>
            <div className="font-mono-num text-lg font-bold text-amber-400 flex items-center justify-center gap-1.5">
              <Coins className="w-4 h-4" />
              +{deathData.coins || 0}
            </div>
          </div>
        </div>

        {(hasAdblock || adNotice) && (
          <div className="mb-3 px-3 py-2 rounded-xl bg-amber-500/12 border border-amber-500/40 text-xs text-amber-200">
            {hasAdblock
              ? 'Rewarded ads are unavailable while AdBlocker is enabled. Use Coins or Leave Arena.'
              : adNotice}
          </div>
        )}

        {/* Balanced Options: Equal sizing/weight for Leave Arena & Rewarded Ad + Coin Alternative */}
        <div className="flex flex-col gap-2.5">
          <div className="grid grid-cols-2 gap-2.5">
            <button
              onClick={onRespawnWithAd}
              disabled={adDisabled}
              className="w-full py-3 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed border border-slate-600 text-white font-display font-semibold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition cursor-pointer"
            >
              {adCooldownSec > 0 ? <Clock className="w-4 h-4 shrink-0" /> : <Tv className="w-4 h-4 shrink-0" />}
              <span>{adCooldownSec > 0 ? `Ad Ready in ${adCooldownSec}s` : 'Watch Ad Respawn'}</span>
            </button>

            <button
              onClick={onLeaveArena}
              className="w-full py-3 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-display font-semibold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition cursor-pointer"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              <span>Leave Arena</span>
            </button>
          </div>

          <button
            onClick={onRespawnWithCoins}
            disabled={!canCoinRespawn}
            className="w-full py-2.5 px-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 disabled:opacity-40 disabled:cursor-not-allowed border border-amber-500/40 text-amber-300 font-display font-semibold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition cursor-pointer"
          >
            <Coins className="w-4 h-4 shrink-0" />
            <span>Respawn with {respawnCoinCost} Coins (You have {coins})</span>
          </button>
        </div>
      </div>
    </div>
  );
}
