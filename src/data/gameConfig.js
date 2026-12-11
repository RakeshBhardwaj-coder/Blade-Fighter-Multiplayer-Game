// Core game definitions for BLADE Fight: ENDLESS SURVIVAL

export const ARENA_RADIUS = 4200;
export const MAX_ROOM_PARTICIPANTS = 10;
export const MATCHMAKING_WAIT_SECONDS = 15;
export const MATCH_DURATION_SECONDS = 300; // 5:00 countdown match
export const ZONE_SHRINK_AT_REMAINING_SECONDS = 180; // Safe zone begins shrinking at 3:00 left
export const FINAL_SHOWDOWN_REMAINING_SECONDS = 30; // Final 30s: no respawns, only 1 winner

export const GAME_MODES = [
  {
    id: 'battle_arena',
    name: 'Online Arena',
    shortLabel: 'Online',
    description: 'Battle live players and rivals across random fantasy arenas.',
    pvp: true,
    coop: false,
    icon: 'Globe',
    accent: '#F97316',
  },
];

export const ARENA_MAPS = [
  {
    id: 'forest',
    name: 'Emerald Whisperwood',
    theme: 'Forest',
    bgPrimary: '#1A2E1A',
    bgSecondary: '#223D22',
    tileLine: '#132213',
    accentHex: 0x34d399,
    glowHex: 0x10b981,
    groundColor: 0x1e3522,
    borderColor: 0xef4444,
    ambientType: 'firefly',
  },
  {
    id: 'ice',
    name: 'Frostpeak Citadel',
    theme: 'Ice',
    bgPrimary: '#152538',
    bgSecondary: '#1E344D',
    tileLine: '#0E1A29',
    accentHex: 0x38bdf8,
    glowHex: 0x7dd3fc,
    groundColor: 0x182b42,
    borderColor: 0xef4444,
    ambientType: 'snow',
  },
  {
    id: 'desert',
    name: 'Sunscorch Dunes',
    theme: 'Desert',
    bgPrimary: '#3A2A18',
    bgSecondary: '#4B361F',
    tileLine: '#2B1E10',
    accentHex: 0xfbbf24,
    glowHex: 0xf59e0b,
    groundColor: 0x3d2c19,
    borderColor: 0xef4444,
    ambientType: 'dust',
  },
  {
    id: 'lava',
    name: 'Molten Caldera',
    theme: 'Lava',
    bgPrimary: '#291514',
    bgSecondary: '#3A1D1B',
    tileLine: '#1A0B0A',
    accentHex: 0xf97316,
    glowHex: 0xef4444,
    groundColor: 0x261414,
    borderColor: 0xf97316,
    ambientType: 'ember',
  },
  {
    id: 'dungeon',
    name: 'Ironhold Crypt',
    theme: 'Dungeon',
    bgPrimary: '#1B1E26',
    bgSecondary: '#252935',
    tileLine: '#111318',
    accentHex: 0x94a3b8,
    glowHex: 0xf97316,
    groundColor: 0x1d2029,
    borderColor: 0xef4444,
    ambientType: 'torch',
  },
  {
    id: 'dark',
    name: 'Abyssal Void',
    theme: 'Dark Fantasy',
    bgPrimary: '#14111F',
    bgSecondary: '#1E192E',
    tileLine: '#0B0912',
    accentHex: 0xa855f7,
    glowHex: 0xc084fc,
    groundColor: 0x161224,
    borderColor: 0xc084fc,
    ambientType: 'void',
  },
];

