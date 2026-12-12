import { useEffect, useState } from 'react';
import {
  Award,
  Bot,
  Check,
  Clock,
  Coins,
  Crown,
  Flame,
  Gamepad2,
  Globe,
  Layers,
  Lock,
  Medal,
  MessageSquareQuote,
  Music,
  Play,
  RefreshCw,
  Shield,
  Skull,
  Snowflake,
  Sparkles,
  Swords,
  Trash2,
  Trophy,
  Tv,
  Upload,
  Users,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import {
  ACHIEVEMENTS,
  ARENA_MAPS,
  CHARACTERS,
  GAME_MODES,
  SHOP_UPGRADES,
  SWORD_SHEET_COLS,
  SWORD_SHEET_ROWS,
  SWORD_SKINS,
  SWORD_SPRITE_SHEET_PATH,
  WEAPON_EVOLUTIONS,
  WEAPON_TYPES,
  getRankMeta,
} from '../data/gameConfig.js';
import {
  DEFAULT_DEATH_MESSAGE,
  PRESET_DEATH_MESSAGES,
  sanitizeDeathMessage,
  sanitizeRoomLookup,
  sanitizeUsername,
} from '../utils/sanitize.js';
import { multiplayerClient } from '../multiplayer/MultiplayerClient.js';
import { crazyGames } from '../crazygames/CrazyGamesSDK.js';
import { soundEngine } from '../audio/SoundEngine.js';
import { getLeaderboardEntries } from '../data/LocalLeaderboard.js';

const ICON_MAP = {
  Award,
  Clock,
  Coins,
  Crown,
  Flame,
  Layers,
  Medal,
  Shield,
  Skull,
  Snowflake,
  Sparkles,
  Swords,
  Trophy,
  Zap,
};

function GameIcon({ name, className = 'w-4 h-4', style }) {
  const Icon = ICON_MAP[name] || Swords;
  return <Icon className={className} style={style} />;
}

function formatCoins(n) {
  return Number(n || 0).toLocaleString();
}

function ModalFrame({ title, subtitle, headerRight, icon: Icon, onClose, children, maxW = 'max-w-3xl' }) {
  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-5 [@media(max-height:520px)]:p-2">
      <div className={`w-full ${maxW} max-h-[92dvh] bg-[#111826] border border-slate-700/80 rounded-2xl shadow-2xl flex flex-col overflow-hidden`}>
        <div className="flex items-center justify-between gap-2 px-4 sm:px-5 py-3 sm:py-3.5 [@media(max-height:520px)]:py-2 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            {Icon && (
              <div className="w-9 h-9 rounded-xl bg-orange-500/15 border border-orange-500/30 flex items-center justify-center text-orange-400 shrink-0">
                <Icon className="w-5 h-5" />
              </div>
            )}
            <div className="min-w-0">
              <h2 className="font-display text-lg sm:text-xl font-bold text-white leading-tight truncate">{title}</h2>
              {subtitle && <p className="text-xs text-slate-400 truncate">{subtitle}</p>}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {headerRight}
            <button
              onClick={onClose}
              aria-label="Close"
              className="w-9 h-9 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-300 flex items-center justify-center cursor-pointer transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
        <div className="p-4 sm:p-5 overflow-y-auto custom-scroll flex-1">{children}</div>
      </div>
    </div>
  );
}

function BalanceBadges({ coins, bestScore, onClickCoins }) {
  return (
    <div className="flex items-center gap-1.5">
      {typeof bestScore === 'number' && (
        <div className="px-2.5 py-1 rounded-lg bg-[#161F30] border border-slate-800 flex items-center gap-1 text-xs font-mono-num font-bold text-orange-400">
          <Trophy className="w-3.5 h-3.5" />
          <span>{formatCoins(bestScore)}</span>
        </div>
      )}
      {onClickCoins ? (
        <button
          type="button"
          onClick={onClickCoins}
          title="Open Shop"
          className="px-2.5 py-1 rounded-lg bg-[#161F30] hover:bg-[#1E293D] border border-slate-800 hover:border-amber-500/50 flex items-center gap-1 text-xs font-mono-num font-bold text-amber-400 cursor-pointer transition"
        >
          <Coins className="w-3.5 h-3.5" />
          <span>{formatCoins(coins)}</span>
        </button>
      ) : (
        <div className="px-2.5 py-1 rounded-lg bg-[#161F30] border border-slate-800 flex items-center gap-1 text-xs font-mono-num font-bold text-amber-400">
          <Coins className="w-3.5 h-3.5" />
          <span>{formatCoins(coins)}</span>
        </div>
      )}
    </div>
  );
}

function SwordSpritePreview({ skin, className = 'w-14 h-20' }) {
  const cell = skin?.spriteCell || { row: 1, col: 0 };
  const colPct = SWORD_SHEET_COLS > 1 ? (cell.col / (SWORD_SHEET_COLS - 1)) * 100 : 0;
  const rowPct = SWORD_SHEET_ROWS > 1 ? (cell.row / (SWORD_SHEET_ROWS - 1)) * 100 : 0;
  const edgeHex = `#${(skin?.edgeColor || 0xf59e0b).toString(16).padStart(6, '0')}`;

  return (
    <div
      className={`relative rounded-xl border border-slate-700/80 bg-[#0B0F17] flex items-center justify-center p-1 overflow-hidden shrink-0 ${className}`}
      style={{ boxShadow: `inset 0 0 14px ${edgeHex}28` }}
    >
      <div
        className="h-full aspect-[177/288] bg-no-repeat drop-shadow-[0_2px_6px_rgba(0,0,0,0.65)]"
        style={{
          backgroundImage: `url('${SWORD_SPRITE_SHEET_PATH}')`,
          backgroundSize: `${SWORD_SHEET_COLS * 100}% ${SWORD_SHEET_ROWS * 100}%`,
          backgroundPosition: `${colPct}% ${rowPct}%`,
        }}
      />
    </div>
  );
}

