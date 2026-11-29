import Phaser from 'phaser';
import { soundEngine } from '../audio/SoundEngine.js';
import { ARENA_MAPS, ARENA_RADIUS } from '../data/gameConfig.js';
import { multiplayerClient } from '../multiplayer/MultiplayerClient.js';
import { DamageTextPool, ParticlePool } from '../systems/ObjectPool.js';
import { generateGameTextures } from '../systems/TextureGenerator.js';

export class ArenaScene extends Phaser.Scene {
  constructor() {
    super({ key: 'ArenaScene' });
    this.bridge = null;
    this.playerViews = new Map();
    this.enemyViews = new Map();
    this.orbViews = new Map();
    this.projViews = new Map();
    this.ambientMotes = [];
    this.lastHudEmit = 0;
    this.shakeTrauma = 0;
    this.joystick = { active: false, pointerId: null, originX: 0, originY: 0, dx: 0, dy: 0 };
    this.wasBossActive = false;
  }

  init(data) {
    this.bridge = data?.bridge || this.registry?.get('bridge') || null;
  }

  create() {
    generateGameTextures(this);

    const mapId = this.bridge?.getMapId?.() || 'forest';
    const mapCfg = ARENA_MAPS.find((m) => m.id === mapId) || ARENA_MAPS[0];
    this.mapCfg = mapCfg;

    this.cameras.main.setBackgroundColor(mapCfg.bgPrimary);

    // Painted tiling arena ground
    this.ground = this.add.tileSprite(0, 0, ARENA_RADIUS * 2.4, ARENA_RADIUS * 2.4, `tile_${mapCfg.id}`);
    this.ground.setDepth(0);

    // Arena circular boundary & danger glow
    const borderG = this.add.graphics();
    borderG.setDepth(5);
    borderG.lineStyle(18, mapCfg.borderColor, 0.2);
    borderG.strokeCircle(0, 0, ARENA_RADIUS);
    borderG.lineStyle(4, mapCfg.borderColor, 0.85);
    borderG.strokeCircle(0, 0, ARENA_RADIUS);

    // Center arena rune emblem
    const runeG = this.add.graphics();
    runeG.setDepth(2);
    runeG.lineStyle(2, mapCfg.accentHex, 0.25);
    runeG.strokeCircle(0, 0, 140);
    runeG.strokeCircle(0, 0, 260);

    // Graphics layer for boss telegraphs, lightning chains, and blast rings
    this.fxGraphics = this.add.graphics();
    this.fxGraphics.setDepth(70);
    this.transientRings = [];
    this.transientBolts = [];

    // Virtual joystick graphics (screen-space via setScrollFactor(0))
    this.joyGraphics = this.add.graphics();
    this.joyGraphics.setScrollFactor(0);
    this.joyGraphics.setDepth(200);

    // Object pools
    this.dmgPool = new DamageTextPool(this, 65);
    this.particlePool = new ParticlePool(this, 160);

    // Ambient map particles
    for (let i = 0; i < 36; i++) {
      const mote = this.add.image(
        (Math.random() - 0.5) * ARENA_RADIUS * 1.6,
        (Math.random() - 0.5) * ARENA_RADIUS * 1.6,
        'particle_spark'
      );
      mote.setDepth(80);
      mote.setTint(mapCfg.glowHex);
      mote.setAlpha(0.32);
      mote.setScale(0.28 + Math.random() * 0.3);
      this.ambientMotes.push({
        sprite: mote,
        vx: (Math.random() - 0.5) * 26,
        vy: mapCfg.ambientType === 'snow' ? 28 + Math.random() * 20 : (Math.random() - 0.5) * 26,
      });
    }

    // Keyboard & Pointer controls
    this.cursors = this.input.keyboard.createCursorKeys();
    this.wasd = this.input.keyboard.addKeys('W,A,S,D,ESC');

    this.input.keyboard.on('keydown-ESC', () => {
      this.bridge?.onTogglePause?.();
    });

    this.input.on('pointerdown', (pointer) => {
      soundEngine.unlock();
      if (this.joystick.active) return;
      this.joystick.active = true;
      this.joystick.pointerId = pointer.id;
      this.joystick.originX = pointer.x;
      this.joystick.originY = pointer.y;
      this.joystick.dx = 0;
      this.joystick.dy = 0;
    });

    this.input.on('pointermove', (pointer) => {
      if (!this.joystick.active || pointer.id !== this.joystick.pointerId) return;
      const dx = pointer.x - this.joystick.originX;
      const dy = pointer.y - this.joystick.originY;
      const maxDist = 56;
      const dist = Math.hypot(dx, dy);
      if (dist > 4) {
        const clamped = Math.min(dist, maxDist);
        this.joystick.dx = (dx / dist) * (clamped / maxDist);
        this.joystick.dy = (dy / dist) * (clamped / maxDist);
      } else {
        this.joystick.dx = 0;
        this.joystick.dy = 0;
      }
    });

    const releaseJoy = (pointer) => {
      if (this.joystick.active && pointer.id === this.joystick.pointerId) {
        this.joystick.active = false;
        this.joystick.pointerId = null;
        this.joystick.dx = 0;
        this.joystick.dy = 0;
      }
    };
    this.input.on('pointerup', releaseJoy);
    this.input.on('pointerupoutside', releaseJoy);

    // Subscribe to FX messages from server or local sim
    this._unsubFx = multiplayerClient.on('fx', (batch) => this.handleFxBatch(batch));
    if (this.bridge) {
      this.bridge.attachScene(this);
    }

    this.events.once('shutdown', () => {
      this._unsubFx?.();
    });
  }

