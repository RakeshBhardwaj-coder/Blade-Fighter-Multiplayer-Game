import { useEffect, useState } from 'react';
import {
  Award,
  Bot,
  Check,
  Coins,
  Crown,
  Flame,
  Gamepad2,
  Globe,
  Lock,
  MessageSquareQuote,
  Music,
  Play,
  RefreshCw,
  Shield,
  Sparkles,
  Swords,
  Trash2,
  Trophy,
  Tv,
  Upload,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import {
  ACHIEVEMENTS,
  ARENA_MAPS,
  CHARACTERS,
  GAME_MODES,
  SWORD_SKINS,
  WEAPON_EVOLUTIONS,
  WEAPON_TYPES,
  getGratitudeTitle,
} from '../data/gameConfig.js';
import {
  DEFAULT_DEATH_MESSAGE,
  PRESET_DEATH_MESSAGES,
  containsProfanity,
  sanitizeDeathMessage,
  sanitizeRoomLookup,
  sanitizeUsername,
} from '../utils/sanitize.js';
import { multiplayerClient } from '../multiplayer/MultiplayerClient.js';
import { crazyGames } from '../crazygames/CrazyGamesSDK.js';
import { soundEngine } from '../audio/SoundEngine.js';

function ModalFrame({ title, subtitle, icon: Icon, onClose, children, maxW = 'max-w-3xl' }) {
  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5">
      <div className={`w-full ${maxW} max-h-[90vh] bg-[#111826] border border-slate-700/80 rounded-2xl shadow-2xl flex flex-col overflow-hidden`}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-3">
            {Icon && (
              <div className="w-9 h-9 rounded-xl bg-orange-500/15 border border-orange-500/30 flex items-center justify-center text-orange-400">
                <Icon className="w-5 h-5" />
              </div>
            )}
            <div>
              <h2 className="font-display text-lg sm:text-xl font-bold text-white leading-tight">{title}</h2>
              {subtitle && <p className="text-xs text-slate-400">{subtitle}</p>}
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-300 flex items-center justify-center cursor-pointer transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto custom-scroll flex-1">{children}</div>
      </div>
    </div>
  );
}

