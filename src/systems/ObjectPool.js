// Object pooling for floating damage numbers and spark particles to keep 60fps smooth

export class DamageTextPool {
  constructor(scene, maxSize = 60) {
    this.scene = scene;
    this.pool = [];
    for (let i = 0; i < maxSize; i++) {
      const txt = scene.add.text(0, 0, '', {
        fontFamily: 'JetBrains Mono, monospace',
        fontSize: '16px',
        fontStyle: 'bold',
        color: '#ffffff',
        stroke: '#090d16',
        strokeThickness: 4,
      });
      txt.setOrigin(0.5);
      txt.setDepth(90);
      txt.setVisible(false);
      txt.setActive(false);
      this.pool.push({ obj: txt, life: 0, maxLife: 0.65, vy: -48 });
    }
  }

  spawn(x, y, value, kind = 0) {
    // Camera view culling
    const cam = this.scene.cameras.main;
    if (!cam.worldView.contains(x, y)) return;

    const item = this.pool.find((p) => !p.obj.active);
    if (!item) return;

    const txt = item.obj;
    const isCrit = kind === 1;
    const isPlayerHit = kind === 2;

    txt.setText(isCrit ? `${value}!` : `${value}`);
    txt.setPosition(x + (Math.random() - 0.5) * 16, y - 10);
    txt.setColor(isCrit ? '#FBBF24' : isPlayerHit ? '#EF4444' : '#F8FAFC');
    txt.setScale(isCrit ? 1.25 : 0.95);
    txt.setAlpha(1);
    txt.setVisible(true);
    txt.setActive(true);
    item.life = 0.62;
    item.maxLife = 0.62;
    item.vy = isCrit ? -68 : -48;
  }

  update(dt) {
    for (const item of this.pool) {
      if (!item.obj.active) continue;
      item.life -= dt;
      if (item.life <= 0) {
        item.obj.setActive(false);
        item.obj.setVisible(false);
        continue;
      }
      item.obj.y += item.vy * dt;
      item.obj.setAlpha(Math.min(1, item.life / (item.maxLife * 0.5)));
    }
  }
}

export class ParticlePool {
  constructor(scene, maxSize = 140) {
    this.scene = scene;
    this.pool = [];
    for (let i = 0; i < maxSize; i++) {
      const img = scene.add.image(0, 0, 'particle_spark');
      img.setDepth(75);
      img.setVisible(false);
      img.setActive(false);
      this.pool.push({ img, vx: 0, vy: 0, life: 0, maxLife: 0.35 });
    }
  }

  burst(x, y, tint, count = 6, speed = 150, reducedMode = false) {
    const cam = this.scene.cameras.main;
    if (!cam.worldView.contains(x, y)) return;

    const actual = reducedMode ? Math.max(1, Math.floor(count / 3)) : count;
    let spawned = 0;
    for (const p of this.pool) {
      if (spawned >= actual) break;
      if (p.img.active) continue;
      const ang = Math.random() * Math.PI * 2;
      const spd = speed * (0.4 + Math.random() * 0.8);
      p.vx = Math.cos(ang) * spd;
      p.vy = Math.sin(ang) * spd;
      p.life = 0.26 + Math.random() * 0.16;
      p.maxLife = p.life;
      p.img.setPosition(x, y);
      p.img.setTint(tint);
      p.img.setScale(0.35 + Math.random() * 0.4);
      p.img.setAlpha(1);
      p.img.setVisible(true);
      p.img.setActive(true);
      spawned++;
    }
  }

  update(dt) {
    for (const p of this.pool) {
      if (!p.img.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.img.setActive(false);
        p.img.setVisible(false);
        continue;
      }
      p.img.x += p.vx * dt;
      p.img.y += p.vy * dt;
      p.vx *= 0.92;
      p.vy *= 0.92;
      p.img.setAlpha(p.life / p.maxLife);
    }
  }
}
