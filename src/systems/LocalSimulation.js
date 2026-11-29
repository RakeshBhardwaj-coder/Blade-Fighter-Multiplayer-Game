import {
  ARENA_RADIUS,
  BOT_NAMES,
  CHARACTERS,
  SWORD_SKINS,
  UPGRADE_POOL,
  WEAPON_EVOLUTIONS,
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
    this.input = { dx: 0, dy: 0 };

    const charCfg = CHARACTERS.find((c) => c.id === characterId) || CHARACTERS[0];
    this._createPlayer(this.localId, {
      name: username || 'Warrior',
      isBot: false,
      characterId: charCfg.id,
      skinId: skinId || 'molten_edge',
      deathMessage: deathMessage || DEFAULT_DEATH_MESSAGE,
      publicKillAnnounce: Boolean(publicKillAnnounce),
      x: 0,
      y: 0,
    });

    // Spawn 7 AI opponents/allies in Solo / Endless / Boss Rush / Co-Op local
    const botCount = mode === 'endless' ? 0 : 7;
    const shuffled = [...BOT_NAMES].sort(() => Math.random() - 0.5);
    for (let i = 0; i < botCount; i++) {
      const bChar = CHARACTERS[(i + 1) % CHARACTERS.length];
      const ang = (i / Math.max(1, botCount)) * Math.PI * 2;
      this._createPlayer(`bot_${i}`, {
        name: shuffled[i] || `Blade${200 + i}`,
        isBot: true,
        characterId: bChar.id,
        skinId: ['molten_edge', 'glacial_fang', 'ember_serpent', 'storm_caller'][i % 4],
        deathMessage: ['Too slow!', 'Blade wins!', 'Better luck next time!', 'Skill issue!'][i % 4],
        publicKillAnnounce: false,
        x: Math.cos(ang) * 380,
        y: Math.sin(ang) * 380,
        botSeed: i * 11.3 + 1,
      });
    }

    for (let i = 0; i < 36; i++) {
      this._spawnOrb('xp', (Math.random() - 0.5) * 1800, (Math.random() - 0.5) * 1800, 12);
    }
    // Scatter lots of swords across the arena (12 near center + 48 throughout the arena)
    for (let i = 0; i < 60; i++) {
      const ang = Math.random() * Math.PI * 2;
      const dist = i < 12 ? 140 + Math.random() * 320 : 120 + Math.random() * (ARENA_RADIUS - 220);
      this._spawnOrb('sword', Math.cos(ang) * dist, Math.sin(ang) * dist, 1);
    }
  }

  _createPlayer(id, cfg) {
    const charCfg = CHARACTERS.find((c) => c.id === cfg.characterId) || CHARACTERS[0];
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
      hp: charCfg.bonuses.maxHp,
      maxHp: charCfg.bonuses.maxHp,
      level: 1,
      xp: 0,
      xpToNext: 38,
      score: 0,
      kills: 0,
      bossKills: 0,
      pvpKills: 0,
      coins: 0,
      alive: true,
      scale: 0.76,
      swordCount: charCfg.bonuses.startingSwords,
      swordOrbitSpeed: 4.4,
      swordRange: 49,
      swordScale: 0.58,
      swordDamage: Math.round(24 * charCfg.bonuses.damageMult),
      shieldCount: 0,
      orbitAngle: 0,
      weaponsCsv: `orbit:${charCfg.bonuses.startingSwords}`,
      swordSkinsCsv: Array.from({ length: charCfg.bonuses.startingSwords }, () => cfg.skinId || 'molten_edge').join(','),
      evolutionsCsv: '',
      invulnTimer: 2.0,
      respawnTimer: 0,
    };
    this.players.set(id, p);
    const meta = {
      speed: charCfg.bonuses.speed,
      critChance: charCfg.bonuses.critChance,
      weapons: { orbit: charCfg.bonuses.startingSwords },
      swordSkins: Array.from({ length: charCfg.bonuses.startingSwords }, () => cfg.skinId || 'molten_edge'),
      evolutions: new Set(),
      deathMessage: cfg.deathMessage,
      publicKillAnnounce: cfg.publicKillAnnounce,
      hitCooldowns: new Map(),
      swordClashCd: new Map(),
      attackTimers: { lightning: 0, shadow: 0, blast: 0 },
      isMoving: false,
      pendingChoices: [],
      botSeed: cfg.botSeed || 1,
    };
    this.playerMeta.set(id, meta);
    this._grantSkinPower(p, meta, cfg.skinId || 'molten_edge', false);
    this._syncPlayerSwordGeometry(p);
  }

  setInput(dx, dy) {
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
    if (!p) return;
    p.alive = true;
    p.hp = p.maxHp;
    p.invulnTimer = 2.5;
    p.x = (Math.random() - 0.5) * 320;
    p.y = (Math.random() - 0.5) * 320;
  }

  step(dt) {
    if (this.paused || this.phase !== 'playing') return;
    dt = Math.min(0.05, dt);
    this.matchTime += dt;
    const localPlayer = this.players.get(this.localId);
    this.wave = Math.max(1, localPlayer?.level || 1);

    const isPvp = this.mode === 'solo' || this.mode === 'battle_arena';

    this.players.forEach((p, id) => {
      const meta = this.playerMeta.get(id);
      if (!meta) return;
      if (!p.alive) {
        if (p.isBot) {
          p.respawnTimer -= dt;
          if (p.respawnTimer <= 0) {
            p.alive = true;
            p.hp = p.maxHp;
            p.invulnTimer = 2.0;
            const ang = Math.random() * Math.PI * 2;
            p.x = Math.cos(ang) * 360;
            p.y = Math.sin(ang) * 360;
          }
        }
        return;
      }

      if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);

      let dirX = this.input.dx;
      let dirY = this.input.dy;
      if (p.isBot) {
        const bDir = this._computeBotDir(p, meta, isPvp);
        dirX = bDir.dirX;
        dirY = bDir.dirY;
      }

      meta.isMoving = Math.hypot(dirX, dirY) > 0.05;
      const sizeSlowMult = Math.max(0.45, 1 / (1 + Math.max(0, p.scale - 1) * 0.65));
      const effectiveSpeed = meta.speed * sizeSlowMult;

      p.vx = dirX * effectiveSpeed;
      p.vy = dirY * effectiveSpeed;
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      const dist = Math.hypot(p.x, p.y);
      if (dist > ARENA_RADIUS - 28) {
        const ratio = (ARENA_RADIUS - 28) / dist;
        p.x *= ratio;
        p.y *= ratio;
      }

      // Orbiting blades spin at full speed when running and idle slowly when stationary
      p.orbitAngle = (p.orbitAngle + p.swordOrbitSpeed * (meta.isMoving ? 1 : 0.35) * dt) % (Math.PI * 2);

      meta.hitCooldowns.forEach((t, k) => {
        if (t - dt <= 0) meta.hitCooldowns.delete(k);
        else meta.hitCooldowns.set(k, t - dt);
      });
      meta.swordClashCd.forEach((t, k) => {
        if (t - dt <= 0) meta.swordClashCd.delete(k);
        else meta.swordClashCd.set(k, t - dt);
      });

      // Orb pickup (respect brief scatter ignoreTimer so dropped swords fly out visibly)
      const pickupR = 68 * p.scale;
      this.orbs.forEach((orb, oid) => {
        if (orb.ignoreTimer > 0 && orb.ignoreId === id) return;
        if (Math.hypot(orb.x - p.x, orb.y - p.y) < pickupR) {
          if (orb.kind === 'sword') {
            this._collectSword(p, meta, orb.skinId);
            if (id === this.localId) this.fxQueue.push({ t: 'sfx', name: 'clash' });
          } else if (orb.kind === 'coin') {
            p.coins += orb.value;
            p.score += orb.value * 2;
            if (id === this.localId) this.fxQueue.push({ t: 'sfx', name: 'coin' });
          } else if (orb.kind === 'heal') {
            p.hp = Math.min(p.maxHp, p.hp + orb.value);
          } else {
            this._grantXp(p, meta, orb.value);
            if (id === this.localId) this.fxQueue.push({ t: 'sfx', name: 'xp' });
          }
          this.orbs.delete(oid);
        }
      });

      // Individual sword colliders are always active for sword-vs-sword clashes & hits
      this._stepOrbitCombat(p, meta, isPvp);
      if (meta.isMoving) {
        this._stepWeaponTimers(p, meta, dt, isPvp);
      }
    });

    this._stepOrbs(dt);
    this._stepSpawning(dt);
    this._stepEnemies(dt);

    if (this.fxQueue.length > 0) {
      this.onFx?.(this.fxQueue.splice(0, 40));
    }
  }

  _computeBotDir(bot, meta, isPvp) {
    let sx = 0;
    let sy = 0;
    const centerDist = Math.hypot(bot.x, bot.y);
    if (centerDist > ARENA_RADIUS - 160) {
      sx -= (bot.x / (centerDist || 1)) * 2.4;
      sy -= (bot.y / (centerDist || 1)) * 2.4;
    }

    this.enemies.forEach((e) => {
      if (e.isBoss && e.telegraphTimer > 0 && Math.hypot(bot.x - e.telegraphX, bot.y - e.telegraphY) < e.telegraphRadius + 40) {
        const dx = bot.x - e.telegraphX;
        const dy = bot.y - e.telegraphY;
        const d = Math.hypot(dx, dy) || 1;
        sx += (dx / d) * 3.2;
        sy += (dy / d) * 3.2;
      }
    });

    let nearPrey = null;
    let nearPreyD = 420;
    let nearThreat = null;
    let nearThreatD = 220;
    this.enemies.forEach((e) => {
      const d = Math.hypot(e.x - bot.x, e.y - bot.y);
      if (e.swordCount >= bot.swordCount) {
        if (d < nearThreatD) {
          nearThreatD = d;
          nearThreat = e;
        }
      } else if (d < nearPreyD) {
        nearPreyD = d;
        nearPrey = e;
      }
    });

    let nearOrb = null;
    let nearOrbD = 320;
    this.orbs.forEach((o) => {
      const d = Math.hypot(o.x - bot.x, o.y - bot.y);
      const effD = o.kind === 'sword' ? d * 0.4 : d;
      if (effD < nearOrbD) {
        nearOrbD = effD;
        nearOrb = o;
      }
    });

    if (nearThreat) {
      const d = nearThreatD || 1;
      sx += ((bot.x - nearThreat.x) / d) * 2.4;
      sy += ((bot.y - nearThreat.y) / d) * 2.4;
    } else if (nearOrb) {
      const d = Math.hypot(nearOrb.x - bot.x, nearOrb.y - bot.y) || 1;
      sx += ((nearOrb.x - bot.x) / d) * 1.5;
      sy += ((nearOrb.y - bot.y) / d) * 1.5;
    } else if (nearPrey) {
      const d = nearPreyD || 1;
      sx += (nearPrey.x - bot.x) / d;
      sy += (nearPrey.y - bot.y) / d;
    } else {
      const ang = this.matchTime * 0.65 + meta.botSeed;
      sx += Math.cos(ang);
      sy += Math.sin(ang);
    }

    const m = Math.hypot(sx, sy);
    return m > 0.05 ? { dirX: sx / m, dirY: sy / m } : { dirX: 0, dirY: 0 };
  }

  _getSwordColliders(entity, swordScale = 0.58) {
    const count = Math.max(0, entity.swordCount ?? 0);
    const range = entity.swordRange || 48;
    const midDist = range + 20 * swordScale;
    const tipDist = range + 46 * swordScale;
    const radius = Math.max(8, 13 * swordScale);
    const list = [];
    for (let i = 0; i < count; i++) {
      const ang = (entity.orbitAngle || 0) + (i / count) * Math.PI * 2;
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      list.push({
        index: i,
        ang,
        mx: entity.x + cos * midDist,
        my: entity.y + sin * midDist,
        tx: entity.x + cos * tipDist,
        ty: entity.y + sin * tipDist,
        radius,
      });
    }
    return list;
  }

  _stepOrbitCombat(p, meta, isPvp) {
    if ((p.swordCount ?? 0) <= 0) return;
    const pSwords = this._getSwordColliders(p, p.swordScale || 0.58);
    const hasFire = (meta.weapons.fire || 0) > 0;
    const pReach = (p.swordRange || 48) + 52 * (p.swordScale || 0.58);

    this.enemies.forEach((e, eid) => {
      const em = this.enemyMeta.get(eid);
      if (!em) return;
      const eReach = (e.swordRange || 46) + 52 * (e.swordScale || 0.56);
      const centerDist = Math.hypot(e.x - p.x, e.y - p.y);
      if (centerDist > pReach + eReach + 24) return;

      // 1. Per-sword vs Per-sword collision (both sides lose swords one by one!)
      const eSwords = this._getSwordColliders(e, e.swordScale || 0.56);
      for (const ps of pSwords) {
        if (!this.enemies.has(eid) || !p.alive) break;
        if ((meta.swordClashCd.get(ps.index) || 0) > 0) continue;

        for (const es of eSwords) {
          if (!this.enemies.has(eid) || !p.alive) break;
          if ((em.swordClashCd.get(es.index) || 0) > 0) continue;

          const hitR = ps.radius + es.radius;
          const dMM = Math.hypot(ps.mx - es.mx, ps.my - es.my);
          const dTT = Math.hypot(ps.tx - es.tx, ps.ty - es.ty);
          const dMT = Math.hypot(ps.mx - es.tx, ps.my - es.ty);
          const dTM = Math.hypot(ps.tx - es.mx, ps.ty - es.my);

          if (Math.min(dMM, dTT, dMT, dTM) < hitR) {
            meta.swordClashCd.set(ps.index, 0.28);
            em.swordClashCd.set(es.index, 0.28);

            const cx = (ps.tx + es.tx) * 0.5;
            const cy = (ps.ty + es.ty) * 0.5;
            this._resolveSwordClash(p, meta, e, eid, em, cx, cy);
            break;
          }
        }
      }

      if (!this.enemies.has(eid) || !p.alive) return;

      // 2. Each player sword collider vs Enemy body
      if (!meta.hitCooldowns.has(eid)) {
        const eBodyR = e.radius * Math.max(0.85, (e.scale || 1) * 0.78);
        for (const ps of pSwords) {
          const dMid = Math.hypot(e.x - ps.mx, e.y - ps.my);
          const dTip = Math.hypot(e.x - ps.tx, e.y - ps.ty);
          if (Math.min(dMid, dTip) < ps.radius + eBodyR) {
            this._damageEnemy(p, meta, e, eid, p.swordDamage, ps.tx, ps.ty, hasFire);
            meta.hitCooldowns.set(eid, 0.28);
            break;
          }
        }
      }
    });

    if (isPvp) {
      this.players.forEach((rival, rid) => {
        if (rid === p.id || !rival.alive || rival.invulnTimer > 0 || meta.hitCooldowns.has(rid)) return;
        for (const ps of pSwords) {
          const dMid = Math.hypot(rival.x - ps.mx, rival.y - ps.my);
          const dTip = Math.hypot(rival.x - ps.tx, rival.y - ps.ty);
          if (Math.min(dMid, dTip) < ps.radius + 22 * rival.scale) {
            this._damagePlayer(p, meta, rival, p.swordDamage * 0.6, ps.tx, ps.ty);
            meta.hitCooldowns.set(rid, 0.36);
            break;
          }
        }
      });
    }
  }

  _resolveSwordClash(p, pMeta, e, eid, em, cx, cy) {
    // Respect brief spawn protection
    if (p.invulnTimer > 1.2) return;

    // Physical recoil on sword clash
    const dx = p.x - e.x;
    const dy = p.y - e.y;
    const d = Math.hypot(dx, dy) || 1;
    p.x = clamp(p.x + (dx / d) * 14, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
    p.y = clamp(p.y + (dy / d) * 14, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
    e.x = clamp(e.x - (dx / d) * 14, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
    e.y = clamp(e.y - (dy / d) * 14, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);

    const pCount = p.swordCount ?? 0;
    const eCount = e.swordCount ?? 0;

    // In sword fights, BOTH sides lose 1 sword per clash one by one!
    // If player has more swords than enemy, enemy hits 0 first (player wins).
    // Otherwise player loses all swords one by one and dies when swords reach 0.
    this.fxQueue.push({ t: 'clash', x: cx, y: cy, win: pCount > eCount ? 1 : 0 });

    if (eCount > 0) {
      this._dropEnemySword(p, e, eid, cx, cy);
    }
    if (pCount > 0) {
      this._dropPlayerSword(p, pMeta, cx, cy, p.id, e);
    }
  }

  _dropPlayerSword(p, pMeta, originX, originY, ignoreId, enemy) {
    if ((p.swordCount ?? 0) <= 0) return;
    p.swordCount = Math.max(0, p.swordCount - 1);
    const droppedSkin =
      pMeta.swordSkins && pMeta.swordSkins.length > 0 ? pMeta.swordSkins.pop() : p.skinId || 'molten_edge';
    p.swordSkinsCsv = (pMeta.swordSkins || []).join(',');
    pMeta.weapons.orbit = p.swordCount;
    p.weaponsCsv = Object.entries(pMeta.weapons).map(([k, v]) => `${k}:${v}`).join(',');
    this._syncPlayerSwordGeometry(p);
    this._scatterSwords(originX, originY, 1, 125 * p.scale, 195 * p.scale, {
      ignoreId,
      ignoreTime: 0.7,
      skinId: droppedSkin,
    });

    if (p.swordCount <= 0) {
      this._triggerClashDeath(p, enemy || { id: 'rival', kind: 'crimson_knight', swordCount: 1, skinId: 'molten_edge', isBoss: false });
    }
  }

  _dropEnemySword(attacker, e, eid, originX, originY) {
    if ((e.swordCount ?? 0) <= 0) return;
    e.swordCount = Math.max(0, e.swordCount - 1);
    if (e.swordCount <= 0) {
      this._killEnemy(attacker, e, eid, { fromSwordDepletion: true });
      return;
    }
    this._syncEnemySwordGeometry(e);
    this._scatterSwords(originX, originY, 1, 85, 145, {
      ignoreId: eid,
      ignoreTime: 0.65,
      skinId: e.skinId,
    });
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
    if ((w.lightning || 0) > 0) {
      meta.attackTimers.lightning -= dt;
      if (meta.attackTimers.lightning <= 0) {
        meta.attackTimers.lightning = 1.5;
        const first = findTarget(360);
        if (first) {
          const pts = [{ x: p.x, y: p.y }];
          let cur = first;
          const used = new Set();
          for (let i = 0; i < 4 && cur; i++) {
            used.add(cur.id);
            pts.push({ x: cur.x, y: cur.y });
            if (this.enemies.has(cur.id)) {
              this._damageEnemy(p, meta, cur, cur.id, p.swordDamage * 1.05, cur.x, cur.y, false);
            } else if (isPvp && this.players.has(cur.id)) {
              this._damagePlayer(p, meta, cur, p.swordDamage * 0.6, cur.x, cur.y);
            }
            let next = null;
            let nd = 210;
            this.enemies.forEach((e) => {
              if (used.has(e.id)) return;
              const d = Math.hypot(e.x - cur.x, e.y - cur.y);
              if (d < nd) {
                nd = d;
                next = e;
              }
            });
            cur = next;
          }
          this.fxQueue.push({ t: 'lightning', pts });
        }
      }
    }
    if ((w.shadow || 0) > 0) {
      meta.attackTimers.shadow -= dt;
      if (meta.attackTimers.shadow <= 0) {
        meta.attackTimers.shadow = 1.4;
        const t = findTarget(340);
        if (t) {
          this.fxQueue.push({ t: 'shadow', x: t.x, y: t.y });
          if (this.enemies.has(t.id)) {
            this._damageEnemy(p, meta, t, t.id, p.swordDamage * 1.75, t.x, t.y, false, true);
          } else if (isPvp && this.players.has(t.id)) {
            this._damagePlayer(p, meta, t, p.swordDamage * 0.85, t.x, t.y);
          }
        }
      }
    }
    if ((w.blast || 0) > 0) {
      meta.attackTimers.blast = Math.max(0, (meta.attackTimers.blast || 0) - dt);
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
            this._damagePlayer(owner, ownerMeta, r, pm.damage * 0.6, proj.x, proj.y);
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
    // If enemy has equal or more swords, body strike turns into a mutual sword clash (both lose 1 sword)
    if ((enemy.swordCount ?? 0) >= (attacker.swordCount ?? 0)) {
      const dx = enemy.x - attacker.x;
      const dy = enemy.y - attacker.y;
      const d = Math.hypot(dx, dy) || 1;
      enemy.x = clamp(enemy.x + (dx / d) * 18, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
      enemy.y = clamp(enemy.y + (dy / d) * 18, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
      this.fxQueue.push({ t: 'clash', x: hx, y: hy, win: 0 });
      this._dropEnemySword(attacker, enemy, eid, hx, hy);
      this._dropPlayerSword(attacker, attackerMeta, hx, hy, attacker.id, enemy);
      return;
    }

    const isCrit = forceCrit || Math.random() < attackerMeta.critChance;
    const advantageBonus = 1 + Math.max(0, (attacker.swordCount ?? 0) - (enemy.swordCount ?? 0)) * 0.25;
    const dmg = Math.round(rawDmg * advantageBonus * (isCrit ? 1.85 : 1));
    enemy.hp -= dmg;

    const dx = enemy.x - attacker.x;
    const dy = enemy.y - attacker.y;
    const d = Math.hypot(dx, dy) || 1;
    const kb = enemy.isBoss ? 8 : 22;
    enemy.x = clamp(enemy.x + (dx / d) * kb, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
    enemy.y = clamp(enemy.y + (dy / d) * kb, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);

    if (applyBurn) {
      enemy.burning = true;
      const em = this.enemyMeta.get(eid);
      if (em) {
        em.burnTimer = 3.0;
        em.burnOwnerId = attacker.id;
      }
    }

    // Apply Frost Chill power from Glacial Fang blades
    if ((attackerMeta.weapons?.frost || 0) > 0) {
      enemy.chilled = true;
      const em = this.enemyMeta.get(eid);
      if (em) em.chillTimer = 2.6;
    }

    // Apply Venom Toxic DoT from Venom Katana blades
    if ((attackerMeta.weapons?.venom || 0) > 0) {
      enemy.poisoned = true;
      const em = this.enemyMeta.get(eid);
      if (em) {
        em.poisonTimer = 3.2;
        em.poisonOwnerId = attacker.id;
      }
    }

    // Apply Vampiric Leech healing from Blood Reaver blades
    if ((attackerMeta.weapons?.leech || 0) > 0 && attacker.alive) {
      attacker.hp = Math.min(attacker.maxHp, attacker.hp + Math.min(8, 2 + attackerMeta.weapons.leech));
    }

    // Trigger Blast Wave AoE shockwave from Ember Serpent blades
    if ((attackerMeta.weapons?.blast || 0) > 0 && (attackerMeta.attackTimers?.blast || 0) <= 0) {
      attackerMeta.attackTimers.blast = 0.85;
      const blastR = 110;
      this.fxQueue.push({ t: 'explosion', x: hx, y: hy, r: blastR });
      this.enemies.forEach((ae, aeid) => {
        if (aeid === eid) return;
        if (Math.hypot(ae.x - hx, ae.y - hy) <= blastR + ae.radius) {
          ae.hp -= Math.round(rawDmg * 0.55);
          if (ae.hp <= 0) {
            this._killEnemy(attacker, ae, aeid);
          }
        }
      });
    }

    if (attacker.id === this.localId) {
      this.fxQueue.push({ t: 'dmg', x: hx, y: hy, v: dmg, c: isCrit ? 1 : 0 });
    }

    if (enemy.hp <= 0) {
      this._killEnemy(attacker, enemy, eid);
    } else if ((enemy.swordCount ?? 0) > 0) {
      this._dropEnemySword(attacker, enemy, eid, hx, hy);
    }
  }

  _killEnemy(attacker, enemy, eid, opts = {}) {
    if (!this.enemies.has(eid)) return;
    this.enemies.delete(eid);
    this.enemyMeta.delete(eid);
    attacker.kills += 1;
    attacker.score += enemy.isBoss ? 500 : 40 + (enemy.swordCount || 1) * 10;
    this.fxQueue.push({ t: 'clash', x: enemy.x, y: enemy.y, win: 1 });

    // Scatter defeated enemy's remaining blades (or 1 final blade if depleted sword-by-sword)
    const scatterCount = opts.fromSwordDepletion ? 1 : Math.min(6, Math.max(1, enemy.swordCount || 1));
    this._scatterSwords(enemy.x, enemy.y, scatterCount, 50, 145, { skinId: enemy.skinId });

    if (enemy.isBoss) {
      attacker.bossKills += 1;
      this.bossAlert = '';
      this.fxQueue.push({ t: 'boss_die', x: enemy.x, y: enemy.y, killer: attacker.name });
      for (let i = 0; i < 8; i++) {
        this._spawnOrb(i % 2 === 0 ? 'xp_large' : 'coin', enemy.x + (Math.random() - 0.5) * 90, enemy.y + (Math.random() - 0.5) * 90, i % 2 === 0 ? 45 : 25);
      }
      this._spawnOrb('heal', enemy.x, enemy.y, 45);
    } else {
      this._spawnOrb(Math.random() < 0.35 ? 'coin' : 'xp', enemy.x + (Math.random() - 0.5) * 30, enemy.y + (Math.random() - 0.5) * 30, Math.random() < 0.35 ? 10 : 18);
    }
  }

  _damagePlayer(attacker, attackerMeta, victim, rawDmg, hx, hy) {
    const red = Math.min(0.55, (victim.shieldCount || 0) * 0.14);
    const dmg = Math.max(4, Math.round(rawDmg * (1 - red)));
    victim.hp -= dmg;
    this.fxQueue.push({ t: 'dmg', x: hx, y: hy, v: dmg, c: 2 });

    if (victim.hp <= 0) {
      victim.hp = 0;
      victim.alive = false;
      victim.respawnTimer = 4.0;
      attacker.pvpKills += 1;
      attacker.kills += 1;
      attacker.score += 250;
      attacker.coins += 20;

      const msg = attackerMeta?.deathMessage || DEFAULT_DEATH_MESSAGE;
      this.fxQueue.push({
        t: 'kill_feed',
        killer: attacker.name,
        victim: victim.name,
        msg: attackerMeta?.publicKillAnnounce ? msg : '',
      });

      if (victim.id === this.localId) {
        this.paused = true;
        this.onKilled?.({
          killerId: attacker.id,
          killerName: attacker.name,
          killerCharacterId: attacker.characterId,
          killerSkinId: attacker.skinId,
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
      p.maxHp += 15;
      p.hp = Math.min(p.maxHp, p.hp + 25);
      meta.speed = Math.min(390, Math.round(meta.speed * 1.03));

      // Automatically power up blades & unlock skills on level up without interrupting gameplay
      this._collectSword(p, meta);
      p.swordDamage = Math.round(p.swordDamage * 1.1);
      p.swordOrbitSpeed = Math.min(9.5, Number((p.swordOrbitSpeed + 0.16).toFixed(2)));

      const milestoneWeapons = ['fire', 'shield', 'lightning', 'shadow'];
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
      meta.weapons[wId] = (meta.weapons[wId] || 0) + 1;
      if (wId === 'orbit') {
        p.swordCount = Math.min(24, p.swordCount + 1);
        this._syncPlayerSwordGeometry(p);
      } else if (wId === 'shield') {
        p.shieldCount = Math.min(4, p.shieldCount + 1);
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
      if (choice.stat === 'range') p.swordRange = Math.min(98, Math.round(p.swordRange * 1.1));
      if (choice.stat === 'hp') {
        p.maxHp += 35;
        p.hp = Math.min(p.maxHp, p.hp + 40);
      }
      if (choice.stat === 'speed') meta.speed = Math.min(390, Math.round(meta.speed * 1.12));
    }
    p.weaponsCsv = Object.entries(meta.weapons).map(([k, v]) => `${k}:${v}`).join(',');
  }

  _syncPlayerSwordGeometry(p) {
    const count = Math.max(0, p.swordCount ?? 0);
    const swordFactor = count <= 1 ? 0.68 : 0.76 + (count - 2) * 0.022;
    p.scale = Math.min(1.18, Number((swordFactor + Math.max(0, (p.level || 1) - 1) * 0.006).toFixed(3)));
    p.swordRange = Math.round(clamp(46 + Math.max(0, count - 1) * 2.8, 46, 98));
    // Individual sword size remains compact and constant across the game
    p.swordScale = 0.58;
  }

  _syncEnemySwordGeometry(e) {
    const count = Math.max(0, e.swordCount ?? 0);
    const baseScale = e.isBoss ? 1.02 + Math.max(0, count - 4) * 0.014 : count <= 1 ? 0.68 : 0.76 + (count - 2) * 0.02;
    e.scale = Math.max(0.66, Math.min(e.isBoss ? 1.24 : 1.12, Number(baseScale.toFixed(3))));
    e.swordRange = e.isBoss
      ? Math.round(clamp(62 + count * 2.0, 62, 102))
      : Math.round(clamp(44 + Math.max(0, count - 1) * 2.6, 44, 92));
    // Individual enemy sword size remains compact and constant
    e.swordScale = e.isBoss ? 0.68 : 0.56;
  }

  _recalcPlayerScale(p) {
    this._syncPlayerSwordGeometry(p);
  }

  _spawnOrb(kind, x, y, value, opts = {}) {
    if (this.orbs.size >= 240 && kind !== 'sword') return;
    if (this.orbs.size >= 380) return;
    const id = `lo_${this.nextId++}`;
    const skinId =
      kind === 'sword'
        ? opts.skinId || SWORD_SKINS[Math.floor(Math.random() * SWORD_SKINS.length)].id
        : '';
    this.orbs.set(id, {
      id,
      kind,
      skinId,
      x: clamp(x, -ARENA_RADIUS + 40, ARENA_RADIUS - 40),
      y: clamp(y, -ARENA_RADIUS + 40, ARENA_RADIUS - 40),
      vx: opts.vx || 0,
      vy: opts.vy || 0,
      flying: Boolean(opts.vx || opts.vy),
      ignoreId: opts.ignoreId || '',
      ignoreTimer: opts.ignoreTime || 0,
      value,
    });
  }

  _stepOrbs(dt) {
    const drag = Math.pow(0.025, dt);
    this.orbs.forEach((orb) => {
      if (orb.ignoreTimer > 0) {
        orb.ignoreTimer = Math.max(0, orb.ignoreTimer - dt);
      }
      if (orb.flying) {
        orb.x = clamp(orb.x + orb.vx * dt, -ARENA_RADIUS + 40, ARENA_RADIUS - 40);
        orb.y = clamp(orb.y + orb.vy * dt, -ARENA_RADIUS + 40, ARENA_RADIUS - 40);
        orb.vx *= drag;
        orb.vy *= drag;
        if (Math.hypot(orb.vx, orb.vy) < 18) {
          orb.vx = 0;
          orb.vy = 0;
          orb.flying = false;
        }
      }
    });
  }

  _scatterSwords(x, y, count, minDist = 65, maxDist = 145, opts = {}) {
    const baseAng = Math.random() * Math.PI * 2;
    for (let i = 0; i < count; i++) {
      const ang = baseAng + (i / Math.max(1, count)) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
      const dist = minDist + Math.random() * (maxDist - minDist);
      const speed = dist * 3.5;
      this._spawnOrb('sword', x, y, 1, {
        vx: Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed,
        ignoreId: opts.ignoreId || '',
        ignoreTime: opts.ignoreTime || 0,
        skinId: opts.skinId,
      });
    }
  }

  _scatterPlayerSwords(p, meta, enemy, opts = {}) {
    const isStationaryHit = Boolean(opts.stationaryHit);
    if (!isStationaryHit && p.invulnTimer > 0) return;
    if (isStationaryHit && p.invulnTimer > 1.0) return;

    if (!isStationaryHit) {
      p.invulnTimer = 0.42;
    }

    const dropCount = (p.swordCount ?? 0) > 0 ? 1 : 0;
    if (dropCount > 0) {
      p.swordCount = Math.max(0, p.swordCount - dropCount);
      const droppedSkin =
        meta.swordSkins && meta.swordSkins.length > 0 ? meta.swordSkins.pop() : p.skinId || 'molten_edge';
      p.swordSkinsCsv = (meta.swordSkins || []).join(',');
      meta.weapons.orbit = p.swordCount;
      p.weaponsCsv = Object.entries(meta.weapons).map(([k, v]) => `${k}:${v}`).join(',');
      this._syncPlayerSwordGeometry(p);
      this._scatterSwords(p.x, p.y, dropCount, 120 * p.scale, 185 * p.scale, {
        ignoreId: p.id,
        ignoreTime: 0.65,
        skinId: droppedSkin,
      });
    }

    if (enemy) {
      const dx = p.x - enemy.x;
      const dy = p.y - enemy.y;
      const d = Math.hypot(dx, dy) || 1;
      if (!isStationaryHit) {
        p.x = clamp(p.x + (dx / d) * 26, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
        p.y = clamp(p.y + (dy / d) * 26, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
        enemy.x = clamp(enemy.x - (dx / d) * 26, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
        enemy.y = clamp(enemy.y - (dy / d) * 26, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
      } else {
        enemy.x = clamp(enemy.x - (dx / d) * 10, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
        enemy.y = clamp(enemy.y - (dy / d) * 10, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
      }
    }
    this.fxQueue.push({ t: 'clash', x: p.x, y: p.y, win: 0 });

    if ((p.swordCount ?? 0) <= 0) {
      this._triggerClashDeath(p, enemy || { id: 'rival', kind: 'crimson_knight', swordCount: 1, skinId: 'molten_edge', isBoss: false });
    }
  }

  _grantSkinPower(p, meta, skinId, showFx = true) {
    const skin = SWORD_SKINS.find((s) => s.id === skinId) || SWORD_SKINS[0];
    if (!skin?.powerId) return;
    const pid = skin.powerId;
    meta.weapons[pid] = Math.min(8, (meta.weapons[pid] || 0) + 1);

    if (pid === 'shield') {
      p.shieldCount = Math.min(4, p.shieldCount + 1);
      p.hp = Math.min(p.maxHp, p.hp + 12);
    } else if (pid === 'shadow') {
      meta.critChance = Math.min(0.65, Number((meta.critChance + 0.04).toFixed(2)));
    } else if (pid === 'venom') {
      meta.speed = Math.min(410, Math.round(meta.speed * 1.03));
      p.swordOrbitSpeed = Math.min(9.8, Number((p.swordOrbitSpeed + 0.18).toFixed(2)));
    } else if (pid === 'leech') {
      p.swordDamage = Math.round(p.swordDamage * 1.05);
      p.hp = Math.min(p.maxHp, p.hp + 8);
    } else if (pid === 'fire' || pid === 'blast') {
      p.swordDamage += 2;
    }

    for (const evo of WEAPON_EVOLUTIONS) {
      if (!meta.evolutions.has(evo.id) && evo.requires.every((r) => (meta.weapons[r] || 0) > 0)) {
        meta.evolutions.add(evo.id);
        p.swordDamage = Math.round(p.swordDamage * 1.2);
        p.evolutionsCsv = Array.from(meta.evolutions).join(',');
        this.fxQueue.push({ t: 'evo', playerId: p.id, name: evo.name });
      }
    }

    p.weaponsCsv = Object.entries(meta.weapons).map(([k, v]) => `${k}:${v}`).join(',');
    if (showFx && p.id === this.localId) {
      this.fxQueue.push({ t: 'power', x: p.x, y: p.y - 28, label: `+${skin.powerName}`, color: skin.powerColor || '#FBBF24' });
    }
  }

  _collectSword(p, meta, skinId = null) {
    const pickedSkin = skinId || p.skinId || 'molten_edge';
    if (!Array.isArray(meta.swordSkins)) meta.swordSkins = [];

    if (p.swordCount < 24) {
      p.swordCount += 1;
      meta.swordSkins.push(pickedSkin);
      p.swordSkinsCsv = meta.swordSkins.join(',');
      meta.weapons.orbit = p.swordCount;
    } else {
      p.swordDamage += 3;
    }

    this._grantSkinPower(p, meta, pickedSkin, true);
    this._syncPlayerSwordGeometry(p);
    p.swordDamage += 2;
    p.swordOrbitSpeed = Math.min(9.8, Number((p.swordOrbitSpeed + 0.12).toFixed(2)));
    p.score += 25;
  }

  _collectEnemySword(e) {
    if (e.swordCount < 25) {
      e.swordCount += 1;
      this._syncEnemySwordGeometry(e);
    }
    e.swordOrbitSpeed = Math.min(8.8, Number((e.swordOrbitSpeed + 0.12).toFixed(2)));
    e.maxHp += 15;
    e.hp += 15;
  }

  _getMaxEnemiesForLevel(level) {
    if (level <= 1) return 1;
    if (level === 2) return 2;
    if (level === 3) return 4;
    if (level === 4) return 6;
    if (level === 5) return 9;
    return Math.min(45, 9 + (level - 5) * 3);
  }

  _stepSpawning(dt) {
    const local = this.players.get(this.localId);
    if (!local) return;
    const threatLevel = Math.max(1, local.level || 1);

    // Keep diverse skinned swords scattered around the arena
    this.swordSpawnTimer -= dt;
    if (this.swordSpawnTimer <= 0) {
      this.swordSpawnTimer = 0.85;
      let swordOrbs = 0;
      this.orbs.forEach((o) => {
        if (o.kind === 'sword') swordOrbs++;
      });
      if (swordOrbs < 65) {
        const toSpawn = Math.min(4, 65 - swordOrbs);
        for (let i = 0; i < toSpawn; i++) {
          const ang = Math.random() * Math.PI * 2;
          const r = 100 + Math.random() * (ARENA_RADIUS - 180);
          const randomSkin = SWORD_SKINS[Math.floor(Math.random() * SWORD_SKINS.length)].id;
          this._spawnOrb('sword', Math.cos(ang) * r, Math.sin(ang) * r, 1, { skinId: randomSkin });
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
    const maxHp = isBoss ? Math.round(700 * ws) : Math.round((45 + initialSwords * 10) * ws);
    const enemyName = isBoss
      ? kind === 'void_warlord'
        ? 'Void Champion'
        : kind === 'frost_warden'
        ? 'Frost Sovereign'
        : 'Molten Warlord'
      : BOT_NAMES[Math.floor(Math.random() * BOT_NAMES.length)] || 'Rival';
    const enemyLevel = isBoss ? Math.max(2, threatLevel + 1) : Math.max(1, threatLevel);

    const enemyObj = {
      id,
      name: enemyName,
      level: enemyLevel,
      kind,
      skinId: swordSkin,
      isBoss,
      x,
      y,
      hp: maxHp,
      maxHp,
      radius: isBoss ? 28 : 19,
      scale: 0.76,
      swordCount: initialSwords,
      swordOrbitSpeed: 4.2 + Math.min(3.0, initialSwords * 0.14),
      swordRange: 46,
      swordScale: 0.56,
      orbitAngle: Math.random() * Math.PI * 2,
      burning: false,
      chilled: false,
      poisoned: false,
      telegraphTimer: 0,
      telegraphX: 0,
      telegraphY: 0,
      telegraphRadius: 0,
    };
    this._syncEnemySwordGeometry(enemyObj);
    this.enemies.set(id, enemyObj);
    const baseSpeed = isBoss ? 132 : 148;
    this.enemyMeta.set(id, {
      speed: Math.round(baseSpeed * speedMult),
      damage: isBoss ? Math.round(22 * ws) : Math.round(12 * ws),
      burnTimer: 0,
      burnTick: 0,
      burnOwnerId: null,
      chillTimer: 0,
      poisonTimer: 0,
      poisonTick: 0,
      poisonOwnerId: null,
      attackCooldown: 0,
      swordClashCd: new Map(),
      bossAbilityTimer: 4.5,
      targetSwordCount: Math.max(initialSwords + 1, Math.min(14, threatLevel + 1)),
    });
  }

  _stepEnemies(dt) {
    this.enemies.forEach((e, eid) => {
      const em = this.enemyMeta.get(eid);
      if (!em) return;
      if (em.attackCooldown > 0) em.attackCooldown -= dt;
      em.swordClashCd.forEach((t, k) => {
        if (t - dt <= 0) em.swordClashCd.delete(k);
        else em.swordClashCd.set(k, t - dt);
      });

      if (em.chillTimer > 0) {
        em.chillTimer -= dt;
        if (em.chillTimer <= 0) e.chilled = false;
      }

      const chillSpinMult = e.chilled ? 0.65 : 1;
      e.orbitAngle = (e.orbitAngle + e.swordOrbitSpeed * chillSpinMult * dt) % (Math.PI * 2);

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

      if (em.poisonTimer > 0) {
        em.poisonTimer -= dt;
        em.poisonTick -= dt;
        if (em.poisonTick <= 0) {
          em.poisonTick = 0.6;
          e.hp -= 10;
          if (e.hp <= 0) {
            const owner = this.players.get(em.poisonOwnerId);
            if (owner) this._killEnemy(owner, e, eid);
            return;
          }
        }
        if (em.poisonTimer <= 0) e.poisoned = false;
      }

      if (e.isBoss) {
        if (e.telegraphTimer > 0) {
          e.telegraphTimer -= dt;
          if (e.telegraphTimer <= 0) {
            e.telegraphTimer = 0;
            this.fxQueue.push({ t: 'boss_slam', x: e.telegraphX, y: e.telegraphY, r: e.telegraphRadius });
            this.players.forEach((p) => {
              if (!p.alive || p.invulnTimer > 0) return;
              if (Math.hypot(p.x - e.telegraphX, p.y - e.telegraphY) <= e.telegraphRadius) {
                if (e.swordCount < p.swordCount) return;
                const om = this.playerMeta.get(p.id);
                if (om) this._scatterPlayerSwords(p, om, e);
              }
            });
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

      // Enemy collects sword pickups around the arena (respecting brief drop ignoreTimer)
      const ePickupR = 56 * e.scale;
      this.orbs.forEach((orb, oid) => {
        if (orb.kind !== 'sword') return;
        if (orb.ignoreTimer > 0 && orb.ignoreId === eid) return;
        if (Math.hypot(orb.x - e.x, orb.y - e.y) < ePickupR) {
          this._collectEnemySword(e);
          this.orbs.delete(oid);
        }
      });

      // Find nearest alive player and nearest sword orb
      let targetPlayer = null;
      let bestPlayerD = Infinity;
      this.players.forEach((p) => {
        if (!p.alive) return;
        const d = Math.hypot(p.x - e.x, p.y - e.y);
        if (d < bestPlayerD) {
          bestPlayerD = d;
          targetPlayer = p;
        }
      });

      let nearSword = null;
      let bestSwordD = 420;
      this.orbs.forEach((orb) => {
        if (orb.kind !== 'sword') return;
        if (orb.ignoreTimer > 0 && orb.ignoreId === eid) return;
        const d = Math.hypot(orb.x - e.x, orb.y - e.y);
        if (d < bestSwordD) {
          bestSwordD = d;
          nearSword = orb;
        }
      });

      // Stationary players are vulnerable: enemies rush in close to weaken and kill them
      const targetStationary = targetPlayer ? !this.playerMeta.get(targetPlayer.id)?.isMoving : false;
      const shouldSeekSword =
        nearSword &&
        !(targetStationary && bestPlayerD < 520) &&
        (e.swordCount < em.targetSwordCount || (targetPlayer && e.swordCount <= targetPlayer.swordCount && bestSwordD < bestPlayerD * 0.9));

      const moveTarget = shouldSeekSword ? nearSword : targetPlayer;
      if (moveTarget) {
        const dx = moveTarget.x - e.x;
        const dy = moveTarget.y - e.y;
        const d = Math.hypot(dx, dy) || 1;
        const eSizeSlow = Math.max(0.55, 1 / (1 + Math.max(0, e.scale - 1) * 0.45));
        const chillMoveMult = e.chilled ? 0.65 : 1;
        e.x += (dx / d) * em.speed * eSizeSlow * chillMoveMult * dt;
        e.y += (dy / d) * em.speed * eSizeSlow * chillMoveMult * dt;
      }

      // Clamp inside arena
      const distCenter = Math.hypot(e.x, e.y);
      if (distCenter > ARENA_RADIUS - 32) {
        const r = (ARENA_RADIUS - 32) / distCenter;
        e.x *= r;
        e.y *= r;
      }

      // Enemy Sword Collider vs Player Body + Direct Body Collision
      const eSwords = this._getSwordColliders(e, e.swordScale || 0.56);
      this.players.forEach((p) => {
        if (!p.alive || !this.enemies.has(eid)) return;
        const pMeta = this.playerMeta.get(p.id);
        if (!pMeta) return;

        // Check if any enemy sword collider strikes player body
        if (em.attackCooldown <= 0) {
          const pBodyR = 20 * p.scale;
          for (const es of eSwords) {
            const dMid = Math.hypot(p.x - es.mx, p.y - es.my);
            const dTip = Math.hypot(p.x - es.tx, p.y - es.ty);
            if (Math.min(dMid, dTip) < es.radius + pBodyR) {
              em.attackCooldown = 0.34;
              if ((e.swordCount ?? 0) >= (p.swordCount ?? 0)) {
                this._resolveSwordClash(p, pMeta, e, eid, em, es.tx, es.ty);
              } else if (p.invulnTimer <= 0) {
                p.invulnTimer = 0.35;
                this._applyMonsterDamage(p, Math.round(em.damage * 0.55), e.kind);
              }
              break;
            }
          }
        }

        if (!p.alive || !this.enemies.has(eid)) return;

        // Direct Player <-> Enemy body collision: swords clash one-by-one
        const dist = Math.hypot(p.x - e.x, p.y - e.y);
        const collisionDist = e.radius * Math.max(0.85, (e.scale || 1) * 0.8) + 20 * p.scale;
        if (dist < collisionDist && em.attackCooldown <= 0) {
          em.attackCooldown = 0.32;
          const cx = (p.x + e.x) * 0.5;
          const cy = (p.y + e.y) * 0.5;
          this._resolveSwordClash(p, pMeta, e, eid, em, cx, cy);
        }
      });
    });
  }

  _triggerClashDeath(p, enemy) {
    p.hp = 0;
    p.alive = false;
    p.respawnTimer = 4.0;
    this.fxQueue.push({ t: 'clash', x: p.x, y: p.y, win: 0 });

    if (p.id === this.localId) {
      const charInfo = CHARACTERS.find((c) => c.id === enemy.kind) || CHARACTERS[0];
      const killerName = enemy.isBoss ? `${charInfo.name} Champion` : charInfo.name;
      this.paused = true;
      this.onKilled?.({
        killerId: enemy.id,
        killerName,
        killerCharacterId: enemy.kind,
        killerSkinId: enemy.skinId || 'molten_edge',
        deathMessage:
          (p.swordCount ?? 0) <= 0
            ? `Out of blades! ${killerName} shattered your last sword.`
            : `Outbladed! Enemy had ⚔${enemy.swordCount} swords vs your ⚔${p.swordCount}.`,
        survivalTime: Math.floor(this.matchTime),
        kills: p.kills,
        bossKills: p.bossKills,
        pvpKills: p.pvpKills,
        score: p.score,
        coins: p.coins,
        canRespawn: false,
      });
    }
  }

  _applyMonsterDamage(p, rawDmg, kind) {
    const red = Math.min(0.55, (p.shieldCount || 0) * 0.14);
    const dmg = Math.max(3, Math.round(rawDmg * (1 - red)));
    p.hp -= dmg;
    this.fxQueue.push({ t: 'dmg', x: p.x, y: p.y - 14, v: dmg, c: 2 });

    if (p.hp <= 0) {
      p.hp = 0;
      p.alive = false;
      p.respawnTimer = 4.0;
      if (p.id === this.localId) {
        this.paused = true;
        this.onKilled?.({
          killerId: 'monster',
          killerName: 'Blade Rival',
          killerCharacterId: kind || 'crimson_knight',
          killerSkinId: 'molten_edge',
          deathMessage: 'Collect more swords before clashing!',
          survivalTime: Math.floor(this.matchTime),
          kills: p.kills,
          bossKills: p.bossKills,
          pvpKills: p.pvpKills,
          score: p.score,
          coins: p.coins,
          canRespawn: false,
        });
      }
    }
  }
}