export function CharactersModal({ profile, hasAdblock = false, adNotice = '', onSelectChar, onUnlockCharWithCoins, onUnlockCharWithAd, onClose }) {
  return (
    <ModalFrame
      title="Warriors"
      subtitle={`Best Score ${profile.bestScore} · Coins ${profile.coins}`}
      icon={Shield}
      onClose={onClose}
    >
      {(hasAdblock || adNotice) && (
        <div className="mb-3 px-3 py-2 rounded-xl bg-amber-500/12 border border-amber-500/40 text-xs text-amber-200">
          {hasAdblock ? 'Rewarded video unlocks are disabled while AdBlocker is enabled. Unlock with Coins or Score.' : adNotice}
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {CHARACTERS.map((char) => {
          const unlocked = profile.unlockedCharacters.includes(char.id);
          const selected = profile.selectedCharacter === char.id;

          return (
            <div
              key={char.id}
              className={`rounded-xl p-3.5 border flex flex-col justify-between gap-3 transition ${
                selected
                  ? 'bg-[#1A2438] border-orange-500'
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
                      className="w-14 h-14 rounded-xl object-cover border border-slate-700 shrink-0"
                    />
                  ) : (
                    <div
                      className="w-14 h-14 rounded-xl border border-slate-700 flex items-center justify-center shrink-0"
                      style={{ backgroundColor: `#${char.primaryColor.toString(16).padStart(6, '0')}22` }}
                    >
                      <Swords className="w-6 h-6 text-orange-400" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="font-display font-bold text-base text-white truncate">{char.name}</div>
                    <div className="text-[11px] text-slate-400">{char.title}</div>
                  </div>
                </div>
                <p className="text-xs text-slate-300 mb-2">{char.perkLabel}</p>
                <div className="text-[11px] text-slate-400 font-mono-num">
                  BLADES {char.bonuses.startingSwords} · SPD {char.bonuses.speed} · CRIT {Math.round(char.bonuses.critChance * 100)}%
                </div>
              </div>

              {unlocked ? (
                <button
                  onClick={() => onSelectChar(char.id)}
                  className={`w-full py-2 rounded-lg text-xs font-bold cursor-pointer transition ${
                    selected
                      ? 'bg-orange-500 text-white'
                      : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                  }`}
                >
                  {selected ? 'Equipped' : 'Select Warrior'}
                </button>
              ) : (
                <div className="flex flex-col gap-1.5">
                  {char.unlockScore > 0 && (
                    <div className="text-[11px] text-slate-400">
                      Unlock free at <span className="text-orange-400 font-mono-num font-bold">{char.unlockScore}</span> Score
                    </div>
                  )}
                  <div className="flex gap-1.5">
                    {char.unlockCoins > 0 && (
                      <button
                        onClick={() => onUnlockCharWithCoins(char)}
                        disabled={profile.coins < char.unlockCoins}
                        className="flex-1 py-2 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-300 text-xs font-bold disabled:opacity-40 cursor-pointer flex items-center justify-center gap-1"
                      >
                        <Coins className="w-3.5 h-3.5" />
                        {char.unlockCoins}
                      </button>
                    )}
                    {char.unlockAds > 0 && (
                      <button
                        onClick={() => onUnlockCharWithAd(char)}
                        disabled={hasAdblock}
                        className="flex-1 py-2 rounded-lg bg-sky-500/15 border border-sky-500/40 text-sky-300 text-xs font-bold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-1"
                      >
                        <Tv className="w-3.5 h-3.5" />
                        {hasAdblock ? 'Ad Blocked' : 'Watch Ad'}
                      </button>
                    )}
                  </div>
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
  onClose,
}) {
  const [tab, setTab] = useState('skins'); // 'skins' | 'weapons' | 'taunt'
  const [draftMsg, setDraftMsg] = useState(profile.deathMessage || DEFAULT_DEATH_MESSAGE);
  const [publicAnnounce, setPublicAnnounce] = useState(Boolean(profile.publicKillAnnounce));
  const [savedNotice, setSavedNotice] = useState(false);

  const profanityFlag = containsProfanity(draftMsg);

  const handleSaveTaunt = () => {
    const clean = sanitizeDeathMessage(draftMsg);
    setDraftMsg(clean);
    onSaveDeathMessage(clean, publicAnnounce);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1800);
  };

  return (
    <ModalFrame title="Blades & Kill Taunts" subtitle="Sword skins, weapon mechanics, and custom death messages" icon={Swords} onClose={onClose}>
      <div className="flex gap-1.5 p-1 bg-[#0B0F17] rounded-xl mb-4 border border-slate-800">
        {[
          { id: 'skins', label: 'Sword Skins' },
          { id: 'weapons', label: 'Blades & Evos' },
          { id: 'taunt', label: 'Death Message' },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold transition cursor-pointer ${
              tab === t.id ? 'bg-orange-500 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'skins' && (
        <>
          {(hasAdblock || adNotice) && (
            <div className="mb-3 px-3 py-2 rounded-xl bg-amber-500/12 border border-amber-500/40 text-xs text-amber-200">
              {hasAdblock ? 'Rewarded video unlocks are disabled while AdBlocker is enabled. Unlock using Coins.' : adNotice}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {SWORD_SKINS.map((skin) => {
            const unlocked = profile.unlockedSkins.includes(skin.id);
            const selected = profile.selectedSkin === skin.id;
            const edgeHex = `#${skin.edgeColor.toString(16).padStart(6, '0')}`;
            const bladeHex = `#${skin.bladeColor.toString(16).padStart(6, '0')}`;
            return (
              <div
                key={skin.id}
                className={`rounded-xl p-3.5 border flex flex-col justify-between gap-3 ${
                  selected ? 'bg-[#1A2438] border-orange-500' : 'bg-[#151D2D] border-slate-800'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div
                    className="w-11 h-11 rounded-lg border border-slate-700 flex items-center justify-center"
                    style={{ background: `linear-gradient(135deg, ${bladeHex}, ${edgeHex})` }}
                  >
                    <Swords className="w-5 h-5 text-slate-950" />
                  </div>
                  <div>
                    <div className="font-display font-bold text-sm text-white">{skin.name}</div>
                    <div className="text-[11px] text-slate-400">
                      {unlocked ? 'Unlocked' : skin.unlockScore > 0 ? `Score ${skin.unlockScore}` : 'Coins / Video'}
                    </div>
                  </div>
                </div>
                {unlocked ? (
                  <button
                    onClick={() => onSelectSkin(skin.id)}
                    className={`w-full py-2 rounded-lg text-xs font-bold cursor-pointer ${
                      selected ? 'bg-orange-500 text-white' : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                    }`}
                  >
                    {selected ? 'Equipped' : 'Equip Skin'}
                  </button>
                ) : (
                  <div className="flex gap-1.5">
                    {skin.unlockCoins > 0 && (
                      <button
                        onClick={() => onUnlockSkinWithCoins(skin)}
                        disabled={profile.coins < skin.unlockCoins}
                        className="flex-1 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-300 text-xs font-bold disabled:opacity-40 cursor-pointer flex items-center justify-center gap-1"
                      >
                        <Coins className="w-3.5 h-3.5" />
                        {skin.unlockCoins}
                      </button>
                    )}
                    {skin.unlockAds > 0 && (
                      <button
                        onClick={() => onUnlockSkinWithAd(skin)}
                        disabled={hasAdblock}
                        className="flex-1 py-1.5 rounded-lg bg-sky-500/15 border border-sky-500/40 text-sky-300 text-xs font-bold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-1"
                      >
                        <Tv className="w-3.5 h-3.5" />
                        {hasAdblock ? 'Ad Blocked' : 'Watch Ad'}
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
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {WEAPON_TYPES.map((w) => (
              <div key={w.id} className="bg-[#151D2D] border border-slate-800 rounded-xl p-3 flex items-start gap-2.5">
                <span className="w-3 h-3 rounded-sm mt-1 shrink-0" style={{ backgroundColor: w.color }} />
                <div>
                  <div className="text-sm font-bold text-white">{w.name}</div>
                  <div className="text-xs text-slate-400">{w.desc}</div>
                </div>
              </div>
            ))}
          </div>
          <div className="pt-2 border-t border-slate-800">
            <h3 className="font-display text-sm font-bold text-orange-400 mb-2 flex items-center gap-1.5">
              <Sparkles className="w-4 h-4" />
              Weapon Evolutions
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {WEAPON_EVOLUTIONS.map((ev) => (
                <div key={ev.id} className="bg-[#182133] border border-orange-500/30 rounded-xl p-3">
                  <div className="text-sm font-bold text-white">{ev.name}</div>
                  <div className="text-[11px] text-amber-300 mb-1">Requires: {ev.requires.join(' + ')}</div>
                  <div className="text-xs text-slate-300">{ev.desc}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'taunt' && (
        <div className="space-y-4">
          <div className="bg-[#151D2D] border border-slate-800 rounded-xl p-4">
            <div className="flex items-center gap-2 text-sm font-bold text-white mb-1">
              <MessageSquareQuote className="w-4 h-4 text-orange-400" />
              <span>Your Custom Death Message</span>
            </div>
            <p className="text-xs text-slate-400 mb-3">
              Shown directly on the death screen of players you eliminate in Battle Arena (max 50 characters).
            </p>

            <input
              type="text"
              maxLength={50}
              value={draftMsg}
              onChange={(e) => setDraftMsg(e.target.value.slice(0, 50))}
              placeholder="Write your custom message..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0F17] border border-slate-700 focus:border-orange-500 outline-none text-sm text-white mb-2"
            />

            <div className="flex items-center justify-between text-[11px] text-slate-400 mb-3">
              <span>{profanityFlag ? 'Filtered words will revert to default.' : 'HTML/scripts automatically stripped.'}</span>
              <span className="font-mono-num">{draftMsg.length}/50</span>
            </div>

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

            <label className="flex items-center gap-2.5 text-xs text-slate-300 mb-4 cursor-pointer">
              <input
                type="checkbox"
                checked={publicAnnounce}
                onChange={(e) => setPublicAnnounce(e.target.checked)}
                className="accent-orange-500 w-4 h-4"
              />
              <span>Also show my taunt in the public kill feed (off = victim only)</span>
            </label>

            <div className="flex items-center gap-2">
              <button
                onClick={handleSaveTaunt}
                className="px-4 py-2 rounded-xl bg-orange-500 hover:bg-orange-400 text-white text-xs font-bold cursor-pointer flex items-center gap-1.5"
              >
                {savedNotice ? <Check className="w-3.5 h-3.5" /> : null}
                <span>{savedNotice ? 'Saved!' : 'Save Message'}</span>
              </button>
              <button
                onClick={() => {
                  setDraftMsg(DEFAULT_DEATH_MESSAGE);
                  setPublicAnnounce(false);
                  onSaveDeathMessage(DEFAULT_DEATH_MESSAGE, false);
                }}
                className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium cursor-pointer"
              >
                Reset to Default
              </button>
            </div>
          </div>
        </div>
      )}
    </ModalFrame>
  );
}

export function ShopModal({ profile, hasAdblock = false, adNotice = '', onRewardCoins, onOpenChars, onOpenSkins, onClose }) {
  return (
    <ModalFrame title="Arena Shop" subtitle={`Balance: ${profile.coins} Coins`} icon={Coins} onClose={onClose}>
      {(hasAdblock || adNotice) && (
        <div className="mb-3 px-3 py-2 rounded-xl bg-amber-500/12 border border-amber-500/40 text-xs text-amber-200">
          {hasAdblock ? 'Rewarded video supply is disabled while AdBlocker is enabled.' : adNotice}
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="bg-gradient-to-br from-[#1B253A] to-[#131A29] border border-amber-500/40 rounded-xl p-4 flex flex-col justify-between gap-4">
          <div>
            <div className="text-xs font-bold text-amber-400 mb-1">REWARDED SUPPLY</div>
            <div className="font-display text-xl font-bold text-white mb-1">+150 Gold Coins</div>
            <p className="text-xs text-slate-300">Watch a short sponsored video to claim 150 coins for warriors and blade skins.</p>
          </div>
          <button
            onClick={onRewardCoins}
            disabled={hasAdblock}
            className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
          >
            <Tv className="w-4 h-4" />
            {hasAdblock ? 'Unavailable (AdBlocker)' : 'Watch Ad (+150 Coins)'}
          </button>
        </div>

        <div className="bg-[#151D2D] border border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-3">
          <div>
            <div className="font-display text-lg font-bold text-white mb-1">Unlock Warriors & Skins</div>
            <p className="text-xs text-slate-400">Spend earned coins or high-score milestones to unlock new heroes and molten sword styles.</p>
          </div>
          <div className="flex gap-2">
            <button onClick={onOpenChars} className="flex-1 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white cursor-pointer">
              Warriors
            </button>
            <button onClick={onOpenSkins} className="flex-1 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white cursor-pointer">
              Sword Skins
            </button>
          </div>
        </div>
      </div>

      <div className="mt-5 pt-4 border-t border-slate-800">
        <h3 className="font-display text-sm font-bold text-slate-200 mb-3 flex items-center gap-2">
          <Award className="w-4 h-4 text-orange-400" />
          Achievements
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {ACHIEVEMENTS.map((ach) => {
            const done = profile.unlockedAchievements.includes(ach.id);
            const cur = Number(profile[ach.metric] || 0);
            return (
              <div
                key={ach.id}
                className={`rounded-xl p-3 border flex items-center justify-between gap-2 ${
                  done ? 'bg-emerald-950/25 border-emerald-500/40' : 'bg-[#141B29] border-slate-800'
                }`}
              >
                <div>
                  <div className="text-xs font-bold text-white">{ach.name}</div>
                  <div className="text-[11px] text-slate-400">{ach.desc}</div>
                </div>
                <div className="text-right shrink-0">
                  <div className={`text-xs font-mono-num font-bold ${done ? 'text-emerald-400' : 'text-amber-400'}`}>
                    {done ? 'Claimed' : `+${ach.rewardCoins} C`}
                  </div>
                  {!done && (
                    <div className="text-[10px] font-mono-num text-slate-500">
                      {Math.min(cur, ach.target)}/{ach.target}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </ModalFrame>
  );
}

export function LeaderboardModal({ profile, onClose }) {
  const [metric, setMetric] = useState('bestScore');
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetch(`/api/leaderboard?metric=${metric}&limit=20`)
      .then((r) => r.json())
      .then((data) => {
        if (active) {
          setEntries(data.entries || []);
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [metric]);

  const myTitle = getGratitudeTitle(profile.bestScore, profile.totalBossKills);

  return (
    <ModalFrame title="Hall of Blades" subtitle={`Your Rank Title: ${myTitle}`} icon={Trophy} onClose={onClose}>
      <div className="flex flex-wrap gap-1.5 p-1 bg-[#0B0F17] rounded-xl mb-4 border border-slate-800">
        {[
          { id: 'bestScore', label: 'Highest Score' },
          { id: 'bestTime', label: 'Longest Time' },
          { id: 'totalKills', label: 'Total Kills' },
          { id: 'bossesDefeated', label: 'Bosses Slain' },
        ].map((m) => (
          <button
            key={m.id}
            onClick={() => setMetric(m.id)}
            className={`flex-1 py-2 px-2.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition ${
              metric === m.id ? 'bg-orange-500 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-slate-400">Loading server rankings...</div>
      ) : entries.length === 0 ? (
        <div className="py-12 text-center text-sm text-slate-400">
          No matches recorded yet. Enter the arena to claim Rank #1!
        </div>
      ) : (
        <div className="space-y-2">
          {entries.map((e, i) => (
            <div
              key={`${e.name}_${i}`}
              className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl border ${
                i === 0 ? 'bg-amber-500/10 border-amber-500/40' : 'bg-[#151D2D] border-slate-800'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="font-mono-num text-sm font-bold w-6 text-slate-400">#{i + 1}</span>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-white truncate flex items-center gap-1.5">
                    {i === 0 && <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                    <span className="truncate">{e.name}</span>
                  </div>
                  <div className="text-[11px] text-slate-400">{e.title}</div>
                </div>
              </div>
              <div className="font-mono-num text-sm font-bold text-orange-400 shrink-0">
                {metric === 'bestTime' ? `${Math.floor(e.bestTime / 60)}m ${e.bestTime % 60}s` : e[metric] ?? 0}
              </div>
            </div>
          ))}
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
              onClick={() => onUpdateProfile({ ...profile, username: sanitizeUsername(nameInput) })}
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

          <input
            type="range"
            min="0"
            max="1"
            step="0.05"
            value={s.musicVolume}
            onChange={(e) => updateSetting({ musicVolume: Number(e.target.value) })}
            className="w-full accent-orange-500"
          />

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

          <div className="flex items-center justify-between pt-1">
            <span className="text-sm font-semibold text-white">Sound Effects</span>
            <button
              onClick={() => updateSetting({ sfxEnabled: !s.sfxEnabled })}
              className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                s.sfxEnabled ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40' : 'bg-slate-800 text-slate-400'
              }`}
            >
              {s.sfxEnabled ? 'ON' : 'OFF'}
            </button>
          </div>
          <input
            type="range"
            min="0"
            max="1"
            step="0.05"
            value={s.sfxVolume}
            onChange={(e) => updateSetting({ sfxVolume: Number(e.target.value) })}
            className="w-full accent-orange-500"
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
