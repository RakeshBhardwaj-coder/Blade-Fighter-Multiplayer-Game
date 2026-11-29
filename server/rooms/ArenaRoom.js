import { Room } from 'colyseus';
import {
  ARENA_MAPS,
  ARENA_RADIUS,
  BOT_NAMES,
  CHARACTERS,
  GAME_MODES,
  MATCHMAKING_WAIT_SECONDS,
  MAX_ROOM_PARTICIPANTS,
  SWORD_SKINS,
  UPGRADE_POOL,
  WEAPON_EVOLUTIONS,
} from '../../src/data/gameConfig.js';
import {
  DEFAULT_DEATH_MESSAGE,
  sanitizeDeathMessage,
  sanitizeRoomCode,
  sanitizeUsername,
} from '../../src/utils/sanitize.js';
import { pickBotUpgrade, updateBotInput } from '../bots/BotController.js';
import { leaderboardStore } from '../leaderboard/LeaderboardStore.js';
import { ArenaState, EnemyState, OrbState, PlayerState, ProjectileState } from './ArenaSchema.js';

function randomCode(len = 6) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < len; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

export class ArenaRoom extends Room {
  onCreate(options = {}) {
    this.maxClients = MAX_ROOM_PARTICIPANTS;
    this.state = new ArenaState();

    const validMode = GAME_MODES.some((m) => m.id === options.mode) ? options.mode : 'endless';
    const validMap = ARENA_MAPS.some((m) => m.id === options.mapId) ? options.mapId : 'forest';
    const isPrivate = Boolean(options.isPrivate);
    const requestedMax = Number(options.maxPlayers) || (isPrivate ? 4 : MAX_ROOM_PARTICIPANTS);
    const maxCap = isPrivate ? clamp(requestedMax, 1, 6) : clamp(requestedMax, 2, MAX_ROOM_PARTICIPANTS);

    const code = sanitizeRoomCode(options.roomCode) || randomCode(6);
    this.state.roomCode = code;
    this.state.mode = validMode;
    this.state.mapId = validMap;
    this.state.isPrivate = isPrivate;
    this.state.maxPlayers = maxCap;
    this.state.phase = 'waiting';
    this.state.countdown = isPrivate ? 0 : MATCHMAKING_WAIT_SECONDS;

    this.setMetadata({
      roomCode: code,
      mode: validMode,
      mapId: validMap,
      isPrivate,
      maxPlayers: maxCap,
      phase: 'waiting',
    });

    // Server-only authoritative metadata per participant & entity
    this.playerMeta = new Map();
    this.enemyMeta = new Map();
    this.projMeta = new Map();
    this.nextEntityId = 1;
    this.spawnTimer = 0;
    this.swordSpawnTimer = 0.85;
    this.bossSpawnTimer = validMode === 'boss_rush' ? 6 : 45;
    this.bossRushIndex = 0;
    this.fxBuffer = [];
    this.matchEnded = false;

    this.onMessage('input', (client, payload) => {
      const player = this.state.players.get(client.sessionId);
      const meta = this.playerMeta.get(client.sessionId);
      if (!player || !meta || !player.alive) return;
      const dx = Number(payload?.dx) || 0;
      const dy = Number(payload?.dy) || 0;
      const len = Math.hypot(dx, dy);
      if (len > 0.01) {
        meta.inputX = clamp(dx / Math.max(1, len), -1, 1);
        meta.inputY = clamp(dy / Math.max(1, len), -1, 1);
      } else {
        meta.inputX = 0;
        meta.inputY = 0;
      }
    });

    this.onMessage('toggle_ready', (client) => {
      const player = this.state.players.get(client.sessionId);
      if (!player || this.state.phase !== 'waiting') return;
      player.ready = !player.ready;
    });

    this.onMessage('start_match', (client) => {
      const player = this.state.players.get(client.sessionId);
      if (!player || !player.isHost) return;
      if (this.state.phase === 'waiting' || this.state.phase === 'countdown') {
        this._beginCountdown(3);
      }
    });

    this.onMessage('expand_private_slots', (client) => {
      const player = this.state.players.get(client.sessionId);
      if (!player || !player.isHost || !this.state.isPrivate) return;
      if (this.state.maxPlayers < 6) {
        this.state.maxPlayers = Math.min(6, this.state.maxPlayers + 2);
        this.setMetadata({ ...this.metadata, maxPlayers: this.state.maxPlayers });
      }
    });

    this.onMessage('respawn', (client) => {
      const player = this.state.players.get(client.sessionId);
      const meta = this.playerMeta.get(client.sessionId);
      if (!player || !meta || player.alive) return;
      if (this.state.phase !== 'playing') return;
      if (player.respawnTimer > 0) return;
      this._respawnPlayer(player, meta);
    });

    this.onMessage('update_death_msg', (client, payload) => {
      const meta = this.playerMeta.get(client.sessionId);
      if (!meta) return;
      meta.deathMessage = sanitizeDeathMessage(payload?.deathMessage || DEFAULT_DEATH_MESSAGE);
      meta.publicKillAnnounce = Boolean(payload?.publicKillAnnounce);
    });

    this.setSimulationInterval((dtMs) => this._step(dtMs / 1000), 50);
  }

  onJoin(client, options = {}) {
    // Prevent late unauthorized join after match locked if private full
    const humanCount = this._countHumans();
    if (humanCount >= this.state.maxPlayers && !this.state.players.has(client.sessionId)) {
      throw new Error('Room is full');
    }

    const charCfg = CHARACTERS.find((c) => c.id === options.characterId) || CHARACTERS[0];
    const cleanName = sanitizeUsername(options.username);
    const deathMsg = sanitizeDeathMessage(options.deathMessage || DEFAULT_DEATH_MESSAGE);
    const isFirst = !this.state.hostId || !this.state.players.has(this.state.hostId);

    const player = new PlayerState();
    player.id = client.sessionId;
    player.name = cleanName;
    player.isBot = false;
    player.characterId = charCfg.id;
    player.skinId = String(options.skinId || 'molten_edge');
    player.isHost = isFirst;
    player.ready = isFirst;
    this._initPlayerStats(player, charCfg);

    const spawnAngle = Math.random() * Math.PI * 2;
    const spawnDist = 140 + Math.random() * 240;
    player.x = Math.cos(spawnAngle) * spawnDist;
    player.y = Math.sin(spawnAngle) * spawnDist;

    if (isFirst) this.state.hostId = client.sessionId;

    this.state.players.set(client.sessionId, player);
    this.playerMeta.set(client.sessionId, {
      speed: charCfg.bonuses.speed,
      damageMult: charCfg.bonuses.damageMult,
      critChance: charCfg.bonuses.critChance,
      weapons: { orbit: charCfg.bonuses.startingSwords },
      evolutions: new Set(),
      deathMessage: deathMsg,
      publicKillAnnounce: Boolean(options.publicKillAnnounce),
      inputX: 0,
      inputY: 0,
      hitCooldowns: new Map(),
      attackTimers: { lightning: 0, shadow: 0 },
      isMoving: false,
      pendingChoices: [],
      botDifficulty: 'veteran',
      botSeed: Math.random() * 100,
    });

    // If room already playing, make sure late joiner gets brief invuln
    if (this.state.phase === 'playing') {
      player.invulnTimer = 2.5;
    }

    // If room reached human cap during waiting, start countdown immediately
    if (this.state.phase === 'waiting' && !this.state.isPrivate && this._countHumans() >= this.state.maxPlayers) {
      this._beginCountdown(3);
    }
  }

