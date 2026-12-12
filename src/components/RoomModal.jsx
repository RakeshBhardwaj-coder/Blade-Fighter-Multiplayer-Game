import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Crown,
  Link2,
  Loader2,
  MapPin,
  PlusCircle,
  RefreshCw,
  Share2,
  Swords,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { ARENA_MAPS } from '../data/gameConfig.js';
import { crazyGames } from '../crazygames/CrazyGamesSDK.js';
import { multiplayerClient } from '../multiplayer/MultiplayerClient.js';

export default function RoomModal({
  inMatch = false,
  selectedMap = 'deep_moss',
  onCreateFriendRoom,
  onJoinFriendCode,
  onJoinOpenRoom,
  onClose,
}) {
  const [mapChoice, setMapChoice] = useState(selectedMap || 'deep_moss');
  const [codeInput, setCodeInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [copiedWhat, setCopiedWhat] = useState('');
  const [openRooms, setOpenRooms] = useState([]);
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [liveRoom, setLiveRoom] = useState(() => multiplayerClient.getLiveRoomDetails());

  const refreshLiveAndOpenRooms = async () => {
    setLiveRoom(multiplayerClient.getLiveRoomDetails());
    if (!inMatch) {
      setLoadingRooms(true);
      const list = await multiplayerClient.fetchOpenRooms();
      setOpenRooms(Array.isArray(list) ? list : []);
      setLoadingRooms(false);
    }
  };

  useEffect(() => {
    refreshLiveAndOpenRooms();
    const unsub = multiplayerClient.on('state', () => {
      setLiveRoom(multiplayerClient.getLiveRoomDetails());
    });
    const timer = inMatch
      ? setInterval(() => {
          setLiveRoom(multiplayerClient.getLiveRoomDetails());
        }, 800)
      : null;
    return () => {
      unsub?.();
      if (timer) clearInterval(timer);
    };
  }, [inMatch]);

  const shareLink = liveRoom
    ? crazyGames.createInviteLink({
        roomId: liveRoom.roomCode || liveRoom.roomId,
        mapId: liveRoom.mapId,
      })
    : `${window.location.origin}${window.location.pathname}`;

  const copyText = async (text, label) => {
    try {
      await navigator.clipboard?.writeText?.(text);
      setCopiedWhat(label);
      setTimeout(() => setCopiedWhat(''), 2000);
    } catch {
      setErrorMsg(`Copy failed. Share: ${text}`);
    }
  };

  const handleNativeShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Join my Blade Fight Room',
          text: liveRoom?.roomCode ? `Join my room! Code: ${liveRoom.roomCode}` : 'Join my Blade Fight arena!',
          url: shareLink,
        });
        return;
      } catch {
        // Fallback to copy below
      }
    }
    await copyText(shareLink, 'link');
  };

  const handleCreate = async () => {
    if (busy) return;
    setBusy(true);
    setErrorMsg('');
    const ok = await onCreateFriendRoom?.(mapChoice);
    setBusy(false);
    if (!ok) {
      setErrorMsg('Could not create online room right now. Please try again.');
    }
  };

  const handleJoinCode = async (e) => {
    e?.preventDefault?.();
    if (busy) return;
    const raw = codeInput.trim();
    if (!raw) {
      setErrorMsg('Enter your friend’s room code or invite link.');
      return;
    }
    setBusy(true);
    setErrorMsg('');
    const ok = await onJoinFriendCode?.(raw);
    setBusy(false);
    if (!ok) {
      setErrorMsg(multiplayerClient.lastError || 'Room not found or already full.');
    }
  };

  const handleJoinPublic = async (roomId) => {
    if (busy) return;
    setBusy(true);
    setErrorMsg('');
    const ok = await onJoinOpenRoom?.(roomId);
    setBusy(false);
    if (!ok) {
      setErrorMsg(multiplayerClient.lastError || 'Could not join room.');
      refreshLiveAndOpenRooms();
    }
  };

  return (
    <div className="pointer-events-auto fixed inset-0 z-50 bg-black/78 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4 [@media(max-height:520px)]:p-2">
      <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto custom-scroll bg-[#111826] border border-slate-700/80 rounded-2xl p-4 sm:p-6 [@media(max-height:520px)]:p-3.5 shadow-2xl space-y-4 sm:space-y-5 [@media(max-height:520px)]:space-y-3">
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center shrink-0">
              <UserPlus className="w-5 h-5 text-emerald-400" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-lg sm:text-xl font-bold text-white truncate">
                {inMatch && liveRoom ? 'Add Friend to Room' : 'Friend Rooms'}
              </h2>
              <p className="text-xs text-slate-400 truncate">
                {inMatch && liveRoom
                  ? `${liveRoom.humanCount}/${liveRoom.maxPlayers} Friends Connected`
                  : 'Create a private room or join by code'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="w-10 h-10 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-300 flex items-center justify-center transition cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Live Current Room Invite Section (when inside an online room) */}
        {liveRoom && (
          <div className="space-y-3 bg-[#0B0F17] border border-slate-800 rounded-xl p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-400">Room Code</span>
              <span className="text-xs text-emerald-400 font-semibold">Live Room</span>
            </div>

            <div className="flex items-center gap-2">
              <div className="flex-1 bg-[#141B29] border border-slate-700 rounded-xl px-3.5 py-2.5 font-mono-num text-xl font-black tracking-[0.2em] text-amber-300 text-center select-all">
                {liveRoom.roomCode}
              </div>
              <button
                type="button"
                onClick={() => copyText(liveRoom.roomCode, 'code')}
                className="h-12 px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shrink-0"
              >
                {copiedWhat === 'code' ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                <span>{copiedWhat === 'code' ? 'Copied' : 'Code'}</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => copyText(shareLink, 'link')}
                className="flex-1 h-11 px-4 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:brightness-110 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shadow-lg transition cursor-pointer"
              >
                {copiedWhat === 'link' ? <Check className="w-4 h-4" /> : <Link2 className="w-4 h-4" />}
                <span>{copiedWhat === 'link' ? 'Invite Link Copied!' : 'Copy Friend Invite Link'}</span>
              </button>
              <button
                type="button"
                onClick={handleNativeShare}
                aria-label="Share Room"
                className="h-11 px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 flex items-center justify-center transition cursor-pointer shrink-0"
              >
                <Share2 className="w-4 h-4" />
              </button>
            </div>

            {/* Live Members inside this Room */}
            {liveRoom.members.length > 0 && (
              <div className="pt-2 border-t border-slate-800/80 space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-400">
                  <span className="flex items-center gap-1">
                    <Users className="w-3.5 h-3.5 text-sky-400" />
                    Players in Room
                  </span>
                  <span className="font-mono-num text-slate-300">{liveRoom.members.length} Active</span>
                </div>
                <div className="max-h-36 overflow-y-auto custom-scroll space-y-1 pr-0.5">
                  {liveRoom.members.map((m) => (
                    <div
                      key={m.id}
                      className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs ${
                        m.isLocal
                          ? 'bg-amber-500/15 text-amber-200 font-bold'
                          : !m.isBot
                          ? 'bg-emerald-500/12 text-emerald-200 font-semibold'
                          : 'bg-[#141B29] text-slate-400'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 truncate">
                        {m.isHost && <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                        <span className="truncate">{m.name}</span>
                        <span className="text-[10px] text-slate-400 font-normal">
                          {m.isLocal ? '· You' : !m.isBot ? '· Friend' : ''}
                        </span>
                      </span>
                      <span className="font-mono-num text-[11px] text-amber-300 flex items-center gap-1 shrink-0">
                        <Swords className="w-3 h-3" />
                        {m.swordCount}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Local offline hint when inside solo fallback */}
        {inMatch && !liveRoom && (
          <div className="bg-amber-950/35 border border-amber-500/40 rounded-xl p-3 text-xs text-amber-200">
            You are in offline practice mode. Create or join a live Friend Room below so friends can play with you!
          </div>
        )}

        {/* Join Friend by Room Code or Paste Link */}
        <form onSubmit={handleJoinCode} className="space-y-2">
          <label htmlFor="friend-room-code" className="block text-xs font-semibold text-slate-300">
            {liveRoom ? 'Join a Different Friend Room' : 'Join Friend by Code or Invite Link'}
          </label>
          <div className="flex items-center gap-2">
            <input
              id="friend-room-code"
              type="text"
              value={codeInput}
              onChange={(e) => {
                setCodeInput(e.target.value);
                if (errorMsg) setErrorMsg('');
              }}
              placeholder="Enter code (e.g. K7P4XM) or paste link"
              className="flex-1 h-11 px-3.5 rounded-xl bg-[#0B0F17] border border-slate-700 focus:border-emerald-400 outline-none text-sm font-semibold text-white placeholder:text-slate-500"
            />
            <button
              type="submit"
              disabled={busy}
              className="h-11 px-4 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-60 text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 transition cursor-pointer shrink-0"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Join'}
            </button>
          </div>
        </form>

        {/* Create New Private Friend Room (shown on menu, or offline practice) */}
        {(!inMatch || !liveRoom) && (
          <div className="space-y-3 pt-2 border-t border-slate-800/80">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-300">
              <span className="flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-orange-400" />
                Pick Arena & Create Friend Room
              </span>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
              {ARENA_MAPS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMapChoice(m.id)}
                  className={`py-2 px-2 rounded-xl border text-[11px] font-bold transition cursor-pointer truncate ${
                    mapChoice === m.id
                      ? 'bg-orange-500/20 border-orange-400 text-white'
                      : 'bg-[#0B0F17] border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {m.name.split(' ')[0]}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={handleCreate}
              disabled={busy}
              className="w-full h-12 rounded-xl bg-gradient-to-r from-orange-500 to-red-600 hover:brightness-110 disabled:opacity-60 text-white font-display font-bold text-sm sm:text-base flex items-center justify-center gap-2 shadow-lg transition cursor-pointer"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <PlusCircle className="w-4 h-4" />}
              <span>Create Friend Room & Play</span>
            </button>
          </div>
        )}

        {/* Open Public Rooms on Server */}
        {!inMatch && (
          <div className="space-y-2 pt-2 border-t border-slate-800/80">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-300">
              <span>Live Public Arenas</span>
              <button
                type="button"
                onClick={refreshLiveAndOpenRooms}
                className="text-sky-400 hover:text-sky-300 flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingRooms ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>
            {openRooms.length === 0 ? (
              <div className="text-xs text-slate-500 bg-[#0B0F17] border border-slate-800/80 rounded-xl px-3 py-2.5 text-center">
                No active public rooms yet — create a Friend Room or click Play Online!
              </div>
            ) : (
              <div className="space-y-1.5 max-h-36 overflow-y-auto custom-scroll">
                {openRooms.map((r) => (
                  <div
                    key={r.roomId}
                    className="flex items-center justify-between gap-2 bg-[#0B0F17] border border-slate-800 rounded-xl px-3 py-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white flex items-center gap-1.5">
                        <span className="font-mono-num text-amber-300">{r.roomCode || r.roomId}</span>
                        <span className="text-slate-500">·</span>
                        <span className="capitalize text-slate-300 truncate">{r.mapId}</span>
                      </div>
                      <div className="text-[11px] text-slate-400 font-mono-num">
                        {r.clients}/{r.maxClients} Online
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleJoinPublic(r.roomId)}
                      disabled={busy}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer shrink-0"
                    >
                      Join
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {errorMsg && (
          <div className="text-xs font-semibold text-rose-300 bg-rose-950/60 border border-rose-500/40 rounded-xl px-3 py-2 text-center">
            {errorMsg}
          </div>
        )}
      </div>
    </div>
  );
}