  handleFxBatch(batch) {
    if (!Array.isArray(batch)) return;
    const reduced = Boolean(this.bridge?.isReducedParticles?.());
    for (const fx of batch) {
      if (fx.t === 'dmg') {
        this.dmgPool.spawn(fx.x, fx.y, fx.v, fx.c);
        this.particlePool.burst(fx.x, fx.y, fx.c === 1 ? 0xfbbf24 : fx.c === 2 ? 0xef4444 : 0xf97316, fx.c === 1 ? 8 : 4, 140, reduced);
        if (fx.c === 1) {
          soundEngine.play('crit');
          this.shakeTrauma = Math.min(0.45, this.shakeTrauma + 0.14);
        } else if (fx.c === 2) {
          soundEngine.play('playerHit');
          this.shakeTrauma = Math.min(0.55, this.shakeTrauma + 0.18);
        } else {
          soundEngine.play('enemyHit');
        }
      } else if (fx.t === 'explosion') {
        this.transientRings.push({ x: fx.x, y: fx.y, r: fx.r, color: 0xf97316, life: 0.28, maxLife: 0.28 });
        this.particlePool.burst(fx.x, fx.y, 0xf97316, 16, 230, reduced);
        soundEngine.play('clash');
        this.shakeTrauma = Math.min(0.6, this.shakeTrauma + 0.2);
      } else if (fx.t === 'boss_slam') {
        this.transientRings.push({ x: fx.x, y: fx.y, r: fx.r, color: 0xef4444, life: 0.35, maxLife: 0.35 });
        this.particlePool.burst(fx.x, fx.y, 0xef4444, 22, 260, reduced);
        soundEngine.play('bossAttack');
        this.shakeTrauma = Math.min(0.85, this.shakeTrauma + 0.35);
      } else if (fx.t === 'lightning') {
        this.transientBolts.push({ pts: fx.pts, life: 0.18, maxLife: 0.18 });
        soundEngine.play('clash');
      } else if (fx.t === 'shadow') {
        this.particlePool.burst(fx.x, fx.y, 0xa855f7, 10, 170, reduced);
        soundEngine.play('swing');
      } else if (fx.t === 'boss_spawn') {
        soundEngine.play('bossSpawn');
        this.shakeTrauma = Math.min(0.65, this.shakeTrauma + 0.25);
      } else if (fx.t === 'boss_die') {
        this.particlePool.burst(fx.x, fx.y, 0xfbbf24, 28, 280, reduced);
        soundEngine.play('victory');
        this.shakeTrauma = Math.min(0.7, this.shakeTrauma + 0.3);
      } else if (fx.t === 'evo') {
        soundEngine.play('evolution');
        this.bridge?.onBanner?.(`EVOLVED: ${fx.name}`);
      } else if (fx.t === 'kill_feed') {
        this.bridge?.onKillFeed?.(fx);
      } else if (fx.t === 'clash') {
        this.particlePool.burst(fx.x, fx.y, fx.win ? 0x4ade80 : 0xfbbf24, fx.win ? 14 : 10, 200, reduced);
        soundEngine.play('clash');
        this.shakeTrauma = Math.min(0.65, this.shakeTrauma + (fx.win ? 0.22 : 0.14));
      } else if (fx.t === 'power') {
        const txt = this.add
          .text(fx.x, fx.y, fx.label || '+Power', {
            fontFamily: 'Outfit, sans-serif',
            fontSize: '13px',
            fontStyle: 'bold',
            color: fx.color || '#FBBF24',
            stroke: '#090D16',
            strokeThickness: 3.5,
          })
          .setOrigin(0.5)
          .setDepth(120);
        this.tweens.add({
          targets: txt,
          y: fx.y - 34,
          alpha: 0,
          duration: 850,
          ease: 'Cubic.Out',
          onComplete: () => txt.destroy(),
        });
      } else if (fx.t === 'sfx') {
        soundEngine.play(fx.name);
      }
    }
  }