  async onLeave(client, consented) {
    const player = this.state.players.get(client.sessionId);
    if (!player) return;

    if (!consented && this.state.phase === 'playing') {
      try {
        await this.allowReconnection(client, 20);
        return;
      } catch {
        // Timed out
      }
    }

    this._recordPlayerToLeaderboard(player);
    const wasHost = player.isHost;
    this.state.players.delete(client.sessionId);
    this.playerMeta.delete(client.sessionId);

    if (wasHost) {
      let nextHost = '';
      this.state.players.forEach((p) => {
        if (!p.isBot && !nextHost) {
          p.isHost = true;
          nextHost = p.id;
        }
      });
      this.state.hostId = nextHost;
    }
  }

  _initPlayerStats(player, charCfg) {
    player.maxHp = charCfg.bonuses.maxHp;
    player.hp = charCfg.bonuses.maxHp;
    player.level = 1;
    player.xp = 0;
    player.xpToNext = 40;
    player.swordCount = charCfg.bonuses.startingSwords;
    player.swordOrbitSpeed = 4.4;
    player.swordRange = 86;
    player.swordDamage = Math.round(22 * charCfg.bonuses.damageMult);
    player.shieldCount = 0;
    player.scale = 1;
    player.alive = true;
    player.invulnTimer = 2.0;
    player.respawnTimer = 0;
    player.weaponsCsv = `orbit:${charCfg.bonuses.startingSwords}`;
    player.evolutionsCsv = '';
  }

  _countHumans() {
    let n = 0;
    this.state.players.forEach((p) => {
      if (!p.isBot) n++;
    });
    return n;
  }

  _beginCountdown(seconds) {
    this.state.phase = 'countdown';
    this.state.countdown = seconds;
    this.setMetadata({ ...this.metadata, phase: 'countdown' });
  }

  _fillBotsAndStart() {
    const currentCount = this.state.players.size;
    const target = this.state.maxPlayers;
    const usedNames = new Set();
    this.state.players.forEach((p) => usedNames.add(p.name));

    const availableNames = BOT_NAMES.filter((n) => !usedNames.has(n));
    const diffs = ['rookie', 'veteran', 'ace'];

    for (let i = currentCount; i < target; i++) {
      const botId = `bot_${i}_${randomCode(4)}`;
      const charCfg = CHARACTERS[i % CHARACTERS.length];
      const botName = availableNames.shift() || `Blade${200 + i * 17}`;

      const bot = new PlayerState();
      bot.id = botId;
      bot.name = botName;
      bot.isBot = true;
      bot.characterId = charCfg.id;
      bot.skinId = ['molten_edge', 'glacial_fang', 'ember_serpent', 'storm_caller'][i % 4];
      bot.ready = true;
      this._initPlayerStats(bot, charCfg);

      const angle = (i / target) * Math.PI * 2;
      bot.x = Math.cos(angle) * 280;
      bot.y = Math.sin(angle) * 280;

      this.state.players.set(botId, bot);
      this.playerMeta.set(botId, {
        speed: charCfg.bonuses.speed,
        damageMult: charCfg.bonuses.damageMult,
        critChance: charCfg.bonuses.critChance,
        weapons: { orbit: charCfg.bonuses.startingSwords },
        evolutions: new Set(),
        deathMessage: ['Too slow!', 'Blade wins!', 'Better luck next time!', 'Skill issue!'][i % 4],
        publicKillAnnounce: false,
        inputX: 0,
        inputY: 0,
        hitCooldowns: new Map(),
        attackTimers: { lightning: 0, shadow: 0 },
        isMoving: false,
        pendingChoices: [],
        botDifficulty: diffs[i % diffs.length],
        botSeed: i * 13.7 + 1,
      });
    }

    this.state.phase = 'playing';
    this.state.matchTime = 0;
    this.state.wave = 1;
    this.setMetadata({ ...this.metadata, phase: 'playing' });

    // Seed initial XP orbs & lots of scattered collectible swords across arena
    for (let i = 0; i < 36; i++) {
      this._spawnOrb('xp', (Math.random() - 0.5) * 1800, (Math.random() - 0.5) * 1800, 12);
    }
    for (let i = 0; i < 60; i++) {
      const ang = Math.random() * Math.PI * 2;
      const dist = i < 12 ? 140 + Math.random() * 320 : 120 + Math.random() * (ARENA_RADIUS - 220);
      this._spawnOrb('sword', Math.cos(ang) * dist, Math.sin(ang) * dist, 1);
    }
  }

