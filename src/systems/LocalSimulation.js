import {
  ARENA_RADIUS,
  BOT_NAMES,
  CHARACTERS,
  FINAL_SHOWDOWN_REMAINING_SECONDS,
  MATCH_DURATION_SECONDS,
  SWORD_SKINS,
  UPGRADE_POOL,
  WEAPON_EVOLUTIONS,
  ZONE_SHRINK_AT_REMAINING_SECONDS,
  computeLoadoutBonuses,
  getKillStreakMeta,
} from '../data/gameConfig.js';
import { DEFAULT_DEATH_MESSAGE } from '../utils/sanitize.js';

const SHIELD_DURATION = 7.0;
const SPEED_BOOST_DURATION = 4.0;

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

export const DEMO_TUTORIAL_STEPS = [
  {
    id: 'collect',
    num: '01',
    title: 'Collect Blades',
    hint: 'Move (WASD / Drag) to gather glowing swords and coins',
    duration: 5.5,
  },
  {
    id: 'powerups',
    num: '02',
    title: 'Grab Power-Ups',
    hint: 'Pick up Shields to block hits and Potions for speed',
    duration: 5.0,
  },
  {
    id: 'clash',
    num: '03',
    title: 'Nitro & Clash',
    hint: 'Hold Nitro (Space) and strike smaller green-level foes',
    duration: 6.0,
  },
  {
    id: 'dodge',
    num: '04',
    title: 'Dodge Bigger Rivals',
    hint: 'Watch red warning arrows and weave away until you grow',
    duration: 5.5,
  },
];

