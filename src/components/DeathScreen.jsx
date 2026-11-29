import { Coins, Home, RotateCcw, Shield, Skull, Swords, Trophy } from 'lucide-react';
import { CHARACTERS, getGratitudeTitle } from '../data/gameConfig.js';

function formatTime(sec) {
  const m = Math.floor((sec || 0) / 60);
  const s = Math.floor((sec || 0) % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function DeathScreen({
  deathData,
  bestScore,
  isMultiplayer,
  onRespawnOrRetry,
  onReturnToRoom,
  onHome,
}) {
  if (!deathData) return null;

  const killerChar = CHARACTERS.find((c) => c.id === deathData.killerCharacterId) || CHARACTERS[0];
  const isNewRecord = (deathData.score || 0) > (bestScore || 0);
  const gratitude = getGratitudeTitle(deathData.score || 0, deathData.bossKills || 0);

  return (
    <div className="fixed inset-0 z-50 bg-[#070A10]/88 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-md bg-[#111826] border border-rose-500/40 rounded-2xl p-6 shadow-2xl">
        {/* Killer Spotlight & Custom Death Message */}
        <div className="bg-[#182032] border border-rose-500/30 rounded-xl p-4 mb-5 text-center">
          <div className="text-xs font-semibold uppercase tracking-wider text-rose-400 mb-2 flex items-center justify-center gap-1.5">
            <Swords className="w-3.5 h-3.5" />
            <span>Killed By {deathData.killerName}</span>
          </div>

          <div className="flex items-center justify-center gap-3 mb-3">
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
            <div className="text-left">
              <div className="font-display font-bold text-lg text-white">{deathData.killerName}</div>
              <div className="text-xs text-slate-400">{killerChar.name}</div>
            </div>
          </div>

          <div className="bg-[#0B0F17] border border-slate-700/70 rounded-lg px-3.5 py-2.5">
            <p className="font-display text-base sm:text-lg font-bold text-amber-300">
              "{deathData.deathMessage || 'Better luck next time!'}"
            </p>
          </div>
        </div>

        {/* Performance & Gratitude */}
        <div className="text-center mb-4">
          <div className="text-xs text-slate-400 mb-0.5">{gratitude}</div>
          {isNewRecord && (
            <div className="inline-flex items-center gap-1 text-xs font-bold text-amber-400">
              <Trophy className="w-3.5 h-3.5" />
              <span>New Personal Record</span>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2.5 mb-5">
          <div className="bg-[#161F30] border border-slate-800 rounded-xl p-3">
            <div className="text-[11px] text-slate-400">Survival Time</div>
            <div className="font-mono-num text-lg font-bold text-white">{formatTime(deathData.survivalTime)}</div>
          </div>
          <div className="bg-[#161F30] border border-slate-800 rounded-xl p-3">
            <div className="text-[11px] text-slate-400">Score</div>
            <div className="font-mono-num text-lg font-bold text-orange-400">{deathData.score || 0}</div>
          </div>
          <div className="bg-[#161F30] border border-slate-800 rounded-xl p-3">
            <div className="text-[11px] text-slate-400">Kills</div>
            <div className="font-mono-num text-lg font-bold text-rose-400 flex items-center gap-1.5">
              <Skull className="w-4 h-4" />
              {deathData.kills || 0}
            </div>
          </div>
          <div className="bg-[#161F30] border border-slate-800 rounded-xl p-3">
            <div className="text-[11px] text-slate-400">Coins Earned</div>
            <div className="font-mono-num text-lg font-bold text-amber-400 flex items-center gap-1.5">
              <Coins className="w-4 h-4" />
              +{deathData.coins || 0}
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="flex flex-col gap-2.5">
          <button
            onClick={onRespawnOrRetry}
            className="w-full py-3 rounded-xl bg-gradient-to-r from-orange-500 to-red-600 text-white font-semibold flex items-center justify-center gap-2 hover:brightness-110 transition cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            {isMultiplayer && deathData.canRespawn ? 'Quick Respawn' : 'Play Again'}
          </button>

          {isMultiplayer && onReturnToRoom && (
            <button
              onClick={onReturnToRoom}
              className="w-full py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-slate-200 font-medium hover:bg-slate-750 transition cursor-pointer"
            >
              Return to Room
            </button>
          )}

          <button
            onClick={onHome}
            className="w-full py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 font-medium flex items-center justify-center gap-2 hover:bg-slate-800 transition cursor-pointer"
          >
            <Home className="w-4 h-4" />
            Main Menu
          </button>
        </div>
      </div>
    </div>
  );
}