  _step(dt) {
    if (dt <= 0 || dt > 0.25) dt = 0.05;

    if (this.state.phase === 'waiting') {
      if (!this.state.isPrivate) {
        this.state.countdown -= dt;
        if (this.state.countdown <= 0) {
          this._fillBotsAndStart();
        }
      }
      return;
    }

    if (this.state.phase === 'countdown') {
      this.state.countdown -= dt;
      if (this.state.countdown <= 0) {
        this._fillBotsAndStart();
      }
      return;
    }

    if (this.state.phase !== 'playing') return;

    this.state.matchTime += dt;
    let highestLevel = 1;
    this.state.players.forEach((p) => {
      if (p.alive && p.level > highestLevel) highestLevel = p.level;
    });
    this.state.wave = highestLevel;

    const isPvpMode = this.state.mode === 'battle_arena';

    // 1. Update players & bots
    this.state.players.forEach((player, id) => {
      const meta = this.playerMeta.get(id);
      if (!meta) return;

      if (!player.alive) {
        if (player.respawnTimer > 0) {
          player.respawnTimer = Math.max(0, player.respawnTimer - dt);
        } else if (player.isBot) {
          this._respawnPlayer(player, meta);
        }
        return;
      }

      if (player.invulnTimer > 0) player.invulnTimer = Math.max(0, player.invulnTimer - dt);

      if (player.isBot) {
        const botDir = updateBotInput(player, this.state, dt, isPvpMode);
        meta.inputX = botDir.dirX;
        meta.inputY = botDir.dirY;
      }

      meta.isMoving = Math.hypot(meta.inputX, meta.inputY) > 0.05;
      const sizeSlowMult = Math.max(0.45, 1 / (1 + Math.max(0, player.scale - 1) * 0.65));
      const maxSpeed = meta.speed * sizeSlowMult;
      player.vx = meta.inputX * maxSpeed;
      player.vy = meta.inputY * maxSpeed;
      player.x += player.vx * dt;
      player.y += player.vy * dt;

      // Clamp inside circular arena
      const dist = Math.hypot(player.x, player.y);
      if (dist > ARENA_RADIUS - 28) {
        const ratio = (ARENA_RADIUS - 28) / dist;
        player.x *= ratio;
        player.y *= ratio;
      }

      player.orbitAngle = (player.orbitAngle + player.swordOrbitSpeed * (meta.isMoving ? 1 : 0.22) * dt) % (Math.PI * 2);

      // Update hit cooldowns
      meta.hitCooldowns.forEach((t, targetId) => {
        if (t - dt <= 0) meta.hitCooldowns.delete(targetId);
        else meta.hitCooldowns.set(targetId, t - dt);
      });

      // Collect orbs within pickup magnet radius
      const pickupRadius = 72 * player.scale;
      this.state.orbs.forEach((orb, orbId) => {
        const d = Math.hypot(orb.x - player.x, orb.y - player.y);
        if (d < pickupRadius) {
          if (orb.kind === 'coin') {
            player.coins += orb.value;
            player.score += orb.value * 2;
          } else if (orb.kind === 'heal') {
            player.hp = Math.min(player.maxHp, player.hp + orb.value);
          } else if (orb.kind === 'sword') {
            this._collectSword(player, meta);
            if (!player.isBot) {
              const client = this.clients.find((c) => c.sessionId === player.id);
              if (client) client.send('fx', [{ t: 'sfx', name: 'clash' }]);
            }
          } else {
            this._grantXp(player, meta, orb.value);
          }
          this.state.orbs.delete(orbId);
        }
      });

      // Fighter only actively fights while running; standing still leaves them open to enemies
      if (meta.isMoving) {
        this._processOrbitingCombat(player, meta, isPvpMode);
        this._processWeaponTimers(player, meta, dt, isPvpMode);
      }
    });

    // 2. Spawn enemies & bosses
    this._stepSpawning(dt);

    // 4. Update enemies & boss telegraphs
    this._stepEnemies(dt);

    // 5. Broadcast batched FX events
    if (this.fxBuffer.length > 0) {
      this.broadcast('fx', this.fxBuffer.splice(0, 40));
    }
  }

  _processOrbitingCombat(player, meta, isPvpMode) {
    const count = Math.max(1, player.swordCount);
    const hasFire = (meta.weapons.fire || 0) > 0;

    for (let i = 0; i < count; i++) {
      const ang = player.orbitAngle + (i / count) * Math.PI * 2;
      const sx = player.x + Math.cos(ang) * player.swordRange;
      const sy = player.y + Math.sin(ang) * player.swordRange;
      const hitRadius = 26 * player.scale;

      this.state.enemies.forEach((enemy, enemyId) => {
        if (meta.hitCooldowns.has(enemyId)) return;
        const d = Math.hypot(enemy.x - sx, enemy.y - sy);
        if (d < hitRadius + enemy.radius) {
          this._damageEnemy(player, meta, enemy, enemyId, player.swordDamage, sx, sy, hasFire);
          meta.hitCooldowns.set(enemyId, 0.28);
        }
      });

      if (isPvpMode) {
        this.state.players.forEach((rival, rivalId) => {
          if (rivalId === player.id || !rival.alive || rival.invulnTimer > 0) return;
          if (meta.hitCooldowns.has(rivalId)) return;
          const d = Math.hypot(rival.x - sx, rival.y - sy);
          if (d < hitRadius + 24 * rival.scale) {
            this._damagePlayer(player, meta, rival, player.swordDamage * 0.65, sx, sy);
            meta.hitCooldowns.set(rivalId, 0.38);
          }
        });
      }
    }
  }

  _processWeaponTimers(player, meta, dt, isPvpMode) {
    const findTarget = (maxDist = 400) => {
      let best = null;
      let bestD = maxDist;
      this.state.enemies.forEach((e) => {
        const d = Math.hypot(e.x - player.x, e.y - player.y);
        if (d < bestD) {
          bestD = d;
          best = e;
        }
      });
      if (!best && isPvpMode) {
        this.state.players.forEach((r) => {
          if (r.id === player.id || !r.alive) return;
          const d = Math.hypot(r.x - player.x, r.y - player.y);
          if (d < bestD) {
            bestD = d;
            best = r;
          }
        });
      }
      return best;
    };

    const weapons = meta.weapons;

    if ((weapons.lightning || 0) > 0) {
      meta.attackTimers.lightning -= dt;
      if (meta.attackTimers.lightning <= 0) {
        meta.attackTimers.lightning = Math.max(0.85, 1.8 - weapons.lightning * 0.18);
        const first = findTarget(360);
        if (first) {
          const chain = [];
          let cur = first;
          const hitSet = new Set();
          for (let c = 0; c < 4 && cur; c++) {
            hitSet.add(cur.id);
            chain.push({ x: cur.x, y: cur.y });
            if (this.state.enemies.has(cur.id)) {
              this._damageEnemy(player, meta, cur, cur.id, player.swordDamage * 1.05, cur.x, cur.y, false);
            } else if (isPvpMode && this.state.players.has(cur.id)) {
              this._damagePlayer(player, meta, cur, player.swordDamage * 0.65, cur.x, cur.y);
            }
            let next = null;
            let bestD = 220;
            this.state.enemies.forEach((e) => {
              if (hitSet.has(e.id)) return;
              const d = Math.hypot(e.x - cur.x, e.y - cur.y);
              if (d < bestD) {
                bestD = d;
                next = e;
              }
            });
            cur = next;
          }
          if (chain.length > 0) {
            this.fxBuffer.push({ t: 'lightning', pts: [{ x: player.x, y: player.y }, ...chain] });
          }
        }
      }
    }

    if ((weapons.shadow || 0) > 0) {
      meta.attackTimers.shadow -= dt;
      if (meta.attackTimers.shadow <= 0) {
        meta.attackTimers.shadow = 1.45;
        const target = findTarget(340);
        if (target) {
          this.fxBuffer.push({ t: 'shadow', x: target.x, y: target.y });
          if (this.state.enemies.has(target.id)) {
            this._damageEnemy(player, meta, target, target.id, player.swordDamage * 1.75, target.x, target.y, false, true);
          } else if (isPvpMode && this.state.players.has(target.id)) {
            this._damagePlayer(player, meta, target, player.swordDamage * 0.9, target.x, target.y);
          }
        }
      }
    }
  }

