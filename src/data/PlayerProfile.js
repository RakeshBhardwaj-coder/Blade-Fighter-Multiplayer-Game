import { crazyGames } from '../crazygames/CrazyGamesSDK.js';
import { ACHIEVEMENTS, ARENA_MAPS, CHARACTERS, SWORD_SKINS } from './gameConfig.js';
import {
  DEFAULT_CUSTOM_FACE_CONFIG,
  STARTER_UNLOCKED_EMOJIS,
  STARTER_UNLOCKED_EYES,
  STARTER_UNLOCKED_FACES,
} from '../systems/FaceCustomizer.js';
import { DEFAULT_DEATH_MESSAGE, sanitizeDeathMessage, sanitizeUsername } from '../utils/sanitize.js';

const PROFILE_STORAGE_KEY = 'blade_fight_profile_v1';
const DEFAULT_MAP_ID = ARENA_MAPS[0]?.id || 'deep_moss';
const VALID_MAP_IDS = new Set(ARENA_MAPS.map((m) => m.id));

function resolveValidMapId(mapId) {
  return VALID_MAP_IDS.has(mapId) ? mapId : DEFAULT_MAP_ID;
}

function filterValidMapIds(mapIds) {
  return Array.from(new Set([DEFAULT_MAP_ID, ...(Array.isArray(mapIds) ? mapIds : [])])).filter((id) =>
    VALID_MAP_IDS.has(id)
  );
}

export function createDefaultProfile() {
  const base = {
    username: `Blade${Math.floor(100 + Math.random() * 899)}`,
    customName: false,
    coins: 250,
    xp: 0,
    accountLevel: 1,
    bestScore: 0,
    bestTime: 0,
    bestKills: 0,
    totalKills: 0,
    totalBossKills: 0,
    totalPvpKills: 0,
    maxBlades: 2,
    matchesPlayed: 0,
    selectedCharacter: 'crimson_knight',
    selectedSkin: 'molten_edge',
    selectedMap: DEFAULT_MAP_ID,
    unlockedCharacters: ['crimson_knight'],
    unlockedSkins: ['molten_edge'],
    unlockedMaps: [DEFAULT_MAP_ID],
    unlockedFaces: [...STARTER_UNLOCKED_FACES],
    unlockedEyes: [...STARTER_UNLOCKED_EYES],
    unlockedEmojis: [...STARTER_UNLOCKED_EMOJIS],
    purchasedCustomization: { faces: [], eyes: [], emojis: [] },
    adProgress: {},
    shopUpgrades: { forge: 0, blades: 0, boots: 0, crit: 0 },
    customFace: { ...DEFAULT_CUSTOM_FACE_CONFIG },
    unlockedAchievements: [],
    deathMessage: DEFAULT_DEATH_MESSAGE,
    publicKillAnnounce: false,
    settings: {
      musicEnabled: true,
      sfxEnabled: true,
      musicMode: 'game', // 'game' | 'custom' | 'off'
      customMusicName: '',
      onlyMySounds: true,
      masterVolume: 1.0,
      musicVolume: 0.55,
      sfxVolume: 0.75,
      reducedParticles: false,
      orientationPref: 'auto',
    },
  };
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return {
            ...base,
            ...parsed,
            selectedMap: resolveValidMapId(parsed.selectedMap),
            unlockedMaps: filterValidMapIds(parsed.unlockedMaps),
            unlockedFaces: Array.from(
              new Set([
                ...STARTER_UNLOCKED_FACES,
                ...(Array.isArray(parsed.unlockedFaces) ? parsed.unlockedFaces : []),
                ...(parsed.customFace?.enabled && typeof parsed.customFace.faceIndex === 'number'
                  ? [parsed.customFace.faceIndex]
                  : []),
              ])
            ),
            unlockedEyes: Array.from(
              new Set([
                ...STARTER_UNLOCKED_EYES,
                ...(Array.isArray(parsed.unlockedEyes) ? parsed.unlockedEyes : []),
                ...(parsed.customFace?.enabled && typeof parsed.customFace.eyeIndex === 'number'
                  ? [parsed.customFace.eyeIndex]
                  : []),
              ])
            ),
            unlockedEmojis: Array.from(
              new Set([
                ...STARTER_UNLOCKED_EMOJIS,
                ...(Array.isArray(parsed.unlockedEmojis) ? parsed.unlockedEmojis : []),
                ...(parsed.customFace?.enabled && typeof parsed.customFace.mouthIndex === 'number'
                  ? [parsed.customFace.mouthIndex]
                  : []),
              ])
            ),
            purchasedCustomization: {
              faces: Array.isArray(parsed.purchasedCustomization?.faces) ? parsed.purchasedCustomization.faces : [],
              eyes: Array.isArray(parsed.purchasedCustomization?.eyes) ? parsed.purchasedCustomization.eyes : [],
              emojis: Array.isArray(parsed.purchasedCustomization?.emojis) ? parsed.purchasedCustomization.emojis : [],
            },
            username: parsed.username ? sanitizeUsername(parsed.username) : base.username,
            customName: Boolean(parsed.customName),
            shopUpgrades: { ...base.shopUpgrades, ...(parsed.shopUpgrades || {}) },
            customFace: { ...base.customFace, ...(parsed.customFace || {}) },
            adProgress: parsed.adProgress || {},
            settings: { ...base.settings, ...(parsed.settings || {}) },
          };
        }
      }
    }
  } catch {}
  return base;
}

