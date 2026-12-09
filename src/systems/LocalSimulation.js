import {
  ARENA_RADIUS,
  BOT_NAMES,
  CHARACTERS,
  SWORD_SKINS,
  UPGRADE_POOL,
  WEAPON_EVOLUTIONS,
  getKillStreakMeta,
} from '../data/gameConfig.js';
import { DEFAULT_DEATH_MESSAGE } from '../utils/sanitize.js';

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

export class LocalSimulation {
  constructor({ mode, mapId, username, characterId, skinId, deathMessage, publicKillAnnounce, onFx, onLevelUp, onKilled }) {
    this.mode = mode || 'solo';
    this.mapId = mapId || 'forest';
    this.phase = 'playing';
    this.matchTime = 0;
    this.wave = 1;
    this.bossAlert = '';
    this.paused = false;

    this.players = new Map();
    this.enemies = new Map();
    this.orbs = new Map();
    this.projectiles = new Map();
    this.playerMeta = new Map();
    this.enemyMeta = new Map();
    this.projMeta = new Map();

    this.onFx = onFx;
    this.onLevelUp = onLevelUp;
    this.onKilled = onKilled;

    this.localId = 'local_player';
    this.nextId = 1;
    this.spawnTimer = 1.6;
    this.swordSpawnTimer = 1.8;
    this.bossTimer = mode === 'boss_rush' ? 6 : 38;
    this.bossIndex = 0;
    this.nextKingTime = 8;
    this.regicideUntil = 0;
    this.firstBloodClaimed = false;
    this.fxQueue = [];
    this.input = { dx: 0, dy: 0, boost: false };
    this.localDeathTimer = 0;
    this.pendingDeathPayload = null;

    const localSpawn = this._findSafeSpawnPoint(this.localId);
    const charCfg = CHARACTERS.find((c) => c.id === characterId) || CHARACTERS[0];
    this._createPlayer(this.localId, {
      name: username || 'Warrior',
      isBot: false,
      isKing: false,
      characterId: charCfg.id,
      skinId: skinId || 'molten_edge',
      deathMessage: deathMessage || DEFAULT_DEATH_MESSAGE,
      publicKillAnnounce: Boolean(publicKillAnnounce),
      x: localSpawn.x,
      y: localSpawn.y,
    });

    // Spawn normal rival players; strongest ones can rise as Kings over time
    const botCount = mode === 'endless' ? 0 : 4;
    const shuffled = [...BOT_NAMES].sort(() => Math.random() - 0.5);
    for (let i = 0; i < botCount; i++) {
      const bChar = CHARACTERS[(i + 1) % CHARACTERS.length];
      const botId = `bot_${i}`;
      const botSpawn = this._findSafeSpawnPoint(botId);
      this._createPlayer(botId, {
        name: shuffled[i] || `Blade${200 + i}`,
        isBot: true,
        isKing: false,
        characterId: bChar.id,
        skinId: ['molten_edge', 'glacial_fang', 'ember_serpent', 'storm_caller'][i % 4],
        deathMessage: ['Too slow!', 'Blade wins!', 'Better luck next time!', 'Skill issue!'][i % 4],
        publicKillAnnounce: false,
        x: botSpawn.x,
        y: botSpawn.y,
        botSeed: i * 11.3 + 1,
      });
    }

    // Scatter mid and large coins across the arena (no blue XP pills)
    for (let i = 0; i < 78; i++) {
      const ang = Math.random() * Math.PI * 2;
      const dist = 160 + Math.sqrt(Math.random()) * (ARENA_RADIUS - 300);
      this._spawnOrb('coin', Math.cos(ang) * dist, Math.sin(ang) * dist, 5);
    }
    for (let i = 0; i < 30; i++) {
      const ang = Math.random() * Math.PI * 2;
      const dist = 180 + Math.sqrt(Math.random()) * (ARENA_RADIUS - 320);
      this._spawnOrb('coin_large', Math.cos(ang) * dist, Math.sin(ang) * dist, 15);
    }
    // Scatter lots of collectible swords across the enlarged arena
    for (let i = 0; i < 165; i++) {
      const ang = Math.random() * Math.PI * 2;
      const dist = 140 + Math.sqrt(Math.random()) * (ARENA_RADIUS - 260);
      this._spawnOrb('sword', Math.cos(ang) * dist, Math.sin(ang) * dist, 1);
    }
  }

  _createPlayer(id, cfg) {
    const charCfg = CHARACTERS.find((c) => c.id === cfg.characterId) || CHARACTERS[0];
    const startSwords = charCfg.bonuses.startingSwords;
    const p = {
      id,
      name: cfg.name,
      isBot: cfg.isBot,
      isKing: Boolean(cfg.isKing),
      characterId: charCfg.id,
      skinId: cfg.skinId,
      x: cfg.x,
      y: cfg.y,
      vx: 0,
      vy: 0,
      hp: startSwords,
      maxHp: Math.max(1, startSwords),
      level: 1,
      xp: 0,
      xpToNext: 38,
      score: 0,
      kills: 0,
      bossKills: 0,
      pvpKills: 0,
      coins: 0,
      alive: true,
      scale: 1,
      swordCount: startSwords,
      swordOrbitSpeed: 4.4,
      swordRange: 52,
      swordDamage: Math.round(24 * charCfg.bonuses.damageMult),
      shieldCount: 0,
      orbitAngle: 0,
      weaponsCsv: `orbit:${startSwords}`,
      evolutionsCsv: '',
      invulnTimer: 2.0,
      respawnTimer: 0,
      nitro: 100,
      boosting: false,
    };
    this.players.set(id, p);
    this.playerMeta.set(id, {
      speed: charCfg.bonuses.speed,
      critChance: charCfg.bonuses.critChance,
      weapons: { orbit: startSwords },
      evolutions: new Set(),
      deathMessage: cfg.deathMessage,
      publicKillAnnounce: cfg.publicKillAnnounce,
      hitCooldowns: new Map(),
      attackTimers: { shadow: 0 },
      isMoving: false,
      dirX: 0,
      dirY: 0,
      kbVx: 0,
      kbVy: 0,
      idleTime: 0,
      lastX: cfg.x,
      lastY: cfg.y,
      growthTimer: 2 + Math.random() * 2,
      nitroCooldown: 0,
      comboCount: 0,
      comboTimer: 0,
      botThinkTimer: Math.random() * 0.14,
      pendingChoices: [],
      botSeed: cfg.botSeed || 1,
    });
  }

  setInput(dx, dy, boost = false) {
    this.input.boost = Boolean(boost);
    const len = Math.hypot(dx, dy);
    if (len > 0.01) {
      this.input.dx = dx / Math.max(1, len);
      this.input.dy = dy / Math.max(1, len);
    } else {
      this.input.dx = 0;
      this.input.dy = 0;
    }
  }

  respawnLocal() {
    const p = this.players.get(this.localId);
    const meta = this.playerMeta.get(this.localId);
    if (!p) return;
    const charCfg = CHARACTERS.find((c) => c.id === p.characterId) || CHARACTERS[0];
    p.alive = true;
    this._uncrownPlayer(p);
    p.invulnTimer = 2.0;
    p.nitro = 100;
    p.boosting = false;
    if (meta) {
      meta.nitroCooldown = 0;
      meta.kbVx = 0;
      meta.kbVy = 0;
      meta.idleTime = 0;
    }
    p.swordCount = Math.max(charCfg.bonuses.startingSwords, 2);
    p.hp = p.swordCount;
    p.maxHp = Math.max(1, p.swordCount);
    p.swordRange = 52;
    if (meta) {
      meta.weapons.orbit = p.swordCount;
      p.weaponsCsv = Object.entries(meta.weapons).map(([k, v]) => `${k}:${v}`).join(',');
    }
    this._recalcPlayerScale(p);
    const spawnPt = this._findSafeSpawnPoint(this.localId);
    p.x = spawnPt.x;
    p.y = spawnPt.y;
    if (meta) {
      meta.lastX = p.x;
      meta.lastY = p.y;
    }
  }

  _getActiveFightZones() {
    const fights = [];
    const players = [];
    this.players.forEach((p) => {
      if (p.alive) players.push(p);
    });
    for (let i = 0; i < players.length; i++) {
      for (let j = i + 1; j < players.length; j++) {
        const dx = players[i].x - players[j].x;
        const dy = players[i].y - players[j].y;
        if (dx * dx + dy * dy < 680 * 680) {
          fights.push({ x: (players[i].x + players[j].x) * 0.5, y: (players[i].y + players[j].y) * 0.5 });
        }
      }
    }
    this.enemies.forEach((e) => {
      if (e.hp <= 0) return;
      for (let i = 0; i < players.length; i++) {
        const dx = players[i].x - e.x;
        const dy = players[i].y - e.y;
        if (dx * dx + dy * dy < 620 * 620) {
          fights.push({ x: (players[i].x + e.x) * 0.5, y: (players[i].y + e.y) * 0.5 });
        }
      }
    });
    return fights;
  }

  _findSafeSpawnPoint(excludeId = '') {
    const others = [];
    this.players.forEach((p, id) => {
      if (id !== excludeId && p.alive) others.push(p);
    });
    const activeEnemies = [];
    this.enemies.forEach((e) => {
      if (e.hp > 0) activeEnemies.push(e);
    });
    const fights = this._getActiveFightZones();

    const maxR = Math.max(600, ARENA_RADIUS - 380);
    let bestPt = null;
    let bestScore = -Infinity;

    for (let i = 0; i < 72; i++) {
      const ang = Math.random() * Math.PI * 2;
      const dist = 280 + Math.sqrt(Math.random()) * (maxR - 280);
      const cx = Math.cos(ang) * dist;
      const cy = Math.sin(ang) * dist;

      let minPlayerDist = others.length > 0 ? Infinity : 3000;
      for (let j = 0; j < others.length; j++) {
        const d = Math.hypot(cx - others[j].x, cy - others[j].y);
        if (d < minPlayerDist) minPlayerDist = d;
      }

      let minEnemyDist = activeEnemies.length > 0 ? Infinity : 2000;
      for (let j = 0; j < activeEnemies.length; j++) {
        const d = Math.hypot(cx - activeEnemies[j].x, cy - activeEnemies[j].y);
        if (d < minEnemyDist) minEnemyDist = d;
      }

      let minFightDist = fights.length > 0 ? Infinity : 2000;
      for (let j = 0; j < fights.length; j++) {
        const d = Math.hypot(cx - fights[j].x, cy - fights[j].y);
        if (d < minFightDist) minFightDist = d;
      }

      const closePenalty =
        (minPlayerDist < 1100 ? (1100 - minPlayerDist) * 2.5 : 0) +
        (minEnemyDist < 950 ? (950 - minEnemyDist) * 2.5 : 0) +
        (minFightDist < 1050 ? (1050 - minFightDist) * 1.8 : 0);

      const score =
        Math.min(minPlayerDist, 2200) +
        Math.min(minEnemyDist, 1800) * 0.95 +
        Math.min(minFightDist, 1800) * 0.65 -
        closePenalty;

      if (score > bestScore) {
        bestScore = score;
        bestPt = { x: cx, y: cy };
      }
    }

    return bestPt || { x: 0, y: 0 };
  }

