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
import { getCartoonArenaPreviewUrl } from '../systems/CartoonArt.js';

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
          title: 'Join my BladeFight.io Room',
          text: liveRoom?.roomCode ? `Join my room! Code: ${liveRoom.roomCode}` : 'Join my BladeFight.io arena!',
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
      setErrorMsg(multiplayerClient.lastError || 'Could not create online room right now. Please try again.');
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
    <div className="pointer-events-auto fixed inset-0 z-[55] bg-black/75 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4 [@media(max-height:520px)]:p-2">
      <div className="cartoon-panel animate-cartoon-pop w-full max-w-md md:max-w-lg max-h-[92dvh] overflow-y-auto custom-scroll rounded-3xl p-4 sm:p-6 [@media(max-height:660px)]:p-4 space-y-4 sm:space-y-5 [@media(max-height:660px)]:space-y-3">
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="cartoon-btn-sm w-10 h-10 rounded-2xl bg-[#10B981] flex items-center justify-center text-[#072617] shrink-0">
              <UserPlus className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-lg sm:text-xl font-bold text-[#FFFDF7] truncate comic-stroke-sm">
                {inMatch && liveRoom ? 'Add Friend to Room' : 'Friend Rooms'}
              </h2>
              <p className="text-xs text-slate-300 font-bold truncate">
                {inMatch && liveRoom
                  ? `${liveRoom.humanCount}/${liveRoom.maxPlayers} Friends Connected`
                  : 'Create a private room or join by code'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="cartoon-btn-sm w-10 h-10 rounded-2xl bg-[#34466E] hover:bg-[#415787] text-[#FFFDF7] flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Live Current Room Invite Section (when inside an online room) */}
        {liveRoom && (
          <div className="cartoon-card space-y-3 rounded-2xl p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-slate-300 uppercase tracking-wide">Room Code</span>
              <span className="text-xs text-[#34D399] font-extrabold">Live Room</span>
            </div>

            <div className="flex items-center gap-2">
              <div className="cartoon-well flex-1 rounded-2xl px-3.5 py-2.5 font-mono-num text-xl font-black tracking-[0.2em] text-[#FFD426] text-center select-all">
                {liveRoom.roomCode}
              </div>
              <button
                type="button"
                onClick={() => copyText(liveRoom.roomCode, 'code')}
                className="cartoon-btn-sm h-12 px-3.5 rounded-2xl bg-[#34466E] hover:bg-[#415787] text-[#FFFDF7] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                {copiedWhat === 'code' ? <Check className="w-4 h-4 text-[#34D399]" /> : <Copy className="w-4 h-4" />}
                <span>{copiedWhat === 'code' ? 'Copied' : 'Code'}</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => copyText(shareLink, 'link')}
                className="cartoon-btn-sm flex-1 h-11 px-4 rounded-2xl bg-gradient-to-b from-[#34D399] to-[#10B981] text-[#082417] text-xs sm:text-sm font-display font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                {copiedWhat === 'link' ? <Check className="w-4 h-4" /> : <Link2 className="w-4 h-4" />}
                <span>{copiedWhat === 'link' ? 'Invite Link Copied!' : 'Copy Friend Invite Link'}</span>
              </button>
              <button
                type="button"
                onClick={handleNativeShare}
                aria-label="Share Room"
                className="cartoon-btn-sm h-11 px-3.5 rounded-2xl bg-[#34466E] hover:bg-[#415787] text-[#FFFDF7] flex items-center justify-center cursor-pointer shrink-0"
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
          <label htmlFor="friend-room-code" className="block text-xs font-extrabold text-slate-200">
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
              className="cartoon-well flex-1 h-11 px-3.5 rounded-2xl focus:border-[#34D399] outline-none text-sm font-bold text-[#FFFDF7] placeholder:text-slate-400"
            />
            <button
              type="submit"
              disabled={busy}
              className="cartoon-btn-sm h-11 px-4 rounded-2xl bg-gradient-to-b from-[#38BDF8] to-[#0284C7] disabled:opacity-60 text-[#FFFDF7] text-xs sm:text-sm font-display font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Join'}
            </button>
          </div>
        </form>

        {/* Create New Private Friend Room (shown on menu, or offline practice) */}
        {(!inMatch || !liveRoom) && (
          <div className="space-y-3 pt-2 border-t-2 border-[#101521]">
            <div className="flex items-center justify-between text-xs font-extrabold text-slate-200">
              <span className="flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#FF8A1E]" />
                Pick Arena & Create Friend Room
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {ARENA_MAPS.map((m) => {
                const thumbUrl = getCartoonArenaPreviewUrl(m.id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    aria-label={`Select Arena ${m.id}`}
                    onClick={() => setMapChoice(m.id)}
                    className={`h-14 rounded-2xl border-[2.5px] overflow-hidden transition cursor-pointer ${
                      mapChoice === m.id
                        ? 'border-[#FFD426] ring-2 ring-[#FFD426]/50 shadow-[0_3px_0_#0A0E17] scale-[1.02]'
                        : 'border-[#101521] opacity-85 hover:opacity-100'
                    }`}
                    style={{
                      backgroundColor: m.bgPrimary,
                      backgroundImage: thumbUrl ? `url(${thumbUrl})` : undefined,
                      backgroundRepeat: 'repeat',
                      backgroundSize: '84px 84px',
                    }}
                  />
                );
              })}
            </div>
            <button
              type="button"
              onClick={handleCreate}
              disabled={busy}
              className="cartoon-btn w-full h-12 rounded-2xl bg-gradient-to-b from-[#FF8E2B] to-[#EA580C] disabled:opacity-60 text-[#FFFDF7] font-display font-bold text-sm sm:text-base flex items-center justify-center gap-2 cursor-pointer comic-stroke-sm"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <PlusCircle className="w-4 h-4" />}
              <span>Create Friend Room & Play</span>
            </button>
          </div>
        )}

        {/* Open Public Rooms on Server */}
        {!inMatch && (
          <div className="space-y-2 pt-2 border-t-2 border-[#101521]">
            <div className="flex items-center justify-between text-xs font-extrabold text-slate-200">
              <span>Live Public Arenas</span>
              <button
                type="button"
                onClick={refreshLiveAndOpenRooms}
                className="text-[#38BDF8] hover:text-sky-300 flex items-center gap-1 cursor-pointer font-bold"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingRooms ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>
            {openRooms.length === 0 ? (
              <div className="cartoon-well text-xs text-slate-400 font-bold rounded-2xl px-3 py-2.5 text-center">
                No active public rooms yet — create a Friend Room or click PLAY!
              </div>
            ) : (
              <div className="space-y-1.5 max-h-36 overflow-y-auto custom-scroll">
                {openRooms.map((r) => (
                  <div
                    key={r.roomId}
                    className="cartoon-card flex items-center justify-between gap-2 rounded-2xl px-3 py-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-[#FFFDF7] flex items-center gap-1.5">
                        <span className="font-mono-num text-[#FFD426]">{r.roomCode || r.roomId}</span>
                        <span className="text-slate-500">·</span>
                        <span className="capitalize text-slate-200 truncate">{r.mapId}</span>
                      </div>
                      <div className="text-[11px] text-slate-300 font-mono-num font-bold">
                        {r.clients}/{r.maxClients} Online
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleJoinPublic(r.roomId)}
                      disabled={busy}
                      className="cartoon-btn-sm px-3 py-1.5 rounded-xl bg-gradient-to-b from-[#34D399] to-[#10B981] text-[#082417] text-xs font-display font-bold cursor-pointer shrink-0"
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
          <div className="cartoon-card !bg-[#4A1C28] text-xs font-extrabold text-rose-200 rounded-2xl px-3 py-2 text-center">
            {errorMsg}
          </div>
        )}
      </div>
    </div>
  );
}
