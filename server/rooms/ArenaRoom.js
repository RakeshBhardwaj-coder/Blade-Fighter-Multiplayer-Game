import { Room } from 'colyseus';
import {
  ARENA_MAPS,
  ARENA_RADIUS,
  BOT_NAMES,
  CHARACTERS,
  FINAL_SHOWDOWN_REMAINING_SECONDS,
  GAME_MODES,
  MATCH_DURATION_SECONDS,
  MATCHMAKING_WAIT_SECONDS,
  MAX_ROOM_PARTICIPANTS,
  SWORD_SKINS,
  UPGRADE_POOL,
  WEAPON_EVOLUTIONS,
  ZONE_SHRINK_AT_REMAINING_SECONDS,
  computeLoadoutBonuses,
  getKillStreakMeta,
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
    this.orbTtls = new Map();
    this.nextEntityId = 1;
    this.spawnTimer = 0;
    this.swordSpawnTimer = 0.85;
    this.bossSpawnTimer = validMode === 'boss_rush' ? 6 : 45;
    this.bossRushIndex = 0;
    this.nextKingTime = 8;
    this.regicideUntil = 0;
    this.firstBloodClaimed = false;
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
      if (MATCH_DURATION_SECONDS - this.state.matchTime <= FINAL_SHOWDOWN_REMAINING_SECONDS) return;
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

    this.setPatchRate(33);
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
    const rawUpgrades = options.shopUpgrades || {};
    const cleanUpgrades = {
      forge: clamp(Math.floor(Number(rawUpgrades.forge) || 0), 0, 5),
      blades: clamp(Math.floor(Number(rawUpgrades.blades) || 0), 0, 3),
      boots: clamp(Math.floor(Number(rawUpgrades.boots) || 0), 0, 5),
      crit: clamp(Math.floor(Number(rawUpgrades.crit) || 0), 0, 5),
    };
    const isFirst = !this.state.hostId || !this.state.players.has(this.state.hostId);

    const player = new PlayerState();
    player.id = client.sessionId;
    player.name = cleanName;
    player.isBot = false;
    player.characterId = charCfg.id;
    player.colorTheme = String(options.colorTheme || charCfg.colorTheme || '').slice(0, 24);
    player.skinId = String(options.skinId || 'molten_edge');
    player.isHost = isFirst;
    player.ready = true;
    const loadout = computeLoadoutBonuses(charCfg.id, player.skinId, cleanUpgrades);
    this._initPlayerStats(player, charCfg, loadout);

    const spawnPt = this._findSafeSpawnPoint(client.sessionId);
    player.x = spawnPt.x;
    player.y = spawnPt.y;

    if (isFirst) this.state.hostId = client.sessionId;

    this.state.players.set(client.sessionId, player);
    this.playerMeta.set(client.sessionId, {
      speed: loadout.speed,
      damageMult: loadout.damageMult,
      critChance: loadout.critChance,
      swordRangeBonus: loadout.swordRangeBonus || 0,
      shopUpgrades: cleanUpgrades,
      weapons: { orbit: loadout.startingSwords },
      evolutions: new Set(),
      deathMessage: deathMsg,
      publicKillAnnounce: Boolean(options.publicKillAnnounce),
      inputX: 0,
      inputY: 0,
      targetInputX: 0,
      targetInputY: 0,
      boost: false,
      nitroCooldown: 0,
      comboCount: 0,
      comboTimer: 0,
      orbitAngle: 0,
      botThinkTimer: 0,
      hitCooldowns: new Map(),
      attackTimers: { lightning: 0, shadow: 0 },
      isMoving: false,
      anchorX: spawnPt.x,
      anchorY: spawnPt.y,
      stayTime: 0,
      drainTimer: 0,
      pendingChoices: [],
      botDifficulty: 'veteran',
      botSeed: Math.random() * 100,
    });
    this._recalcPlayerScale(player);

    const totalHumansNow = this._countHumans();
    if (totalHumansNow >= 2) {
      if (this.fxBuffer.length < 36) {
        this.fxBuffer.push({ t: 'gratitude', text: `${cleanName} joined the room!` });
      }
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

  _initPlayerStats(player, charCfg, loadoutOverride = null) {
    const loadout = loadoutOverride || computeLoadoutBonuses(charCfg.id, player.skinId, {});
    player.swordCount = loadout.startingSwords;
    player.maxHp = Math.max(1, player.swordCount);
    player.hp = player.swordCount;
    player.level = 1;
    player.xp = 0;
    player.xpToNext = 40;
    player.swordOrbitSpeed = 4.4 + loadout.spinBonus;
    player.swordRange = 46 + (loadout.swordRangeBonus || 0);
    player.swordSizeMult = loadout.swordSizeMult || 1.0;
    player.swordDamage = Math.round(22 * loadout.damageMult);
    player.moveSpeed = loadout.speed;
    player.shieldCount = 0;
    player.shieldTimer = 0;
    player.speedBoostTimer = 0;
    player.scale = 1;
    player.alive = true;
    player.invulnTimer = 2.0;
    player.respawnTimer = 0;
    player.nitro = 100;
    player.boosting = false;
    player.outsideZoneTimer = 0;
    player.vx = 0;
    player.vy = 0;
    player.weaponsCsv = `orbit:${loadout.startingSwords}`;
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
      humans: this._countHumans(),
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
    const target = this.state.maxPlayers;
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
      bot.colorTheme = charCfg.colorTheme || '';
      bot.skinId = ['molten_edge', 'glacial_fang', 'ember_serpent', 'storm_caller'][i % 4];
      bot.ready = true;
      const botLoadout = computeLoadoutBonuses(charCfg.id, bot.skinId, {});
      this._initPlayerStats(bot, charCfg, botLoadout);

      const spawnPt = this._findSafeSpawnPoint(botId);
      bot.x = spawnPt.x;
      bot.y = spawnPt.y;

      this.state.players.set(botId, bot);
      this.playerMeta.set(botId, {
        speed: botLoadout.speed,
        damageMult: botLoadout.damageMult,
        critChance: botLoadout.critChance,
        swordRangeBonus: botLoadout.swordRangeBonus || 0,
        weapons: { orbit: botLoadout.startingSwords },
        evolutions: new Set(),
        deathMessage: ['Too slow!', 'Blade wins!', 'Better luck next time!', 'Skill issue!'][i % 4],
        publicKillAnnounce: false,
        inputX: 0,
        inputY: 0,
        targetInputX: 0,
        targetInputY: 0,
        orbitAngle: 0,
        botThinkTimer: (i % 3) * 0.05,
        hitCooldowns: new Map(),
        attackTimers: { lightning: 0, shadow: 0 },
        isMoving: false,
        anchorX: spawnPt.x,
        anchorY: spawnPt.y,
        stayTime: 0,
        drainTimer: 0,
        pendingChoices: [],
        comboCount: 0,
        comboTimer: 0,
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
      for (let i = 0; i < 10; i++) {
        const ang = Math.random() * Math.PI * 2;
        const dist = 200 + Math.sqrt(Math.random()) * (ARENA_RADIUS - 360);
        this._spawnOrb('shield', Math.cos(ang) * dist, Math.sin(ang) * dist, 1);
      }
      for (let i = 0; i < 10; i++) {
        const ang = Math.random() * Math.PI * 2;
        const dist = 200 + Math.sqrt(Math.random()) * (ARENA_RADIUS - 360);
        this._spawnOrb('speed_potion', Math.cos(ang) * dist, Math.sin(ang) * dist, 1);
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

    // Empty room shutdown check
    const humanCount = this._countHumans();
    if (humanCount === 0) {
      this.emptyTimer = (this.emptyTimer || 0) + dt;
      if (this.emptyTimer > 15) {
        this.disconnect();
        return;
      }
    } else {
      this.emptyTimer = 0;
    }

    this.state.matchTime += dt;
    const remaining = Math.max(0, MATCH_DURATION_SECONDS - this.state.matchTime);

    // Safe Zone Shrink: Full until 3:00 left, shrinks 3:00 -> 0:30, tightens further 0:30 -> 0:00
    const shrinkStartElapsed = MATCH_DURATION_SECONDS - ZONE_SHRINK_AT_REMAINING_SECONDS;
    const finalStartElapsed = MATCH_DURATION_SECONDS - FINAL_SHOWDOWN_REMAINING_SECONDS;
    if (remaining > ZONE_SHRINK_AT_REMAINING_SECONDS) {
      this.state.safeRadius = ARENA_RADIUS;
    } else if (remaining > FINAL_SHOWDOWN_REMAINING_SECONDS) {
      const progress = Math.min(1, Math.max(0, (this.state.matchTime - shrinkStartElapsed) / Math.max(1, finalStartElapsed - shrinkStartElapsed)));
      this.state.safeRadius = Math.max(620, ARENA_RADIUS - progress * (ARENA_RADIUS - 620));
    } else {
      const finalProg = Math.min(1, Math.max(0, (this.state.matchTime - finalStartElapsed) / Math.max(1, FINAL_SHOWDOWN_REMAINING_SECONDS)));
      this.state.safeRadius = Math.max(260, 620 - finalProg * (620 - 260));
    }

    let highestLevel = 1;
    const alivePlayers = [];
    this.state.players.forEach((p) => {
      if (p.alive) {
        alivePlayers.push(p);
        if (p.level > highestLevel) highestLevel = p.level;
      }
    });
    this.state.wave = highestLevel;

    // Final 30s Single-Winner Check or 4:00 Time Limit
    if (
      this.state.phase === 'playing' &&
      (remaining <= 0 || (remaining <= FINAL_SHOWDOWN_REMAINING_SECONDS && alivePlayers.length <= 1 && this.state.players.size > 1))
    ) {
      this._concludeMatch(alivePlayers);
      return;
    }

    const isPvpMode = this.state.mode === 'battle_arena';
    this._stepKingProgression();

    // 1. Update players & bots
    this.state.players.forEach((player, id) => {
      const meta = this.playerMeta.get(id);
      if (!meta) return;

      if (!player.alive) {
        if (player.respawnTimer > 0) {
          player.respawnTimer = Math.max(0, player.respawnTimer - dt);
        }
        if (player.respawnTimer <= 0 && remaining > FINAL_SHOWDOWN_REMAINING_SECONDS) {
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
      if ((player.shieldTimer || 0) > 0) {
        player.shieldTimer = Math.max(0, player.shieldTimer - dt);
        if (player.shieldTimer <= 0) {
          player.shieldTimer = 0;
          player.shieldCount = 0;
        }
      }
      if ((player.speedBoostTimer || 0) > 0) player.speedBoostTimer = Math.max(0, player.speedBoostTimer - dt);
      if (meta.comboTimer > 0) {
        meta.comboTimer = Math.max(0, meta.comboTimer - dt);
        if (meta.comboTimer <= 0) meta.comboCount = 0;
      }

      if (player.isBot) {
        meta.botThinkTimer -= dt;
        if (meta.botThinkTimer <= 0) {
          meta.botThinkTimer = 0.15;
          const botDir = updateBotInput(player, this.state, dt, isPvpMode);
          meta.targetInputX = botDir.dirX;
          meta.targetInputY = botDir.dirY;
        }
        const botSteerLerp = 1 - Math.exp(-9 * dt);
        meta.inputX = (meta.inputX || 0) + ((meta.targetInputX ?? meta.inputX ?? 0) - (meta.inputX || 0)) * botSteerLerp;
        meta.inputY = (meta.inputY || 0) + ((meta.targetInputY ?? meta.inputY ?? 0) - (meta.inputY || 0)) * botSteerLerp;
        const iMag = Math.hypot(meta.inputX, meta.inputY);
        if (iMag > 1) {
          meta.inputX /= iMag;
          meta.inputY /= iMag;
        }
      }

      meta.isMoving = Math.abs(meta.inputX) > 0.04 || Math.abs(meta.inputY) > 0.04;
      const movedFromAnchor = Math.hypot(player.x - (meta.anchorX ?? player.x), player.y - (meta.anchorY ?? player.y));
      if (!meta.isMoving || movedFromAnchor < 48) {
        meta.stayTime = (meta.stayTime || 0) + dt;
      } else {
        meta.stayTime = 0;
        meta.drainTimer = 0;
        meta.anchorX = player.x;
        meta.anchorY = player.y;
      }

      if (meta.nitroCooldown > 0) {
        meta.nitroCooldown = Math.max(0, meta.nitroCooldown - dt);
      }

      const canBoost = Boolean(meta.boost) && meta.isMoving && (player.nitro || 0) > 4 && meta.nitroCooldown <= 0;
      if (canBoost) {
        player.boosting = true;
        player.nitro = Math.max(0, (player.nitro || 0) - dt * 28);
        if (player.nitro <= 1) {
          player.boosting = false;
          meta.nitroCooldown = 1.0;
        }
      } else {
        player.boosting = false;
        player.nitro = Math.min(100, (player.nitro || 0) + dt * 18);
      }

      if (meta.isMoving) {
        const extraBlades = Math.max(0, (player.swordCount || 2) - 2);
        const sizeSlowMult = Math.max(0.65, 1 / (1 + extraBlades * 0.02 + Math.max(0, (player.scale || 1) - 1) * 0.16));
        const potionMult = (player.speedBoostTimer || 0) > 0 ? 1.6 : 1;
        const nitroMult = player.boosting ? 1.55 : 1.0;
        const maxSpeed = Math.min(meta.speed, 520) * sizeSlowMult * potionMult * nitroMult;
        const targetVx = meta.inputX * maxSpeed;
        const targetVy = meta.inputY * maxSpeed;
        const curSpd = Math.hypot(player.vx || 0, player.vy || 0);
        const accelRate = !player.boosting && curSpd > maxSpeed * 1.05 ? 34 : 24;
        const accel = 1 - Math.exp(-accelRate * dt);
        player.vx += (targetVx - player.vx) * accel;
        player.vy += (targetVy - player.vy) * accel;
      } else {
        // Zero velocity immediately on input release so Nitro stops cleanly
        player.vx = 0;
        player.vy = 0;
      }

      if (player.vx !== 0 || player.vy !== 0) {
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
      }

      if (this.state.safeRadius < ARENA_RADIUS - 10) {
        const zoneDistSq = player.x * player.x + player.y * player.y;
        if (zoneDistSq > this.state.safeRadius * this.state.safeRadius) {
          player.outsideZoneTimer = (player.outsideZoneTimer || 0) + dt;
          if (player.outsideZoneTimer >= 5.0) {
            this._eliminateOutsideZone(player, meta);
            return;
          }
        } else {
          player.outsideZoneTimer = 0;
        }
      } else {
        player.outsideZoneTimer = 0;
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
          if (orb.kind === 'coin' || orb.kind === 'coin_large' || orb.kind === 'xp' || orb.kind === 'xp_large') {
            player.coins += orb.value;
            player.score += orb.value * 4;
          } else if (orb.kind === 'sword') {
            this._collectSword(player, meta);
            if (!player.isBot) {
              const client = this.clients.find((c) => c.sessionId === player.id);
              if (client) client.send('fx', [{ t: 'sfx', name: 'clash' }]);
            }
          } else if (orb.kind === 'shield') {
            player.shieldCount = Math.min(3, (player.shieldCount || 0) + 1);
            player.shieldTimer = 7.0;
            if (this.fxBuffer.length < 36) {
              this.fxBuffer.push({ t: 'dmg', x: player.x, y: player.y - 22, v: '+SHIELD 7s', c: 1 });
            }
            if (!player.isBot) {
              const client = this.clients.find((c) => c.sessionId === player.id);
              if (client) client.send('fx', [{ t: 'sfx', name: 'levelUp' }]);
            }
          } else if (orb.kind === 'speed_potion') {
            player.speedBoostTimer = 4.0;
            player.nitro = Math.min(100, (player.nitro || 0) + 45);
            if (this.fxBuffer.length < 36) {
              this.fxBuffer.push({ t: 'dmg', x: player.x, y: player.y - 22, v: '+SPEED 4s', c: 1 });
            }
            if (!player.isBot) {
              const client = this.clients.find((c) => c.sessionId === player.id);
              if (client) client.send('fx', [{ t: 'sfx', name: 'nitro' }]);
            }
          }
          this.orbTtls.delete(orbId);
          this.state.orbs.delete(orbId);
        }
      });

      // All player swords collide continuously; shadow/fire skills trigger when moving
      this._processOrbitingCombat(player, meta, isPvpMode);
      if (meta.isMoving) {
        this._processWeaponTimers(player, meta, dt, isPvpMode);
      }
    });

    // Expire uncollected dropped swords after 12s & build orb index
    this.orbTtls.forEach((ttl, oid) => {
      if (ttl - dt <= 0) {
        this.orbTtls.delete(oid);
        this.state.orbs.delete(oid);
      } else {
        this.orbTtls.set(oid, ttl - dt);
      }
    });
    const swordOrbs = [];
    let shieldOrbsCount = 0;
    let potionOrbsCount = 0;
    const activeSafeLimit = this.state.safeRadius < ARENA_RADIUS - 10 ? Math.max(120, this.state.safeRadius - 24) : 0;
    const activeSafeLimitSq = activeSafeLimit * activeSafeLimit;
    this.state.orbs.forEach((o, oid) => {
      if (activeSafeLimit > 0 && o.x * o.x + o.y * o.y > activeSafeLimitSq) {
        this.orbTtls.delete(oid);
        this.state.orbs.delete(oid);
        return;
      }
      if (o.kind === 'sword') swordOrbs.push({ id: oid, orb: o });
      else if (o.kind === 'shield') shieldOrbsCount += 1;
      else if (o.kind === 'speed_potion') potionOrbsCount += 1;
    });

    // 2. Spawn enemies & bosses
    this._stepSpawning(dt, alivePlayers, highestLevel, swordOrbs.length, shieldOrbsCount, potionOrbsCount);

    // 4. Update enemies & boss telegraphs
    this._stepEnemies(dt, alivePlayers, swordOrbs);

    // 5. Broadcast batched FX events
    if (this.fxBuffer.length > 0) {
      this.broadcast('fx', this.fxBuffer.splice(0, 40));
    }
  }

  _getPlayerSwordGeom(p) {
    const count = Math.max(0, p.swordCount || 0);
    const pScale = p.scale || 1;
    const lvl = Math.max(1, p.level || 1);
    const growthTier = Math.floor(lvl / 5);
    const range = p.swordRange || 46;
    const sizeMult = Math.max(1, p.swordSizeMult || 1);
    const sScale = (0.245 + Math.min(0.055, count * 0.0022)) * sizeMult * (1 + Math.min(7, growthTier) * 0.16);
    return {
      count,
      pScale,
      range,
      midReach: range + 62 * sScale,
      tipReach: range + 128 * sScale,
    };
  }

  _getEnemySwordGeom(e) {
    const count = Math.max(0, e.swordCount || 0);
    const eScale = e.scale || 1;
    const range = e.swordRange || 48;
    const esScale = (e.isBoss ? 0.34 : 0.24) + Math.min(0.08, count * 0.0045);
    return {
      count,
      eScale,
      range,
      midReach: range + 62 * esScale,
      tipReach: range + 128 * esScale,
    };
  }

  _processOrbitingCombat(player, meta, isPvpMode) {
    const { count, pScale, midReach, tipReach } = this._getPlayerSwordGeom(player);
    if (count === 0) return;

    const hasFire = (meta.weapons.fire || 0) > 0;
    const hitRadius = 20 * pScale;
    const stepAng = (Math.PI * 2) / count;
    const midX = new Array(count);
    const midY = new Array(count);
    const tipX = new Array(count);
    const tipY = new Array(count);
    for (let i = 0; i < count; i++) {
      const ang = meta.orbitAngle + i * stepAng;
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);
      midX[i] = player.x + cosA * midReach;
      midY[i] = player.y + sinA * midReach;
      tipX[i] = player.x + cosA * tipReach;
      tipY[i] = player.y + sinA * tipReach;
    }

    const pOuter = tipReach;

    const pHasShield = (player.shieldTimer || 0) > 0 || (player.shieldCount || 0) > 0;

    // 1. Player Swords <-> Enemy Swords (head-corner tip collision)
    this.state.enemies.forEach((enemy, enemyId) => {
      const bdx = enemy.x - player.x;
      const bdy = enemy.y - player.y;
      const centerDist = Math.hypot(bdx, bdy) || 0.001;
      const eg = this._getEnemySwordGeom(enemy);
      const eOuter = eg.count > 0 ? eg.tipReach : enemy.radius;
      const minDensity = Math.min(1, Math.min(count, eg.count) / 5);
      const ringRatio = count > 0 && eg.count > 0 ? 0.50 + 0.08 * minDensity : 0.64;
      const outerKeep = Math.max(40, (pOuter + eOuter) * ringRatio);

      if (centerDist < outerKeep) {
        const nx = bdx / centerDist;
        const ny = bdy / centerDist;
        const push = Math.min((outerKeep - centerDist) * 0.34, 8);
        const pStronger = pHasShield || count > eg.count;
        const pShare = pHasShield ? 0.08 : pStronger ? 0.22 : count < eg.count ? 0.76 : 0.48;
        const eShare = 1 - pShare;
        player.x = clamp(player.x - nx * push * pShare, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
        player.y = clamp(player.y - ny * push * pShare, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
        enemy.x = clamp(enemy.x + nx * push * eShare, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
        enemy.y = clamp(enemy.y + ny * push * eShare, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
      }

      const maxReach = tipReach + eOuter + 18;
      if (centerDist > maxReach) return;

      const eMeta = this.enemyMeta.get(enemyId);
      const eStep = eg.count > 0 ? (Math.PI * 2) / eg.count : 0;
      const eAngle = eMeta ? eMeta.orbitAngle : 0;
      const bladeClashR = 7.5 * pScale + 7.5 * eg.eScale;
      const bladeClashRSq = bladeClashR * bladeClashR;
      const bodyR = 11 * pScale + enemy.radius * 0.8;
      const bodyRSq = bodyR * bodyR;
      const onCooldown = meta.hitCooldowns.has(enemyId);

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
          const exTip = enemy.x + ecos * eg.tipReach;
          const eyTip = enemy.y + esin * eg.tipReach;
          const exMid = enemy.x + ecos * eg.midReach;
          const eyMid = enemy.y + esin * eg.midReach;

          const dTT = (exTip - sxTip) ** 2 + (eyTip - syTip) ** 2;
          const dTM = (exMid - sxTip) ** 2 + (eyMid - syTip) ** 2;
          const dMT = (exTip - sxMid) ** 2 + (eyTip - syMid) ** 2;
          const bestDSq = Math.min(dTT, dTM, dMT);

          if (bestDSq < bladeClashRSq) {
            const curDx = enemy.x - player.x;
            const curDy = enemy.y - player.y;
            const curDist = Math.hypot(curDx, curDy) || 0.001;
            const nx = curDx / curDist;
            const ny = curDy / curDist;
            const overlap = Math.min(11, Math.max(3, bladeClashR - Math.sqrt(bestDSq) + 1.5));
            const pStronger = pHasShield || count > eg.count;
            const pShare = pHasShield ? 0.08 : pStronger ? 0.2 : count < eg.count ? 0.78 : 0.48;
            const eShare = 1 - pShare;
            player.x = clamp(player.x - nx * overlap * pShare, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
            player.y = clamp(player.y - ny * overlap * pShare, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
            enemy.x = clamp(enemy.x + nx * overlap * eShare, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
            enemy.y = clamp(enemy.y + ny * overlap * eShare, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);

            if (!onCooldown) {
              const cx = dTT <= dTM && dTT <= dMT ? (sxTip + exTip) * 0.5 : dTM <= dMT ? (sxTip + exMid) * 0.5 : (sxMid + exTip) * 0.5;
              const cy = dTT <= dTM && dTT <= dMT ? (syTip + eyTip) * 0.5 : dTM <= dMT ? (syTip + eyMid) * 0.5 : (syMid + eyTip) * 0.5;
              if (this.fxBuffer.length < 36) {
                this.fxBuffer.push({ t: 'sword_clash', x: Math.round(cx), y: Math.round(cy) });
              }
              this._damageEnemy(player, meta, enemy, enemyId, player.swordDamage, cx, cy, hasFire, false);
              meta.hitCooldowns.set(enemyId, 0.16);
            }
            collided = true;
            break;
          }
        }

        if (!collided && !onCooldown) {
          const dTip = (enemy.x - sxTip) ** 2 + (enemy.y - syTip) ** 2;
          const dMid = (enemy.x - sxMid) ** 2 + (enemy.y - syMid) ** 2;
          if (Math.min(dTip, dMid) < bodyRSq) {
            const hx = dTip <= dMid ? sxTip : sxMid;
            const hy = dTip <= dMid ? syTip : syMid;
            if (this.fxBuffer.length < 36) {
              this.fxBuffer.push({ t: 'sword_clash', x: Math.round(hx), y: Math.round(hy) });
            }
            this._damageEnemy(player, meta, enemy, enemyId, player.swordDamage, hx, hy, hasFire, true);
            meta.hitCooldowns.set(enemyId, 0.16);
            collided = true;
          }
        }
      }
    });

    // 2. All-Sword Collider: Player Swords <-> Rival Player Swords
    if (isPvpMode) {
      this.state.players.forEach((rival, rivalId) => {
        if (rivalId === player.id || !rival.alive || !this.state.players.has(rivalId)) return;

        const rHasShield = (rival.shieldTimer || 0) > 0 || (rival.shieldCount || 0) > 0;
        const pdx = rival.x - player.x;
        const pdy = rival.y - player.y;
        const centerDist = Math.hypot(pdx, pdy) || 0.001;
        const rg = this._getPlayerSwordGeom(rival);
        const rOuter = rg.count > 0 ? rg.tipReach : 26 * rg.pScale;
        const minDensity = Math.min(1, Math.min(count, rg.count) / 5);
        const ringRatio = count > 0 && rg.count > 0 ? 0.52 + 0.08 * minDensity : 0.66;
        const outerKeep = Math.max(42, (pOuter + rOuter) * ringRatio);

        if (player.id < rivalId && centerDist < outerKeep) {
          const nx = pdx / centerDist;
          const ny = pdy / centerDist;
          const push = Math.min((outerKeep - centerDist) * 0.34, 8);
          const pShare =
            pHasShield && !rHasShield
              ? 0.08
              : rHasShield && !pHasShield
              ? 0.92
              : count > rg.count
              ? 0.25
              : count < rg.count
              ? 0.75
              : 0.5;
          const rShare = 1 - pShare;
          player.x = clamp(player.x - nx * push * pShare * 2, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
          player.y = clamp(player.y - ny * push * pShare * 2, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
          rival.x = clamp(rival.x + nx * push * rShare * 2, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
          rival.y = clamp(rival.y + ny * push * rShare * 2, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
        }

        const maxReach = tipReach + rOuter + 18;
        if (centerDist > maxReach) return;

        const rivalMeta = this.playerMeta.get(rivalId);
        if (!rivalMeta) return;
        const rStep = rg.count > 0 ? (Math.PI * 2) / rg.count : 0;
        const rAngle = rivalMeta.orbitAngle || 0;
        const bladeClashR = 8 * pScale + 8 * rg.pScale;
        const bladeClashRSq = bladeClashR * bladeClashR;
        const bodyR = hitRadius * 0.65 + 16 * rg.pScale;
        const bodyRSq = bodyR * bodyR;
        const onCooldown = meta.hitCooldowns.has(rivalId);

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
              const nx = pdx / centerDist;
              const ny = pdy / centerDist;
              const overlap = Math.min(14, Math.max(4, bladeClashR - Math.sqrt(bestDSq) + 2));
              const pGearPower = Math.floor(Math.max(0, (player.swordDamage || 22) - 22) / 16);
              const rGearPower = Math.floor(Math.max(0, (rival.swordDamage || 22) - 22) / 16);
              const pPower = player.swordCount + pGearPower;
              const rPower = rival.swordCount + rGearPower;
              const pStronger =
                (pHasShield && !rHasShield) ||
                (!rHasShield && (pPower > rPower || (pPower === rPower && ((player.level || 1) > (rival.level || 1) || ((player.level || 1) === (rival.level || 1) && (player.swordDamage || 22) > (rival.swordDamage || 22))))));
              const rStronger =
                (rHasShield && !pHasShield) ||
                (!pHasShield && (rPower > pPower || (rPower === pPower && ((rival.level || 1) > (player.level || 1) || ((rival.level || 1) === (player.level || 1) && (rival.swordDamage || 22) > (player.swordDamage || 22))))));
              const pShare = pHasShield && !rHasShield ? 0.08 : rHasShield && !pHasShield ? 0.92 : pStronger ? 0.2 : rStronger ? 0.8 : 0.5;
              const rShare = 1 - pShare;
              player.x = clamp(player.x - nx * overlap * pShare, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
              player.y = clamp(player.y - ny * overlap * pShare, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
              rival.x = clamp(rival.x + nx * overlap * rShare, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
              rival.y = clamp(rival.y + ny * overlap * rShare, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);

              if (!onCooldown) {
                const cx = dTT <= dTM && dTT <= dMT ? (sxTip + rxTip) * 0.5 : dTM <= dMT ? (sxTip + rxMid) * 0.5 : (sxMid + rxTip) * 0.5;
                const cy = dTT <= dTM && dTT <= dMT ? (syTip + ryTip) * 0.5 : dTM <= dMT ? (syTip + ryMid) * 0.5 : (syMid + ryTip) * 0.5;
                const mx = Math.round(cx);
                const my = Math.round(cy);
                if (this.fxBuffer.length < 36) {
                  this.fxBuffer.push({ t: 'sword_clash', x: mx, y: my });
                }

                meta.hitCooldowns.set(rivalId, 0.15);
                rivalMeta.hitCooldowns.set(player.id, 0.15);

                if (pHasShield && rHasShield) {
                  // Equal shield parry without sword loss or BLOCKED popup
                } else if (pHasShield && !rHasShield) {
                  const shieldCleave = Math.max(4, Math.ceil(rival.swordCount * 0.5));
                  this._damagePlayer(player, meta, rival, Math.min(rival.swordCount, shieldCleave), mx, my);
                } else if (rHasShield && !pHasShield) {
                  const shieldCleave = Math.max(4, Math.ceil(player.swordCount * 0.5));
                  this._damagePlayer(rival, rivalMeta, player, Math.min(player.swordCount, shieldCleave), mx, my);
                } else {
                  const gap = Math.abs(player.swordCount - rival.swordCount);
                  if (pStronger) {
                    const baseDrop = gap >= 8 ? 2 : 1;
                    const weakerDrop = Math.min(rival.swordCount, baseDrop);
                    const counterChip = gap < 6 && rival.swordCount >= 2 ? 1 : 0;
                    this._damagePlayer(player, meta, rival, weakerDrop, mx, my);
                    if (counterChip > 0 && rival.swordCount > 0 && player.invulnTimer <= 0 && player.swordCount > 1) {
                      this._damagePlayer(rival, rivalMeta, player, counterChip, mx, my);
                    }
                  } else if (rStronger) {
                    const baseDrop = gap >= 8 ? 2 : 1;
                    const weakerDrop = Math.min(player.swordCount, baseDrop);
                    const counterChip = gap < 6 && player.swordCount >= 2 ? 1 : 0;
                    this._damagePlayer(rival, rivalMeta, player, weakerDrop, mx, my);
                    if (counterChip > 0 && player.swordCount > 0 && rival.invulnTimer <= 0 && rival.swordCount > 1) {
                      this._damagePlayer(player, meta, rival, counterChip, mx, my);
                    }
                  } else if (meta.isMoving && !rivalMeta.isMoving) {
                    this._damagePlayer(player, meta, rival, 1, mx, my);
                  } else if (rivalMeta.isMoving && !meta.isMoving) {
                    this._damagePlayer(rival, rivalMeta, player, 1, mx, my);
                  } else if (player.swordCount > 1 && rival.swordCount > 1) {
                    this._damagePlayer(player, meta, rival, 1, mx, my);
                    if (rival.swordCount > 0) {
                      this._damagePlayer(rival, rivalMeta, player, 1, mx, my);
                    }
                  } else if (player.isKing && !rival.isKing) {
                    this._damagePlayer(player, meta, rival, 1, mx, my);
                  } else {
                    this._damagePlayer(rival, rivalMeta, player, 1, mx, my);
                  }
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
              if (this.fxBuffer.length < 36) {
                this.fxBuffer.push({ t: 'sword_clash', x: Math.round(hx), y: Math.round(hy) });
              }
              meta.hitCooldowns.set(rivalId, 0.16);
              if (!rHasShield) {
                const gap = Math.max(0, player.swordCount - rival.swordCount);
                const drop = pHasShield ? rival.swordCount : Math.min(rival.swordCount, gap >= 7 ? 2 : 1);
                this._damagePlayer(player, meta, rival, drop, hx, hy);
              }
              collided = true;
            }
          }
        }
      });
    }
  }

  _processWeaponTimers() {
    // Combat requires direct physical blade or body contact; no off-range auto-strikes.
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
              this._damagePlayer(owner, ownerMeta, rival, 1, proj.x, proj.y);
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
          this._damagePlayer(owner, ownerMeta, rival, 2, x, y);
        }
      });
    }
  }

  _damageEnemy(attacker, attackerMeta, enemy, enemyId, rawDmg, hitX, hitY, applyBurn = false, forceCrit = false) {
    const eMeta = this.enemyMeta.get(enemyId);
    const enemyWeakened = (eMeta?.stayTime || 0) >= 4.5;
    const attackerHasShield = (attacker.shieldTimer || 0) > 0 || (attacker.shieldCount || 0) > 0;
    const gearSwordBonus = Math.floor(Math.max(0, (attacker.swordDamage || 22) - 22) / 14);
    const isCrit = Boolean(forceCrit || attackerHasShield || (attackerMeta && Math.random() < (attackerMeta.critChance || 0.1)));
    const effectiveAttackerSwords = attacker.swordCount + gearSwordBonus + (enemyWeakened ? 2 : 0);

    if (!attackerHasShield && !enemyWeakened && enemy.swordCount >= effectiveAttackerSwords) {
      const dx = enemy.x - attacker.x;
      const dy = enemy.y - attacker.y;
      const d = Math.hypot(dx, dy) || 1;
      enemy.x += (dx / d) * 18;
      enemy.y += (dy / d) * 18;
      const attackerHadBlades = attacker.swordCount > 0;
      this._scatterPlayerSwords(attacker, attackerMeta, enemy);
      if (attackerHadBlades && enemy.swordCount > 0) {
        const chip = Math.min(enemy.swordCount, (attacker.swordCount >= 12 || gearSwordBonus >= 1 ? 2 : 1) + (isCrit ? 1 : 0));
        enemy.swordCount = Math.max(0, enemy.swordCount - chip);
        enemy.hp = enemy.swordCount;
        if (this.fxBuffer.length < 36) {
          this.fxBuffer.push({ t: 'dmg', x: hitX, y: hitY, v: `-${chip}⚔`, c: isCrit ? 1 : 0 });
        }
        if (enemy.swordCount <= 0) {
          this._killEnemy(attacker, enemy, enemyId);
        } else {
          enemy.swordRange = enemy.isBoss ? Math.min(96, Math.round(64 + enemy.swordCount * 0.75)) : Math.min(82, Math.round(46 + enemy.swordCount * 0.65));
          enemy.scale = Math.max(1, (enemy.isBoss ? 1.45 : 1) + Math.max(0, enemy.swordCount - 1) * 0.02);
          this._scatterSwords(enemy.x, enemy.y, chip, 75, 145, enemy.swordSkin || 'iron_broadsword');
        }
      }
      return;
    }

    const prevEnemySwords = enemy.swordCount;
    const rawGap = Math.max(0, attacker.swordCount - prevEnemySwords);
    const gap = Math.max(0, effectiveAttackerSwords - prevEnemySwords);
    const bodyBonus = (isCrit || enemyWeakened) ? 1 : 0;
    const rawDrop = (gap >= 8 ? 2 : 1) + bodyBonus;
    const drop = attackerHasShield
      ? Math.min(prevEnemySwords, enemy.isBoss ? Math.max(4, Math.ceil(prevEnemySwords * 0.35)) : forceCrit ? prevEnemySwords : Math.max(5, Math.ceil(prevEnemySwords * 0.6)))
      : Math.min(prevEnemySwords, Math.min(3, rawDrop));
    enemy.swordCount = Math.max(0, prevEnemySwords - drop);
    enemy.hp = enemy.swordCount;

    // Knockback away from attacker
    const dx = enemy.x - attacker.x;
    const dy = enemy.y - attacker.y;
    const d = Math.hypot(dx, dy) || 1;
    const kb = enemy.isBoss ? 10 : attackerHasShield ? 9 : 18;
    enemy.x += (dx / d) * kb;
    enemy.y += (dy / d) * kb;

    if (applyBurn && eMeta) {
      enemy.burning = true;
      eMeta.burnTimer = 2.5;
      eMeta.burnOwnerId = attacker.id;
    }

    if (this.fxBuffer.length < 36) {
      this.fxBuffer.push({ t: 'dmg', x: hitX, y: hitY, v: `-${drop}⚔`, c: isCrit ? 1 : 0 });
    }

    if (!attackerHasShield && !forceCrit && !enemyWeakened && rawGap < 6 && prevEnemySwords >= 2 && attacker.swordCount > 1 && attacker.invulnTimer <= 0) {
      this._scatterPlayerSwords(attacker, attackerMeta, enemy, { mutualChip: true });
    }

    if (enemy.swordCount <= 0) {
      this._killEnemy(attacker, enemy, enemyId);
    } else {
      enemy.swordRange = enemy.isBoss ? Math.min(96, Math.round(64 + enemy.swordCount * 0.75)) : Math.min(82, Math.round(46 + enemy.swordCount * 0.65));
      enemy.scale = Math.max(1, (enemy.isBoss ? 1.45 : 1) + Math.max(0, enemy.swordCount - 1) * 0.02);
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
    const confirmFx = {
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
    };
    this.fxBuffer.push(confirmFx);
    return { ...streak, combo, isFirstBlood };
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
    this.state.players.forEach((other) => {
      if (other.id !== p.id) this._uncrownPlayer(other);
    });
    this.state.enemies.forEach((en) => {
      this._uncrownEnemy(en);
    });
    const cleanName = (p.name || 'Warrior').replace(/^King\s+/i, '');
    p.isKing = true;
    p.name = `King ${cleanName}`;
  }

  _crownEnemy(e) {
    if (!e || (e.hp ?? e.swordCount ?? 0) <= 0) return;
    this.state.players.forEach((other) => this._uncrownPlayer(other));
    this.state.enemies.forEach((en) => {
      if (en.id !== e.id) this._uncrownEnemy(en);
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

    this.state.players.forEach((p) => {
      if (!p.alive) return;
      const entry = { kind: 'player', id: p.id, ref: p, lvl: Math.max(1, p.level || 1), swords: p.swordCount || 0, score: p.score || 0 };
      if (p.isKing) {
        if (!currentKing) currentKing = entry;
        else this._uncrownPlayer(p);
      }
      if (isBetter(entry, best)) best = entry;
    });

    this.state.enemies.forEach((e) => {
      if ((e.hp ?? e.swordCount ?? 0) <= 0) return;
      const entry = { kind: 'enemy', id: e.id, ref: e, lvl: Math.max(1, e.swordCount || 1), swords: e.swordCount || 0, score: e.isBoss ? 1000 : 0 };
      if (e.isKing) {
        if (!currentKing) currentKing = entry;
        else this._uncrownEnemy(e);
      }
      if (isBetter(entry, best)) best = entry;
    });

    if (currentKing) {
      this.nextKingTime = Math.max(this.nextKingTime, this.state.matchTime + 6);
      if (best && (best.kind !== currentKing.kind || best.id !== currentKing.id) && best.lvl > currentKing.lvl && this.state.matchTime >= this.regicideUntil) {
        if (best.kind === 'player') this._crownPlayer(best.ref);
        else this._crownEnemy(best.ref);
        this.fxBuffer.push({ t: 'boss_spawn', name: best.ref.name });
      }
      return;
    }

    if (this.state.matchTime < this.nextKingTime || !best) return;
    if (best.kind === 'player') this._crownPlayer(best.ref);
    else this._crownEnemy(best.ref);
    this.fxBuffer.push({ t: 'boss_spawn', name: best.ref.name });
    this.nextKingTime = this.state.matchTime + 8;
  }

  _killEnemy(attacker, enemy, enemyId) {
    if (!this.state.enemies.has(enemyId)) return;
    const remainingSwords = Math.max(1, enemy.swordCount || 1);
    this.state.enemies.delete(enemyId);
    this.enemyMeta.delete(enemyId);
    const wasKing = Boolean(enemy.isKing);
    const enemyDisplayName = enemy.name || 'Arena Guard';
    const attackerIsPlayer = Boolean(attacker && this.state.players.has(attacker.id));
    const rewardScore = wasKing ? 500 : enemy.isBoss ? 500 : 40 + remainingSwords * 10;
    const rewardCoins = wasKing ? 45 : enemy.isBoss ? 40 : 4;
    if (attackerIsPlayer) {
      attacker.kills += 1;
      attacker.score += rewardScore;
      attacker.coins += rewardCoins;
    }
    this.fxBuffer.push({ t: 'clash', x: enemy.x, y: enemy.y, win: 1 });

    // Scatter defeated enemy's remaining swords across the arena
    this._scatterSwords(enemy.x, enemy.y, Math.min(6, remainingSwords), 55, 155, enemy.swordSkin || 'iron_broadsword');

    if (enemy.isBoss) {
      if (attackerIsPlayer) attacker.bossKills += 1;
      this.state.bossAlert = '';
      this.fxBuffer.push({ t: 'boss_die', x: enemy.x, y: enemy.y, killer: attacker?.name || 'Rival' });
      for (let i = 0; i < 6; i++) {
        this._spawnOrb('coin_large', enemy.x + (Math.random() - 0.5) * 90, enemy.y + (Math.random() - 0.5) * 90, 25);
      }
    } else {
      this._spawnOrb('coin', enemy.x + (Math.random() - 0.5) * 30, enemy.y + (Math.random() - 0.5) * 30, 10);
    }

    if (attackerIsPlayer) {
      const attackerMeta = this.playerMeta.get(attacker.id);
      if (attacker.alive && attackerMeta) {
        attacker.nitro = Math.min(100, (attacker.nitro || 0) + 38);
        attackerMeta.nitroCooldown = 0;
        if (attacker.swordCount < 30) {
          attacker.swordCount += 1;
          attacker.hp = attacker.swordCount;
          attacker.maxHp = Math.max(1, attacker.swordCount);
          attackerMeta.weapons.orbit = attacker.swordCount;
          attacker.weaponsCsv = Object.entries(attackerMeta.weapons).map(([k, v]) => `${k}:${v}`).join(',');
          this._recalcPlayerScale(attacker);
        }
        const killXp = wasKing
          ? Math.max(150, remainingSwords * 20)
          : enemy.isBoss
          ? 140 + remainingSwords * 10
          : Math.max(30, 22 + remainingSwords * 8);
        this._grantXp(attacker, attackerMeta, killXp);
      }
      if (wasKing && attacker.alive) {
        this._crownPlayer(attacker);
        this.regicideUntil = this.state.matchTime + 4.0;
        this.fxBuffer.push({ t: 'boss_spawn', name: attacker.name });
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

      this.fxBuffer.push({
        t: 'kill_feed',
        killerId: attacker.id,
        killer: attacker.name || 'Blade Rival',
        victim: enemyDisplayName,
        isBoss: Boolean(enemy.isBoss),
        isKing: wasKing,
        badge: streak?.combo >= 2 || streak?.isFirstBlood || enemy.isBoss || wasKing ? streak?.title : '',
        msg: '',
      });
    } else {
      if (attacker && this.state.enemies.has(attacker.id)) {
        this._collectEnemySword(attacker);
        if (wasKing) {
          this._crownEnemy(attacker);
          this.regicideUntil = this.state.matchTime + 4.0;
          this.fxBuffer.push({ t: 'boss_spawn', name: attacker.name });
        }
      }
      this.fxBuffer.push({
        t: 'kill_feed',
        killerId: attacker?.id || '',
        killer: attacker?.name || 'Arena Guard',
        victim: enemyDisplayName,
        isBoss: Boolean(enemy.isBoss),
        isKing: wasKing,
        badge: '',
        msg: '',
      });
    }
  }

  _damagePlayer(attacker, attackerMeta, victim, dropCountInput, hitX, hitY) {
    if (!victim.alive || victim.invulnTimer > 0) return;

    victim.invulnTimer = 0.14;
    const victimMeta = this.playerMeta.get(victim.id);
    if ((victim.shieldTimer || 0) > 0 || (victim.shieldCount || 0) > 0) {
      victim.invulnTimer = 0.16;
      if (this.fxBuffer.length < 36) {
        this.fxBuffer.push({ t: 'sword_clash', x: Math.round(hitX), y: Math.round(hitY) });
      }
      if (attacker) {
        const dx = victim.x - attacker.x;
        const dy = victim.y - attacker.y;
        const d = Math.hypot(dx, dy) || 1;
        victim.x = clamp(victim.x + (dx / d) * 12, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
        victim.y = clamp(victim.y + (dy / d) * 12, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
      }
      return;
    }
    const attackerHasShield = Boolean(attacker && ((attacker.shieldTimer || 0) > 0 || (attacker.shieldCount || 0) > 0));
    const victimWeakened = (victimMeta?.stayTime || 0) >= 4.5;
    const gearBonus = attacker && attackerMeta ? (Math.random() < (attackerMeta.critChance || 0.1) ? 1 : 0) : 0;
    const drop = Math.min(victim.swordCount, Math.max(1, Math.min(attackerHasShield ? 30 : 18, Math.round(dropCountInput || 1) + (victimWeakened ? 1 : 0) + gearBonus)));
    victim.swordCount = Math.max(0, victim.swordCount - drop);
    victim.hp = victim.swordCount;
    victim.maxHp = Math.max(1, victim.swordCount);

    if (victimMeta) {
      victimMeta.weapons.orbit = victim.swordCount;
      victim.weaponsCsv = Object.entries(victimMeta.weapons)
        .map(([k, v]) => `${k}:${v}`)
        .join(',');
    }
    this._recalcPlayerScale(victim);

    if (drop > 0) {
      this._scatterSwords(victim.x, victim.y, drop, 120 * victim.scale, 210 * victim.scale, victim.skinId || 'default');
    }

    if (this.fxBuffer.length < 36) {
      this.fxBuffer.push({ t: 'dmg', x: hitX, y: hitY, v: `-${drop}⚔`, c: attackerHasShield ? 1 : 2 });
    }

    // Knockback away from attacker
    if (attacker) {
      const dx = victim.x - attacker.x;
      const dy = victim.y - attacker.y;
      const d = Math.hypot(dx, dy) || 1;
      const pushDist = attackerHasShield ? 9 : attacker.swordCount > victim.swordCount ? 14 : 20;
      victim.x = clamp(victim.x + (dx / d) * pushDist, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
      victim.y = clamp(victim.y + (dy / d) * pushDist, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
    }

    // Only die when player has zero swords remaining!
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
      victim.respawnTimer = victim.isBot ? Number((2 + Math.random() * 3).toFixed(2)) : 2.0;
      let streak = null;
      if (attacker && attacker.id !== victim.id) {
        const rewardScore = wasKing ? 500 : 250;
        const rewardCoins = wasKing ? 45 : 20;
        attacker.pvpKills += 1;
        attacker.kills += 1;
        attacker.score += rewardScore;
        attacker.coins += rewardCoins;
        if (attacker.alive && attackerMeta) {
          attacker.nitro = Math.min(100, (attacker.nitro || 0) + 45);
          attackerMeta.nitroCooldown = 0;
          if (attacker.swordCount < 30) {
            attacker.swordCount += 1;
            attacker.hp = attacker.swordCount;
            attacker.maxHp = Math.max(1, attacker.swordCount);
            attackerMeta.weapons.orbit = attacker.swordCount;
            attacker.weaponsCsv = Object.entries(attackerMeta.weapons).map(([k, v]) => `${k}:${v}`).join(',');
            this._recalcPlayerScale(attacker);
          }
          const killXp = wasKing ? Math.max(150, (victim.level || 1) * 25) : Math.max(48, 38 + (victim.level || 1) * 14);
          this._grantXp(attacker, attackerMeta, killXp);
        }
        if (wasKing && attacker.alive) {
          this._crownPlayer(attacker);
          this.regicideUntil = this.state.matchTime + 4.0;
          this.fxBuffer.push({ t: 'boss_spawn', name: attacker.name });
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
        this.nextKingTime = Math.min(this.nextKingTime, this.state.matchTime + 6);
      }

      for (let i = 0; i < 4; i++) {
        this._spawnOrb(i < 2 ? 'coin_large' : 'coin', victim.x + (Math.random() - 0.5) * 60, victim.y + (Math.random() - 0.5) * 60, i < 2 ? 15 : 6);
      }

      const killerMsg = attackerMeta?.deathMessage || DEFAULT_DEATH_MESSAGE;
      const publicMsg = attackerMeta?.publicKillAnnounce ? killerMsg : '';

      this.fxBuffer.push({
        t: 'kill_feed',
        killerId: attacker?.id || '',
        killer: attacker?.name || 'Blade Rival',
        victim: victimDisplayName,
        isPvp: true,
        isKing: wasKing,
        badge: streak?.combo >= 2 || streak?.isFirstBlood || wasKing ? streak?.title : '',
        msg: publicMsg,
      });

      this.fxBuffer.push({
        t: 'player_death',
        x: victim.x,
        y: victim.y,
        isLocal: false,
        victimId: victim.id,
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
          canRespawn: Math.max(0, MATCH_DURATION_SECONDS - this.state.matchTime) > FINAL_SHOWDOWN_REMAINING_SECONDS,
        });
      }
      if (victim.isBot) this._syncRoomMetadata();
    }
  }

  _eliminateOutsideZone(victim, victimMeta) {
    if (!victim || !victim.alive) return;
    const lost = Math.max(0, victim.swordCount || 0);
    victim.shieldCount = 0;
    victim.shieldTimer = 0;
    victim.swordCount = 0;
    victim.hp = 0;
    victim.maxHp = 1;
    victim.alive = false;
    const wasKing = Boolean(victim.isKing);
    const victimDisplayName = victim.name || 'Warrior';
    this._uncrownPlayer(victim);
    if (victimMeta) {
      victimMeta.weapons.orbit = 0;
      victim.weaponsCsv = Object.entries(victimMeta.weapons).map(([k, v]) => `${k}:${v}`).join(',');
      victimMeta.comboCount = 0;
      victimMeta.comboTimer = 0;
    }
    this._recalcPlayerScale(victim);
    if (lost > 0) {
      this._scatterSwords(victim.x, victim.y, lost, 95 * victim.scale, 185 * victim.scale, victim.skinId || 'default');
    }
    if (this.fxBuffer.length < 36) {
      this.fxBuffer.push({ t: 'dmg', x: victim.x, y: victim.y - 16, v: lost > 0 ? `-${lost}⚔ ZONE` : 'OUTSIDE ZONE', c: 2 });
    }
    this.fxBuffer.push({
      t: 'kill_feed',
      killerId: 'safe_zone',
      killer: 'Safe Zone',
      victim: victimDisplayName,
      isPvp: false,
      isKing: wasKing,
      badge: 'ZONE',
      msg: '',
    });
    this.fxBuffer.push({
      t: 'player_death',
      x: victim.x,
      y: victim.y,
      isLocal: false,
      victimId: victim.id,
    });
    if (wasKing) {
      this.nextKingTime = Math.min(this.nextKingTime, this.state.matchTime + 6);
    }
    victim.respawnTimer = victim.isBot ? Number((2 + Math.random() * 3).toFixed(2)) : 2.0;
    const victimClient = this.clients.find((c) => c.sessionId === victim.id);
    if (victimClient) {
      victimClient.send('player_killed', {
        killerId: 'safe_zone',
        killerName: 'Safe Zone',
        killerCharacterId: victim.characterId || 'crimson_knight',
        killerSkinId: victim.skinId || 'molten_edge',
        deathMessage: 'Lost all swords outside the Safe Zone!',
        survivalTime: Math.floor(this.state.matchTime),
        kills: victim.kills,
        bossKills: victim.bossKills,
        pvpKills: victim.pvpKills,
        score: victim.score,
        coins: victim.coins,
        canRespawn: Math.max(0, MATCH_DURATION_SECONDS - this.state.matchTime) > FINAL_SHOWDOWN_REMAINING_SECONDS,
      });
    }
    if (victim.isBot) this._syncRoomMetadata();
  }

  _respawnPlayer(player, meta) {
    const loadout = computeLoadoutBonuses(player.characterId, player.skinId, player.isBot ? {} : meta?.shopUpgrades);
    player.alive = true;
    player.invulnTimer = 2.0;
    player.respawnTimer = 0;
    meta.pendingRespawn = false;
    player.nitro = 100;
    player.boosting = false;
    player.outsideZoneTimer = 0;
    player.vx = 0;
    player.vy = 0;
    player.shieldCount = 0;
    player.shieldTimer = 0;
    player.speedBoostTimer = 0;
    meta.boost = false;
    meta.nitroCooldown = 0;
    player.swordCount = Math.max(loadout.startingSwords, 2);
    player.hp = player.swordCount;
    player.maxHp = Math.max(1, player.swordCount);
    player.swordRange = 46;
    meta.weapons.orbit = player.swordCount;
    player.weaponsCsv = Object.entries(meta.weapons)
      .map(([k, v]) => `${k}:${v}`)
      .join(',');
    this._recalcPlayerScale(player);
    const spawnPt = this._findSafeSpawnPoint(player.id);
    player.x = spawnPt.x;
    player.y = spawnPt.y;
    meta.anchorX = spawnPt.x;
    meta.anchorY = spawnPt.y;
    meta.stayTime = 0;
    meta.drainTimer = 0;
    if (player.isBot) this._syncRoomMetadata();
  }

  _getActiveFightZones() {
    const fights = [];
    const players = [];
    this.state.players.forEach((p) => {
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
    this.state.enemies.forEach((e) => {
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
    this.state.players.forEach((p, id) => {
      if (id !== excludeId && p.alive) others.push(p);
    });
    const enemies = [];
    this.state.enemies.forEach((e) => {
      if (e.hp > 0) enemies.push(e);
    });
    const fights = this._getActiveFightZones();

    const maxR = Math.min(ARENA_RADIUS - 380, Math.max(240, (this.state.safeRadius || ARENA_RADIUS) * 0.84));
    let bestPt = null;
    let bestScore = -Infinity;

    for (let i = 0; i < 72; i++) {
      const ang = Math.random() * Math.PI * 2;
      const dist = Math.min(280, maxR * 0.4) + Math.sqrt(Math.random()) * Math.max(40, maxR - Math.min(280, maxR * 0.4));
      const cx = Math.cos(ang) * dist;
      const cy = Math.sin(ang) * dist;

      let minPlayerDist = others.length > 0 ? Infinity : 3000;
      for (let j = 0; j < others.length; j++) {
        const d = Math.hypot(cx - others[j].x, cy - others[j].y);
        if (d < minPlayerDist) minPlayerDist = d;
      }

      let minEnemyDist = enemies.length > 0 ? Infinity : 2000;
      for (let j = 0; j < enemies.length; j++) {
        const d = Math.hypot(cx - enemies[j].x, cy - enemies[j].y);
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
    this.state.players.forEach((p) => {
      if (p.alive) alivePlayers.push(p);
    });
    const enemies = [];
    this.state.enemies.forEach((e) => {
      if (e.hp > 0) enemies.push(e);
    });
    const fights = this._getActiveFightZones();

    const activeSafeR = Math.max(240, this.state.safeRadius || ARENA_RADIUS);
    const safeR = Math.max(190, Math.min(ARENA_RADIUS - 220, activeSafeR - 120));
    let bestPt = null;
    let bestScore = -Infinity;

    for (let i = 0; i < 64; i++) {
      let cx;
      let cy;
      if (i < 24 && anchor) {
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

      let minEnemyDist = enemies.length > 0 ? Infinity : 800;
      for (let j = 0; j < enemies.length; j++) {
        const d = Math.hypot(cx - enemies[j].x, cy - enemies[j].y);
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

  _grantXp(player, meta, amount) {
    player.xp += amount;
    player.score += amount;
    while (player.xp >= player.xpToNext) {
      player.xp -= player.xpToNext;
      player.level += 1;
      player.xpToNext = Math.round(player.xpToNext * 1.28 + 18);

      // Automatically grant +1 Blade & power surge on level up (player size scales with level)
      this._collectSword(player, meta);
      this._recalcPlayerScale(player);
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
      if (choice.stat === 'range') player.swordRange = Math.min(Math.round(96 + Math.max(0, (player.scale || 1) - 1) * 36), Math.round(player.swordRange * 1.04));
      if (choice.stat === 'speed') meta.speed = Math.min(480, Math.round(meta.speed * 1.12));
    }

    player.weaponsCsv = Object.entries(meta.weapons)
      .map(([k, v]) => `${k}:${v}`)
      .join(',');
  }

  _recalcPlayerScale(player) {
    const meta = this.playerMeta.get(player.id);
    const rangeBonus = meta?.swordRangeBonus || 0;
    const lvl = Math.max(1, player.level || 1);
    const growthTier = Math.floor(lvl / 5);
    player.scale = Math.min(2.2, Number((1 + growthTier * 0.16).toFixed(3)));
    const minOrbit = Math.round(30 * player.scale + 16);
    const maxRange = Math.round(96 + rangeBonus + Math.max(0, player.scale - 1) * 36);
    player.swordRange = Math.min(maxRange, Math.max(minOrbit, Math.round(46 + rangeBonus + (player.swordCount || 2) * 0.65 + growthTier * 5)));
  }

  _spawnOrb(kind, x, y, value, ttl = 0) {
    if (this.state.orbs.size >= 320 && kind !== 'sword') return;
    if (this.state.orbs.size >= 520) return;
    const activeSafeR = Math.max(200, this.state.safeRadius || ARENA_RADIUS);
    const maxAllowedR = Math.max(110, Math.min(ARENA_RADIUS - 40, activeSafeR - 55));
    let ox = x;
    let oy = y;
    const d = Math.hypot(ox, oy);
    if (d > maxAllowedR) {
      const s = maxAllowedR / d;
      ox *= s;
      oy *= s;
    }
    const id = `o_${this.nextEntityId++}`;
    const orb = new OrbState();
    orb.id = id;
    orb.kind = kind;
    orb.x = ox;
    orb.y = oy;
    orb.value = value;
    this.state.orbs.set(id, orb);
    if (ttl > 0) this.orbTtls.set(id, ttl);
  }

  _scatterSwords(x, y, count, minDist = 65, maxDist = 145, skinId = null) {
    if (count <= 0) return;
    const activeSafeR = Math.max(200, this.state.safeRadius || ARENA_RADIUS);
    const maxScatterR = Math.max(100, Math.min(ARENA_RADIUS - 45, activeSafeR - 60));
    const baseAng = Math.random() * Math.PI * 2;
    const pts = [];
    for (let i = 0; i < count; i++) {
      const ang = baseAng + (i / Math.max(1, count)) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
      const dist = minDist + Math.random() * (maxDist - minDist);
      let tx = x + Math.cos(ang) * dist;
      let ty = y + Math.sin(ang) * dist;
      const td = Math.hypot(tx, ty);
      if (td > maxScatterR) {
        const s = maxScatterR / td;
        tx *= s;
        ty *= s;
      }
      this._spawnOrb('sword', tx, ty, 1, 12);
      pts.push({ x: Math.round(tx), y: Math.round(ty) });
    }
    if (pts.length > 0 && this.fxBuffer.length < 38) {
      this.fxBuffer.push({ t: 'scatter_swords', ox: Math.round(x), oy: Math.round(y), pts, skinId });
    }
  }

  _scatterPlayerSwords(player, meta, enemy, opts = {}) {
    const isStationaryHit = Boolean(opts.stationaryHit);
    const isMutualChip = Boolean(opts.mutualChip);
    if (!isStationaryHit && player.invulnTimer > 0) return;
    if (isStationaryHit && player.invulnTimer > 1.0) return;

    player.invulnTimer = isStationaryHit ? 0.18 : 0.16;

    if ((player.shieldTimer || 0) > 0 || (player.shieldCount || 0) > 0) {
      if (this.fxBuffer.length < 36) {
        this.fxBuffer.push({ t: 'sword_clash', x: Math.round(player.x), y: Math.round(player.y - 16) });
      }
      if (enemy) {
        const dx = player.x - enemy.x;
        const dy = player.y - enemy.y;
        const d = Math.hypot(dx, dy) || 1;
        enemy.x = clamp(enemy.x - (dx / d) * 16, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
        enemy.y = clamp(enemy.y - (dy / d) * 16, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
      }
      return;
    }

    const diff = Math.max(1, (enemy?.swordCount || player.swordCount) - player.swordCount + 1);
    const weakPenalty = (meta?.stayTime || 0) >= 4.5 ? 1 : 0;
    const maxDrop = isMutualChip ? 1 : isStationaryHit ? 1 + weakPenalty : Math.min(3, (diff >= 10 ? 2 : 1) + weakPenalty);
    const dropCount = Math.min(player.swordCount, maxDrop);

    if (dropCount > 0) {
      player.swordCount = Math.max(0, player.swordCount - dropCount);
      player.hp = player.swordCount;
      player.maxHp = Math.max(1, player.swordCount);
      this._recalcPlayerScale(player);
      meta.weapons.orbit = player.swordCount;
      player.weaponsCsv = Object.entries(meta.weapons)
        .map(([k, v]) => `${k}:${v}`)
        .join(',');
      this._scatterSwords(player.x, player.y, dropCount, 125 * player.scale, 205 * player.scale, player.skinId || 'default');
      if (this.fxBuffer.length < 36) {
        this.fxBuffer.push({ t: 'dmg', x: player.x, y: player.y - 14, v: `-${dropCount}⚔`, c: 2 });
      }
    }

    if (enemy && !isMutualChip) {
      const dx = player.x - enemy.x;
      const dy = player.y - enemy.y;
      const d = Math.hypot(dx, dy) || 1;
      if (!isStationaryHit) {
        player.x = clamp(player.x + (dx / d) * 18, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
        player.y = clamp(player.y + (dy / d) * 18, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
        enemy.x = clamp(enemy.x - (dx / d) * 20, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
        enemy.y = clamp(enemy.y - (dy / d) * 20, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
      } else {
        enemy.x = clamp(enemy.x - (dx / d) * 10, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
        enemy.y = clamp(enemy.y - (dy / d) * 10, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
      }
    }
    if (!isMutualChip) {
      this.fxBuffer.push({ t: 'clash', x: player.x, y: player.y, win: 0 });
    }

    if (player.swordCount <= 0) {
      this._triggerClashDeath(player, enemy || { id: 'monster', kind: 'crimson_knight', swordCount: 1, isBoss: false });
    }
  }

  _collectSword(player, meta) {
    if (player.swordCount < 30) {
      player.swordCount += 1;
      player.hp = player.swordCount;
      player.maxHp = Math.max(1, player.swordCount);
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
      enemy.swordRange = enemy.isBoss ? Math.min(96, Math.round(64 + enemy.swordCount * 0.75)) : Math.min(82, Math.round(46 + enemy.swordCount * 0.65));
      enemy.scale = Math.min(1.5, (enemy.isBoss ? 1.45 : 1) + (enemy.swordCount - 1) * 0.02);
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

  _stepSpawning(dt, alivePlayers, highestLevel, swordOrbsCount, shieldOrbsCount = 0, potionOrbsCount = 0) {
    if (alivePlayers.length === 0) return;

    const threatLevel = Math.max(1, highestLevel);

    // Keep plenty of collectible swords, defence shields, and speed potions scattered around the arena
    this.swordSpawnTimer -= dt;
    if (this.swordSpawnTimer <= 0) {
      this.swordSpawnTimer = 0.75;
      const activeSafeR = Math.max(220, this.state.safeRadius || ARENA_RADIUS);
      const swordOuterR = Math.max(160, Math.min(ARENA_RADIUS - 120, activeSafeR - 95));
      const buffOuterR = Math.max(150, Math.min(ARENA_RADIUS - 180, activeSafeR - 135));
      const minRingR = Math.min(140, swordOuterR * 0.25);

      if (swordOrbsCount < 165) {
        const toSpawn = Math.min(10, 165 - swordOrbsCount);
        for (let i = 0; i < toSpawn; i++) {
          const ang = Math.random() * Math.PI * 2;
          const r = minRingR + Math.sqrt(Math.random()) * Math.max(40, swordOuterR - minRingR);
          this._spawnOrb('sword', Math.cos(ang) * r, Math.sin(ang) * r, 1);
        }
      }
      if (shieldOrbsCount < 12) {
        const toSpawnShield = Math.min(2, 12 - shieldOrbsCount);
        for (let i = 0; i < toSpawnShield; i++) {
          const ang = Math.random() * Math.PI * 2;
          const r = minRingR + Math.sqrt(Math.random()) * Math.max(40, buffOuterR - minRingR);
          this._spawnOrb('shield', Math.cos(ang) * r, Math.sin(ang) * r, 1);
        }
      }
      if (potionOrbsCount < 12) {
        const toSpawnPot = Math.min(2, 12 - potionOrbsCount);
        for (let i = 0; i < toSpawnPot; i++) {
          const ang = Math.random() * Math.PI * 2;
          const r = minRingR + Math.sqrt(Math.random()) * Math.max(40, buffOuterR - minRingR);
          this._spawnOrb('speed_potion', Math.cos(ang) * r, Math.sin(ang) * r, 1);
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
        const pt = this._findQuietEnemySpawnPoint(anchor, 1150, 2250);
        const charSkin = CHARACTERS[Math.floor(Math.random() * CHARACTERS.length)].id;
        this._spawnEnemy(charSkin, pt.x, pt.y, false, threatLevel);
      }
    }

    if (threatLevel >= 3 || this.state.mode === 'boss_rush') {
      this.bossSpawnTimer -= dt;
      if (this.bossSpawnTimer <= 0) {
        this.bossSpawnTimer = Math.max(18, (this.state.mode === 'boss_rush' ? 20 : 44) - threatLevel * 1.2);
        const bossSkins = ['void_warlord', 'frost_warden', 'pyro_templar'];
        const bKind = bossSkins[this.bossRushIndex++ % bossSkins.length];
        const anchor = alivePlayers[0];
        const pt = this._findQuietEnemySpawnPoint(anchor, 1250, 2350);
        this._spawnEnemy(bKind, pt.x, pt.y, true, threatLevel);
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
    const speedMult = 1 + Math.min(0.42, (threatLevel - 1) * 0.035);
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
    e.swordRange = isBoss ? Math.min(96, Math.round(64 + initialSwords * 0.75)) : Math.min(82, Math.round(46 + initialSwords * 0.65));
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
    const baseSpeed = isBoss ? 158 : 185;
    const patrolMaxR = Math.max(180, Math.min(ARENA_RADIUS - 200, (this.state.safeRadius || ARENA_RADIUS) - 180));
    this.enemyMeta.set(id, {
      speed: Math.round(baseSpeed * speedMult),
      vx: 0,
      vy: 0,
      damage: isBoss ? Math.round(22 * waveScale) : Math.round(12 * waveScale),
      burnTimer: 0,
      burnTick: 0,
      burnOwnerId: null,
      attackCooldown: 0,
      bossAbilityTimer: 4.5,
      targetSwordCount: Math.max(initialSwords + 1, Math.min(14, threatLevel + 1)),
      orbitAngle: Math.random() * Math.PI * 2,
      anchorX: x,
      anchorY: y,
      stayTime: 0,
      drainTimer: 0,
      patrolX: clamp(x + (Math.random() - 0.5) * 900, -patrolMaxR, patrolMaxR),
      patrolY: clamp(y + (Math.random() - 0.5) * 900, -patrolMaxR, patrolMaxR),
      hitCooldowns: new Map(),
    });
  }

  _stepEnemies(dt, alivePlayers, swordOrbs) {
    this.state.enemies.forEach((enemy, id) => {
      const eMeta = this.enemyMeta.get(id);
      if (!eMeta) return;
      if (eMeta.hitCooldowns) {
        eMeta.hitCooldowns.forEach((cd, key) => {
          if (cd - dt <= 0) eMeta.hitCooldowns.delete(key);
          else eMeta.hitCooldowns.set(key, cd - dt);
        });
      }

      if (eMeta.attackCooldown > 0) eMeta.attackCooldown -= dt;
      const enemyWeakened = (eMeta.stayTime || 0) >= 4.5;
      eMeta.orbitAngle = (eMeta.orbitAngle + enemy.swordOrbitSpeed * (enemyWeakened ? 0.35 : 1) * dt) % (Math.PI * 2);

      // Fire effect
      if (eMeta.burnTimer > 0) {
        eMeta.burnTimer -= dt;
        if (eMeta.burnTimer <= 0) enemy.burning = false;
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

      // Evaluate ALL arena fighters equally (alive players + other enemies)
      let nearestThreat = null;
      let bestThreatDSq = 540 * 540;
      let nearestPrey = null;
      let bestPreyDSq = Infinity;
      const detectRangeSq = 1050 * 1050;
      const eSwords = enemy.swordCount || 1;

      const evaluateFighter = (other, stayTime, canTarget) => {
        if (!canTarget) return;
        const dx = other.x - ex;
        const dy = other.y - ey;
        const dSq = dx * dx + dy * dy;
        const oSwords = other.swordCount || 1;
        const isWeak = stayTime >= 4.5;

        if (!isWeak && (oSwords > eSwords || (eSwords <= 2 && oSwords >= eSwords + 1))) {
          const dangerR = oSwords >= eSwords + 4 ? 540 : 450;
          if (dSq <= dangerR * dangerR && dSq < bestThreatDSq) {
            bestThreatDSq = dSq;
            nearestThreat = other;
          }
          return;
        }

        const canHunt = eSwords > oSwords || isWeak || (eSwords >= 2 && eSwords === oSwords && dSq < 380 * 380);
        if (!canHunt) return;
        const effDSq = isWeak ? dSq * 0.45 : dSq;
        if ((dSq <= detectRangeSq || (isWeak && dSq <= 1450 * 1450)) && effDSq < bestPreyDSq) {
          bestPreyDSq = effDSq;
          nearestPrey = other;
        }
      };

      for (let i = 0; i < alivePlayers.length; i++) {
        const p = alivePlayers[i];
        const pStay = this.playerMeta.get(p.id)?.stayTime || 0;
        evaluateFighter(p, pStay, Boolean(p.alive && p.invulnTimer <= 0.35));
      }

      this.state.enemies.forEach((other, otherId) => {
        if (otherId === id) return;
        const oStay = this.enemyMeta.get(otherId)?.stayTime || 0;
        evaluateFighter(other, oStay, true);
      });

      const activeSafeLimit = Math.max(180, Math.min(ARENA_RADIUS - 160, (this.state.safeRadius || ARENA_RADIUS) - 140));
      const shouldEscape = Boolean(nearestThreat);
      const closeDuel = Boolean(!shouldEscape && nearestPrey && bestPreyDSq < 250 * 250 && (eSwords >= 2 || eSwords >= (nearestPrey.swordCount || 1)));
      const shouldSeekSword =
        !shouldEscape &&
        !closeDuel &&
        nearSword &&
        (!nearestPrey || eSwords < eMeta.targetSwordCount || (eSwords <= (nearestPrey.swordCount || 1) && bestSwordDSq < bestPreyDSq * 0.81));

      let moveTarget = null;
      if (shouldEscape) {
        const td = Math.sqrt(bestThreatDSq) || 1;
        const awayX = (ex - nearestThreat.x) / td;
        const awayY = (ey - nearestThreat.y) / td;
        let escX = awayX;
        let escY = awayY;
        if (nearSword) {
          const ox = nearSword.x - ex;
          const oy = nearSword.y - ey;
          const od = Math.hypot(ox, oy) || 1;
          if ((ox / od) * awayX + (oy / od) * awayY > 0.15) {
            escX = awayX * 0.72 + (ox / od) * 0.28;
            escY = awayY * 0.72 + (oy / od) * 0.28;
          }
        }
        let escTx = ex + escX * 320;
        let escTy = ey + escY * 320;
        const escLen = Math.hypot(escTx, escTy);
        if (escLen > activeSafeLimit) {
          const s = activeSafeLimit / escLen;
          escTx *= s;
          escTy *= s;
        }
        moveTarget = { x: escTx, y: escTy };
      } else {
        moveTarget = shouldSeekSword ? nearSword : nearestPrey;
      }

      if (!moveTarget) {
        const pdx = (eMeta.patrolX ?? ex) - ex;
        const pdy = (eMeta.patrolY ?? ey) - ey;
        const patrolOut = Math.hypot(eMeta.patrolX ?? ex, eMeta.patrolY ?? ey) > activeSafeLimit;
        if (pdx * pdx + pdy * pdy < 160 * 160 || eMeta.patrolX == null || patrolOut) {
          const ang = Math.random() * Math.PI * 2;
          const maxDist = Math.max(150, activeSafeLimit - 40);
          const minDist = Math.min(350, maxDist * 0.35);
          const dist = minDist + Math.random() * Math.max(40, maxDist - minDist);
          eMeta.patrolX = Math.cos(ang) * dist;
          eMeta.patrolY = Math.sin(ang) * dist;
        }
        moveTarget = { x: eMeta.patrolX, y: eMeta.patrolY };
      }

      if (moveTarget) {
        const dx = moveTarget.x - ex;
        const dy = moveTarget.y - ey;
        const d = Math.sqrt(dx * dx + dy * dy) || 1;
        const eExtraBlades = Math.max(0, (enemy.swordCount || 1) - 1);
        const eSizeSlow = Math.max(0.68, 1 / (1 + eExtraBlades * 0.025 + Math.max(0, (enemy.scale || 1) - 1) * 0.16));
        let moveX = dx / d;
        let moveY = dy / d;
        if (!shouldEscape && !shouldSeekSword && nearestPrey && d < 185 && enemy.swordCount > 0) {
          const strafePhase = this.state.matchTime * 2.2 + (id.charCodeAt(id.length - 1) || 1);
          const strafeAmt = 0.36 * Math.sin(strafePhase);
          const perpX = -moveY * strafeAmt;
          const perpY = moveX * strafeAmt;
          const len = Math.hypot(moveX + perpX, moveY + perpY) || 1;
          moveX = (moveX + perpX) / len;
          moveY = (moveY + perpY) / len;
        }
        const targetSpeed = eMeta.speed * eSizeSlow;
        const targetVx = moveX * targetSpeed;
        const targetVy = moveY * targetSpeed;
        const eAccel = 1 - Math.exp(-8.5 * dt);
        eMeta.vx = (eMeta.vx || 0) + (targetVx - (eMeta.vx || 0)) * eAccel;
        eMeta.vy = (eMeta.vy || 0) + (targetVy - (eMeta.vy || 0)) * eAccel;
        enemy.x += eMeta.vx * dt;
        enemy.y += eMeta.vy * dt;
      }

      // Clamp inside arena
      const distSqCenter = enemy.x * enemy.x + enemy.y * enemy.y;
      const maxR = ARENA_RADIUS - 32;
      if (distSqCenter > maxR * maxR) {
        const r = maxR / Math.sqrt(distSqCenter);
        enemy.x *= r;
        enemy.y *= r;
      }

      // Anti-camping tracker for enemies (no sword drain)
      const enemyMovedDist = Math.hypot(enemy.x - (eMeta.anchorX ?? enemy.x), enemy.y - (eMeta.anchorY ?? enemy.y));
      if (enemyMovedDist < 48) {
        eMeta.stayTime = (eMeta.stayTime || 0) + dt;
      } else {
        eMeta.anchorX = enemy.x;
        eMeta.anchorY = enemy.y;
        eMeta.stayTime = 0;
        eMeta.drainTimer = 0;
      }

      // Direct Player <-> Enemy Collision & solid ring separation
      const eg = this._getEnemySwordGeom(enemy);
      const eOuter = eg.count > 0 ? eg.tipReach : enemy.radius;
      for (let i = 0; i < alivePlayers.length; i++) {
        const p = alivePlayers[i];
        if (!p.alive || !this.state.enemies.has(id)) continue;
        const pg = this._getPlayerSwordGeom(p);
        const pOuter = pg.count > 0 ? pg.tipReach : 26 * pg.pScale;
        const dx = p.x - enemy.x;
        const dy = p.y - enemy.y;
        const dist = Math.hypot(dx, dy) || 0.001;
        const minDensity = Math.min(1, Math.min(pg.count, eg.count) / 5);
        const ringKeep = Math.max(38, (pOuter + eOuter) * (pg.count > 0 && eg.count > 0 ? 0.50 + 0.08 * minDensity : 0.64));
        if (dist < ringKeep) {
          const nx = dx / dist;
          const ny = dy / dist;
          const push = Math.min((ringKeep - dist) * 0.34, 8);
          enemy.x = clamp(enemy.x - nx * push, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
          enemy.y = clamp(enemy.y - ny * push, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
        }

        const collisionDist = enemy.radius * 0.85 + 18 * p.scale;
        if (dist < collisionDist) {
          const pMeta = this.playerMeta.get(p.id);
          if (!pMeta) continue;
          if (!pMeta.isMoving) {
            if (eMeta.attackCooldown <= 0) {
              eMeta.attackCooldown = 0.48;
              this._scatterPlayerSwords(p, pMeta, enemy, { stationaryHit: true, rawDmg: eMeta.damage });
            }
          } else if (enemy.swordCount < p.swordCount && !pMeta.hitCooldowns.has(id)) {
            const mx = Math.round((p.x + enemy.x) * 0.5);
            const my = Math.round((p.y + enemy.y) * 0.5);
            if (this.fxBuffer.length < 36) {
              this.fxBuffer.push({ t: 'sword_clash', x: mx, y: my });
            }
            this._damageEnemy(p, pMeta, enemy, id, p.swordDamage, mx, my, (pMeta.weapons.fire || 0) > 0, true);
            pMeta.hitCooldowns.set(id, 0.18);
          } else if (enemy.swordCount >= p.swordCount) {
            this._scatterPlayerSwords(p, pMeta, enemy, { rawDmg: eMeta.damage });
          }
        }
      }
    });

    this._stepEnemyVsEnemyCombat();
  }

  _applyEnemySwordChip(loser, loserId, winner, dropAmount, hx, hy) {
    const drop = Math.min(loser.swordCount, Math.max(1, dropAmount));
    loser.swordCount = Math.max(0, loser.swordCount - drop);
    loser.hp = loser.swordCount;
    if (this.fxBuffer.length < 36) {
      this.fxBuffer.push({ t: 'dmg', x: Math.round(hx), y: Math.round(hy), v: `-${drop}⚔`, c: 0 });
    }
    if (loser.swordCount <= 0) {
      this._killEnemy(winner, loser, loserId);
      return true;
    }
    loser.swordRange = loser.isBoss ? Math.min(96, Math.round(64 + loser.swordCount * 0.75)) : Math.min(82, Math.round(46 + loser.swordCount * 0.65));
    loser.scale = Math.min(1.5, (loser.isBoss ? 1.45 : 1) + Math.max(0, loser.swordCount - 1) * 0.02);
    this._scatterSwords(loser.x, loser.y, drop, 75, 145, loser.skinId || 'iron_broadsword');
    return false;
  }

  _resolveEnemyVsEnemyHit(eA, emA, eidA, eB, emB, eidB, mx, my, bodyBonusTarget = null) {
    emA.hitCooldowns?.set(eidB, 0.18);
    emB.hitCooldowns?.set(eidA, 0.18);
    if (this.fxBuffer.length < 36) {
      this.fxBuffer.push({ t: 'sword_clash', x: Math.round(mx), y: Math.round(my) });
    }

    const dx = eB.x - eA.x;
    const dy = eB.y - eA.y;
    const d = Math.hypot(dx, dy) || 1;
    const nx = dx / d;
    const ny = dy / d;

    if (eA.swordCount === eB.swordCount) {
      eA.x = clamp(eA.x - nx * 12, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
      eA.y = clamp(eA.y - ny * 12, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
      eB.x = clamp(eB.x + nx * 12, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
      eB.y = clamp(eB.y + ny * 12, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
      if (eA.swordCount > 1 && eB.swordCount > 1) {
        this._applyEnemySwordChip(eA, eidA, eB, 1, mx, my);
        if (this.state.enemies.has(eidB)) {
          this._applyEnemySwordChip(eB, eidB, eA, 1, mx, my);
        }
      } else {
        this._applyEnemySwordChip(eB, eidB, eA, 1, mx, my);
      }
      return;
    }

    const aWins = eA.swordCount > eB.swordCount;
    const winner = aWins ? eA : eB;
    const winnerId = aWins ? eidA : eidB;
    const loser = aWins ? eB : eA;
    const loserId = aWins ? eidB : eidA;
    const dir = aWins ? 1 : -1;

    winner.x = clamp(winner.x - nx * dir * 7, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
    winner.y = clamp(winner.y - ny * dir * 7, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
    loser.x = clamp(loser.x + nx * dir * 18, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
    loser.y = clamp(loser.y + ny * dir * 18, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);

    const loserMeta = aWins ? emB : emA;
    const gap = Math.max(1, winner.swordCount - loser.swordCount);
    const weakBonus = (loserMeta?.stayTime || 0) >= 4.5 ? 1 : 0;
    const bodyBonus = bodyBonusTarget === loserId ? 1 : 0;
    const rawDrop = Math.min(3, (gap >= 8 ? 2 : 1) + (bodyBonus || weakBonus ? 1 : 0));
    const loserDrop = Math.min(loser.swordCount, rawDrop);
    const loserSwordsBefore = loser.swordCount;

    this._applyEnemySwordChip(loser, loserId, winner, loserDrop, mx, my);
    if (gap < 8 && loserSwordsBefore >= 2 && winner.swordCount > 1 && this.state.enemies.has(winnerId)) {
      this._applyEnemySwordChip(winner, winnerId, loser, 1, mx, my);
    }
  }

  _stepEnemyVsEnemyCombat() {
    const entries = Array.from(this.state.enemies.entries());
    const n = entries.length;
    if (n < 2) return;

    for (let i = 0; i < n; i++) {
      const [eidA, eA] = entries[i];
      if (!this.state.enemies.has(eidA)) continue;
      const emA = this.enemyMeta.get(eidA);
      if (!emA) continue;

      const egA = this._getEnemySwordGeom(eA);
      const outerA = egA.count > 0 ? egA.tipReach : eA.radius;
      const stepA = egA.count > 0 ? (Math.PI * 2) / egA.count : 0;
      const angA0 = emA.orbitAngle || 0;
      const tipXA = new Array(egA.count);
      const tipYA = new Array(egA.count);
      const midXA = new Array(egA.count);
      const midYA = new Array(egA.count);
      for (let k = 0; k < egA.count; k++) {
        const ang = angA0 + k * stepA;
        const c = Math.cos(ang);
        const s = Math.sin(ang);
        tipXA[k] = eA.x + c * egA.tipReach;
        tipYA[k] = eA.y + s * egA.tipReach;
        midXA[k] = eA.x + c * egA.midReach;
        midYA[k] = eA.y + s * egA.midReach;
      }

      for (let j = i + 1; j < n; j++) {
        const [eidB, eB] = entries[j];
        if (!this.state.enemies.has(eidA) || !this.state.enemies.has(eidB)) continue;
        const emB = this.enemyMeta.get(eidB);
        if (!emB) continue;

        const dx = eB.x - eA.x;
        const dy = eB.y - eA.y;
        const centerDist = Math.hypot(dx, dy) || 0.001;
        const egB = this._getEnemySwordGeom(eB);
        const outerB = egB.count > 0 ? egB.tipReach : eB.radius;

        const minDensity = Math.min(1, Math.min(egA.count, egB.count) / 5);
        const ringRatio = egA.count > 0 && egB.count > 0 ? 0.50 + 0.08 * minDensity : 0.64;
        const outerKeep = Math.max(38, (outerA + outerB) * ringRatio);

        if (centerDist < outerKeep) {
          const nx = dx / centerDist;
          const ny = dy / centerDist;
          const push = Math.min((outerKeep - centerDist) * 0.34, 8);
          const shareA = egA.count > egB.count ? 0.22 : egA.count < egB.count ? 0.78 : 0.5;
          const shareB = 1 - shareA;
          eA.x = clamp(eA.x - nx * push * shareA, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
          eA.y = clamp(eA.y - ny * push * shareA, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
          eB.x = clamp(eB.x + nx * push * shareB, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
          eB.y = clamp(eB.y + ny * push * shareB, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
        }

        const maxReach = outerA + outerB + 18;
        if (centerDist > maxReach) continue;

        const onCooldown = emA.hitCooldowns?.has(eidB) || emB.hitCooldowns?.has(eidA);
        const stepB = egB.count > 0 ? (Math.PI * 2) / egB.count : 0;
        const angB0 = emB.orbitAngle || 0;
        const bladeClashR = 7.5 * egA.eScale + 7.5 * egB.eScale;
        const bladeClashRSq = bladeClashR * bladeClashR;
        const bodyRA = 11 * egA.eScale + eB.radius * 0.8;
        const bodyRASq = bodyRA * bodyRA;
        const bodyRB = 11 * egB.eScale + eA.radius * 0.8;
        const bodyRBSq = bodyRB * bodyRB;

        let collided = false;
        for (let ka = 0; ka < egA.count && !collided; ka++) {
          const axTip = tipXA[ka];
          const ayTip = tipYA[ka];
          const axMid = midXA[ka];
          const ayMid = midYA[ka];

          for (let kb = 0; kb < egB.count; kb++) {
            const bAng = angB0 + kb * stepB;
            const bc = Math.cos(bAng);
            const bs = Math.sin(bAng);
            const bxTip = eB.x + bc * egB.tipReach;
            const byTip = eB.y + bs * egB.tipReach;
            const bxMid = eB.x + bc * egB.midReach;
            const byMid = eB.y + bs * egB.midReach;

            const dTT = (bxTip - axTip) ** 2 + (byTip - ayTip) ** 2;
            const dTM = (bxMid - axTip) ** 2 + (byMid - ayTip) ** 2;
            const dMT = (bxTip - axMid) ** 2 + (byTip - ayMid) ** 2;
            const bestDSq = Math.min(dTT, dTM, dMT);

            if (bestDSq < bladeClashRSq) {
              const curDx = eB.x - eA.x;
              const curDy = eB.y - eA.y;
              const curDist = Math.hypot(curDx, curDy) || 0.001;
              const nx = curDx / curDist;
              const ny = curDy / curDist;
              const overlap = Math.min(11, Math.max(3, bladeClashR - Math.sqrt(bestDSq) + 1.5));
              const shareA = egA.count > egB.count ? 0.22 : egA.count < egB.count ? 0.78 : 0.5;
              const shareB = 1 - shareA;
              eA.x = clamp(eA.x - nx * overlap * shareA, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
              eA.y = clamp(eA.y - ny * overlap * shareA, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
              eB.x = clamp(eB.x + nx * overlap * shareB, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
              eB.y = clamp(eB.y + ny * overlap * shareB, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);

              if (!onCooldown) {
                const cx = dTT <= dTM && dTT <= dMT ? (axTip + bxTip) * 0.5 : dTM <= dMT ? (axTip + bxMid) * 0.5 : (axMid + bxTip) * 0.5;
                const cy = dTT <= dTM && dTT <= dMT ? (ayTip + byTip) * 0.5 : dTM <= dMT ? (ayTip + byMid) * 0.5 : (ayMid + byTip) * 0.5;
                this._resolveEnemyVsEnemyHit(eA, emA, eidA, eB, emB, eidB, cx, cy, null);
              }
              collided = true;
              break;
            }
          }

          if (!collided && !onCooldown) {
            const dTipB = (eB.x - axTip) ** 2 + (eB.y - ayTip) ** 2;
            const dMidB = (eB.x - axMid) ** 2 + (eB.y - ayMid) ** 2;
            if (Math.min(dTipB, dMidB) < bodyRASq) {
              const hx = dTipB <= dMidB ? axTip : axMid;
              const hy = dTipB <= dMidB ? ayTip : ayMid;
              this._resolveEnemyVsEnemyHit(eA, emA, eidA, eB, emB, eidB, hx, hy, eidB);
              collided = true;
            }
          }
        }

        if (!collided && !onCooldown && this.state.enemies.has(eidA) && this.state.enemies.has(eidB)) {
          for (let kb = 0; kb < egB.count && !collided; kb++) {
            const bAng = angB0 + kb * stepB;
            const bxTip = eB.x + Math.cos(bAng) * egB.tipReach;
            const byTip = eB.y + Math.sin(bAng) * egB.tipReach;
            const bxMid = eB.x + Math.cos(bAng) * egB.midReach;
            const byMid = eB.y + Math.sin(bAng) * egB.midReach;
            const dTipA = (eA.x - bxTip) ** 2 + (eA.y - byTip) ** 2;
            const dMidA = (eA.x - bxMid) ** 2 + (eA.y - byMid) ** 2;
            if (Math.min(dTipA, dMidA) < bodyRBSq) {
              const hx = dTipA <= dMidA ? bxTip : bxMid;
              const hy = dTipA <= dMidA ? byTip : byMid;
              this._resolveEnemyVsEnemyHit(eA, emA, eidA, eB, emB, eidB, hx, hy, eidA);
              collided = true;
            }
          }
        }

        if (!collided && !onCooldown && this.state.enemies.has(eidA) && this.state.enemies.has(eidB)) {
          const bodyOverlapDist = eA.radius * 0.85 + eB.radius * 0.85;
          if (centerDist < bodyOverlapDist) {
            const mx = (eA.x + eB.x) * 0.5;
            const my = (eA.y + eB.y) * 0.5;
            const weakerId = eA.swordCount >= eB.swordCount ? eidB : eidA;
            this._resolveEnemyVsEnemyHit(eA, emA, eidA, eB, emB, eidB, mx, my, weakerId);
          }
        }
      }
    }
  }

  _triggerClashDeath(player, enemy) {
    player.hp = 0;
    player.swordCount = 0;
    player.alive = false;
    player.respawnTimer = player.isBot ? 7.0 : 0;
    this.fxBuffer.push({ t: 'clash', x: player.x, y: player.y, win: 0 });
    this.fxBuffer.push({ t: 'player_death', x: player.x, y: player.y, isLocal: false, victimId: player.id });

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
        canRespawn: Math.max(0, MATCH_DURATION_SECONDS - this.state.matchTime) > FINAL_SHOWDOWN_REMAINING_SECONDS,
      });
    }
  }

  _concludeMatch(alivePlayers = []) {
    if (this.state.phase === 'ended') return;
    this.state.phase = 'ended';
    this.setMetadata({ ...this.metadata, phase: 'ended' });

    const candidates = alivePlayers.length > 0 ? alivePlayers : Array.from(this.state.players.values());
    let winner = null;
    let bestWeight = -Infinity;
    for (const cand of candidates) {
      const w = (cand.swordCount || 0) * 1000 + (cand.level || 1) * 500 + (cand.kills || 0) * 200 + (cand.score || 0);
      if (w > bestWeight) {
        bestWeight = w;
        winner = cand;
      }
    }

    this.state.players.forEach((p) => {
      if (!p.isBot) this._recordPlayerToLeaderboard(p);
    });

    const reason = alivePlayers.length <= 1 ? 'last_survivor' : 'time_limit';
    this.clients.forEach((client) => {
      const p = this.state.players.get(client.sessionId);
      client.send('match_ended', {
        matchTime: this.state.matchTime,
        winnerId: winner?.id || '',
        winnerName: winner?.name || 'Blade Champion',
        winnerCharacterId: winner?.characterId || 'crimson_knight',
        isVictory: Boolean(winner && winner.id === client.sessionId),
        reason,
        score: p?.score || 0,
        kills: p?.kills || 0,
        bossKills: p?.bossKills || 0,
        pvpKills: p?.pvpKills || 0,
        coins: p?.coins || 0,
        survivalTime: Math.floor(this.state.matchTime),
      });
    });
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