export const CHARACTERS = [
  {
    id: 'crimson_knight',
    name: 'Crimson Devil',
    icon: 'Flame',
    portrait: '/assets/aistudio/player1_91dd2547.png',
    sprite: '/assets/aistudio/player1_91dd2547.png',
    primaryColor: 0xdc2626,
    secondaryColor: 0x94a3b8,
    visorColor: 0xfbbf24,
    unlockType: 'free',
    unlockScore: 0,
    unlockCoins: 0,
    unlockAds: 0,
    bonuses: { maxHp: 130, speed: 500, damageMult: 1.0, startingSwords: 2, critChance: 0.1 },
  },
  {
    id: 'frost_warden',
    name: 'Frost Warden',
    icon: 'Snowflake',
    portrait: '/src/assets/images/char_frost_warden_1795857455185.jpg',
    primaryColor: 0x0284c7,
    secondaryColor: 0xe0f2fe,
    visorColor: 0x38bdf8,
    unlockType: 'ad_or_coins',
    unlockScore: 1500,
    unlockCoins: 300,
    unlockAds: 1,
    bonuses: { maxHp: 135, speed: 540, damageMult: 1.12, startingSwords: 2, critChance: 0.14 },
  },
  {
    id: 'pyro_templar',
    name: 'Pyro Templar',
    icon: 'Flame',
    portrait: null,
    primaryColor: 0xea580c,
    secondaryColor: 0xfef3c7,
    visorColor: 0xf97316,
    unlockType: 'ad_or_coins',
    unlockScore: 0,
    unlockCoins: 900,
    unlockAds: 2,
    bonuses: { maxHp: 155, speed: 515, damageMult: 1.24, startingSwords: 3, critChance: 0.16 },
  },
  {
    id: 'shadow_reaper',
    name: 'Shadow Reaper',
    icon: 'Skull',
    portrait: '/src/assets/images/char_shadow_reaper_1795857455087.jpg',
    primaryColor: 0x6d28d9,
    secondaryColor: 0x1e293b,
    visorColor: 0xc084fc,
    unlockType: 'ad_or_coins',
    unlockScore: 4500,
    unlockCoins: 2200,
    unlockAds: 2,
    bonuses: { maxHp: 145, speed: 535, damageMult: 1.38, startingSwords: 3, critChance: 0.28 },
  },
  {
    id: 'storm_valkyrie',
    name: 'Storm Valkyrie',
    icon: 'Zap',
    portrait: null,
    primaryColor: 0x0891b2,
    secondaryColor: 0xf8fafc,
    visorColor: 0x22d3ee,
    unlockType: 'ad_or_coins',
    unlockScore: 8000,
    unlockCoins: 5000,
    unlockAds: 3,
    bonuses: { maxHp: 165, speed: 555, damageMult: 1.52, startingSwords: 4, critChance: 0.24 },
  },
  {
    id: 'void_warlord',
    name: 'Void Warlord',
    icon: 'Crown',
    portrait: null,
    primaryColor: 0xbe123c,
    secondaryColor: 0x0f172a,
    visorColor: 0xf43f5e,
    unlockType: 'ad_or_coins',
    unlockScore: 0,
    unlockCoins: 10000,
    unlockAds: 4,
    bonuses: { maxHp: 190, speed: 575, damageMult: 1.7, startingSwords: 5, critChance: 0.34 },
  },
];

export const SWORD_SKINS = [
  {
    id: 'molten_edge',
    name: 'Molten Edge',
    icon: 'Flame',
    bladeColor: 0xcbd5e1,
    edgeColor: 0xf97316,
    coreColor: 0xef4444,
    unlockType: 'free',
    unlockScore: 0,
    unlockCoins: 0,
    unlockAds: 0,
    bonuses: { damageMult: 1.0, spinBonus: 0, critBonus: 0 },
  },
  {
    id: 'glacial_fang',
    name: 'Glacial Fang',
    icon: 'Snowflake',
    bladeColor: 0xe0f2fe,
    edgeColor: 0x38bdf8,
    coreColor: 0x0284c7,
    unlockType: 'ad_or_coins',
    unlockScore: 1000,
    unlockCoins: 250,
    unlockAds: 1,
    bonuses: { damageMult: 1.08, spinBonus: 0.25, critBonus: 0.04 },
  },
  {
    id: 'ember_serpent',
    name: 'Ember Serpent',
    icon: 'Flame',
    bladeColor: 0x334155,
    edgeColor: 0xfbbf24,
    coreColor: 0xdc2626,
    unlockType: 'ad_or_coins',
    unlockScore: 0,
    unlockCoins: 750,
    unlockAds: 2,
    bonuses: { damageMult: 1.16, spinBonus: 0.45, critBonus: 0.06 },
  },
  {
    id: 'storm_caller',
    name: 'Storm Caller',
    icon: 'Zap',
    bladeColor: 0xf1f5f9,
    edgeColor: 0x22d3ee,
    coreColor: 0x3b82f6,
    unlockType: 'ad_or_coins',
    unlockScore: 3000,
    unlockCoins: 2000,
    unlockAds: 2,
    bonuses: { damageMult: 1.26, spinBonus: 0.7, critBonus: 0.09 },
  },
  {
    id: 'void_cleaver',
    name: 'Void Cleaver',
    icon: 'Skull',
    bladeColor: 0x1e293b,
    edgeColor: 0xc084fc,
    coreColor: 0x7c3aed,
    unlockType: 'ad_or_coins',
    unlockScore: 6000,
    unlockCoins: 4800,
    unlockAds: 3,
    bonuses: { damageMult: 1.38, spinBonus: 0.9, critBonus: 0.14 },
  },
  {
    id: 'celestial_gold',
    name: 'Celestial Gold',
    icon: 'Crown',
    bladeColor: 0xfef08a,
    edgeColor: 0xf59e0b,
    coreColor: 0xffffff,
    unlockType: 'ad_or_coins',
    unlockScore: 0,
    unlockCoins: 9000,
    unlockAds: 4,
    bonuses: { damageMult: 1.52, spinBonus: 1.2, critBonus: 0.18 },
  },
];

