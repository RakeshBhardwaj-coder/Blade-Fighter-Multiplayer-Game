import fs from 'node:fs';
import path from 'node:path';
import { getGratitudeTitle } from '../../src/data/gameConfig.js';
import { sanitizeUsername } from '../../src/utils/sanitize.js';

const DATA_FILE = process.env.LEADERBOARD_DATA_PATH
  ? path.resolve(process.env.LEADERBOARD_DATA_PATH)
  : '/tmp/blade-fight-leaderboard.json';

class LeaderboardStore {
  constructor() {
    this.entries = new Map();
    this._load();
  }

  _load() {
    try {
      if (fs.existsSync(DATA_FILE)) {
        const raw = fs.readFileSync(DATA_FILE, 'utf8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          for (const entry of parsed) {
            if (entry && entry.name) {
              this.entries.set(entry.name.toLowerCase(), entry);
            }
          }
        }
      }
    } catch {
      // Start fresh if unreadable
    }
  }

  _save() {
    try {
      const list = Array.from(this.entries.values());
      fs.writeFileSync(DATA_FILE, JSON.stringify(list, null, 2), 'utf8');
    } catch {
      // Ignore write errors in ephemeral sandboxes
    }
  }

  recordMatchResult({ name, score, survivalTime, kills, bossKills, characterId, authoritative = false }) {
    const cleanName = sanitizeUsername(name);
    const safeTime = Math.max(0, Math.min(7200, Math.floor(Number(survivalTime) || 0)));
    const safeKills = Math.max(0, Math.min(5000, Math.floor(Number(kills) || 0)));
    const safeBossKills = Math.max(0, Math.min(200, Math.floor(Number(bossKills) || 0)));
    let safeScore = Math.max(0, Math.floor(Number(score) || 0));

    // Plausibility cap for non-multiplayer (solo) submissions to prevent tampered client scores
    if (!authoritative) {
      const maxPlausible = Math.max(300, safeTime * 35 + safeKills * 25 + safeBossKills * 400);
      safeScore = Math.min(safeScore, maxPlausible);
    }

    const key = cleanName.toLowerCase();
    const existing = this.entries.get(key) || {
      name: cleanName,
      characterId: characterId || 'crimson_knight',
      bestScore: 0,
      bestTime: 0,
      totalKills: 0,
      bossesDefeated: 0,
      title: 'Aspiring Blademaster',
      updatedAt: Date.now(),
    };

    existing.name = cleanName;
    if (characterId) existing.characterId = characterId;
    existing.bestScore = Math.max(existing.bestScore, safeScore);
    existing.bestTime = Math.max(existing.bestTime, safeTime);
    existing.totalKills += safeKills;
    existing.bossesDefeated += safeBossKills;
    existing.title = getGratitudeTitle(existing.bestScore, existing.bossesDefeated);
    existing.updatedAt = Date.now();

    this.entries.set(key, existing);
    this._save();
    return existing;
  }

  getTop(metric = 'bestScore', limit = 25) {
    const allowed = ['bestScore', 'bestTime', 'totalKills', 'bossesDefeated'];
    const sortKey = allowed.includes(metric) ? metric : 'bestScore';
    return Array.from(this.entries.values())
      .sort((a, b) => (b[sortKey] || 0) - (a[sortKey] || 0))
      .slice(0, Math.min(50, Math.max(1, limit)));
  }
}

export const leaderboardStore = new LeaderboardStore();
