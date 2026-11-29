import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bot,
  Coins,
  Globe,
  Infinity as InfinityIcon,
  MapPin,
  Play,
  Settings,
  Shield,
  ShoppingBag,
  Skull,
  Swords,
  Trophy,
  User,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { soundEngine } from './audio/SoundEngine.js';
import DeathScreen from './components/DeathScreen.jsx';
import GameCanvas from './components/GameCanvas.jsx';
import InGameHUD from './components/InGameHUD.jsx';
import {
  AdPreviewModal,
  ArmoryAndTauntModal,
  CharactersModal,
  LeaderboardModal,
  MultiplayerModal,
  SettingsModal,
  ShopModal,
} from './components/Modals.jsx';
import RoomLobby from './components/RoomLobby.jsx';
import { crazyGames } from './crazygames/CrazyGamesSDK.js';
import { ARENA_MAPS, CHARACTERS, GAME_MODES, SWORD_SKINS, getGratitudeTitle } from './data/gameConfig.js';
import { applyMatchRewards, createDefaultProfile, loadPlayerProfile, savePlayerProfile } from './data/PlayerProfile.js';
import { multiplayerClient } from './multiplayer/MultiplayerClient.js';
import { LocalSimulation } from './systems/LocalSimulation.js';

const HERO_ART_URL = '/src/assets/images/menu_hero_arena_1795857454130.jpg';

const MODE_ICONS = {
  Infinity: InfinityIcon,
  Shield,
  Skull,
  Swords,
  Bot,
};