export const SHOP_UPGRADES = [
  {
    id: 'forge',
    name: 'Blade DMG',
    icon: 'Flame',
    maxLevel: 5,
    statBadge: '+15%',
    coinCosts: [200, 650, 1600, 3800, 8000],
    adCosts: [1, 1, 2, 2, 3],
  },
  {
    id: 'blades',
    name: 'Start Blades',
    icon: 'Swords',
    maxLevel: 3,
    statBadge: '+1',
    coinCosts: [400, 1800, 6500],
    adCosts: [1, 2, 3],
  },
  {
    id: 'boots',
    name: 'Move Speed',
    icon: 'Zap',
    maxLevel: 5,
    statBadge: '+20',
    coinCosts: [180, 550, 1400, 3200, 7000],
    adCosts: [1, 1, 2, 2, 3],
  },
  {
    id: 'crit',
    name: 'Crit Power',
    icon: 'Sparkles',
    maxLevel: 5,
    statBadge: '+6%',
    coinCosts: [220, 700, 1700, 4000, 8500],
    adCosts: [1, 1, 2, 2, 3],
  },
];

export function computeLoadoutBonuses(characterId, skinId, shopUpgrades = {}) {
  const charCfg = CHARACTERS.find((c) => c.id === characterId) || CHARACTERS[0];
  const skinCfg = SWORD_SKINS.find((s) => s.id === skinId) || SWORD_SKINS[0];
  const forgeLv = Math.max(0, Math.min(5, Math.floor(Number(shopUpgrades?.forge) || 0)));
  const bladesLv = Math.max(0, Math.min(3, Math.floor(Number(shopUpgrades?.blades) || 0)));
  const bootsLv = Math.max(0, Math.min(5, Math.floor(Number(shopUpgrades?.boots) || 0)));
  const critLv = Math.max(0, Math.min(5, Math.floor(Number(shopUpgrades?.crit) || 0)));

  return {
    charCfg,
    skinCfg,
    startingSwords: charCfg.bonuses.startingSwords + bladesLv,
    speed: charCfg.bonuses.speed + bootsLv * 20,
    damageMult: charCfg.bonuses.damageMult * (skinCfg.bonuses?.damageMult || 1) * (1 + forgeLv * 0.15),
    spinBonus: skinCfg.bonuses?.spinBonus || 0,
    critChance: Math.min(0.75, charCfg.bonuses.critChance + (skinCfg.bonuses?.critBonus || 0) + critLv * 0.06),
  };
}

export const WEAPON_TYPES = [
  { id: 'orbit', name: 'Orbiting Blades', short: 'Orbit', icon: 'Swords', color: '#F97316', stat: '360° Ring' },
  { id: 'fire', name: 'Fire Blades', short: 'Burn', icon: 'Flame', color: '#EF4444', stat: '+Burn DoT' },
  { id: 'shadow', name: 'Shadow Blades', short: 'Shadow', icon: 'Sparkles', color: '#A855F7', stat: '+Crit Blink' },
];

export const WEAPON_EVOLUTIONS = [
  { id: 'inferno_halo', name: 'Inferno Halo', requires: ['orbit', 'fire'], icon: 'Flame', color: '#FB923C', stat: '+25% DMG' },
  { id: 'phantom_tempest', name: 'Phantom Tempest', requires: ['orbit', 'shadow'], icon: 'Sparkles', color: '#C084FC', stat: '+Crit' },
];

export const UPGRADE_POOL = [
  { id: 'add_orbit', category: 'weapon', weaponId: 'orbit', title: '+1 Orbiting Sword', desc: 'Adds a razor blade & grows blade size.', rarity: 'common', color: '#F97316' },
  { id: 'unlock_fire', category: 'weapon', weaponId: 'fire', title: 'Fire Blades', desc: 'Ignites enemies for burning damage.', rarity: 'rare', color: '#EF4444' },
  { id: 'unlock_shadow', category: 'weapon', weaponId: 'shadow', title: 'Shadow Blades', desc: 'Blinks behind enemies for lethal crits.', rarity: 'epic', color: '#A855F7' },
  { id: 'stat_damage', category: 'stat', stat: 'damage', title: 'Forged Edge (+18% DMG)', desc: 'Increases all sword & skill damage.', rarity: 'common', color: '#F97316' },
  { id: 'stat_spin', category: 'stat', stat: 'orbitSpeed', title: 'Whirlwind Spin (+20%)', desc: 'Boosts blade rotation & attack cadence.', rarity: 'common', color: '#FBBF24' },
  { id: 'stat_range', category: 'stat', stat: 'range', title: 'Extended Reach (+15%)', desc: 'Expands orbit radius & blade size.', rarity: 'common', color: '#38BDF8' },
  { id: 'stat_speed', category: 'stat', stat: 'speed', title: 'Windstep (+12% Speed)', desc: 'Move faster to collect blades and dodge swarms.', rarity: 'common', color: '#60A5FA' },
];