  _spawnProjectile(ownerId, kind, x, y, vx, vy, damage, pierce, ttl) {
    if (this.state.projectiles.size >= 110) return;
    const id = `p_${this.nextEntityId++}`;
    const proj = new ProjectileState();
    proj.id = id;
    proj.ownerId = ownerId;
    proj.kind = kind;
    proj.x = x;
    proj.y = y;
    proj.vx = vx;
    proj.vy = vy;
    proj.angle = Math.atan2(vy, vx);
    proj.radius = kind === 'explosive' ? 18 : 14;
    this.state.projectiles.set(id, proj);
    this.projMeta.set(id, { damage, pierce, ttl, maxTtl: ttl, hitSet: new Set() });
  }

  _stepProjectiles(dt, isPvpMode) {
    this.state.projectiles.forEach((proj, id) => {
      const pMeta = this.projMeta.get(id);
      if (!pMeta) {
        this.state.projectiles.delete(id);
        return;
      }
      pMeta.ttl -= dt;
      if (pMeta.ttl <= 0) {
        this.state.projectiles.delete(id);
        this.projMeta.delete(id);
        return;
      }

      if (proj.kind === 'returning' && pMeta.ttl < pMeta.maxTtl * 0.55) {
        const owner = this.state.players.get(proj.ownerId);
        if (owner) {
          const ang = Math.atan2(owner.y - proj.y, owner.x - proj.x);
          proj.vx = Math.cos(ang) * 520;
          proj.vy = Math.sin(ang) * 520;
        }
      }

      proj.x += proj.vx * dt;
      proj.y += proj.vy * dt;
      proj.angle += 10 * dt;

      const owner = this.state.players.get(proj.ownerId);
      const ownerMeta = this.playerMeta.get(proj.ownerId);
      if (!owner || !ownerMeta) return;

      let consumed = false;

      this.state.enemies.forEach((enemy, enemyId) => {
        if (consumed || pMeta.hitSet.has(enemyId)) return;
        if (Math.hypot(enemy.x - proj.x, enemy.y - proj.y) < proj.radius + enemy.radius) {
          pMeta.hitSet.add(enemyId);
          if (proj.kind === 'explosive') {
            this._detonate(owner, ownerMeta, proj.x, proj.y, pMeta.damage, isPvpMode);
            consumed = true;
          } else {
            this._damageEnemy(owner, ownerMeta, enemy, enemyId, pMeta.damage, proj.x, proj.y, (ownerMeta.weapons.fire || 0) > 0);
            pMeta.pierce -= 1;
            if (pMeta.pierce <= 0) consumed = true;
          }
        }
      });

      if (!consumed && isPvpMode) {
        this.state.players.forEach((rival, rivalId) => {
          if (consumed || rivalId === owner.id || !rival.alive || rival.invulnTimer > 0 || pMeta.hitSet.has(rivalId)) return;
          if (Math.hypot(rival.x - proj.x, rival.y - proj.y) < proj.radius + 24 * rival.scale) {
            pMeta.hitSet.add(rivalId);
            if (proj.kind === 'explosive') {
              this._detonate(owner, ownerMeta, proj.x, proj.y, pMeta.damage * 0.7, true);
              consumed = true;
            } else {
              this._damagePlayer(owner, ownerMeta, rival, pMeta.damage * 0.6, proj.x, proj.y);
              pMeta.pierce -= 1;
              if (pMeta.pierce <= 0) consumed = true;
            }
          }
        });
      }

      if (consumed) {
        this.state.projectiles.delete(id);
        this.projMeta.delete(id);
      }
    });
  }

  _detonate(owner, ownerMeta, x, y, damage, isPvpMode) {
    const blastR = 115;
    this.fxBuffer.push({ t: 'explosion', x, y, r: blastR });
    this.state.enemies.forEach((enemy, enemyId) => {
      if (Math.hypot(enemy.x - x, enemy.y - y) <= blastR + enemy.radius) {
        this._damageEnemy(owner, ownerMeta, enemy, enemyId, damage, x, y, true);
      }
    });
    if (isPvpMode) {
      this.state.players.forEach((rival) => {
        if (rival.id === owner.id || !rival.alive || rival.invulnTimer > 0) return;
        if (Math.hypot(rival.x - x, rival.y - y) <= blastR) {
          this._damagePlayer(owner, ownerMeta, rival, damage * 0.55, x, y);
        }
      });
    }
  }

  _damageEnemy(attacker, attackerMeta, enemy, enemyId, rawDmg, hitX, hitY, applyBurn = false, forceCrit = false) {
    // If attacker has fewer/equal swords, attacking scatters attacker's swords instead of killing enemy
    if (enemy.swordCount >= attacker.swordCount) {
      const dx = enemy.x - attacker.x;
      const dy = enemy.y - attacker.y;
      const d = Math.hypot(dx, dy) || 1;
      enemy.x += (dx / d) * 18;
      enemy.y += (dy / d) * 18;
      this._scatterPlayerSwords(attacker, attackerMeta, enemy);
      return;
    }

    const isCrit = forceCrit || Math.random() < (attackerMeta.critChance || 0.12);
    const advantageBonus = 1 + Math.max(0, attacker.swordCount - enemy.swordCount) * 0.25;
    const dmg = Math.round(rawDmg * advantageBonus * (isCrit ? 1.85 : 1));
    enemy.hp -= dmg;

    // Knockback away from attacker
    const dx = enemy.x - attacker.x;
    const dy = enemy.y - attacker.y;
    const d = Math.hypot(dx, dy) || 1;
    const kb = enemy.isBoss ? 8 : 22;
    enemy.x += (dx / d) * kb;
    enemy.y += (dy / d) * kb;

    if (applyBurn) {
      enemy.burning = true;
      const eMeta = this.enemyMeta.get(enemyId);
      if (eMeta) {
        eMeta.burnTimer = 3.0;
        eMeta.burnOwnerId = attacker.id;
      }
    }

    if (this.fxBuffer.length < 36) {
      this.fxBuffer.push({ t: 'dmg', x: hitX, y: hitY, v: dmg, c: isCrit ? 1 : 0 });
    }

    if (enemy.hp <= 0) {
      this._killEnemy(attacker, enemy, enemyId);
    } else if (enemy.swordCount > 1) {
      enemy.swordCount -= 1;
      enemy.swordRange = Math.max(68, enemy.swordRange - 3);
      enemy.scale = Math.max(1, (enemy.isBoss ? 1.45 : 1) + (enemy.swordCount - 1) * 0.025);
      this._scatterSwords(enemy.x, enemy.y, 1, 65, 125);
    }
  }

