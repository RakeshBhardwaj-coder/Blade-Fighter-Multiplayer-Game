import {
  ARENA_RADIUS,
  BOT_NAMES,
  CHARACTERS,
  SWORD_SKINS,
  UPGRADE_POOL,
  WEAPON_EVOLUTIONS,
  getKillGratitude,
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
    this.spawnTimer = 0.4;
    this.swordSpawnTimer = 1.8;
    this.bossTimer = mode === 'boss_rush' ? 6 : 42;
    this.bossIndex = 0;
    this.fxQueue = [];
    this.input = { dx: 0, dy: 0, boost: false };

    const localSpawn = this._findSafeSpawnPoint(this.localId);
    const charCfg = CHARACTERS.find((c) => c.id === characterId) || CHARACTERS[0];
    this._createPlayer(this.localId, {
      name: username || 'Warrior',
      isBot: false,
      characterId: charCfg.id,
      skinId: skinId || 'molten_edge',
      deathMessage: deathMessage || DEFAULT_DEATH_MESSAGE,
      publicKillAnnounce: Boolean(publicKillAnnounce),
      x: localSpawn.x,
      y: localSpawn.y,
    });

    // Spawn 3 bots so total participants is 4 (less crowded arena)
    const botCount = mode === 'endless' ? 0 : 3;
    const shuffled = [...BOT_NAMES].sort(() => Math.random() - 0.5);
    for (let i = 0; i < botCount; i++) {
      const bChar = CHARACTERS[(i + 1) % CHARACTERS.length];
      const botId = `bot_${i}`;
      const botSpawn = this._findSafeSpawnPoint(botId);
      this._createPlayer(botId, {
        name: shuffled[i] || `Blade${200 + i}`,
        isBot: true,
        characterId: bChar.id,
        skinId: ['molten_edge', 'glacial_fang', 'ember_serpent', 'storm_caller'][i % 4],
        deathMessage: ['Too slow!', 'Blade wins!', 'Better luck next time!', 'Skill issue!'][i % 4],
        publicKillAnnounce: false,
        x: botSpawn.x,
        y: botSpawn.y,
        botSeed: i * 11.3 + 1,
      });
    }

    for (let i = 0; i < 100; i++) {
      const ang = Math.random() * Math.PI * 2;
      const dist = 160 + Math.sqrt(Math.random()) * (ARENA_RADIUS - 320);
      this._spawnOrb('xp', Math.cos(ang) * dist, Math.sin(ang) * dist, 12);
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
      swordRange: 86,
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
      nitroCooldown: 0,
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
    p.invulnTimer = 2.5;
    p.nitro = 100;
    p.boosting = false;
    if (meta) meta.nitroCooldown = 0;
    p.swordCount = Math.max(charCfg.bonuses.startingSwords, 2);
    p.hp = p.swordCount;
    p.maxHp = Math.max(1, p.swordCount);
    p.swordRange = 86;
    if (meta) {
      meta.weapons.orbit = p.swordCount;
      p.weaponsCsv = Object.entries(meta.weapons).map(([k, v]) => `${k}:${v}`).join(',');
    }
    this._recalcPlayerScale(p);
    const spawnPt = this._findSafeSpawnPoint(this.localId);
    p.x = spawnPt.x;
    p.y = spawnPt.y;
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

    const maxR = Math.max(600, ARENA_RADIUS - 360);
    let bestPt = null;
    let bestScore = -1;

    for (let i = 0; i < 42; i++) {
      const ang = Math.random() * Math.PI * 2;
      const dist = 260 + Math.sqrt(Math.random()) * (maxR - 260);
      const cx = Math.cos(ang) * dist;
      const cy = Math.sin(ang) * dist;

      let minPlayerDist = others.length > 0 ? Infinity : 3000;
      for (let j = 0; j < others.length; j++) {
        const d = Math.hypot(cx - others[j].x, cy - others[j].y);
        if (d < minPlayerDist) minPlayerDist = d;
      }

      let minEnemyDist = activeEnemies.length > 0 ? Infinity : 1200;
      for (let j = 0; j < activeEnemies.length; j++) {
        const d = Math.hypot(cx - activeEnemies[j].x, cy - activeEnemies[j].y);
        if (d < minEnemyDist) minEnemyDist = d;
      }

      const score = Math.min(minPlayerDist, 2400) + Math.min(minEnemyDist, 800) * 0.55;
      if (score > bestScore) {
        bestScore = score;
        bestPt = { x: cx, y: cy };
      }
    }

    return bestPt || { x: 0, y: 0 };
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

    this.players.forEach((p, id) => {
      const meta = this.playerMeta.get(id);
      if (!meta) return;
      if (!p.alive) {
        if (p.isBot) {
          p.respawnTimer -= dt;
          if (p.respawnTimer <= 0) {
            const charCfg = CHARACTERS.find((c) => c.id === p.characterId) || CHARACTERS[0];
            p.alive = true;
            p.invulnTimer = 2.0;
            p.swordCount = Math.max(charCfg.bonuses.startingSwords, 2);
            p.hp = p.swordCount;
            p.maxHp = Math.max(1, p.swordCount);
            p.swordRange = 86;
            meta.weapons.orbit = p.swordCount;
            p.weaponsCsv = Object.entries(meta.weapons).map(([k, v]) => `${k}:${v}`).join(',');
            this._recalcPlayerScale(p);
            const botSpawn = this._findSafeSpawnPoint(id);
            p.x = botSpawn.x;
            p.y = botSpawn.y;
          }
        }
        return;
      }

      if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);

      let dirX = this.input.dx;
      let dirY = this.input.dy;
      if (p.isBot) {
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
        const sizeSlowMult = Math.max(0.78, 1 / (1 + Math.max(0, p.scale - 1) * 0.18));
        const nitroMult = p.boosting ? 1.58 : 1;
        const effectiveSpeed = meta.speed * sizeSlowMult * nitroMult;

        p.vx = dirX * effectiveSpeed;
        p.vy = dirY * effectiveSpeed;
        p.x += p.vx * dt;
        p.y += p.vy * dt;

        const distSq = p.x * p.x + p.y * p.y;
        const maxR = ARENA_RADIUS - 28;
        if (distSq > maxR * maxR) {
          const ratio = maxR / Math.sqrt(distSq);
          p.x *= ratio;
          p.y *= ratio;
        }
      } else {
        p.vx = 0;
        p.vy = 0;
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
          } else if (orb.kind === 'coin') {
            p.coins += orb.value;
            p.score += orb.value * 2;
            if (id === this.localId) this.fxQueue.push({ t: 'sfx', name: 'coin' });
          } else {
            this._grantXp(p, meta, orb.value);
            if (id === this.localId) this.fxQueue.push({ t: 'sfx', name: 'xp' });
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
    this.orbs.forEach((o, oid) => {
      if (o.kind === 'sword') swordOrbs.push({ id: oid, orb: o });
    });

    this._stepSpawning(dt, swordOrbs.length);
    this._stepEnemies(dt, alivePlayers, swordOrbs);

    if (this.fxQueue.length > 0) {
      this.onFx?.(this.fxQueue.splice(0, 40));
    }
  }

  _computeBotDir(bot, meta) {
    let sx = 0;
    let sy = 0;
    const bx = bot.x;
    const by = bot.y;
    const centerSq = bx * bx + by * by;
    const safeBorder = ARENA_RADIUS - 160;
    if (centerSq > safeBorder * safeBorder) {
      const d = Math.sqrt(centerSq) || 1;
      sx -= (bx / d) * 2.4;
      sy -= (by / d) * 2.4;
    }

    let nearPrey = null;
    let nearPreyDSq = 420 * 420;
    let nearThreat = null;
    let nearThreatDSq = 220 * 220;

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
      if (e.swordCount >= bot.swordCount) {
        if (dSq < nearThreatDSq) {
          nearThreatDSq = dSq;
          nearThreat = e;
        }
      } else if (dSq < nearPreyDSq) {
        nearPreyDSq = dSq;
        nearPrey = e;
      }
    });

    let nearOrb = null;
    let nearOrbScoreSq = 320 * 320;
    const lowSwords = (bot.swordCount || 0) <= 1;
    this.orbs.forEach((o) => {
      const dx = o.x - bx;
      const dy = o.y - by;
      const dSq = dx * dx + dy * dy;
      const weight = o.kind === 'sword' ? (lowSwords ? 0.08 : 0.16) : 1;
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
    } else if (nearOrb) {
      const dx = nearOrb.x - bx;
      const dy = nearOrb.y - by;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      sx += (dx / d) * 1.5;
      sy += (dy / d) * 1.5;
    } else if (nearPrey) {
      const d = Math.sqrt(nearPreyDSq) || 1;
      sx += (nearPrey.x - bx) / d;
      sy += (nearPrey.y - by) / d;
    } else {
      const ang = this.matchTime * 0.65 + meta.botSeed;
      sx += Math.cos(ang);
      sy += Math.sin(ang);
    }

    const mSq = sx * sx + sy * sy;
    if (mSq <= 0.0025) return { dirX: 0, dirY: 0 };
    const m = Math.sqrt(mSq);
    return { dirX: sx / m, dirY: sy / m };
  }

  _stepOrbitCombat(p, meta, isPvp) {
    const count = Math.max(0, p.swordCount);
    if (count === 0) return;

    const hasFire = (meta.weapons.fire || 0) > 0;
    const hitR = 24 * p.scale;
    const stepAng = (Math.PI * 2) / count;
    const swordX = new Array(count);
    const swordY = new Array(count);
    for (let i = 0; i < count; i++) {
      const ang = p.orbitAngle + i * stepAng;
      swordX[i] = p.x + Math.cos(ang) * p.swordRange;
      swordY[i] = p.y + Math.sin(ang) * p.swordRange;
    }

    // 1. Player Swords <-> Enemy Swords & Enemy Body
    this.enemies.forEach((e, eid) => {
      if (meta.hitCooldowns.has(eid)) return;
      const maxReach = p.swordRange + (e.swordRange || 70) + 56;
      const bdx = e.x - p.x;
      const bdy = e.y - p.y;
      if (bdx * bdx + bdy * bdy > maxReach * maxReach) return;

      const eCount = Math.max(0, e.swordCount || 0);
      const eStep = eCount > 0 ? (Math.PI * 2) / eCount : 0;
      const eAngle = e.orbitAngle || 0;
      const eHitR = hitR + 18 * (e.scale || 1);
      const eHitRSq = eHitR * eHitR;
      const bodyR = hitR + e.radius;
      const bodyRSq = bodyR * bodyR;

      let collided = false;
      for (let i = 0; i < count && !collided; i++) {
        const sx = swordX[i];
        const sy = swordY[i];

        for (let j = 0; j < eCount; j++) {
          const eAng = eAngle + j * eStep;
          const ex = e.x + Math.cos(eAng) * (e.swordRange || 70);
          const ey = e.y + Math.sin(eAng) * (e.swordRange || 70);
          const dx = ex - sx;
          const dy = ey - sy;
          if (dx * dx + dy * dy < eHitRSq) {
            this.fxQueue.push({ t: 'sword_clash', x: Math.round((sx + ex) * 0.5), y: Math.round((sy + ey) * 0.5) });
            this._damageEnemy(p, meta, e, eid, p.swordDamage, sx, sy, hasFire);
            meta.hitCooldowns.set(eid, 0.3);
            collided = true;
            break;
          }
        }

        if (!collided) {
          const dx = e.x - sx;
          const dy = e.y - sy;
          if (dx * dx + dy * dy < bodyRSq) {
            this._damageEnemy(p, meta, e, eid, p.swordDamage, sx, sy, hasFire);
            meta.hitCooldowns.set(eid, 0.3);
            collided = true;
          }
        }
      }
    });

    // 2. All-Sword Collider: Player Swords <-> Rival Player Swords & Rival Body
    if (isPvp) {
      this.players.forEach((rival, rid) => {
        if (rid === p.id || !rival.alive || !this.players.has(rid)) return;
        if (meta.hitCooldowns.has(rid)) return;

        const maxReach = p.swordRange + (rival.swordRange || 86) + 56;
        const pdx = rival.x - p.x;
        const pdy = rival.y - p.y;
        if (pdx * pdx + pdy * pdy > maxReach * maxReach) return;

        const rivalMeta = this.playerMeta.get(rid);
        if (!rivalMeta) return;
        const rCount = Math.max(0, rival.swordCount || 0);
        const rStep = rCount > 0 ? (Math.PI * 2) / rCount : 0;
        const rAngle = rival.orbitAngle || 0;
        const swordPairR = hitR + 22 * (rival.scale || 1);
        const swordPairRSq = swordPairR * swordPairR;
        const bodyR = hitR + 24 * (rival.scale || 1);
        const bodyRSq = bodyR * bodyR;

        let collided = false;
        for (let i = 0; i < count && !collided; i++) {
          const sx = swordX[i];
          const sy = swordY[i];

          for (let j = 0; j < rCount; j++) {
            const rAng = rAngle + j * rStep;
            const rx = rival.x + Math.cos(rAng) * (rival.swordRange || 86);
            const ry = rival.y + Math.sin(rAng) * (rival.swordRange || 86);
            const dx = rx - sx;
            const dy = ry - sy;
            if (dx * dx + dy * dy < swordPairRSq) {
              const mx = Math.round((sx + rx) * 0.5);
              const my = Math.round((sy + ry) * 0.5);
              this.fxQueue.push({ t: 'sword_clash', x: mx, y: my });

              const bDist = Math.hypot(pdx, pdy) || 1;
              p.x = clamp(p.x - (pdx / bDist) * 26, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
              p.y = clamp(p.y - (pdy / bDist) * 26, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
              rival.x = clamp(rival.x + (pdx / bDist) * 26, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
              rival.y = clamp(rival.y + (pdy / bDist) * 26, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);

              meta.hitCooldowns.set(rid, 0.4);
              rivalMeta.hitCooldowns.set(p.id, 0.4);

              if (p.swordCount > rival.swordCount) {
                this._damagePlayer(p, meta, rival, 1, mx, my);
              } else if (rival.swordCount > p.swordCount) {
                this._damagePlayer(rival, rivalMeta, p, 1, mx, my);
              } else if (meta.isMoving && !rivalMeta.isMoving) {
                this._damagePlayer(p, meta, rival, 1, mx, my);
              } else if (rivalMeta.isMoving && !meta.isMoving) {
                this._damagePlayer(rival, rivalMeta, p, 1, mx, my);
              }
              collided = true;
              break;
            }
          }

          if (!collided && rival.invulnTimer <= 0) {
            const dx = rival.x - sx;
            const dy = rival.y - sy;
            if (dx * dx + dy * dy < bodyRSq) {
              meta.hitCooldowns.set(rid, 0.42);
              const drop = p.swordCount > rival.swordCount + 3 ? 2 : 1;
              this._damagePlayer(p, meta, rival, drop, sx, sy);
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
    if (enemy.swordCount >= attacker.swordCount) {
      const dx = enemy.x - attacker.x;
      const dy = enemy.y - attacker.y;
      const d = Math.hypot(dx, dy) || 1;
      enemy.x += (dx / d) * 18;
      enemy.y += (dy / d) * 18;
      this._scatterPlayerSwords(attacker, attackerMeta, enemy);
      return;
    }

    const drop = Math.min(enemy.swordCount, attacker.swordCount - enemy.swordCount >= 3 ? 2 : 1);
    enemy.swordCount = Math.max(0, enemy.swordCount - drop);
    enemy.hp = enemy.swordCount;

    const dx = enemy.x - attacker.x;
    const dy = enemy.y - attacker.y;
    const d = Math.hypot(dx, dy) || 1;
    const kb = enemy.isBoss ? 10 : 24;
    enemy.x += (dx / d) * kb;
    enemy.y += (dy / d) * kb;

    if (applyBurn) {
      enemy.burning = true;
      const em = this.enemyMeta.get(eid);
      if (em) {
        em.burnTimer = 2.5;
        em.burnOwnerId = attacker.id;
      }
    }

    this.fxQueue.push({ t: 'dmg', x: hx, y: hy, v: `-${drop}⚔`, c: forceCrit ? 1 : 0 });

    if (enemy.swordCount <= 0) {
      this._killEnemy(attacker, enemy, eid);
    } else {
      enemy.swordRange = Math.max(68, 68 + enemy.swordCount * 3);
      enemy.scale = Math.max(1, (enemy.isBoss ? 1.45 : 1) + Math.max(0, enemy.swordCount - 1) * 0.025);
      this._scatterSwords(enemy.x, enemy.y, drop, 75, 145);
    }
  }

  _killEnemy(attacker, enemy, eid) {
    if (!this.enemies.has(eid)) return;
    const remainingSwords = Math.max(1, enemy.swordCount || 1);
    this.enemies.delete(eid);
    this.enemyMeta.delete(eid);
    attacker.kills += 1;
    attacker.score += enemy.isBoss ? 500 : 40 + remainingSwords * 10;
    this.fxQueue.push({ t: 'clash', x: enemy.x, y: enemy.y, win: 1 });

    this._scatterSwords(enemy.x, enemy.y, Math.min(14, remainingSwords), 55, 155);

    if (enemy.isBoss) {
      attacker.bossKills += 1;
      this.bossAlert = '';
      this.fxQueue.push({ t: 'boss_die', x: enemy.x, y: enemy.y, killer: attacker.name });
      for (let i = 0; i < 8; i++) {
        this._spawnOrb(i % 2 === 0 ? 'xp_large' : 'coin', enemy.x + (Math.random() - 0.5) * 90, enemy.y + (Math.random() - 0.5) * 90, i % 2 === 0 ? 45 : 25);
      }
    } else {
      this._spawnOrb(Math.random() < 0.35 ? 'coin' : 'xp', enemy.x + (Math.random() - 0.5) * 30, enemy.y + (Math.random() - 0.5) * 30, Math.random() < 0.35 ? 10 : 18);
    }

    this.fxQueue.push({
      t: 'kill_feed',
      killer: attacker?.name || 'Blade Rival',
      victim: enemy.name || 'Arena Guard',
      msg: '',
    });

    if (attacker.id === this.localId) {
      this.fxQueue.push({
        t: 'gratitude',
        playerId: attacker.id,
        text: `${attacker.name} killed ${enemy.name || 'Guard'}! ${getKillGratitude(attacker.kills)}`,
      });
    }
  }

  _damagePlayer(attacker, attackerMeta, victim, dropCountInput, hx, hy) {
    if (!victim.alive || victim.invulnTimer > 0) return;

    victim.invulnTimer = 0.55;
    const drop = Math.min(victim.swordCount, Math.max(1, Math.min(3, Math.round(dropCountInput || 1))));
    victim.swordCount = Math.max(0, victim.swordCount - drop);
    victim.hp = victim.swordCount;
    victim.maxHp = Math.max(1, victim.swordCount);

    const victimMeta = this.playerMeta.get(victim.id);
    if (victimMeta) {
      victimMeta.weapons.orbit = victim.swordCount;
      victim.weaponsCsv = Object.entries(victimMeta.weapons).map(([k, v]) => `${k}:${v}`).join(',');
    }
    victim.swordRange = Math.max(76, 80 + victim.swordCount * 4);
    this._recalcPlayerScale(victim);

    if (drop > 0) {
      this._scatterSwords(victim.x, victim.y, drop, 120 * victim.scale, 210 * victim.scale);
    }

    this.fxQueue.push({ t: 'dmg', x: hx, y: hy, v: `-${drop}⚔`, c: 2 });

    if (attacker) {
      const dx = victim.x - attacker.x;
      const dy = victim.y - attacker.y;
      const d = Math.hypot(dx, dy) || 1;
      victim.x = clamp(victim.x + (dx / d) * 34, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
      victim.y = clamp(victim.y + (dy / d) * 34, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
    }

    if (victim.swordCount <= 0) {
      victim.hp = 0;
      victim.alive = false;
      victim.respawnTimer = Number((2 + Math.random() * 3).toFixed(2));
      if (attacker && attacker.id !== victim.id) {
        attacker.pvpKills += 1;
        attacker.kills += 1;
        attacker.score += 250;
        attacker.coins += 20;
        if (attacker.id === this.localId) {
          this.fxQueue.push({
            t: 'gratitude',
            playerId: attacker.id,
            text: `${attacker.name} killed ${victim.name}! ${getKillGratitude(attacker.kills)}`,
          });
        }
      }

      for (let i = 0; i < 4; i++) {
        this._spawnOrb('xp_large', victim.x + (Math.random() - 0.5) * 60, victim.y + (Math.random() - 0.5) * 60, 28);
      }

      const msg = attackerMeta?.deathMessage || DEFAULT_DEATH_MESSAGE;
      this.fxQueue.push({
        t: 'kill_feed',
        killer: attacker?.name || 'Blade Rival',
        victim: victim.name,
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
      meta.speed = Math.min(480, Math.round(meta.speed * 1.03));

      // Grant +1 Blade & power surge on level up (no rotating blue shields or blue enemy lines)
      this._collectSword(p, meta);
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
        p.swordRange = Math.min(220, p.swordRange + 4);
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
      if (choice.stat === 'range') p.swordRange = Math.min(220, Math.round(p.swordRange * 1.15));
      if (choice.stat === 'speed') meta.speed = Math.min(480, Math.round(meta.speed * 1.12));
    }
    p.weaponsCsv = Object.entries(meta.weapons).map(([k, v]) => `${k}:${v}`).join(',');
  }

  _recalcPlayerScale(p) {
    p.scale = Math.min(2.35, Number((1 + Math.max(0, p.swordCount - 2) * 0.045 + Math.max(0, p.level - 1) * 0.02).toFixed(3)));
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

  _scatterSwords(x, y, count, minDist = 65, maxDist = 145) {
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
      this.fxQueue.push({ t: 'scatter_swords', ox: Math.round(x), oy: Math.round(y), pts });
    }
  }

  _scatterPlayerSwords(p, meta, enemy, opts = {}) {
    const isStationaryHit = Boolean(opts.stationaryHit);
    if (!isStationaryHit && p.invulnTimer > 0) return;
    if (isStationaryHit && p.invulnTimer > 1.0) return;

    p.invulnTimer = isStationaryHit ? 0.55 : 0.65;

    const diff = Math.max(1, (enemy?.swordCount || p.swordCount) - p.swordCount + 1);
    const maxDrop = isStationaryHit ? 1 : Math.max(1, Math.min(3, Math.ceil(diff / 2)));
    const dropCount = Math.min(p.swordCount, maxDrop);

    if (dropCount > 0) {
      p.swordCount = Math.max(0, p.swordCount - dropCount);
      p.hp = p.swordCount;
      p.maxHp = Math.max(1, p.swordCount);
      p.swordRange = Math.max(76, 80 + p.swordCount * 4);
      meta.weapons.orbit = p.swordCount;
      p.weaponsCsv = Object.entries(meta.weapons).map(([k, v]) => `${k}:${v}`).join(',');
      this._recalcPlayerScale(p);
      this._scatterSwords(p.x, p.y, dropCount, 125 * p.scale, 205 * p.scale);
      this.fxQueue.push({ t: 'dmg', x: p.x, y: p.y - 14, v: `-${dropCount}⚔`, c: 2 });
    }

    if (enemy) {
      const dx = p.x - enemy.x;
      const dy = p.y - enemy.y;
      const d = Math.hypot(dx, dy) || 1;
      if (!isStationaryHit) {
        p.x = clamp(p.x + (dx / d) * 34, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
        p.y = clamp(p.y + (dy / d) * 34, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
        enemy.x = clamp(enemy.x - (dx / d) * 38, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
        enemy.y = clamp(enemy.y - (dy / d) * 38, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
      } else {
        enemy.x = clamp(enemy.x - (dx / d) * 10, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
        enemy.y = clamp(enemy.y - (dy / d) * 10, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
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
      p.swordRange = Math.min(220, p.swordRange + 4);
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
    if (level === 4) return 4;
    return Math.min(8, level);
  }

  _stepSpawning(dt, swordOrbsCount) {
    const local = this.players.get(this.localId);
    if (!local) return;
    const threatLevel = Math.max(1, local.level || 1);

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
    }

    this.spawnTimer -= dt;
    const maxEnemies = this._getMaxEnemiesForLevel(threatLevel);

    if (this.spawnTimer <= 0 && this.enemies.size < maxEnemies) {
      this.spawnTimer = Math.max(0.45, 2.2 - (threatLevel - 1) * 0.2);
      const burstCount =
        threatLevel <= 1 ? 1 : threatLevel === 2 ? 2 : threatLevel === 3 ? 4 : threatLevel >= 8 ? 4 : 3;

      for (let b = 0; b < burstCount && this.enemies.size < maxEnemies; b++) {
        const ang = Math.random() * Math.PI * 2;
        const d = 400 + Math.random() * 210;
        const sx = clamp(local.x + Math.cos(ang) * d, -ARENA_RADIUS + 50, ARENA_RADIUS - 50);
        const sy = clamp(local.y + Math.sin(ang) * d, -ARENA_RADIUS + 50, ARENA_RADIUS - 50);
        const charSkin = CHARACTERS[Math.floor(Math.random() * CHARACTERS.length)].id;
        this._spawnEnemy(charSkin, sx, sy, false, threatLevel);
      }
    }

    if (threatLevel >= 3 || this.mode === 'boss_rush') {
      this.bossTimer -= dt;
      if (this.bossTimer <= 0) {
        this.bossTimer = Math.max(18, (this.mode === 'boss_rush' ? 20 : 44) - threatLevel * 1.2);
        const bossSkins = ['void_warlord', 'frost_warden', 'pyro_templar'];
        const bKind = bossSkins[this.bossIndex++ % bossSkins.length];
        const ang = Math.random() * Math.PI * 2;
        this._spawnEnemy(
          bKind,
          clamp(local.x + Math.cos(ang) * 420, -ARENA_RADIUS + 80, ARENA_RADIUS - 80),
          clamp(local.y + Math.sin(ang) * 420, -ARENA_RADIUS + 80, ARENA_RADIUS - 80),
          true,
          threatLevel
        );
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
        ? 'Void Champion'
        : kind === 'frost_warden'
        ? 'Frost Sovereign'
        : 'Molten Warlord'
      : BOT_NAMES[(this.nextId + Math.floor(Math.random() * BOT_NAMES.length)) % BOT_NAMES.length];

    this.enemies.set(id, {
      id,
      name: enemyName,
      kind,
      skinId: swordSkin,
      isBoss,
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
    const baseSpeed = isBoss ? 132 : 148;
    this.enemyMeta.set(id, {
      speed: Math.round(baseSpeed * speedMult),
      damage: isBoss ? Math.round(22 * ws) : Math.round(12 * ws),
      burnTimer: 0,
      burnTick: 0,
      burnOwnerId: null,
      attackCooldown: 0,
      bossAbilityTimer: 4.5,
      targetSwordCount: Math.max(initialSwords + 1, Math.min(14, threatLevel + 1)),
    });
  }

  _stepEnemies(dt, alivePlayers, swordOrbs) {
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

      let targetPlayer = null;
      let bestPlayerDSq = Infinity;
      for (let i = 0; i < alivePlayers.length; i++) {
        const p = alivePlayers[i];
        if (!p.alive) continue;
        const dx = p.x - ex;
        const dy = p.y - ey;
        const dSq = dx * dx + dy * dy;
        if (dSq < bestPlayerDSq) {
          bestPlayerDSq = dSq;
          targetPlayer = p;
        }
      }

      const targetStationary = targetPlayer ? !this.playerMeta.get(targetPlayer.id)?.isMoving : false;
      const shouldSeekSword =
        nearSword &&
        !(targetStationary && bestPlayerDSq < 520 * 520) &&
        (e.swordCount < em.targetSwordCount || (targetPlayer && e.swordCount <= targetPlayer.swordCount && bestSwordDSq < bestPlayerDSq * 0.81));

      const moveTarget = shouldSeekSword ? nearSword : targetPlayer;
      if (moveTarget) {
        const dx = moveTarget.x - ex;
        const dy = moveTarget.y - ey;
        const d = Math.sqrt(dx * dx + dy * dy) || 1;
        const eSizeSlow = Math.max(0.55, 1 / (1 + Math.max(0, e.scale - 1) * 0.45));
        e.x += (dx / d) * em.speed * eSizeSlow * dt;
        e.y += (dy / d) * em.speed * eSizeSlow * dt;
      }

      const distSqCenter = e.x * e.x + e.y * e.y;
      const maxR = ARENA_RADIUS - 32;
      if (distSqCenter > maxR * maxR) {
        const r = maxR / Math.sqrt(distSqCenter);
        e.x *= r;
        e.y *= r;
      }

      for (let i = 0; i < alivePlayers.length; i++) {
        const p = alivePlayers[i];
        if (!p.alive || !this.enemies.has(eid)) continue;
        const dx = p.x - e.x;
        const dy = p.y - e.y;
        const collisionDist = e.radius * 0.95 + 22 * p.scale;
        if (dx * dx + dy * dy < collisionDist * collisionDist) {
          const pMeta = this.playerMeta.get(p.id);
          if (!pMeta) continue;
          if (!pMeta.isMoving) {
            if (em.attackCooldown <= 0) {
              em.attackCooldown = 0.55;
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
    p.hp = 0;
    p.swordCount = 0;
    p.alive = false;
    p.respawnTimer = 4.0;
    this.fxQueue.push({ t: 'clash', x: p.x, y: p.y, win: 0 });

    if (p.id === this.localId) {
      const charInfo = CHARACTERS.find((c) => c.id === enemy.kind) || CHARACTERS[0];
      this.paused = true;
      this.onKilled?.({
        killerId: enemy.id,
        killerName: enemy.isBoss ? `${charInfo.name} Champion` : charInfo.name,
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