export async function loadPlayerProfile() {
  const base = createDefaultProfile();
  try {
    const raw = await crazyGames.dataGetItem(PROFILE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const merged = {
        ...base,
        ...parsed,
        settings: { ...base.settings, ...(parsed.settings || {}) },
        unlockedCharacters: Array.from(new Set([...base.unlockedCharacters, ...(parsed.unlockedCharacters || [])])),
        unlockedSkins: Array.from(new Set([...base.unlockedSkins, ...(parsed.unlockedSkins || [])])),
        unlockedMaps: filterValidMapIds([...base.unlockedMaps, ...(parsed.unlockedMaps || [])]),
        unlockedFaces: Array.from(
          new Set([
            ...STARTER_UNLOCKED_FACES,
            ...base.unlockedFaces,
            ...(Array.isArray(parsed.unlockedFaces) ? parsed.unlockedFaces : []),
            ...(parsed.customFace?.enabled && typeof parsed.customFace.faceIndex === 'number'
              ? [parsed.customFace.faceIndex]
              : []),
          ])
        ),
        unlockedEyes: Array.from(
          new Set([
            ...STARTER_UNLOCKED_EYES,
            ...base.unlockedEyes,
            ...(Array.isArray(parsed.unlockedEyes) ? parsed.unlockedEyes : []),
            ...(parsed.customFace?.enabled && typeof parsed.customFace.eyeIndex === 'number'
              ? [parsed.customFace.eyeIndex]
              : []),
          ])
        ),
        unlockedEmojis: Array.from(
          new Set([
            ...STARTER_UNLOCKED_EMOJIS,
            ...base.unlockedEmojis,
            ...(Array.isArray(parsed.unlockedEmojis) ? parsed.unlockedEmojis : []),
            ...(parsed.customFace?.enabled && typeof parsed.customFace.mouthIndex === 'number'
              ? [parsed.customFace.mouthIndex]
              : []),
          ])
        ),
        purchasedCustomization: {
          faces: Array.from(
            new Set([
              ...(base.purchasedCustomization?.faces || []),
              ...(Array.isArray(parsed.purchasedCustomization?.faces) ? parsed.purchasedCustomization.faces : []),
            ])
          ),
          eyes: Array.from(
            new Set([
              ...(base.purchasedCustomization?.eyes || []),
              ...(Array.isArray(parsed.purchasedCustomization?.eyes) ? parsed.purchasedCustomization.eyes : []),
            ])
          ),
          emojis: Array.from(
            new Set([
              ...(base.purchasedCustomization?.emojis || []),
              ...(Array.isArray(parsed.purchasedCustomization?.emojis) ? parsed.purchasedCustomization.emojis : []),
            ])
          ),
        },
        unlockedAchievements: Array.isArray(parsed.unlockedAchievements) ? parsed.unlockedAchievements : [],
        selectedMap: resolveValidMapId(parsed.selectedMap || base.selectedMap),
        shopUpgrades: { ...base.shopUpgrades, ...(parsed.shopUpgrades || {}) },
        customFace: { ...base.customFace, ...(parsed.customFace || {}) },
        adProgress: parsed.adProgress || {},
      };
      merged.username = sanitizeUsername(merged.username);
      merged.customName = Boolean(parsed.customName || !/^Blade\d{3}$/.test(merged.username));
      if (crazyGames.user?.username && !merged.customName && /^Blade\d{3}$/.test(merged.username)) {
        merged.username = sanitizeUsername(crazyGames.user.username);
      }
      merged.deathMessage = sanitizeDeathMessage(merged.deathMessage);
      return checkScoreUnlocks(merged);
    }
  } catch {}

  if (crazyGames.user?.username && !base.customName) {
    base.username = sanitizeUsername(crazyGames.user.username);
  }
  return base;
}