  _findQuietEnemySpawnPoint(anchor, minDist = 1150, maxDist = 2300) {
    const alivePlayers = [];
    this.players.forEach((p) => {
      if (p.alive) alivePlayers.push(p);
    });
    const activeEnemies = [];
    this.enemies.forEach((e) => {
      if (e.hp > 0) activeEnemies.push(e);
    });
    const fights = this._getActiveFightZones();

    const safeR = ARENA_RADIUS - 220;
    let bestPt = null;
    let bestScore = -Infinity;

    for (let i = 0; i < 64; i++) {
      let cx;
      let cy;
      if (i < 44 && anchor) {
        const ang = Math.random() * Math.PI * 2;
        const d = minDist + Math.random() * (maxDist - minDist);
        cx = anchor.x + Math.cos(ang) * d;
        cy = anchor.y + Math.sin(ang) * d;
        const rCenter = Math.hypot(cx, cy);
        if (rCenter > safeR) {
          const s = safeR / rCenter;
          cx *= s;
          cy *= s;
        }
      } else {
        const ang = Math.random() * Math.PI * 2;
        const r = 320 + Math.sqrt(Math.random()) * (safeR - 320);
        cx = Math.cos(ang) * r;
        cy = Math.sin(ang) * r;
      }

      let minPlayerDist = alivePlayers.length > 0 ? Infinity : 2200;
      for (let j = 0; j < alivePlayers.length; j++) {
        const d = Math.hypot(cx - alivePlayers[j].x, cy - alivePlayers[j].y);
        if (d < minPlayerDist) minPlayerDist = d;
      }

      let minFightDist = fights.length > 0 ? Infinity : 2000;
      for (let j = 0; j < fights.length; j++) {
        const d = Math.hypot(cx - fights[j].x, cy - fights[j].y);
        if (d < minFightDist) minFightDist = d;
      }

      let minEnemyDist = activeEnemies.length > 0 ? Infinity : 800;
      for (let j = 0; j < activeEnemies.length; j++) {
        const d = Math.hypot(cx - activeEnemies[j].x, cy - activeEnemies[j].y);
        if (d < minEnemyDist) minEnemyDist = d;
      }

      const anchorDist = anchor ? Math.hypot(cx - anchor.x, cy - anchor.y) : 1400;
      const anchorBandBonus = anchorDist >= minDist && anchorDist <= maxDist + 400 ? 450 : 0;
      const closePenalty =
        (minPlayerDist < 1020 ? (1020 - minPlayerDist) * 3.2 : 0) +
        (minFightDist < 950 ? (950 - minFightDist) * 2.4 : 0) +
        (minEnemyDist < 340 ? (340 - minEnemyDist) * 1.4 : 0);

      const score =
        Math.min(minPlayerDist, 2000) +
        Math.min(minFightDist, 1800) * 0.75 +
        Math.min(minEnemyDist, 700) * 0.4 +
        anchorBandBonus -
        closePenalty;

      if (score > bestScore) {
        bestScore = score;
        bestPt = { x: cx, y: cy };
      }
    }

    return bestPt || { x: 1400, y: 0 };
  }

  step(dt) {
    if (this.paused || this.phase !== 'playing') return;
    dt = Math.min(0.05, dt);
    this.matchTime += dt;
    const localPlayer = this.players.get(this.localId);
    this.wave = Math.max(1, localPlayer?.level || 1);

    const isPvp = this.mode === 'solo' || this.mode === 'battle_arena';
    const alivePlayers = [];
    this.players.forEach((p) => {
      if (p.alive) alivePlayers.push(p);
    });

    this._stepKingProgression();

    this.players.forEach((p, id) => {
      const meta = this.playerMeta.get(id);
      if (!meta) return;
      if (!p.alive) {
        if (p.isBot) {
          p.respawnTimer -= dt;
          if (p.respawnTimer <= 0) {
            const charCfg = CHARACTERS.find((c) => c.id === p.characterId) || CHARACTERS[0];
            p.alive = true;
            p.isKing = false;
            p.name = (p.name || 'Warrior').replace(/^King\s+/i, '');
            p.invulnTimer = 1.6;
            const timeFloor = Math.min(8, 2 + Math.floor(this.matchTime / 28));
            p.swordCount = Math.max(charCfg.bonuses.startingSwords, timeFloor);
            p.hp = p.swordCount;
            p.maxHp = Math.max(1, p.swordCount);
            this._recalcPlayerScale(p);
            const minOrbit = Math.round(44 * p.scale + 16);
            p.swordRange = Math.min(180, Math.max(minOrbit, 52 + p.swordCount * 1.8));
            meta.weapons.orbit = p.swordCount;
            p.weaponsCsv = Object.entries(meta.weapons).map(([k, v]) => `${k}:${v}`).join(',');
            meta.kbVx = 0;
            meta.kbVy = 0;
            const botSpawn = this._findSafeSpawnPoint(id);
            p.x = botSpawn.x;
            p.y = botSpawn.y;
          }
        }
        return;
      }

      if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);
      if (meta.comboTimer > 0) {
        meta.comboTimer = Math.max(0, meta.comboTimer - dt);
        if (meta.comboTimer <= 0) meta.comboCount = 0;
      }

      let dirX = this.input.dx;
      let dirY = this.input.dy;
      if (p.isBot) {
        // Bots gradually collect stray swords up to match floor, but only level up through kills
        meta.growthTimer -= dt;
        if (meta.growthTimer <= 0) {
          meta.growthTimer = p.isKing ? 4.5 : 7.0;
          const timeTargetSwords = Math.min(18, (p.isKing ? 5 : 2) + Math.floor(this.matchTime / 14));
          if (p.swordCount < timeTargetSwords) {
            this._collectSword(p, meta);
          }
        }

        meta.botThinkTimer -= dt;
        if (meta.botThinkTimer <= 0) {
          meta.botThinkTimer = 0.16;
          const bDir = this._computeBotDir(p, meta, isPvp);
          meta.dirX = bDir.dirX;
          meta.dirY = bDir.dirY;
        }
        dirX = meta.dirX;
        dirY = meta.dirY;
      }

      meta.isMoving = Math.abs(dirX) > 0.04 || Math.abs(dirY) > 0.04;
      if (!meta.isMoving) {
        meta.idleTime += dt;
      } else {
        meta.idleTime = 0;
      }

      if (meta.nitroCooldown > 0) meta.nitroCooldown = Math.max(0, meta.nitroCooldown - dt);

      const wantBoost = !p.isBot && this.input.boost;
      const canNitro = Boolean(wantBoost && meta.isMoving && p.nitro > 0.5 && meta.nitroCooldown <= 0);
      if (canNitro) {
        p.boosting = true;
        p.nitro = Math.max(0, p.nitro - 45 * dt);
        if (p.nitro <= 0.5) {
          p.nitro = 0;
          p.boosting = false;
          meta.nitroCooldown = 0.55;
        }
      } else {
        if (p.boosting) p.boosting = false;
        if (meta.nitroCooldown <= 0 && p.nitro < 100) {
          p.nitro = Math.min(100, p.nitro + 24 * dt);
        }
      }

      if (meta.isMoving) {
        const extraBlades = Math.max(0, (p.swordCount || 2) - 2);
        const sizeSlowMult = Math.max(0.45, 1 / (1 + extraBlades * 0.045 + Math.max(0, (p.scale || 1) - 1) * 0.25));
        const nitroMult = p.boosting ? 1.58 : 1;
        const kingMult = p.isKing ? 1.04 : 1;
        const effectiveSpeed = meta.speed * sizeSlowMult * nitroMult * kingMult;

        p.vx = dirX * effectiveSpeed;
        p.vy = dirY * effectiveSpeed;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      } else {
        p.vx = 0;
        p.vy = 0;
      }

      // Smooth elastic recoil velocity (eliminates sudden teleport flicker on sword clash)
      if (Math.abs(meta.kbVx) > 1 || Math.abs(meta.kbVy) > 1) {
        p.x += meta.kbVx * dt;
        p.y += meta.kbVy * dt;
        const decay = Math.exp(-10 * dt);
        meta.kbVx *= decay;
        meta.kbVy *= decay;
      } else {
        meta.kbVx = 0;
        meta.kbVy = 0;
      }

      const distSq = p.x * p.x + p.y * p.y;
      const maxR = ARENA_RADIUS - 28;
      if (distSq > maxR * maxR) {
        const ratio = maxR / Math.sqrt(distSq);
        p.x *= ratio;
        p.y *= ratio;
      }

      p.orbitAngle = (p.orbitAngle + p.swordOrbitSpeed * (meta.isMoving ? 1 : 0.22) * dt) % (Math.PI * 2);

      meta.hitCooldowns.forEach((t, k) => {
        if (t - dt <= 0) meta.hitCooldowns.delete(k);
        else meta.hitCooldowns.set(k, t - dt);
      });

      const pickupR = 76 * p.scale;
      const pickupRSq = pickupR * pickupR;
      const px = p.x;
      const py = p.y;
      this.orbs.forEach((orb, oid) => {
        const dx = orb.x - px;
        const dy = orb.y - py;
        if (dx * dx + dy * dy < pickupRSq) {
          if (orb.kind === 'sword') {
            this._collectSword(p, meta);
            if (id === this.localId) this.fxQueue.push({ t: 'sfx', name: 'clash' });
          } else if (orb.kind === 'coin' || orb.kind === 'coin_large') {
            p.coins += orb.value;
            p.score += orb.value * 4;
            if (id === this.localId) this.fxQueue.push({ t: 'sfx', name: 'coin' });
          }
          this.orbs.delete(oid);
        }
      });

      // All orbiting swords collide continuously across rivals & monsters
      this._stepOrbitCombat(p, meta, isPvp);
      if (meta.isMoving) {
        this._stepWeaponTimers(p, meta, dt, isPvp);
      }
    });

    const swordOrbs = [];
    const coinOrbs = [];
    this.orbs.forEach((o, oid) => {
      if (o.kind === 'sword') swordOrbs.push({ id: oid, orb: o });
      else if (o.kind === 'coin' || o.kind === 'coin_large') coinOrbs.push({ id: oid, orb: o });
    });

    this._stepSpawning(dt, swordOrbs.length, coinOrbs.length);
    this._stepEnemies(dt, alivePlayers, swordOrbs, coinOrbs);