  update(_time, deltaMs) {
    const dt = Math.min(0.05, deltaMs / 1000);
    const localSim = this.bridge?.getLocalSim?.();

    // 1. Gather movement input (keyboard + virtual joystick)
    let dx = 0;
    let dy = 0;
    if (this.cursors.left.isDown || this.wasd.A.isDown) dx -= 1;
    if (this.cursors.right.isDown || this.wasd.D.isDown) dx += 1;
    if (this.cursors.up.isDown || this.wasd.W.isDown) dy -= 1;
    if (this.cursors.down.isDown || this.wasd.S.isDown) dy += 1;

    if (dx === 0 && dy === 0 && this.joystick.active) {
      dx = this.joystick.dx;
      dy = this.joystick.dy;
    }

    if (localSim) {
      localSim.setInput(dx, dy);
      localSim.step(dt);
    } else if (multiplayerClient.room) {
      multiplayerClient.sendInput(dx, dy);
    }

    const state = localSim || multiplayerClient.room?.state;
    const localId = localSim ? localSim.localId : multiplayerClient.room?.sessionId;
    if (!state) return;

    this._syncPlayers(state, localId, dt);
    this._syncEnemies(state, dt);
    this._syncOrbs(state, _time);
    this._syncProjectiles(state);
    this._renderTransientFx(state, dt);
    this._renderJoystick();
    this._updateAmbientMotes(dt);

    this.dmgPool.update(dt);
    this.particlePool.update(dt);

    // Camera follow + trauma shake
    const localView = this.playerViews.get(localId);
    if (localView) {
      const cam = this.cameras.main;
      const lerp = 1 - Math.pow(0.001, dt);
      cam.scrollX = Phaser.Math.Linear(cam.scrollX, localView.container.x - cam.width / 2, lerp);
      cam.scrollY = Phaser.Math.Linear(cam.scrollY, localView.container.y - cam.height / 2, lerp);

      if (this.shakeTrauma > 0) {
        const shake = this.shakeTrauma * this.shakeTrauma * 14;
        cam.scrollX += (Math.random() - 0.5) * shake;
        cam.scrollY += (Math.random() - 0.5) * shake;
        this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 1.4);
      }
    }

    // Music switching on boss presence
    let activeBoss = null;
    state.enemies?.forEach((e) => {
      if (e.isBoss) activeBoss = e;
    });
    if (activeBoss && !this.wasBossActive) {
      this.wasBossActive = true;
      soundEngine.setMusicTrack('boss');
    } else if (!activeBoss && this.wasBossActive) {
      this.wasBossActive = false;
      soundEngine.setMusicTrack(state.mapId === 'dark' || state.mapId === 'dungeon' ? 'dark' : 'battle');
    }