export const ACHIEVEMENTS = [
  { id: 'first_blood', name: 'Slayer', icon: 'Skull', target: 25, metric: 'bestKills', rewardCoins: 100 },
  { id: 'blade_collector', name: 'Armory', icon: 'Swords', target: 8, metric: 'maxBlades', rewardCoins: 200 },
  { id: 'boss_slayer', name: 'Titan', icon: 'Crown', target: 3, metric: 'totalBossKills', rewardCoins: 350 },
  { id: 'survivor_3m', name: 'Survivor', icon: 'Clock', target: 180, unit: 's', metric: 'bestTime', rewardCoins: 300 },
  { id: 'endless_legend', name: 'Legend', icon: 'Trophy', target: 5000, metric: 'bestScore', rewardCoins: 600 },
  { id: 'arena_champion', name: 'Champion', icon: 'Shield', target: 10, metric: 'totalPvpKills', rewardCoins: 450 },
];

export const BOT_NAMES = [
  'Kaelen', 'Vexx99', 'RivenBlade', 'NovaStrike', 'Mira_K',
  'Thorne', 'Zeph7', 'KiraX', 'DanteV', 'LyraMoon',
  'Soren_X', 'AshValk', 'Draven9', 'NyxShadow', 'OrionBlade',
  'ShadowFox', 'Blaze_07', 'AlexPlayz', 'Kairo24', 'Samurai77',
  'Phoenix_99', 'GhostRider', 'CyberWolf', 'ViperX', 'DragonSlayer',
  'Striker7', 'NeonKnight', 'Ronin42', 'ThunderFox', 'FrostBite',
  'BladeMaster', 'TitanV', 'Eclipse9', 'ValkyrieX', 'StormRider',
];

export const KILL_GRATITUDE_CALLOUTS = [
  'WOW! AWESOME!',
  'FANTASTIC SLAY!',
  'BRILLIANT BLADE!',
  'INCREDIBLE!',
  'UNSTOPPABLE!',
  'LEGENDARY!',
];

export function getKillGratitude(kills = 1) {
  if (kills >= 10) return 'GODLIKE! UNSTOPPABLE!';
  if (kills === 5) return 'RAMPAGE! AWESOME!';
  if (kills === 3) return 'TRIPLE SLAY! WOW!';
  if (kills === 2) return 'DOUBLE KILL! AWESOME!';
  return KILL_GRATITUDE_CALLOUTS[(Math.max(1, kills) - 1) % KILL_GRATITUDE_CALLOUTS.length];
}

export function getKillStreakMeta({ combo = 1, totalKills = 1, isFirstBlood = false, isKing = false, isBoss = false } = {}) {
  if (isKing) return { title: 'KING SLAIN!', tier: 'king' };
  if (isBoss) return { title: 'BOSS ELIMINATED!', tier: 'boss' };
  if (combo >= 6) return { title: 'SAVAGE STREAK!', tier: 'legendary' };
  if (combo === 5) return { title: 'MEGA KILL!', tier: 'legendary' };
  if (combo === 4) return { title: 'QUADRA KILL!', tier: 'epic' };
  if (combo === 3) return { title: 'TRIPLE KILL!', tier: 'epic' };
  if (combo === 2) return { title: 'DOUBLE KILL!', tier: 'rare' };
  if (isFirstBlood) return { title: 'FIRST BLOOD!', tier: 'first' };
  if (totalKills >= 10) return { title: 'GODLIKE!', tier: 'legendary' };
  if (totalKills >= 7) return { title: 'UNSTOPPABLE!', tier: 'epic' };
  if (totalKills >= 5) return { title: 'RAMPAGE!', tier: 'rare' };
  return { title: 'ELIMINATED!', tier: 'kill' };
}

export function getRankMeta(score = 0, bossKills = 0) {
  if (score >= 10000 || bossKills >= 10) return { name: 'Immortal', icon: 'Crown', color: '#F59E0B' };
  if (score >= 6000 || bossKills >= 5) return { name: 'Master', icon: 'Flame', color: '#FB7185' };
  if (score >= 3000 || bossKills >= 2) return { name: 'Knight', icon: 'Swords', color: '#38BDF8' };
  if (score >= 1200) return { name: 'Sentinel', icon: 'Shield', color: '#34D399' };
  return { name: 'Recruit', icon: 'Award', color: '#94A3B8' };
}

export function getGratitudeTitle(score, bossKills = 0) {
  return getRankMeta(score, bossKills).name;
}
