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
  getKillGratitude,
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

    const validMode = 'battle_arena';
    const validMap = ARENA_MAPS.some((m) => m.id === options.mapId)
      ? options.mapId
      : ARENA_MAPS[Math.floor(Math.random() * ARENA_MAPS.length)].id;
    const isPrivate = Boolean(options.isPrivate);
    const instantStart = options.instantStart !== false;
    const requestedMax = Number(options.maxPlayers) || MAX_ROOM_PARTICIPANTS;
    const maxCap = clamp(requestedMax, 4, MAX_ROOM_PARTICIPANTS);
    this.targetRoomSize = 4;

    const code = sanitizeRoomCode(options.roomCode) || randomCode(6);
    this.state.roomCode = code;
    this.state.mode = validMode;
    this.state.mapId = validMap;
    this.state.isPrivate = isPrivate;
    this.state.maxPlayers = maxCap;
    this.state.phase = 'waiting';
    this.state.countdown = instantStart ? 0 : isPrivate ? 0 : MATCHMAKING_WAIT_SECONDS;
    this.instantStart = instantStart;

    this.setMetadata({
      roomCode: code,
      mode: validMode,
      mapId: validMap,
      isPrivate,
      maxPlayers: maxCap,
      phase: 'waiting',
      hasDeadBot: false,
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
      meta.boost = Boolean(payload?.boost);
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
      if (player.respawnTimer > 0) {
        meta.pendingRespawn = true;
        return;
      }
      this._respawnPlayer(player, meta);
    });

    this.onMessage('update_death_msg', (client, payload) => {
      const meta = this.playerMeta.get(client.sessionId);
      if (!meta) return;
      meta.deathMessage = sanitizeDeathMessage(payload?.deathMessage || DEFAULT_DEATH_MESSAGE);
      meta.publicKillAnnounce = Boolean(payload?.publicKillAnnounce);
    });

    this.setSimulationInterval((dtMs) => this._step(dtMs / 1000), 33);
  }

  onJoin(client, options = {}) {
    // Allow up to maxPlayers (10) real humans in a room; if full, caller creates a new room
    const humanCount = this._countHumans();
    if (humanCount >= this.state.maxPlayers && !this.state.players.has(client.sessionId)) {
      throw new Error('Room is full');
    }

    // Prefer replacing a dead bot first, or an active bot if at room warrior cap
    if (!this.state.players.has(client.sessionId)) {
      let deadBotId = null;
      let aliveBotId = null;
      this.state.players.forEach((p, pid) => {
        if (p.isBot) {
          if (!p.alive && !deadBotId) deadBotId = pid;
          else if (!aliveBotId) aliveBotId = pid;
        }
      });
      const botToSwap = deadBotId || (this.state.players.size >= this.state.maxPlayers ? aliveBotId : null);
      if (botToSwap) {
        this.state.players.delete(botToSwap);
        this.playerMeta.delete(botToSwap);
      }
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
    player.ready = true;
    this._initPlayerStats(player, charCfg);

    const spawnPt = this._findSafeSpawnPoint(client.sessionId);
    player.x = spawnPt.x;
    player.y = spawnPt.y;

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
      boost: false,
      nitroCooldown: 0,
      orbitAngle: 0,
      botThinkTimer: 0,
      hitCooldowns: new Map(),
      attackTimers: { lightning: 0, shadow: 0 },
      isMoving: false,
      pendingChoices: [],
      botDifficulty: 'veteran',
      botSeed: Math.random() * 100,
    });

    // If another real player arrived (>= 2 humans), remove all bots; otherwise keep up to 4 warriors with bots
    const totalHumansNow = this._countHumans();
    if (totalHumansNow >= 2) {
      this._removeAllBots();
    }

    if (this.state.phase !== 'playing' && this.instantStart) {
      this._fillBotsAndStart();
    } else if (this.state.phase === 'playing') {
      player.alive = true;
      player.invulnTimer = 2.5;
      if (totalHumansNow < 2 && this.state.players.size < 4) {
        this._ensureMinWarriors();
      }
    }

    // If room reached human cap during waiting, start countdown immediately
    if (this.state.phase === 'waiting' && !this.state.isPrivate && totalHumansNow >= this.state.maxPlayers) {
      this._beginCountdown(3);
    }

    this._syncRoomMetadata();
  }

  async onLeave(client, consented) {
    const player = this.state.players.get(client.sessionId);
    if (!player) return;

    if (!consented && this.state.phase === 'playing') {
      try {
        await this.allowReconnection(client, 4);
        return;
      } catch {
        // Timed out — free slot so other players can auto-join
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

    if (this.state.phase === 'playing' && this._countHumans() === 1 && this.state.players.size < 4) {
      this._ensureMinWarriors();
    }
    this._syncRoomMetadata();
  }

  _initPlayerStats(player, charCfg) {
    player.swordCount = charCfg.bonuses.startingSwords;
    player.maxHp = Math.max(1, player.swordCount);
    player.hp = player.swordCount;
    player.level = 1;
    player.xp = 0;
    player.xpToNext = 40;
    player.swordOrbitSpeed = 4.4;
    player.swordRange = 86;
    player.swordDamage = Math.round(22 * charCfg.bonuses.damageMult);
    player.shieldCount = 0;
    player.scale = 1;
    player.alive = true;
    player.invulnTimer = 2.0;
    player.respawnTimer = 0;
    player.nitro = 100;
    player.boosting = false;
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

  _syncRoomMetadata() {
    let hasDeadBot = false;
    this.state.players.forEach((p) => {
      if (p.isBot && !p.alive) hasDeadBot = true;
    });
    this.setMetadata({
      ...this.metadata,
      phase: this.state.phase,
      hasDeadBot,
    });
  }

  _removeAllBots() {
    const botIds = [];
    this.state.players.forEach((p, id) => {
      if (p.isBot) botIds.push(id);
    });
    for (const id of botIds) {
      this.state.players.delete(id);
      this.playerMeta.delete(id);
    }
  }

  _ensureMinWarriors() {
    if (this._countHumans() >= 2) {
      this._removeAllBots();
      return;
    }
    const target = clamp(this.targetRoomSize || 4, 2, Math.min(4, this.state.maxPlayers));
    const currentCount = this.state.players.size;
    if (currentCount >= target) return;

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

      const spawnPt = this._findSafeSpawnPoint(botId);
      bot.x = spawnPt.x;
      bot.y = spawnPt.y;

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
        orbitAngle: 0,
        botThinkTimer: (i % 3) * 0.05,
        hitCooldowns: new Map(),
        attackTimers: { lightning: 0, shadow: 0 },
        isMoving: false,
        pendingChoices: [],
        botDifficulty: diffs[i % diffs.length],
        botSeed: i * 13.7 + 1,
      });
    }
  }

  _fillBotsAndStart() {
    this._ensureMinWarriors();

    const wasPlaying = this.state.phase === 'playing';
    this.state.phase = 'playing';
    if (!wasPlaying) {
      this.state.matchTime = 0;
      this.state.wave = 1;
    }
    this._syncRoomMetadata();

    if (this.state.orbs.size === 0) {
      // Seed initial XP orbs & plenty of scattered collectible swords across the enlarged arena
      for (let i = 0; i < 100; i++) {
        const ang = Math.random() * Math.PI * 2;
        const dist = 160 + Math.sqrt(Math.random()) * (ARENA_RADIUS - 320);
        this._spawnOrb('xp', Math.cos(ang) * dist, Math.sin(ang) * dist, 12);
      }
      for (let i = 0; i < 165; i++) {
        const ang = Math.random() * Math.PI * 2;
        const dist = 140 + Math.sqrt(Math.random()) * (ARENA_RADIUS - 260);
        this._spawnOrb('sword', Math.cos(ang) * dist, Math.sin(ang) * dist, 1);
      }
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
    const alivePlayers = [];
    this.state.players.forEach((p) => {
      if (p.alive) {
        alivePlayers.push(p);
        if (p.level > highestLevel) highestLevel = p.level;
      }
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
        }
        if (player.respawnTimer <= 0) {
          if (player.isBot) {
            if (this._countHumans() >= 2) {
              this.state.players.delete(id);
              this.playerMeta.delete(id);
            } else {
              this._respawnPlayer(player, meta);
            }
          } else if (meta.pendingRespawn) {
            meta.pendingRespawn = false;
            this._respawnPlayer(player, meta);
          }
        }
        return;
      }

      if (player.invulnTimer > 0) player.invulnTimer = Math.max(0, player.invulnTimer - dt);

      if (player.isBot) {
        meta.botThinkTimer -= dt;
        if (meta.botThinkTimer <= 0) {
          meta.botThinkTimer = 0.15;
          const botDir = updateBotInput(player, this.state, dt, isPvpMode);
          meta.inputX = botDir.dirX;
          meta.inputY = botDir.dirY;
        }
      }

      meta.isMoving = Math.abs(meta.inputX) > 0.04 || Math.abs(meta.inputY) > 0.04;
      if (meta.nitroCooldown > 0) meta.nitroCooldown = Math.max(0, meta.nitroCooldown - dt);

      const canNitro = Boolean(meta.boost && meta.isMoving && player.nitro > 0.5 && meta.nitroCooldown <= 0);
      if (canNitro) {
        player.boosting = true;
        player.nitro = Math.max(0, player.nitro - 45 * dt);
        if (player.nitro <= 0.5) {
          player.nitro = 0;
          player.boosting = false;
          meta.nitroCooldown = 0.55;
        }
      } else {
        if (player.boosting) player.boosting = false;
        if (meta.nitroCooldown <= 0 && player.nitro < 100) {
          player.nitro = Math.min(100, player.nitro + 24 * dt);
        }
      }

      if (meta.isMoving) {
        const sizeSlowMult = Math.max(0.78, 1 / (1 + Math.max(0, player.scale - 1) * 0.18));
        const nitroMult = player.boosting ? 1.58 : 1;
        const maxSpeed = meta.speed * sizeSlowMult * nitroMult;
        player.vx = meta.inputX * maxSpeed;
        player.vy = meta.inputY * maxSpeed;
        player.x += player.vx * dt;
        player.y += player.vy * dt;

        // Clamp inside circular arena
        const distSq = player.x * player.x + player.y * player.y;
        const maxR = ARENA_RADIUS - 28;
        if (distSq > maxR * maxR) {
          const ratio = maxR / Math.sqrt(distSq);
          player.x *= ratio;
          player.y *= ratio;
        }
      } else if (player.vx !== 0 || player.vy !== 0) {
        player.vx = 0;
        player.vy = 0;
      }

      meta.orbitAngle = (meta.orbitAngle + player.swordOrbitSpeed * (meta.isMoving ? 1 : 0.22) * dt) % (Math.PI * 2);

      // Update hit cooldowns
      meta.hitCooldowns.forEach((t, targetId) => {
        if (t - dt <= 0) meta.hitCooldowns.delete(targetId);
        else meta.hitCooldowns.set(targetId, t - dt);
      });

      // Collect orbs within pickup magnet radius (squared distance)
      const pickupR = 72 * player.scale;
      const pickupRSq = pickupR * pickupR;
      const px = player.x;
      const py = player.y;
      this.state.orbs.forEach((orb, orbId) => {
        const dx = orb.x - px;
        const dy = orb.y - py;
        if (dx * dx + dy * dy < pickupRSq) {
          if (orb.kind === 'coin') {
            player.coins += orb.value;
            player.score += orb.value * 2;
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

      // All player swords collide continuously; shadow/fire skills trigger when moving
      this._processOrbitingCombat(player, meta, isPvpMode);
      if (meta.isMoving) {
        this._processWeaponTimers(player, meta, dt, isPvpMode);
      }
    });

    // Build reusable sword-orb index once per tick for spawning & enemy AI
    const swordOrbs = [];
    this.state.orbs.forEach((o, oid) => {
      if (o.kind === 'sword') swordOrbs.push({ id: oid, orb: o });
    });

    // 2. Spawn enemies & bosses
    this._stepSpawning(dt, alivePlayers, highestLevel, swordOrbs.length);

    // 4. Update enemies & boss telegraphs
    this._stepEnemies(dt, alivePlayers, swordOrbs);

    // 5. Broadcast batched FX events
    if (this.fxBuffer.length > 0) {
      this.broadcast('fx', this.fxBuffer.splice(0, 40));
    }
  }

  _processOrbitingCombat(player, meta, isPvpMode) {
    const count = Math.max(0, player.swordCount);
    if (count === 0) return;

    const hasFire = (meta.weapons.fire || 0) > 0;
    const hitRadius = 24 * player.scale;
    const stepAng = (Math.PI * 2) / count;
    const swordX = new Array(count);
    const swordY = new Array(count);
    for (let i = 0; i < count; i++) {
      const ang = meta.orbitAngle + i * stepAng;
      swordX[i] = player.x + Math.cos(ang) * player.swordRange;
      swordY[i] = player.y + Math.sin(ang) * player.swordRange;
    }

    // 1. Player Swords <-> Enemy Swords & Enemy Body
    this.state.enemies.forEach((enemy, enemyId) => {
      if (meta.hitCooldowns.has(enemyId)) return;
      const maxReach = player.swordRange + (enemy.swordRange || 70) + 56;
      const bdx = enemy.x - player.x;
      const bdy = enemy.y - player.y;
      if (bdx * bdx + bdy * bdy > maxReach * maxReach) return;

      const eMeta = this.enemyMeta.get(enemyId);
      const eCount = Math.max(0, enemy.swordCount || 0);
      const eStep = eCount > 0 ? (Math.PI * 2) / eCount : 0;
      const eAngle = eMeta ? eMeta.orbitAngle : 0;
      const eHitR = hitRadius + 18 * (enemy.scale || 1);
      const eHitRSq = eHitR * eHitR;
      const bodyR = hitRadius + enemy.radius;
      const bodyRSq = bodyR * bodyR;

      let collided = false;
      for (let i = 0; i < count && !collided; i++) {
        const sx = swordX[i];
        const sy = swordY[i];

        // Sword-vs-Sword collision against enemy's blades
        for (let j = 0; j < eCount; j++) {
          const eAng = eAngle + j * eStep;
          const ex = enemy.x + Math.cos(eAng) * (enemy.swordRange || 70);
          const ey = enemy.y + Math.sin(eAng) * (enemy.swordRange || 70);
          const dx = ex - sx;
          const dy = ey - sy;
          if (dx * dx + dy * dy < eHitRSq) {
            if (this.fxBuffer.length < 36) {
              this.fxBuffer.push({ t: 'sword_clash', x: Math.round((sx + ex) * 0.5), y: Math.round((sy + ey) * 0.5) });
            }
            this._damageEnemy(player, meta, enemy, enemyId, player.swordDamage, sx, sy, hasFire);
            meta.hitCooldowns.set(enemyId, 0.3);
            collided = true;
            break;
          }
        }

        // Sword-vs-Body fallback
        if (!collided) {
          const dx = enemy.x - sx;
          const dy = enemy.y - sy;
          if (dx * dx + dy * dy < bodyRSq) {
            this._damageEnemy(player, meta, enemy, enemyId, player.swordDamage, sx, sy, hasFire);
            meta.hitCooldowns.set(enemyId, 0.3);
            collided = true;
          }
        }
      }
    });

    // 2. All-Sword Collider: Player Swords <-> Rival Player Swords & Rival Body
    if (isPvpMode) {
      this.state.players.forEach((rival, rivalId) => {
        if (rivalId === player.id || !rival.alive || !this.state.players.has(rivalId)) return;
        if (meta.hitCooldowns.has(rivalId)) return;

        const maxReach = player.swordRange + (rival.swordRange || 86) + 56;
        const pdx = rival.x - player.x;
        const pdy = rival.y - player.y;
        if (pdx * pdx + pdy * pdy > maxReach * maxReach) return;

        const rivalMeta = this.playerMeta.get(rivalId);
        if (!rivalMeta) return;
        const rCount = Math.max(0, rival.swordCount || 0);
        const rStep = rCount > 0 ? (Math.PI * 2) / rCount : 0;
        const rAngle = rivalMeta.orbitAngle || 0;
        const swordPairR = hitRadius + 22 * (rival.scale || 1);
        const swordPairRSq = swordPairR * swordPairR;
        const bodyR = hitRadius + 24 * (rival.scale || 1);
        const bodyRSq = bodyR * bodyR;

        let collided = false;
        for (let i = 0; i < count && !collided; i++) {
          const sx = swordX[i];
          const sy = swordY[i];

          // Check player sword colliding with any of rival's swords
          for (let j = 0; j < rCount; j++) {
            const rAng = rAngle + j * rStep;
            const rx = rival.x + Math.cos(rAng) * (rival.swordRange || 86);
            const ry = rival.y + Math.sin(rAng) * (rival.swordRange || 86);
            const dx = rx - sx;
            const dy = ry - sy;
            if (dx * dx + dy * dy < swordPairRSq) {
              const mx = Math.round((sx + rx) * 0.5);
              const my = Math.round((sy + ry) * 0.5);
              if (this.fxBuffer.length < 36) {
                this.fxBuffer.push({ t: 'sword_clash', x: mx, y: my });
              }

              // Bounce warriors apart on blade clash
              const bDist = Math.hypot(pdx, pdy) || 1;
              player.x = clamp(player.x - (pdx / bDist) * 26, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
              player.y = clamp(player.y - (pdy / bDist) * 26, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
              rival.x = clamp(rival.x + (pdx / bDist) * 26, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
              rival.y = clamp(rival.y + (pdy / bDist) * 26, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);

              meta.hitCooldowns.set(rivalId, 0.4);
              rivalMeta.hitCooldowns.set(player.id, 0.4);

              if (player.swordCount > rival.swordCount) {
                this._damagePlayer(player, meta, rival, 1, mx, my);
              } else if (rival.swordCount > player.swordCount) {
                this._damagePlayer(rival, rivalMeta, player, 1, mx, my);
              } else {
                // Equal sword clash scatters 1 sword from rival if moving faster, or sparks + knockback
                if (meta.isMoving && !rivalMeta.isMoving) {
                  this._damagePlayer(player, meta, rival, 1, mx, my);
                } else if (rivalMeta.isMoving && !meta.isMoving) {
                  this._damagePlayer(rival, rivalMeta, player, 1, mx, my);
                }
              }
              collided = true;
              break;
            }
          }

          // Check player sword hitting rival's body directly
          if (!collided && rival.invulnTimer <= 0) {
            const dx = rival.x - sx;
            const dy = rival.y - sy;
            if (dx * dx + dy * dy < bodyRSq) {
              meta.hitCooldowns.set(rivalId, 0.42);
              const drop = player.swordCount > rival.swordCount + 3 ? 2 : 1;
              this._damagePlayer(player, meta, rival, drop, sx, sy);
              collided = true;
            }
          }
        }
      });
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

    if ((weapons.shadow || 0) > 0) {
      meta.attackTimers.shadow -= dt;
      if (meta.attackTimers.shadow <= 0) {
        meta.attackTimers.shadow = 1.6;
        const target = findTarget(340);
        if (target) {
          this.fxBuffer.push({ t: 'shadow', x: target.x, y: target.y });
          if (this.state.enemies.has(target.id)) {
            this._damageEnemy(player, meta, target, target.id, player.swordDamage * 1.75, target.x, target.y, false, true);
          } else if (isPvpMode && this.state.players.has(target.id)) {
            this._damagePlayer(player, meta, target, 1, target.x, target.y);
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

    const drop = Math.min(enemy.swordCount, attacker.swordCount - enemy.swordCount >= 3 ? 2 : 1);
    enemy.swordCount = Math.max(0, enemy.swordCount - drop);
    enemy.hp = enemy.swordCount;

    // Knockback away from attacker
    const dx = enemy.x - attacker.x;
    const dy = enemy.y - attacker.y;
    const d = Math.hypot(dx, dy) || 1;
    const kb = enemy.isBoss ? 10 : 24;
    enemy.x += (dx / d) * kb;
    enemy.y += (dy / d) * kb;

    if (applyBurn) {
      enemy.burning = true;
      const eMeta = this.enemyMeta.get(enemyId);
      if (eMeta) {
        eMeta.burnTimer = 2.5;
        eMeta.burnOwnerId = attacker.id;
      }
    }

    if (this.fxBuffer.length < 36) {
      this.fxBuffer.push({ t: 'dmg', x: hitX, y: hitY, v: `-${drop}⚔`, c: forceCrit ? 1 : 0 });
    }

    if (enemy.swordCount <= 0) {
      this._killEnemy(attacker, enemy, enemyId);
    } else {
      enemy.swordRange = Math.max(68, 68 + enemy.swordCount * 3);
      enemy.scale = Math.max(1, (enemy.isBoss ? 1.45 : 1) + Math.max(0, enemy.swordCount - 1) * 0.025);
      this._scatterSwords(enemy.x, enemy.y, drop, 75, 145);
    }
  }

  _killEnemy(attacker, enemy, enemyId) {
    if (!this.state.enemies.has(enemyId)) return;
    const remainingSwords = Math.max(1, enemy.swordCount || 1);
    this.state.enemies.delete(enemyId);
    this.enemyMeta.delete(enemyId);
    attacker.kills += 1;
    attacker.score += enemy.isBoss ? 500 : 40 + remainingSwords * 10;
    this.fxBuffer.push({ t: 'clash', x: enemy.x, y: enemy.y, win: 1 });

    // Scatter defeated enemy's remaining swords across the arena
    this._scatterSwords(enemy.x, enemy.y, Math.min(14, remainingSwords), 55, 155);

    if (enemy.isBoss) {
      attacker.bossKills += 1;
      this.state.bossAlert = '';
      this.fxBuffer.push({ t: 'boss_die', x: enemy.x, y: enemy.y, killer: attacker.name });
      for (let i = 0; i < 8; i++) {
        this._spawnOrb(i % 2 === 0 ? 'xp_large' : 'coin', enemy.x + (Math.random() - 0.5) * 90, enemy.y + (Math.random() - 0.5) * 90, i % 2 === 0 ? 45 : 25);
      }
    } else {
      this._spawnOrb(Math.random() < 0.35 ? 'coin' : 'xp', enemy.x + (Math.random() - 0.5) * 30, enemy.y + (Math.random() - 0.5) * 30, Math.random() < 0.35 ? 10 : 18);
    }

    this.fxBuffer.push({
      t: 'kill_feed',
      killer: attacker?.name || 'Blade Rival',
      victim: enemy.name || 'Arena Guard',
      msg: '',
    });

    if (attacker && !attacker.isBot) {
      const attackerClient = this.clients.find((c) => c.sessionId === attacker.id);
      if (attackerClient) {
        attackerClient.send('fx', [
          {
            t: 'gratitude',
            playerId: attacker.id,
            text: `${attacker.name} killed ${enemy.name || 'Guard'}! ${getKillGratitude(attacker.kills)}`,
          },
        ]);
      }
    }
  }

  _damagePlayer(attacker, attackerMeta, victim, dropCountInput, hitX, hitY) {
    if (!victim.alive || victim.invulnTimer > 0) return;

    victim.invulnTimer = 0.55;
    const drop = Math.min(victim.swordCount, Math.max(1, Math.min(3, Math.round(dropCountInput || 1))));
    victim.swordCount = Math.max(0, victim.swordCount - drop);
    victim.hp = victim.swordCount;
    victim.maxHp = Math.max(1, victim.swordCount);

    const victimMeta = this.playerMeta.get(victim.id);
    if (victimMeta) {
      victimMeta.weapons.orbit = victim.swordCount;
      victim.weaponsCsv = Object.entries(victimMeta.weapons)
        .map(([k, v]) => `${k}:${v}`)
        .join(',');
    }
    victim.swordRange = Math.max(76, 80 + victim.swordCount * 4);
    this._recalcPlayerScale(victim);

    if (drop > 0) {
      this._scatterSwords(victim.x, victim.y, drop, 120 * victim.scale, 210 * victim.scale);
    }

    if (this.fxBuffer.length < 36) {
      this.fxBuffer.push({ t: 'dmg', x: hitX, y: hitY, v: `-${drop}⚔`, c: 2 });
    }

    // Knockback away from attacker
    if (attacker) {
      const dx = victim.x - attacker.x;
      const dy = victim.y - attacker.y;
      const d = Math.hypot(dx, dy) || 1;
      victim.x = clamp(victim.x + (dx / d) * 34, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
      victim.y = clamp(victim.y + (dy / d) * 34, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
    }

    // Only die when player has zero swords remaining!
    if (victim.swordCount <= 0) {
      victim.hp = 0;
      victim.alive = false;
      victim.respawnTimer = victim.isBot ? Number((2 + Math.random() * 3).toFixed(2)) : 2.0;
      if (attacker && attacker.id !== victim.id) {
        attacker.pvpKills += 1;
        attacker.kills += 1;
        attacker.score += 250;
        attacker.coins += 20;
        if (!attacker.isBot) {
          const attackerClient = this.clients.find((c) => c.sessionId === attacker.id);
          if (attackerClient) {
            attackerClient.send('fx', [
              {
                t: 'gratitude',
                playerId: attacker.id,
                text: `${attacker.name} killed ${victim.name}! ${getKillGratitude(attacker.kills)}`,
              },
            ]);
          }
        }
      }

      for (let i = 0; i < 4; i++) {
        this._spawnOrb('xp_large', victim.x + (Math.random() - 0.5) * 60, victim.y + (Math.random() - 0.5) * 60, 28);
      }

      const killerMsg = attackerMeta?.deathMessage || DEFAULT_DEATH_MESSAGE;
      const publicMsg = attackerMeta?.publicKillAnnounce ? killerMsg : '';

      this.fxBuffer.push({
        t: 'kill_feed',
        killer: attacker?.name || 'Blade Rival',
        victim: victim.name,
        msg: publicMsg,
      });

      const victimClient = this.clients.find((c) => c.sessionId === victim.id);
      if (victimClient) {
        victimClient.send('player_killed', {
          killerId: attacker?.id || 'rival',
          killerName: attacker?.name || 'Blade Rival',
          killerCharacterId: attacker?.characterId || 'crimson_knight',
          killerSkinId: attacker?.skinId || 'molten_edge',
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
      if (victim.isBot) this._syncRoomMetadata();
    }
  }

  _respawnPlayer(player, meta) {
    const charCfg = CHARACTERS.find((c) => c.id === player.characterId) || CHARACTERS[0];
    player.alive = true;
    player.invulnTimer = 3.0;
    player.respawnTimer = 0;
    meta.pendingRespawn = false;
    player.nitro = 100;
    player.boosting = false;
    meta.boost = false;
    meta.nitroCooldown = 0;
    player.swordCount = Math.max(charCfg.bonuses.startingSwords, 2);
    player.hp = player.swordCount;
    player.maxHp = Math.max(1, player.swordCount);
    player.swordRange = 86;
    meta.weapons.orbit = player.swordCount;
    player.weaponsCsv = Object.entries(meta.weapons)
      .map(([k, v]) => `${k}:${v}`)
      .join(',');
    this._recalcPlayerScale(player);
    const spawnPt = this._findSafeSpawnPoint(player.id);
    player.x = spawnPt.x;
    player.y = spawnPt.y;
    if (player.isBot) this._syncRoomMetadata();
  }

  _findSafeSpawnPoint(excludeId = '') {
    const others = [];
    this.state.players.forEach((p, id) => {
      if (id !== excludeId && p.alive) others.push(p);
    });
    const enemies = [];
    this.state.enemies.forEach((e) => {
      if (e.hp > 0) enemies.push(e);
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

      let minEnemyDist = enemies.length > 0 ? Infinity : 1200;
      for (let j = 0; j < enemies.length; j++) {
        const d = Math.hypot(cx - enemies[j].x, cy - enemies[j].y);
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

  _grantXp(player, meta, amount) {
    player.xp += amount;
    player.score += amount;
    while (player.xp >= player.xpToNext) {
      player.xp -= player.xpToNext;
      player.level += 1;
      player.xpToNext = Math.round(player.xpToNext * 1.28 + 18);
      meta.speed = Math.min(480, Math.round(meta.speed * 1.03));

      // Automatically grant +1 Blade & power surge on level up (no rotating blue shields or blue enemy lines)
      this._collectSword(player, meta);
      player.swordDamage = Math.round(player.swordDamage * 1.1);
      player.swordOrbitSpeed = Math.min(9.5, Number((player.swordOrbitSpeed + 0.16).toFixed(2)));

      const milestoneWeapons = ['fire', 'shadow'];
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
      if (wId === 'shield' || wId === 'lightning') return;
      meta.weapons[wId] = (meta.weapons[wId] || 0) + 1;
      if (wId === 'orbit') {
        player.swordCount = Math.min(30, player.swordCount + 1);
        player.swordRange = Math.min(220, player.swordRange + 4);
        player.hp = player.swordCount;
        player.maxHp = Math.max(1, player.swordCount);
        this._recalcPlayerScale(player);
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
      if (choice.stat === 'speed') meta.speed = Math.min(480, Math.round(meta.speed * 1.12));
    }

    player.weaponsCsv = Object.entries(meta.weapons)
      .map(([k, v]) => `${k}:${v}`)
      .join(',');
  }

  _recalcPlayerScale(player) {
    player.scale = Math.min(2.35, Number((1 + Math.max(0, player.swordCount - 2) * 0.045 + Math.max(0, player.level - 1) * 0.02).toFixed(3)));
  }

  _spawnOrb(kind, x, y, value) {
    if (this.state.orbs.size >= 320 && kind !== 'sword') return;
    if (this.state.orbs.size >= 520) return;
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
    if (pts.length > 0 && this.fxBuffer.length < 38) {
      this.fxBuffer.push({ t: 'scatter_swords', ox: Math.round(x), oy: Math.round(y), pts });
    }
  }

  _scatterPlayerSwords(player, meta, enemy, opts = {}) {
    const isStationaryHit = Boolean(opts.stationaryHit);
    if (!isStationaryHit && player.invulnTimer > 0) return;
    if (isStationaryHit && player.invulnTimer > 1.0) return;

    player.invulnTimer = isStationaryHit ? 0.55 : 0.65;

    const diff = Math.max(1, (enemy?.swordCount || player.swordCount) - player.swordCount + 1);
    const maxDrop = isStationaryHit ? 1 : Math.max(1, Math.min(3, Math.ceil(diff / 2)));
    const dropCount = Math.min(player.swordCount, maxDrop);

    if (dropCount > 0) {
      player.swordCount = Math.max(0, player.swordCount - dropCount);
      player.hp = player.swordCount;
      player.maxHp = Math.max(1, player.swordCount);
      player.swordRange = Math.max(76, 80 + player.swordCount * 4);
      meta.weapons.orbit = player.swordCount;
      player.weaponsCsv = Object.entries(meta.weapons)
        .map(([k, v]) => `${k}:${v}`)
        .join(',');
      this._recalcPlayerScale(player);
      this._scatterSwords(player.x, player.y, dropCount, 125 * player.scale, 205 * player.scale);
      if (this.fxBuffer.length < 36) {
        this.fxBuffer.push({ t: 'dmg', x: player.x, y: player.y - 14, v: `-${dropCount}⚔`, c: 2 });
      }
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

    if (player.swordCount <= 0) {
      this._triggerClashDeath(player, enemy || { id: 'monster', kind: 'crimson_knight', swordCount: 1, isBoss: false });
    }
  }

  _collectSword(player, meta) {
    if (player.swordCount < 30) {
      player.swordCount += 1;
      player.hp = player.swordCount;
      player.maxHp = Math.max(1, player.swordCount);
      player.swordRange = Math.min(220, player.swordRange + 4);
      meta.weapons.orbit = player.swordCount;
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
      enemy.hp = enemy.swordCount;
      enemy.maxHp = Math.max(enemy.maxHp, enemy.swordCount);
      enemy.swordRange = Math.min(165, enemy.swordRange + 3);
      enemy.scale = Math.min(1.6, (enemy.isBoss ? 1.45 : 1) + (enemy.swordCount - 1) * 0.025);
    }
    enemy.swordOrbitSpeed = Math.min(8.8, Number((enemy.swordOrbitSpeed + 0.12).toFixed(2)));
  }

  _getMaxEnemiesForLevel(level) {
    if (level <= 1) return 1;
    if (level === 2) return 2;
    if (level === 3) return 3;
    if (level === 4) return 4;
    return Math.min(8, level);
  }

  _stepSpawning(dt, alivePlayers, highestLevel, swordOrbsCount) {
    if (alivePlayers.length === 0) return;

    const threatLevel = Math.max(1, highestLevel);

    // Keep plenty of collectible swords scattered around the larger arena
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
    e.name = isBoss
      ? kind === 'void_warlord'
        ? 'Void Champion'
        : kind === 'frost_warden'
        ? 'Frost Sovereign'
        : 'Molten Warlord'
      : BOT_NAMES[(this.nextEntityId + Math.floor(Math.random() * BOT_NAMES.length)) % BOT_NAMES.length];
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
      e.maxHp = initialSwords;
      e.hp = initialSwords;
      e.radius = 36;
      e.scale = 1.45;
    } else {
      e.maxHp = initialSwords;
      e.hp = initialSwords;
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
      orbitAngle: Math.random() * Math.PI * 2,
    });
  }

  _stepEnemies(dt, alivePlayers, swordOrbs) {
    this.state.enemies.forEach((enemy, id) => {
      const eMeta = this.enemyMeta.get(id);
      if (!eMeta) return;

      if (eMeta.attackCooldown > 0) eMeta.attackCooldown -= dt;
      eMeta.orbitAngle = (eMeta.orbitAngle + enemy.swordOrbitSpeed * dt) % (Math.PI * 2);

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
            const rSq = enemy.telegraphRadius * enemy.telegraphRadius;
            for (let i = 0; i < alivePlayers.length; i++) {
              const p = alivePlayers[i];
              if (!p.alive || p.invulnTimer > 0 || enemy.swordCount < p.swordCount) continue;
              const dx = p.x - enemy.telegraphX;
              const dy = p.y - enemy.telegraphY;
              if (dx * dx + dy * dy <= rSq) {
                const om = this.playerMeta.get(p.id);
                if (om) this._scatterPlayerSwords(p, om, enemy);
              }
            }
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

      // Single pass over sword orbs for pickup + nearest sword target (squared distance)
      const ePickupR = 58 * enemy.scale;
      const ePickupRSq = ePickupR * ePickupR;
      let nearSword = null;
      let bestSwordDSq = 420 * 420;
      const ex = enemy.x;
      const ey = enemy.y;

      for (let i = swordOrbs.length - 1; i >= 0; i--) {
        const entry = swordOrbs[i];
        const orb = entry.orb;
        const dx = orb.x - ex;
        const dy = orb.y - ey;
        const dSq = dx * dx + dy * dy;
        if (dSq < ePickupRSq) {
          this._collectEnemySword(enemy);
          this.state.orbs.delete(entry.id);
          swordOrbs.splice(i, 1);
        } else if (dSq < bestSwordDSq) {
          bestSwordDSq = dSq;
          nearSword = orb;
        }
      }

      // Find nearest alive player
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
        (enemy.swordCount < eMeta.targetSwordCount ||
          (targetPlayer && enemy.swordCount <= targetPlayer.swordCount && bestSwordDSq < bestPlayerDSq * 0.81));

      const moveTarget = shouldSeekSword ? nearSword : targetPlayer;
      if (moveTarget) {
        const dx = moveTarget.x - ex;
        const dy = moveTarget.y - ey;
        const d = Math.sqrt(dx * dx + dy * dy) || 1;
        const eSizeSlow = Math.max(0.55, 1 / (1 + Math.max(0, enemy.scale - 1) * 0.45));
        enemy.x += (dx / d) * eMeta.speed * eSizeSlow * dt;
        enemy.y += (dy / d) * eMeta.speed * eSizeSlow * dt;
      }

      // Clamp inside arena
      const distSqCenter = enemy.x * enemy.x + enemy.y * enemy.y;
      const maxR = ARENA_RADIUS - 32;
      if (distSqCenter > maxR * maxR) {
        const r = maxR / Math.sqrt(distSqCenter);
        enemy.x *= r;
        enemy.y *= r;
      }

      // Direct Player <-> Enemy Collision
      for (let i = 0; i < alivePlayers.length; i++) {
        const p = alivePlayers[i];
        if (!p.alive || !this.state.enemies.has(id)) continue;
        const dx = p.x - enemy.x;
        const dy = p.y - enemy.y;
        const collisionDist = enemy.radius * 0.95 + 22 * p.scale;
        if (dx * dx + dy * dy < collisionDist * collisionDist) {
          const pMeta = this.playerMeta.get(p.id);
          if (!pMeta) continue;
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
      }
    });
  }

  _triggerClashDeath(player, enemy) {
    player.hp = 0;
    player.swordCount = 0;
    player.alive = false;
    player.respawnTimer = player.isBot ? 7.0 : 0;
    this.fxBuffer.push({ t: 'clash', x: player.x, y: player.y, win: 0 });

    this._recordPlayerToLeaderboard(player);
    if (player.isBot) this._syncRoomMetadata();

    const client = this.clients.find((c) => c.sessionId === player.id);
    if (client) {
      const charInfo = CHARACTERS.find((c) => c.id === enemy.kind) || CHARACTERS[0];
      client.send('player_killed', {
        killerId: enemy.id,
        killerName: enemy.isBoss ? `${charInfo.name} Champion` : charInfo.name,
        killerCharacterId: enemy.kind,
        killerSkinId: enemy.skinId || 'molten_edge',
        deathMessage: `0 Swords Left! Outbladed by ⚔${enemy.swordCount || 1}.`,
        survivalTime: Math.floor(this.state.matchTime),
        kills: player.kills,
        bossKills: player.bossKills,
        pvpKills: player.pvpKills,
        score: player.score,
        coins: player.coins,
        canRespawn: true,
      });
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