    // Throttled HUD state emission (~15Hz)
    if (_time - this.lastHudEmit > 66) {
      this.lastHudEmit = _time;
      const lp = state.players?.get(localId);
      if (lp) {
        this.bridge?.onHudUpdate?.({
          hp: Math.ceil(lp.hp),
          maxHp: Math.ceil(lp.maxHp),
          level: lp.level,
          xp: lp.xp,
          xpToNext: lp.xpToNext,
          score: lp.score,
          kills: lp.kills,
          bossKills: lp.bossKills,
          pvpKills: lp.pvpKills,
          coins: lp.coins,
          alive: lp.alive,
          respawnTimer: Math.ceil(lp.respawnTimer || 0),
          swordCount: lp.swordCount,
          weaponsCsv: lp.weaponsCsv,
          evolutionsCsv: lp.evolutionsCsv,
          matchTime: Math.floor(state.matchTime || 0),
          wave: state.wave || 1,
          boss: activeBoss
            ? { name: state.bossAlert || 'Colossal Titan', hp: Math.ceil(activeBoss.hp), maxHp: Math.ceil(activeBoss.maxHp) }
            : null,
        });
      }
    }
  }

  _syncPlayers(state, localId, dt) {
    const activeIds = new Set();
    state.players?.forEach((p, id) => {
      activeIds.add(id);
      let view = this.playerViews.get(id);
      if (!view) {
        const container = this.add.container(p.x, p.y);
        container.setDepth(40);
        const body = this.add.image(0, 0, `char_${p.characterId || 'crimson_knight'}`);
        const nameTxt = this.add.text(0, -40, p.name || 'Warrior', {
          fontFamily: 'Plus Jakarta Sans, sans-serif',
          fontSize: '12px',
          fontStyle: 'bold',
          color: id === localId ? '#FDE047' : '#F8FAFC',
          stroke: '#090D16',
          strokeThickness: 3,
        }).setOrigin(0.5);
        const hpBg = this.add.rectangle(0, -28, 44, 6, 0x090d16, 0.85);
        const hpBar = this.add.rectangle(-21, -28, 42, 4, id === localId ? 0x22c55e : 0xef4444, 1).setOrigin(0, 0.5);
        const lvlBadge = this.add.text(0, 32, `Lv.${p.level} · ⚔${p.swordCount}`, {
          fontFamily: 'JetBrains Mono, monospace',
          fontSize: '11px',
          fontStyle: 'bold',
          color: id === localId ? '#FDE047' : '#38BDF8',
          stroke: '#090D16',
          strokeThickness: 3,
        }).setOrigin(0.5);

        container.add([body, nameTxt, hpBg, hpBar, lvlBadge]);
        view = { container, body, nameTxt, hpBg, hpBar, lvlBadge, swords: [], shields: [], giant: null };
        this.playerViews.set(id, view);
      }

      view.container.setVisible(Boolean(p.alive));
      if (!p.alive) return;

      const lerp = 1 - Math.pow(0.0005, dt);
      view.container.x = Phaser.Math.Linear(view.container.x, p.x, lerp);
      view.container.y = Phaser.Math.Linear(view.container.y, p.y, lerp);
      const pScale = p.scale || 1;
      const curBodyScale = view.body.scaleX || 1;
      const nextBodyScale = Phaser.Math.Linear(curBodyScale, pScale, Math.min(1, dt * 10));
      view.body.setScale(nextBodyScale);
      view.body.setAlpha(p.invulnTimer > 0 ? (Math.sin(performance.now() * 0.025) > 0 ? 1 : 0.45) : 1);

      const labelMult = Math.max(0.88, 1 + (nextBodyScale - 1) * 0.72);
      view.nameTxt.setY(-40 * labelMult);
      view.hpBg.setY(-28 * labelMult);
      view.hpBar.setY(-28 * labelMult);
      view.lvlBadge.setY(32 * labelMult);

      const hpRatio = Math.max(0, Math.min(1, p.hp / Math.max(1, p.maxHp)));
      view.hpBar.width = 42 * hpRatio;
      view.lvlBadge.setText(`Lv.${p.level} · ⚔${p.swordCount}`);

      // Sync orbiting realistic swords (each sword preserves its collected skin)
      const sCount = Math.max(0, p.swordCount ?? 2);
      const defaultSkinId = p.skinId || 'molten_edge';
      const skinList = p.swordSkinsCsv ? p.swordSkinsCsv.split(',').filter(Boolean) : [];
      const fallbackKey = this.textures.exists(`sword_${defaultSkinId}`) ? `sword_${defaultSkinId}` : 'sword_molten_edge';

      while (view.swords.length < sCount) {
        const s = this.add.image(0, 0, fallbackKey);
        s.setOrigin(0.5, 0.72);
        s.setDepth(45);
        view.container.add(s);
        view.swords.push(s);
      }
      while (view.swords.length > sCount) {
        const rem = view.swords.pop();
        rem.destroy();
      }

      const range = p.swordRange || 66;
      const targetSScale = p.swordScale ?? 0.85;
      for (let i = 0; i < sCount; i++) {
        const ang = (p.orbitAngle || 0) + (i / sCount) * Math.PI * 2;
        const sw = view.swords[i];
        const swSkin = skinList[i] || defaultSkinId;
        const texKey = this.textures.exists(`sword_${swSkin}`) ? `sword_${swSkin}` : fallbackKey;
        sw.setTexture(texKey);
        sw.setPosition(Math.cos(ang) * range, Math.sin(ang) * range);
        sw.setRotation(ang + Math.PI / 2);
        const curSwScale = sw.scaleX || targetSScale;
        sw.setScale(Phaser.Math.Linear(curSwScale, targetSScale, Math.min(1, dt * 12)));
      }

      // Shield swords
      const shCount = p.shieldCount || 0;
      while (view.shields.length < shCount) {
        const sh = this.add.image(0, 0, 'sword_shield');
        sh.setDepth(44);
        view.container.add(sh);
        view.shields.push(sh);
      }
      while (view.shields.length > shCount) {
        view.shields.pop().destroy();
      }
      for (let i = 0; i < shCount; i++) {
        const ang = -(p.orbitAngle || 0) * 0.8 + (i / shCount) * Math.PI * 2;
        const sh = view.shields[i];
        sh.setPosition(Math.cos(ang) * (range * 0.62), Math.sin(ang) * (range * 0.62));
        sh.setRotation(ang + Math.PI / 2);
      }

      if (view.giant) {
        view.giant.destroy();
        view.giant = null;
      }
    });

    for (const [id, view] of this.playerViews.entries()) {
      if (!activeIds.has(id)) {
        view.container.destroy();
        this.playerViews.delete(id);
      }
    }
  }

  _syncEnemies(state, dt) {
    const activeIds = new Set();
    const localId = this.bridge?.getLocalSim?.()?.localId || multiplayerClient.room?.sessionId;
    const localPlayer = state.players?.get(localId);
    const localSwordCount = localPlayer?.swordCount ?? 2;

    state.enemies?.forEach((e, id) => {
      activeIds.add(id);
      let view = this.enemyViews.get(id);
      if (!view) {
        const container = this.add.container(e.x, e.y);
        container.setDepth(e.isBoss ? 36 : 30);
        const tex = this.textures.exists(`char_${e.kind}`) ? `char_${e.kind}` : 'char_crimson_knight';
        const body = this.add.image(0, 0, tex);
        body.setScale(e.scale || 1);

        const w = e.isBoss ? 68 : 42;
        const yOff = e.isBoss ? -46 : -30;
        const hpBg = this.add.rectangle(0, yOff, w, 5, 0x090d16, 0.85);
        const hpBar = this.add.rectangle(-w / 2 + 1, yOff, w - 2, 3, e.isBoss ? 0xf97316 : 0xef4444, 1).setOrigin(0, 0.5);

        const swordBadge = this.add.text(0, e.isBoss ? 44 : 31, `⚔${e.swordCount || 1}`, {
          fontFamily: 'JetBrains Mono, monospace',
          fontSize: e.isBoss ? '13px' : '11px',
          fontStyle: 'bold',
          color: '#4ADE80',
          stroke: '#090D16',
          strokeThickness: 3.5,
        }).setOrigin(0.5);

        const children = [body, hpBg, hpBar, swordBadge];
        let crown = null;
        if (e.isBoss) {
          crown = this.add.image(0, -62, 'boss_crown');
          crown.setScale(1.1);
          children.push(crown);
        }

        container.add(children);
        view = { container, body, hpBar, maxW: w - 2, swordBadge, crown, swords: [] };
        this.enemyViews.set(id, view);
      }

      const lerp = 1 - Math.pow(0.0008, dt);
      view.container.x = Phaser.Math.Linear(view.container.x, e.x, lerp);
      view.container.y = Phaser.Math.Linear(view.container.y, e.y, lerp);
      view.body.setScale(e.scale || 1);
      view.body.setTint(e.burning ? 0xf97316 : e.chilled ? 0x38bdf8 : e.poisoned ? 0x10b981 : 0xffffff);
      view.hpBar.width = view.maxW * Math.max(0, Math.min(1, e.hp / Math.max(1, e.maxHp)));

      const eSwords = Math.max(0, e.swordCount ?? 1);
      view.swordBadge.setText(`⚔${eSwords}`);
      view.swordBadge.setColor(
        eSwords < localSwordCount ? '#4ADE80' : eSwords === localSwordCount ? '#FBBF24' : '#FB7185'
      );

      // Render enemy orbiting realistic swords using their skinId
      const skinKey = this.textures.exists(`sword_${e.skinId}`) ? `sword_${e.skinId}` : 'sword_molten_edge';
      while (view.swords.length < eSwords) {
        const sw = this.add.image(0, 0, skinKey);
        sw.setOrigin(0.5, 0.72);
        sw.setDepth(32);
        view.container.add(sw);
        view.swords.push(sw);
      }
      while (view.swords.length > eSwords) {
        view.swords.pop().destroy();
      }

      const range = e.swordRange || 62;
      const sScale = e.swordScale ?? (e.isBoss ? 0.95 : 0.82);
      for (let i = 0; i < eSwords; i++) {
        const ang = (e.orbitAngle || 0) + (i / eSwords) * Math.PI * 2;
        const sw = view.swords[i];
        sw.setTexture(skinKey);
        sw.setPosition(Math.cos(ang) * range, Math.sin(ang) * range);
        sw.setRotation(ang + Math.PI / 2);
        sw.setScale(sScale);
      }
    });

    for (const [id, view] of this.enemyViews.entries()) {
      if (!activeIds.has(id)) {
        view.container.destroy();
        this.enemyViews.delete(id);
      }
    }
  }

  _syncOrbs(state, timeMs) {
    const activeIds = new Set();
    state.orbs?.forEach((o, id) => {
      activeIds.add(id);
      let img = this.orbViews.get(id);
      if (!img) {
        const swordTex = o.skinId && this.textures.exists(`orb_sword_${o.skinId}`) ? `orb_sword_${o.skinId}` : 'orb_sword';
        const tex =
          o.kind === 'sword'
            ? swordTex
            : o.kind === 'coin'
            ? 'orb_coin'
            : o.kind === 'heal'
            ? 'orb_heal'
            : o.kind === 'xp_large'
            ? 'orb_xp_large'
            : 'orb_xp';
        img = this.add.image(o.x, o.y, tex);
        img.setDepth(o.kind === 'sword' ? 24 : 20);
        img.setScale(o.kind === 'sword' ? 0.72 : o.kind === 'xp_large' ? 1.05 : 0.85);
        this.orbViews.set(id, img);
      }
      img.setPosition(o.x, o.y + (o.flying ? 0 : Math.sin(timeMs * 0.005 + o.x * 0.05) * 2.5));
      if (o.kind === 'sword') {
        if (o.flying) {
          img.setScale(0.82);
          img.rotation += 0.28;
        } else {
          img.setScale(0.72 + Math.sin(timeMs * 0.006 + o.x) * 0.04);
          img.setRotation(Math.sin(timeMs * 0.004 + o.y) * 0.14);
        }
      }
    });

    for (const [id, img] of this.orbViews.entries()) {
      if (!activeIds.has(id)) {
        img.destroy();
        this.orbViews.delete(id);
      }
    }
  }

  _syncProjectiles(state) {
    const activeIds = new Set();
    state.projectiles?.forEach((p, id) => {
      activeIds.add(id);
      let img = this.projViews.get(id);
      if (!img) {
        const tex = this.textures.exists(`proj_${p.kind}`) ? `proj_${p.kind}` : 'proj_throwing';
        img = this.add.image(p.x, p.y, tex);
        img.setDepth(50);
        this.projViews.set(id, img);
      }
      img.setPosition(p.x, p.y);
      img.setRotation(p.angle || 0);
    });

    for (const [id, img] of this.projViews.entries()) {
      if (!activeIds.has(id)) {
        img.destroy();
        this.projViews.delete(id);
      }
    }
  }

  _renderTransientFx(state, dt) {
    this.fxGraphics.clear();

    // Boss AoE telegraph danger indicators
    state.enemies?.forEach((e) => {
      if (e.isBoss && e.telegraphTimer > 0 && e.telegraphRadius > 0) {
        const pct = Math.max(0, Math.min(1, 1 - e.telegraphTimer / 1.35));
        this.fxGraphics.fillStyle(0xef4444, 0.14 + pct * 0.14);
        this.fxGraphics.fillCircle(e.telegraphX, e.telegraphY, e.telegraphRadius * pct);
        this.fxGraphics.lineStyle(3, 0xef4444, 0.85);
        this.fxGraphics.strokeCircle(e.telegraphX, e.telegraphY, e.telegraphRadius);
      }
    });

    // Blast shockwaves
    for (let i = this.transientRings.length - 1; i >= 0; i--) {
      const r = this.transientRings[i];
      r.life -= dt;
      if (r.life <= 0) {
        this.transientRings.splice(i, 1);
        continue;
      }
      const p = 1 - r.life / r.maxLife;
      this.fxGraphics.lineStyle(4, r.color, 1 - p);
      this.fxGraphics.strokeCircle(r.x, r.y, r.r * (0.35 + p * 0.65));
    }

    // Lightning chain arcs
    for (let i = this.transientBolts.length - 1; i >= 0; i--) {
      const b = this.transientBolts[i];
      b.life -= dt;
      if (b.life <= 0) {
        this.transientBolts.splice(i, 1);
        continue;
      }
      this.fxGraphics.lineStyle(3, 0x22d3ee, b.life / b.maxLife);
      this.fxGraphics.beginPath();
      b.pts.forEach((pt, idx) => {
        if (idx === 0) this.fxGraphics.moveTo(pt.x, pt.y);
        else this.fxGraphics.lineTo(pt.x + (Math.random() - 0.5) * 14, pt.y + (Math.random() - 0.5) * 14);
      });
      this.fxGraphics.strokePath();
    }
  }

  _renderJoystick() {
    this.joyGraphics.clear();
    if (!this.joystick.active) return;
    const { originX, originY, dx, dy } = this.joystick;
    this.joyGraphics.fillStyle(0x0f172a, 0.35);
    this.joyGraphics.fillCircle(originX, originY, 52);
    this.joyGraphics.lineStyle(2, 0xf97316, 0.65);
    this.joyGraphics.strokeCircle(originX, originY, 52);

    this.joyGraphics.fillStyle(0xf97316, 0.85);
    this.joyGraphics.fillCircle(originX + dx * 42, originY + dy * 42, 22);
  }

  _updateAmbientMotes(dt) {
    const reduced = Boolean(this.bridge?.isReducedParticles?.());
    for (let i = 0; i < this.ambientMotes.length; i++) {
      const m = this.ambientMotes[i];
      m.sprite.setVisible(!reduced || i % 3 === 0);
      if (!m.sprite.visible) continue;
      m.sprite.x += m.vx * dt;
      m.sprite.y += m.vy * dt;
      if (Math.abs(m.sprite.x) > ARENA_RADIUS) m.sprite.x *= -0.9;
      if (Math.abs(m.sprite.y) > ARENA_RADIUS) m.sprite.y *= -0.9;
    }
  }
}