  _killEnemy(attacker, enemy, enemyId) {
    if (!this.state.enemies.has(enemyId)) return;
    this.state.enemies.delete(enemyId);
    this.enemyMeta.delete(enemyId);
    attacker.kills += 1;
    attacker.score += enemy.isBoss ? 500 : 40 + (enemy.swordCount || 1) * 10;
    this.fxBuffer.push({ t: 'clash', x: enemy.x, y: enemy.y, win: 1 });

    // Scatter all of the defeated enemy's swords across the arena
    const scatterCount = Math.min(18, Math.max(1, enemy.swordCount || 1));
    this._scatterSwords(enemy.x, enemy.y, scatterCount, 50, 145);

    if (enemy.isBoss) {
      attacker.bossKills += 1;
      this.state.bossAlert = '';
      this.fxBuffer.push({ t: 'boss_die', x: enemy.x, y: enemy.y, killer: attacker.name });
      for (let i = 0; i < 8; i++) {
        this._spawnOrb(i % 2 === 0 ? 'xp_large' : 'coin', enemy.x + (Math.random() - 0.5) * 90, enemy.y + (Math.random() - 0.5) * 90, i % 2 === 0 ? 45 : 25);
      }
      this._spawnOrb('heal', enemy.x, enemy.y, 45);
    } else {
      this._spawnOrb(Math.random() < 0.35 ? 'coin' : 'xp', enemy.x + (Math.random() - 0.5) * 30, enemy.y + (Math.random() - 0.5) * 30, Math.random() < 0.35 ? 10 : 18);
    }
  }

