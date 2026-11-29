import { Coins, Pause, Play, Skull, Swords, Volume2, VolumeX, LogOut, Sparkles } from 'lucide-react';

function formatTime(sec) {
  const m = Math.floor((sec || 0) / 60);
  const s = Math.floor((sec || 0) % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function InGameHUD({
  hud,
  banner,
  paused,
  muted,
  onTogglePause,
  onToggleMute,
  onLeaveMatch,
}) {
  const hpPct = Math.max(0, Math.min(100, ((hud?.hp || 0) / Math.max(1, hud?.maxHp || 1)) * 100));
  const xpPct = Math.max(0, Math.min(100, ((hud?.xp || 0) / Math.max(1, hud?.xpToNext || 1)) * 100));

  return (
    <div className="pointer-events-none fixed inset-0 z-30 flex flex-col justify-between p-2.5 sm:p-4">
      {/* Top HUD Bar - Important info only */}
      <div className="grid grid-cols-2 sm:flex sm:items-start sm:justify-between gap-2 w-full">
        {/* Top-left: Health Bar & Level */}
        <div className="w-full max-w-[180px] sm:w-56 sm:max-w-none bg-[#0B0F17]/85 backdrop-blur-md border border-slate-700/60 rounded-xl p-2 shadow-lg text-center">
          <div className="flex items-center justify-between text-[11px] sm:text-xs mb-1 gap-1">
            <span className="font-semibold text-slate-200 flex items-center gap-1">
              <span className="text-rose-400 font-bold">HP</span>
              <span className="font-mono-num text-slate-100">{hud?.hp ?? 120}/{hud?.maxHp ?? 120}</span>
            </span>
            <span className="font-mono-num text-[11px] font-bold text-sky-400">LV.{hud?.level ?? 1}</span>
          </div>
          <div className="h-2 w-full bg-slate-800 rounded-full overflow-hidden mb-1.5">
            <div
              className="h-full bg-gradient-to-r from-rose-600 to-emerald-500 transition-[width] duration-150"
              style={{ width: `${hpPct}%` }}
            />
          </div>
          <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-sky-400 transition-[width] duration-150"
              style={{ width: `${xpPct}%` }}
            />
          </div>
        </div>

        {/* Top-right: Kills, Coins & Audio/Pause */}
        <div className="flex items-center justify-end gap-1.5 sm:gap-2 pointer-events-auto sm:order-3">
          <div className="hidden md:flex items-center gap-3 bg-[#0B0F17]/85 backdrop-blur-md border border-slate-700/60 rounded-xl px-3 py-1.5 text-xs font-semibold">
            <span className="flex items-center gap-1 text-rose-300 font-mono-num">
              <Skull className="w-3.5 h-3.5 text-rose-400" />
              {hud?.kills ?? 0}
            </span>
            <span className="flex items-center gap-1 text-amber-300 font-mono-num">
              <Coins className="w-3.5 h-3.5 text-amber-400" />
              {hud?.coins ?? 0}
            </span>
          </div>
          <button
            onClick={onToggleMute}
            aria-label="Toggle Sound"
            className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#0B0F17]/85 border border-slate-700/60 flex items-center justify-center text-slate-200 hover:border-orange-500/60 transition-colors cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            onClick={onTogglePause}
            aria-label="Pause Game"
            className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#0B0F17]/85 border border-slate-700/60 flex items-center justify-center text-slate-200 hover:border-orange-500/60 transition-colors cursor-pointer"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>

        {/* Top-center: Time, Wave & Swords (+ Boss HP if active) */}
        <div className="col-span-2 sm:col-span-1 sm:order-2 flex flex-col items-center gap-1.5 text-center">
          <div className="bg-[#0B0F17]/85 backdrop-blur-md border border-slate-700/60 rounded-xl px-3 sm:px-4 py-1.5 flex items-center justify-center gap-2.5 sm:gap-3 shadow-lg">
            <span className="font-mono-num text-xs sm:text-base font-bold text-white">
              {formatTime(hud?.matchTime)}
            </span>
            <span className="text-slate-600">·</span>
            <span className="text-[11px] sm:text-xs font-semibold text-orange-400 whitespace-nowrap">
              Wave {hud?.wave ?? 1}
            </span>
            <span className="text-slate-600">·</span>
            <span className="flex items-center gap-1 font-mono-num text-xs sm:text-sm font-bold text-amber-300 whitespace-nowrap">
              <Swords className="w-3.5 h-3.5 text-orange-400" />
              {hud?.swordCount ?? 2}
            </span>
          </div>

          {hud?.boss && (
            <div className="w-56 sm:w-72 bg-[#1A0B0E]/90 border border-rose-500/60 rounded-xl px-3 py-1.5 shadow-lg text-center">
              <div className="flex items-center justify-between text-[11px] font-bold text-rose-300 mb-1">
                <span className="truncate">{hud.boss.name}</span>
                <span className="font-mono-num">{hud.boss.hp}</span>
              </div>
              <div className="h-2 w-full bg-slate-900 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-red-600 to-orange-500 transition-[width] duration-150"
                  style={{ width: `${Math.max(0, Math.min(100, (hud.boss.hp / Math.max(1, hud.boss.maxHp)) * 100))}%` }}
                />
              </div>
            </div>
          )}

          {banner && (
            <div className="bg-gradient-to-r from-orange-600/95 to-rose-600/95 text-white px-4 py-1.5 rounded-xl font-display font-bold text-xs sm:text-sm shadow-xl border border-amber-300/40 flex items-center justify-center gap-1.5 text-center">
              <Sparkles className="w-3.5 h-3.5 text-amber-200 shrink-0" />
              <span>{banner}</span>
            </div>
          )}
        </div>
      </div>

      {/* Mobile Compact Kills & Coins */}
      <div className="md:hidden flex justify-end">
        <div className="flex items-center justify-center gap-2.5 bg-[#0B0F17]/85 border border-slate-700/60 rounded-lg px-2.5 py-1 text-xs font-mono-num">
          <span className="text-rose-400">{hud?.kills ?? 0} K</span>
          <span className="text-amber-400">{hud?.coins ?? 0} C</span>
        </div>
      </div>

      {/* Pause Overlay */}
      {paused && (
        <div className="pointer-events-auto fixed inset-0 z-40 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#111826] border border-slate-700 rounded-2xl p-6 shadow-2xl text-center">
            <h2 className="font-display text-2xl font-bold text-white mb-1">Game Paused</h2>
            <p className="text-xs text-slate-400 mb-5">
              Time {formatTime(hud?.matchTime)} · Wave {hud?.wave ?? 1} · {hud?.kills ?? 0} Kills
            </p>
            <div className="flex flex-col gap-2.5">
              <button
                onClick={onTogglePause}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-orange-500 to-red-600 text-white font-semibold flex items-center justify-center gap-2 hover:brightness-110 transition cursor-pointer"
              >
                <Play className="w-4 h-4" />
                Resume Battle
              </button>
              <button
                onClick={onToggleMute}
                className="w-full py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-slate-200 font-medium flex items-center justify-center gap-2 hover:bg-slate-750 transition cursor-pointer"
              >
                {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
                {muted ? 'Unmute Audio' : 'Mute Audio'}
              </button>
              <button
                onClick={onLeaveMatch}
                className="w-full py-2.5 rounded-xl bg-slate-900 border border-rose-500/40 text-rose-300 font-medium flex items-center justify-center gap-2 hover:bg-rose-950/40 transition cursor-pointer"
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