    if (this.fxQueue.length > 0) {
      this.onFx?.(this.fxQueue.splice(0, 40));
    }
  }

  _uncrownPlayer(p) {
    if (!p) return;
    p.isKing = false;
    p.name = (p.name || 'Warrior').replace(/^King\s+/i, '');
  }

  _uncrownEnemy(e) {
    if (!e) return;
    e.isKing = false;
    e.name = (e.name || 'Guard').replace(/^King\s+/i, '');
  }

  _crownPlayer(p) {
    if (!p || !p.alive) return;
    this.players.forEach((other) => {
      if (other.id !== p.id) {
        this._uncrownPlayer(other);
      }
    });
    this.enemies.forEach((en) => {
      this._uncrownEnemy(en);
    });
    const cleanName = (p.name || 'Warrior').replace(/^King\s+/i, '');
    p.isKing = true;
    p.name = `King ${cleanName}`;
  }

  _crownEnemy(e) {
    if (!e || (e.hp ?? e.swordCount ?? 0) <= 0) return;
    this.players.forEach((other) => {
      this._uncrownPlayer(other);
    });
    this.enemies.forEach((en) => {
      if (en.id !== e.id) {
        this._uncrownEnemy(en);
      }
    });
    const cleanName = (e.name || 'Guard').replace(/^King\s+/i, '');
    e.isKing = true;
    e.name = `King ${cleanName}`;
  }

  _stepKingProgression() {
    let currentKing = null;
    let best = null;
    const isBetter = (a, b) => {
      if (!b) return true;
      if (a.lvl !== b.lvl) return a.lvl > b.lvl;
      if (a.swords !== b.swords) return a.swords > b.swords;
      return a.score > b.score;
    };

    this.players.forEach((p) => {
      if (!p.alive) return;
      const entry = {
        kind: 'player',
        id: p.id,
        ref: p,
        lvl: Math.max(1, p.level || 1),
        swords: p.swordCount || 0,
        score: p.score || 0,
      };
      if (p.isKing) {
        if (!currentKing) {
          currentKing = entry;
        } else {
          this._uncrownPlayer(p);
        }
      }
      if (isBetter(entry, best)) {
        best = entry;
      }
    });

    this.enemies.forEach((e) => {
      if ((e.hp ?? e.swordCount ?? 0) <= 0) return;
      const entry = {
        kind: 'enemy',
        id: e.id,
        ref: e,
        lvl: Math.max(1, e.swordCount || 1),
        swords: e.swordCount || 0,
        score: e.isBoss ? 1000 : 0,
      };
      if (e.isKing) {
        if (!currentKing) {
          currentKing = entry;
        } else {
          this._uncrownEnemy(e);
        }
      }
      if (isBetter(entry, best)) {
        best = entry;
      }
    });

    if (currentKing) {
      this.nextKingTime = Math.max(this.nextKingTime, this.matchTime + 6);
      // Largest level in the arena always takes the Crown (outside brief post-regicide grace)
      if (
        best &&
        (best.kind !== currentKing.kind || best.id !== currentKing.id) &&
        best.lvl > currentKing.lvl &&
        this.matchTime >= this.regicideUntil
      ) {
        if (best.kind === 'player') {
          this._crownPlayer(best.ref);
        } else {
          this._crownEnemy(best.ref);
        }
        this.fxQueue.push({ t: 'boss_spawn', name: best.ref.name });
      }
      return;
    }

    if (this.matchTime < this.nextKingTime || !best) return;

    if (best.kind === 'player') {
      this._crownPlayer(best.ref);
    } else {
      this._crownEnemy(best.ref);
    }
    this.fxQueue.push({ t: 'boss_spawn', name: best.ref.name });
    this.nextKingTime = this.matchTime + 8;
  }

  _computeBotDir(bot, meta, isPvp) {
    let sx = 0;
    let sy = 0;
    const bx = bot.x;
    const by = bot.y;
    const centerSq = bx * bx + by * by;
    const safeBorder = ARENA_RADIUS - 180;
    if (centerSq > safeBorder * safeBorder) {
      const d = Math.sqrt(centerSq) || 1;
      sx -= (bx / d) * 2.4;
      sy -= (by / d) * 2.4;
    }

    let nearPrey = null;
    let nearPreyDSq = 580 * 580;
    let nearThreat = null;
    let nearThreatDSq = 260 * 260;

    // 1. Evaluate rival players (bots actively hunt idle or weaker players, or duel as Kings)
    if (isPvp) {
      this.players.forEach((r, rid) => {
        if (rid === bot.id || !r.alive) return;
        const rMeta = this.playerMeta.get(rid);
        const dx = r.x - bx;
        const dy = r.y - by;
        const dSq = dx * dx + dy * dy;
        const rIdle = !rMeta?.isMoving || (rMeta?.idleTime || 0) >= 1.8;

        if (!bot.isKing && r.swordCount >= bot.swordCount + 3 && !rIdle) {
          if (dSq < nearThreatDSq) {
            nearThreatDSq = dSq;
            nearThreat = r;
          }
        } else if (bot.isKing || bot.swordCount >= r.swordCount || rIdle) {
          // Give huge priority to hunting stationary or weaker rivals across large distance
          const maxChaseSq = (bot.isKing || rIdle ? 1500 : 820) ** 2;
          const weightedDSq = rIdle ? dSq * 0.45 : dSq;
          if (dSq < maxChaseSq && weightedDSq < nearPreyDSq * 2.2) {
            nearPreyDSq = dSq;
            nearPrey = r;
          }
        }
      });
    }

    // 2. Evaluate NPC enemies / bosses
    this.enemies.forEach((e) => {
      if (e.isBoss && e.telegraphTimer > 0) {
        const tx = bx - e.telegraphX;
        const ty = by - e.telegraphY;
        const r = e.telegraphRadius + 40;
        if (tx * tx + ty * ty < r * r) {
          const td = Math.sqrt(tx * tx + ty * ty) || 1;
          sx += (tx / td) * 3.2;
          sy += (ty / td) * 3.2;
        }
      }
      const dx = e.x - bx;
      const dy = e.y - by;
      const dSq = dx * dx + dy * dy;
      if (e.swordCount >= bot.swordCount + (bot.isKing ? 1 : 0)) {
        if (dSq < nearThreatDSq) {
          nearThreatDSq = dSq;
          nearThreat = e;
        }
      } else if (!nearPrey && dSq < nearPreyDSq) {
        nearPreyDSq = dSq;
        nearPrey = e;
      }
    });

    // 3. Collect nearby swords & XP orbs to keep growing over time
    let nearOrb = null;
    let nearOrbScoreSq = 900 * 900;
    const lowSwords = (bot.swordCount || 0) <= 3;
    this.orbs.forEach((o) => {
      const dx = o.x - bx;
      const dy = o.y - by;
      const dSq = dx * dx + dy * dy;
      const weight = o.kind === 'sword' ? (lowSwords ? 0.06 : 0.16) : 0.9;
      const effSq = dSq * weight;
      if (effSq < nearOrbScoreSq) {
        nearOrbScoreSq = effSq;
        nearOrb = o;
      }
    });

    if (nearThreat) {
      const d = Math.sqrt(nearThreatDSq) || 1;
      sx += ((bx - nearThreat.x) / d) * 2.4;
      sy += ((by - nearThreat.y) / d) * 2.4;
    } else if (lowSwords && nearOrb) {
      const dx = nearOrb.x - bx;
      const dy = nearOrb.y - by;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      sx += (dx / d) * 1.6;
      sy += (dy / d) * 1.6;
    } else if (nearPrey && (nearPreyDSq < 680 * 680 || bot.isKing || !nearOrb)) {
      const d = Math.sqrt(nearPreyDSq) || 1;
      sx += ((nearPrey.x - bx) / d) * 1.6;
      sy += ((nearPrey.y - by) / d) * 1.6;
    } else if (nearOrb) {
      const dx = nearOrb.x - bx;
      const dy = nearOrb.y - by;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      sx += (dx / d) * 1.4;
      sy += (dy / d) * 1.4;
    } else {
      const local = this.players.get(this.localId);
      if (local && local.alive) {
        const dx = local.x - bx;
        const dy = local.y - by;
        const d = Math.sqrt(dx * dx + dy * dy) || 1;
        sx += dx / d;
        sy += dy / d;
      } else {
        const ang = this.matchTime * 0.65 + meta.botSeed;
        sx += Math.cos(ang);
        sy += Math.sin(ang);
      }
    }

    const mSq = sx * sx + sy * sy;
    if (mSq <= 0.0025) return { dirX: 0, dirY: 0 };
    const m = Math.sqrt(mSq);
    return { dirX: sx / m, dirY: sy / m };
  }

  _getPlayerSwordGeom(p) {
    const count = Math.max(0, p.swordCount || 0);
    const pScale = p.scale || 1;
    const range = p.swordRange || 86;
    const sScale = (0.78 + Math.min(0.65, (pScale - 1) * 0.6 + count * 0.025)) * 0.46;
    return {
      count,
      pScale,
      range,
      midReach: range + 46 * sScale,
      tipReach: range + 94 * sScale,
    };
  }

  _getEnemySwordGeom(e) {
    const count = Math.max(0, e.swordCount || 0);
    const eScale = e.scale || 1;
    const range = e.swordRange || 70;
    const esScale = ((e.isBoss ? 1.05 : 0.72) + Math.min(0.45, count * 0.025)) * 0.46;
    return {
      count,
      eScale,
      range,
      midReach: range + 46 * esScale,
      tipReach: range + 94 * esScale,
    };
  }

  _stepOrbitCombat(p, meta, isPvp) {
    const { count, pScale, range, midReach, tipReach } = this._getPlayerSwordGeom(p);
    const hasFire = (meta.weapons.fire || 0) > 0;
    const hitR = 20 * pScale;
    const stepAng = count > 0 ? (Math.PI * 2) / count : 0;
    const midX = new Array(count);
    const midY = new Array(count);
    const tipX = new Array(count);
    const tipY = new Array(count);
    for (let i = 0; i < count; i++) {
      const ang = p.orbitAngle + i * stepAng;
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);
      midX[i] = p.x + cosA * midReach;
      midY[i] = p.y + sinA * midReach;
      tipX[i] = p.x + cosA * tipReach;
      tipY[i] = p.y + sinA * tipReach;
    }

    const pOuter = count > 0 ? tipReach : 26 * pScale;

    // 1. Player Swords <-> Enemy Swords (head-corner tip collision & solid ring separation)
    this.enemies.forEach((e, eid) => {
      const em = this.enemyMeta.get(eid);
      const bdx = e.x - p.x;
      const bdy = e.y - p.y;
      const centerDist = Math.hypot(bdx, bdy) || 0.001;
      const eg = this._getEnemySwordGeom(e);
      const eOuter = eg.count > 0 ? eg.tipReach : e.radius;
      const minDensity = Math.min(1, Math.min(count, eg.count) / 5);
      const ringRatio = count > 0 && eg.count > 0 ? 0.64 + 0.10 * minDensity : 0.78;
      const outerKeep = Math.max(46, (pOuter + eOuter) * ringRatio);

      if (centerDist < outerKeep) {
        const nx = bdx / centerDist;
        const ny = bdy / centerDist;
        const push = Math.min((outerKeep - centerDist) * 0.36, 9);
        const pStronger = count > eg.count;
        const pShare = pStronger ? 0.2 : count < eg.count ? 0.75 : 0.48;
        const eShare = 1 - pShare;
        p.x = clamp(p.x - nx * push * pShare, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
        p.y = clamp(p.y - ny * push * pShare, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
        e.x = clamp(e.x + nx * push * eShare, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
        e.y = clamp(e.y + ny * push * eShare, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
      }

      if (count === 0) return;
      const maxReach = tipReach + eOuter + 32;
      if (centerDist > maxReach) return;

      const eStep = eg.count > 0 ? (Math.PI * 2) / eg.count : 0;
      const eAngle = e.orbitAngle || 0;
      const bladeClashR = 16 * pScale + 14 * eg.eScale;
      const bladeClashRSq = bladeClashR * bladeClashR;
      const bodyR = 18 * pScale + e.radius;
      const bodyRSq = bodyR * bodyR;
      const onCooldown = meta.hitCooldowns.has(eid);

      let collided = false;
      for (let i = 0; i < count && !collided; i++) {
        const sxTip = tipX[i];
        const syTip = tipY[i];
        const sxMid = midX[i];
        const syMid = midY[i];

        for (let j = 0; j < eg.count; j++) {
          const eAng = eAngle + j * eStep;
          const ecos = Math.cos(eAng);
          const esin = Math.sin(eAng);
          const exTip = e.x + ecos * eg.tipReach;
          const eyTip = e.y + esin * eg.tipReach;
          const exMid = e.x + ecos * eg.midReach;
          const eyMid = e.y + esin * eg.midReach;

          const dTT = (exTip - sxTip) ** 2 + (eyTip - syTip) ** 2;
          const dTM = (exMid - sxTip) ** 2 + (eyMid - syTip) ** 2;
          const dMT = (exTip - sxMid) ** 2 + (eyTip - syMid) ** 2;
          const bestDSq = Math.min(dTT, dTM, dMT);

          if (bestDSq < bladeClashRSq) {
            // Physically block at sword tips while letting stronger attacker press through
            const curDx = e.x - p.x;
            const curDy = e.y - p.y;
            const curDist = Math.hypot(curDx, curDy) || 0.001;
            const nx = curDx / curDist;
            const ny = curDy / curDist;
            const overlap = Math.min(14, Math.max(4, bladeClashR - Math.sqrt(bestDSq) + 2));
            const pStronger = count > eg.count;
            const pShare = pStronger ? 0.18 : count < eg.count ? 0.78 : 0.48;
            const eShare = 1 - pShare;
            p.x = clamp(p.x - nx * overlap * pShare, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
            p.y = clamp(p.y - ny * overlap * pShare, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
            e.x = clamp(e.x + nx * overlap * eShare, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
            e.y = clamp(e.y + ny * overlap * eShare, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);

            if (!onCooldown) {
              const cx = dTT <= dTM && dTT <= dMT ? (sxTip + exTip) * 0.5 : dTM <= dMT ? (sxTip + exMid) * 0.5 : (sxMid + exTip) * 0.5;
              const cy = dTT <= dTM && dTT <= dMT ? (syTip + eyTip) * 0.5 : dTM <= dMT ? (syTip + eyMid) * 0.5 : (syMid + eyTip) * 0.5;
              const mx = Math.round(cx);
              const my = Math.round(cy);
              this.fxQueue.push({ t: 'sword_clash', x: mx, y: my });
              meta.kbVx -= nx * (pStronger ? 65 : 195);
              meta.kbVy -= ny * (pStronger ? 65 : 195);
              if (em) {
                em.kbVx += nx * (pStronger ? 220 : 165);
                em.kbVy += ny * (pStronger ? 220 : 165);
              }
              this._damageEnemy(p, meta, e, eid, p.swordDamage, mx, my, hasFire);
              meta.hitCooldowns.set(eid, 0.14);
            }
            collided = true;
            break;
          }
        }

        if (!collided && !onCooldown) {
          const dTip = (e.x - sxTip) ** 2 + (e.y - syTip) ** 2;
          const dMid = (e.x - sxMid) ** 2 + (e.y - syMid) ** 2;
          if (Math.min(dTip, dMid) < bodyRSq) {
            const hx = dTip <= dMid ? sxTip : sxMid;
            const hy = dTip <= dMid ? syTip : syMid;
            this._damageEnemy(p, meta, e, eid, p.swordDamage, hx, hy, hasFire);
            meta.hitCooldowns.set(eid, 0.14);
            collided = true;
          }
        }
      }
    });

    // 2. All-Sword Collider: Player Swords <-> Rival Player Swords (head-corner clash & power-weighted separation)
    if (isPvp) {
      this.players.forEach((rival, rid) => {
        if (rid === p.id || !rival.alive || !this.players.has(rid)) return;
        const rivalMeta = this.playerMeta.get(rid);
        if (!rivalMeta) return;

        const pdx = rival.x - p.x;
        const pdy = rival.y - p.y;
        const centerDist = Math.hypot(pdx, pdy) || 0.001;
        const rg = this._getPlayerSwordGeom(rival);
        const rOuter = rg.count > 0 ? rg.tipReach : 26 * rg.pScale;
        const minDensity = Math.min(1, Math.min(count, rg.count) / 5);
        const ringRatio = count > 0 && rg.count > 0 ? 0.66 + 0.10 * minDensity : 0.78;
        const outerKeep = Math.max(48, (pOuter + rOuter) * ringRatio);

        if (p.id < rid && centerDist < outerKeep) {
          const nx = pdx / centerDist;
          const ny = pdy / centerDist;
          const push = Math.min((outerKeep - centerDist) * 0.36, 9);
          const pShare = count > rg.count ? 0.25 : count < rg.count ? 0.75 : 0.5;
          const rShare = 1 - pShare;
          p.x = clamp(p.x - nx * push * pShare * 2, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
          p.y = clamp(p.y - ny * push * pShare * 2, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
          rival.x = clamp(rival.x + nx * push * rShare * 2, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
          rival.y = clamp(rival.y + ny * push * rShare * 2, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
        }

        if (count === 0) return;
        const maxReach = tipReach + rOuter + 32;
        if (centerDist > maxReach) return;

        const rStep = rg.count > 0 ? (Math.PI * 2) / rg.count : 0;
        const rAngle = rival.orbitAngle || 0;
        const bladeClashR = 16 * pScale + 16 * rg.pScale;
        const bladeClashRSq = bladeClashR * bladeClashR;
        const bodyR = hitR + 22 * rg.pScale;
        const bodyRSq = bodyR * bodyR;
        const onCooldown = meta.hitCooldowns.has(rid);

        let collided = false;
        for (let i = 0; i < count && !collided; i++) {
          const sxTip = tipX[i];
          const syTip = tipY[i];
          const sxMid = midX[i];
          const syMid = midY[i];

          for (let j = 0; j < rg.count; j++) {
            const rAng = rAngle + j * rStep;
            const rcos = Math.cos(rAng);
            const rsin = Math.sin(rAng);
            const rxTip = rival.x + rcos * rg.tipReach;
            const ryTip = rival.y + rsin * rg.tipReach;
            const rxMid = rival.x + rcos * rg.midReach;
            const ryMid = rival.y + rsin * rg.midReach;

            const dTT = (rxTip - sxTip) ** 2 + (ryTip - syTip) ** 2;
            const dTM = (rxMid - sxTip) ** 2 + (ryMid - syTip) ** 2;
            const dMT = (rxTip - sxMid) ** 2 + (ryTip - syMid) ** 2;
            const bestDSq = Math.min(dTT, dTM, dMT);

            if (bestDSq < bladeClashRSq) {
              const curDx = rival.x - p.x;
              const curDy = rival.y - p.y;
              const curDist = Math.hypot(curDx, curDy) || 0.001;
              const nx = curDx / curDist;
              const ny = curDy / curDist;
              const overlap = Math.min(14, Math.max(4, bladeClashR - Math.sqrt(bestDSq) + 2));
              const pStronger = p.swordCount > rival.swordCount || (p.swordCount === rival.swordCount && (p.level || 1) > (rival.level || 1));
              const rStronger = rival.swordCount > p.swordCount || (rival.swordCount === p.swordCount && (rival.level || 1) > (p.level || 1));
              const pShare = pStronger ? 0.2 : rStronger ? 0.8 : 0.5;
              const rShare = 1 - pShare;
              p.x = clamp(p.x - nx * overlap * pShare, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
              p.y = clamp(p.y - ny * overlap * pShare, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
              rival.x = clamp(rival.x + nx * overlap * rShare, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
              rival.y = clamp(rival.y + ny * overlap * rShare, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);

              if (!onCooldown) {
                const cx = dTT <= dTM && dTT <= dMT ? (sxTip + rxTip) * 0.5 : dTM <= dMT ? (sxTip + rxMid) * 0.5 : (sxMid + rxTip) * 0.5;
                const cy = dTT <= dTM && dTT <= dMT ? (syTip + ryTip) * 0.5 : dTM <= dMT ? (syTip + ryMid) * 0.5 : (syMid + ryTip) * 0.5;
                const mx = Math.round(cx);
                const my = Math.round(cy);
                this.fxQueue.push({ t: 'sword_clash', x: mx, y: my });

                meta.kbVx -= nx * (pStronger ? 75 : rStronger ? 220 : 165);
                meta.kbVy -= ny * (pStronger ? 75 : rStronger ? 220 : 165);
                rivalMeta.kbVx += nx * (rStronger ? 75 : pStronger ? 220 : 165);
                rivalMeta.kbVy += ny * (rStronger ? 75 : pStronger ? 220 : 165);

                meta.hitCooldowns.set(rid, 0.15);
                rivalMeta.hitCooldowns.set(p.id, 0.15);

                const gap = Math.abs(p.swordCount - rival.swordCount);
                if (pStronger) {
                  const lvAdv = Math.max(0, (p.level || 1) - (rival.level || 1));
                  const weakerDrop = Math.min(rival.swordCount, Math.max(2, 1 + Math.ceil(gap * 0.65) + lvAdv * 2));
                  const counterChip = gap >= 15 && rival.swordCount >= 12 ? 2 : 1;
                  this._damagePlayer(p, meta, rival, weakerDrop, mx, my);
                  if (rival.swordCount > 0 && p.invulnTimer <= 0) {
                    this._damagePlayer(rival, rivalMeta, p, counterChip, mx, my);
                  }
                } else if (rStronger) {
                  const lvAdv = Math.max(0, (rival.level || 1) - (p.level || 1));
                  const weakerDrop = Math.min(p.swordCount, Math.max(2, 1 + Math.ceil(gap * 0.65) + lvAdv * 2));
                  const counterChip = gap >= 15 && p.swordCount >= 12 ? 2 : 1;
                  this._damagePlayer(rival, rivalMeta, p, weakerDrop, mx, my);
                  if (p.swordCount > 0 && rival.invulnTimer <= 0) {
                    this._damagePlayer(p, meta, rival, counterChip, mx, my);
                  }
                } else if (meta.isMoving && !rivalMeta.isMoving) {
                  this._damagePlayer(p, meta, rival, 2, mx, my);
                } else if (rivalMeta.isMoving && !meta.isMoving) {
                  this._damagePlayer(rival, rivalMeta, p, 2, mx, my);
                } else if (p.isKing && !rival.isKing) {
                  this._damagePlayer(p, meta, rival, 2, mx, my);
                } else if (rival.isKing && !p.isKing) {
                  this._damagePlayer(rival, rivalMeta, p, 2, mx, my);
                }
              }
              collided = true;
              break;
            }
          }

          if (!collided && !onCooldown && rival.invulnTimer <= 0) {
            const dTip = (rival.x - sxTip) ** 2 + (rival.y - syTip) ** 2;
            const dMid = (rival.x - sxMid) ** 2 + (rival.y - syMid) ** 2;
            if (Math.min(dTip, dMid) < bodyRSq) {
              const hx = dTip <= dMid ? sxTip : sxMid;
              const hy = dTip <= dMid ? syTip : syMid;
              meta.hitCooldowns.set(rid, 0.16);
              const gap = Math.max(0, p.swordCount - rival.swordCount);
              const lvAdv = Math.max(0, (p.level || 1) - (rival.level || 1));
              const drop = Math.min(rival.swordCount, Math.max(2, 1 + Math.ceil(gap * 0.65) + lvAdv * 2));
              this._damagePlayer(p, meta, rival, drop, hx, hy);
              collided = true;
            }
          }
        }
      });
    }
  }

  _stepWeaponTimers(p, meta, dt, isPvp) {
    const findTarget = (maxD = 420) => {
      let best = null;
      let bestD = maxD;
      this.enemies.forEach((e) => {
        const d = Math.hypot(e.x - p.x, e.y - p.y);
        if (d < bestD) {
          bestD = d;
          best = e;
        }
      });
      if (!best && isPvp) {
        this.players.forEach((r) => {
          if (r.id === p.id || !r.alive) return;
          const d = Math.hypot(r.x - p.x, r.y - p.y);
          if (d < bestD) {
            bestD = d;
            best = r;
          }
        });
      }
      return best;
    };

    const w = meta.weapons;
    if ((w.shadow || 0) > 0) {
      meta.attackTimers.shadow -= dt;
      if (meta.attackTimers.shadow <= 0) {
        meta.attackTimers.shadow = 1.6;
        const t = findTarget(340);
        if (t) {
          this.fxQueue.push({ t: 'shadow', x: t.x, y: t.y });
          if (this.enemies.has(t.id)) {
            this._damageEnemy(p, meta, t, t.id, p.swordDamage * 1.75, t.x, t.y, false, true);
          } else if (isPvp && this.players.has(t.id)) {
            this._damagePlayer(p, meta, t, 1, t.x, t.y);
          }
        }
      }
    }
  }

  _spawnProj(ownerId, kind, x, y, vx, vy, damage, pierce, ttl) {
    const id = `lp_${this.nextId++}`;
    this.projectiles.set(id, { id, ownerId, kind, x, y, vx, vy, angle: Math.atan2(vy, vx), radius: 14 });
    this.projMeta.set(id, { damage, pierce, ttl, maxTtl: ttl, hitSet: new Set() });
  }

  _stepProjectiles(dt, isPvp) {
    this.projectiles.forEach((proj, id) => {
      const pm = this.projMeta.get(id);
      if (!pm) return;
      pm.ttl -= dt;
      if (pm.ttl <= 0) {
        this.projectiles.delete(id);
        this.projMeta.delete(id);
        return;
      }
      if (proj.kind === 'returning' && pm.ttl < pm.maxTtl * 0.55) {
        const owner = this.players.get(proj.ownerId);
        if (owner) {
          const a = Math.atan2(owner.y - proj.y, owner.x - proj.x);
          proj.vx = Math.cos(a) * 520;
          proj.vy = Math.sin(a) * 520;
        }
      }
      proj.x += proj.vx * dt;
      proj.y += proj.vy * dt;
      proj.angle += 10 * dt;

      const owner = this.players.get(proj.ownerId);
      const ownerMeta = this.playerMeta.get(proj.ownerId);
      if (!owner || !ownerMeta) return;

      let consumed = false;
      this.enemies.forEach((e, eid) => {
        if (consumed || pm.hitSet.has(eid)) return;
        if (Math.hypot(e.x - proj.x, e.y - proj.y) < proj.radius + e.radius) {
          pm.hitSet.add(eid);
          if (proj.kind === 'explosive') {
            this.fxQueue.push({ t: 'explosion', x: proj.x, y: proj.y, r: 115 });
            this.enemies.forEach((ae, aeid) => {
              if (Math.hypot(ae.x - proj.x, ae.y - proj.y) <= 115 + ae.radius) {
                this._damageEnemy(owner, ownerMeta, ae, aeid, pm.damage, proj.x, proj.y, true);
              }
            });
            consumed = true;
          } else {
            this._damageEnemy(owner, ownerMeta, e, eid, pm.damage, proj.x, proj.y, (ownerMeta.weapons.fire || 0) > 0);
            pm.pierce -= 1;
            if (pm.pierce <= 0) consumed = true;
          }
        }
      });

      if (!consumed && isPvp) {
        this.players.forEach((r, rid) => {
          if (consumed || rid === owner.id || !r.alive || r.invulnTimer > 0 || pm.hitSet.has(rid)) return;
          if (Math.hypot(r.x - proj.x, r.y - proj.y) < proj.radius + 24 * r.scale) {
            pm.hitSet.add(rid);
            this._damagePlayer(owner, ownerMeta, r, 1, proj.x, proj.y);
            pm.pierce -= 1;
            if (pm.pierce <= 0) consumed = true;
          }
        });
      }

      if (consumed) {
        this.projectiles.delete(id);
        this.projMeta.delete(id);
      }
    });
  }

  _damageEnemy(attacker, attackerMeta, enemy, eid, rawDmg, hx, hy, applyBurn, forceCrit = false) {
    const em = this.enemyMeta.get(eid);
    if (enemy.swordCount >= attacker.swordCount) {
      const dx = enemy.x - attacker.x;
      const dy = enemy.y - attacker.y;
      const d = Math.hypot(dx, dy) || 1;
      if (em) {
        em.kbVx += (dx / d) * 180;
        em.kbVy += (dy / d) * 180;
      }
      const attackerHadBlades = attacker.swordCount > 0;
      this._scatterPlayerSwords(attacker, attackerMeta, enemy);
      // Mutual clash wear: even a giant enemy loses blades per clash as smaller attackers chip away
      if (attackerHadBlades && enemy.swordCount > 0) {
        const chip = Math.min(enemy.swordCount, attacker.swordCount >= 12 ? 2 : 1);
        enemy.swordCount = Math.max(0, enemy.swordCount - chip);
        enemy.hp = enemy.swordCount;
        this.fxQueue.push({ t: 'dmg', x: hx, y: hy, v: `-${chip}⚔`, c: 0 });
        if (enemy.swordCount <= 0) {
          this._killEnemy(attacker, enemy, eid);
        } else {
          enemy.swordRange = Math.max(68, 68 + enemy.swordCount * 3);
          enemy.scale = Math.max(1, (enemy.isBoss ? 1.45 : 1) + Math.max(0, enemy.swordCount - 1) * 0.025);
          this._scatterSwords(enemy.x, enemy.y, chip, 75, 145, enemy.swordSkin || 'iron_broadsword');
        }
      }
      return;
    }

    const gap = Math.max(0, attacker.swordCount - enemy.swordCount);
    const attackerLv = Math.max(1, attacker.level || 1);
    const rawDrop = 1 + Math.ceil(gap * 0.65) + (gap >= 2 ? 1 : 0) + (attackerLv > enemy.swordCount ? 1 : 0);
    const drop = Math.min(enemy.swordCount, enemy.isBoss ? Math.min(8, Math.max(2, rawDrop)) : rawDrop);
    enemy.swordCount = Math.max(0, enemy.swordCount - drop);
    enemy.hp = enemy.swordCount;

    const dx = enemy.x - attacker.x;
    const dy = enemy.y - attacker.y;
    const d = Math.hypot(dx, dy) || 1;
    const kbSpeed = enemy.isBoss ? 105 : 210;
    if (em) {
      em.kbVx += (dx / d) * kbSpeed;
      em.kbVy += (dy / d) * kbSpeed;
    }

    if (applyBurn && em) {
      enemy.burning = true;
      em.burnTimer = 2.5;
      em.burnOwnerId = attacker.id;
    }

    this.fxQueue.push({ t: 'dmg', x: hx, y: hy, v: `-${drop}⚔`, c: forceCrit ? 1 : 0 });

    if (enemy.swordCount <= 0) {
      this._killEnemy(attacker, enemy, eid);
    } else {
      enemy.swordRange = Math.max(68, 68 + enemy.swordCount * 3);
      enemy.scale = Math.max(1, (enemy.isBoss ? 1.45 : 1) + Math.max(0, enemy.swordCount - 1) * 0.025);
      this._scatterSwords(enemy.x, enemy.y, drop, 75, 145, enemy.swordSkin || 'iron_broadsword');
    }
  }

  _registerKillConfirm(attacker, attackerMeta, victimName, opts = {}) {
    if (!attacker) return null;
    const isFirstBlood = !this.firstBloodClaimed;
    this.firstBloodClaimed = true;
    let combo = 1;
    if (attackerMeta) {
      attackerMeta.comboCount = (attackerMeta.comboCount || 0) + 1;
      attackerMeta.comboTimer = 9.5;
      combo = attackerMeta.comboCount;
    }
    const streak = getKillStreakMeta({
      combo,
      totalKills: attacker.kills || 1,
      isFirstBlood,
      isKing: Boolean(opts.isKing),
      isBoss: Boolean(opts.isBoss),
    });

    this.fxQueue.push({
      t: 'kill_confirm',
      killerId: attacker.id,
      killerName: attacker.name || 'Warrior',
      victimName: victimName || 'Rival',
      isPvp: Boolean(opts.isPvp),
      isKing: Boolean(opts.isKing),
      isBoss: Boolean(opts.isBoss),
      isFirstBlood,
      combo,
      totalKills: attacker.kills || 1,
      title: streak.title,
      tier: streak.tier,
      rewardScore: opts.rewardScore || 0,
      rewardCoins: opts.rewardCoins || 0,
      x: Math.round(opts.x ?? attacker.x ?? 0),
      y: Math.round(opts.y ?? attacker.y ?? 0),
    });
    return { ...streak, combo, isFirstBlood };
  }

  _killEnemy(attacker, enemy, eid) {
    if (!this.enemies.has(eid)) return;
    const remainingSwords = Math.max(1, enemy.swordCount || 1);
    this.enemies.delete(eid);
    this.enemyMeta.delete(eid);
    const wasKing = Boolean(enemy.isKing);
    const enemyDisplayName = enemy.name || 'Arena Guard';
    const rewardScore = wasKing ? 500 : enemy.isBoss ? 500 : 40 + remainingSwords * 10;
    const rewardCoins = wasKing ? 45 : enemy.isBoss ? 40 : 4;
    attacker.kills += 1;
    attacker.score += rewardScore;
    attacker.coins += rewardCoins;
    this.fxQueue.push({ t: 'clash', x: enemy.x, y: enemy.y, win: 1 });

    this._scatterSwords(enemy.x, enemy.y, Math.min(14, remainingSwords), 55, 155, enemy.swordSkin || 'iron_broadsword');

    if (enemy.isBoss) {
      attacker.bossKills += 1;
      this.bossAlert = '';
      this.fxQueue.push({ t: 'boss_die', x: enemy.x, y: enemy.y, killer: attacker.name });
      for (let i = 0; i < 6; i++) {
        this._spawnOrb('coin_large', enemy.x + (Math.random() - 0.5) * 95, enemy.y + (Math.random() - 0.5) * 95, 15);
      }
    } else {
      const dropLarge = Math.random() < 0.25;
      this._spawnOrb(dropLarge ? 'coin_large' : 'coin', enemy.x + (Math.random() - 0.5) * 34, enemy.y + (Math.random() - 0.5) * 34, dropLarge ? 15 : 6);
    }

    const attackerMeta = this.playerMeta.get(attacker?.id);
    if (attacker?.alive && attackerMeta) {
      const killXp = wasKing
        ? Math.max(150, remainingSwords * 20)
        : enemy.isBoss
        ? 140 + remainingSwords * 10
        : Math.max(30, 22 + remainingSwords * 8);
      this._grantXp(attacker, attackerMeta, killXp);
    }
    if (wasKing && attacker?.alive) {
      this._crownPlayer(attacker);
      this.regicideUntil = this.matchTime + 4.0;
      this.fxQueue.push({ t: 'boss_spawn', name: attacker.name });
    }

    const streak = this._registerKillConfirm(attacker, attackerMeta, enemyDisplayName, {
      isPvp: false,
      isKing: wasKing,
      isBoss: Boolean(enemy.isBoss),
      rewardScore,
      rewardCoins,
      x: enemy.x,
      y: enemy.y,
    });

    this.fxQueue.push({
      t: 'kill_feed',
      killerId: attacker?.id || '',
      killer: attacker?.name || 'Blade Rival',
      victim: enemyDisplayName,
      isBoss: Boolean(enemy.isBoss),
      isKing: wasKing,
      badge: streak?.combo >= 2 || streak?.isFirstBlood || enemy.isBoss || wasKing ? streak?.title : '',
      msg: '',
    });
  }

  _damagePlayer(attacker, attackerMeta, victim, dropCountInput, hx, hy) {
    if (!victim.alive || victim.invulnTimer > 0) return;

    victim.invulnTimer = 0.14;
    const drop = Math.min(victim.swordCount, Math.max(1, Math.min(18, Math.round(dropCountInput || 1))));
    victim.swordCount = Math.max(0, victim.swordCount - drop);
    victim.hp = victim.swordCount;
    victim.maxHp = Math.max(1, victim.swordCount);

    const victimMeta = this.playerMeta.get(victim.id);
    if (victimMeta) {
      victimMeta.weapons.orbit = victim.swordCount;
      victim.weaponsCsv = Object.entries(victimMeta.weapons).map(([k, v]) => `${k}:${v}`).join(',');
    }
    this._recalcPlayerScale(victim);
    const minOrbit = Math.round(54 * victim.scale + 30);
    victim.swordRange = Math.min(265, Math.max(minOrbit, 80 + victim.swordCount * 4));

    if (drop > 0) {
      this._scatterSwords(victim.x, victim.y, drop, 120 * victim.scale, 210 * victim.scale, victim.skinId || 'default');
    }

    this.fxQueue.push({ t: 'dmg', x: hx, y: hy, v: `-${drop}⚔`, c: 2 });

    if (attacker && victimMeta) {
      const dx = victim.x - attacker.x;
      const dy = victim.y - attacker.y;
      const d = Math.hypot(dx, dy) || 1;
      const kbForce = attacker.swordCount > victim.swordCount ? 185 : 220;
      victimMeta.kbVx += (dx / d) * kbForce;
      victimMeta.kbVy += (dy / d) * kbForce;
    }

    if (victim.swordCount <= 0) {
      victim.hp = 0;
      victim.alive = false;
      const wasKing = Boolean(victim.isKing);
      const victimDisplayName = victim.name;
      this._uncrownPlayer(victim);
      if (victimMeta) {
        victimMeta.comboCount = 0;
        victimMeta.comboTimer = 0;
      }
      victim.respawnTimer = Number((2 + Math.random() * 3).toFixed(2));
      let streak = null;
      if (attacker && attacker.id !== victim.id) {
        const rewardScore = wasKing ? 500 : 250;
        const rewardCoins = wasKing ? 45 : 20;
        attacker.pvpKills += 1;
        attacker.kills += 1;
        attacker.score += rewardScore;
        attacker.coins += rewardCoins;
        if (attacker.alive && attackerMeta) {
          const killXp = wasKing ? Math.max(150, (victim.level || 1) * 25) : Math.max(48, 38 + (victim.level || 1) * 14);
          this._grantXp(attacker, attackerMeta, killXp);
        }
        if (wasKing && attacker.alive) {
          this._crownPlayer(attacker);
          this.regicideUntil = this.matchTime + 4.0;
          this.fxQueue.push({ t: 'boss_spawn', name: attacker.name });
        }
        streak = this._registerKillConfirm(attacker, attackerMeta, victimDisplayName, {
          isPvp: true,
          isKing: wasKing,
          isBoss: false,
          rewardScore,
          rewardCoins,
          x: victim.x,
          y: victim.y,
        });
      } else if (wasKing) {
        this.nextKingTime = Math.min(this.nextKingTime, this.matchTime + 6);
      }

      for (let i = 0; i < 4; i++) {
        this._spawnOrb(i < 2 ? 'coin_large' : 'coin', victim.x + (Math.random() - 0.5) * 70, victim.y + (Math.random() - 0.5) * 70, i < 2 ? 15 : 6);
      }

      const msg = attackerMeta?.deathMessage || DEFAULT_DEATH_MESSAGE;
      this.fxQueue.push({
        t: 'kill_feed',
        killerId: attacker?.id || '',
        killer: attacker?.name || 'Blade Rival',
        victim: victimDisplayName,
        isPvp: true,
        isKing: wasKing,
        badge: streak?.combo >= 2 || streak?.isFirstBlood || wasKing ? streak?.title : '',
        msg: attackerMeta?.publicKillAnnounce ? msg : '',
      });

      if (victim.id === this.localId) {
        this.paused = true;
        this.onKilled?.({
          killerId: attacker?.id || 'rival',
          killerName: attacker?.name || 'Blade Rival',
          killerCharacterId: attacker?.characterId || 'crimson_knight',
          killerSkinId: attacker?.skinId || 'molten_edge',
          deathMessage: msg,
          survivalTime: Math.floor(this.matchTime),
          kills: victim.kills,
          bossKills: victim.bossKills,
          pvpKills: victim.pvpKills,
          score: victim.score,
          coins: victim.coins,
          canRespawn: true,
        });
      }
    }
  }

  _grantXp(p, meta, amount) {
    p.xp += amount;
    p.score += amount;
    while (p.xp >= p.xpToNext) {
      p.xp -= p.xpToNext;
      p.level += 1;
      p.xpToNext = Math.round(p.xpToNext * 1.28 + 18);

      // Grant +1 Blade & power surge on level up (player size scales with level)
      this._collectSword(p, meta);
      this._recalcPlayerScale(p);
      p.swordDamage = Math.round(p.swordDamage * 1.1);
      p.swordOrbitSpeed = Math.min(9.5, Number((p.swordOrbitSpeed + 0.16).toFixed(2)));

      const milestoneWeapons = ['fire', 'shadow'];
      const wId = milestoneWeapons[(p.level - 2) % milestoneWeapons.length];
      if (wId) {
        this._applyUpgrade(p, meta, { category: 'weapon', weaponId: wId });
      }

      if (p.id === this.localId) {
        this.onLevelUp?.({ level: p.level });
      }
    }
  }

  _applyUpgrade(p, meta, choice) {
    if (choice.category === 'weapon') {
      const wId = choice.weaponId;
      if (wId === 'shield' || wId === 'lightning') return;
      meta.weapons[wId] = (meta.weapons[wId] || 0) + 1;
      if (wId === 'orbit') {
        p.swordCount = Math.min(30, p.swordCount + 1);
        p.swordRange = Math.min(180, p.swordRange + 2.5);
        p.hp = p.swordCount;
        p.maxHp = Math.max(1, p.swordCount);
        this._recalcPlayerScale(p);
      }
      for (const evo of WEAPON_EVOLUTIONS) {
        if (!meta.evolutions.has(evo.id) && evo.requires.every((r) => (meta.weapons[r] || 0) > 0)) {
          meta.evolutions.add(evo.id);
          p.swordDamage = Math.round(p.swordDamage * 1.25);
          p.evolutionsCsv = Array.from(meta.evolutions).join(',');
          this.fxQueue.push({ t: 'evo', playerId: p.id, name: evo.name });
        }
      }
    } else if (choice.category === 'stat') {
      if (choice.stat === 'damage') p.swordDamage = Math.round(p.swordDamage * 1.18);
      if (choice.stat === 'orbitSpeed') p.swordOrbitSpeed = Math.min(9.5, Number((p.swordOrbitSpeed * 1.22).toFixed(2)));
      if (choice.stat === 'range') p.swordRange = Math.min(180, Math.round(p.swordRange * 1.08));
      if (choice.stat === 'speed') meta.speed = Math.min(480, Math.round(meta.speed * 1.12));
    }
    p.weaponsCsv = Object.entries(meta.weapons).map(([k, v]) => `${k}:${v}`).join(',');
  }

  _recalcPlayerScale(p) {
    const lvl = Math.max(1, p.level || 1);
    p.scale = Math.min(2.6, Number((1 + (lvl - 1) * 0.085).toFixed(3)));
    const minOrbit = Math.round(44 * p.scale + 16);
    if ((p.swordRange || 52) < minOrbit) {
      p.swordRange = Math.min(180, minOrbit);
    }
  }

  _spawnOrb(kind, x, y, value) {
    if (this.orbs.size >= 320 && kind !== 'sword') return;
    if (this.orbs.size >= 520) return;
    const id = `lo_${this.nextId++}`;
    this.orbs.set(id, {
      id,
      kind,
      x: clamp(x, -ARENA_RADIUS + 40, ARENA_RADIUS - 40),
      y: clamp(y, -ARENA_RADIUS + 40, ARENA_RADIUS - 40),
      value,
    });
  }

  _scatterSwords(x, y, count, minDist = 65, maxDist = 145, skinId = null) {
    if (count <= 0) return;
    const baseAng = Math.random() * Math.PI * 2;
    const pts = [];
    for (let i = 0; i < count; i++) {
      const ang = baseAng + (i / Math.max(1, count)) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
      const dist = minDist + Math.random() * (maxDist - minDist);
      const tx = clamp(x + Math.cos(ang) * dist, -ARENA_RADIUS + 45, ARENA_RADIUS - 45);
      const ty = clamp(y + Math.sin(ang) * dist, -ARENA_RADIUS + 45, ARENA_RADIUS - 45);
      this._spawnOrb('sword', tx, ty, 1);
      pts.push({ x: Math.round(tx), y: Math.round(ty) });
    }
    if (pts.length > 0) {
      this.fxQueue.push({ t: 'scatter_swords', ox: Math.round(x), oy: Math.round(y), pts, skinId });
    }
  }

  _scatterPlayerSwords(p, meta, enemy, opts = {}) {
    const isStationaryHit = Boolean(opts.stationaryHit);
    if (!isStationaryHit && p.invulnTimer > 0) return;
    if (isStationaryHit && p.invulnTimer > 1.0) return;

    p.invulnTimer = isStationaryHit ? 0.18 : 0.16;

    const diff = Math.max(1, (enemy?.swordCount || p.swordCount) - p.swordCount + 1);
    const maxDrop = isStationaryHit ? 1 : Math.max(1, Math.min(8, Math.ceil(diff * 0.45)));
    const dropCount = Math.min(p.swordCount, maxDrop);

    if (dropCount > 0) {
      p.swordCount = Math.max(0, p.swordCount - dropCount);
      p.hp = p.swordCount;
      p.maxHp = Math.max(1, p.swordCount);
      this._recalcPlayerScale(p);
      const minOrbit = Math.round(44 * p.scale + 16);
      p.swordRange = Math.min(180, Math.max(minOrbit, 52 + p.swordCount * 1.8));
      meta.weapons.orbit = p.swordCount;
      p.weaponsCsv = Object.entries(meta.weapons).map(([k, v]) => `${k}:${v}`).join(',');
      this._scatterSwords(p.x, p.y, dropCount, 125 * p.scale, 205 * p.scale, p.skinId || 'default');
      this.fxQueue.push({ t: 'dmg', x: p.x, y: p.y - 14, v: `-${dropCount}⚔`, c: 2 });
    }

    if (enemy) {
      const dx = p.x - enemy.x;
      const dy = p.y - enemy.y;
      const d = Math.hypot(dx, dy) || 1;
      const em = this.enemyMeta.get(enemy.id);
      if (!isStationaryHit) {
        meta.kbVx += (dx / d) * 260;
        meta.kbVy += (dy / d) * 260;
        if (em) {
          em.kbVx -= (dx / d) * 280;
          em.kbVy -= (dy / d) * 280;
        }
      } else if (em) {
        em.kbVx -= (dx / d) * 140;
        em.kbVy -= (dy / d) * 140;
      }
    }
    this.fxQueue.push({ t: 'clash', x: p.x, y: p.y, win: 0 });

    if (p.swordCount <= 0) {
      this._triggerClashDeath(p, enemy || { id: 'monster', kind: 'crimson_knight', swordCount: 1, isBoss: false });
    }
  }

  _collectSword(p, meta) {
    if (p.swordCount < 30) {
      p.swordCount += 1;
      p.hp = p.swordCount;
      p.maxHp = Math.max(1, p.swordCount);
      p.swordRange = Math.min(265, p.swordRange + 4);
      meta.weapons.orbit = p.swordCount;
      p.weaponsCsv = Object.entries(meta.weapons).map(([k, v]) => `${k}:${v}`).join(',');
    } else {
      p.swordDamage += 3;
    }
    this._recalcPlayerScale(p);
    p.swordDamage += 2;
    p.swordOrbitSpeed = Math.min(9.5, Number((p.swordOrbitSpeed + 0.12).toFixed(2)));
    p.score += 25;
  }

  _collectEnemySword(e) {
    if (e.swordCount < 25) {
      e.swordCount += 1;
      e.hp = e.swordCount;
      e.maxHp = Math.max(e.maxHp, e.swordCount);
      e.swordRange = Math.min(165, e.swordRange + 3);
      e.scale = Math.min(1.6, (e.isBoss ? 1.45 : 1) + (e.swordCount - 1) * 0.025);
    }
    e.swordOrbitSpeed = Math.min(8.8, Number((e.swordOrbitSpeed + 0.12).toFixed(2)));
  }

  _getMaxEnemiesForLevel(level) {
    if (level <= 1) return 1;
    if (level === 2) return 2;
    if (level === 3) return 3;
    return Math.min(4, level);
  }

  _stepSpawning(dt, swordOrbsCount, coinOrbsCount = 0) {
    const local = this.players.get(this.localId);
    if (!local) return;
    // Scale threat over elapsed matchTime as well as local level so camping in place grows dangerous
    const timeThreat = 1 + Math.floor(this.matchTime / 20);
    const threatLevel = Math.max(1, local.level || 1, timeThreat);

    this.swordSpawnTimer -= dt;
    if (this.swordSpawnTimer <= 0) {
      this.swordSpawnTimer = 0.75;
      if (swordOrbsCount < 165) {
        const toSpawn = Math.min(10, 165 - swordOrbsCount);
        for (let i = 0; i < toSpawn; i++) {
          const ang = Math.random() * Math.PI * 2;
          const r = 140 + Math.sqrt(Math.random()) * (ARENA_RADIUS - 260);
          this._spawnOrb('sword', Math.cos(ang) * r, Math.sin(ang) * r, 1);
        }
      }
      if (coinOrbsCount < 105) {
        const toSpawnCoins = Math.min(6, 105 - coinOrbsCount);
        for (let i = 0; i < toSpawnCoins; i++) {
          const ang = Math.random() * Math.PI * 2;
          const r = 160 + Math.sqrt(Math.random()) * (ARENA_RADIUS - 280);
          const isLarge = Math.random() < 0.28;
          this._spawnOrb(isLarge ? 'coin_large' : 'coin', Math.cos(ang) * r, Math.sin(ang) * r, isLarge ? 15 : 5);
        }
      }
    }

    this.spawnTimer -= dt;
    const maxEnemies = this._getMaxEnemiesForLevel(threatLevel);

    if (this.spawnTimer <= 0 && this.enemies.size < maxEnemies) {
      this.spawnTimer = Math.max(0.45, 2.2 - (threatLevel - 1) * 0.2);
      const burstCount =
        threatLevel <= 1 ? 1 : threatLevel === 2 ? 2 : threatLevel === 3 ? 4 : threatLevel >= 8 ? 4 : 3;

      for (let b = 0; b < burstCount && this.enemies.size < maxEnemies; b++) {
        const pt = this._findQuietEnemySpawnPoint(local, 1150, 2250);
        const charSkin = CHARACTERS[Math.floor(Math.random() * CHARACTERS.length)].id;
        this._spawnEnemy(charSkin, pt.x, pt.y, false, threatLevel);
      }
    }

    if (threatLevel >= 3 || this.mode === 'boss_rush') {
      this.bossTimer -= dt;
      if (this.bossTimer <= 0) {
        this.bossTimer = Math.max(18, (this.mode === 'boss_rush' ? 20 : 44) - threatLevel * 1.2);
        const bossSkins = ['void_warlord', 'frost_warden', 'pyro_templar'];
        const bKind = bossSkins[this.bossIndex++ % bossSkins.length];
        const pt = this._findQuietEnemySpawnPoint(local, 1250, 2350);
        this._spawnEnemy(bKind, pt.x, pt.y, true, threatLevel);
        this.bossAlert = bKind === 'void_warlord' ? 'Void Blade Champion' : bKind === 'frost_warden' ? 'Frost Blade Sovereign' : 'Molten Warlord';
        this.fxQueue.push({ t: 'boss_spawn', name: this.bossAlert });
      }
    }
  }

  _spawnEnemy(kind, x, y, isBoss, threatLevel = 1) {
    const id = `le_${this.nextId++}`;
    const ws = 1 + (threatLevel - 1) * 0.24;
    const speedMult = 1 + Math.min(1.15, (threatLevel - 1) * 0.08);
    const maxSwords = Math.min(12, 1 + Math.floor((threatLevel - 1) * 0.75));
    const initialSwords = isBoss
      ? Math.max(4, Math.min(18, threatLevel + 2))
      : threatLevel <= 1
      ? 1
      : Math.random() < 0.55
      ? 1 + Math.floor(Math.random() * Math.max(1, Math.floor(maxSwords * 0.5)))
      : 1 + Math.floor(Math.random() * maxSwords);

    const swordSkin = SWORD_SKINS[Math.floor(Math.random() * SWORD_SKINS.length)].id;

    const enemyName = isBoss
      ? kind === 'void_warlord'
        ? 'Void Warlord'
        : kind === 'frost_warden'
        ? 'Frost Warden'
        : 'Molten Warlord'
      : BOT_NAMES[(this.nextId + Math.floor(Math.random() * BOT_NAMES.length)) % BOT_NAMES.length];

    this.enemies.set(id, {
      id,
      name: enemyName,
      kind,
      skinId: swordSkin,
      isBoss,
      isKing: false,
      x,
      y,
      hp: initialSwords,
      maxHp: Math.max(1, initialSwords),
      radius: isBoss ? 36 : 24,
      scale: isBoss ? 1.45 : 1 + (initialSwords - 1) * 0.025,
      swordCount: initialSwords,
      swordOrbitSpeed: 4.2 + Math.min(3.0, initialSwords * 0.14),
      swordRange: isBoss ? 98 : 68 + initialSwords * 3,
      orbitAngle: Math.random() * Math.PI * 2,
      burning: false,
      telegraphTimer: 0,
      telegraphX: 0,
      telegraphY: 0,
      telegraphRadius: 0,
    });
    const baseSpeed = isBoss ? 138 : 154;
    this.enemyMeta.set(id, {
      speed: Math.round(baseSpeed * speedMult),
      damage: isBoss ? Math.round(22 * ws) : Math.round(12 * ws),
      burnTimer: 0,
      burnTick: 0,
      burnOwnerId: null,
      attackCooldown: 0,
      kbVx: 0,
      kbVy: 0,
      coinCharge: 0,
      bossAbilityTimer: 4.5,
      patrolX: clamp(x + (Math.random() - 0.5) * 900, -ARENA_RADIUS + 200, ARENA_RADIUS - 200),
      patrolY: clamp(y + (Math.random() - 0.5) * 900, -ARENA_RADIUS + 200, ARENA_RADIUS - 200),
      targetSwordCount: Math.max(initialSwords + 1, Math.min(14, threatLevel + 1)),
    });
  }

  _stepEnemies(dt, alivePlayers, swordOrbs, coinOrbs = []) {
    this.enemies.forEach((e, eid) => {
      const em = this.enemyMeta.get(eid);
      if (!em) return;
      if (em.attackCooldown > 0) em.attackCooldown -= dt;

      e.orbitAngle = (e.orbitAngle + e.swordOrbitSpeed * dt) % (Math.PI * 2);

      if (em.burnTimer > 0) {
        em.burnTimer -= dt;
        em.burnTick -= dt;
        if (em.burnTick <= 0) {
          em.burnTick = 0.5;
          const owner = this.players.get(em.burnOwnerId);
          const om = this.playerMeta.get(em.burnOwnerId);
          if (owner && om && owner.swordCount > e.swordCount) {
            this._damageEnemy(owner, om, e, eid, Math.max(8, owner.swordDamage * 0.4), e.x, e.y, false);
            if (!this.enemies.has(eid)) return;
          }
        }
        if (em.burnTimer <= 0) e.burning = false;
      }

      if (e.isBoss) {
        if (e.telegraphTimer > 0) {
          e.telegraphTimer -= dt;
          if (e.telegraphTimer <= 0) {
            e.telegraphTimer = 0;
            this.fxQueue.push({ t: 'boss_slam', x: e.telegraphX, y: e.telegraphY, r: e.telegraphRadius });
            const rSq = e.telegraphRadius * e.telegraphRadius;
            for (let i = 0; i < alivePlayers.length; i++) {
              const p = alivePlayers[i];
              if (!p.alive || p.invulnTimer > 0 || e.swordCount < p.swordCount) continue;
              const dx = p.x - e.telegraphX;
              const dy = p.y - e.telegraphY;
              if (dx * dx + dy * dy <= rSq) {
                const om = this.playerMeta.get(p.id);
                if (om) this._scatterPlayerSwords(p, om, e);
              }
            }
            e.telegraphRadius = 0;
          }
        } else {
          em.bossAbilityTimer -= dt;
          if (em.bossAbilityTimer <= 0) {
            em.bossAbilityTimer = 5.2;
            e.telegraphX = e.x;
            e.telegraphY = e.y;
            e.telegraphRadius = 175;
            e.telegraphTimer = 1.35;
          }
        }
      }

      const ePickupR = 58 * e.scale;
      const ePickupRSq = ePickupR * ePickupR;
      let nearSword = null;
      let bestSwordDSq = 420 * 420;
      const ex = e.x;
      const ey = e.y;

      for (let i = swordOrbs.length - 1; i >= 0; i--) {
        const entry = swordOrbs[i];
        const orb = entry.orb;
        const dx = orb.x - ex;
        const dy = orb.y - ey;
        const dSq = dx * dx + dy * dy;
        if (dSq < ePickupRSq) {
          this._collectEnemySword(e);
          this.orbs.delete(entry.id);
          swordOrbs.splice(i, 1);
        } else if (dSq < bestSwordDSq) {
          bestSwordDSq = dSq;
          nearSword = orb;
        }
      }

      let nearCoin = null;
      let bestCoinDSq = 400 * 400;
      for (let i = coinOrbs.length - 1; i >= 0; i--) {
        const entry = coinOrbs[i];
        const orb = entry.orb;
        const dx = orb.x - ex;
        const dy = orb.y - ey;
        const dSq = dx * dx + dy * dy;
        if (dSq < ePickupRSq) {
          em.coinCharge = (em.coinCharge || 0) + (orb.kind === 'coin_large' ? 2 : 1);
          if (em.coinCharge >= 2) {
            em.coinCharge -= 2;
            this._collectEnemySword(e);
          }
          this.orbs.delete(entry.id);
          coinOrbs.splice(i, 1);
        } else {
          const effSq = orb.kind === 'coin_large' ? dSq * 0.5 : dSq;
          if (effSq < bestCoinDSq) {
            bestCoinDSq = effSq;
            nearCoin = orb;
          }
        }
      }

      let targetPlayer = null;
      let bestPlayerDSq = Infinity;
      const detectRangeSq = 1550 * 1550;
      for (let i = 0; i < alivePlayers.length; i++) {
        const p = alivePlayers[i];
        if (!p.alive || p.invulnTimer > 0.35) continue;
        const dx = p.x - ex;
        const dy = p.y - ey;
        const dSq = dx * dx + dy * dy;
        const pIdle = (this.playerMeta.get(p.id)?.idleTime || 0) >= 7.5;
        if ((dSq <= detectRangeSq || pIdle) && dSq < bestPlayerDSq) {
          bestPlayerDSq = dSq;
          targetPlayer = p;
        }
      }

      const targetStationary = targetPlayer ? !this.playerMeta.get(targetPlayer.id)?.isMoving : false;
      const nearLoot = nearSword || nearCoin;
      const bestLootDSq = nearSword ? bestSwordDSq : bestCoinDSq;
      const shouldSeekLoot =
        nearLoot &&
        !(targetStationary && bestPlayerDSq < 520 * 520) &&
        (!targetPlayer || e.swordCount < em.targetSwordCount || (e.swordCount <= targetPlayer.swordCount && bestLootDSq < bestPlayerDSq * 0.81));

      let moveTarget = shouldSeekLoot ? nearLoot : targetPlayer;
      if (!moveTarget) {
        const pdx = (em.patrolX ?? ex) - ex;
        const pdy = (em.patrolY ?? ey) - ey;
        if (pdx * pdx + pdy * pdy < 160 * 160 || em.patrolX == null) {
          const ang = Math.random() * Math.PI * 2;
          const dist = 350 + Math.random() * 1400;
          em.patrolX = clamp(Math.cos(ang) * dist, -ARENA_RADIUS + 200, ARENA_RADIUS - 200);
          em.patrolY = clamp(Math.sin(ang) * dist, -ARENA_RADIUS + 200, ARENA_RADIUS - 200);
        }
        moveTarget = { x: em.patrolX, y: em.patrolY };
      }

      if (moveTarget) {
        const dx = moveTarget.x - ex;
        const dy = moveTarget.y - ey;
        const d = Math.sqrt(dx * dx + dy * dy) || 1;
        const eExtraBlades = Math.max(0, (e.swordCount || 1) - 1);
        const eSizeSlow = Math.max(0.45, 1 / (1 + eExtraBlades * 0.045 + Math.max(0, (e.scale || 1) - 1) * 0.25));
        e.x += (dx / d) * em.speed * eSizeSlow * dt;
        e.y += (dy / d) * em.speed * eSizeSlow * dt;
      }

      if (Math.abs(em.kbVx) > 1 || Math.abs(em.kbVy) > 1) {
        e.x += em.kbVx * dt;
        e.y += em.kbVy * dt;
        const decay = Math.exp(-10 * dt);
        em.kbVx *= decay;
        em.kbVy *= decay;
      } else {
        em.kbVx = 0;
        em.kbVy = 0;
      }

      const distSqCenter = e.x * e.x + e.y * e.y;
      const maxR = ARENA_RADIUS - 32;
      if (distSqCenter > maxR * maxR) {
        const r = maxR / Math.sqrt(distSqCenter);
        e.x *= r;
        e.y *= r;
      }

      const eg = this._getEnemySwordGeom(e);
      const eOuter = eg.count > 0 ? eg.tipReach : e.radius;
      for (let i = 0; i < alivePlayers.length; i++) {
        const p = alivePlayers[i];
        if (!p.alive || !this.enemies.has(eid)) continue;
        const pg = this._getPlayerSwordGeom(p);
        const pOuter = pg.count > 0 ? pg.tipReach : 26 * pg.pScale;
        const dx = p.x - e.x;
        const dy = p.y - e.y;
        const dist = Math.hypot(dx, dy) || 0.001;
        const minDensity = Math.min(1, Math.min(pg.count, eg.count) / 5);
        const ringKeep = Math.max(44, (pOuter + eOuter) * (pg.count > 0 && eg.count > 0 ? 0.64 + 0.10 * minDensity : 0.78));
        if (dist < ringKeep) {
          const nx = dx / dist;
          const ny = dy / dist;
          const push = Math.min((ringKeep - dist) * 0.38, 9);
          e.x = clamp(e.x - nx * push, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
          e.y = clamp(e.y - ny * push, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
        }

        const collisionDist = e.radius * 0.95 + 22 * p.scale;
        if (dist < collisionDist) {
          const pMeta = this.playerMeta.get(p.id);
          if (!pMeta) continue;
          if (!pMeta.isMoving) {
            if (em.attackCooldown <= 0) {
              em.attackCooldown = 0.48;
              this._scatterPlayerSwords(p, pMeta, e, { stationaryHit: true, rawDmg: em.damage });
            }
          } else if (e.swordCount < p.swordCount) {
            this._killEnemy(p, e, eid);
          } else {
            this._scatterPlayerSwords(p, pMeta, e, { rawDmg: em.damage });
          }
        }
      }
    });
  }

  _triggerClashDeath(p, enemy) {
    const wasKing = Boolean(p.isKing);
    p.hp = 0;
    p.swordCount = 0;
    p.alive = false;
    this._uncrownPlayer(p);
    if (wasKing) {
      this.nextKingTime = Math.min(this.nextKingTime, this.matchTime + 6);
    }
    p.respawnTimer = 4.0;
    this.fxQueue.push({ t: 'clash', x: p.x, y: p.y, win: 0 });
    this.fxQueue.push({ t: 'player_death', x: p.x, y: p.y, isLocal: p.id === this.localId });

    if (p.id === this.localId) {
      const charInfo = CHARACTERS.find((c) => c.id === enemy.kind) || CHARACTERS[0];
      this.paused = true;
      this.onKilled?.({
        killerId: enemy.id,
        killerName: enemy.name || (enemy.isBoss ? `${charInfo.name} Champion` : charInfo.name),
        killerCharacterId: enemy.kind,
        killerSkinId: enemy.skinId || 'molten_edge',
        deathMessage: `0 Swords Left! Outbladed by ⚔${enemy.swordCount || 1}.`,
        survivalTime: Math.floor(this.matchTime),
        kills: p.kills,
        bossKills: p.bossKills,
        pvpKills: p.pvpKills,
        score: p.score,
        coins: p.coins,
        canRespawn: true,
      });
    }
  }
}