export class LocalSimulation {
  constructor({ mode, mapId, username, characterId, colorTheme, skinId, shopUpgrades, deathMessage, publicKillAnnounce, onFx, onLevelUp, onKilled, onMatchEnded }) {
    this.mode = mode || 'solo';
    this.isDemo = this.mode === 'demo';
    this.mapId = mapId || 'deep_moss';
    this.shopUpgrades = shopUpgrades || {};
    this.phase = 'playing';
    this.matchTime = 0;
    this.safeRadius = ARENA_RADIUS;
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
    this.onMatchEnded = onMatchEnded;

    this.localId = 'local_player';
    this.nextId = 1;
    this.spawnTimer = this.isDemo ? 0.5 : 1.6;
    this.swordSpawnTimer = this.isDemo ? 0.6 : 1.8;
    this.bossTimer = mode === 'boss_rush' ? 6 : 38;
    this.bossIndex = 0;
    this.nextKingTime = 8;
    this.regicideUntil = 0;
    this.firstBloodClaimed = false;
    this.fxQueue = [];
    this.input = { dx: 0, dy: 0, boost: false };
    this.localDeathTimer = 0;
    this.pendingDeathPayload = null;

    this.demoStepIndex = 0;
    this.demoStepElapsed = 0;
    this.demoTarget = null;
    this.demoCallout = '';

    const localSpawn = this.isDemo ? { x: -80, y: 20 } : this._findSafeSpawnPoint(this.localId);
    const charCfg = CHARACTERS.find((c) => c.id === characterId) || CHARACTERS[0];
    this._createPlayer(this.localId, {
      name: username || 'Warrior',
      isBot: false,
      isKing: false,
      characterId: charCfg.id,
      colorTheme: colorTheme || charCfg.colorTheme || '',
      skinId: skinId || 'molten_edge',
      shopUpgrades: this.shopUpgrades,
      deathMessage: deathMessage || DEFAULT_DEATH_MESSAGE,
      publicKillAnnounce: Boolean(publicKillAnnounce),
      x: localSpawn.x,
      y: localSpawn.y,
    });

    if (this.isDemo) {
      const lp = this.players.get(this.localId);
      const lMeta = this.playerMeta.get(this.localId);
      if (lp && lMeta) {
        lp.swordCount = 3;
        lp.hp = 3;
        lp.maxHp = 3;
        lp.invulnTimer = 0.2;
        lMeta.weapons.orbit = 3;
        lp.weaponsCsv = 'orbit:3';
        this._recalcPlayerScale(lp);
      }
    }

    // Spawn normal rival players; strongest ones can rise as Kings over time
    const botCount = this.isDemo ? 5 : mode === 'endless' ? 0 : 9;
    const shuffled = BOT_NAMES.filter((n) => n.toLowerCase() !== (username || '').toLowerCase()).sort(() => Math.random() - 0.5);
    for (let i = 0; i < botCount; i++) {
      const bChar = CHARACTERS[(i + 1) % CHARACTERS.length];
      const botId = `bot_${i}`;
      const botAng = (i / Math.max(1, botCount)) * Math.PI * 2 + 0.4;
      const botDist = 280 + (i % 3) * 160;
      const botSpawn = this.isDemo
        ? { x: Math.cos(botAng) * botDist, y: Math.sin(botAng) * botDist }
        : this._findSafeSpawnPoint(botId);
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
      if (this.isDemo) {
        const botP = this.players.get(botId);
        const botMeta = this.playerMeta.get(botId);
        if (botP && botMeta) {
          // Keep 1 bigger titan rival and several smaller prey rivals for clear tutorial demonstrations
          const targetSwords = i === 0 ? 8 : i === 1 ? 4 : 1 + (i % 2);
          botP.swordCount = targetSwords;
          botP.hp = targetSwords;
          botP.maxHp = targetSwords;
          botP.level = i === 0 ? 4 : 1;
          botP.invulnTimer = 0.2;
          botMeta.weapons.orbit = targetSwords;
          botP.weaponsCsv = `orbit:${targetSwords}`;
          this._recalcPlayerScale(botP);
        }
      }
    }

    if (this.isDemo) {
      // Focused demonstration theater right around center so tutorial targets are always on-screen
      for (let i = 0; i < 26; i++) {
        const ang = Math.random() * Math.PI * 2;
        const dist = 110 + Math.sqrt(Math.random()) * 780;
        this._spawnOrb(i % 4 === 0 ? 'coin_large' : 'coin', Math.cos(ang) * dist, Math.sin(ang) * dist, i % 4 === 0 ? 15 : 5);
      }
      for (let i = 0; i < 48; i++) {
        const ang = Math.random() * Math.PI * 2;
        const dist = 90 + Math.sqrt(Math.random()) * 780;
        this._spawnOrb('sword', Math.cos(ang) * dist, Math.sin(ang) * dist, 1);
      }
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2;
        const dist = 180 + (i % 2) * 210;
        this._spawnOrb(i % 2 === 0 ? 'shield' : 'speed_potion', Math.cos(ang) * dist, Math.sin(ang) * dist, 1);
      }
      this._seedDemoStepTargets(0);
    } else {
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
      // Scatter Defence Shield pickups and Speed Boost Potions around the arena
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

  _createPlayer(id, cfg) {
    const loadout = computeLoadoutBonuses(cfg.characterId, cfg.skinId, cfg.isBot ? {} : cfg.shopUpgrades);
    const charCfg = loadout.charCfg;
    const startSwords = loadout.startingSwords;
    const p = {
      id,
      name: cfg.name,
      isBot: cfg.isBot,
      isKing: Boolean(cfg.isKing),
      characterId: charCfg.id,
      colorTheme: cfg.colorTheme || charCfg.colorTheme || '',
      skinId: cfg.skinId,
      x: cfg.x,
      y: cfg.y,
      vx: 0,
      vy: 0,
      moveSpeed: loadout.speed,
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
      swordOrbitSpeed: 4.4 + loadout.spinBonus,
      swordRange: 46 + (loadout.swordRangeBonus || 0),
      swordSizeMult: loadout.swordSizeMult || 1.0,
      swordDamage: Math.round(24 * loadout.damageMult),
      shieldCount: 0,
      shieldTimer: 0,
      orbitAngle: 0,
      weaponsCsv: `orbit:${startSwords}`,
      evolutionsCsv: '',
      invulnTimer: 2.0,
      respawnTimer: 0,
      nitro: 100,
      boosting: false,
      speedBoostTimer: 0,
      outsideZoneTimer: 0,
    };
    this.players.set(id, p);
    this.playerMeta.set(id, {
      speed: loadout.speed,
      critChance: loadout.critChance,
      swordRangeBonus: loadout.swordRangeBonus || 0,
      shopUpgrades: cfg.isBot ? {} : cfg.shopUpgrades || {},
      weapons: { orbit: startSwords },
      evolutions: new Set(),
      deathMessage: cfg.deathMessage,
      publicKillAnnounce: cfg.publicKillAnnounce,
      hitCooldowns: new Map(),
      attackTimers: { shadow: 0 },
      isMoving: false,
      dirX: 0,
      dirY: 0,
      targetDirX: 0,
      targetDirY: 0,
      kbVx: 0,
      kbVy: 0,
      idleTime: 0,
      anchorX: cfg.x,
      anchorY: cfg.y,
      stayTime: 0,
      drainTimer: 0,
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
    this._recalcPlayerScale(p);
  }

  setInput(dx, dy, boost = false) {
    if (this.isDemo) return;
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

  updateDemoLoadout({ username, characterId, colorTheme, skinId } = {}) {
    if (!this.isDemo) return;
    const p = this.players.get(this.localId);
    if (!p) return;
    if (username) {
      p.name = p.isKing ? `King ${username.replace(/^King\s+/i, '')}` : username;
    }
    if (characterId) p.characterId = characterId;
    if (colorTheme !== undefined) p.colorTheme = colorTheme;
    if (skinId) p.skinId = skinId;
  }

  getTutorialState() {
    const step = DEMO_TUTORIAL_STEPS[this.demoStepIndex] || DEMO_TUTORIAL_STEPS[0];
    const progress = Math.max(0, Math.min(1, this.demoStepElapsed / Math.max(1, step.duration)));
    return {
      stepIndex: this.demoStepIndex,
      stepId: step.id,
      progress,
      target: this.demoTarget,
      callout: this.demoCallout,
    };
  }

  setTutorialStep(index) {
    if (!this.isDemo) return;
    const safeIdx = ((index % DEMO_TUTORIAL_STEPS.length) + DEMO_TUTORIAL_STEPS.length) % DEMO_TUTORIAL_STEPS.length;
    this.demoStepIndex = safeIdx;
    this.demoStepElapsed = 0;
    this._seedDemoStepTargets(safeIdx);
  }

  _seedDemoStepTargets(stepIndex) {
    const p = this.players.get(this.localId);
    if (!p || !p.alive) return;

    if (stepIndex === 0) {
      // Ensure 3 collectible sword orbs sit right ahead for an obvious pickup sequence
      const baseAng = Math.atan2(-p.y, -p.x) || 0.35;
      for (let i = 0; i < 3; i++) {
        const ang = baseAng + (i - 1) * 0.45;
        const d = 140 + i * 55;
        this._spawnOrb('sword', clamp(p.x + Math.cos(ang) * d, -780, 780), clamp(p.y + Math.sin(ang) * d, -780, 780), 1, 14);
      }
      if (p.swordCount > 7) {
        p.swordCount = 3;
        p.hp = 3;
        p.maxHp = 3;
        this._recalcPlayerScale(p);
      }
    } else if (stepIndex === 1) {
      // Ensure a shield or speed potion is nearby in front of the demo hero
      const ang = Math.atan2(-p.y, -p.x) + 0.3;
      const d = 175;
      this._spawnOrb('shield', clamp(p.x + Math.cos(ang) * d, -760, 760), clamp(p.y + Math.sin(ang) * d, -760, 760), 1, 12);
      this._spawnOrb('speed_potion', clamp(p.x + Math.cos(ang + 0.7) * (d + 45), -760, 760), clamp(p.y + Math.sin(ang + 0.7) * (d + 45), -760, 760), 1, 12);
    } else if (stepIndex === 2) {
      // Make sure hero has at least 4 swords & nitro, and bring a weak target within view
      if (p.swordCount < 4) {
        p.swordCount = 4;
        p.hp = 4;
        p.maxHp = 4;
        this._recalcPlayerScale(p);
      }
      p.nitro = 100;
      let hasWeak = false;
      this.players.forEach((r, rid) => {
        if (rid !== this.localId && r.alive && r.swordCount < p.swordCount && Math.hypot(r.x - p.x, r.y - p.y) < 380) {
          hasWeak = true;
        }
      });
      if (!hasWeak) {
        let candidate = null;
        this.players.forEach((r, rid) => {
          if (rid !== this.localId && rid !== 'bot_0') candidate = r;
        });
        if (candidate) {
          const ang = Math.atan2(-p.y, -p.x);
          candidate.alive = true;
          candidate.invulnTimer = 0;
          candidate.swordCount = 2;
          candidate.hp = 2;
          candidate.maxHp = 2;
          candidate.x = clamp(p.x + Math.cos(ang) * 240, -760, 760);
          candidate.y = clamp(p.y + Math.sin(ang) * 240, -760, 760);
          this._recalcPlayerScale(candidate);
        }
      }
    } else if (stepIndex === 3) {
      // Position the strong giant rival nearby so the red warning arrow & dodge are crystal clear
      const titan = this.players.get('bot_0');
      if (titan) {
        titan.alive = true;
        titan.invulnTimer = 0;
        const wanted = Math.max(8, (p.swordCount || 3) + 4);
        titan.swordCount = wanted;
        titan.hp = wanted;
        titan.maxHp = wanted;
        titan.level = Math.max(4, (p.level || 1) + 3);
        const ang = Math.atan2(p.y, p.x) + 0.5;
        titan.x = clamp(p.x + Math.cos(ang) * 290, -780, 780);
        titan.y = clamp(p.y + Math.sin(ang) * 290, -780, 780);
        this._recalcPlayerScale(titan);
      }
    }
  }

  _stepDemoDirector(dt) {
    const step = DEMO_TUTORIAL_STEPS[this.demoStepIndex] || DEMO_TUTORIAL_STEPS[0];
    this.demoStepElapsed += dt;
    if (this.demoStepElapsed >= step.duration) {
      this.demoStepElapsed = 0;
      this.demoStepIndex = (this.demoStepIndex + 1) % DEMO_TUTORIAL_STEPS.length;
      this._seedDemoStepTargets(this.demoStepIndex);
    }

    const p = this.players.get(this.localId);
    const meta = this.playerMeta.get(this.localId);
    if (!p || !meta) return;

    // Ensure demo hero never stays dead or starved of blades
    if (!p.alive || p.swordCount <= 0) {
      p.alive = true;
      p.swordCount = 3;
      p.hp = 3;
      p.maxHp = 3;
      p.invulnTimer = 1.2;
      p.nitro = 100;
      meta.weapons.orbit = 3;
      p.weaponsCsv = 'orbit:3';
      this._recalcPlayerScale(p);
    }

    // Keep demo hero comfortably inside the central tutorial arena
    const distFromCenter = Math.hypot(p.x, p.y);
    let steerX = 0;
    let steerY = 0;
    let wantBoost = false;
    this.demoTarget = null;
    this.demoCallout = '';

    const activeStep = DEMO_TUTORIAL_STEPS[this.demoStepIndex] || DEMO_TUTORIAL_STEPS[0];

    // Gentle threat avoidance during steps 0-2 so demo hero looks smart
    let immediateThreat = null;
    let immediateThreatD = 260;
    if (activeStep.id !== 'dodge') {
      this.players.forEach((r, rid) => {
        if (rid === this.localId || !r.alive) return;
        if ((r.swordCount || 1) > (p.swordCount || 1) + 1) {
          const d = Math.hypot(r.x - p.x, r.y - p.y);
          if (d < immediateThreatD) {
            immediateThreatD = d;
            immediateThreat = r;
          }
        }
      });
    }

    if (activeStep.id === 'collect') {
      this.demoCallout = 'COLLECT SWORDS';
      let bestSword = null;
      let bestD = Infinity;
      this.orbs.forEach((o) => {
        if (o.kind !== 'sword' && o.kind !== 'coin_large') return;
        const d = Math.hypot(o.x - p.x, o.y - p.y) * (o.kind === 'sword' ? 1 : 1.45);
        if (d < bestD) {
          bestD = d;
          bestSword = o;
        }
      });
      if (bestSword) {
        const dx = bestSword.x - p.x;
        const dy = bestSword.y - p.y;
        const d = Math.hypot(dx, dy) || 1;
        steerX = dx / d;
        steerY = dy / d;
        this.demoTarget = {
          x: bestSword.x,
          y: bestSword.y,
          kind: 'collect',
          label: bestSword.kind === 'sword' ? '+1 SWORD' : '+COINS',
        };
      }
    } else if (activeStep.id === 'powerups') {
      this.demoCallout = 'POWER-UP SHIELD & SPEED';
      let bestBuff = null;
      let bestD = Infinity;
      this.orbs.forEach((o) => {
        if (o.kind !== 'shield' && o.kind !== 'speed_potion') return;
        const d = Math.hypot(o.x - p.x, o.y - p.y);
        if (d < bestD) {
          bestD = d;
          bestBuff = o;
        }
      });
      if (!bestBuff) {
        this._seedDemoStepTargets(1);
      } else {
        const dx = bestBuff.x - p.x;
        const dy = bestBuff.y - p.y;
        const d = Math.hypot(dx, dy) || 1;
        steerX = dx / d;
        steerY = dy / d;
        this.demoTarget = {
          x: bestBuff.x,
          y: bestBuff.y,
          kind: 'powerup',
          label: bestBuff.kind === 'shield' ? 'SHIELD' : 'SPEED',
        };
      }
    } else if (activeStep.id === 'clash') {
      this.demoCallout = 'NITRO ATTACK!';
      let prey = null;
      let bestD = Infinity;
      const myS = p.swordCount || 1;
      this.players.forEach((r, rid) => {
        if (rid === this.localId || !r.alive) return;
        if ((r.swordCount || 1) < myS) {
          const d = Math.hypot(r.x - p.x, r.y - p.y);
          if (d < bestD) {
            bestD = d;
            prey = r;
          }
        }
      });
      this.enemies.forEach((e) => {
        if ((e.swordCount || 1) < myS) {
          const d = Math.hypot(e.x - p.x, e.y - p.y);
          if (d < bestD) {
            bestD = d;
            prey = e;
          }
        }
      });
      if (prey) {
        const dx = prey.x - p.x;
        const dy = prey.y - p.y;
        const d = Math.hypot(dx, dy) || 1;
        steerX = dx / d;
        steerY = dy / d;
        wantBoost = d > 95 && (p.nitro || 0) > 12;
        this.demoTarget = {
          x: prey.x,
          y: prey.y,
          kind: 'clash',
          label: `STRIKE Lv.${prey.level || prey.swordCount || 1}`,
        };
      } else {
        const ang = this.matchTime * 1.4;
        steerX = Math.cos(ang);
        steerY = Math.sin(ang);
        wantBoost = (p.nitro || 0) > 25;
      }
    } else {
      // Step 3: dodge bigger rival
      this.demoCallout = 'DODGE STRONGER FOE!';
      let threat = null;
      let bestD = Infinity;
      const myS = p.swordCount || 1;
      this.players.forEach((r, rid) => {
        if (rid === this.localId || !r.alive) return;
        if ((r.swordCount || 1) > myS) {
          const d = Math.hypot(r.x - p.x, r.y - p.y);
          if (d < bestD) {
            bestD = d;
            threat = r;
          }
        }
      });
      if (threat) {
        const awayX = p.x - threat.x;
        const awayY = p.y - threat.y;
        const d = Math.hypot(awayX, awayY) || 1;
        const weave = Math.sin(this.matchTime * 3.1) * 0.45;
        const ux = awayX / d;
        const uy = awayY / d;
        steerX = ux - uy * weave;
        steerY = uy + ux * weave;
        wantBoost = d < 280 && (p.nitro || 0) > 15;
        this.demoTarget = {
          x: threat.x,
          y: threat.y,
          kind: 'dodge',
          label: `DANGER Lv.${threat.level || threat.swordCount || 4}`,
        };
      }
    }

    if (immediateThreat) {
      const ax = (p.x - immediateThreat.x) / Math.max(1, immediateThreatD);
      const ay = (p.y - immediateThreat.y) / Math.max(1, immediateThreatD);
      steerX += ax * 1.35;
      steerY += ay * 1.35;
    }

    if (distFromCenter > 760) {
      const pull = (distFromCenter - 760) / 140;
      steerX -= (p.x / distFromCenter) * pull * 1.8;
      steerY -= (p.y / distFromCenter) * pull * 1.8;
    }

    const sLen = Math.hypot(steerX, steerY);
    if (sLen > 0.01) {
      this.input.dx = steerX / sLen;
      this.input.dy = steerY / sLen;
    } else {
      this.input.dx = Math.cos(this.matchTime);
      this.input.dy = Math.sin(this.matchTime);
    }
    this.input.boost = wantBoost;
  }

  respawnLocal() {
    const p = this.players.get(this.localId);
    const meta = this.playerMeta.get(this.localId);
    if (!p) return;
    const loadout = computeLoadoutBonuses(p.characterId, p.skinId, meta?.shopUpgrades || this.shopUpgrades);
    p.moveSpeed = loadout.speed;
    p.alive = true;
    this.localDeathTimer = 0;
    this.pendingDeathPayload = null;
    this._uncrownPlayer(p);
    p.invulnTimer = 2.0;
    p.nitro = 100;
    p.boosting = false;
    p.shieldCount = 0;
    p.shieldTimer = 0;
    p.speedBoostTimer = 0;
    p.outsideZoneTimer = 0;
    p.vx = 0;
    p.vy = 0;
    if (meta) {
      meta.nitroCooldown = 0;
      meta.kbVx = 0;
      meta.kbVy = 0;
      meta.idleTime = 0;
      meta.stayTime = 0;
      meta.drainTimer = 0;
    }
    p.swordCount = Math.max(loadout.startingSwords, 2);
    p.hp = p.swordCount;
    p.maxHp = Math.max(1, p.swordCount);
    p.swordRange = 46;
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
      meta.anchorX = p.x;
      meta.anchorY = p.y;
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

    const maxR = Math.min(ARENA_RADIUS - 380, Math.max(240, (this.safeRadius || ARENA_RADIUS) * 0.84));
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

    const activeSafeR = Math.max(240, this.safeRadius || ARENA_RADIUS);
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
    const remaining = this.isDemo ? MATCH_DURATION_SECONDS : Math.max(0, MATCH_DURATION_SECONDS - this.matchTime);

    if (this.isDemo) {
      this.safeRadius = ARENA_RADIUS;
      this._stepDemoDirector(dt);
    } else {
      // Safe Zone Shrink: Full until 3:00 left, shrinks 3:00 -> 0:30, tightens further 0:30 -> 0:00
      const shrinkStartElapsed = MATCH_DURATION_SECONDS - ZONE_SHRINK_AT_REMAINING_SECONDS;
      const finalStartElapsed = MATCH_DURATION_SECONDS - FINAL_SHOWDOWN_REMAINING_SECONDS;
      if (remaining > ZONE_SHRINK_AT_REMAINING_SECONDS) {
        this.safeRadius = ARENA_RADIUS;
      } else if (remaining > FINAL_SHOWDOWN_REMAINING_SECONDS) {
        const progress = Math.min(1, Math.max(0, (this.matchTime - shrinkStartElapsed) / Math.max(1, finalStartElapsed - shrinkStartElapsed)));
        this.safeRadius = Math.max(620, ARENA_RADIUS - progress * (ARENA_RADIUS - 620));
      } else {
        const finalProg = Math.min(1, Math.max(0, (this.matchTime - finalStartElapsed) / Math.max(1, FINAL_SHOWDOWN_REMAINING_SECONDS)));
        this.safeRadius = Math.max(260, 620 - finalProg * (620 - 260));
      }
    }

    const localPlayer = this.players.get(this.localId);
    this.wave = Math.max(1, localPlayer?.level || 1);

    const isPvp = this.mode === 'solo' || this.mode === 'battle_arena' || this.isDemo;
    const alivePlayers = [];
    this.players.forEach((p) => {
      if (p.alive) alivePlayers.push(p);
    });

    // Final 30s Single-Winner Check or 4:00 Time Limit (skip in endless tutorial demo)
    if (
      !this.isDemo &&
      this.phase === 'playing' &&
      (remaining <= 0 || (remaining <= FINAL_SHOWDOWN_REMAINING_SECONDS && alivePlayers.length <= 1 && this.players.size > 1))
    ) {
      this._concludeMatch(alivePlayers);
      return;
    }

    this._stepKingProgression();

    const alivePickers = [];
    this.players.forEach((p, id) => {
      const meta = this.playerMeta.get(id);
      if (!meta) return;
      if (!p.alive) {
        if (p.isBot && remaining > FINAL_SHOWDOWN_REMAINING_SECONDS) {
          p.respawnTimer -= dt;
          if (p.respawnTimer <= 0) {
            const charCfg = CHARACTERS.find((c) => c.id === p.characterId) || CHARACTERS[0];
            p.alive = true;
            p.isKing = false;
            p.name = (p.name || 'Warrior').replace(/^King\s+/i, '');
            p.invulnTimer = this.isDemo ? 0.8 : 1.6;
            const timeFloor = this.isDemo
              ? (id === 'bot_0' ? 8 : 2)
              : Math.min(8, 2 + Math.floor(this.matchTime / 28));
            p.swordCount = Math.max(charCfg.bonuses.startingSwords, timeFloor);
            p.hp = p.swordCount;
            p.maxHp = Math.max(1, p.swordCount);
            this._recalcPlayerScale(p);
            const minOrbit = Math.round(30 * p.scale + 16);
            p.swordRange = Math.min(96, Math.max(minOrbit, Math.round(46 + p.swordCount * 0.65)));
            meta.weapons.orbit = p.swordCount;
            p.weaponsCsv = Object.entries(meta.weapons).map(([k, v]) => `${k}:${v}`).join(',');
            p.outsideZoneTimer = 0;
            p.vx = 0;
            p.vy = 0;
            meta.kbVx = 0;
            meta.kbVy = 0;
            const dAng = Math.random() * Math.PI * 2;
            const dDist = 320 + Math.random() * 440;
            const botSpawn = this.isDemo
              ? { x: Math.cos(dAng) * dDist, y: Math.sin(dAng) * dDist }
              : this._findSafeSpawnPoint(id);
            p.x = botSpawn.x;
            p.y = botSpawn.y;
            meta.anchorX = botSpawn.x;
            meta.anchorY = botSpawn.y;
            meta.stayTime = 0;
            meta.drainTimer = 0;
            meta.idleTime = 0;
          }
        }
        return;
      }

      if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);
      if ((p.shieldTimer || 0) > 0) {
        p.shieldTimer = Math.max(0, p.shieldTimer - dt);
        if (p.shieldTimer <= 0) {
          p.shieldTimer = 0;
          p.shieldCount = 0;
        }
      }
      if ((p.speedBoostTimer || 0) > 0) p.speedBoostTimer = Math.max(0, p.speedBoostTimer - dt);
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
          meta.targetDirX = bDir.dirX;
          meta.targetDirY = bDir.dirY;
        }
        const botSteerLerp = 1 - Math.exp(-9 * dt);
        meta.dirX = (meta.dirX || 0) + ((meta.targetDirX ?? meta.dirX ?? 0) - (meta.dirX || 0)) * botSteerLerp;
        meta.dirY = (meta.dirY || 0) + ((meta.targetDirY ?? meta.dirY ?? 0) - (meta.dirY || 0)) * botSteerLerp;
        const dMag = Math.hypot(meta.dirX, meta.dirY);
        if (dMag > 1) {
          meta.dirX /= dMag;
          meta.dirY /= dMag;
        }
        dirX = meta.dirX;
        dirY = meta.dirY;
      }

      meta.isMoving = Math.abs(dirX) > 0.04 || Math.abs(dirY) > 0.04;
      const movedFromAnchor = Math.hypot(p.x - (meta.anchorX ?? p.x), p.y - (meta.anchorY ?? p.y));
      if (!meta.isMoving || movedFromAnchor < 48) {
        meta.idleTime += dt;
        meta.stayTime = (meta.stayTime || 0) + dt;
      } else {
        meta.idleTime = 0;
        meta.stayTime = 0;
        meta.drainTimer = 0;
        meta.anchorX = p.x;
        meta.anchorY = p.y;
      }

      const wantsBoost = id === this.localId ? Boolean(this.input.boost) : Boolean(meta.wantsBoost);
      if (meta.nitroCooldown > 0) {
        meta.nitroCooldown = Math.max(0, meta.nitroCooldown - dt);
      }

      const canBoost = wantsBoost && meta.isMoving && (p.nitro || 0) > 4 && meta.nitroCooldown <= 0;
      if (canBoost) {
        p.boosting = true;
        p.nitro = Math.max(0, (p.nitro || 0) - dt * 28);
        if (p.nitro <= 1) {
          p.boosting = false;
          meta.nitroCooldown = 1.0;
        }
      } else {
        p.boosting = false;
        p.nitro = Math.min(100, (p.nitro || 0) + dt * 18);
      }

      if (meta.isMoving) {
        const extraBlades = Math.max(0, (p.swordCount || 2) - 2);
        const sizeSlowMult = Math.max(0.65, 1 / (1 + extraBlades * 0.02 + Math.max(0, (p.scale || 1) - 1) * 0.16));
        const potionMult = (p.speedBoostTimer || 0) > 0 ? 1.6 : 1;
        const kingMult = p.isKing ? 1.05 : 1;
        const nitroMult = p.boosting ? 1.55 : 1.0;
        const effectiveSpeed = Math.min(meta.speed, 520) * sizeSlowMult * potionMult * kingMult * nitroMult;
        const targetVx = dirX * effectiveSpeed;
        const targetVy = dirY * effectiveSpeed;
        const curSpd = Math.hypot(p.vx || 0, p.vy || 0);
        const accelRate = !p.boosting && curSpd > effectiveSpeed * 1.05 ? 34 : 24;
        const accel = 1 - Math.exp(-accelRate * dt);
        p.vx += (targetVx - p.vx) * accel;
        p.vy += (targetVy - p.vy) * accel;
      } else {
        // Stop cleanly on release so Nitro speed does not slide forward after stopping
        p.vx = 0;
        p.vy = 0;
      }

      if (p.vx !== 0 || p.vy !== 0) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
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

      const maxR = ARENA_RADIUS - 28;
      const distSq = p.x * p.x + p.y * p.y;
      if (distSq > maxR * maxR) {
        const ratio = maxR / Math.sqrt(distSq);
        p.x *= ratio;
        p.y *= ratio;
      }

      if (this.safeRadius < ARENA_RADIUS - 10) {
        const zoneDistSq = p.x * p.x + p.y * p.y;
        if (zoneDistSq > this.safeRadius * this.safeRadius) {
          p.outsideZoneTimer = (p.outsideZoneTimer || 0) + dt;
          if (p.outsideZoneTimer >= 5.0) {
            this._eliminateOutsideZone(p, meta);
            return;
          }
        } else {
          p.outsideZoneTimer = 0;
        }
      } else {
        p.outsideZoneTimer = 0;
      }

      p.orbitAngle = (p.orbitAngle + p.swordOrbitSpeed * (meta.isMoving ? 1 : 0.22) * dt) % (Math.PI * 2);

      meta.hitCooldowns.forEach((t, k) => {
        if (t - dt <= 0) meta.hitCooldowns.delete(k);
        else meta.hitCooldowns.set(k, t - dt);
      });

      const pickupR = 76 * p.scale;
      alivePickers.push({ p, meta, id, px: p.x, py: p.y, rSq: pickupR * pickupR });
    });

    const swordOrbs = [];
    const coinOrbs = [];
    let shieldOrbsCount = 0;
    let potionOrbsCount = 0;
    this.orbs.forEach((o, oid) => {
      let picked = false;
      for (let i = 0; i < alivePickers.length; i++) {
        const picker = alivePickers[i];
        const dx = o.x - picker.px;
        const dy = o.y - picker.py;
        if (dx * dx + dy * dy < picker.rSq) {
          const { p, meta, id } = picker;
          if (o.kind === 'sword') {
            this._collectSword(p, meta);
            if (id === this.localId) this.fxQueue.push({ t: 'sfx', name: 'clash' });
          } else if (o.kind === 'shield') {
            p.shieldCount = Math.min(3, (p.shieldCount || 0) + 1);
            p.shieldTimer = SHIELD_DURATION;
            this.fxQueue.push({ t: 'dmg', x: p.x, y: p.y - 22, v: '+SHIELD 7s', c: 1 });
            if (id === this.localId) this.fxQueue.push({ t: 'sfx', name: 'levelUp' });
          } else if (o.kind === 'speed_potion') {
            p.speedBoostTimer = SPEED_BOOST_DURATION;
            p.nitro = Math.min(100, (p.nitro || 0) + 45);
            this.fxQueue.push({ t: 'dmg', x: p.x, y: p.y - 22, v: '+SPEED 4s', c: 1 });
            if (id === this.localId) this.fxQueue.push({ t: 'sfx', name: 'nitro' });
          } else if (o.kind === 'coin' || o.kind === 'coin_large') {
            p.coins += o.value;
            p.score += o.value * 4;
            if (id === this.localId) this.fxQueue.push({ t: 'sfx', name: 'coin' });
          }
          this.orbs.delete(oid);
          picked = true;
          break;
        }
      }
      if (picked) return;

      if (o.ttl > 0) {
        o.ttl -= dt;
        if (o.ttl <= 0) {
          this.orbs.delete(oid);
          return;
        }
      }
      if (this.safeRadius < ARENA_RADIUS - 10) {
        const maxStayR = Math.max(120, this.safeRadius - 24);
        if (o.x * o.x + o.y * o.y > maxStayR * maxStayR) {
          this.orbs.delete(oid);
          return;
        }
      }
      if (o.kind === 'sword') swordOrbs.push({ id: oid, orb: o });
      else if (o.kind === 'coin' || o.kind === 'coin_large') coinOrbs.push({ id: oid, orb: o });
      else if (o.kind === 'shield') shieldOrbsCount += 1;
      else if (o.kind === 'speed_potion') potionOrbsCount += 1;
    });

    for (let i = 0; i < alivePickers.length; i++) {
      const { p, meta } = alivePickers[i];
      if (!p.alive) continue;
      // All orbiting swords collide continuously across rivals & monsters
      this._stepOrbitCombat(p, meta, isPvp);
      if (meta.isMoving) {
        this._stepWeaponTimers(p, meta, dt, isPvp);
      }
    }

    this._stepSpawning(dt, swordOrbs.length, coinOrbs.length, shieldOrbsCount, potionOrbsCount);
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
    const activeZone = this.isDemo ? 920 : Math.min(ARENA_RADIUS, this.safeRadius || ARENA_RADIUS);
    const safeBorder = Math.max(120, activeZone - 240);
    if (centerSq > safeBorder * safeBorder) {
      const d = Math.sqrt(centerSq) || 1;
      const push = Math.min(4.2, (d - safeBorder) / 95 + 1.0);
      sx -= (bx / d) * push * 2.6;
      sy -= (by / d) * push * 2.6;
    }

    let nearPrey = null;
    let nearPreyDSq = 780 * 780;
    let nearThreat = null;
    let nearThreatDSq = 480 * 480;
    const mySwords = bot.swordCount || 1;

    const considerFighter = (other, stayTime, isWeakened) => {
      const dx = other.x - bx;
      const dy = other.y - by;
      const dSq = dx * dx + dy * dy;
      const oSwords = other.swordCount || 1;
      const isThreat = !isWeakened && (oSwords > mySwords || (mySwords <= 2 && oSwords >= mySwords));
      if (isThreat) {
        const dangerR = oSwords >= mySwords + 4 ? 540 : 460;
        if (dSq < dangerR * dangerR && dSq < nearThreatDSq) {
          nearThreatDSq = dSq;
          nearThreat = other;
        }
        return;
      }
      const maxHunt = isWeakened ? 1300 : bot.isKing || mySwords > oSwords ? 760 : 380;
      const weightedDSq = isWeakened ? dSq * 0.45 : dSq;
      if (dSq < maxHunt * maxHunt && (mySwords > oSwords || isWeakened || (mySwords >= 2 && mySwords === oSwords)) && weightedDSq < nearPreyDSq) {
        nearPreyDSq = weightedDSq;
        nearPrey = other;
      }
    };

    // 1. Evaluate ALL arena combatants equally (rival players + NPC enemies)
    if (isPvp) {
      this.players.forEach((r, rid) => {
        if (rid === bot.id || !r.alive || r.invulnTimer > 0.35) return;
        const rMeta = this.playerMeta.get(rid);
        const rStay = rMeta?.stayTime || 0;
        considerFighter(r, rStay, rStay >= 4.5);
      });
    }

    this.enemies.forEach((e, eid) => {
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
      const em = this.enemyMeta.get(eid);
      const eStay = em?.stayTime || 0;
      considerFighter(e, eStay, eStay >= 4.5);
    });

    // 2. Collect nearby swords & XP orbs to keep growing over time
    let nearOrb = null;
    let nearOrbScoreSq = 900 * 900;
    const lowSwords = mySwords <= 3;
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
      const td = Math.sqrt(nearThreatDSq) || 1;
      const awayX = (bx - nearThreat.x) / td;
      const awayY = (by - nearThreat.y) / td;
      sx += awayX * 2.6;
      sy += awayY * 2.6;
      if (nearOrb && nearOrb.kind === 'sword') {
        const ox = nearOrb.x - bx;
        const oy = nearOrb.y - by;
        const od = Math.hypot(ox, oy) || 1;
        if ((ox / od) * awayX + (oy / od) * awayY > 0.15) {
          sx += (ox / od) * 0.9;
          sy += (oy / od) * 0.9;
        }
      }
    } else if (lowSwords && nearOrb) {
      const dx = nearOrb.x - bx;
      const dy = nearOrb.y - by;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      sx += (dx / d) * 1.6;
      sy += (dy / d) * 1.6;
    } else if (nearPrey && (mySwords > (nearPrey.swordCount || 1) || nearPreyDSq < 560 * 560 || bot.isKing || !nearOrb)) {
      const dx = nearPrey.x - bx;
      const dy = nearPrey.y - by;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      sx += (dx / d) * 1.65;
      sy += (dy / d) * 1.65;
    } else if (nearOrb) {
      const dx = nearOrb.x - bx;
      const dy = nearOrb.y - by;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      sx += (dx / d) * 1.4;
      sy += (dy / d) * 1.4;
    } else {
      const pdx = (meta.patrolX ?? bx) - bx;
      const pdy = (meta.patrolY ?? by) - by;
      const patrolSafeLimit = Math.max(180, activeZone - 260);
      const patrolOutOfSafe = Math.hypot(meta.patrolX ?? bx, meta.patrolY ?? by) > patrolSafeLimit;
      if (pdx * pdx + pdy * pdy < 160 * 160 || meta.patrolX == null || patrolOutOfSafe) {
        const ang = Math.random() * Math.PI * 2;
        const maxPatrolDist = Math.max(160, patrolSafeLimit - 60);
        const minPatrolDist = Math.min(350, maxPatrolDist * 0.35);
        const dist = minPatrolDist + Math.random() * Math.max(40, maxPatrolDist - minPatrolDist);
        meta.patrolX = Math.cos(ang) * dist;
        meta.patrolY = Math.sin(ang) * dist;
      }
      const d = Math.hypot(meta.patrolX - bx, meta.patrolY - by) || 1;
      sx += (meta.patrolX - bx) / d;
      sy += (meta.patrolY - by) / d;
    }

    const mSq = sx * sx + sy * sy;
    if (mSq <= 0.0025) return { dirX: 0, dirY: 0 };
    const m = Math.sqrt(mSq);
    return { dirX: sx / m, dirY: sy / m };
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
    const pHasShield = (p.shieldTimer || 0) > 0 || (p.shieldCount || 0) > 0;

    // 1. Player Swords <-> Enemy Swords (head-corner tip collision & solid ring separation)
    this.enemies.forEach((e, eid) => {
      const em = this.enemyMeta.get(eid);
      const bdx = e.x - p.x;
      const bdy = e.y - p.y;
      const centerDist = Math.hypot(bdx, bdy) || 0.001;
      const eg = this._getEnemySwordGeom(e);
      const eOuter = eg.count > 0 ? eg.tipReach : e.radius;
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
        p.x = clamp(p.x - nx * push * pShare, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
        p.y = clamp(p.y - ny * push * pShare, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
        e.x = clamp(e.x + nx * push * eShare, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
        e.y = clamp(e.y + ny * push * eShare, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
      }

      if (count === 0) return;
      const maxReach = tipReach + eOuter + 18;
      if (centerDist > maxReach) return;

      const eStep = eg.count > 0 ? (Math.PI * 2) / eg.count : 0;
      const eAngle = e.orbitAngle || 0;
      const bladeClashR = 7.5 * pScale + 7.5 * eg.eScale;
      const bladeClashRSq = bladeClashR * bladeClashR;
      const bodyR = 11 * pScale + e.radius * 0.8;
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
            // Crisp physical parry bounce right where steel meets steel
            const curDx = e.x - p.x;
            const curDy = e.y - p.y;
            const curDist = Math.hypot(curDx, curDy) || 0.001;
            const nx = curDx / curDist;
            const ny = curDy / curDist;
            const overlap = Math.min(11, Math.max(3, bladeClashR - Math.sqrt(bestDSq) + 1.5));
            const pStronger = pHasShield || count > eg.count;
            const pShare = pHasShield ? 0.08 : pStronger ? 0.2 : count < eg.count ? 0.78 : 0.48;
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
              if (!pHasShield) {
                meta.kbVx -= nx * (pStronger ? 75 : 195);
                meta.kbVy -= ny * (pStronger ? 75 : 195);
              }
              if (em) {
                em.kbVx += nx * (pHasShield ? 95 : pStronger ? 210 : 155);
                em.kbVy += ny * (pHasShield ? 95 : pStronger ? 210 : 155);
              }
              this._damageEnemy(p, meta, e, eid, p.swordDamage, mx, my, hasFire, false);
              meta.hitCooldowns.set(eid, 0.16);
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
            this.fxQueue.push({ t: 'sword_clash', x: Math.round(hx), y: Math.round(hy) });
            this._damageEnemy(p, meta, e, eid, p.swordDamage, hx, hy, hasFire, true);
            meta.hitCooldowns.set(eid, 0.16);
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

        const rHasShield = (rival.shieldTimer || 0) > 0 || (rival.shieldCount || 0) > 0;
        const pdx = rival.x - p.x;
        const pdy = rival.y - p.y;
        const centerDist = Math.hypot(pdx, pdy) || 0.001;
        const rg = this._getPlayerSwordGeom(rival);
        const rOuter = rg.count > 0 ? rg.tipReach : 26 * rg.pScale;
        const minDensity = Math.min(1, Math.min(count, rg.count) / 5);
        const ringRatio = count > 0 && rg.count > 0 ? 0.52 + 0.08 * minDensity : 0.66;
        const outerKeep = Math.max(42, (pOuter + rOuter) * ringRatio);

        if (p.id < rid && centerDist < outerKeep) {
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
          p.x = clamp(p.x - nx * push * pShare * 2, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
          p.y = clamp(p.y - ny * push * pShare * 2, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
          rival.x = clamp(rival.x + nx * push * rShare * 2, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
          rival.y = clamp(rival.y + ny * push * rShare * 2, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
        }

        if (count === 0) return;
        const maxReach = tipReach + rOuter + 18;
        if (centerDist > maxReach) return;

        const rStep = rg.count > 0 ? (Math.PI * 2) / rg.count : 0;
        const rAngle = rival.orbitAngle || 0;
        const bladeClashR = 8 * pScale + 8 * rg.pScale;
        const bladeClashRSq = bladeClashR * bladeClashR;
        const bodyR = hitR * 0.65 + 16 * rg.pScale;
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
              const pGearPower = Math.floor(Math.max(0, (p.swordDamage || 24) - 24) / 16);
              const rGearPower = Math.floor(Math.max(0, (rival.swordDamage || 24) - 24) / 16);
              const pPower = p.swordCount + pGearPower;
              const rPower = rival.swordCount + rGearPower;
              const pStronger =
                (pHasShield && !rHasShield) ||
                (!rHasShield && (pPower > rPower || (pPower === rPower && ((p.level || 1) > (rival.level || 1) || ((p.level || 1) === (rival.level || 1) && (p.swordDamage || 24) > (rival.swordDamage || 24))))));
              const rStronger =
                (rHasShield && !pHasShield) ||
                (!pHasShield && (rPower > pPower || (rPower === pPower && ((rival.level || 1) > (p.level || 1) || ((rival.level || 1) === (p.level || 1) && (rival.swordDamage || 24) > (p.swordDamage || 24))))));
              const pShare = pHasShield && !rHasShield ? 0.08 : rHasShield && !pHasShield ? 0.92 : pStronger ? 0.2 : rStronger ? 0.8 : 0.5;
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

                meta.hitCooldowns.set(rid, 0.15);
                rivalMeta.hitCooldowns.set(p.id, 0.15);

                if (pHasShield && rHasShield) {
                  meta.kbVx -= nx * 145;
                  meta.kbVy -= ny * 145;
                  rivalMeta.kbVx += nx * 145;
                  rivalMeta.kbVy += ny * 145;
                } else if (pHasShield && !rHasShield) {
                  rivalMeta.kbVx += nx * 95;
                  rivalMeta.kbVy += ny * 95;
                  const shieldCleave = Math.max(4, Math.ceil(rival.swordCount * 0.5));
                  this._damagePlayer(p, meta, rival, Math.min(rival.swordCount, shieldCleave), mx, my);
                } else if (rHasShield && !pHasShield) {
                  meta.kbVx -= nx * 95;
                  meta.kbVy -= ny * 95;
                  const shieldCleave = Math.max(4, Math.ceil(p.swordCount * 0.5));
                  this._damagePlayer(rival, rivalMeta, p, Math.min(p.swordCount, shieldCleave), mx, my);
                } else {
                  meta.kbVx -= nx * (pStronger ? 75 : rStronger ? 220 : 165);
                  meta.kbVy -= ny * (pStronger ? 75 : rStronger ? 220 : 165);
                  rivalMeta.kbVx += nx * (rStronger ? 75 : pStronger ? 220 : 165);
                  rivalMeta.kbVy += ny * (rStronger ? 75 : pStronger ? 220 : 165);

                  const gap = Math.abs(p.swordCount - rival.swordCount);
                  if (pStronger) {
                    const baseDrop = gap >= 8 ? 2 : 1;
                    const weakerDrop = Math.min(rival.swordCount, baseDrop);
                    const counterChip = gap < 6 && rival.swordCount >= 2 ? 1 : 0;
                    this._damagePlayer(p, meta, rival, weakerDrop, mx, my);
                    if (counterChip > 0 && rival.swordCount > 0 && p.invulnTimer <= 0 && p.swordCount > 1) {
                      this._damagePlayer(rival, rivalMeta, p, counterChip, mx, my);
                    }
                  } else if (rStronger) {
                    const baseDrop = gap >= 8 ? 2 : 1;
                    const weakerDrop = Math.min(p.swordCount, baseDrop);
                    const counterChip = gap < 6 && p.swordCount >= 2 ? 1 : 0;
                    this._damagePlayer(rival, rivalMeta, p, weakerDrop, mx, my);
                    if (counterChip > 0 && p.swordCount > 0 && rival.invulnTimer <= 0 && rival.swordCount > 1) {
                      this._damagePlayer(p, meta, rival, counterChip, mx, my);
                    }
                  } else if (meta.isMoving && !rivalMeta.isMoving) {
                    this._damagePlayer(p, meta, rival, 1, mx, my);
                  } else if (rivalMeta.isMoving && !meta.isMoving) {
                    this._damagePlayer(rival, rivalMeta, p, 1, mx, my);
                  } else if (p.swordCount > 1 && rival.swordCount > 1) {
                    this._damagePlayer(p, meta, rival, 1, mx, my);
                    if (rival.swordCount > 0) {
                      this._damagePlayer(rival, rivalMeta, p, 1, mx, my);
                    }
                  } else if (p.isKing && !rival.isKing) {
                    this._damagePlayer(p, meta, rival, 1, mx, my);
                  } else {
                    this._damagePlayer(rival, rivalMeta, p, 1, mx, my);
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
              this.fxQueue.push({ t: 'sword_clash', x: Math.round(hx), y: Math.round(hy) });
              meta.hitCooldowns.set(rid, 0.16);
              if (rHasShield) {
                const curDist = Math.hypot(rival.x - p.x, rival.y - p.y) || 0.001;
                const nx = (rival.x - p.x) / curDist;
                const ny = (rival.y - p.y) / curDist;
                if (!pHasShield) {
                  meta.kbVx -= nx * 165;
                  meta.kbVy -= ny * 165;
                }
              } else {
                const gap = Math.max(0, p.swordCount - rival.swordCount);
                const drop = pHasShield ? rival.swordCount : Math.min(rival.swordCount, gap >= 7 ? 2 : 1);
                this._damagePlayer(p, meta, rival, drop, hx, hy);
              }
              collided = true;
            }
          }
        }
      });
    }
  }

  _stepWeaponTimers() {
    // Combat requires direct physical blade or body contact; no off-range auto-strikes.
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
    const enemyWeakened = (em?.stayTime || 0) >= 4.5;
    const attackerHasShield = (attacker.shieldTimer || 0) > 0 || (attacker.shieldCount || 0) > 0;
    const gearSwordBonus = Math.floor(Math.max(0, (attacker.swordDamage || 24) - 24) / 14);
    const isCrit = Boolean(forceCrit || attackerHasShield || (attackerMeta && Math.random() < (attackerMeta.critChance || 0.1)));
    const effectiveAttackerSwords = attacker.swordCount + gearSwordBonus + (enemyWeakened ? 2 : 0);

    if (!attackerHasShield && !enemyWeakened && enemy.swordCount >= effectiveAttackerSwords) {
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
        const chip = Math.min(enemy.swordCount, (attacker.swordCount >= 12 || gearSwordBonus >= 1 ? 2 : 1) + (isCrit ? 1 : 0));
        enemy.swordCount = Math.max(0, enemy.swordCount - chip);
        enemy.hp = enemy.swordCount;
        this.fxQueue.push({ t: 'dmg', x: hx, y: hy, v: `-${chip}⚔`, c: isCrit ? 1 : 0 });
        if (enemy.swordCount <= 0) {
          this._killEnemy(attacker, enemy, eid);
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

    const dx = enemy.x - attacker.x;
    const dy = enemy.y - attacker.y;
    const d = Math.hypot(dx, dy) || 1;
    const kbSpeed = enemy.isBoss ? 105 : attackerHasShield ? 95 : 210;
    if (em) {
      em.kbVx += (dx / d) * kbSpeed;
      em.kbVy += (dy / d) * kbSpeed;
    }

    if (applyBurn && em) {
      enemy.burning = true;
      em.burnTimer = 2.5;
      em.burnOwnerId = attacker.id;
    }

    this.fxQueue.push({ t: 'dmg', x: hx, y: hy, v: `-${drop}⚔`, c: isCrit ? 1 : 0 });

    if (!attackerHasShield && !forceCrit && !enemyWeakened && rawGap < 6 && prevEnemySwords >= 2 && attacker.swordCount > 1 && attacker.invulnTimer <= 0) {
      this._scatterPlayerSwords(attacker, attackerMeta, enemy, { mutualChip: true });
    }

    if (enemy.swordCount <= 0) {
      this._killEnemy(attacker, enemy, eid);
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
    const attackerIsPlayer = Boolean(attacker && this.players.has(attacker.id));
    const rewardScore = wasKing ? 500 : enemy.isBoss ? 500 : 40 + remainingSwords * 10;
    const rewardCoins = wasKing ? 45 : enemy.isBoss ? 40 : 4;
    if (attackerIsPlayer) {
      attacker.kills += 1;
      attacker.score += rewardScore;
      attacker.coins += rewardCoins;
    }
    this.fxQueue.push({ t: 'clash', x: enemy.x, y: enemy.y, win: 1 });

    this._scatterSwords(enemy.x, enemy.y, Math.min(6, remainingSwords), 55, 155, enemy.swordSkin || 'iron_broadsword');

    if (enemy.isBoss) {
      if (attackerIsPlayer) attacker.bossKills += 1;
      this.bossAlert = '';
      this.fxQueue.push({ t: 'boss_die', x: enemy.x, y: enemy.y, killer: attacker?.name || 'Rival' });
      for (let i = 0; i < 6; i++) {
        this._spawnOrb('coin_large', enemy.x + (Math.random() - 0.5) * 95, enemy.y + (Math.random() - 0.5) * 95, 15);
      }
    } else {
      const dropLarge = Math.random() < 0.25;
      this._spawnOrb(dropLarge ? 'coin_large' : 'coin', enemy.x + (Math.random() - 0.5) * 34, enemy.y + (Math.random() - 0.5) * 34, dropLarge ? 15 : 6);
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
        killerId: attacker.id,
        killer: attacker.name || 'Blade Rival',
        victim: enemyDisplayName,
        isBoss: Boolean(enemy.isBoss),
        isKing: wasKing,
        badge: streak?.combo >= 2 || streak?.isFirstBlood || enemy.isBoss || wasKing ? streak?.title : '',
        msg: '',
      });
    } else {
      if (attacker && this.enemies.has(attacker.id)) {
        this._collectEnemySword(attacker);
        if (wasKing) {
          this._crownEnemy(attacker);
          this.regicideUntil = this.matchTime + 4.0;
          this.fxQueue.push({ t: 'boss_spawn', name: attacker.name });
        }
      }
      this.fxQueue.push({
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

  _damagePlayer(attacker, attackerMeta, victim, dropCountInput, hx, hy) {
    if (!victim.alive || victim.invulnTimer > 0) return;

    victim.invulnTimer = 0.14;
    const victimMeta = this.playerMeta.get(victim.id);
    if ((victim.shieldTimer || 0) > 0 || (victim.shieldCount || 0) > 0) {
      victim.invulnTimer = 0.16;
      this.fxQueue.push({ t: 'sword_clash', x: Math.round(hx), y: Math.round(hy) });
      if (attacker && victimMeta) {
        const dx = victim.x - attacker.x;
        const dy = victim.y - attacker.y;
        const d = Math.hypot(dx, dy) || 1;
        victimMeta.kbVx += (dx / d) * 140;
        victimMeta.kbVy += (dy / d) * 140;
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
      victim.weaponsCsv = Object.entries(victimMeta.weapons).map(([k, v]) => `${k}:${v}`).join(',');
    }
    this._recalcPlayerScale(victim);

    if (drop > 0) {
      this._scatterSwords(victim.x, victim.y, drop, 120 * victim.scale, 210 * victim.scale, victim.skinId || 'default');
    }

    this.fxQueue.push({ t: 'dmg', x: hx, y: hy, v: `-${drop}⚔`, c: attackerHasShield ? 1 : 2 });

    if (attacker && victimMeta) {
      const dx = victim.x - attacker.x;
      const dy = victim.y - attacker.y;
      const d = Math.hypot(dx, dy) || 1;
      const kbForce = attackerHasShield ? 95 : attacker.swordCount > victim.swordCount ? 185 : 220;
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

      this.fxQueue.push({
        t: 'player_death',
        x: victim.x,
        y: victim.y,
        isLocal: victim.id === this.localId,
        victimId: victim.id,
      });

      if (victim.id === this.localId && !this.isDemo) {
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
          canRespawn: Math.max(0, MATCH_DURATION_SECONDS - this.matchTime) > FINAL_SHOWDOWN_REMAINING_SECONDS,
        });
      }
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
    this.fxQueue.push({ t: 'dmg', x: victim.x, y: victim.y - 16, v: lost > 0 ? `-${lost}⚔ ZONE` : 'OUTSIDE ZONE', c: 2 });
    this.fxQueue.push({
      t: 'kill_feed',
      killerId: 'safe_zone',
      killer: 'Safe Zone',
      victim: victimDisplayName,
      isPvp: false,
      isKing: wasKing,
      badge: 'ZONE',
      msg: '',
    });
    this.fxQueue.push({
      t: 'player_death',
      x: victim.x,
      y: victim.y,
      isLocal: victim.id === this.localId,
      victimId: victim.id,
    });
    if (wasKing) {
      this.nextKingTime = Math.min(this.nextKingTime, this.matchTime + 6);
    }
    victim.respawnTimer = Number((2 + Math.random() * 3).toFixed(2));
    if (victim.id === this.localId) {
      this.onKilled?.({
        killerId: 'safe_zone',
        killerName: 'Safe Zone',
        killerCharacterId: victim.characterId || 'crimson_knight',
        killerSkinId: victim.skinId || 'molten_edge',
        deathMessage: 'Lost all swords outside the Safe Zone!',
        survivalTime: Math.floor(this.matchTime),
        kills: victim.kills,
        bossKills: victim.bossKills,
        pvpKills: victim.pvpKills,
        score: victim.score,
        coins: victim.coins,
        canRespawn: Math.max(0, MATCH_DURATION_SECONDS - this.matchTime) > FINAL_SHOWDOWN_REMAINING_SECONDS,
      });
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
      if (choice.stat === 'range') p.swordRange = Math.min(Math.round(96 + Math.max(0, (p.scale || 1) - 1) * 36), Math.round(p.swordRange * 1.04));
      if (choice.stat === 'speed') meta.speed = Math.min(480, Math.round(meta.speed * 1.12));
    }
    p.weaponsCsv = Object.entries(meta.weapons).map(([k, v]) => `${k}:${v}`).join(',');
  }

  _recalcPlayerScale(p) {
    const meta = this.playerMeta.get(p.id);
    const rangeBonus = meta?.swordRangeBonus || 0;
    const lvl = Math.max(1, p.level || 1);
    const growthTier = Math.floor(lvl / 5);
    p.scale = Math.min(2.2, Number((1 + growthTier * 0.16).toFixed(3)));
    const minOrbit = Math.round(30 * p.scale + 16);
    const maxRange = Math.round(96 + rangeBonus + Math.max(0, p.scale - 1) * 36);
    p.swordRange = Math.min(maxRange, Math.max(minOrbit, Math.round(46 + rangeBonus + (p.swordCount || 2) * 0.65 + growthTier * 5)));
  }

  _spawnOrb(kind, x, y, value, ttl = 0) {
    if (this.orbs.size >= 320 && kind !== 'sword') return;
    if (this.orbs.size >= 520) return;
    const activeSafeR = Math.max(200, this.safeRadius || ARENA_RADIUS);
    const maxAllowedR = Math.max(110, Math.min(ARENA_RADIUS - 40, activeSafeR - 55));
    let ox = x;
    let oy = y;
    const d = Math.hypot(ox, oy);
    if (d > maxAllowedR) {
      const s = maxAllowedR / d;
      ox *= s;
      oy *= s;
    }
    const id = `lo_${this.nextId++}`;
    this.orbs.set(id, {
      id,
      kind,
      x: ox,
      y: oy,
      value,
      ttl: ttl > 0 ? ttl : 0,
    });
  }

  _scatterSwords(x, y, count, minDist = 65, maxDist = 145, skinId = null) {
    if (count <= 0) return;
    const activeSafeR = Math.max(200, this.safeRadius || ARENA_RADIUS);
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
    if (pts.length > 0) {
      this.fxQueue.push({ t: 'scatter_swords', ox: Math.round(x), oy: Math.round(y), pts, skinId });
    }
  }

  _scatterPlayerSwords(p, meta, enemy, opts = {}) {
    const isStationaryHit = Boolean(opts.stationaryHit);
    const isMutualChip = Boolean(opts.mutualChip);
    if (!isStationaryHit && p.invulnTimer > 0) return;
    if (isStationaryHit && p.invulnTimer > 1.0) return;

    p.invulnTimer = isStationaryHit ? 0.18 : 0.16;

    if ((p.shieldTimer || 0) > 0 || (p.shieldCount || 0) > 0) {
      this.fxQueue.push({ t: 'sword_clash', x: Math.round(p.x), y: Math.round(p.y - 16) });
      if (enemy) {
        const dx = p.x - enemy.x;
        const dy = p.y - enemy.y;
        const d = Math.hypot(dx, dy) || 1;
        const em = this.enemyMeta.get(enemy.id);
        if (em) {
          em.kbVx -= (dx / d) * 180;
          em.kbVy -= (dy / d) * 180;
        }
      }
      return;
    }

    const diff = Math.max(1, (enemy?.swordCount || p.swordCount) - p.swordCount + 1);
    const weakPenalty = (meta?.stayTime || 0) >= 4.5 ? 1 : 0;
    const maxDrop = isMutualChip ? 1 : isStationaryHit ? 1 + weakPenalty : Math.min(3, (diff >= 10 ? 2 : 1) + weakPenalty);
    const dropCount = Math.min(p.swordCount, maxDrop);

    if (dropCount > 0) {
      p.swordCount = Math.max(0, p.swordCount - dropCount);
      p.hp = p.swordCount;
      p.maxHp = Math.max(1, p.swordCount);
      this._recalcPlayerScale(p);
      meta.weapons.orbit = p.swordCount;
      p.weaponsCsv = Object.entries(meta.weapons).map(([k, v]) => `${k}:${v}`).join(',');
      this._scatterSwords(p.x, p.y, dropCount, 125 * p.scale, 205 * p.scale, p.skinId || 'default');
      this.fxQueue.push({ t: 'dmg', x: p.x, y: p.y - 14, v: `-${dropCount}⚔`, c: 2 });
    }

    if (enemy && !isMutualChip) {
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
    if (!isMutualChip) {
      this.fxQueue.push({ t: 'clash', x: p.x, y: p.y, win: 0 });
    }

    if (p.swordCount <= 0) {
      this._triggerClashDeath(p, enemy || { id: 'monster', kind: 'crimson_knight', swordCount: 1, isBoss: false });
    }
  }

  _collectSword(p, meta) {
    if (p.swordCount < 30) {
      p.swordCount += 1;
      p.hp = p.swordCount;
      p.maxHp = Math.max(1, p.swordCount);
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
      e.swordRange = e.isBoss ? Math.min(96, Math.round(64 + e.swordCount * 0.75)) : Math.min(82, Math.round(46 + e.swordCount * 0.65));
      e.scale = Math.min(1.5, (e.isBoss ? 1.45 : 1) + (e.swordCount - 1) * 0.02);
    }
    e.swordOrbitSpeed = Math.min(8.8, Number((e.swordOrbitSpeed + 0.12).toFixed(2)));
  }

  _getMaxEnemiesForLevel(level) {
    if (level <= 1) return 1;
    if (level === 2) return 2;
    if (level === 3) return 3;
    return Math.min(4, level);
  }

  _stepSpawning(dt, swordOrbsCount, coinOrbsCount = 0, shieldOrbsCount = 0, potionOrbsCount = 0) {
    const local = this.players.get(this.localId);
    if (!local) return;
    if (this.isDemo) {
      this.swordSpawnTimer -= dt;
      if (this.swordSpawnTimer <= 0) {
        this.swordSpawnTimer = 0.9;
        const maxR = 820;
        const minR = 110;
        if (swordOrbsCount < 45) {
          const toSpawn = Math.min(8, 45 - swordOrbsCount);
          for (let i = 0; i < toSpawn; i++) {
            const ang = Math.random() * Math.PI * 2;
            const r = minR + Math.sqrt(Math.random()) * (maxR - minR);
            this._spawnOrb('sword', Math.cos(ang) * r, Math.sin(ang) * r, 1);
          }
        }
        if (coinOrbsCount < 24) {
          const toSpawnC = Math.min(5, 24 - coinOrbsCount);
          for (let i = 0; i < toSpawnC; i++) {
            const ang = Math.random() * Math.PI * 2;
            const r = minR + Math.sqrt(Math.random()) * (maxR - minR);
            const isLarge = Math.random() < 0.3;
            this._spawnOrb(isLarge ? 'coin_large' : 'coin', Math.cos(ang) * r, Math.sin(ang) * r, isLarge ? 15 : 5);
          }
        }
        if (shieldOrbsCount < 4) {
          const ang = Math.random() * Math.PI * 2;
          const r = 160 + Math.random() * 520;
          this._spawnOrb('shield', Math.cos(ang) * r, Math.sin(ang) * r, 1);
        }
        if (potionOrbsCount < 4) {
          const ang = Math.random() * Math.PI * 2;
          const r = 160 + Math.random() * 520;
          this._spawnOrb('speed_potion', Math.cos(ang) * r, Math.sin(ang) * r, 1);
        }
      }
      // Keep 2 quick AI guard enemies in demo theater for extra liveliness
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0 && this.enemies.size < 2) {
        this.spawnTimer = 2.4;
        const ang = Math.random() * Math.PI * 2;
        const r = 340 + Math.random() * 340;
        const charSkin = CHARACTERS[Math.floor(Math.random() * CHARACTERS.length)].id;
        this._spawnEnemy(charSkin, Math.cos(ang) * r, Math.sin(ang) * r, false, 1);
      }
      return;
    }

    // Scale threat over elapsed matchTime as well as local level so camping in place grows dangerous
    const timeThreat = 1 + Math.floor(this.matchTime / 20);
    const threatLevel = Math.max(1, local.level || 1, timeThreat);

    this.swordSpawnTimer -= dt;
    if (this.swordSpawnTimer <= 0) {
      this.swordSpawnTimer = 0.75;
      const activeSafeR = Math.max(220, this.safeRadius || ARENA_RADIUS);
      const swordOuterR = Math.max(160, Math.min(ARENA_RADIUS - 120, activeSafeR - 95));
      const coinOuterR = Math.max(160, Math.min(ARENA_RADIUS - 140, activeSafeR - 110));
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
      if (coinOrbsCount < 105) {
        const toSpawnCoins = Math.min(6, 105 - coinOrbsCount);
        for (let i = 0; i < toSpawnCoins; i++) {
          const ang = Math.random() * Math.PI * 2;
          const r = minRingR + Math.sqrt(Math.random()) * Math.max(40, coinOuterR - minRingR);
          const isLarge = Math.random() < 0.28;
          this._spawnOrb(isLarge ? 'coin_large' : 'coin', Math.cos(ang) * r, Math.sin(ang) * r, isLarge ? 15 : 5);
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
    const speedMult = 1 + Math.min(0.42, (threatLevel - 1) * 0.035);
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
      swordRange: isBoss ? Math.min(96, Math.round(64 + initialSwords * 0.75)) : Math.min(82, Math.round(46 + initialSwords * 0.65)),
      shieldCount: 0,
      shieldTimer: 0,
      speedBoostTimer: 0,
      orbitAngle: Math.random() * Math.PI * 2,
      burning: false,
      telegraphTimer: 0,
      telegraphX: 0,
      telegraphY: 0,
      telegraphRadius: 0,
    });
    const baseSpeed = isBoss ? 158 : 185;
    const patrolMaxR = Math.max(180, Math.min(ARENA_RADIUS - 200, (this.safeRadius || ARENA_RADIUS) - 180));
    this.enemyMeta.set(id, {
      speed: Math.round(baseSpeed * speedMult),
      vx: 0,
      vy: 0,
      damage: isBoss ? Math.round(22 * ws) : Math.round(12 * ws),
      burnTimer: 0,
      burnTick: 0,
      burnOwnerId: null,
      attackCooldown: 0,
      kbVx: 0,
      kbVy: 0,
      coinCharge: 0,
      bossAbilityTimer: 4.5,
      anchorX: x,
      anchorY: y,
      stayTime: 0,
      drainTimer: 0,
      patrolX: clamp(x + (Math.random() - 0.5) * 900, -patrolMaxR, patrolMaxR),
      patrolY: clamp(y + (Math.random() - 0.5) * 900, -patrolMaxR, patrolMaxR),
      targetSwordCount: Math.max(initialSwords + 1, Math.min(14, threatLevel + 1)),
      hitCooldowns: new Map(),
    });
  }

  _stepEnemies(dt, alivePlayers, swordOrbs, coinOrbs = []) {
    this.enemies.forEach((e, eid) => {
      const em = this.enemyMeta.get(eid);
      if (!em) return;
      if (em.attackCooldown > 0) em.attackCooldown -= dt;
      if ((e.speedBoostTimer || 0) > 0) e.speedBoostTimer = Math.max(0, e.speedBoostTimer - dt);
      if (em.hitCooldowns) {
        em.hitCooldowns.forEach((cd, key) => {
          if (cd - dt <= 0) em.hitCooldowns.delete(key);
          else em.hitCooldowns.set(key, cd - dt);
        });
      }

      const enemyWeakened = (em.stayTime || 0) >= 4.5;
      e.orbitAngle = (e.orbitAngle + e.swordOrbitSpeed * (enemyWeakened ? 0.35 : 1) * dt) % (Math.PI * 2);

      if (em.burnTimer > 0) {
        em.burnTimer -= dt;
        if (em.burnTimer <= 0) e.burning = false;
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

      let nearestThreat = null;
      let bestThreatDSq = 540 * 540;
      let nearestPrey = null;
      let bestPreyDSq = Infinity;
      const detectRangeSq = 1050 * 1050;
      const eSwords = e.swordCount || 1;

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

      this.enemies.forEach((other, otherId) => {
        if (otherId === eid) return;
        const oStay = this.enemyMeta.get(otherId)?.stayTime || 0;
        evaluateFighter(other, oStay, true);
      });

      const nearLoot = nearSword || nearCoin;
      const bestLootDSq = nearSword ? bestSwordDSq : bestCoinDSq;
      const activeSafeLimit = this.isDemo
        ? 850
        : Math.max(180, Math.min(ARENA_RADIUS - 160, (this.safeRadius || ARENA_RADIUS) - 140));
      const shouldEscape = Boolean(nearestThreat);
      const closeDuel = Boolean(!shouldEscape && nearestPrey && bestPreyDSq < 250 * 250 && (eSwords >= 2 || eSwords >= (nearestPrey.swordCount || 1)));
      const shouldSeekLoot =
        !shouldEscape &&
        !closeDuel &&
        nearLoot &&
        (!nearestPrey || eSwords < em.targetSwordCount || (eSwords <= (nearestPrey.swordCount || 1) && bestLootDSq < bestPreyDSq * 0.81));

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
        moveTarget = shouldSeekLoot ? nearLoot : nearestPrey;
      }

      if (!moveTarget) {
        const pdx = (em.patrolX ?? ex) - ex;
        const pdy = (em.patrolY ?? ey) - ey;
        const patrolOut = Math.hypot(em.patrolX ?? ex, em.patrolY ?? ey) > activeSafeLimit;
        if (pdx * pdx + pdy * pdy < 160 * 160 || em.patrolX == null || patrolOut) {
          const ang = Math.random() * Math.PI * 2;
          const maxDist = Math.max(150, activeSafeLimit - 40);
          const minDist = Math.min(350, maxDist * 0.35);
          const dist = minDist + Math.random() * Math.max(40, maxDist - minDist);
          em.patrolX = Math.cos(ang) * dist;
          em.patrolY = Math.sin(ang) * dist;
        }
        moveTarget = { x: em.patrolX, y: em.patrolY };
      }

      if (moveTarget) {
        const dx = moveTarget.x - ex;
        const dy = moveTarget.y - ey;
        const d = Math.sqrt(dx * dx + dy * dy) || 1;
        const eExtraBlades = Math.max(0, (e.swordCount || 1) - 1);
        const eSizeSlow = Math.max(0.68, 1 / (1 + eExtraBlades * 0.025 + Math.max(0, (e.scale || 1) - 1) * 0.16));
        const ePotionMult = (e.speedBoostTimer || 0) > 0 ? 1.48 : 1;
        let moveX = dx / d;
        let moveY = dy / d;
        // Smooth continuous close-range circle-strafe weaving during duels
        if (!shouldEscape && !shouldSeekLoot && nearestPrey && d < 185 && e.swordCount > 0) {
          const strafePhase = this.matchTime * 2.2 + (eid.charCodeAt(eid.length - 1) || 1);
          const strafeAmt = 0.36 * Math.sin(strafePhase);
          const perpX = -moveY * strafeAmt;
          const perpY = moveX * strafeAmt;
          const len = Math.hypot(moveX + perpX, moveY + perpY) || 1;
          moveX = (moveX + perpX) / len;
          moveY = (moveY + perpY) / len;
        }
        const targetSpeed = em.speed * eSizeSlow * ePotionMult;
        const targetVx = moveX * targetSpeed;
        const targetVy = moveY * targetSpeed;
        const eAccel = 1 - Math.exp(-8.5 * dt);
        em.vx = (em.vx || 0) + (targetVx - (em.vx || 0)) * eAccel;
        em.vy = (em.vy || 0) + (targetVy - (em.vy || 0)) * eAccel;
        e.x += em.vx * dt;
        e.y += em.vy * dt;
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

      // Anti-camping tracker for enemies (no sword drain)
      const enemyMovedDist = Math.hypot(e.x - (em.anchorX ?? e.x), e.y - (em.anchorY ?? e.y));
      if (enemyMovedDist < 48) {
        em.stayTime = (em.stayTime || 0) + dt;
      } else {
        em.anchorX = e.x;
        em.anchorY = e.y;
        em.stayTime = 0;
        em.drainTimer = 0;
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
        const ringKeep = Math.max(38, (pOuter + eOuter) * (pg.count > 0 && eg.count > 0 ? 0.50 + 0.08 * minDensity : 0.64));
        if (dist < ringKeep) {
          const nx = dx / dist;
          const ny = dy / dist;
          const push = Math.min((ringKeep - dist) * 0.34, 8);
          e.x = clamp(e.x - nx * push, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
          e.y = clamp(e.y - ny * push, -ARENA_RADIUS + 32, ARENA_RADIUS - 32);
        }

        const collisionDist = e.radius * 0.85 + 18 * p.scale;
        if (dist < collisionDist) {
          const pMeta = this.playerMeta.get(p.id);
          if (!pMeta) continue;
          if (!pMeta.isMoving) {
            if (em.attackCooldown <= 0) {
              em.attackCooldown = 0.48;
              this._scatterPlayerSwords(p, pMeta, e, { stationaryHit: true, rawDmg: em.damage });
            }
          } else if (e.swordCount < p.swordCount && !pMeta.hitCooldowns.has(eid)) {
            const mx = Math.round((p.x + e.x) * 0.5);
            const my = Math.round((p.y + e.y) * 0.5);
            this.fxQueue.push({ t: 'sword_clash', x: mx, y: my });
            this._damageEnemy(p, pMeta, e, eid, p.swordDamage, mx, my, (pMeta.weapons.fire || 0) > 0, true);
            pMeta.hitCooldowns.set(eid, 0.18);
          } else if (e.swordCount >= p.swordCount) {
            this._scatterPlayerSwords(p, pMeta, e, { rawDmg: em.damage });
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
    this.fxQueue.push({ t: 'dmg', x: Math.round(hx), y: Math.round(hy), v: `-${drop}⚔`, c: 0 });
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
    this.fxQueue.push({ t: 'sword_clash', x: Math.round(mx), y: Math.round(my) });

    const dx = eB.x - eA.x;
    const dy = eB.y - eA.y;
    const d = Math.hypot(dx, dy) || 1;
    const nx = dx / d;
    const ny = dy / d;

    if (eA.swordCount === eB.swordCount) {
      emA.kbVx -= nx * 165;
      emA.kbVy -= ny * 165;
      emB.kbVx += nx * 165;
      emB.kbVy += ny * 165;
      if (eA.swordCount > 1 && eB.swordCount > 1) {
        this._applyEnemySwordChip(eA, eidA, eB, 1, mx, my);
        if (this.enemies.has(eidB)) {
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
    const winnerMeta = aWins ? emA : emB;
    const loser = aWins ? eB : eA;
    const loserId = aWins ? eidB : eidA;
    const loserMeta = aWins ? emB : emA;
    const dir = aWins ? 1 : -1;

    winnerMeta.kbVx -= nx * dir * 85;
    winnerMeta.kbVy -= ny * dir * 85;
    loserMeta.kbVx += nx * dir * 205;
    loserMeta.kbVy += ny * dir * 205;

    const gap = Math.max(1, winner.swordCount - loser.swordCount);
    const weakBonus = (loserMeta?.stayTime || 0) >= 4.5 ? 1 : 0;
    const bodyBonus = bodyBonusTarget === loserId ? 1 : 0;
    const rawDrop = Math.min(3, (gap >= 8 ? 2 : 1) + (bodyBonus || weakBonus ? 1 : 0));
    const loserDrop = Math.min(loser.swordCount, rawDrop);
    const loserSwordsBefore = loser.swordCount;

    this._applyEnemySwordChip(loser, loserId, winner, loserDrop, mx, my);
    if (gap < 8 && loserSwordsBefore >= 2 && winner.swordCount > 1 && this.enemies.has(winnerId)) {
      this._applyEnemySwordChip(winner, winnerId, loser, 1, mx, my);
    }
  }

  _stepEnemyVsEnemyCombat() {
    const entries = Array.from(this.enemies.entries());
    const n = entries.length;
    if (n < 2) return;

    for (let i = 0; i < n; i++) {
      const [eidA, eA] = entries[i];
      if (!this.enemies.has(eidA)) continue;
      const emA = this.enemyMeta.get(eidA);
      if (!emA) continue;

      const egA = this._getEnemySwordGeom(eA);
      const outerA = egA.count > 0 ? egA.tipReach : eA.radius;
      const stepA = egA.count > 0 ? (Math.PI * 2) / egA.count : 0;
      const angA0 = eA.orbitAngle || 0;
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
        if (!this.enemies.has(eidA) || !this.enemies.has(eidB)) continue;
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
        const angB0 = eB.orbitAngle || 0;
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

        if (!collided && !onCooldown && this.enemies.has(eidA) && this.enemies.has(eidB)) {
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

        if (!collided && !onCooldown && this.enemies.has(eidA) && this.enemies.has(eidB)) {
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
    this.fxQueue.push({ t: 'player_death', x: p.x, y: p.y, isLocal: p.id === this.localId, victimId: p.id });

    if (p.id === this.localId && !this.isDemo) {
      const charInfo = CHARACTERS.find((c) => c.id === enemy.kind) || CHARACTERS[0];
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
        canRespawn: Math.max(0, MATCH_DURATION_SECONDS - this.matchTime) > FINAL_SHOWDOWN_REMAINING_SECONDS,
      });
    }
  }

  _concludeMatch(alivePlayers = []) {
    if (this.phase === 'ended') return;
    this.phase = 'ended';

    const candidates = alivePlayers.length > 0 ? alivePlayers : Array.from(this.players.values());
    let winner = null;
    let bestWeight = -Infinity;
    for (const cand of candidates) {
      const w = (cand.swordCount || 0) * 1000 + (cand.level || 1) * 500 + (cand.kills || 0) * 200 + (cand.score || 0);
      if (w > bestWeight) {
        bestWeight = w;
        winner = cand;
      }
    }

    const lp = this.players.get(this.localId);
    const reason = alivePlayers.length <= 1 ? 'last_survivor' : 'time_limit';
    this.onMatchEnded?.({
      matchTime: this.matchTime,
      winnerId: winner?.id || '',
      winnerName: winner?.name || 'Blade Champion',
      winnerCharacterId: winner?.characterId || 'crimson_knight',
      isVictory: Boolean(winner && winner.id === this.localId),
      reason,
      score: lp?.score || 0,
      kills: lp?.kills || 0,
      bossKills: lp?.bossKills || 0,
      pvpKills: lp?.pvpKills || 0,
      coins: lp?.coins || 0,
      survivalTime: Math.floor(this.matchTime),
    });
  }
}
