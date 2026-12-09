// Core game definitions for BLADE Fight: ENDLESS SURVIVAL

export const ARENA_RADIUS = 4200;
export const MAX_ROOM_PARTICIPANTS = 10;
export const MATCHMAKING_WAIT_SECONDS = 15;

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
    name: 'Crimson Knight',
    title: 'Vanguard Blade',
    portrait: '/src/assets/images/char_crimson_knight_1795857455116.jpg',
    primaryColor: 0xdc2626,
    secondaryColor: 0x94a3b8,
    visorColor: 0xfbbf24,
    unlockType: 'free',
    unlockScore: 0,
    unlockCoins: 0,
    unlockAds: 0,
    bonuses: { maxHp: 130, speed: 345, damageMult: 1.05, startingSwords: 2, critChance: 0.1 },
    perkLabel: '+5% Blade DMG · Balanced Steel',
  },
  {
    id: 'frost_warden',
    name: 'Frost Warden',
    title: 'Cryo Blade Dancer',
    portrait: '/src/assets/images/char_frost_warden_1795857455185.jpg',
    primaryColor: 0x0284c7,
    secondaryColor: 0xe0f2fe,
    visorColor: 0x38bdf8,
    unlockType: 'score_or_coins',
    unlockScore: 1500,
    unlockCoins: 450,
    unlockAds: 0,
    bonuses: { maxHp: 115, speed: 380, damageMult: 1.0, startingSwords: 2, critChance: 0.12 },
    perkLabel: '+14% Move Speed · Agile Orbit',
  },
  {
    id: 'shadow_reaper',
    name: 'Shadow Reaper',
    title: 'Phantom Executioner',
    portrait: '/src/assets/images/char_shadow_reaper_1795857455087.jpg',
    primaryColor: 0x6d28d9,
    secondaryColor: 0x1e293b,
    visorColor: 0xc084fc,
    unlockType: 'score_or_coins',
    unlockScore: 3500,
    unlockCoins: 850,
    unlockAds: 0,
    bonuses: { maxHp: 110, speed: 365, damageMult: 1.12, startingSwords: 2, critChance: 0.22 },
    perkLabel: '+22% Crit Rate · Shadow Strikes',
  },
  {
    id: 'pyro_templar',
    name: 'Pyro Templar',
    title: 'Molten Bastion',
    portrait: null,
    primaryColor: 0xea580c,
    secondaryColor: 0xfef3c7,
    visorColor: 0xf97316,
    unlockType: 'ad_or_coins',
    unlockScore: 0,
    unlockCoins: 700,
    unlockAds: 1,
    bonuses: { maxHp: 145, speed: 330, damageMult: 1.15, startingSwords: 2, critChance: 0.1 },
    perkLabel: '+15% Blade Damage · Heavy Armor',
  },
  {
    id: 'storm_valkyrie',
    name: 'Storm Valkyrie',
    title: 'Tempest Sovereign',
    portrait: null,
    primaryColor: 0x0891b2,
    secondaryColor: 0xf8fafc,
    visorColor: 0x22d3ee,
    unlockType: 'score_or_coins',
    unlockScore: 6000,
    unlockCoins: 1200,
    unlockAds: 0,
    bonuses: { maxHp: 125, speed: 372, damageMult: 1.1, startingSwords: 3, critChance: 0.15 },
    perkLabel: 'Starts w/ 3 Blades · Fast Spin',
  },
  {
    id: 'void_warlord',
    name: 'Void Warlord',
    title: 'Abyssal Champion',
    portrait: null,
    primaryColor: 0xbe123c,
    secondaryColor: 0x0f172a,
    visorColor: 0xf43f5e,
    unlockType: 'ad_or_coins',
    unlockScore: 0,
    unlockCoins: 1800,
    unlockAds: 1,
    bonuses: { maxHp: 155, speed: 355, damageMult: 1.2, startingSwords: 3, critChance: 0.18 },
    perkLabel: '+3 Starting Blades · +20% Power',
  },
];

