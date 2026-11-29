import { getGratitudeTitle } from './gameConfig.js';
import { sanitizeUsername } from '../utils/sanitize.js';

const LEADERBOARD_STORAGE_KEY = 'blade_fight_leaderboard_v1';

const SEEDED_ENTRIES = [
  { name: 'Kaelen', bestScore: 6400, bestTime: 245, totalKills: 98, bossesDefeated: 3, title: 'Grandmaster Executioner', updatedAt: 1700000000000 },
  { name: 'Vexx99', bestScore: 4150, bestTime: 182, totalKills: 64, bossesDefeated: 2, title: 'Crimson Vanguard', updatedAt: 1700000000000 },
  { name: 'RivenBlade', bestScore: 2600, bestTime: 135, totalKills: 42, bossesDefeated: 1, title: 'Iron Sentinel', updatedAt: 1700000000000 },
  { name: 'NovaStrike', bestScore: 1450, bestTime: 88, totalKills: 25, bossesDefeated: 0, title: 'Iron Sentinel', updatedAt: 1700000000000 },
];

function readEntries() {
  try {
    const raw = window.localStorage.getItem(LEADERBOARD_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {}
  return [...SEEDED_ENTRIES];
}

function writeEntries(entries) {
  try {
    window.localStorage.setItem(LEADERBOARD_STORAGE_KEY, JSON.stringify(entries.slice(0, 50)));
  } catch {}
}

export function recordLeaderboardResult({ name, score = 0, survivalTime = 0, kills = 0, bossKills = 0 }) {
  const cleanName = sanitizeUsername(name);
  const entries = readEntries();
  const existingIdx = entries.findIndex((e) => e.name.toLowerCase() === cleanName.toLowerCase());

  const prev = existingIdx >= 0 ? entries[existingIdx] : {
    name: cleanName,
    bestScore: 0,
    bestTime: 0,
    totalKills: 0,
    bossesDefeated: 0,
    title: 'Aspiring Blademaster',
    updatedAt: Date.now(),
  };

  const next = {
    name: cleanName,
    bestScore: Math.max(prev.bestScore || 0, Math.floor(score || 0)),
    bestTime: Math.max(prev.bestTime || 0, Math.floor(survivalTime || 0)),
    totalKills: (prev.totalKills || 0) + Math.max(0, Math.floor(kills || 0)),
    bossesDefeated: (prev.bossesDefeated || 0) + Math.max(0, Math.floor(bossKills || 0)),
    updatedAt: Date.now(),
  };
  next.title = getGratitudeTitle(next.bestScore, next.bossesDefeated);

  if (existingIdx >= 0) {
    entries[existingIdx] = next;
  } else {
    entries.push(next);
  }
  writeEntries(entries);
  return next;
}

export function getLeaderboardEntries(metric = 'bestScore', limit = 20) {
  const validMetrics = new Set(['bestScore', 'bestTime', 'totalKills', 'bossesDefeated']);
  const sortKey = validMetrics.has(metric) ? metric : 'bestScore';
  return readEntries()
    .slice()
    .sort((a, b) => (Number(b[sortKey]) || 0) - (Number(a[sortKey]) || 0))
    .slice(0, limit);
}
