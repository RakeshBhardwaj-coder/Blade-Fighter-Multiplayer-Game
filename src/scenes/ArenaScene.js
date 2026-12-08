import Phaser from 'phaser';
import { soundEngine } from '../audio/SoundEngine.js';
import { ARENA_MAPS, ARENA_RADIUS, CHARACTERS } from '../data/gameConfig.js';
import { multiplayerClient } from '../multiplayer/MultiplayerClient.js';
import { DamageTextPool, ParticlePool } from '../systems/ObjectPool.js';
import { generateGameTextures } from '../systems/TextureGenerator.js';

const TWO_PI = Math.PI * 2;
const HALF_PI = Math.PI * 0.5;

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
    this.syncFrame = 1;
    this.joyCleared = true;
    this.fxCleared = true;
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
    this.ground = this.add.tileSprite(0, 0, ARENA_RADIUS * 2.6, ARENA_RADIUS * 2.6, `tile_${mapCfg.id}`);
    this.ground.setDepth(0);

    // Center arena rune emblem
    const runeG = this.add.graphics();
    runeG.setDepth(2);
    runeG.lineStyle(2, mapCfg.accentHex, 0.25);
    runeG.strokeCircle(0, 0, 140);
    runeG.strokeCircle(0, 0, 260);

    // Graphics layer for boss telegraphs and blast rings
    this.fxGraphics = this.add.graphics();
    this.fxGraphics.setDepth(70);
    this.transientRings = [];
    this.scatterAnims = [];
    this.recentScatterSpots = [];

    // Virtual joystick graphics (screen-space via setScrollFactor(0))
    this.joyGraphics = this.add.graphics();
    this.joyGraphics.setScrollFactor(0);
    this.joyGraphics.setDepth(200);

    // Object pools
    this.dmgPool = new DamageTextPool(this, 48);
    this.particlePool = new ParticlePool(this, 110);

    // Lightweight viewport-local ambient particles
    for (let i = 0; i < 18; i++) {
      const mote = this.add.image(
        (Math.random() - 0.5) * 900,
        (Math.random() - 0.5) * 700,
        'particle_spark'
      );
      mote.setDepth(80);
      mote.setTint(mapCfg.glowHex);
      mote.setAlpha(0.32);
      mote.setScale(0.28 + Math.random() * 0.28);
      this.ambientMotes.push({
        sprite: mote,
        vx: (Math.random() - 0.5) * 24,
        vy: mapCfg.ambientType === 'snow' ? 28 + Math.random() * 18 : (Math.random() - 0.5) * 24,
      });
    }

    // Keyboard & Pointer controls
    this.cursors = this.input.keyboard.createCursorKeys();
    this.wasd = this.input.keyboard.addKeys('W,A,S,D,ESC');
    this.shiftKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SHIFT);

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
    const now = performance.now();
    const localSim = this.bridge?.getLocalSim?.();
    const state = localSim || multiplayerClient.room?.state;
    const localId = localSim ? localSim.localId : multiplayerClient.room?.sessionId;
    const lp = state?.players?.get(localId);
    const onlyMine = Boolean(soundEngine.onlyMySounds);
    const isNear = (fx) => {
      if (!onlyMine || !lp) return true;
      const fxX = fx.x ?? fx.ox;
      const fxY = fx.y ?? fx.oy;
      if (typeof fxX !== 'number' || typeof fxY !== 'number') return true;
      return Math.hypot(fxX - lp.x, fxY - lp.y) <= 280;
    };

    for (let i = 0; i < batch.length; i++) {
      const fx = batch[i];
      const audible = isNear(fx);
      if (fx.t === 'dmg') {
        this.dmgPool.spawn(fx.x, fx.y, fx.v, fx.c);
        this.particlePool.burst(fx.x, fx.y, fx.c === 1 ? 0xfbbf24 : fx.c === 2 ? 0xef4444 : 0xf97316, fx.c === 1 ? 6 : 3, 130, reduced);
        if (audible) {
          if (fx.c === 1) {
            soundEngine.play('crit');
            this.shakeTrauma = Math.min(0.45, this.shakeTrauma + 0.14);
          } else if (fx.c === 2) {
            soundEngine.play('playerHit');
            this.shakeTrauma = Math.min(0.55, this.shakeTrauma + 0.18);
          } else {
            soundEngine.play('enemyHit');
          }
        }
      } else if (fx.t === 'sword_clash') {
        this.particlePool.burst(fx.x, fx.y, 0xfef08a, 5, 165, reduced);
        this.particlePool.burst(fx.x, fx.y, 0xf97316, 4, 130, reduced);
        if (audible) {
          soundEngine.play('clash');
          this.shakeTrauma = Math.min(0.45, this.shakeTrauma + 0.06);
        }
      } else if (fx.t === 'scatter_swords' && Array.isArray(fx.pts)) {
        const ox = fx.ox ?? 0;
        const oy = fx.oy ?? 0;
        const duration = 0.36;
        const until = now + duration * 1000;
        this.particlePool.burst(ox, oy, 0xfbbf24, 6, 150, reduced);
        for (let j = 0; j < fx.pts.length && this.scatterAnims.length < 48; j++) {
          const pt = fx.pts[j];
          this.recentScatterSpots.push({ x: pt.x, y: pt.y, until });
          const sprite = this.add.image(ox, oy, 'orb_sword');
          sprite.setDepth(68);
          sprite.setScale(0.56);
          this.scatterAnims.push({
            sprite,
            sx: ox,
            sy: oy,
            tx: pt.x,
            ty: pt.y,
            elapsed: 0,
            duration,
            arcH: 44 + Math.random() * 34,
            spin: (Math.random() < 0.5 ? -1 : 1) * (15 + Math.random() * 8),
          });
        }
        if (this.recentScatterSpots.length > 64) {
          this.recentScatterSpots.splice(0, this.recentScatterSpots.length - 64);
        }
      } else if (fx.t === 'explosion') {
        this.transientRings.push({ x: fx.x, y: fx.y, r: fx.r, color: 0xf97316, life: 0.28, maxLife: 0.28 });
        this.particlePool.burst(fx.x, fx.y, 0xf97316, 12, 220, reduced);
        if (audible) {
          soundEngine.play('clash');
          this.shakeTrauma = Math.min(0.6, this.shakeTrauma + 0.2);
        }
      } else if (fx.t === 'boss_slam') {
        this.transientRings.push({ x: fx.x, y: fx.y, r: fx.r, color: 0xef4444, life: 0.35, maxLife: 0.35 });
        this.particlePool.burst(fx.x, fx.y, 0xef4444, 16, 250, reduced);
        if (audible) {
          soundEngine.play('bossAttack');
          this.shakeTrauma = Math.min(0.85, this.shakeTrauma + 0.35);
        }
      } else if (fx.t === 'shadow') {
        this.particlePool.burst(fx.x, fx.y, 0xa855f7, 8, 160, reduced);
        if (audible) soundEngine.play('swing');
      } else if (fx.t === 'boss_spawn') {
        if (!onlyMine) {
          soundEngine.play('bossSpawn');
          this.shakeTrauma = Math.min(0.65, this.shakeTrauma + 0.25);
        }
      } else if (fx.t === 'boss_die') {
        this.particlePool.burst(fx.x, fx.y, 0xfbbf24, 20, 260, reduced);
        if (audible) {
          soundEngine.play('victory');
          this.shakeTrauma = Math.min(0.7, this.shakeTrauma + 0.3);
        }
      } else if (fx.t === 'evo') {
        if (!fx.playerId || fx.playerId === localId) {
          soundEngine.play('evolution');
          this.bridge?.onBanner?.(`EVOLVED: ${fx.name}`);
        }
      } else if (fx.t === 'gratitude') {
        if (!fx.playerId || fx.playerId === localId) {
          this.bridge?.onBanner?.(fx.text);
        }
      } else if (fx.t === 'kill_feed') {
        this.bridge?.onKillFeed?.(fx);
      } else if (fx.t === 'clash') {
        this.particlePool.burst(fx.x, fx.y, fx.win ? 0x4ade80 : 0xfbbf24, fx.win ? 10 : 7, 190, reduced);
        if (audible) {
          soundEngine.play('clash');
          this.shakeTrauma = Math.min(0.65, this.shakeTrauma + (fx.win ? 0.22 : 0.14));
        }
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

    const boostPressed = Boolean(this.shiftKey?.isDown || this.cursors?.shift?.isDown || this.bridge?.getBoost?.());
    const inLen = Math.hypot(dx, dy);
    const normDx = inLen > 0.04 ? dx / Math.max(1, inLen) : 0;
    const normDy = inLen > 0.04 ? dy / Math.max(1, inLen) : 0;

    if (localSim) {
      localSim.setInput(dx, dy, boostPressed);
      localSim.step(dt);
    } else if (multiplayerClient.room) {
      multiplayerClient.sendInput(dx, dy, boostPressed);
    }

    const state = localSim || multiplayerClient.room?.state;
    const localId = localSim ? localSim.localId : multiplayerClient.room?.sessionId;
    if (!state) return;

    const cam = this.cameras.main;
    const wv = cam.worldView;
    const pad = 220;
    const vLeft = wv.x - pad;
    const vRight = wv.right + pad;
    const vTop = wv.y - pad;
    const vBottom = wv.bottom + pad;

    const stamp = ++this.syncFrame;
    const isLocalSim = Boolean(localSim);
    this._syncPlayers(state, localId, dt, stamp, vLeft, vRight, vTop, vBottom, normDx, normDy, isLocalSim, boostPressed);
    const activeBoss = this._syncEnemies(state, localId, dt, stamp, vLeft, vRight, vTop, vBottom, isLocalSim);
    this._syncOrbs(state, _time, stamp, vLeft, vRight, vTop, vBottom);
    this._syncProjectiles(state, stamp, vLeft, vRight, vTop, vBottom);
    this._updateScatterAnims(dt);
    this._renderTransientFx(state, dt);
    this._renderJoystick();
    this._updateAmbientMotes(dt, wv);

    this.dmgPool.update(dt);
    this.particlePool.update(dt);

    // Camera follow + responsive mobile zoom + trauma shake (tight lock eliminates 20Hz rubber-band)
    const localView = this.playerViews.get(localId);
    if (localView) {
      const minDim = Math.min(cam.width, cam.height);
      const targetZoom = minDim < 560 ? Math.max(0.68, minDim / 560) : 1;
      if (Math.abs(cam.zoom - targetZoom) > 0.002) {
        cam.setZoom(Phaser.Math.Linear(cam.zoom, targetZoom, 0.18));
      }
      cam.scrollX = localView.container.x - cam.width / 2;
      cam.scrollY = localView.container.y - cam.height / 2;

      if (this.shakeTrauma > 0) {
        const shake = this.shakeTrauma * this.shakeTrauma * 14;
        cam.scrollX += (Math.random() - 0.5) * shake;
        cam.scrollY += (Math.random() - 0.5) * shake;
        this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 1.4);
      }
    }

    // Music switching on boss presence
    if (activeBoss && !this.wasBossActive) {
      this.wasBossActive = true;
      soundEngine.setMusicTrack('boss');
    } else if (!activeBoss && this.wasBossActive) {
      this.wasBossActive = false;
      soundEngine.setMusicTrack(state.mapId === 'dark' || state.mapId === 'dungeon' ? 'dark' : 'battle');
    }

    // Throttled HUD state emission (~10Hz)
    if (_time - this.lastHudEmit > 100) {
      this.lastHudEmit = _time;
      const lp = state.players?.get(localId);
      if (lp) {
        const roster = [];
        state.players?.forEach((pl, pid) => {
          roster.push({
            id: pid,
            name: pl.name || 'Warrior',
            level: pl.level || 1,
            alive: Boolean(pl.alive),
            isLocal: pid === localId,
          });
        });
        roster.sort((a, b) => Number(b.alive) - Number(a.alive) || b.level - a.level);

        this.bridge?.onHudUpdate?.({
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
          nitro: Math.round(lp.nitro ?? 100),
          boosting: Boolean(lp.boosting),
          players: roster,
          matchTime: Math.floor(state.matchTime || 0),
          wave: state.wave || 1,
          boss: activeBoss
            ? {
                name: state.bossAlert || 'Colossal Titan',
                swordCount: Math.max(0, activeBoss.swordCount || 0),
                maxSwords: Math.max(1, activeBoss.maxHp || activeBoss.swordCount || 1),
              }
            : null,
        });
      }
    }
  }

  _updateScatterAnims(dt) {
    const reduced = Boolean(this.bridge?.isReducedParticles?.());
    for (let i = this.scatterAnims.length - 1; i >= 0; i--) {
      const a = this.scatterAnims[i];
      a.elapsed += dt;
      const t = Math.min(1, a.elapsed / a.duration);
      const ease = 1 - Math.pow(1 - t, 2);
      const x = a.sx + (a.tx - a.sx) * ease;
      const y = a.sy + (a.ty - a.sy) * ease - Math.sin(t * Math.PI) * a.arcH;
      a.sprite.setPosition(x, y);
      a.sprite.rotation += a.spin * dt;
      a.sprite.setScale(0.56 + Math.sin(t * Math.PI) * 0.14);

      if (t >= 1) {
        this.particlePool.burst(a.tx, a.ty, 0xfbbf24, 3, 95, reduced);
        a.sprite.destroy();
        this.scatterAnims.splice(i, 1);
      }
    }

    const now = performance.now();
    while (this.recentScatterSpots.length > 0 && this.recentScatterSpots[0].until <= now) {
      this.recentScatterSpots.shift();
    }
  }

  _syncPlayers(state, localId, dt, stamp, vLeft, vRight, vTop, vBottom, normDx = 0, normDy = 0, isLocalSim = false, boostPressed = false) {
    const remoteLerp = 1 - Math.pow(0.0001, dt);
    const reconcileLerp = 1 - Math.pow(0.015, dt);
    const now = performance.now();

    state.players?.forEach((p, id) => {
      let view = this.playerViews.get(id);
      if (!view) {
        const container = this.add.container(p.x, p.y);
        container.setDepth(40);
        const body = this.add.image(0, 0, `char_${p.characterId || 'crimson_knight'}`);
        const nameTxt = this.add.text(0, -40, p.name || 'Warrior', {
          fontFamily: 'Plus Jakarta Sans, sans-serif',
          fontSize: '13px',
          fontStyle: 'bold',
          color: id === localId ? '#FDE047' : '#FFFFFF',
          stroke: '#090D16',
          strokeThickness: 4,
        }).setOrigin(0.5);
        const badgeColor = id === localId ? '#FDE047' : '#38BDF8';
        const lvlBadge = this.add.text(0, 34, `Lv.${p.level || 1}`, {
          fontFamily: 'JetBrains Mono, monospace',
          fontSize: '11px',
          fontStyle: 'bold',
          color: badgeColor,
          stroke: '#090D16',
          strokeThickness: 3,
        }).setOrigin(0.5);

        container.add([body, nameTxt, lvlBadge]);
        view = {
          container,
          body,
          nameTxt,
          lvlBadge,
          swords: [],
          orbitAngle: p.orbitAngle || 0,
          stamp,
          lastLevel: p.level,
          lastSwordCount: p.swordCount,
          lastBadgeColor: badgeColor,
          lastSkinKey: '',
          lastScale: 1,
          lastName: p.name || 'Warrior',
          lastServerX: p.x,
          lastServerY: p.y,
          patchAge: 0,
        };
        this.playerViews.set(id, view);
      }

      view.stamp = stamp;
      if (!p.alive) {
        if (view.container.visible) view.container.setVisible(false);
        view.lastServerX = p.x;
        view.lastServerY = p.y;
        return;
      }

      const isLocal = id === localId;
      const inView = isLocal || (p.x >= vLeft && p.x <= vRight && p.y >= vTop && p.y <= vBottom);

      if (!inView) {
        if (view.container.visible) view.container.setVisible(false);
        view.container.x = p.x;
        view.container.y = p.y;
        view.lastServerX = p.x;
        view.lastServerY = p.y;
        return;
      }

      if (!view.container.visible) {
        view.container.setVisible(true);
        view.container.x = p.x;
        view.container.y = p.y;
        view.lastServerX = p.x;
        view.lastServerY = p.y;
        view.patchAge = 0;
      } else if (isLocalSim) {
        view.container.x = p.x;
        view.container.y = p.y;
      } else {
        if (p.x !== view.lastServerX || p.y !== view.lastServerY) {
          view.lastServerX = p.x;
          view.lastServerY = p.y;
          view.patchAge = 0;
        } else {
          view.patchAge = Math.min(0.065, (view.patchAge || 0) + dt);
        }
        const extX = p.x + (p.vx || 0) * view.patchAge;
        const extY = p.y + (p.vy || 0) * view.patchAge;

        if (isLocal) {
          const charCfg = CHARACTERS.find((c) => c.id === p.characterId) || CHARACTERS[0];
          const sizeSlowMult = Math.max(0.78, 1 / (1 + Math.max(0, (p.scale || 1) - 1) * 0.18));
          const baseSpd = Math.min(480, Math.round(charCfg.bonuses.speed * Math.pow(1.03, Math.max(0, (p.level || 1) - 1))));
          const serverSpd = Math.hypot(p.vx || 0, p.vy || 0);
          const predNitroActive = Boolean(p.boosting || (boostPressed && (p.nitro ?? 100) > 2));
          const predSpeed = Math.max(serverSpd, baseSpd * sizeSlowMult * (predNitroActive ? 1.58 : 1));

          if (normDx !== 0 || normDy !== 0) {
            let nx = view.container.x + normDx * predSpeed * dt;
            let ny = view.container.y + normDy * predSpeed * dt;
            const dSq = nx * nx + ny * ny;
            const maxR = ARENA_RADIUS - 28;
            if (dSq > maxR * maxR) {
              const r = maxR / Math.sqrt(dSq);
              nx *= r;
              ny *= r;
            }
            view.container.x = nx;
            view.container.y = ny;
          }

          const err = Math.hypot(extX - view.container.x, extY - view.container.y);
          if (err > 130) {
            view.container.x = extX;
            view.container.y = extY;
          } else if (err > 3) {
            view.container.x = Phaser.Math.Linear(view.container.x, extX, reconcileLerp);
            view.container.y = Phaser.Math.Linear(view.container.y, extY, reconcileLerp);
          }
        } else {
          view.container.x = Phaser.Math.Linear(view.container.x, extX, remoteLerp);
          view.container.y = Phaser.Math.Linear(view.container.y, extY, remoteLerp);
        }
      }

      const pScale = p.scale || 1;
      if (Math.abs(view.lastScale - pScale) > 0.002) {
        view.lastScale = pScale;
        view.body.setScale(pScale);
        const labelMult = Math.max(1, 1 + (pScale - 1) * 0.72);
        view.nameTxt.setY(-40 * labelMult);
        view.lvlBadge.setY(32 * labelMult);
      }

      const targetAlpha = p.invulnTimer > 0 ? (Math.sin(now * 0.025) > 0 ? 1 : 0.45) : 1;
      if (view.body.alpha !== targetAlpha) view.body.setAlpha(targetAlpha);

      const nextName = p.name || 'Warrior';
      if (view.lastName !== nextName) {
        view.lastName = nextName;
        view.nameTxt.setText(nextName);
      }

      const sCount = Math.max(0, p.swordCount ?? 0);
      if (view.lastLevel !== p.level) {
        view.lastLevel = p.level;
        view.lvlBadge.setText(`Lv.${p.level || 1}`);
      }
      const nextBadgeColor = isLocal ? '#FDE047' : '#38BDF8';
      if (view.lastBadgeColor !== nextBadgeColor) {
        view.lastBadgeColor = nextBadgeColor;
        view.lvlBadge.setColor(nextBadgeColor);
      }

      const isMoving = (isLocal && (normDx !== 0 || normDy !== 0)) || Math.abs(p.vx || 0) > 4 || Math.abs(p.vy || 0) > 4;
      const isNitro = Boolean(p.boosting || (isLocal && boostPressed && isMoving && (p.nitro ?? 100) > 2));
      if (isNitro && Math.random() < 0.65) {
        const reduced = Boolean(this.bridge?.isReducedParticles?.());
        this.particlePool.burst(view.container.x, view.container.y + 8, Math.random() < 0.5 ? 0x38bdf8 : 0xf97316, 1, 90, reduced);
      }
      view.orbitAngle = (view.orbitAngle + (p.swordOrbitSpeed || 4.4) * (isMoving ? 1 : 0.22) * dt) % TWO_PI;

      // Sync orbiting swords
      const skinKey = `sword_${p.skinId || 'molten_edge'}`;
      const skinChanged = view.lastSkinKey !== skinKey;
      view.lastSkinKey = skinKey;

      let addedSword = false;
      while (view.swords.length < sCount) {
        const s = this.add.image(0, 0, skinKey);
        s.setOrigin(0.5, 0.7);
        s.setDepth(45);
        view.container.add(s);
        view.swords.push(s);
        addedSword = true;
      }
      while (view.swords.length > sCount) {
        view.swords.pop().destroy();
      }
      if (addedSword) {
        view.container.bringToTop(view.nameTxt);
        view.container.bringToTop(view.lvlBadge);
      }

      if (sCount > 0) {
        const range = p.swordRange || 86;
        const sScale = (0.78 + Math.min(0.65, (pScale - 1) * 0.6 + sCount * 0.025)) * 0.46;
        const stepAng = TWO_PI / sCount;
        for (let i = 0; i < sCount; i++) {
          const ang = view.orbitAngle + i * stepAng;
          const sw = view.swords[i];
          if (skinChanged) sw.setTexture(skinKey);
          sw.setPosition(Math.cos(ang) * range, Math.sin(ang) * range);
          sw.setRotation(ang + HALF_PI);
          if (Math.abs(sw.scaleX - sScale) > 0.005) sw.setScale(sScale);
        }
      }
    });

    for (const [id, view] of this.playerViews.entries()) {
      if (view.stamp !== stamp) {
        view.container.destroy();
        this.playerViews.delete(id);
      }
    }
  }

  _syncEnemies(state, localId, dt, stamp, vLeft, vRight, vTop, vBottom, isLocalSim = false) {
    const localPlayer = state.players?.get(localId);
    const localSwordCount = localPlayer?.swordCount ?? 2;
    const lerp = 1 - Math.pow(0.0001, dt);
    let activeBoss = null;

    state.enemies?.forEach((e, id) => {
      if (e.isBoss) activeBoss = e;

      let view = this.enemyViews.get(id);
      if (!view) {
        const container = this.add.container(e.x, e.y);
        container.setDepth(e.isBoss ? 36 : 30);
        const tex = this.textures.exists(`char_${e.kind}`) ? `char_${e.kind}` : 'char_crimson_knight';
        const body = this.add.image(0, 0, tex);
        body.setScale(e.scale || 1);

        const eSwords = Math.max(0, e.swordCount ?? 1);
        const badgeColor = eSwords < localSwordCount ? '#4ADE80' : eSwords === localSwordCount ? '#FBBF24' : '#FB7185';
        const enemyName = e.name || 'Guard';
        const nameTxt = this.add.text(0, e.isBoss ? -52 : -40, enemyName, {
          fontFamily: 'Plus Jakarta Sans, sans-serif',
          fontSize: e.isBoss ? '13px' : '12px',
          fontStyle: 'bold',
          color: e.isBoss ? '#FBBF24' : '#FCA5A5',
          stroke: '#090D16',
          strokeThickness: 4,
        }).setOrigin(0.5);

        const lvlBadge = this.add.text(0, e.isBoss ? 44 : 32, `Lv.${Math.max(1, eSwords)}`, {
          fontFamily: 'JetBrains Mono, monospace',
          fontSize: e.isBoss ? '12px' : '11px',
          fontStyle: 'bold',
          color: badgeColor,
          stroke: '#090D16',
          strokeThickness: 3.5,
        }).setOrigin(0.5);

        const children = [body, nameTxt, lvlBadge];
        let crown = null;
        if (e.isBoss) {
          crown = this.add.image(0, -68, 'boss_crown');
          crown.setScale(1.1);
          children.push(crown);
        }

        container.add(children);
        view = {
          container,
          body,
          nameTxt,
          lvlBadge,
          crown,
          swords: [],
          orbitAngle: e.orbitAngle || 0,
          stamp,
          lastName: enemyName,
          lastSwordCount: eSwords,
          lastBadgeColor: badgeColor,
          lastBurning: false,
          lastSkinKey: '',
          lastScale: e.scale || 1,
          lastServerX: e.x,
          lastServerY: e.y,
          vxEst: 0,
          vyEst: 0,
          patchAge: 0,
        };
        this.enemyViews.set(id, view);
      }

      view.stamp = stamp;

      const inView = e.x >= vLeft && e.x <= vRight && e.y >= vTop && e.y <= vBottom;
      if (!inView) {
        if (view.container.visible) view.container.setVisible(false);
        view.container.x = e.x;
        view.container.y = e.y;
        view.lastServerX = e.x;
        view.lastServerY = e.y;
        return;
      }

      if (!view.container.visible) {
        view.container.setVisible(true);
        view.container.x = e.x;
        view.container.y = e.y;
        view.lastServerX = e.x;
        view.lastServerY = e.y;
        view.patchAge = 0;
      } else if (isLocalSim) {
        view.container.x = e.x;
        view.container.y = e.y;
      } else {
        if (e.x !== view.lastServerX || e.y !== view.lastServerY) {
          const span = Math.max(0.02, Math.min(0.12, (view.patchAge || 0) + dt));
          view.vxEst = (e.x - view.lastServerX) / span;
          view.vyEst = (e.y - view.lastServerY) / span;
          view.lastServerX = e.x;
          view.lastServerY = e.y;
          view.patchAge = 0;
        } else {
          view.patchAge = Math.min(0.06, (view.patchAge || 0) + dt);
        }
        const extX = e.x + view.vxEst * view.patchAge;
        const extY = e.y + view.vyEst * view.patchAge;
        view.container.x = Phaser.Math.Linear(view.container.x, extX, lerp);
        view.container.y = Phaser.Math.Linear(view.container.y, extY, lerp);
      }

      const eScale = e.scale || 1;
      if (Math.abs(view.lastScale - eScale) > 0.002) {
        view.lastScale = eScale;
        view.body.setScale(eScale);
      }

      const burning = Boolean(e.burning);
      if (view.lastBurning !== burning) {
        view.lastBurning = burning;
        view.body.setTint(burning ? 0xf97316 : 0xffffff);
      }

      const nextEnemyName = e.name || 'Guard';
      if (view.lastName !== nextEnemyName) {
        view.lastName = nextEnemyName;
        view.nameTxt.setText(nextEnemyName);
      }

      const eSwords = Math.max(0, e.swordCount ?? 1);
      if (view.lastSwordCount !== eSwords) {
        view.lastSwordCount = eSwords;
        view.lvlBadge.setText(`Lv.${Math.max(1, eSwords)}`);
      }

      const badgeColor = eSwords < localSwordCount ? '#4ADE80' : eSwords === localSwordCount ? '#FBBF24' : '#FB7185';
      if (view.lastBadgeColor !== badgeColor) {
        view.lastBadgeColor = badgeColor;
        view.lvlBadge.setColor(badgeColor);
      }

      view.orbitAngle = (view.orbitAngle + (e.swordOrbitSpeed || 4.2) * dt) % TWO_PI;

      // Render enemy orbiting swords using their skinId
      const skinKey = this.textures.exists(`sword_${e.skinId}`) ? `sword_${e.skinId}` : 'sword_molten_edge';
      const skinChanged = view.lastSkinKey !== skinKey;
      view.lastSkinKey = skinKey;

      let addedEnemySword = false;
      while (view.swords.length < eSwords) {
        const sw = this.add.image(0, 0, skinKey);
        sw.setOrigin(0.5, 0.7);
        sw.setDepth(32);
        view.container.add(sw);
        view.swords.push(sw);
        addedEnemySword = true;
      }
      while (view.swords.length > eSwords) {
        view.swords.pop().destroy();
      }
      if (addedEnemySword) {
        view.container.bringToTop(view.nameTxt);
        view.container.bringToTop(view.lvlBadge);
        if (view.crown) view.container.bringToTop(view.crown);
      }

      if (eSwords > 0) {
        const range = e.swordRange || 70;
        const sScale = ((e.isBoss ? 1.05 : 0.72) + Math.min(0.45, eSwords * 0.025)) * 0.46;
        const stepAng = TWO_PI / eSwords;
        for (let i = 0; i < eSwords; i++) {
          const ang = view.orbitAngle + i * stepAng;
          const sw = view.swords[i];
          if (skinChanged) sw.setTexture(skinKey);
          sw.setPosition(Math.cos(ang) * range, Math.sin(ang) * range);
          sw.setRotation(ang + HALF_PI);
          if (Math.abs(sw.scaleX - sScale) > 0.005) sw.setScale(sScale);
        }
      }
    });

    for (const [id, view] of this.enemyViews.entries()) {
      if (view.stamp !== stamp) {
        view.container.destroy();
        this.enemyViews.delete(id);
      }
    }

    return activeBoss;
  }

  _syncOrbs(state, timeMs, stamp, vLeft, vRight, vTop, vBottom) {
    const bobBase = timeMs * 0.005;
    const swordPulseBase = timeMs * 0.007;
    const now = performance.now();

    state.orbs?.forEach((o, id) => {
      let item = this.orbViews.get(id);
      if (!item) {
        const tex =
          o.kind === 'sword'
            ? 'orb_sword'
            : o.kind === 'coin'
            ? 'orb_coin'
            : o.kind === 'xp_large'
            ? 'orb_xp_large'
            : 'orb_xp';
        const img = this.add.image(o.x, o.y, tex);
        img.setDepth(o.kind === 'sword' ? 24 : 20);
        img.setScale(o.kind === 'sword' ? 0.56 : o.kind === 'xp_large' ? 1.15 : 0.88);
        item = { img, stamp, kind: o.kind };
        this.orbViews.set(id, item);
      }
      item.stamp = stamp;

      let flyingToHere = false;
      if (o.kind === 'sword' && this.recentScatterSpots.length > 0) {
        for (let i = 0; i < this.recentScatterSpots.length; i++) {
          const sp = this.recentScatterSpots[i];
          if (sp.until > now && Math.abs(sp.x - o.x) < 20 && Math.abs(sp.y - o.y) < 20) {
            flyingToHere = true;
            break;
          }
        }
      }

      const inView = !flyingToHere && o.x >= vLeft && o.x <= vRight && o.y >= vTop && o.y <= vBottom;
      if (!inView) {
        if (item.img.visible) item.img.setVisible(false);
        return;
      }
      if (!item.img.visible) item.img.setVisible(true);

      item.img.x = o.x;
      item.img.y = o.y + Math.sin(bobBase + (o.x + o.y) * 0.01) * 3;
      if (item.kind === 'sword') {
        const sc = 0.55 + Math.sin(swordPulseBase + (o.x + o.y) * 0.01) * 0.035;
        item.img.setScale(sc);
        item.img.rotation = Math.sin(bobBase + (o.x + o.y) * 0.008) * 0.07;
      }
    });

    for (const [id, item] of this.orbViews.entries()) {
      if (item.stamp !== stamp) {
        item.img.destroy();
        this.orbViews.delete(id);
      }
    }
  }

  _syncProjectiles(state, stamp, vLeft, vRight, vTop, vBottom) {
    state.projectiles?.forEach((p, id) => {
      let item = this.projViews.get(id);
      if (!item) {
        const tex = this.textures.exists(`proj_${p.kind}`) ? `proj_${p.kind}` : 'proj_throwing';
        const img = this.add.image(p.x, p.y, tex);
        img.setDepth(50);
        item = { img, stamp };
        this.projViews.set(id, item);
      }
      item.stamp = stamp;
      const inView = p.x >= vLeft && p.x <= vRight && p.y >= vTop && p.y <= vBottom;
      item.img.visible = inView;
      if (inView) {
        item.img.x = p.x;
        item.img.y = p.y;
        item.img.rotation = p.angle || 0;
      }
    });

    for (const [id, item] of this.projViews.entries()) {
      if (item.stamp !== stamp) {
        item.img.destroy();
        this.projViews.delete(id);
      }
    }
  }

  _renderTransientFx(state, dt) {
    let hasBossTelegraph = false;
    state.enemies?.forEach((e) => {
      if (e.isBoss && e.telegraphTimer > 0 && e.telegraphRadius > 0) hasBossTelegraph = true;
    });

    const hasActiveFx = hasBossTelegraph || this.transientRings.length > 0;
    if (!hasActiveFx) {
      if (!this.fxCleared) {
        this.fxGraphics.clear();
        this.fxCleared = true;
      }
      return;
    }

    this.fxCleared = false;
    this.fxGraphics.clear();

    // Boss AoE telegraph danger indicators
    if (hasBossTelegraph) {
      state.enemies?.forEach((e) => {
        if (e.isBoss && e.telegraphTimer > 0 && e.telegraphRadius > 0) {
          const pct = Math.max(0, Math.min(1, 1 - e.telegraphTimer / 1.35));
          this.fxGraphics.fillStyle(0xef4444, 0.14 + pct * 0.14);
          this.fxGraphics.fillCircle(e.telegraphX, e.telegraphY, e.telegraphRadius * pct);
          this.fxGraphics.lineStyle(3, 0xef4444, 0.85);
          this.fxGraphics.strokeCircle(e.telegraphX, e.telegraphY, e.telegraphRadius);
        }
      });
    }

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
  }

  _renderJoystick() {
    if (!this.joystick.active) {
      if (!this.joyCleared) {
        this.joyGraphics.clear();
        this.joyCleared = true;
      }
      return;
    }
    this.joyCleared = false;
    this.joyGraphics.clear();
    const { originX, originY, dx, dy } = this.joystick;
    this.joyGraphics.fillStyle(0x0f172a, 0.35);
    this.joyGraphics.fillCircle(originX, originY, 52);
    this.joyGraphics.lineStyle(2, 0xf97316, 0.65);
    this.joyGraphics.strokeCircle(originX, originY, 52);

    this.joyGraphics.fillStyle(0xf97316, 0.85);
    this.joyGraphics.fillCircle(originX + dx * 42, originY + dy * 42, 22);
  }

  _updateAmbientMotes(dt, wv) {
    const reduced = Boolean(this.bridge?.isReducedParticles?.());
    const minX = wv.x - 80;
    const maxX = wv.right + 80;
    const minY = wv.y - 80;
    const maxY = wv.bottom + 80;
    const spanX = Math.max(400, maxX - minX);
    const spanY = Math.max(400, maxY - minY);

    for (let i = 0; i < this.ambientMotes.length; i++) {
      const m = this.ambientMotes[i];
      const vis = !reduced || i % 3 === 0;
      if (m.sprite.visible !== vis) m.sprite.setVisible(vis);
      if (!vis) continue;
      m.sprite.x += m.vx * dt;
      m.sprite.y += m.vy * dt;
      if (m.sprite.x < minX) m.sprite.x += spanX;
      else if (m.sprite.x > maxX) m.sprite.x -= spanX;
      if (m.sprite.y < minY) m.sprite.y += spanY;
      else if (m.sprite.y > maxY) m.sprite.y -= spanY;
    }
  }
}