export const SWORD_SKINS = [
  {
    id: 'molten_edge',
    name: 'Molten Edge',
    bladeColor: 0xcbd5e1,
    edgeColor: 0xf97316,
    coreColor: 0xef4444,
    unlockType: 'free',
    unlockScore: 0,
    unlockCoins: 0,
    unlockAds: 0,
  },
  {
    id: 'glacial_fang',
    name: 'Glacial Fang',
    bladeColor: 0xe0f2fe,
    edgeColor: 0x38bdf8,
    coreColor: 0x0284c7,
    unlockType: 'score_or_coins',
    unlockScore: 1000,
    unlockCoins: 350,
    unlockAds: 0,
  },
  {
    id: 'ember_serpent',
    name: 'Ember Serpent',
    bladeColor: 0x334155,
    edgeColor: 0xfbbf24,
    coreColor: 0xdc2626,
    unlockType: 'ad_or_coins',
    unlockScore: 0,
    unlockCoins: 500,
    unlockAds: 1,
  },
  {
    id: 'storm_caller',
    name: 'Storm Caller',
    bladeColor: 0xf1f5f9,
    edgeColor: 0x22d3ee,
    coreColor: 0x3b82f6,
    unlockType: 'score_or_coins',
    unlockScore: 2500,
    unlockCoins: 650,
    unlockAds: 0,
  },
  {
    id: 'void_cleaver',
    name: 'Void Cleaver',
    bladeColor: 0x1e293b,
    edgeColor: 0xc084fc,
    coreColor: 0x7c3aed,
    unlockType: 'score_or_coins',
    unlockScore: 5000,
    unlockCoins: 1100,
    unlockAds: 0,
  },
  {
    id: 'celestial_gold',
    name: 'Celestial Gold',
    bladeColor: 0xfef08a,
    edgeColor: 0xf59e0b,
    coreColor: 0xffffff,
    unlockType: 'ad_or_coins',
    unlockScore: 0,
    unlockCoins: 1400,
    unlockAds: 1,
  },
];

export const WEAPON_TYPES = [
  { id: 'orbit', name: 'Orbiting Swords', short: 'Orbit', color: '#F97316', desc: 'Spinning metallic blades guard your perimeter and clash with rivals.' },
  { id: 'fire', name: 'Fire Blades', short: 'Burn', color: '#EF4444', desc: 'Scorches targets with burning DoT embers.' },
  { id: 'shadow', name: 'Shadow Blades', short: 'Shadow', color: '#A855F7', desc: 'Blink-strikes nearby foes with high crit while running.' },
];

export const WEAPON_EVOLUTIONS = [
  { id: 'inferno_halo', name: 'Inferno Halo', requires: ['orbit', 'fire'], color: '#FB923C', desc: 'Blazing ring of scorching molten swords.' },
  { id: 'phantom_tempest', name: 'Phantom Tempest', requires: ['orbit', 'shadow'], color: '#C084FC', desc: 'High-crit shadow strikes cleave rivals.' },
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
  { id: 'first_blood', name: 'First Blood', desc: 'Defeat 25 enemies in a match.', target: 25, metric: 'bestKills', rewardCoins: 50 },
  { id: 'blade_collector', name: 'Blade Collector', desc: 'Wield 8 or more blades at once.', target: 8, metric: 'maxBlades', rewardCoins: 100 },
  { id: 'boss_slayer', name: 'Boss Slayer', desc: 'Defeat 3 colossal bosses.', target: 3, metric: 'totalBossKills', rewardCoins: 150 },
  { id: 'survivor_3m', name: 'Iron Survivor', desc: 'Survive 3 minutes in a single match.', target: 180, metric: 'bestTime', rewardCoins: 120 },
  { id: 'endless_legend', name: 'Endless Legend', desc: 'Reach a survival score of 5,000.', target: 5000, metric: 'bestScore', rewardCoins: 250 },
  { id: 'arena_champion', name: 'Arena Champion', desc: 'Eliminate 10 rival warriors in PvP.', target: 10, metric: 'totalPvpKills', rewardCoins: 200 },
];

export const BOT_NAMES = [
  'Kaelen', 'Vexx99', 'RivenBlade', 'NovaStrike', 'Mira_K',
  'Thorne', 'Zeph7', 'KiraX', 'DanteV', 'LyraMoon',
  'Soren_X', 'AshValk', 'Draven9', 'NyxShadow', 'OrionBlade',
  'ShadowFox', 'Blaze_07', 'AlexPlayz', 'Kairo24', 'Samurai77',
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

export function getGratitudeTitle(score, bossKills = 0) {
  if (score >= 10000 || bossKills >= 10) return 'Immortal Blade Sovereign';
  if (score >= 6000 || bossKills >= 5) return 'Grandmaster Executioner';
  if (score >= 3000 || bossKills >= 2) return 'Crimson Vanguard';
  if (score >= 1200) return 'Iron Sentinel';
  return 'Aspiring Blademaster';
}
