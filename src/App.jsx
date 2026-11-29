import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Coins,
  Play,
  Settings,
  ShoppingBag,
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
  SettingsModal,
  ShopModal,
} from './components/Modals.jsx';
import { crazyGames } from './crazygames/CrazyGamesSDK.js';
import { getGratitudeTitle } from './data/gameConfig.js';
import { applyMatchRewards, createDefaultProfile, loadPlayerProfile, savePlayerProfile } from './data/PlayerProfile.js';
import { LocalSimulation } from './systems/LocalSimulation.js';

const HERO_ART_URL = '/src/assets/images/menu_hero_arena_1795857454130.jpg';

export default function App() {
  const [profile, setProfile] = useState(createDefaultProfile);
  const [screen, setScreen] = useState('menu'); // 'menu' | 'playing'
  const [activeModal, setActiveModal] = useState(null); // 'chars' | 'armory' | 'shop' | 'leaderboard' | 'settings'
  const [selectedMap, setSelectedMap] = useState('forest');

  // Game state
  const [hud, setHud] = useState(null);
  const [deathData, setDeathData] = useState(null);
  const [paused, setPaused] = useState(false);
  const [killFeed, setKillFeed] = useState([]);
  const [banner, setBanner] = useState('');
  const [adPreview, setAdPreview] = useState(null);
  const [sdkMuted, setSdkMuted] = useState(false);

  const localSimRef = useRef(null);
  const sceneRef = useRef(null);
  const profileRef = useRef(profile);
  profileRef.current = profile;

  const updateProfile = useCallback((nextProfile) => {
    setProfile(nextProfile);
    soundEngine.applySettings(nextProfile.settings);
    savePlayerProfile(nextProfile);
  }, []);

  // Init CrazyGames SDK & Profile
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

  // Sync lobby/battle music
  useEffect(() => {
    if (screen === 'menu') {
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

  // Start Single-Player Endless Survival
  const startEndlessMatch = useCallback(() => {
    soundEngine.unlock();
    soundEngine.play('roomJoin');

    setDeathData(null);
    setPaused(false);
    setKillFeed([]);

    localSimRef.current = new LocalSimulation({
      mode: 'endless',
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
  }, [profile, selectedMap, updateProfile, handleBanner]);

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
      onError: () => {
        soundEngine.setSdkMuted(Boolean(crazyGames.muteAudio));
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

  const handleLeaveMatch = () => {
    soundEngine.play('click');
    crazyGames.gameplayStop();
    localSimRef.current = null;
    setDeathData(null);
    setPaused(false);
    setScreen('menu');
  };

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
              alt="Blade Fight Arena"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover opacity-45"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0B0F17] via-[#0B0F17]/75 to-[#0B0F17]/70" />
          </div>

          {/* Top Bar */}
          <header className="relative z-10 flex flex-wrap items-center justify-center sm:justify-between gap-2 sm:gap-4 px-3 sm:px-8 py-3 border-b border-slate-800/70 bg-[#0B0F17]/75 backdrop-blur-md text-center">
            <div className="flex items-center justify-center gap-2 sm:gap-3 text-xs text-slate-200 flex-wrap">
              <span className="font-semibold text-white">{profile.username}</span>
              <span className="text-slate-600">·</span>
              <span className="text-slate-300">{getGratitudeTitle(profile.bestScore, profile.totalBossKills)}</span>
              <span className="text-slate-600">·</span>
              <span className="font-mono-num text-orange-400 font-bold">Best {profile.bestScore}</span>
            </div>

            <div className="flex items-center justify-center gap-2 shrink-0">
              <div className="px-3 py-1.5 rounded-xl bg-[#141B29] border border-slate-800 flex items-center justify-center gap-1.5 text-xs font-mono-num font-bold text-amber-400">
                <Coins className="w-3.5 h-3.5" />
                <span>{profile.coins}</span>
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

          {/* Centered Title & Play Button Only */}
          <main className="relative z-10 flex-1 w-full flex flex-col items-center justify-center text-center px-4 py-8">
            <div className="w-full max-w-md mx-auto flex flex-col items-center justify-center gap-6 sm:gap-8">
              <h1 className="font-display text-5xl sm:text-7xl font-extrabold tracking-tight text-white drop-shadow-[0_4px_24px_rgba(0,0,0,0.85)] text-center">
                Blade <span className="text-transparent bg-clip-text bg-gradient-to-r from-orange-400 to-red-500">Fight</span>
              </h1>

              <button
                onClick={startEndlessMatch}
                className="w-full max-w-[260px] py-4 px-8 rounded-2xl bg-gradient-to-r from-orange-500 to-red-600 text-white font-display font-bold text-lg sm:text-xl shadow-xl shadow-orange-950/60 hover:brightness-110 active:scale-[0.98] transition flex items-center justify-center gap-2.5 cursor-pointer"
              >
                <Play className="w-5 h-5 sm:w-6 sm:h-6 fill-current" />
                <span>Play</span>
              </button>
            </div>
          </main>

          {/* Bottom Navigation Bar (Single-Player Sections Only) */}
          <footer className="relative z-10 border-t border-slate-800/80 bg-[#0B0F17]/85 backdrop-blur-md px-2 sm:px-8 py-2.5">
            <nav className="max-w-2xl mx-auto grid grid-cols-5 gap-1 sm:gap-2">
              {[
                { id: 'chars', label: 'Warriors', icon: User, action: () => setActiveModal('chars') },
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
                    className="py-2 px-1 rounded-xl hover:bg-slate-800/70 text-slate-200 hover:text-white flex flex-col items-center justify-center text-center gap-1 transition cursor-pointer"
                  >
                    <Icon className="w-4 h-4 sm:w-5 sm:h-5 text-orange-400" />
                    <span className="text-[11px] sm:text-xs font-semibold truncate max-w-full text-center">{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </footer>
        </div>
      )}

      {/* Active Gameplay Canvas + HUD */}
      {screen === 'playing' && (
        <>
          <GameCanvas
            mode="endless"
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
          onRespawnOrRetry={startEndlessMatch}
          onHome={handleLeaveMatch}
        />
      )}

      {/* Modals */}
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
          selectedMap={selectedMap}
          onSelectMap={(mapId) => setSelectedMap(mapId)}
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