export async function savePlayerProfile(profile) {
  const safe = {
    ...profile,
    username: sanitizeUsername(profile.username),
    customName: Boolean(profile.customName),
    deathMessage: sanitizeDeathMessage(profile.deathMessage),
  };
  const serialized = JSON.stringify(safe);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(PROFILE_STORAGE_KEY, serialized);
    }
  } catch {}
  await crazyGames.dataSetItem(PROFILE_STORAGE_KEY, serialized);
  return safe;
}

export function checkScoreUnlocks(profile) {
  const next = {
    ...profile,
    unlockedCharacters: [...(profile.unlockedCharacters || ['crimson_knight'])],
    unlockedSkins: [...(profile.unlockedSkins || ['molten_edge'])],
    unlockedMaps: filterValidMapIds(profile.unlockedMaps),
    unlockedAchievements: [...(profile.unlockedAchievements || [])],
  };

  let bonusCoins = 0;

  for (const char of CHARACTERS) {
    if (char.unlockScore > 0 && next.bestScore >= char.unlockScore && !next.unlockedCharacters.includes(char.id)) {
      next.unlockedCharacters.push(char.id);
    }
  }
  for (const skin of SWORD_SKINS) {
    if (skin.unlockScore > 0 && next.bestScore >= skin.unlockScore && !next.unlockedSkins.includes(skin.id)) {
      next.unlockedSkins.push(skin.id);
    }
  }
  for (const ach of ACHIEVEMENTS) {
    const val = Number(next[ach.metric] || 0);
    if (val >= ach.target && !next.unlockedAchievements.includes(ach.id)) {
      next.unlockedAchievements.push(ach.id);
      bonusCoins += ach.rewardCoins;
    }
  }

  next.coins += bonusCoins;
  return next;
}

export function applyMatchRewards(profile, summary) {
  const next = {
    ...profile,
    matchesPlayed: profile.matchesPlayed + 1,
    coins: profile.coins + Math.max(0, Math.floor(summary.coinsEarned || 0)),
    xp: profile.xp + Math.max(0, Math.floor(summary.xpEarned || 0)),
    bestScore: Math.max(profile.bestScore, Math.floor(summary.score || 0)),
    bestTime: Math.max(profile.bestTime, Math.floor(summary.survivalTime || 0)),
    bestKills: Math.max(profile.bestKills, Math.floor(summary.kills || 0)),
    totalKills: profile.totalKills + Math.floor(summary.kills || 0),
    totalBossKills: profile.totalBossKills + Math.floor(summary.bossKills || 0),
    totalPvpKills: profile.totalPvpKills + Math.floor(summary.pvpKills || 0),
    maxBlades: Math.max(profile.maxBlades, Math.floor(summary.maxBlades || 2)),
  };
  next.accountLevel = 1 + Math.floor(next.xp / 250);
  return checkScoreUnlocks(next);
}
