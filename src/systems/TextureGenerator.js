import Phaser from 'phaser';
import { ARENA_MAPS, CHARACTERS, SWORD_SKINS } from '../data/gameConfig.js';

function hexCss(num, alpha = 1) {
  const hex = (num >>> 0).toString(16).padStart(6, '0');
  if (alpha >= 1) return `#${hex}`;
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function shadeHex(num, factor) {
  const r = Math.max(0, Math.min(255, Math.round(((num >> 16) & 0xff) * factor)));
  const g = Math.max(0, Math.min(255, Math.round(((num >> 8) & 0xff) * factor)));
  const b = Math.max(0, Math.min(255, Math.round((num & 0xff) * factor)));
  return `rgb(${r}, ${g}, ${b})`;
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function makeSmoothCanvas(scene, key, w, h, drawFn) {
  const canvasTex = scene.textures.createCanvas(key, w, h);
  const ctx = canvasTex.getContext();
  ctx.clearRect(0, 0, w, h);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  drawFn(ctx, w, h);
  canvasTex.refresh();
  if (Phaser.Textures?.FilterMode?.LINEAR !== undefined) {
    canvasTex.setFilter(Phaser.Textures.FilterMode.LINEAR);
  }
}

// Generates crisp cartoon-style textures into Phaser's texture cache once on boot.
export function generateGameTextures(scene) {
  if (scene.textures.exists('particle_spark')) return;

  // 1. Particle sparks & smoke
  {
    const g = scene.make.graphics({ x: 0, y: 0, add: false });
    g.fillStyle(0xffffff, 1);
    g.fillCircle(8, 8, 7);
    g.generateTexture('particle_spark', 16, 16);
    g.destroy();
  }

  // 2. Mid & Large Gold Coins + Heal Orb (no blue XP pills)
  const makeCoinTexture = (key, size, isLarge) => {
    makeSmoothCanvas(scene, key, size, size, (ctx) => {
      const c = size * 0.5;
      const r = size * 0.32;

      // Soft warm golden glow behind the coin
      const aura = ctx.createRadialGradient(c, c, r * 0.2, c, c, size * 0.48);
      aura.addColorStop(0, isLarge ? 'rgba(251, 191, 36, 0.52)' : 'rgba(251, 191, 36, 0.36)');
      aura.addColorStop(0.6, 'rgba(245, 158, 11, 0.14)');
      aura.addColorStop(1, 'rgba(245, 158, 11, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(c, c, size * 0.48, 0, Math.PI * 2);
      ctx.fill();

      // Coin outer rim
      ctx.save();
      ctx.shadowColor = isLarge ? 'rgba(251, 191, 36, 0.7)' : 'rgba(245, 158, 11, 0.45)';
      ctx.shadowBlur = isLarge ? 8 : 6;
      const rimGrad = ctx.createLinearGradient(c - r, c - r, c + r, c + r);
      rimGrad.addColorStop(0, '#fef08a');
      rimGrad.addColorStop(0.45, '#f59e0b');
      rimGrad.addColorStop(1, '#b45309');
      ctx.fillStyle = rimGrad;
      ctx.strokeStyle = '#090d16';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(c, c, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Inner coin face
      const innerR = r * 0.76;
      const faceGrad = ctx.createRadialGradient(c - r * 0.25, c - r * 0.25, 1, c, c, innerR);
      faceGrad.addColorStop(0, '#fef9c3');
      faceGrad.addColorStop(0.55, '#fbbf24');
      faceGrad.addColorStop(1, '#d97706');
      ctx.fillStyle = faceGrad;
      ctx.beginPath();
      ctx.arc(c, c, innerR, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Central embossed emblem (crown/diamond crest for large, vertical bar crest for mid)
      ctx.fillStyle = '#fffbeb';
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 1.4;
      if (isLarge) {
        const s = r * 0.44;
        ctx.beginPath();
        ctx.moveTo(c, c - s);
        ctx.lineTo(c + s * 0.72, c);
        ctx.lineTo(c, c + s);
        ctx.lineTo(c - s * 0.72, c);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else {
        roundRectPath(ctx, c - r * 0.14, c - r * 0.36, r * 0.28, r * 0.72, 2.5);
        ctx.fill();
        ctx.stroke();
      }

      // Specular glint
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.beginPath();
      ctx.arc(c - r * 0.34, c - r * 0.34, 2.4, 0, Math.PI * 2);
      ctx.fill();
    });
  };
  makeCoinTexture('orb_coin', 64, false);
  makeCoinTexture('orb_coin_large', 64, true);

  const makeOrb = (key, fill, rim) => {
    const g = scene.make.graphics({ x: 0, y: 0, add: false });
    g.fillStyle(rim, 0.35);
    g.fillCircle(14, 14, 13);
    g.lineStyle(2, 0x0f172a, 1);
    g.fillStyle(fill, 1);
    g.fillCircle(14, 14, 8);
    g.strokeCircle(14, 14, 8);
    g.fillStyle(0xffffff, 0.8);
    g.fillCircle(11, 11, 2.5);
    g.generateTexture(key, 28, 28);
    g.destroy();
  };
  makeOrb('orb_heal', 0xf43f5e, 0xbe123c);

  // Collectible Sword Pickup (96x96 HD supersampled unmistakable gleaming sword)
  makeSmoothCanvas(scene, 'orb_sword', 96, 96, (ctx) => {
    // Soft radial aura behind the sword (no harsh coin circle)
    const aura = ctx.createRadialGradient(48, 48, 4, 48, 48, 44);
    aura.addColorStop(0, 'rgba(251, 191, 36, 0.42)');
    aura.addColorStop(0.55, 'rgba(249, 115, 22, 0.16)');
    aura.addColorStop(1, 'rgba(249, 115, 22, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(48, 48, 44, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(48, 49);
    ctx.rotate(Math.PI * 0.23);

    // Subtle glowing edge aura around sword silhouette
    ctx.shadowColor = 'rgba(251, 191, 36, 0.75)';
    ctx.shadowBlur = 10;

    // Blade left bright bevel
    ctx.beginPath();
    ctx.moveTo(0, -38);
    ctx.lineTo(-6.8, -22);
    ctx.lineTo(-8, 12);
    ctx.lineTo(0, 12);
    ctx.closePath();
    const leftGrad = ctx.createLinearGradient(-8, -36, 0, 12);
    leftGrad.addColorStop(0, '#ffffff');
    leftGrad.addColorStop(0.5, '#f1f5f9');
    leftGrad.addColorStop(1, '#cbd5e1');
    ctx.fillStyle = leftGrad;
    ctx.fill();

    // Blade right shaded bevel
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.moveTo(0, -38);
    ctx.lineTo(6.8, -22);
    ctx.lineTo(8, 12);
    ctx.lineTo(0, 12);
    ctx.closePath();
    const rightGrad = ctx.createLinearGradient(0, -36, 8, 12);
    rightGrad.addColorStop(0, '#cbd5e1');
    rightGrad.addColorStop(1, '#64748b');
    ctx.fillStyle = rightGrad;
    ctx.fill();

    // Glowing molten/gold fuller down center
    const coreGrad = ctx.createLinearGradient(0, -28, 0, 10);
    coreGrad.addColorStop(0, '#fef08a');
    coreGrad.addColorStop(1, '#f97316');
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.moveTo(0, -27);
    ctx.lineTo(2, -16);
    ctx.lineTo(2, 10);
    ctx.lineTo(-2, 10);
    ctx.lineTo(-2, -16);
    ctx.closePath();
    ctx.fill();

    // Crisp dark outline around blade
    ctx.strokeStyle = '#0b0f17';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(0, -38);
    ctx.lineTo(6.8, -22);
    ctx.lineTo(8, 12);
    ctx.lineTo(-8, 12);
    ctx.lineTo(-6.8, -22);
    ctx.closePath();
    ctx.stroke();

    // Leather-wrapped grip
    ctx.fillStyle = '#7c2d12';
    ctx.strokeStyle = '#0b0f17';
    ctx.lineWidth = 2.2;
    roundRectPath(ctx, -3.6, 15, 7.2, 15, 2.5);
    ctx.fill();
    ctx.stroke();

    // Grip wrap ridges
    ctx.strokeStyle = '#b45309';
    ctx.lineWidth = 1.5;
    for (let ry = 19; ry <= 27; ry += 4) {
      ctx.beginPath();
      ctx.moveTo(-2.6, ry);
      ctx.lineTo(2.6, ry - 1.5);
      ctx.stroke();
    }

    // Winged Golden Crossguard perpendicular to blade
    const guardGrad = ctx.createLinearGradient(-17, 10, 17, 18);
    guardGrad.addColorStop(0, '#f59e0b');
    guardGrad.addColorStop(0.5, '#fde047');
    guardGrad.addColorStop(1, '#d97706');
    ctx.fillStyle = guardGrad;
    ctx.strokeStyle = '#0b0f17';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-17, 10);
    ctx.quadraticCurveTo(0, 14.5, 17, 10);
    ctx.lineTo(13, 17.5);
    ctx.quadraticCurveTo(0, 19.5, -13, 17.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Ruby center jewel on crossguard
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(0, 14.5, 2.8, 0, Math.PI * 2);
    ctx.fill();

    // Golden Pommel
    ctx.fillStyle = '#fbbf24';
    ctx.strokeStyle = '#0b0f17';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 32, 4.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Crisp glint highlight near tip
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-2.5, -24, 1.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  });

  // Defence Shield Pickup (96x96 beveled Steel & Sapphire Aegis Shield)
  makeSmoothCanvas(scene, 'orb_shield', 96, 96, (ctx) => {
    const aura = ctx.createRadialGradient(48, 48, 8, 48, 48, 42);
    aura.addColorStop(0, 'rgba(56, 189, 248, 0.34)');
    aura.addColorStop(0.6, 'rgba(14, 165, 233, 0.12)');
    aura.addColorStop(1, 'rgba(14, 165, 233, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(48, 48, 42, 0, Math.PI * 2);
    ctx.fill();

    const shieldPath = (sx, sy) => {
      ctx.beginPath();
      ctx.moveTo(0, -29 * sy);
      ctx.lineTo(23 * sx, -20 * sy);
      ctx.quadraticCurveTo(24 * sx, 10 * sy, 0, 30 * sy);
      ctx.quadraticCurveTo(-24 * sx, 10 * sy, -23 * sx, -20 * sy);
      ctx.closePath();
    };

    ctx.save();
    ctx.translate(48, 48);
    ctx.shadowColor = 'rgba(56, 189, 248, 0.72)';
    ctx.shadowBlur = 9;

    // Gold-trim armored outer bevel
    shieldPath(1.06, 1.05);
    const trimGrad = ctx.createLinearGradient(-24, -30, 24, 30);
    trimGrad.addColorStop(0, '#fef08a');
    trimGrad.addColorStop(0.45, '#f59e0b');
    trimGrad.addColorStop(1, '#92400e');
    ctx.fillStyle = trimGrad;
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.strokeStyle = '#090d16';
    ctx.lineWidth = 2.6;
    ctx.stroke();

    // Inner recessed shield plate
    shieldPath(0.84, 0.84);
    ctx.save();
    ctx.clip();

    // Left bright beveled sapphire half
    const leftGrad = ctx.createLinearGradient(-20, -26, 0, 26);
    leftGrad.addColorStop(0, '#e0f2fe');
    leftGrad.addColorStop(0.35, '#38bdf8');
    leftGrad.addColorStop(1, '#0284c7');
    ctx.fillStyle = leftGrad;
    ctx.fillRect(-26, -30, 26, 62);

    // Right deeper cobalt half
    const rightGrad = ctx.createLinearGradient(0, -26, 20, 26);
    rightGrad.addColorStop(0, '#0ea5e9');
    rightGrad.addColorStop(0.55, '#1d4ed8');
    rightGrad.addColorStop(1, '#1e3a8a');
    ctx.fillStyle = rightGrad;
    ctx.fillRect(0, -30, 26, 62);

    // Crisp center steel ridge
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.65)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(0, -26);
    ctx.lineTo(0, 26);
    ctx.stroke();
    ctx.restore();

    // Outline around inner plate
    shieldPath(0.84, 0.84);
    ctx.strokeStyle = '#090d16';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // Rivets at upper corners
    ctx.fillStyle = '#fef08a';
    ctx.strokeStyle = '#090d16';
    ctx.lineWidth = 1.2;
    for (const [rx, ry] of [[-17, -15], [17, -15]]) {
      ctx.beginPath();
      ctx.arc(rx, ry, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Golden diamond boss emblem
    const bossGrad = ctx.createLinearGradient(-7, -9, 7, 9);
    bossGrad.addColorStop(0, '#ffffff');
    bossGrad.addColorStop(0.4, '#fde047');
    bossGrad.addColorStop(1, '#d97706');
    ctx.fillStyle = bossGrad;
    ctx.strokeStyle = '#090d16';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(7.5, -1);
    ctx.lineTo(0, 10);
    ctx.lineTo(-7.5, -1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Specular glint on top-left steel bevel
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-11, -12, 2.1, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  });

  // Speed Boost Potion Pickup (96x96 Winged Emerald Elixir Vial)
  makeSmoothCanvas(scene, 'orb_speed_potion', 96, 96, (ctx) => {
    const aura = ctx.createRadialGradient(48, 50, 6, 48, 50, 42);
    aura.addColorStop(0, 'rgba(52, 211, 153, 0.36)');
    aura.addColorStop(0.55, 'rgba(16, 185, 129, 0.14)');
    aura.addColorStop(1, 'rgba(16, 185, 129, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(48, 50, 42, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(48, 51);
    ctx.rotate(-0.18);

    // Stylized golden feather winglets behind flask shoulders
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.scale(side, 1);
      const wingGrad = ctx.createLinearGradient(10, -14, 30, 4);
      wingGrad.addColorStop(0, '#fde047');
      wingGrad.addColorStop(0.6, '#f59e0b');
      wingGrad.addColorStop(1, '#d97706');
      ctx.fillStyle = wingGrad;
      ctx.strokeStyle = '#090d16';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(11, -4);
      ctx.quadraticCurveTo(24, -18, 30, -13);
      ctx.lineTo(23, -5);
      ctx.lineTo(29, -3);
      ctx.lineTo(20, 3);
      ctx.lineTo(25, 6);
      ctx.lineTo(12, 8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Cork stopper
    ctx.fillStyle = '#b45309';
    ctx.strokeStyle = '#090d16';
    ctx.lineWidth = 2.2;
    roundRectPath(ctx, -5.5, -31, 11, 8, 2.5);
    ctx.fill();
    ctx.stroke();

    // Faceted crystal flask silhouette
    const flaskPath = () => {
      ctx.beginPath();
      ctx.moveTo(-7, -23);
      ctx.lineTo(7, -23);
      ctx.lineTo(7, -14);
      ctx.lineTo(19, -2);
      ctx.lineTo(19, 17);
      ctx.quadraticCurveTo(19, 25, 10, 26);
      ctx.lineTo(-10, 26);
      ctx.quadraticCurveTo(-19, 25, -19, 17);
      ctx.lineTo(-19, -2);
      ctx.lineTo(-7, -14);
      ctx.closePath();
    };

    // Dark-tinted glass container base
    ctx.shadowColor = 'rgba(52, 211, 153, 0.78)';
    ctx.shadowBlur = 9;
    flaskPath();
    ctx.fillStyle = 'rgba(203, 213, 225, 0.34)';
    ctx.fill();
    ctx.shadowBlur = 0;

    // Clipped glowing emerald potion inside
    ctx.save();
    flaskPath();
    ctx.clip();

    const liqGrad = ctx.createLinearGradient(-18, -4, 18, 26);
    liqGrad.addColorStop(0, '#a7f3d0');
    liqGrad.addColorStop(0.38, '#10b981');
    liqGrad.addColorStop(1, '#047857');
    ctx.fillStyle = liqGrad;
    ctx.fillRect(-22, -4, 44, 34);

    // Bright meniscus top surface
    ctx.fillStyle = '#ecfdf5';
    ctx.beginPath();
    ctx.ellipse(0, -4, 17, 3.2, 0, 0, Math.PI * 2);
    ctx.fill();

    // Effervescent bubbles & crisp vertical glass glare
    ctx.fillStyle = 'rgba(254, 240, 138, 0.9)';
    ctx.beginPath();
    ctx.arc(-6, 12, 2.6, 0, Math.PI * 2);
    ctx.arc(5, 6, 1.9, 0, Math.PI * 2);
    ctx.arc(2, 17, 1.6, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
    roundRectPath(ctx, -14, -10, 4.5, 28, 2);
    ctx.fill();
    ctx.restore();

    // Crisp outer glass outline
    flaskPath();
    ctx.strokeStyle = '#090d16';
    ctx.lineWidth = 2.6;
    ctx.stroke();

    // Gold neck collar ring
    const neckGrad = ctx.createLinearGradient(-9, -22, 9, -18);
    neckGrad.addColorStop(0, '#fef08a');
    neckGrad.addColorStop(0.5, '#f59e0b');
    neckGrad.addColorStop(1, '#b45309');
    ctx.fillStyle = neckGrad;
    ctx.strokeStyle = '#090d16';
    ctx.lineWidth = 2;
    roundRectPath(ctx, -9.5, -24, 19, 6, 2.5);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  });

  // Active Protective Defence Barrier Aura (160x160 crisp faceted hex ward arcs)
  makeSmoothCanvas(scene, 'fx_shield_ring', 160, 160, (ctx) => {
    const c = 80;
    const outerR = 62;
    const innerR = 54;

    // Subtle crisp glass rim
    ctx.strokeStyle = 'rgba(14, 165, 233, 0.25)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(c, c, 57, 0, Math.PI * 2);
    ctx.stroke();

    // 3 armored energy barrier arcs evenly spaced around hero
    for (let k = 0; k < 3; k++) {
      const a0 = k * ((Math.PI * 2) / 3) - 0.62;
      const a1 = a0 + 1.24;

      ctx.save();
      ctx.shadowColor = 'rgba(56, 189, 248, 0.85)';
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(c, c, outerR, a0, a1);
      ctx.arc(c, c, innerR, a1, a0, true);
      ctx.closePath();

      const arcGrad = ctx.createRadialGradient(c, c, innerR, c, c, outerR);
      arcGrad.addColorStop(0, 'rgba(56, 189, 248, 0.55)');
      arcGrad.addColorStop(0.55, 'rgba(125, 211, 252, 0.85)');
      arcGrad.addColorStop(1, 'rgba(224, 242, 254, 0.95)');
      ctx.fillStyle = arcGrad;
      ctx.fill();
      ctx.restore();

      ctx.strokeStyle = 'rgba(8, 47, 73, 0.85)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
  });

  // Active Speed Potion Cyclone Aura (128x128 crisp emerald-gold wind blades)
  makeSmoothCanvas(scene, 'fx_speed_aura', 128, 128, (ctx) => {
    const c = 64;
    for (let k = 0; k < 3; k++) {
      ctx.save();
      ctx.translate(c, c);
      ctx.rotate(k * ((Math.PI * 2) / 3));

      ctx.shadowColor = 'rgba(52, 211, 153, 0.85)';
      ctx.shadowBlur = 7;
      ctx.beginPath();
      ctx.arc(0, 0, 50, -0.55, 0.52);
      ctx.quadraticCurveTo(38, 16, 26, 26);
      ctx.arc(0, 0, 40, 0.42, -0.55, true);
      ctx.closePath();

      const windGrad = ctx.createLinearGradient(30, -30, 35, 30);
      windGrad.addColorStop(0, 'rgba(254, 240, 138, 0.95)');
      windGrad.addColorStop(0.5, 'rgba(52, 211, 153, 0.85)');
      windGrad.addColorStop(1, 'rgba(16, 185, 129, 0.15)');
      ctx.fillStyle = windGrad;
      ctx.fill();
      ctx.restore();
    }
  });

  // 3. Hand-painted Arena Ground Tiles (256x256 seamless)
  for (const map of ARENA_MAPS) {
    const key = `tile_${map.id}`;
    const g = scene.make.graphics({ x: 0, y: 0, add: false });
    g.fillStyle(map.groundColor, 1);
    g.fillRect(0, 0, 256, 256);

    // Flagstone / natural tile slabs
    g.lineStyle(2, Phaser.Display.Color.HexStringToColor(map.tileLine).color, 0.55);
    const slabs = [
      [8, 8, 112, 112],
      [128, 12, 118, 104],
      [10, 128, 108, 118],
      [126, 124, 120, 122],
    ];
    for (const [x, y, w, h] of slabs) {
      g.fillStyle(Phaser.Display.Color.HexStringToColor(map.bgSecondary).color, 0.45);
      g.fillRoundedRect(x, y, w, h, 10);
      g.strokeRoundedRect(x, y, w, h, 10);
    }

    // Subtle painted veins / moss / runes
    g.lineStyle(2, map.accentHex, 0.22);
    g.beginPath();
    g.moveTo(40, 44);
    g.lineTo(75, 68);
    g.lineTo(62, 96);
    g.strokePath();

    g.beginPath();
    g.moveTo(175, 150);
    g.lineTo(205, 185);
    g.lineTo(188, 215);
    g.strokePath();

    g.fillStyle(map.glowHex, 0.14);
    g.fillCircle(190, 62, 14);
    g.fillCircle(66, 195, 10);

    g.generateTexture(key, 256, 256);
    g.destroy();
  }

  // 4. Characters (64x64 top-down cartoon fantasy heroes)
  for (const ch of CHARACTERS) {
    const g = scene.make.graphics({ x: 0, y: 0, add: false });
    // Shadow
    g.fillStyle(0x000000, 0.35);
    g.fillEllipse(32, 42, 42, 26);

    // Cape
    g.lineStyle(2.5, 0x090d16, 1);
    g.fillStyle(ch.primaryColor, 1);
    g.fillRoundedRect(16, 30, 32, 24, 8);
    g.strokeRoundedRect(16, 30, 32, 24, 8);

    // Pauldrons (shoulders)
    g.fillStyle(ch.secondaryColor, 1);
    g.fillCircle(16, 30, 10);
    g.strokeCircle(16, 30, 10);
    g.fillCircle(48, 30, 10);
    g.strokeCircle(48, 30, 10);

    // Torso / Chestplate
    g.fillStyle(ch.primaryColor, 1);
    g.fillCircle(32, 32, 15);
    g.strokeCircle(32, 32, 15);

    // Helmet / Head
    g.fillStyle(ch.secondaryColor, 1);
    g.fillCircle(32, 24, 13);
    g.strokeCircle(32, 24, 13);

    // Glowing Visor / Eyes
    g.fillStyle(0x0f172a, 1);
    g.fillRoundedRect(23, 21, 18, 7, 3);
    g.fillStyle(ch.visorColor, 1);
    g.fillCircle(27, 24.5, 2.3);
    g.fillCircle(37, 24.5, 2.3);

    g.generateTexture(`char_${ch.id}`, 64, 64);
    g.destroy();
  }

  // 5. Sword Skins (64x144 HD supersampled anti-aliased blades with bevels & glowing edge)
  for (const skin of SWORD_SKINS) {
    makeSmoothCanvas(scene, `sword_${skin.id}`, 64, 144, (ctx) => {
      const edgeCss = hexCss(skin.edgeColor);
      const coreCss = hexCss(skin.coreColor);
      const bladeLight = shadeHex(skin.bladeColor, 1.15);
      const bladeBase = hexCss(skin.bladeColor);
      const bladeDark = shadeHex(skin.bladeColor, 0.68);

      // Soft outer aura
      ctx.save();
      ctx.shadowColor = hexCss(skin.edgeColor, 0.85);
      ctx.shadowBlur = 12;

      // Left beveled facet
      ctx.beginPath();
      ctx.moveTo(32, 7);
      ctx.lineTo(20, 30);
      ctx.lineTo(18.5, 97);
      ctx.lineTo(32, 97);
      ctx.closePath();
      const lg = ctx.createLinearGradient(18, 7, 32, 97);
      lg.addColorStop(0, bladeLight);
      lg.addColorStop(1, bladeBase);
      ctx.fillStyle = lg;
      ctx.fill();
      ctx.restore();

      // Right shaded facet
      ctx.beginPath();
      ctx.moveTo(32, 7);
      ctx.lineTo(44, 30);
      ctx.lineTo(45.5, 97);
      ctx.lineTo(32, 97);
      ctx.closePath();
      const rg = ctx.createLinearGradient(32, 7, 46, 97);
      rg.addColorStop(0, bladeBase);
      rg.addColorStop(1, bladeDark);
      ctx.fillStyle = rg;
      ctx.fill();

      // Glowing molten/rune central edge ridge
      const cg = ctx.createLinearGradient(32, 16, 32, 95);
      cg.addColorStop(0, '#ffffff');
      cg.addColorStop(0.25, edgeCss);
      cg.addColorStop(1, coreCss);
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.moveTo(32, 16);
      ctx.lineTo(35.5, 34);
      ctx.lineTo(35, 94);
      ctx.lineTo(29, 94);
      ctx.lineTo(28.5, 34);
      ctx.closePath();
      ctx.fill();

      // Crisp blade outline
      ctx.strokeStyle = '#090d16';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(32, 7);
      ctx.lineTo(44, 30);
      ctx.lineTo(45.5, 97);
      ctx.lineTo(18.5, 97);
      ctx.lineTo(20, 30);
      ctx.closePath();
      ctx.stroke();

      // Grip
      ctx.fillStyle = '#5c2810';
      ctx.strokeStyle = '#090d16';
      ctx.lineWidth = 2.4;
      roundRectPath(ctx, 27.5, 104, 9, 24, 3);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 1.6;
      for (let gy = 110; gy <= 122; gy += 5) {
        ctx.beginPath();
        ctx.moveTo(28.5, gy);
        ctx.lineTo(35.5, gy - 2);
        ctx.stroke();
      }

      // Winged Crossguard
      const guardGrad = ctx.createLinearGradient(10, 96, 54, 108);
      guardGrad.addColorStop(0, '#475569');
      guardGrad.addColorStop(0.5, '#cbd5e1');
      guardGrad.addColorStop(1, '#334155');
      ctx.fillStyle = guardGrad;
      ctx.strokeStyle = '#090d16';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(10, 94);
      ctx.quadraticCurveTo(32, 100, 54, 94);
      ctx.lineTo(49, 105);
      ctx.quadraticCurveTo(32, 108, 15, 105);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Crossguard center jewel
      ctx.fillStyle = edgeCss;
      ctx.beginPath();
      ctx.arc(32, 100.5, 3.6, 0, Math.PI * 2);
      ctx.fill();

      // Glowing Pommel
      ctx.fillStyle = edgeCss;
      ctx.strokeStyle = '#090d16';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(32, 132, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    });
  }

  // Giant Spinning Greatsword (88x208 HD)
  makeSmoothCanvas(scene, 'sword_giant', 88, 208, (ctx) => {
    ctx.save();
    ctx.shadowColor = 'rgba(244, 63, 94, 0.75)';
    ctx.shadowBlur = 14;
    ctx.fillStyle = '#f1f5f9';
    ctx.beginPath();
    ctx.moveTo(44, 10);
    ctx.lineTo(25, 44);
    ctx.lineTo(24, 148);
    ctx.lineTo(44, 148);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = '#94a3b8';
    ctx.beginPath();
    ctx.moveTo(44, 10);
    ctx.lineTo(63, 44);
    ctx.lineTo(64, 148);
    ctx.lineTo(44, 148);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.moveTo(44, 24);
    ctx.lineTo(49, 48);
    ctx.lineTo(49, 144);
    ctx.lineTo(39, 144);
    ctx.lineTo(39, 48);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#090d16';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(44, 10);
    ctx.lineTo(63, 44);
    ctx.lineTo(64, 148);
    ctx.lineTo(24, 148);
    ctx.lineTo(25, 44);
    ctx.closePath();
    ctx.stroke();

    ctx.fillStyle = '#334155';
    ctx.fillRect(38, 156, 12, 34);
    ctx.strokeRect(38, 156, 12, 34);

    ctx.fillStyle = '#f59e0b';
    roundRectPath(ctx, 14, 146, 60, 14, 5);
    ctx.fill();
    ctx.stroke();
  });

  // Shield Sword
  {
    const g = scene.make.graphics({ x: 0, y: 0, add: false });
    g.lineStyle(2, 0x0f172a, 1);
    g.fillStyle(0x3b82f6, 0.9);
    g.fillRoundedRect(4, 6, 24, 34, 8);
    g.strokeRoundedRect(4, 6, 24, 34, 8);
    g.fillStyle(0xe0f2fe, 0.9);
    g.fillTriangle(16, 10, 22, 34, 10, 34);
    g.generateTexture('sword_shield', 32, 44);
    g.destroy();
  }

  // Projectile Textures
  const makeProj = (key, color, core) => {
    const g = scene.make.graphics({ x: 0, y: 0, add: false });
    g.fillStyle(color, 0.4);
    g.fillCircle(16, 16, 13);
    g.lineStyle(2, 0x090d16, 1);
    g.fillStyle(core, 1);
    g.fillTriangle(28, 16, 6, 8, 6, 24);
    g.strokeTriangle(28, 16, 6, 8, 6, 24);
    g.generateTexture(key, 32, 32);
    g.destroy();
  };
  makeProj('proj_throwing', 0x38bdf8, 0xe0f2fe);
  makeProj('proj_returning', 0x10b981, 0xa7f3d0);
  makeProj('proj_piercing', 0xf8fafc, 0xcbd5e1);
  makeProj('proj_explosive', 0xf97316, 0xfef08a);

  // 6. Champion / Boss Crown Badge (used on boss Blade Warriors)
  {
    const g = scene.make.graphics({ x: 0, y: 0, add: false });
    g.lineStyle(2, 0x090d16, 1);
    g.fillStyle(0xfbbf24, 1);
    g.fillTriangle(4, 22, 8, 6, 15, 16);
    g.strokeTriangle(4, 22, 8, 6, 15, 16);
    g.fillTriangle(11, 22, 18, 3, 25, 22);
    g.strokeTriangle(11, 22, 18, 3, 25, 22);
    g.fillTriangle(21, 16, 28, 6, 32, 22);
    g.strokeTriangle(21, 16, 28, 6, 32, 22);
    g.fillRoundedRect(4, 20, 28, 6, 2);
    g.strokeRoundedRect(4, 20, 28, 6, 2);
    g.generateTexture('boss_crown', 36, 30);
    g.destroy();
  }

  // 7. Nitro Boost VFX Textures (aura halo, tapered thruster flame cone, directional speed streak)
  makeSmoothCanvas(scene, 'fx_nitro_aura', 96, 96, (ctx) => {
    const c = 48;
    const outer = ctx.createRadialGradient(c, c, 8, c, c, 46);
    outer.addColorStop(0, 'rgba(224, 242, 254, 0.55)');
    outer.addColorStop(0.38, 'rgba(56, 189, 248, 0.42)');
    outer.addColorStop(0.72, 'rgba(14, 165, 233, 0.16)');
    outer.addColorStop(1, 'rgba(14, 165, 233, 0)');
    ctx.fillStyle = outer;
    ctx.beginPath();
    ctx.arc(c, c, 46, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(125, 211, 252, 0.55)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(c, c, 32, 0, Math.PI * 2);
    ctx.stroke();
  });

  makeSmoothCanvas(scene, 'fx_nitro_flame', 56, 84, (ctx) => {
    const cx = 28;
    // Outer electric-cyan jet plume
    const outerGrad = ctx.createLinearGradient(cx, 4, cx, 82);
    outerGrad.addColorStop(0, 'rgba(56, 189, 248, 0.92)');
    outerGrad.addColorStop(0.42, 'rgba(14, 165, 233, 0.72)');
    outerGrad.addColorStop(0.78, 'rgba(249, 115, 22, 0.34)');
    outerGrad.addColorStop(1, 'rgba(249, 115, 22, 0)');
    ctx.fillStyle = outerGrad;
    ctx.beginPath();
    ctx.moveTo(cx - 19, 8);
    ctx.quadraticCurveTo(cx, -2, cx + 19, 8);
    ctx.quadraticCurveTo(cx + 15, 42, cx, 82);
    ctx.quadraticCurveTo(cx - 15, 42, cx - 19, 8);
    ctx.closePath();
    ctx.fill();

    // Hot white-cyan plasma core
    const coreGrad = ctx.createLinearGradient(cx, 6, cx, 58);
    coreGrad.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
    coreGrad.addColorStop(0.45, 'rgba(186, 230, 253, 0.85)');
    coreGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.moveTo(cx - 9, 10);
    ctx.quadraticCurveTo(cx, 3, cx + 9, 10);
    ctx.quadraticCurveTo(cx + 6, 36, cx, 58);
    ctx.quadraticCurveTo(cx - 6, 36, cx - 9, 10);
    ctx.closePath();
    ctx.fill();
  });

  makeSmoothCanvas(scene, 'fx_speed_streak', 48, 12, (ctx) => {
    const g = ctx.createLinearGradient(0, 6, 48, 6);
    g.addColorStop(0, 'rgba(255, 255, 255, 0)');
    g.addColorStop(0.32, 'rgba(186, 230, 253, 0.78)');
    g.addColorStop(0.68, 'rgba(255, 255, 255, 0.98)');
    g.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, 6);
    ctx.quadraticCurveTo(24, 0.5, 48, 6);
    ctx.quadraticCurveTo(24, 11.5, 0, 6);
    ctx.closePath();
    ctx.fill();
  });
}
