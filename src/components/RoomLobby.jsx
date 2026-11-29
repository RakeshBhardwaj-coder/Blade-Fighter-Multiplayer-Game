import { useState } from 'react';
import { Bot, Check, Copy, Crown, LogOut, Play, Plus, Share2, Shield, Users } from 'lucide-react';
import { ARENA_MAPS, CHARACTERS, GAME_MODES } from '../data/gameConfig.js';
import { crazyGames } from '../crazygames/CrazyGamesSDK.js';

export default function RoomLobby({
  roomState,
  localSessionId,
  onToggleReady,
  onStartMatch,
  onExpandSlots,
  onLeaveRoom,
  onTriggerAd,
}) {
  const [copied, setCopied] = useState(false);

  if (!roomState) return null;

  const players = [];
  roomState.players?.forEach((p) => players.push(p));

  const localPlayer = players.find((p) => p.id === localSessionId);
  const isHost = Boolean(localPlayer?.isHost);
  const modeCfg = GAME_MODES.find((m) => m.id === roomState.mode) || GAME_MODES[0];
  const mapCfg = ARENA_MAPS.find((m) => m.id === roomState.mapId) || ARENA_MAPS[0];
  const maxSlots = roomState.maxPlayers || 10;

  const inviteUrl = crazyGames.createInviteLink({
    roomId: roomState.roomCode || roomState.roomId,
    mode: roomState.mode,
    mapId: roomState.mapId,
  });

  const handleCopy = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {}
  };

  const handleExpandWithAd = () => {
    onTriggerAd?.('Expand private room (+2 player slots)', () => {
      onExpandSlots?.();
    });
  };

  return (
    <div className="fixed inset-0 z-40 bg-[#0B0F17] flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-2xl bg-[#121926] border border-slate-800 rounded-2xl p-5 sm:p-6 shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-800">
          <div>
            <div className="text-xs text-slate-400 flex items-center gap-2 mb-1">
              <span>{roomState.isPrivate ? 'Private Room' : 'Public Matchmaking'}</span>
              <span>·</span>
              <span>{modeCfg.name}</span>
              <span>·</span>
              <span>{mapCfg.name}</span>
            </div>
            <div className="flex items-center gap-2.5">
              <h2 className="font-display text-2xl font-bold text-white tracking-wide font-mono-num">
                {roomState.roomCode}
              </h2>
              <button
                onClick={() => handleCopy(roomState.roomCode)}
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 flex items-center gap-1.5 transition cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Code'}</span>
              </button>
              <button
                onClick={() => handleCopy(inviteUrl)}
                className="px-2.5 py-1.5 rounded-lg bg-orange-500/15 border border-orange-500/40 hover:bg-orange-500/25 text-xs text-orange-300 flex items-center gap-1.5 transition cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Invite Friend</span>
              </button>
            </div>
          </div>

          <div className="text-right">
            <div className="text-xs text-slate-400 flex items-center justify-end gap-1.5">
              <Users className="w-3.5 h-3.5 text-orange-400" />
              <span className="font-mono-num font-bold text-white">{players.length}/{maxSlots}</span>
            </div>
            {!roomState.isPrivate && (
              <div className="text-xs font-mono-num text-amber-400 mt-1">
                {roomState.phase === 'countdown'
                  ? `Starting in ${Math.max(1, Math.ceil(roomState.countdown))}s`
                  : `Auto-fill bots in ${Math.max(0, Math.ceil(roomState.countdown))}s`}
              </div>
            )}
            {roomState.isPrivate && roomState.phase === 'countdown' && (
              <div className="text-xs font-mono-num text-emerald-400 mt-1">
                Starting in {Math.max(1, Math.ceil(roomState.countdown))}s
              </div>
            )}
          </div>
        </div>

        {/* Participant Slots */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 my-5">
          {Array.from({ length: maxSlots }).map((_, idx) => {
            const p = players[idx];
            if (!p) {
              return (
                <div
                  key={`empty_${idx}`}
                  className="bg-[#0D131E] border border-dashed border-slate-800 rounded-xl p-3 flex flex-col items-center justify-center text-center min-h-[92px]"
                >
                  <span className="text-xs text-slate-500 font-medium">
                    {roomState.isPrivate ? 'Open Slot' : 'AI Bot Auto-Fill'}
                  </span>
                </div>
              );
            }
            const charCfg = CHARACTERS.find((c) => c.id === p.characterId) || CHARACTERS[0];
            return (
              <div
                key={p.id}
                className={`bg-[#172032] border rounded-xl p-2.5 flex flex-col items-center text-center relative ${
                  p.id === localSessionId ? 'border-orange-500/70' : 'border-slate-700/70'
                }`}
              >
                {p.isHost && <Crown className="w-3.5 h-3.5 text-amber-400 absolute top-2 right-2" />}
                {p.isBot && <Bot className="w-3.5 h-3.5 text-sky-400 absolute top-2 left-2" title="AI Bot" />}

                {charCfg.portrait ? (
                  <img
                    src={charCfg.portrait}
                    alt={charCfg.name}
                    referrerPolicy="no-referrer"
                    className="w-11 h-11 rounded-lg object-cover mb-1.5 border border-slate-600"
                  />
                ) : (
                  <div className="w-11 h-11 rounded-lg bg-slate-800 flex items-center justify-center mb-1.5 border border-slate-600">
                    <Shield className="w-5 h-5 text-orange-400" />
                  </div>
                )}

                <div className="text-xs font-semibold text-white truncate w-full">{p.name}</div>
                <div className={`text-[10px] font-semibold mt-0.5 ${p.ready ? 'text-emerald-400' : 'text-slate-400'}`}>
                  {p.ready ? 'Ready' : 'Waiting'}
                </div>
              </div>
            );
          })}
        </div>

        {/* Private Room +2 Slot Ad Boost */}
        {roomState.isPrivate && isHost && maxSlots < 6 && (
          <div className="mb-4 bg-[#182235] border border-amber-500/30 rounded-xl p-3 flex items-center justify-between gap-3">
            <div className="text-xs text-slate-300">
              Need a bigger squad? Watch a short ad to unlock <span className="font-bold text-amber-300">+2 Player Slots</span>.
            </div>
            <button
              onClick={handleExpandWithAd}
              className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              +2 Slots (Ad)
            </button>
          </div>
        )}

        {/* Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <button
            onClick={onLeaveRoom}
            className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm font-medium flex items-center gap-2 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Leave Room
          </button>

          <div className="flex items-center gap-2.5">
            <button
              onClick={onToggleReady}
              className={`px-4 py-2.5 rounded-xl text-sm font-semibold border cursor-pointer transition ${
                localPlayer?.ready
                  ? 'bg-emerald-500/20 border-emerald-500/60 text-emerald-300'
                  : 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-750'
              }`}
            >
              {localPlayer?.ready ? 'Ready!' : 'Mark Ready'}
            </button>

            {isHost && (
              <button
                onClick={onStartMatch}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-orange-500 to-red-600 text-white text-sm font-bold flex items-center gap-2 hover:brightness-110 transition cursor-pointer"
              >
                <Play className="w-4 h-4" />
                Start Now
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