export function CharactersModal({ profile, hasAdblock = false, adNotice = '', onSelectChar, onUnlockCharWithCoins, onUnlockCharWithAd, onClose }) {
  const adProgress = profile.adProgress || {};

  return (
    <ModalFrame
      title="Warriors"
      icon={Shield}
      headerRight={<BalanceBadges coins={profile.coins} bestScore={profile.bestScore} />}
      onClose={onClose}
    >
      {(hasAdblock || adNotice) && (
        <div className="mb-3 px-3 py-2 rounded-xl bg-amber-500/12 border border-amber-500/40 text-xs text-amber-200 flex items-center gap-2">
          <Tv className="w-4 h-4 shrink-0" />
          <span>{hasAdblock ? 'AdBlocker ON' : adNotice}</span>
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {CHARACTERS.map((char) => {
          const unlocked = profile.unlockedCharacters.includes(char.id);
          const selected = profile.selectedCharacter === char.id;
          const colorHex = `#${char.primaryColor.toString(16).padStart(6, '0')}`;
          const adsNeeded = Math.max(1, char.unlockAds || 1);
          const adsWatched = Number(adProgress[`char_${char.id}`] || 0);
          const dmgPct = Math.round(char.bonuses.damageMult * 100);
          const critPct = Math.round(char.bonuses.critChance * 100);

          return (
            <div
              key={char.id}
              className={`rounded-xl p-3.5 border flex flex-col justify-between gap-3 transition ${
                selected
                  ? 'bg-[#1A2438] border-orange-500 shadow-lg shadow-orange-950/25'
                  : 'bg-[#151D2D] border-slate-800 hover:border-slate-700'
              }`}
            >
              <div>
                <div className="flex items-center gap-3 mb-2.5">
                  {char.portrait ? (
                    <img
                      src={char.portrait}
                      alt={char.name}
                      referrerPolicy="no-referrer"
                      className="w-12 h-12 rounded-xl object-cover border border-slate-700 shrink-0"
                    />
                  ) : (
                    <div
                      className="w-12 h-12 rounded-xl border border-slate-700 flex items-center justify-center shrink-0"
                      style={{ backgroundColor: `${colorHex}26`, borderColor: `${colorHex}66` }}
                    >
                      <GameIcon name={char.icon} className="w-6 h-6" style={{ color: colorHex }} />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <GameIcon name={char.icon} className="w-4 h-4 shrink-0" style={{ color: colorHex }} />
                      <span className="font-display font-bold text-sm sm:text-base text-white truncate">{char.name}</span>
                    </div>
                    {!unlocked && char.unlockScore > 0 && (
                      <div className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-[10px] font-mono-num text-orange-400 font-bold">
                        <Trophy className="w-3 h-3" />
                        <span>{formatCoins(char.unlockScore)}</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Compact Icon + Number Stat Row */}
                <div className="grid grid-cols-4 gap-1.5 text-center">
                  <div className="rounded-lg bg-[#0E1420] border border-slate-800/80 py-1.5 px-1 flex flex-col items-center">
                    <Swords className="w-3.5 h-3.5 text-orange-400 mb-0.5" />
                    <span className="font-mono-num text-[11px] font-bold text-white">{char.bonuses.startingSwords}</span>
                  </div>
                  <div className="rounded-lg bg-[#0E1420] border border-slate-800/80 py-1.5 px-1 flex flex-col items-center">
                    <Flame className="w-3.5 h-3.5 text-rose-400 mb-0.5" />
                    <span className="font-mono-num text-[11px] font-bold text-white">{dmgPct}%</span>
                  </div>
                  <div className="rounded-lg bg-[#0E1420] border border-slate-800/80 py-1.5 px-1 flex flex-col items-center">
                    <Zap className="w-3.5 h-3.5 text-sky-400 mb-0.5" />
                    <span className="font-mono-num text-[11px] font-bold text-white">{char.bonuses.speed}</span>
                  </div>
                  <div className="rounded-lg bg-[#0E1420] border border-slate-800/80 py-1.5 px-1 flex flex-col items-center">
                    <Sparkles className="w-3.5 h-3.5 text-purple-400 mb-0.5" />
                    <span className="font-mono-num text-[11px] font-bold text-white">{critPct}%</span>
                  </div>
                </div>
              </div>

              {unlocked ? (
                <button
                  onClick={() => onSelectChar(char.id)}
                  className={`w-full py-2 rounded-lg text-xs font-bold cursor-pointer transition flex items-center justify-center gap-1.5 ${
                    selected
                      ? 'bg-orange-500 text-white'
                      : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                  }`}
                >
                  {selected ? <Check className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  <span>{selected ? 'Equipped' : 'Equip'}</span>
                </button>
              ) : (
                <div className="flex gap-1.5">
                  {char.unlockCoins > 0 && (
                    <button
                      onClick={() => onUnlockCharWithCoins(char)}
                      disabled={profile.coins < char.unlockCoins}
                      className="flex-1 py-2 px-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-mono-num font-bold disabled:opacity-40 cursor-pointer flex items-center justify-center gap-1 transition"
                    >
                      <Coins className="w-3.5 h-3.5 shrink-0" />
                      <span>{formatCoins(char.unlockCoins)}</span>
                    </button>
                  )}
                  {char.unlockAds > 0 && (
                    <button
                      onClick={() => onUnlockCharWithAd(char)}
                      disabled={hasAdblock}
                      className="flex-1 py-2 px-2 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-sky-300 text-xs font-bold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-1 transition"
                    >
                      <Tv className="w-3.5 h-3.5 shrink-0" />
                      <span>{hasAdblock ? 'Off' : adsNeeded > 1 ? `${adsWatched}/${adsNeeded}` : 'Ad'}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </ModalFrame>
  );
}

export function ArenasModal({
  profile,
  hasAdblock = false,
  adNotice = '',
  onSelectMap,
  onUnlockMapWithCoins,
  onUnlockMapWithAd,
  onClose,
}) {
  const unlockedMaps = profile.unlockedMaps || ['deep_moss'];
  const selectedMap = profile.selectedMap || 'deep_moss';
  const adProgress = profile.adProgress || {};

  return (
    <ModalFrame
      title="Arenas"
      subtitle="Select infinite seamless battleground themes"
      icon={Layers}
      headerRight={<BalanceBadges coins={profile.coins} bestScore={profile.bestScore} />}
      onClose={onClose}
    >
      {(hasAdblock || adNotice) && (
        <div className="mb-3 px-3 py-2 rounded-xl bg-amber-500/12 border border-amber-500/40 text-xs text-amber-200 flex items-center gap-2">
          <Tv className="w-4 h-4 shrink-0" />
          <span>{hasAdblock ? 'AdBlocker ON' : adNotice}</span>
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {ARENA_MAPS.map((map) => {
          const unlocked = unlockedMaps.includes(map.id) || map.unlockType === 'free';
          const selected = selectedMap === map.id;
          const adsNeeded = Math.max(1, map.unlockAds || 1);
          const adsWatched = Number(adProgress[`map_${map.id}`] || 0);

          return (
            <div
              key={map.id}
              className={`rounded-xl p-3.5 border flex flex-col justify-between gap-3 transition ${
                selected
                  ? 'bg-[#1A2438] border-orange-500 shadow-lg shadow-orange-950/25 ring-1 ring-orange-500/50'
                  : 'bg-[#151D2D] border-slate-800 hover:border-slate-700'
              }`}
            >
              <div>
                {/* Seamless Texture Tile Preview */}
                <div className="relative w-full h-28 rounded-xl overflow-hidden border border-slate-700/80 mb-2.5 bg-[#0B0F17]">
                  {map.texturePath ? (
                    <div
                      className="w-full h-full"
                      style={{
                        backgroundImage: `url(${map.texturePath})`,
                        backgroundRepeat: 'repeat',
                        backgroundSize: '128px 128px',
                      }}
                    />
                  ) : (
                    <div
                      className="w-full h-full flex items-center justify-center font-display text-xs text-emerald-300 font-bold"
                      style={{ backgroundColor: map.bgPrimary }}
                    >
                      Default Green Arena
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent pointer-events-none" />
                  <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between text-[10px] font-bold">
                    <span className="px-2 py-0.5 rounded-md bg-black/75 border border-white/10 text-emerald-300">
                      {map.theme}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-black/60 text-slate-300 font-mono text-[9px]">
                      Infinite Seamless
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="font-display font-bold text-sm text-white truncate">{map.name}</h3>
                    <p className="text-[11px] text-slate-400 truncate">
                      {map.unlockType === 'free' ? 'Default Battleground' : `${map.theme} Theme`}
                    </p>
                  </div>
                  {map.unlockType === 'free' && (
                    <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-[10px] font-bold shrink-0">
                      Default
                    </span>
                  )}
                </div>
              </div>

              {unlocked ? (
                <button
                  type="button"
                  onClick={() => onSelectMap(map.id)}
                  className={`w-full py-2 rounded-lg text-xs font-bold cursor-pointer transition flex items-center justify-center gap-1.5 ${
                    selected
                      ? 'bg-orange-500 text-white shadow-md'
                      : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                  }`}
                >
                  {selected ? <Check className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  <span>{selected ? 'Equipped Arena' : 'Equip Arena'}</span>
                </button>
              ) : (
                <div className="flex gap-1.5">
                  {map.unlockCoins > 0 && (
                    <button
                      type="button"
                      onClick={() => onUnlockMapWithCoins(map)}
                      disabled={profile.coins < map.unlockCoins}
                      className="flex-1 py-2 px-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-mono-num font-bold disabled:opacity-40 cursor-pointer flex items-center justify-center gap-1 transition"
                    >
                      <Coins className="w-3.5 h-3.5 shrink-0" />
                      <span>{formatCoins(map.unlockCoins)}</span>
                    </button>
                  )}
                  {map.unlockAds > 0 && (
                    <button
                      type="button"
                      onClick={() => onUnlockMapWithAd(map)}
                      disabled={hasAdblock}
                      className="flex-1 py-2 px-2 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-sky-300 text-xs font-bold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-1 transition"
                    >
                      <Tv className="w-3.5 h-3.5 shrink-0" />
                      <span>{hasAdblock ? 'Off' : adsNeeded > 1 ? `${adsWatched}/${adsNeeded}` : 'Ad'}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </ModalFrame>
  );
}

export function ArmoryAndTauntModal({
  profile,
  hasAdblock = false,
  adNotice = '',
  onSelectSkin,
  onUnlockSkinWithCoins,
  onUnlockSkinWithAd,
  onSaveDeathMessage,
  onOpenShop,
  onClose,
}) {
  const [tab, setTab] = useState('skins'); // 'skins' | 'weapons' | 'taunt'
  const [draftMsg, setDraftMsg] = useState(profile.deathMessage || DEFAULT_DEATH_MESSAGE);
  const [publicAnnounce, setPublicAnnounce] = useState(Boolean(profile.publicKillAnnounce));
  const [savedNotice, setSavedNotice] = useState(false);

  const adProgress = profile.adProgress || {};

  const handleSaveTaunt = () => {
    const clean = sanitizeDeathMessage(draftMsg);
    setDraftMsg(clean);
    onSaveDeathMessage(clean, publicAnnounce);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1800);
  };

  return (
    <ModalFrame
      title="Power Swords & Blades"
      subtitle="Upgrade swords for more Power, larger Blade Size, Spin & Crit"
      icon={Swords}
      headerRight={<BalanceBadges coins={profile.coins} onClickCoins={onOpenShop} />}
      onClose={onClose}
    >
      <div className="flex gap-1.5 p-1 bg-[#0B0F17] rounded-xl mb-4 border border-slate-800">
        {[
          { id: 'skins', label: 'Skins', icon: Swords },
          { id: 'weapons', label: 'Styles', icon: Flame },
          { id: 'taunt', label: 'Taunt', icon: MessageSquareQuote },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition cursor-pointer flex items-center justify-center gap-1.5 ${
                tab === t.id ? 'bg-orange-500 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {tab === 'skins' && (
        <>
          {(hasAdblock || adNotice) && (
            <div className="mb-3 px-3 py-2 rounded-xl bg-amber-500/12 border border-amber-500/40 text-xs text-amber-200 flex items-center gap-2">
              <Tv className="w-4 h-4 shrink-0" />
              <span>{hasAdblock ? 'AdBlocker ON' : adNotice}</span>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {SWORD_SKINS.map((skin) => {
              const unlocked = profile.unlockedSkins.includes(skin.id);
              const selected = profile.selectedSkin === skin.id;
              const edgeHex = `#${skin.edgeColor.toString(16).padStart(6, '0')}`;
              const adsNeeded = Math.max(1, skin.unlockAds || 1);
              const adsWatched = Number(adProgress[`skin_${skin.id}`] || 0);
              const dmgBonusPct = Math.round(((skin.bonuses?.damageMult || 1) - 1) * 100);
              const sizeBonusPct = Math.round(((skin.bonuses?.sizeMult || 1) - 1) * 100);
              const critBonusPct = Math.round((skin.bonuses?.critBonus || 0) * 100);
              const spinBonus = skin.bonuses?.spinBonus || 0;

              return (
                <div
                  key={skin.id}
                  className={`rounded-xl p-3 border flex flex-col justify-between gap-2.5 transition ${
                    selected
                      ? 'bg-[#1A2438] border-orange-500 shadow-lg shadow-orange-950/25 ring-1 ring-orange-500/40'
                      : 'bg-[#151D2D] border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <div>
                    <div className="flex items-start gap-2.5 mb-2.5">
                      <SwordSpritePreview skin={skin} className="w-12 h-[72px]" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1 mb-1">
                          <span
                            className="px-1.5 py-0.5 rounded bg-[#0E1420] border border-slate-800 text-[10px] font-mono-num font-bold"
                            style={{ color: edgeHex }}
                          >
                            T{skin.tier || 1}
                          </span>
                          {!unlocked && skin.unlockScore > 0 && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-[10px] font-mono-num text-orange-400 font-bold">
                              <Trophy className="w-2.5 h-2.5" />
                              {formatCoins(skin.unlockScore)}
                            </span>
                          )}
                        </div>
                        <div className="font-display font-bold text-sm text-white leading-snug truncate">
                          {skin.name}
                        </div>
                        <div className="grid grid-cols-2 gap-1 mt-1.5 text-[10px]">
                          <div className="rounded-md bg-[#0E1420] border border-slate-800/80 py-1 px-1.5 flex items-center justify-between">
                            <span className="flex items-center gap-1 text-rose-400 font-bold">
                              <Flame className="w-3 h-3" />
                              PWR
                            </span>
                            <span className="font-mono-num font-bold text-white">+{dmgBonusPct}%</span>
                          </div>
                          <div className="rounded-md bg-[#0E1420] border border-slate-800/80 py-1 px-1.5 flex items-center justify-between">
                            <span className="flex items-center gap-1 text-emerald-400 font-bold">
                              <Swords className="w-3 h-3" />
                              SIZE
                            </span>
                            <span className="font-mono-num font-bold text-white">+{sizeBonusPct}%</span>
                          </div>
                          <div className="rounded-md bg-[#0E1420] border border-slate-800/80 py-1 px-1.5 flex items-center justify-between">
                            <span className="flex items-center gap-1 text-amber-400 font-bold">
                              <Zap className="w-3 h-3" />
                              SPD
                            </span>
                            <span className="font-mono-num font-bold text-white">+{spinBonus.toFixed(1)}</span>
                          </div>
                          <div className="rounded-md bg-[#0E1420] border border-slate-800/80 py-1 px-1.5 flex items-center justify-between">
                            <span className="flex items-center gap-1 text-purple-400 font-bold">
                              <Sparkles className="w-3 h-3" />
                              CRT
                            </span>
                            <span className="font-mono-num font-bold text-white">+{critBonusPct}%</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {unlocked ? (
                    <button
                      onClick={() => onSelectSkin(skin.id)}
                      className={`w-full py-2 rounded-lg text-xs font-bold cursor-pointer flex items-center justify-center gap-1.5 transition ${
                        selected ? 'bg-orange-500 text-white' : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                      }`}
                    >
                      {selected ? <Check className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      <span>{selected ? 'Equipped' : 'Equip Sword'}</span>
                    </button>
                  ) : (
                    <div className="flex gap-1.5">
                      {skin.unlockCoins > 0 && (
                        <button
                          onClick={() => onUnlockSkinWithCoins(skin)}
                          disabled={profile.coins < skin.unlockCoins}
                          className="flex-1 py-1.5 px-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-mono-num font-bold disabled:opacity-40 cursor-pointer flex items-center justify-center gap-1 transition"
                        >
                          <Coins className="w-3.5 h-3.5 shrink-0" />
                          <span>{formatCoins(skin.unlockCoins)}</span>
                        </button>
                      )}
                      {skin.unlockAds > 0 && (
                        <button
                          onClick={() => onUnlockSkinWithAd(skin)}
                          disabled={hasAdblock}
                          className="flex-1 py-1.5 px-2 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-sky-300 text-xs font-bold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-1 transition"
                        >
                          <Tv className="w-3.5 h-3.5 shrink-0" />
                          <span>{hasAdblock ? 'Off' : adsNeeded > 1 ? `${adsWatched}/${adsNeeded}` : 'Ad'}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}

      {tab === 'weapons' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {WEAPON_TYPES.map((w) => (
              <div key={w.id} className="bg-[#151D2D] border border-slate-800 rounded-xl p-3 flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border border-slate-700"
                    style={{ backgroundColor: `${w.color}22` }}
                  >
                    <GameIcon name={w.icon} className="w-4 h-4" style={{ color: w.color }} />
                  </div>
                  <div className="text-sm font-bold text-white truncate">{w.name}</div>
                </div>
                <span className="px-2 py-0.5 rounded bg-[#0E1420] border border-slate-800 text-[11px] font-mono-num font-bold shrink-0" style={{ color: w.color }}>
                  {w.stat}
                </span>
              </div>
            ))}
          </div>
          <div className="pt-2 border-t border-slate-800">
            <h3 className="font-display text-sm font-bold text-orange-400 mb-2.5 flex items-center gap-1.5">
              <Sparkles className="w-4 h-4" />
              <span>Evolutions</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {WEAPON_EVOLUTIONS.map((ev) => (
                <div key={ev.id} className="bg-[#182133] border border-orange-500/30 rounded-xl p-3 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border border-orange-500/30"
                      style={{ backgroundColor: `${ev.color}22` }}
                    >
                      <GameIcon name={ev.icon} className="w-4 h-4" style={{ color: ev.color }} />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-white truncate">{ev.name}</div>
                      <div className="flex items-center gap-1 text-[11px] text-amber-300 font-bold">
                        <Swords className="w-3 h-3" />
                        <span>+</span>
                        <GameIcon name={ev.requires.includes('fire') ? 'Flame' : 'Sparkles'} className="w-3 h-3" />
                      </div>
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-[#0E1420] border border-orange-500/30 text-[11px] font-mono-num font-bold text-orange-300 shrink-0">
                    {ev.stat}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'taunt' && (
        <div className="space-y-4">
          <div className="bg-[#151D2D] border border-slate-800 rounded-xl p-4">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <MessageSquareQuote className="w-4 h-4 text-orange-400" />
                <span>Kill Taunt</span>
              </div>
              <span className="text-[11px] font-mono-num text-slate-400">{draftMsg.length}/50</span>
            </div>

            <input
              type="text"
              maxLength={50}
              value={draftMsg}
              onChange={(e) => setDraftMsg(e.target.value.slice(0, 50))}
              placeholder="Taunt..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0F17] border border-slate-700 focus:border-orange-500 outline-none text-sm text-white mb-3"
            />

            <div className="flex flex-wrap gap-1.5 mb-4">
              {PRESET_DEATH_MESSAGES.map((preset) => (
                <button
                  key={preset}
                  onClick={() => setDraftMsg(preset)}
                  className={`px-2.5 py-1 rounded-lg text-xs border cursor-pointer transition ${
                    draftMsg === preset
                      ? 'bg-orange-500/20 border-orange-500 text-orange-300'
                      : 'bg-[#0B0F17] border-slate-800 text-slate-300 hover:border-slate-600'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-300 mb-4 cursor-pointer">
              <input
                type="checkbox"
                checked={publicAnnounce}
                onChange={(e) => setPublicAnnounce(e.target.checked)}
                className="accent-orange-500 w-4 h-4"
              />
              <Globe className="w-3.5 h-3.5 text-orange-400" />
              <span>Public Kill Feed</span>
            </label>

            <div className="flex items-center gap-2">
              <button
                onClick={handleSaveTaunt}
                className="px-4 py-2 rounded-xl bg-orange-500 hover:bg-orange-400 text-white text-xs font-bold cursor-pointer flex items-center gap-1.5"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{savedNotice ? 'Saved!' : 'Save'}</span>
              </button>
              <button
                onClick={() => {
                  setDraftMsg(DEFAULT_DEATH_MESSAGE);
                  setPublicAnnounce(false);
                  onSaveDeathMessage(DEFAULT_DEATH_MESSAGE, false);
                }}
                className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium cursor-pointer flex items-center gap-1"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </ModalFrame>
  );
}

export function ShopModal({
  profile,
  hasAdblock = false,
  adNotice = '',
  onRewardCoins,
  onBuyUpgradeWithCoins,
  onBuyUpgradeWithAd,
  onOpenChars,
  onOpenSkins,
  onClose,
}) {
  const upgrades = profile.shopUpgrades || {};
  const adProgress = profile.adProgress || {};

  return (
    <ModalFrame
      title="Shop"
      icon={Coins}
      headerRight={<BalanceBadges coins={profile.coins} />}
      onClose={onClose}
    >
      {(hasAdblock || adNotice) && (
        <div className="mb-3 px-3 py-2 rounded-xl bg-amber-500/12 border border-amber-500/40 text-xs text-amber-200 flex items-center gap-2">
          <Tv className="w-4 h-4 shrink-0" />
          <span>{hasAdblock ? 'AdBlocker ON' : adNotice}</span>
        </div>
      )}

      {/* Top Row: Coin Supply + Quick Unlock Shortcuts */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-5">
        <button
          onClick={onRewardCoins}
          disabled={hasAdblock}
          className="sm:col-span-1 bg-gradient-to-br from-[#231F16] to-[#151D2D] border border-amber-500/40 hover:border-amber-400 disabled:opacity-40 rounded-xl p-3.5 flex items-center justify-between gap-3 cursor-pointer transition text-left"
        >
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400 shrink-0">
              <Coins className="w-5 h-5" />
            </div>
            <div>
              <div className="font-display font-bold text-base text-white font-mono-num">+250 Coins</div>
              <div className="text-[11px] text-amber-300 font-bold flex items-center gap-1">
                <Tv className="w-3 h-3" />
                <span>Watch Ad</span>
              </div>
            </div>
          </div>
        </button>

        <button
          onClick={onOpenChars}
          className="bg-[#151D2D] hover:border-orange-500/50 border border-slate-800 rounded-xl p-3.5 flex items-center justify-between cursor-pointer transition"
        >
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-orange-500/15 border border-orange-500/30 flex items-center justify-center text-orange-400">
              <Shield className="w-5 h-5" />
            </div>
            <span className="font-display font-bold text-sm text-white">Warriors</span>
          </div>
          <span className="text-xs font-mono-num font-bold text-slate-400">
            {profile.unlockedCharacters.length}/{CHARACTERS.length}
          </span>
        </button>

        <button
          onClick={onOpenSkins}
          className="bg-[#151D2D] hover:border-orange-500/50 border border-slate-800 rounded-xl p-3.5 flex items-center justify-between cursor-pointer transition"
        >
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400">
              <Swords className="w-5 h-5" />
            </div>
            <span className="font-display font-bold text-sm text-white">Blades</span>
          </div>
          <span className="text-xs font-mono-num font-bold text-slate-400">
            {profile.unlockedSkins.length}/{SWORD_SKINS.length}
          </span>
        </button>
      </div>

      {/* Arena Power Boosts (Steep Tiered Coin or Watch Ad) */}
      <div className="mb-5">
        <h3 className="font-display text-sm font-bold text-slate-200 mb-2.5 flex items-center gap-2">
          <Zap className="w-4 h-4 text-orange-400" />
          <span>Power Boosts</span>
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {SHOP_UPGRADES.map((upg) => {
            const lv = Math.min(upg.maxLevel, Number(upgrades[upg.id] || 0));
            const maxed = lv >= upg.maxLevel;
            const coinCost = maxed ? 0 : upg.coinCosts[lv];
            const adsNeeded = maxed ? 0 : upg.adCosts[lv];
            const adsWatched = Number(adProgress[`upg_${upg.id}`] || 0);

            return (
              <div
                key={upg.id}
                className="rounded-xl p-3.5 bg-[#151D2D] border border-slate-800 flex flex-col justify-between gap-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-orange-500/15 border border-orange-500/30 flex items-center justify-center text-orange-400 shrink-0">
                      <GameIcon name={upg.icon} className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="font-display font-bold text-sm text-white truncate">{upg.name}</div>
                      <div className="flex items-center gap-1 mt-0.5">
                        {Array.from({ length: upg.maxLevel }).map((_, i) => (
                          <span
                            key={i}
                            className={`h-1.5 w-3.5 rounded-full ${i < lv ? 'bg-orange-400' : 'bg-slate-700'}`}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                  <div className="px-2 py-1 rounded-lg bg-[#0E1420] border border-slate-800 text-xs font-mono-num font-bold text-emerald-400 shrink-0">
                    {upg.statBadge}
                  </div>
                </div>

                {maxed ? (
                  <div className="w-full py-2 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-bold flex items-center justify-center gap-1">
                    <Check className="w-3.5 h-3.5" />
                    <span>MAX</span>
                  </div>
                ) : (
                  <div className="flex gap-1.5">
                    <button
                      onClick={() => onBuyUpgradeWithCoins(upg)}
                      disabled={profile.coins < coinCost}
                      className="flex-1 py-2 px-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-mono-num font-bold disabled:opacity-40 cursor-pointer flex items-center justify-center gap-1 transition"
                    >
                      <Coins className="w-3.5 h-3.5 shrink-0" />
                      <span>{formatCoins(coinCost)}</span>
                    </button>
                    <button
                      onClick={() => onBuyUpgradeWithAd(upg)}
                      disabled={hasAdblock}
                      className="flex-1 py-2 px-2 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-sky-300 text-xs font-bold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-1 transition"
                    >
                      <Tv className="w-3.5 h-3.5 shrink-0" />
                      <span>{hasAdblock ? 'Off' : adsNeeded > 1 ? `${adsWatched}/${adsNeeded}` : 'Ad'}</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Achievements: Icon + Name + Numeric Badges Only */}
      <div className="pt-4 border-t border-slate-800">
        <h3 className="font-display text-sm font-bold text-slate-200 mb-2.5 flex items-center gap-2">
          <Award className="w-4 h-4 text-orange-400" />
          <span>Trophies</span>
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {ACHIEVEMENTS.map((ach) => {
            const done = profile.unlockedAchievements.includes(ach.id);
            const cur = Number(profile[ach.metric] || 0);
            const unit = ach.unit || '';
            return (
              <div
                key={ach.id}
                className={`rounded-xl p-3 border flex items-center justify-between gap-2 ${
                  done ? 'bg-emerald-950/25 border-emerald-500/40' : 'bg-[#141B29] border-slate-800'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${
                      done ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300' : 'bg-[#0E1420] border-slate-800 text-orange-400'
                    }`}
                  >
                    <GameIcon name={ach.icon} className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white truncate">{ach.name}</div>
                    <div className="text-[11px] font-mono-num text-slate-400">
                      {Math.min(cur, ach.target)}{unit} / {ach.target}{unit}
                    </div>
                  </div>
                </div>
                <div
                  className={`px-2 py-1 rounded-lg text-xs font-mono-num font-bold flex items-center gap-1 shrink-0 ${
                    done ? 'bg-emerald-500/15 text-emerald-300' : 'bg-amber-500/15 text-amber-300'
                  }`}
                >
                  {done ? <Check className="w-3.5 h-3.5" /> : <Coins className="w-3.5 h-3.5" />}
                  <span>{done ? 'OK' : `+${ach.rewardCoins}`}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </ModalFrame>
  );
}

export function LeaderboardModal({ onClose }) {
  const [metric, setMetric] = useState('bestScore');
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    setEntries(getLeaderboardEntries(metric, 20));
    setLoading(false);
  }, [metric]);

  return (
    <ModalFrame title="Ranks" icon={Trophy} onClose={onClose}>
      <div className="grid grid-cols-4 gap-1.5 p-1 bg-[#0B0F17] rounded-xl mb-4 border border-slate-800">
        {[
          { id: 'bestScore', label: 'Score', icon: Trophy },
          { id: 'bestTime', label: 'Time', icon: Clock },
          { id: 'totalKills', label: 'Kills', icon: Skull },
          { id: 'bossesDefeated', label: 'Bosses', icon: Crown },
        ].map((m) => {
          const Icon = m.icon;
          return (
            <button
              key={m.id}
              onClick={() => setMetric(m.id)}
              className={`py-2 px-2 rounded-lg text-xs font-bold cursor-pointer transition flex items-center justify-center gap-1.5 ${
                metric === m.id ? 'bg-orange-500 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{m.label}</span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-slate-400">...</div>
      ) : entries.length === 0 ? (
        <div className="py-12 text-center text-sm text-slate-400 flex flex-col items-center gap-2">
          <Trophy className="w-8 h-8 text-slate-600" />
          <span>#1 Open</span>
        </div>
      ) : (
        <div className="space-y-2">
          {entries.map((e, i) => {
            const rank = getRankMeta(e.bestScore || 0, e.bossesDefeated || 0);
            const valueText = metric === 'bestTime' ? `${Math.floor((e.bestTime || 0) / 60)}m ${(e.bestTime || 0) % 60}s` : formatCoins(e[metric] ?? 0);
            return (
              <div
                key={`${e.name}_${i}`}
                className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl border ${
                  i === 0 ? 'bg-amber-500/10 border-amber-500/40' : 'bg-[#151D2D] border-slate-800'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-7 flex items-center justify-center shrink-0">
                    {i === 0 ? (
                      <Crown className="w-4 h-4 text-amber-400" />
                    ) : i === 1 ? (
                      <Medal className="w-4 h-4 text-slate-300" />
                    ) : i === 2 ? (
                      <Award className="w-4 h-4 text-amber-600" />
                    ) : (
                      <span className="font-mono-num text-xs font-bold text-slate-500">#{i + 1}</span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-sm font-bold text-white truncate">{e.name}</span>
                    <span
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#0E1420] border border-slate-800 text-[10px] font-bold shrink-0"
                      style={{ color: rank.color }}
                    >
                      <GameIcon name={rank.icon} className="w-3 h-3" />
                      <span>{rank.name}</span>
                    </span>
                  </div>
                </div>
                <div className="font-mono-num text-sm font-bold text-orange-400 shrink-0 flex items-center gap-1">
                  <GameIcon name={metric === 'bestTime' ? 'Clock' : metric === 'totalKills' ? 'Skull' : metric === 'bossesDefeated' ? 'Crown' : 'Trophy'} className="w-3.5 h-3.5 opacity-80" />
                  <span>{valueText}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </ModalFrame>
  );
}

export function SettingsModal({ profile, onUpdateProfile, onClose }) {
  const [nameInput, setNameInput] = useState(profile.username);
  const s = profile.settings;
  const musicMode = !s.musicEnabled ? 'off' : s.musicMode || 'game';
  const customTrackName = s.customMusicName || soundEngine.customTrackName || '';

  const updateSetting = (patch) => {
    onUpdateProfile({
      ...profile,
      settings: { ...s, ...patch },
    });
  };

  const handleUploadMusic = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    soundEngine.unlock();
    const savedName = await soundEngine.setCustomMusicFile(file);
    updateSetting({
      musicEnabled: true,
      musicMode: 'custom',
      customMusicName: savedName || file.name,
    });
  };

  return (
    <ModalFrame title="Settings" subtitle="Audio, performance, and player profile" icon={Volume2} onClose={onClose} maxW="max-w-lg">
      <div className="space-y-4">
        <div className="bg-[#151D2D] border border-slate-800 rounded-xl p-4">
          <label className="block text-xs font-semibold text-slate-300 mb-1.5">Warrior Name</label>
          <div className="flex gap-2">
            <input
              type="text"
              maxLength={16}
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              className="flex-1 px-3 py-2 rounded-lg bg-[#0B0F17] border border-slate-700 text-sm text-white outline-none focus:border-orange-500"
            />
            <button
              onClick={() => onUpdateProfile({ ...profile, username: sanitizeUsername(nameInput), customName: true })}
              className="px-3.5 py-2 rounded-lg bg-orange-500 hover:bg-orange-400 text-white text-xs font-bold cursor-pointer"
            >
              Save
            </button>
          </div>
        </div>

        <div className="bg-[#151D2D] border border-slate-800 rounded-xl p-4 space-y-3">
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-semibold text-white flex items-center gap-1.5">
                <Music className="w-4 h-4 text-orange-400" />
                <span>Gaming Music</span>
              </span>
              <span className="text-[11px] text-slate-400">
                {musicMode === 'custom' ? 'Playing Your Track' : musicMode === 'off' ? 'Muted (Own App Music)' : 'Built-in'}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1.5 bg-[#0B0F17] p-1 rounded-xl border border-slate-800">
              {[
                { id: 'game', label: 'Game' },
                { id: 'custom', label: 'My Music' },
                { id: 'off', label: 'Muted / App' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    soundEngine.unlock();
                    if (opt.id === 'off') {
                      updateSetting({ musicEnabled: false, musicMode: 'off' });
                    } else if (opt.id === 'custom') {
                      updateSetting({ musicEnabled: true, musicMode: 'custom' });
                    } else {
                      updateSetting({ musicEnabled: true, musicMode: 'game' });
                    }
                  }}
                  className={`py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    musicMode === opt.id ? 'bg-orange-500 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Upload Personal Gaming Music Track */}
          <div className="bg-[#0B0F17] border border-slate-800 rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-200 truncate">
                  {customTrackName || 'No custom track selected'}
                </div>
                <div className="text-[10px] text-slate-400">
                  Play your own MP3 / WAV / OGG music while playing
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <label className="px-2.5 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-400 text-white text-xs font-bold flex items-center gap-1 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{customTrackName ? 'Change' : 'Choose'}</span>
                  <input type="file" accept="audio/*" onChange={handleUploadMusic} className="hidden" />
                </label>
                {customTrackName && (
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.clearCustomMusic();
                      updateSetting({ customMusicName: '', musicMode: 'game' });
                    }}
                    aria-label="Remove custom music"
                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-900/60 text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Master Volume */}
          <div className="pt-1">
            <div className="flex items-center justify-between mb-1">
              <span className="text-sm font-semibold text-white">Master Volume</span>
              <span className="text-xs font-mono-num text-orange-400">{Math.round((s.masterVolume ?? 1.0) * 100)}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={s.masterVolume ?? 1.0}
              onChange={(e) => updateSetting({ masterVolume: Number(e.target.value) })}
              className="w-full accent-orange-500 cursor-pointer"
            />
          </div>

          {/* Game Music Volume */}
          <div className="pt-2 border-t border-slate-800">
            <div className="flex items-center justify-between mb-1">
              <span className="text-sm font-semibold text-white">Music Volume</span>
              <span className="text-xs font-mono-num text-orange-400">{Math.round((s.musicVolume ?? 0.55) * 100)}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={s.musicVolume ?? 0.55}
              onChange={(e) => updateSetting({ musicVolume: Number(e.target.value) })}
              className="w-full accent-orange-500 cursor-pointer"
            />
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-slate-800">
            <div>
              <div className="text-sm font-semibold text-white">Only My Sounds</div>
              <div className="text-[11px] text-slate-400">Mute other players&apos; distant sword clashes &amp; hits</div>
            </div>
            <button
              onClick={() => updateSetting({ onlyMySounds: !(s.onlyMySounds ?? true) })}
              className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                (s.onlyMySounds ?? true) ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40' : 'bg-slate-800 text-slate-400'
              }`}
            >
              {(s.onlyMySounds ?? true) ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-slate-800">
            <span className="text-sm font-semibold text-white">Sound Effects Volume</span>
            <span className="text-xs font-mono-num text-orange-400">{Math.round((s.sfxVolume ?? 0.75) * 100)}%</span>
          </div>
          <input
            type="range"
            min="0"
            max="1"
            step="0.05"
            value={s.sfxVolume ?? 0.75}
            onChange={(e) => updateSetting({ sfxVolume: Number(e.target.value) })}
            className="w-full accent-orange-500 cursor-pointer"
          />
        </div>

        <div className="bg-[#151D2D] border border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-sm font-semibold text-white">Reduced Particles</div>
              <div className="text-xs text-slate-400">Improves FPS on low-end mobile devices</div>
            </div>
            <button
              onClick={() => updateSetting({ reducedParticles: !s.reducedParticles })}
              className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                s.reducedParticles ? 'bg-orange-500 text-white' : 'bg-slate-800 text-slate-400'
              }`}
            >
              {s.reducedParticles ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className="flex items-center justify-between pt-1">
            <div>
              <div className="text-sm font-semibold text-white">Arena Layout</div>
              <div className="text-xs text-slate-400">Set before battle starts</div>
            </div>
            <div className="flex gap-1 bg-[#0B0F17] p-1 rounded-lg border border-slate-800">
              {['auto', 'landscape', 'portrait'].map((o) => (
                <button
                  key={o}
                  onClick={() => updateSetting({ orientationPref: o })}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold capitalize cursor-pointer ${
                    s.orientationPref === o ? 'bg-orange-500 text-white' : 'text-slate-400'
                  }`}
                >
                  {o}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="bg-[#0E1420] border border-slate-800 rounded-xl p-3 text-xs text-slate-400 flex items-center justify-between">
          <span>CrazyGames Data Sync: {crazyGames.isDataModuleAvailable() ? 'Active' : 'Local Fallback (Not on CrazyGames)'}</span>
          <span>Controls: WASD / Arrows / Touch Joystick</span>
        </div>
      </div>
    </ModalFrame>
  );
}

export function MultiplayerModal({
  selectedMode,
  selectedMap,
  onQuickPlay,
  onCreatePublic,
  onCreatePrivate,
  onJoinCode,
  onStartSolo,
  onClose,
}) {
  const [rooms, setRooms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [codeInput, setCodeInput] = useState('');
  const [privateSlots, setPrivateSlots] = useState(4);
  const [noRoomPrompt, setNoRoomPrompt] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const refreshRooms = async () => {
    setLoading(true);
    const list = await multiplayerClient.fetchOpenRooms();
    setRooms(list);
    setLoading(false);
  };

  useEffect(() => {
    refreshRooms();
  }, []);

  const handleQuickPlayClick = async () => {
    setErrorMsg('');
    setBusy(true);
    try {
      const joined = await onQuickPlay();
      if (!joined) {
        setNoRoomPrompt(true);
      }
    } catch (e) {
      setErrorMsg(e.message || 'Matchmaking unavailable');
      setNoRoomPrompt(true);
    } finally {
      setBusy(false);
    }
  };

  const handleJoinByCodeClick = async (overrideCode) => {
    const clean = sanitizeRoomLookup(overrideCode ?? codeInput);
    if (!clean) {
      setErrorMsg('Enter a valid room code');
      return;
    }
    setErrorMsg('');
    setBusy(true);
    try {
      const res = await onJoinCode(clean);
      if (res && !res.ok) {
        setErrorMsg(res.error || 'Room not found or already closed');
        await refreshRooms();
      }
    } catch (e) {
      setErrorMsg(e?.message || 'Room not found');
    } finally {
      setBusy(false);
    }
  };

  const handleCreatePublicClick = async () => {
    setErrorMsg('');
    setBusy(true);
    try {
      await onCreatePublic();
    } catch (e) {
      setErrorMsg(e?.message || 'Unable to create public room');
    } finally {
      setBusy(false);
    }
  };

  const handleCreatePrivateClick = async () => {
    setErrorMsg('');
    setBusy(true);
    try {
      await onCreatePrivate(privateSlots);
    } catch (e) {
      setErrorMsg(e?.message || 'Unable to create private room');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalFrame
      title="Multiplayer Arena"
      subtitle={`Mode: ${GAME_MODES.find((m) => m.id === selectedMode)?.name} · Map: ${ARENA_MAPS.find((m) => m.id === selectedMap)?.name}`}
      icon={Globe}
      onClose={onClose}
    >
      {errorMsg && (
        <div className="mb-3 px-3.5 py-2 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300">
          {errorMsg}
        </div>
      )}

      {noRoomPrompt && (
        <div className="mb-4 bg-[#182235] border border-orange-500/40 rounded-xl p-4">
          <div className="text-sm font-bold text-white mb-1">No Open Public Rooms Found</div>
          <p className="text-xs text-slate-300 mb-3">
            Create a new public room (15s wait timer then AI bots fill remaining slots) or jump straight into Solo Bot Mode.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={handleCreatePublicClick}
              disabled={busy}
              className="px-4 py-2 rounded-xl bg-orange-500 hover:bg-orange-400 text-white text-xs font-bold cursor-pointer"
            >
              Create Public Room
            </button>
            <button
              onClick={onStartSolo}
              className="px-4 py-2 rounded-xl bg-sky-500/20 border border-sky-500/40 text-sky-300 text-xs font-bold cursor-pointer"
            >
              Play Solo Bots
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-5">
        <button
          onClick={handleQuickPlayClick}
          disabled={busy}
          className="p-4 rounded-xl bg-gradient-to-r from-orange-500 to-red-600 text-white text-left hover:brightness-110 transition cursor-pointer flex items-center justify-between"
        >
          <div>
            <div className="font-display text-base font-bold">Quick Play</div>
            <div className="text-xs text-orange-100">Join open match or auto-fill bots</div>
          </div>
          <Play className="w-6 h-6 shrink-0" />
        </button>

        <button
          onClick={handleCreatePublicClick}
          disabled={busy}
          className="p-4 rounded-xl bg-[#162033] border border-slate-700 hover:border-orange-500/60 text-left transition cursor-pointer flex items-center justify-between"
        >
          <div>
            <div className="font-display text-base font-bold text-white">Create Public Room</div>
            <div className="text-xs text-slate-400">Up to 10 warriors · 15s matchmaking</div>
          </div>
          <Users className="w-6 h-6 text-orange-400 shrink-0" />
        </button>

        <div className="p-4 rounded-xl bg-[#162033] border border-slate-700 flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between">
            <div>
              <div className="font-display text-base font-bold text-white">Private Room</div>
              <div className="text-xs text-slate-400">Invite friends by code or link</div>
            </div>
            <Lock className="w-5 h-5 text-amber-400" />
          </div>
          <div className="flex items-center gap-2">
            <select
              value={privateSlots}
              onChange={(e) => setPrivateSlots(Number(e.target.value))}
              className="px-2.5 py-2 rounded-lg bg-[#0B0F17] border border-slate-700 text-xs text-white"
            >
              {[1, 2, 3, 4].map((n) => (
                <option key={n} value={n}>{n} Players</option>
              ))}
            </select>
            <button
              onClick={handleCreatePrivateClick}
              disabled={busy}
              className="flex-1 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs cursor-pointer"
            >
              Create Private
            </button>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#162033] border border-slate-700 flex flex-col justify-between gap-2.5">
          <div>
            <div className="font-display text-base font-bold text-white">Join by Room Code</div>
            <div className="text-xs text-slate-400">Enter a friend's room code or ID</div>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !busy) handleJoinByCodeClick();
              }}
              placeholder="CODE"
              maxLength={24}
              className="flex-1 px-3 py-2 rounded-lg bg-[#0B0F17] border border-slate-700 text-xs text-white font-mono-num uppercase outline-none focus:border-orange-500"
            />
            <button
              onClick={() => handleJoinByCodeClick()}
              disabled={busy}
              className="px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs cursor-pointer"
            >
              Join
            </button>
          </div>
        </div>
      </div>

      {/* Active Public Rooms */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <h3 className="font-display text-sm font-bold text-slate-200">Open Public Rooms</h3>
          <button
            onClick={refreshRooms}
            className="text-xs text-slate-400 hover:text-white flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
        </div>

        {loading ? (
          <div className="text-xs text-slate-500 py-4 text-center">Scanning rooms...</div>
        ) : rooms.length === 0 ? (
          <div className="text-xs text-slate-500 py-4 text-center bg-[#0D131E] rounded-xl border border-slate-800">
            No active public rooms right now. Create one above!
          </div>
        ) : (
          <div className="space-y-2">
            {rooms.map((r) => (
              <div
                key={r.roomId}
                className="flex items-center justify-between bg-[#151D2D] border border-slate-800 rounded-xl px-3.5 py-2.5"
              >
                <div>
                  <div className="text-sm font-bold text-white font-mono-num">
                    {r.roomCode || r.roomId} · <span className="text-orange-400 font-sans capitalize">{r.mode.replace('_', ' ')}</span>
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Map: {ARENA_MAPS.find((m) => m.id === r.mapId)?.name || r.mapId} · {r.phase}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-xs font-mono-num text-slate-300">{r.clients}/{r.maxClients}</span>
                  <button
                    onClick={() => handleJoinByCodeClick(r.roomCode || r.roomId)}
                    disabled={busy}
                    className="px-3 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-400 text-white text-xs font-bold cursor-pointer"
                  >
                    Join
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </ModalFrame>
  );
}

export function AdPreviewModal({ adState, onComplete, onCancel }) {
  const [secondsLeft, setSecondsLeft] = useState(3);

  useEffect(() => {
    if (!adState) return;
    setSecondsLeft(3);
    const id = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(id);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [adState]);

  if (!adState) return null;

  return (
    <div className="fixed inset-0 z-[60] bg-black/90 flex items-center justify-center p-4">
      <div className="w-full max-w-sm bg-[#111826] border border-sky-500/40 rounded-2xl p-6 text-center shadow-2xl">
        <Tv className="w-10 h-10 text-sky-400 mx-auto mb-3" />
        <h3 className="font-display text-lg font-bold text-white mb-1">Rewarded Sponsor Preview</h3>
        <p className="text-xs text-slate-400 mb-4">
          {adState.label} (CrazyGames Ad SDK fallback preview outside CrazyGames portal)
        </p>

        <div className="py-4 mb-4 rounded-xl bg-[#0B0F17] border border-slate-800 font-mono-num text-2xl font-bold text-amber-400">
          {secondsLeft > 0 ? `${secondsLeft}s` : 'Reward Ready!'}
        </div>

        <div className="flex gap-2">
          <button
            onClick={onCancel}
            className="flex-1 py-2.5 rounded-xl bg-slate-800 text-slate-300 text-xs font-semibold cursor-pointer"
          >
            Cancel
          </button>
          <button
            disabled={secondsLeft > 0}
            onClick={onComplete}
            className="flex-1 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 text-xs font-bold cursor-pointer"
          >
            Claim Reward
          </button>
        </div>
      </div>
    </div>
  );
}
