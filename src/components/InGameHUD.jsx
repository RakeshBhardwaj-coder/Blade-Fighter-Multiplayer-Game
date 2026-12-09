import { Coins, Crown, Pause, Play, Skull, Swords, Volume2, VolumeX, LogOut, Sparkles, UserPlus, Users, Zap } from 'lucide-react';

function formatTime(sec) {
  const m = Math.floor((sec || 0) / 60);
  const s = Math.floor((sec || 0) % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function InGameHUD({
  hud,
  killFeed,
  killConfirm,
  banner,
  paused,
  muted,
  canInvite,
  onCopyInvite,
  onBoostChange,
  onTogglePause,
  onToggleMute,
  onLeaveMatch,
}) {
  const xpPct = Math.max(0, Math.min(100, ((hud?.xp || 0) / Math.max(1, hud?.xpToNext || 1)) * 100));
  const swordCount = Math.max(0, hud?.swordCount ?? 2);
  const lowBlades = swordCount <= 1;
  const nitro = Math.max(0, Math.min(100, hud?.nitro ?? 100));
  const boosting = Boolean(hud?.boosting);

  return (
    <div className="pointer-events-none fixed inset-0 z-30 flex flex-col justify-between p-2 sm:p-4">
      {/* Top HUD Bar */}
      <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-1.5 sm:gap-3">
        {/* Top-left: Sword Life + Level/XP */}
        <div
          className={`w-28 sm:w-56 bg-[#0B0F17]/80 backdrop-blur-md border rounded-xl p-1.5 sm:p-2 shadow-lg justify-self-start ${
            lowBlades ? 'border-rose-500/80' : 'border-slate-700/60'
          }`}
        >
          <div className="flex items-center justify-between text-[10px] sm:text-xs mb-1">
            <span className={`font-semibold flex items-center gap-1 ${lowBlades ? 'text-rose-400' : 'text-amber-300'}`}>
              <Swords className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
              <span className="font-mono-num font-bold">{swordCount} {swordCount === 1 ? 'Blade' : 'Blades'}</span>
            </span>
            <span className="font-mono-num text-[10px] sm:text-[11px] font-bold text-sky-400">LV.{hud?.level ?? 1}</span>
          </div>
          <div className="h-1.5 sm:h-2 w-full bg-slate-800 rounded-full overflow-hidden mb-1">
            <div
              className="h-full bg-gradient-to-r from-sky-500 to-cyan-400 transition-[width] duration-150"
              style={{ width: `${xpPct}%` }}
            />
          </div>
          <div className="text-[9px] sm:text-[10px] text-slate-400 text-center">
            {lowBlades ? 'Danger! Collect blades!' : '0 Blades = Out'}
          </div>
        </div>

        {/* Top-center: Timer, Wave, Swords & Boss Bar (hidden briefly when top callout or kill badge shows) */}
        <div className="flex flex-col items-center gap-1 justify-self-center text-center">
          {!banner && !killConfirm && (
            <div className="bg-[#0B0F17]/85 backdrop-blur-md border border-slate-700/60 rounded-xl px-2.5 sm:px-3.5 py-1.5 sm:py-2 flex flex-col items-center gap-0.5 shadow-lg">
              <div className="flex items-center justify-center gap-1.5 sm:gap-3">
                <span className="font-mono-num text-xs sm:text-base font-bold text-white">
                  {formatTime(hud?.matchTime)}
                </span>
                <span className="text-slate-600">·</span>
                <span className="text-[11px] sm:text-xs font-semibold text-orange-400 whitespace-nowrap">
                  W{hud?.wave ?? 1}
                </span>
                <span className="text-slate-600">·</span>
                <span className="flex items-center gap-1 font-mono-num text-xs sm:text-sm font-bold text-amber-300 whitespace-nowrap">
                  <Swords className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-orange-400" />
                  {swordCount}
                </span>
              </div>
            </div>
          )}

          {hud?.boss && (
            <div className="w-36 sm:w-68 bg-[#1A0B0E]/90 border border-rose-500/60 rounded-xl px-2.5 sm:px-3 py-1 shadow-lg text-center mt-1">
              <div className="flex items-center justify-between text-[10px] sm:text-[11px] font-bold text-rose-300 mb-0.5">
                <span className="truncate">{hud.boss.name}</span>
                <span className="font-mono-num">⚔{hud.boss.swordCount}</span>
              </div>
              <div className="h-1.5 w-full bg-slate-900 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-red-600 to-orange-500 transition-[width] duration-150"
                  style={{ width: `${Math.max(0, Math.min(100, (hud.boss.swordCount / Math.max(1, hud.boss.maxSwords)) * 100))}%` }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Top-right: Kills, Coins, Invite Friends & Action Buttons */}
        <div className="flex items-center gap-1 sm:gap-2 pointer-events-auto justify-self-end">
          <div className="hidden sm:flex items-center gap-3 bg-[#0B0F17]/80 backdrop-blur-md border border-slate-700/60 rounded-xl px-3 py-1.5 text-xs font-semibold">
            <span className="flex items-center gap-1 text-rose-300 font-mono-num">
              <Skull className="w-3.5 h-3.5 text-rose-400" />
              {hud?.kills ?? 0}
            </span>
            <span className="flex items-center gap-1 text-amber-300 font-mono-num">
              <Coins className="w-3.5 h-3.5 text-amber-400" />
              {hud?.coins ?? 0}
            </span>
          </div>
          {canInvite && (
            <button
              onClick={onCopyInvite}
              aria-label="Invite Friends"
              title="Copy Friend Invite Link"
              className="h-9 sm:h-10 px-2.5 sm:px-3 rounded-xl bg-emerald-600/90 hover:bg-emerald-500 border border-emerald-400/50 flex items-center justify-center gap-1.5 text-white text-xs font-bold shadow transition cursor-pointer"
            >
              <UserPlus className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">Invite</span>
            </button>
          )}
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
      </div>

      {/* Free Fire / PUBG style Kill Confirmation Medal & Streak Banner (top edge, never blocks arena) */}
      {killConfirm && (() => {
        const tierStyles = {
          king: 'from-amber-600/95 via-orange-600/95 to-yellow-600/95 border-yellow-300 shadow-[0_10px_30px_rgba(251,191,36,0.45)]',
          boss: 'from-rose-700/95 via-orange-600/95 to-amber-600/95 border-amber-300 shadow-[0_10px_30px_rgba(249,115,22,0.45)]',
          legendary: 'from-fuchsia-700/95 via-rose-600/95 to-amber-500/95 border-amber-200 shadow-[0_10px_30px_rgba(217,70,239,0.45)]',
          epic: 'from-violet-700/95 via-fuchsia-600/95 to-rose-600/95 border-fuchsia-300 shadow-[0_10px_28px_rgba(168,85,247,0.4)]',
          rare: 'from-orange-600/95 via-amber-600/95 to-red-600/95 border-amber-300 shadow-[0_10px_26px_rgba(249,115,22,0.4)]',
          first: 'from-rose-700/95 via-red-600/95 to-orange-600/95 border-rose-300 shadow-[0_10px_26px_rgba(244,63,94,0.45)]',
          kill: 'from-slate-900/95 via-rose-950/95 to-orange-950/95 border-orange-400/80 shadow-[0_10px_24px_rgba(0,0,0,0.6)]',
        };
        const boxCls = tierStyles[killConfirm.tier] || tierStyles.kill;
        const streakPips = Math.min(5, Math.max(1, killConfirm.combo || 1));
        return (
          <div
            key={killConfirm.key}
            className={`animate-kill-pop pointer-events-none fixed top-2 sm:top-3 left-1/2 z-40 max-w-[92vw] bg-gradient-to-r ${boxCls} border rounded-xl px-3.5 sm:px-5 py-1.5 sm:py-2 flex items-center gap-2.5 sm:gap-3.5 backdrop-blur-md`}
          >
            <div className="w-7 h-7 sm:w-8 sm:h-8 rotate-45 rounded-md bg-black/45 border border-white/40 flex items-center justify-center shrink-0">
              {killConfirm.isKing ? (
                <Crown className="w-4 h-4 -rotate-45 text-yellow-300 fill-yellow-300/30" />
              ) : (
                <Skull className="w-4 h-4 -rotate-45 text-white" />
              )}
            </div>
            <div className="text-left min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-display font-black text-xs sm:text-sm tracking-wider text-white uppercase drop-shadow">
                  {killConfirm.title}
                </span>
                {killConfirm.combo >= 2 && (
                  <span className="flex items-center gap-0.5 text-yellow-200" aria-hidden="true">
                    {Array.from({ length: streakPips }).map((_, idx) => (
                      <Skull key={idx} className="w-3 h-3" />
                    ))}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5 text-[10px] sm:text-xs text-white/90 font-medium truncate">
                <span className="truncate font-semibold">{killConfirm.victimName}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num text-yellow-200 font-bold shrink-0">+{killConfirm.rewardScore}</span>
                {killConfirm.rewardCoins > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-num text-amber-200 font-bold shrink-0">+{killConfirm.rewardCoins}C</span>
                  </>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Level Up / Evolution Callout pinned at very TOP edge when no Kill Medal is active */}
      {banner && !killConfirm && (
        <div className="pointer-events-none fixed top-2 sm:top-3 left-1/2 -translate-x-1/2 z-40 max-w-[92vw] bg-gradient-to-r from-orange-600 to-rose-600 text-white px-3.5 sm:px-5 py-1 sm:py-1.5 rounded-xl font-display font-extrabold text-xs sm:text-sm tracking-wide shadow-2xl border border-amber-300/60 flex items-center justify-center gap-1.5 text-center leading-snug">
          <Sparkles className="w-3.5 h-3.5 text-amber-200 shrink-0" />
          <span>{banner}</span>
        </div>
      )}

      {/* Top-Right Stack: Live Players Count & All Player Names + Battle Royale Kill Feed */}
      <div className="fixed right-2 sm:right-4 top-13 sm:top-16 flex flex-col items-end gap-1.5 z-20">
        {Array.isArray(hud?.players) && hud.players.length > 0 && (
          <div className="w-36 sm:w-48 bg-[#0B0F17]/82 backdrop-blur-md border border-slate-700/60 rounded-xl p-1.5 sm:p-2 shadow-lg">
            <div className="flex items-center justify-between text-[10px] sm:text-[11px] font-bold text-slate-200 pb-1 mb-1 border-b border-slate-800/80">
              <span className="flex items-center gap-1 text-orange-400">
                <Users className="w-3 h-3 shrink-0" />
                <span>Players</span>
              </span>
              <span className="font-mono-num text-emerald-400">{hud.players.length} Playing</span>
            </div>
            <div className="max-h-36 sm:max-h-60 overflow-y-auto custom-scroll space-y-0.5 pr-0.5">
              {hud.players.map((pl) => (
                <div
                  key={pl.id}
                  className={`flex items-center justify-between gap-1.5 text-[10px] sm:text-[11px] leading-tight px-1 py-0.5 rounded ${
                    pl.isLocal
                      ? 'bg-amber-500/15 text-amber-300 font-bold'
                      : pl.isKing
                      ? 'bg-amber-500/10 text-amber-200 font-semibold'
                      : pl.alive
                      ? 'text-slate-200'
                      : 'text-slate-500 line-through'
                  }`}
                >
                  <span className="truncate flex items-center gap-1 min-w-0">
                    {pl.isKing && <Crown className="w-3 h-3 text-amber-400 shrink-0" />}
                    <span className="truncate">{pl.name}</span>
                  </span>
                  <span className="font-mono-num text-[9px] sm:text-[10px] text-sky-400 shrink-0">Lv.{pl.level ?? 1}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {killFeed.length > 0 && (
          <div className="flex flex-col items-end gap-1 max-w-[168px] sm:max-w-[260px]">
            {killFeed.slice(0, 4).map((kf) => (
              <div
                key={kf.id}
                className={`rounded-lg px-2 sm:px-2.5 py-1 text-[10px] sm:text-[11px] shadow backdrop-blur-sm border ${
                  kf.isMine
                    ? 'bg-amber-950/85 border-amber-400/70 text-white'
                    : 'bg-[#0B0F17]/82 border-slate-700/50 text-slate-200'
                }`}
              >
                <div className="flex items-center gap-1.5">
                  <span className={`font-bold truncate max-w-[74px] sm:max-w-[96px] ${kf.isMine ? 'text-yellow-300' : 'text-orange-400'}`}>
                    {kf.killer}
                  </span>
                  <Swords className="w-3 h-3 text-slate-400 shrink-0" />
                  {kf.isKing && <Crown className="w-3 h-3 text-amber-400 shrink-0" />}
                  {kf.isBoss && <Skull className="w-3 h-3 text-rose-400 shrink-0" />}
                  <span className="font-bold text-rose-300 truncate max-w-[74px] sm:max-w-[96px]">{kf.victim}</span>
                </div>
                {(kf.badge || kf.msg) && (
                  <div className="flex items-center justify-end gap-1.5 text-[9px] font-bold text-amber-300 mt-0.5 truncate">
                    {kf.badge && <span>{kf.badge}</span>}
                    {kf.msg && <span className="italic font-normal text-slate-300 truncate">"{kf.msg}"</span>}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Bottom Right: Nitro Speed Boost Control */}
      <div className="flex items-end justify-end gap-2">
        <div className="flex flex-col items-end gap-1.5 pointer-events-auto">
          <div className="sm:hidden flex items-center gap-2 bg-[#0B0F17]/80 border border-slate-700/60 rounded-lg px-2.5 py-1 text-xs font-mono-num">
            <span className="text-rose-400">{hud?.kills ?? 0} K</span>
            <span className="text-amber-400">{hud?.coins ?? 0} C</span>
          </div>

          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              onBoostChange?.(true);
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              onBoostChange?.(false);
            }}
            onPointerCancel={() => onBoostChange?.(false)}
            onPointerLeave={() => onBoostChange?.(false)}
            className={`w-28 sm:w-36 rounded-xl px-2.5 py-2 border backdrop-blur-md shadow-lg transition cursor-pointer select-none touch-none ${
              boosting
                ? 'bg-gradient-to-r from-sky-500/90 via-cyan-500/90 to-blue-600/90 border-cyan-200 shadow-[0_0_20px_rgba(56,189,248,0.6)] scale-[0.97]'
                : 'bg-[#0B0F17]/85 border-slate-700/70 hover:border-sky-400/60'
            }`}
          >
            <div className="flex items-center justify-between text-[10px] sm:text-xs font-bold text-white mb-1">
              <span className="flex items-center gap-1">
                <Zap className={`w-3.5 h-3.5 transition-transform ${boosting ? 'text-yellow-200 fill-yellow-200 scale-110' : 'text-sky-400'}`} />
                <span className={boosting ? 'text-cyan-50 tracking-wider' : ''}>NITRO</span>
              </span>
              <span className="text-[9px] sm:text-[10px] text-slate-300 font-mono-num">SHIFT</span>
            </div>
            <div className="h-1.5 w-full bg-slate-800/90 rounded-full overflow-hidden">
              <div
                className={`h-full transition-[width] duration-75 ${
                  boosting
                    ? 'bg-gradient-to-r from-white via-cyan-200 to-amber-300'
                    : 'bg-gradient-to-r from-sky-500 to-cyan-300'
                }`}
                style={{ width: `${nitro}%` }}
              />
            </div>
          </button>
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