export default function App() {
  const [profile, setProfile] = useState(createDefaultProfile);
  const [screen, setScreen] = useState('menu'); // 'menu' | 'lobby' | 'playing'
  const [activeModal, setActiveModal] = useState(null); // 'multiplayer' | 'chars' | 'armory' | 'shop' | 'leaderboard' | 'settings'
  const [selectedMode, setSelectedMode] = useState('endless');
  const [selectedMap, setSelectedMap] = useState('forest');

  // Room & Game state
  const [roomState, setRoomState] = useState(null);
  const [roomSessionId, setRoomSessionId] = useState('');
  const [isMultiplayer, setIsMultiplayer] = useState(false);
  const [hud, setHud] = useState(null);
  const [deathData, setDeathData] = useState(null);
  const [paused, setPaused] = useState(false);
  const [killFeed, setKillFeed] = useState([]);
  const [banner, setBanner] = useState('');
  const [adPreview, setAdPreview] = useState(null);
  const [sdkMuted, setSdkMuted] = useState(false);
  const [inviteToast, setInviteToast] = useState('');

  const localSimRef = useRef(null);
  const sceneRef = useRef(null);
  const profileRef = useRef(profile);
  profileRef.current = profile;

  const updateProfile = useCallback((nextProfile) => {
    setProfile(nextProfile);
    soundEngine.applySettings(nextProfile.settings);
    savePlayerProfile(nextProfile);
  }, []);

  // Init CrazyGames SDK, Profile, and Invite Link Auto-Join
  useEffect(() => {
    let mounted = true;
    crazyGames.loadingStart();

    (async () => {
      await crazyGames.init();
      const loaded = await loadPlayerProfile();
      if (!mounted) return;
      setProfile(loaded);
      soundEngine.applySettings(loaded.settings);
      setSdkMuted(Boolean(crazyGames.muteAudio));
      crazyGames.loadingStop();

      // Check CrazyGames or URL invite parameters
      const invite = crazyGames.getInviteParams();
      if (invite.roomId) {
        setInviteToast(`Joining invited room ${invite.roomId}...`);
        try {
          const room = await multiplayerClient.joinByCode(invite.roomId, {
            username: loaded.username,
            characterId: loaded.selectedCharacter,
            skinId: loaded.selectedSkin,
            deathMessage: loaded.deathMessage,
            publicKillAnnounce: loaded.publicKillAnnounce,
          });
          if (!mounted) return;
          setIsMultiplayer(true);
          setRoomSessionId(room.sessionId);
          setRoomState(room.state);
          setSelectedMode(room.state?.mode || invite.mode || 'endless');
          setSelectedMap(room.state?.mapId || invite.mapId || 'forest');
          setScreen(room.state?.phase === 'playing' ? 'playing' : 'lobby');
          setInviteToast('');
        } catch {
          setInviteToast('Invite room expired or full.');
          setTimeout(() => setInviteToast(''), 3000);
        }
      }
    })();

    const unsubSettings = crazyGames.onSettingsChange((s) => {
      setSdkMuted(Boolean(s.muteAudio));
      soundEngine.setSdkMuted(Boolean(s.muteAudio));
    });

    const unlockAudio = () => {
      soundEngine.unlock();
      if (screen === 'menu') soundEngine.setMusicTrack('lobby');
    };
    window.addEventListener('pointerdown', unlockAudio, { once: true });
    window.addEventListener('keydown', unlockAudio, { once: true });

    return () => {
      mounted = false;
      unsubSettings?.();
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
    };
  }, []);

  // Sync lobby music
  useEffect(() => {
    if (screen === 'menu' || screen === 'lobby') {
      soundEngine.setMusicTrack('lobby');
    } else if (screen === 'playing') {
      const track = selectedMap === 'dark' || selectedMap === 'dungeon' ? 'dark' : 'battle';
      soundEngine.setMusicTrack(track);
    }
  }, [screen, selectedMap]);

  const handleKillFeed = useCallback((kf) => {
    setKillFeed((prev) => [{ ...kf, id: `${Date.now()}_${Math.random()}` }, ...prev].slice(0, 5));
  }, []);

  const handleBanner = useCallback((text) => {
    setBanner(text);
    setTimeout(() => setBanner(''), 2800);
  }, []);

  // Subscribe to Colyseus room events
  useEffect(() => {
    const unsubState = multiplayerClient.on('state', (st) => {
      setRoomState({ ...st, players: st.players, enemies: st.enemies, orbs: st.orbs, projectiles: st.projectiles });
      if (st.phase === 'playing') {
        setScreen((prev) => {
          if (prev !== 'playing') {
            crazyGames.gameplayStart();
          }
          return 'playing';
        });
      }
    });

    const unsubLevel = multiplayerClient.on('level_up', (payload) => {
      soundEngine.play('levelUp');
      if (payload?.level) handleBanner(`LEVEL ${payload.level}! +1 Blade & Power Surge`);
    });

    const unsubKilled = multiplayerClient.on('player_killed', (payload) => {
      soundEngine.play('playerDeath');
      crazyGames.gameplayStop();
      setDeathData(payload);

      const updated = applyMatchRewards(profileRef.current, {
        score: payload.score,
        survivalTime: payload.survivalTime,
        kills: payload.kills,
        bossKills: payload.bossKills,
        pvpKills: payload.pvpKills,
        coinsEarned: Math.max(10, (payload.coins || 0) + Math.floor((payload.score || 0) / 40)),
        xpEarned: Math.max(20, Math.floor((payload.score || 0) / 10)),
      });
      updateProfile(updated);
    });

    const unsubLeave = multiplayerClient.on('leave', () => {
      setRoomState(null);
    });

    return () => {
      unsubState?.();
      unsubLevel?.();
      unsubKilled?.();
      unsubLeave?.();
    };
  }, [updateProfile, handleBanner]);

  const getJoinOptions = (extra = {}) => ({
    username: profile.username,
    characterId: profile.selectedCharacter,
    skinId: profile.selectedSkin,
    deathMessage: profile.deathMessage,
    publicKillAnnounce: profile.publicKillAnnounce,
    mode: selectedMode,
    mapId: selectedMap,
    ...extra,
  });

  // Start Solo / Offline Mode
  const startSoloMatch = useCallback(
    (overrideMode = selectedMode) => {
      soundEngine.unlock();
      soundEngine.play('roomJoin');
      multiplayerClient.leave();

      setIsMultiplayer(false);
      setRoomState(null);
      setDeathData(null);
      setPaused(false);
      setKillFeed([]);

      localSimRef.current = new LocalSimulation({
        mode: overrideMode,
        mapId: selectedMap,
        username: profile.username,
        characterId: profile.selectedCharacter,
        skinId: profile.selectedSkin,
        deathMessage: profile.deathMessage,
        publicKillAnnounce: profile.publicKillAnnounce,
        onFx: (batch) => sceneRef.current?.handleFxBatch(batch),
        onLevelUp: (payload) => {
          soundEngine.play('levelUp');
          if (payload?.level) handleBanner(`LEVEL ${payload.level}! +1 Blade & Power Surge`);
        },
        onKilled: (payload) => {
          soundEngine.play('playerDeath');
          crazyGames.gameplayStop();
          setDeathData(payload);

          const pSnap = localSimRef.current?.players?.get(localSimRef.current.localId);
          const updated = applyMatchRewards(profileRef.current, {
            score: payload.score,
            survivalTime: payload.survivalTime,
            kills: payload.kills,
            bossKills: payload.bossKills,
            pvpKills: payload.pvpKills,
            maxBlades: pSnap?.swordCount || 2,
            coinsEarned: Math.max(12, (payload.coins || 0) + Math.floor((payload.score || 0) / 35)),
            xpEarned: Math.max(20, Math.floor((payload.score || 0) / 10)),
          });
          updateProfile(updated);

          // Submit validated solo score to server leaderboard
          fetch('/api/leaderboard', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              name: profileRef.current.username,
              score: payload.score,
              survivalTime: payload.survivalTime,
              kills: payload.kills,
              bossKills: payload.bossKills,
              characterId: profileRef.current.selectedCharacter,
            }),
          }).catch(() => {});
        },
      });

      setActiveModal(null);
      setScreen('playing');
      crazyGames.gameplayStart();
    },
    [profile, selectedMap, selectedMode, updateProfile]
  );

  // Enter room helper
  const enterMultiplayerRoom = (room) => {
    localSimRef.current = null;
    setIsMultiplayer(true);
    setRoomSessionId(room.sessionId);
    setRoomState(room.state);
    setDeathData(null);
    setPaused(false);
    setKillFeed([]);
    setActiveModal(null);
    soundEngine.play('roomJoin');

    if (room.state?.phase === 'playing') {
      setScreen('playing');
      crazyGames.gameplayStart();
    } else {
      setScreen('lobby');
      crazyGames.showInviteButton({
        roomId: room.state?.roomCode || room.roomId,
        mode: selectedMode,
        mapId: selectedMap,
      });
    }
  };

  const handleQuickPlay = async () => {
    soundEngine.unlock();
    const room = await multiplayerClient.quickPlay(getJoinOptions());
    if (!room) return false;
    enterMultiplayerRoom(room);
    return true;
  };

  const handleCreatePublic = async () => {
    soundEngine.unlock();
    const room = await multiplayerClient.createPublicRoom(getJoinOptions());
    enterMultiplayerRoom(room);
  };

  const handleCreatePrivate = async (maxPlayers) => {
    soundEngine.unlock();
    const room = await multiplayerClient.createPrivateRoom(getJoinOptions({ maxPlayers }));
    enterMultiplayerRoom(room);
  };

  const handleJoinCode = async (code) => {
    soundEngine.unlock();
    const room = await multiplayerClient.joinByCode(code, getJoinOptions());
    enterMultiplayerRoom(room);
  };

  const handlePlayPrimary = () => {
    soundEngine.unlock();
    soundEngine.play('click');
    if (selectedMode === 'solo') {
      startSoloMatch('solo');
    } else if (selectedMode === 'battle_arena' || selectedMode === 'coop') {
      setActiveModal('multiplayer');
    } else {
      // Endless or Boss Rush starts fast locally or via multiplayer
      startSoloMatch(selectedMode);
    }
  };

  // Rewarded Ad handler (CrazyGames SDK v3 with non-portal preview fallback)
  const triggerRewardedAd = (label, onSuccess) => {
    soundEngine.setSdkMuted(true);
    crazyGames.requestAd('rewarded', {
      onStarted: (meta) => {
        if (meta?.fallbackPreview) {
          setAdPreview({ label, onSuccess });
        }
      },
      onFinished: () => {
        soundEngine.setSdkMuted(Boolean(crazyGames.muteAudio));
        onSuccess();
      },
      onError: (err) => {
        soundEngine.setSdkMuted(Boolean(crazyGames.muteAudio));
        if (!err?.fallbackPreview) {
          // Non-portal preview already triggered in onStarted
        }
      },
    });
  };

  const handleTogglePause = () => {
    soundEngine.play('click');
    setPaused((prev) => {
      const next = !prev;
      if (localSimRef.current) localSimRef.current.paused = next;
      return next;
    });
  };

  const handleLeaveMatch = async () => {
    soundEngine.play('click');
    crazyGames.gameplayStop();
    crazyGames.hideInviteButton();
    localSimRef.current = null;
    await multiplayerClient.leave();
    setRoomState(null);
    setDeathData(null);
    setPaused(false);
    setScreen('menu');
  };

  const handleRespawnOrRetry = () => {
    soundEngine.play('click');
    setDeathData(null);
    if (isMultiplayer) {
      multiplayerClient.respawn();
      crazyGames.gameplayStart();
    } else {
      startSoloMatch(selectedMode);
    }
  };

  const handleReturnToRoom = () => {
    setDeathData(null);
    if (roomState && roomState.phase !== 'playing') {
      setScreen('lobby');
    } else {
      handleLeaveMatch();
    }
  };

  const activeChar = CHARACTERS.find((c) => c.id === profile.selectedCharacter) || CHARACTERS[0];
  const isMuted = sdkMuted || (!profile.settings.musicEnabled && !profile.settings.sfxEnabled);

  return (
    <div className="relative w-full h-full bg-[#0B0F17] text-slate-100 overflow-hidden select-none">
      {/* Main Menu */}
      {screen === 'menu' && (
        <div className="relative w-full h-full flex flex-col justify-between overflow-y-auto custom-scroll">
          {/* Hero Backdrop */}
          <div className="fixed inset-0 pointer-events-none">
            <img
              src={HERO_ART_URL}
              alt="BLADE Fight Arena"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover opacity-40"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0B0F17] via-[#0B0F17]/75 to-[#0B0F17]/65" />
          </div>

          {/* Top Bar */}
          <header className="relative z-10 flex items-center justify-between gap-4 px-4 sm:px-8 py-4 border-b border-slate-800/70 bg-[#0B0F17]/70 backdrop-blur-md">
            <div className="font-display text-lg sm:text-xl font-extrabold tracking-tight text-white whitespace-nowrap shrink-0">
              BLADE <span className="text-orange-500">Fight</span>
            </div>

            <div className="hidden md:flex items-center gap-4 text-xs text-slate-300">
              <span>{profile.username}</span>
              <span className="text-slate-600">·</span>
              <span>{getGratitudeTitle(profile.bestScore, profile.totalBossKills)}</span>
              <span className="text-slate-600">·</span>
              <span className="font-mono-num text-orange-400 font-semibold">Best {profile.bestScore}</span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <div className="px-3 py-1.5 rounded-xl bg-[#141B29] border border-slate-800 flex items-center gap-1.5 text-xs font-mono-num font-bold text-amber-400">
                <Coins className="w-3.5 h-3.5" />
                {profile.coins}
              </div>
              <button
                onClick={() => {
                  soundEngine.unlock();
                  const nextMute = profile.settings.musicEnabled || profile.settings.sfxEnabled;
                  updateProfile({
                    ...profile,
                    settings: { ...profile.settings, musicEnabled: !nextMute, sfxEnabled: !nextMute },
                  });
                }}
                aria-label="Toggle Audio"
                className="w-9 h-9 rounded-xl bg-[#141B29] border border-slate-800 hover:border-orange-500/50 flex items-center justify-center cursor-pointer"
              >
                {isMuted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-slate-200" />}
              </button>
              <button
                onClick={() => setActiveModal('settings')}
                aria-label="Settings"
                className="w-9 h-9 rounded-xl bg-[#141B29] border border-slate-800 hover:border-orange-500/50 flex items-center justify-center cursor-pointer"
              >
                <Settings className="w-4 h-4 text-slate-200" />
              </button>
            </div>
          </header>

          {inviteToast && (
            <div className="relative z-20 mx-auto mt-3 px-4 py-2 rounded-xl bg-orange-500/20 border border-orange-500/50 text-xs font-semibold text-orange-200">
              {inviteToast}
            </div>
          )}

          {/* Main Content Area */}
          <main className="relative z-10 flex-1 max-w-6xl w-full mx-auto px-4 sm:px-8 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            {/* Left: Title, Mode, Map & Primary CTAs */}
            <div className="lg:col-span-7 space-y-5">
              <div>
                <h1 className="font-display text-3xl sm:text-5xl font-extrabold text-white tracking-tight leading-[1.05] text-balance">
                  BLADE Fight: <span className="text-transparent bg-clip-text bg-gradient-to-r from-orange-400 to-red-500">Endless Survival</span>
                </h1>
                <p className="text-sm text-slate-300 mt-2 max-w-xl">
                  Command orbiting molten blades, evolve devastating weapon combos, defeat colossal titans, and battle rivals across 6 fantasy arenas.
                </p>
              </div>

              {/* Game Mode Selector */}
              <div>
                <div className="text-xs font-semibold text-slate-400 mb-2">Game Mode</div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {GAME_MODES.map((m) => {
                    const Icon = MODE_ICONS[m.icon] || Swords;
                    const active = selectedMode === m.id;
                    return (
                      <button
                        key={m.id}
                        onClick={() => {
                          soundEngine.play('click');
                          setSelectedMode(m.id);
                        }}
                        className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                          active
                            ? 'bg-[#1D273B] border-orange-500 text-white'
                            : 'bg-[#111826]/85 border-slate-800 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        <Icon className="w-4 h-4 mb-1.5" style={{ color: m.accent }} />
                        <div className="text-xs font-bold truncate">{m.shortLabel}</div>
                      </button>
                    );
                  })}
                </div>
                <p className="text-xs text-slate-400 mt-1.5">
                  {GAME_MODES.find((m) => m.id === selectedMode)?.description}
                </p>
              </div>

              {/* Map Selector */}
              <div>
                <div className="text-xs font-semibold text-slate-400 mb-2 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-orange-400" />
                  <span>Arena Map</span>
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {ARENA_MAPS.map((map) => {
                    const active = selectedMap === map.id;
                    return (
                      <button
                        key={map.id}
                        onClick={() => {
                          soundEngine.play('click');
                          setSelectedMap(map.id);
                        }}
                        className={`px-2.5 py-2 rounded-xl border text-center transition cursor-pointer ${
                          active
                            ? 'border-orange-500 bg-[#1B2538] text-white'
                            : 'border-slate-800 bg-[#111826]/85 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <div
                          className="w-full h-2.5 rounded-sm mb-1.5"
                          style={{ backgroundColor: map.bgSecondary, border: `1px solid #${map.accentHex.toString(16).padStart(6, '0')}` }}
                        />
                        <div className="text-[11px] font-semibold truncate">{map.theme}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Primary Action Buttons */}
              <div className="flex flex-wrap gap-3 pt-1">
                <button
                  onClick={handlePlayPrimary}
                  className="flex-1 min-w-[180px] py-3.5 px-6 rounded-xl bg-gradient-to-r from-orange-500 to-red-600 text-white font-display font-bold text-base shadow-lg shadow-orange-950/50 hover:brightness-110 active:scale-[0.99] transition flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Play className="w-5 h-5 fill-current" />
                  <span>Play Now</span>
                </button>

                <button
                  onClick={() => {
                    soundEngine.unlock();
                    soundEngine.play('click');
                    setActiveModal('multiplayer');
                  }}
                  className="flex-1 min-w-[180px] py-3.5 px-5 rounded-xl bg-[#162033] border border-slate-700 hover:border-orange-500/60 text-white font-display font-bold text-base transition flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Globe className="w-5 h-5 text-orange-400" />
                  <span>Multiplayer</span>
                </button>
              </div>
            </div>

            {/* Right: Equipped Warrior Card & Custom Death Message Preview */}
            <div className="lg:col-span-5">
              <div className="bg-[#111826]/90 backdrop-blur-md border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
                <div className="flex items-center gap-4">
                  {activeChar.portrait ? (
                    <img
                      src={activeChar.portrait}
                      alt={activeChar.name}
                      referrerPolicy="no-referrer"
                      className="w-20 h-20 rounded-xl object-cover border border-orange-500/40 shrink-0"
                    />
                  ) : (
                    <div className="w-20 h-20 rounded-xl bg-slate-800 border border-orange-500/40 flex items-center justify-center shrink-0">
                      <Shield className="w-8 h-8 text-orange-400" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="text-xs text-orange-400 font-semibold">Equipped Warrior</div>
                    <div className="font-display text-xl font-bold text-white truncate">{activeChar.name}</div>
                    <div className="text-xs text-slate-400 mt-0.5">{activeChar.perkLabel}</div>
                    <div className="text-[11px] text-slate-400 mt-1 font-mono-num">
                      Skin: {SWORD_SKINS.find((s) => s.id === profile.selectedSkin)?.name}
                    </div>
                  </div>
                </div>

                <div className="bg-[#0B0F17] border border-slate-800 rounded-xl p-3">
                  <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
                    <span>Your Kill Message</span>
                    <button
                      onClick={() => setActiveModal('armory')}
                      className="text-orange-400 hover:underline font-semibold cursor-pointer"
                    >
                      Edit
                    </button>
                  </div>
                  <div className="text-sm font-semibold text-amber-300 truncate">
                    "{profile.deathMessage}"
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="bg-[#161F30] rounded-xl p-2.5">
                    <div className="text-[10px] text-slate-400">Best Score</div>
                    <div className="font-mono-num text-sm font-bold text-white">{profile.bestScore}</div>
                  </div>
                  <div className="bg-[#161F30] rounded-xl p-2.5">
                    <div className="text-[10px] text-slate-400">Total Kills</div>
                    <div className="font-mono-num text-sm font-bold text-rose-400">{profile.totalKills}</div>
                  </div>
                  <div className="bg-[#161F30] rounded-xl p-2.5">
                    <div className="text-[10px] text-slate-400">Bosses Slain</div>
                    <div className="font-mono-num text-sm font-bold text-amber-400">{profile.totalBossKills}</div>
                  </div>
                </div>
              </div>
            </div>
          </main>

          {/* Bottom Icon Navigation Bar (All 7 Requested Menu Sections) */}
          <footer className="relative z-10 border-t border-slate-800/80 bg-[#0B0F17]/85 backdrop-blur-md px-3 sm:px-8 py-2.5">
            <nav className="max-w-4xl mx-auto grid grid-cols-7 gap-1 sm:gap-2">
              {[
                { id: 'play', label: 'Play', icon: Play, action: handlePlayPrimary },
                { id: 'multiplayer', label: 'Multiplayer', icon: Globe, action: () => setActiveModal('multiplayer') },
                { id: 'chars', label: 'Characters', icon: User, action: () => setActiveModal('chars') },
                { id: 'armory', label: 'Weapons', icon: Swords, action: () => setActiveModal('armory') },
                { id: 'shop', label: 'Shop', icon: ShoppingBag, action: () => setActiveModal('shop') },
                { id: 'leaderboard', label: 'Ranks', icon: Trophy, action: () => setActiveModal('leaderboard') },
                { id: 'settings', label: 'Settings', icon: Settings, action: () => setActiveModal('settings') },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      soundEngine.unlock();
                      soundEngine.play('click');
                      item.action();
                    }}
                    className="py-2 px-1 rounded-xl hover:bg-slate-800/70 text-slate-300 hover:text-white flex flex-col items-center justify-center gap-1 transition cursor-pointer"
                  >
                    <Icon className="w-4 h-4 sm:w-5 sm:h-5 text-orange-400" />
                    <span className="text-[10px] sm:text-xs font-semibold truncate max-w-full">{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </footer>
        </div>
      )}

      {/* Multiplayer Room Lobby */}
      {screen === 'lobby' && (
        <RoomLobby
          roomState={roomState}
          localSessionId={roomSessionId}
          onToggleReady={() => multiplayerClient.toggleReady()}
          onStartMatch={() => multiplayerClient.startMatch()}
          onExpandSlots={() => multiplayerClient.expandPrivateSlots()}
          onLeaveRoom={handleLeaveMatch}
          onTriggerAd={triggerRewardedAd}
        />
      )}

      {/* Active Gameplay Canvas + HUD */}
      {screen === 'playing' && (
        <>
          <GameCanvas
            mode={selectedMode}
            mapId={selectedMap}
            localSimRef={localSimRef}
            reducedParticles={profile.settings.reducedParticles}
            orientationPref={profile.settings.orientationPref}
            onHudUpdate={setHud}
            onKillFeed={handleKillFeed}
            onBanner={handleBanner}
            onTogglePause={handleTogglePause}
            onSceneReady={(scene) => {
              sceneRef.current = scene;
            }}
          />
          <InGameHUD
            hud={hud}
            killFeed={killFeed}
            banner={banner}
            paused={paused}
            muted={isMuted}
            onTogglePause={handleTogglePause}
            onToggleMute={() => {
              const nextMute = profile.settings.musicEnabled || profile.settings.sfxEnabled;
              updateProfile({
                ...profile,
                settings: { ...profile.settings, musicEnabled: !nextMute, sfxEnabled: !nextMute },
              });
            }}
            onLeaveMatch={handleLeaveMatch}
          />
        </>
      )}

      {/* Death Screen */}
      {deathData && (
        <DeathScreen
          deathData={deathData}
          bestScore={profile.bestScore}
          isMultiplayer={isMultiplayer}
          onRespawnOrRetry={handleRespawnOrRetry}
          onReturnToRoom={isMultiplayer ? handleReturnToRoom : null}
          onHome={handleLeaveMatch}
        />
      )}

      {/* Modals */}
      {activeModal === 'multiplayer' && (
        <MultiplayerModal
          selectedMode={selectedMode}
          selectedMap={selectedMap}
          onQuickPlay={handleQuickPlay}
          onCreatePublic={handleCreatePublic}
          onCreatePrivate={handleCreatePrivate}
          onJoinCode={handleJoinCode}
          onStartSolo={() => startSoloMatch('solo')}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'chars' && (
        <CharactersModal
          profile={profile}
          onSelectChar={(id) => updateProfile({ ...profile, selectedCharacter: id })}
          onUnlockCharWithCoins={(char) => {
            if (profile.coins < char.unlockCoins) return;
            updateProfile({
              ...profile,
              coins: profile.coins - char.unlockCoins,
              unlockedCharacters: [...profile.unlockedCharacters, char.id],
              selectedCharacter: char.id,
            });
          }}
          onUnlockCharWithAd={(char) => {
            triggerRewardedAd(`Unlock progress for ${char.name}`, () => {
              const cur = (profileRef.current.adProgress?.[char.id] || 0) + 1;
              const unlocked = cur >= char.unlockAds;
              updateProfile({
                ...profileRef.current,
                adProgress: { ...profileRef.current.adProgress, [char.id]: cur },
                unlockedCharacters: unlocked
                  ? Array.from(new Set([...profileRef.current.unlockedCharacters, char.id]))
                  : profileRef.current.unlockedCharacters,
                selectedCharacter: unlocked ? char.id : profileRef.current.selectedCharacter,
              });
            });
          }}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'armory' && (
        <ArmoryAndTauntModal
          profile={profile}
          onSelectSkin={(id) => updateProfile({ ...profile, selectedSkin: id })}
          onUnlockSkinWithCoins={(skin) => {
            if (profile.coins < skin.unlockCoins) return;
            updateProfile({
              ...profile,
              coins: profile.coins - skin.unlockCoins,
              unlockedSkins: [...profile.unlockedSkins, skin.id],
              selectedSkin: skin.id,
            });
          }}
          onUnlockSkinWithAd={(skin) => {
            triggerRewardedAd(`Unlock ${skin.name} sword skin`, () => {
              const cur = (profileRef.current.adProgress?.[skin.id] || 0) + 1;
              const unlocked = cur >= skin.unlockAds;
              updateProfile({
                ...profileRef.current,
                adProgress: { ...profileRef.current.adProgress, [skin.id]: cur },
                unlockedSkins: unlocked
                  ? Array.from(new Set([...profileRef.current.unlockedSkins, skin.id]))
                  : profileRef.current.unlockedSkins,
                selectedSkin: unlocked ? skin.id : profileRef.current.selectedSkin,
              });
            });
          }}
          onSaveDeathMessage={(deathMessage, publicKillAnnounce) => {
            updateProfile({ ...profile, deathMessage, publicKillAnnounce });
            multiplayerClient.updateDeathMessage(deathMessage, publicKillAnnounce);
          }}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'shop' && (
        <ShopModal
          profile={profile}
          onRewardCoins={() => {
            triggerRewardedAd('Claim +150 Gold Coins', () => {
              updateProfile({ ...profileRef.current, coins: profileRef.current.coins + 150 });
              soundEngine.play('coin');
            });
          }}
          onOpenChars={() => setActiveModal('chars')}
          onOpenSkins={() => setActiveModal('armory')}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'leaderboard' && <LeaderboardModal profile={profile} onClose={() => setActiveModal(null)} />}

      {activeModal === 'settings' && (
        <SettingsModal
          profile={profile}
          onUpdateProfile={updateProfile}
          onClose={() => setActiveModal(null)}
        />
      )}

      <AdPreviewModal
        adState={adPreview}
        onComplete={() => {
          const cb = adPreview?.onSuccess;
          setAdPreview(null);
          cb?.();
        }}
        onCancel={() => setAdPreview(null)}
      />
    </div>
  );
}