  _damagePlayer(attacker, attackerMeta, victim, rawDmg, hitX, hitY) {
    const shieldCount = victim.shieldCount || 0;
    const reduction = Math.min(0.55, shieldCount * 0.14);
    const dmg = Math.max(4, Math.round(rawDmg * (1 - reduction)));
    victim.hp -= dmg;

    if (this.fxBuffer.length < 36) {
      this.fxBuffer.push({ t: 'dmg', x: hitX, y: hitY, v: dmg, c: 2 });
    }

    if (victim.hp <= 0) {
      victim.hp = 0;
      victim.alive = false;
      victim.respawnTimer = 4.0;
      attacker.pvpKills += 1;
      attacker.kills += 1;
      attacker.score += 250;
      attacker.coins += 20;

      // Drop loot orbs
      for (let i = 0; i < 4; i++) {
        this._spawnOrb('xp_large', victim.x + (Math.random() - 0.5) * 60, victim.y + (Math.random() - 0.5) * 60, 28);
      }

      const killerMsg = attackerMeta?.deathMessage || DEFAULT_DEATH_MESSAGE;
      const publicMsg = attackerMeta?.publicKillAnnounce ? killerMsg : '';

      this.fxBuffer.push({
        t: 'kill_feed',
        killer: attacker.name,
        victim: victim.name,
        msg: publicMsg,
      });

      const victimClient = this.clients.find((c) => c.sessionId === victim.id);
      if (victimClient) {
        victimClient.send('player_killed', {
          killerId: attacker.id,
          killerName: attacker.name,
          killerCharacterId: attacker.characterId,
          killerSkinId: attacker.skinId,
          deathMessage: killerMsg,
          survivalTime: Math.floor(this.state.matchTime),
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

  _respawnPlayer(player, meta) {
    player.alive = true;
    player.hp = player.maxHp;
    player.invulnTimer = 3.0;
    const ang = Math.random() * Math.PI * 2;
    player.x = Math.cos(ang) * 240;
    player.y = Math.sin(ang) * 240;
  }

  _grantXp(player, meta, amount) {
    player.xp += amount;
    player.score += amount;
    while (player.xp >= player.xpToNext) {
      player.xp -= player.xpToNext;
      player.level += 1;
      player.xpToNext = Math.round(player.xpToNext * 1.28 + 18);
      player.maxHp += 15;
      player.hp = Math.min(player.maxHp, player.hp + 25);
      meta.speed = Math.min(390, Math.round(meta.speed * 1.03));

      // Automatically power up blades & unlock skills on level up without interrupting gameplay
      this._collectSword(player, meta);
      player.swordDamage = Math.round(player.swordDamage * 1.1);
      player.swordOrbitSpeed = Math.min(9.5, Number((player.swordOrbitSpeed + 0.16).toFixed(2)));

      const milestoneWeapons = ['fire', 'shield', 'lightning', 'shadow'];
      const wId = milestoneWeapons[(player.level - 2) % milestoneWeapons.length];
      if (wId) {
        this._applyUpgrade(player, meta, { category: 'weapon', weaponId: wId });
      }

      if (!player.isBot) {
        const client = this.clients.find((c) => c.sessionId === player.id);
        if (client) {
          client.send('level_up', { level: player.level });
        }
      }
    }
  }

  _rollUpgradeChoices(meta) {
    const pool = [...UPGRADE_POOL];
    const picked = [];
    while (picked.length < 3 && pool.length > 0) {
      const idx = Math.floor(Math.random() * pool.length);
      picked.push(pool.splice(idx, 1)[0]);
    }
    return picked;
  }

  _applyUpgrade(player, meta, choice) {
    if (choice.category === 'weapon') {
      const wId = choice.weaponId;
      meta.weapons[wId] = (meta.weapons[wId] || 0) + 1;
      if (wId === 'orbit') {
        player.swordCount = Math.min(30, player.swordCount + 1);
        player.swordRange = Math.min(220, player.swordRange + 4);
        this._recalcPlayerScale(player);
      } else if (wId === 'shield') {
        player.shieldCount = Math.min(4, player.shieldCount + 1);
      }

      // Check weapon evolutions
      for (const evo of WEAPON_EVOLUTIONS) {
        if (!meta.evolutions.has(evo.id) && evo.requires.every((r) => (meta.weapons[r] || 0) > 0)) {
          meta.evolutions.add(evo.id);
          player.swordDamage = Math.round(player.swordDamage * 1.25);
          player.evolutionsCsv = Array.from(meta.evolutions).join(',');
          this.fxBuffer.push({ t: 'evo', playerId: player.id, name: evo.name });
        }
      }
    } else if (choice.category === 'stat') {
      if (choice.stat === 'damage') player.swordDamage = Math.round(player.swordDamage * 1.18);
      if (choice.stat === 'orbitSpeed') player.swordOrbitSpeed = Math.min(9.5, Number((player.swordOrbitSpeed * 1.22).toFixed(2)));
      if (choice.stat === 'range') player.swordRange = Math.min(220, Math.round(player.swordRange * 1.15));
      if (choice.stat === 'hp') {
        player.maxHp += 35;
        player.hp = Math.min(player.maxHp, player.hp + 40);
      }
      if (choice.stat === 'speed') meta.speed = Math.min(390, Math.round(meta.speed * 1.12));
    }

    player.weaponsCsv = Object.entries(meta.weapons)
      .map(([k, v]) => `${k}:${v}`)
      .join(',');
  }

  _recalcPlayerScale(player) {
    player.scale = Math.min(2.35, Number((1 + Math.max(0, player.swordCount - 2) * 0.045 + Math.max(0, player.level - 1) * 0.02).toFixed(3)));
  }

  _spawnOrb(kind, x, y, value) {
    if (this.state.orbs.size >= 240 && kind !== 'sword') return;
    if (this.state.orbs.size >= 380) return;
    const id = `o_${this.nextEntityId++}`;
    const orb = new OrbState();
    orb.id = id;
    orb.kind = kind;
    orb.x = clamp(x, -ARENA_RADIUS + 40, ARENA_RADIUS - 40);
    orb.y = clamp(y, -ARENA_RADIUS + 40, ARENA_RADIUS - 40);
    orb.value = value;
    this.state.orbs.set(id, orb);
  }

  _scatterSwords(x, y, count, minDist = 65, maxDist = 145) {
    const baseAng = Math.random() * Math.PI * 2;
    for (let i = 0; i < count; i++) {
      const ang = baseAng + (i / Math.max(1, count)) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
      const dist = minDist + Math.random() * (maxDist - minDist);
      this._spawnOrb('sword', x + Math.cos(ang) * dist, y + Math.sin(ang) * dist, 1);
    }
  }

  _scatterPlayerSwords(player, meta, enemy, opts = {}) {
    const isStationaryHit = Boolean(opts.stationaryHit);
    if (!isStationaryHit && player.invulnTimer > 0) return;
    if (isStationaryHit && player.invulnTimer > 1.0) return;

    if (!isStationaryHit) {
      player.invulnTimer = 0.65;
    }

    const diff = Math.max(1, (enemy?.swordCount || player.swordCount) - player.swordCount + 1);
    const maxDrop = isStationaryHit ? 1 : Math.max(1, Math.min(3, Math.ceil(diff / 2)));
    const dropCount = player.swordCount > 1 ? Math.min(player.swordCount - 1, maxDrop) : 0;

    if (dropCount > 0) {
      player.swordCount = Math.max(1, player.swordCount - dropCount);
      player.swordRange = Math.max(76, player.swordRange - dropCount * 3);
      meta.weapons.orbit = player.swordCount;
      player.weaponsCsv = Object.entries(meta.weapons)
        .map(([k, v]) => `${k}:${v}`)
        .join(',');
      this._recalcPlayerScale(player);
      this._scatterSwords(player.x, player.y, dropCount, 125 * player.scale, 195 * player.scale);
    }

    if (isStationaryHit || player.swordCount <= 1) {
      this._applyMonsterDamageToPlayer(player, opts.rawDmg || 14, enemy?.kind);
    }

    if (enemy) {
      const dx = player.x - enemy.x;
      const dy = player.y - enemy.y;
      const d = Math.hypot(dx, dy) || 1;
      if (!isStationaryHit) {
        player.x = clamp(player.x + (dx / d) * 34, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
        player.y = clamp(player.y + (dy / d) * 34, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
        enemy.x = clamp(enemy.x - (dx / d) * 38, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
        enemy.y = clamp(enemy.y - (dy / d) * 38, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
      } else {
        enemy.x = clamp(enemy.x - (dx / d) * 10, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
        enemy.y = clamp(enemy.y - (dy / d) * 10, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
      }
    }
    this.fxBuffer.push({ t: 'clash', x: player.x, y: player.y, win: 0 });
  }

  _collectSword(player, meta) {
    if (player.swordCount < 30) {
      player.swordCount += 1;
      player.swordRange = Math.min(220, player.swordRange + 4);
      meta.weapons.orbit = (meta.weapons.orbit || 1) + 1;
      player.weaponsCsv = Object.entries(meta.weapons)
        .map(([k, v]) => `${k}:${v}`)
        .join(',');
    } else {
      player.swordDamage += 3;
    }
    this._recalcPlayerScale(player);
    player.swordDamage += 2;
    player.swordOrbitSpeed = Math.min(9.5, Number((player.swordOrbitSpeed + 0.12).toFixed(2)));
    player.score += 25;
  }

  _collectEnemySword(enemy) {
    if (enemy.swordCount < 25) {
      enemy.swordCount += 1;
      enemy.swordRange = Math.min(165, enemy.swordRange + 3);
      enemy.scale = Math.min(1.6, (enemy.isBoss ? 1.45 : 1) + (enemy.swordCount - 1) * 0.025);
    }
    enemy.swordOrbitSpeed = Math.min(8.8, Number((enemy.swordOrbitSpeed + 0.12).toFixed(2)));
    enemy.maxHp += 15;
    enemy.hp += 15;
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
    const alivePlayers = [];
    let highestLevel = 1;
    this.state.players.forEach((p) => {
      if (p.alive) {
        alivePlayers.push(p);
        if (p.level > highestLevel) highestLevel = p.level;
      }
    });
    if (alivePlayers.length === 0) return;

    const threatLevel = Math.max(1, highestLevel);

    // Keep lots of collectible swords scattered around the arena
    this.swordSpawnTimer -= dt;
    if (this.swordSpawnTimer <= 0) {
      this.swordSpawnTimer = 0.85;
      let swordOrbs = 0;
      this.state.orbs.forEach((o) => {
        if (o.kind === 'sword') swordOrbs++;
      });
      if (swordOrbs < 65) {
        const toSpawn = Math.min(4, 65 - swordOrbs);
        for (let i = 0; i < toSpawn; i++) {
          const ang = Math.random() * Math.PI * 2;
          const r = 100 + Math.random() * (ARENA_RADIUS - 180);
          this._spawnOrb('sword', Math.cos(ang) * r, Math.sin(ang) * r, 1);
        }
      }
    }

    this.spawnTimer -= dt;
    const levelCap = this._getMaxEnemiesForLevel(threatLevel);
    const maxEnemies =
      this.state.mode === 'boss_rush' ? Math.max(levelCap, Math.min(28, 8 + threatLevel * 2)) : levelCap;

    if (this.spawnTimer <= 0 && this.state.enemies.size < maxEnemies) {
      this.spawnTimer =
        this.state.mode === 'boss_rush'
          ? Math.max(0.8, 1.9 - threatLevel * 0.08)
          : Math.max(0.45, 2.2 - (threatLevel - 1) * 0.2);

      const burstCount =
        threatLevel <= 1 ? 1 : threatLevel === 2 ? 2 : threatLevel === 3 ? 4 : threatLevel >= 8 ? 4 : 3;

      for (let b = 0; b < burstCount && this.state.enemies.size < maxEnemies; b++) {
        const anchor = alivePlayers[Math.floor(Math.random() * alivePlayers.length)];
        const ang = Math.random() * Math.PI * 2;
        const dist = 420 + Math.random() * 220;
        const sx = clamp(anchor.x + Math.cos(ang) * dist, -ARENA_RADIUS + 50, ARENA_RADIUS - 50);
        const sy = clamp(anchor.y + Math.sin(ang) * dist, -ARENA_RADIUS + 50, ARENA_RADIUS - 50);
        const charSkin = CHARACTERS[Math.floor(Math.random() * CHARACTERS.length)].id;
        this._spawnEnemy(charSkin, sx, sy, false, threatLevel);
      }
    }

    if (threatLevel >= 3 || this.state.mode === 'boss_rush') {
      this.bossSpawnTimer -= dt;
      if (this.bossSpawnTimer <= 0) {
        this.bossSpawnTimer = Math.max(18, (this.state.mode === 'boss_rush' ? 20 : 44) - threatLevel * 1.2);
        const bossSkins = ['void_warlord', 'frost_warden', 'pyro_templar'];
        const bKind = bossSkins[this.bossRushIndex++ % bossSkins.length];
        const anchor = alivePlayers[0];
        const ang = Math.random() * Math.PI * 2;
        const bx = clamp(anchor.x + Math.cos(ang) * 420, -ARENA_RADIUS + 80, ARENA_RADIUS - 80);
        const by = clamp(anchor.y + Math.sin(ang) * 420, -ARENA_RADIUS + 80, ARENA_RADIUS - 80);
        this._spawnEnemy(bKind, bx, by, true, threatLevel);
        this.state.bossAlert =
          bKind === 'void_warlord' ? 'Void Blade Champion' : bKind === 'frost_warden' ? 'Frost Blade Sovereign' : 'Molten Warlord';
        this.fxBuffer.push({ t: 'boss_spawn', name: this.state.bossAlert });
      }
    }
  }

  _spawnEnemy(kind, x, y, isBoss, threatLevel = 1) {
    const id = `e_${this.nextEntityId++}`;
    const e = new EnemyState();
    e.id = id;
    e.kind = kind;
    e.skinId = SWORD_SKINS[Math.floor(Math.random() * SWORD_SKINS.length)].id;
    e.isBoss = isBoss;
    e.x = x;
    e.y = y;

    const waveScale = 1 + (threatLevel - 1) * 0.24;
    const speedMult = 1 + Math.min(1.15, (threatLevel - 1) * 0.08);
    const maxSwords = Math.min(12, 1 + Math.floor((threatLevel - 1) * 0.75));
    const initialSwords = isBoss
      ? Math.max(4, Math.min(18, threatLevel + 2))
      : threatLevel <= 1
      ? 1
      : Math.random() < 0.55
      ? 1 + Math.floor(Math.random() * Math.max(1, Math.floor(maxSwords * 0.5)))
      : 1 + Math.floor(Math.random() * maxSwords);

    e.swordCount = initialSwords;
    e.swordOrbitSpeed = 4.2 + Math.min(3.0, initialSwords * 0.14);
    e.swordRange = isBoss ? 98 : 68 + initialSwords * 3;
    e.orbitAngle = Math.random() * Math.PI * 2;

    if (isBoss) {
      e.maxHp = Math.round(700 * waveScale);
      e.hp = e.maxHp;
      e.radius = 36;
      e.scale = 1.45;
    } else {
      e.maxHp = Math.round((45 + initialSwords * 10) * waveScale);
      e.hp = e.maxHp;
      e.radius = 24;
      e.scale = 1 + (initialSwords - 1) * 0.025;
    }

    this.state.enemies.set(id, e);
    const baseSpeed = isBoss ? 132 : 148;
    this.enemyMeta.set(id, {
      speed: Math.round(baseSpeed * speedMult),
      damage: isBoss ? Math.round(22 * waveScale) : Math.round(12 * waveScale),
      burnTimer: 0,
      burnTick: 0,
      burnOwnerId: null,
      attackCooldown: 0,
      bossAbilityTimer: 4.5,
      targetSwordCount: Math.max(initialSwords + 1, Math.min(14, threatLevel + 1)),
    });
  }

  _stepEnemies(dt) {
    this.state.enemies.forEach((enemy, id) => {
      const eMeta = this.enemyMeta.get(id);
      if (!eMeta) return;

      if (eMeta.attackCooldown > 0) eMeta.attackCooldown -= dt;
      enemy.orbitAngle = (enemy.orbitAngle + enemy.swordOrbitSpeed * dt) % (Math.PI * 2);

      // Fire DoT
      if (eMeta.burnTimer > 0) {
        eMeta.burnTimer -= dt;
        eMeta.burnTick -= dt;
        if (eMeta.burnTick <= 0) {
          eMeta.burnTick = 0.5;
          const owner = this.state.players.get(eMeta.burnOwnerId);
          const oMeta = this.playerMeta.get(eMeta.burnOwnerId);
          if (owner && oMeta && owner.swordCount > enemy.swordCount) {
            this._damageEnemy(owner, oMeta, enemy, id, Math.max(8, owner.swordDamage * 0.4), enemy.x, enemy.y, false);
            if (!this.state.enemies.has(id)) return;
          }
        }
        if (eMeta.burnTimer <= 0) enemy.burning = false;
      }

      // Boss telegraph AoE attack
      if (enemy.isBoss) {
        if (enemy.telegraphTimer > 0) {
          enemy.telegraphTimer -= dt;
          if (enemy.telegraphTimer <= 0) {
            enemy.telegraphTimer = 0;
            this.fxBuffer.push({ t: 'boss_slam', x: enemy.telegraphX, y: enemy.telegraphY, r: enemy.telegraphRadius });
            this.state.players.forEach((p) => {
              if (!p.alive || p.invulnTimer > 0) return;
              if (Math.hypot(p.x - enemy.telegraphX, p.y - enemy.telegraphY) <= enemy.telegraphRadius) {
                if (enemy.swordCount < p.swordCount) return;
                const om = this.playerMeta.get(p.id);
                if (om) this._scatterPlayerSwords(p, om, enemy);
              }
            });
            enemy.telegraphRadius = 0;
          }
        } else {
          eMeta.bossAbilityTimer -= dt;
          if (eMeta.bossAbilityTimer <= 0) {
            eMeta.bossAbilityTimer = 5.5;
            enemy.telegraphX = enemy.x;
            enemy.telegraphY = enemy.y;
            enemy.telegraphRadius = 175;
            enemy.telegraphTimer = 1.35;
          }
        }
      }

      // Enemy collects collectible swords in the arena
      const ePickupR = 58 * enemy.scale;
      this.state.orbs.forEach((orb, oid) => {
        if (orb.kind !== 'sword') return;
        if (Math.hypot(orb.x - enemy.x, orb.y - enemy.y) < ePickupR) {
          this._collectEnemySword(enemy);
          this.state.orbs.delete(oid);
        }
      });

      // Find nearest alive player and nearest sword orb
      let targetPlayer = null;
      let bestPlayerD = Infinity;
      this.state.players.forEach((p) => {
        if (!p.alive) return;
        const d = Math.hypot(p.x - enemy.x, p.y - enemy.y);
        if (d < bestPlayerD) {
          bestPlayerD = d;
          targetPlayer = p;
        }
      });

      let nearSword = null;
      let bestSwordD = 420;
      this.state.orbs.forEach((orb) => {
        if (orb.kind !== 'sword') return;
        const d = Math.hypot(orb.x - enemy.x, orb.y - enemy.y);
        if (d < bestSwordD) {
          bestSwordD = d;
          nearSword = orb;
        }
      });

      const targetStationary = targetPlayer ? !this.playerMeta.get(targetPlayer.id)?.isMoving : false;
      const shouldSeekSword =
        nearSword &&
        !(targetStationary && bestPlayerD < 520) &&
        (enemy.swordCount < eMeta.targetSwordCount ||
          (targetPlayer && enemy.swordCount <= targetPlayer.swordCount && bestSwordD < bestPlayerD * 0.9));

      const moveTarget = shouldSeekSword ? nearSword : targetPlayer;
      if (moveTarget) {
        const dx = moveTarget.x - enemy.x;
        const dy = moveTarget.y - enemy.y;
        const d = Math.hypot(dx, dy) || 1;
        const eSizeSlow = Math.max(0.55, 1 / (1 + Math.max(0, enemy.scale - 1) * 0.45));
        enemy.x += (dx / d) * eMeta.speed * eSizeSlow * dt;
        enemy.y += (dy / d) * eMeta.speed * eSizeSlow * dt;
      }

      // Clamp inside arena
      const distCenter = Math.hypot(enemy.x, enemy.y);
      if (distCenter > ARENA_RADIUS - 32) {
        const r = (ARENA_RADIUS - 32) / distCenter;
        enemy.x *= r;
        enemy.y *= r;
      }

      // Direct Player <-> Enemy Collision:
      // - When running: stronger sword count kills weaker enemy; stronger enemy scatters player swords.
      // - When NOT moving: enemies come close, chip & scatter player swords to weaken and kill!
      this.state.players.forEach((p) => {
        if (!p.alive || !this.state.enemies.has(id)) return;
        const dist = Math.hypot(p.x - enemy.x, p.y - enemy.y);
        const collisionDist = enemy.radius * 0.95 + 22 * p.scale;
        if (dist < collisionDist) {
          const pMeta = this.playerMeta.get(p.id);
          if (!pMeta) return;
          if (!pMeta.isMoving) {
            if (eMeta.attackCooldown <= 0) {
              eMeta.attackCooldown = 0.55;
              this._scatterPlayerSwords(p, pMeta, enemy, { stationaryHit: true, rawDmg: eMeta.damage });
            }
          } else if (enemy.swordCount < p.swordCount) {
            this._killEnemy(p, enemy, id);
          } else {
            this._scatterPlayerSwords(p, pMeta, enemy, { rawDmg: eMeta.damage });
          }
        }
      });
    });
  }

  _triggerClashDeath(player, enemy) {
    player.hp = 0;
    player.alive = false;
    player.respawnTimer = this.state.mode === 'coop' || this.state.mode === 'boss_rush' ? 5.0 : 0;
    this.fxBuffer.push({ t: 'clash', x: player.x, y: player.y, win: 0 });

    this._recordPlayerToLeaderboard(player);

    const client = this.clients.find((c) => c.sessionId === player.id);
    if (client) {
      const charInfo = CHARACTERS.find((c) => c.id === enemy.kind) || CHARACTERS[0];
      client.send('player_killed', {
        killerId: enemy.id,
        killerName: enemy.isBoss ? `${charInfo.name} Champion` : charInfo.name,
        killerCharacterId: enemy.kind,
        killerSkinId: enemy.skinId || 'molten_edge',
        deathMessage: `Outbladed! Enemy had ⚔${enemy.swordCount} swords vs your ⚔${player.swordCount}.`,
        survivalTime: Math.floor(this.state.matchTime),
        kills: player.kills,
        bossKills: player.bossKills,
        pvpKills: player.pvpKills,
        score: player.score,
        coins: player.coins,
        canRespawn: this.state.mode === 'coop' || this.state.mode === 'boss_rush',
      });
    }
  }

  _applyMonsterDamageToPlayer(player, rawDmg, monsterKind) {
    const shieldCount = player.shieldCount || 0;
    const reduction = Math.min(0.55, shieldCount * 0.14);
    const dmg = Math.max(3, Math.round(rawDmg * (1 - reduction)));
    player.hp -= dmg;

    if (this.fxBuffer.length < 36) {
      this.fxBuffer.push({ t: 'dmg', x: player.x, y: player.y - 16, v: dmg, c: 2 });
    }

    if (player.hp <= 0) {
      player.hp = 0;
      player.alive = false;
      player.respawnTimer = this.state.mode === 'coop' || this.state.mode === 'boss_rush' ? 5.0 : 0;

      this._recordPlayerToLeaderboard(player);

      const client = this.clients.find((c) => c.sessionId === player.id);
      if (client) {
        client.send('player_killed', {
          killerId: 'monster',
          killerName: 'Blade Rival',
          killerCharacterId: monsterKind || 'crimson_knight',
          killerSkinId: 'molten_edge',
          deathMessage: 'Collect more swords before clashing!',
          survivalTime: Math.floor(this.state.matchTime),
          kills: player.kills,
          bossKills: player.bossKills,
          pvpKills: player.pvpKills,
          score: player.score,
          coins: player.coins,
          canRespawn: this.state.mode === 'coop' || this.state.mode === 'boss_rush',
        });
      }
    }
  }

  _recordPlayerToLeaderboard(player) {
    if (!player || player.isBot || player.score <= 0) return;
    leaderboardStore.recordMatchResult({
      name: player.name,
      score: player.score,
      survivalTime: Math.floor(this.state.matchTime),
      kills: player.kills,
      bossKills: player.bossKills,
      characterId: player.characterId,
      authoritative: true,
    });
  }
}
