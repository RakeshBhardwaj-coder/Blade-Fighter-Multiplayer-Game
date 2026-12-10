import { Coins, Crown, Pause, Play, Shield, Skull, Swords, Volume2, VolumeX, LogOut, Sparkles, UserPlus, Users, Zap } from 'lucide-react';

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
  onOpenRoomModal,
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
    <div className="pointer-events-none fixed inset-0 z-30 flex flex-col justify-between p-3 sm:p-5">
      {/* Top HUD Bar */}
      <div className="flex items-start justify-between gap-3">
        {/* Top-left: Swords & Level Progress */}
        <div className="flex flex-col gap-2">
          <div className={`w-36 sm:w-48 bg-[#0D121D]/90 backdrop-blur-md border rounded-xl p-2.5 shadow-sm ${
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
            <div className="w-36 sm:w-48 bg-[#0D121D]/90 backdrop-blur-md border border-slate-800 rounded-xl p-2 shadow-sm flex flex-col gap-1.5 text-xs">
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
          <div className="hidden sm:flex items-center gap-3 bg-[#0D121D]/90 backdrop-blur-md border border-slate-800 rounded-xl px-3.5 py-2 text-xs font-semibold">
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
            className="w-10 h-10 rounded-xl bg-[#0D121D]/90 border border-slate-800 flex items-center justify-center text-slate-300 hover:text-white hover:border-slate-700 transition cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4 text-red-400" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            onClick={onTogglePause}
            aria-label="Pause"
            className="w-10 h-10 rounded-xl bg-[#0D121D]/90 border border-slate-800 flex items-center justify-center text-slate-300 hover:text-white hover:border-slate-700 transition cursor-pointer"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Right side subtle joined player names indicator */}
      <div className="fixed right-3 top-16 flex flex-col items-end gap-0.5 pointer-events-none select-none opacity-40">
        {Array.isArray(hud?.players) && hud.players.length > 0 && (
          <div className="flex flex-col items-end gap-0.5 max-w-[130px]">
            {hud.players.slice(0, 5).map((pl, idx) => (
              <span
                key={pl.id}
                className="text-[9px] font-mono tracking-tighter text-slate-400 truncate bg-slate-950/40 px-1 py-0.5 rounded border border-slate-800/40"
              >
                {idx + 1}. {pl.name}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Kill Confirmation & Banners (Minimal & Centered Top) */}
      {killConfirm && (
        <div className="pointer-events-none fixed top-3 left-1/2 -translate-x-1/2 z-40 bg-[#111722]/95 border border-slate-700 rounded-xl px-4 py-2 flex items-center gap-2.5 shadow-xl backdrop-blur-md">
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
        <div className="pointer-events-none fixed top-3 left-1/2 -translate-x-1/2 z-40 bg-[#111722]/95 border border-slate-700 text-slate-200 px-4 py-1.5 rounded-xl font-display font-semibold text-xs shadow-xl flex items-center gap-2">
          <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span>{banner}</span>
        </div>
      )}

      {/* Bottom Right: Nitro Sprint Button */}
      <div className="flex items-end justify-end gap-3">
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
          className={`pointer-events-auto w-32 sm:w-36 rounded-xl p-2.5 border backdrop-blur-md transition cursor-pointer select-none touch-none shadow-md ${
            boosting
              ? 'bg-amber-500/20 border-amber-500/80'
              : 'bg-[#0D121D]/90 border-slate-800 hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-semibold text-slate-200 mb-1.5">
            <span className="flex items-center gap-1.5">
              <Zap className={`w-3.5 h-3.5 ${boosting ? 'text-amber-400 fill-amber-400' : 'text-slate-400'}`} />
              <span>NITRO</span>
            </span>
            <span className="text-[10px] text-slate-400 font-mono-num">HOLD</span>
          </div>
          <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
            <div
              className={`h-full transition-[width] duration-75 ${
                boosting ? 'bg-amber-400' : 'bg-sky-500'
              }`}
              style={{ width: `${nitro}%` }}
            />
          </div>
        </button>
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
