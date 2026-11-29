import Phaser from 'phaser';
import { ARENA_MAPS, CHARACTERS, SWORD_SKINS } from '../data/gameConfig.js';

function shadeHexColor(hexInt, factor) {
  const r = Math.max(0, Math.min(255, Math.round(((hexInt >> 16) & 0xff) * factor)));
  const g = Math.max(0, Math.min(255, Math.round(((hexInt >> 8) & 0xff) * factor)));
  const b = Math.max(0, Math.min(255, Math.round((hexInt & 0xff) * factor)));
  return (r << 16) | (g << 8) | b;
}

function drawRealisticSword(g, skin) {
  const lightBlade = skin.bladeColor;
  const darkBlade = shadeHexColor(skin.bladeColor, 0.65);
  const brightEdge = shadeHexColor(skin.bladeColor, 1.2);
  const guardCol = skin.guardColor || 0x64748b;
  const style = skin.style || 'longsword';

  // Build custom blade geometry per style (centered around x=16, y=4..64)
  let leftPoly;
  let rightPoly;
  let outlinePoly;
  let guardPoly;

  if (style === 'rapier') {
    leftPoly = [{ x: 16, y: 3 }, { x: 12.8, y: 18 }, { x: 12.5, y: 64 }, { x: 16, y: 64 }];
    rightPoly = [{ x: 16, y: 3 }, { x: 19.2, y: 18 }, { x: 19.5, y: 64 }, { x: 16, y: 64 }];
    outlinePoly = [{ x: 16, y: 3 }, { x: 19.2, y: 18 }, { x: 19.5, y: 64 }, { x: 12.5, y: 64 }, { x: 12.8, y: 18 }];
    guardPoly = [
      { x: 4, y: 58 }, { x: 9, y: 64 }, { x: 23, y: 64 }, { x: 28, y: 58 },
      { x: 26, y: 68 }, { x: 19, y: 71 }, { x: 13, y: 71 }, { x: 6, y: 68 },
    ];
  } else if (style === 'scimitar') {
    leftPoly = [{ x: 20, y: 4 }, { x: 11, y: 19 }, { x: 11, y: 46 }, { x: 13, y: 64 }, { x: 16, y: 64 }];
    rightPoly = [{ x: 20, y: 4 }, { x: 23, y: 20 }, { x: 20, y: 46 }, { x: 19, y: 64 }, { x: 16, y: 64 }];
    outlinePoly = [{ x: 20, y: 4 }, { x: 23, y: 20 }, { x: 20, y: 46 }, { x: 19, y: 64 }, { x: 13, y: 64 }, { x: 11, y: 46 }, { x: 11, y: 19 }];
    guardPoly = [
      { x: 4, y: 60 }, { x: 11, y: 64 }, { x: 22, y: 64 }, { x: 29, y: 62 },
      { x: 26, y: 69 }, { x: 19, y: 70 }, { x: 12, y: 70 }, { x: 6, y: 67 },
    ];
  } else if (style === 'stormblade') {
    leftPoly = [{ x: 16, y: 3 }, { x: 9.5, y: 16 }, { x: 11.5, y: 34 }, { x: 9.5, y: 48 }, { x: 11, y: 64 }, { x: 16, y: 64 }];
    rightPoly = [{ x: 16, y: 3 }, { x: 22.5, y: 16 }, { x: 20.5, y: 34 }, { x: 22.5, y: 48 }, { x: 21, y: 64 }, { x: 16, y: 64 }];
    outlinePoly = [{ x: 16, y: 3 }, { x: 22.5, y: 16 }, { x: 20.5, y: 34 }, { x: 22.5, y: 48 }, { x: 21, y: 64 }, { x: 11, y: 64 }, { x: 9.5, y: 48 }, { x: 11.5, y: 34 }, { x: 9.5, y: 16 }];
    guardPoly = [
      { x: 2, y: 63 }, { x: 8, y: 61 }, { x: 24, y: 61 }, { x: 30, y: 63 },
      { x: 27, y: 69 }, { x: 19, y: 70 }, { x: 13, y: 70 }, { x: 5, y: 69 },
    ];
  } else if (style === 'runeblade') {
    leftPoly = [{ x: 16, y: 4 }, { x: 9, y: 15 }, { x: 9, y: 64 }, { x: 16, y: 64 }];
    rightPoly = [{ x: 16, y: 4 }, { x: 23, y: 15 }, { x: 21, y: 36 }, { x: 23, y: 44 }, { x: 22, y: 64 }, { x: 16, y: 64 }];
    outlinePoly = [{ x: 16, y: 4 }, { x: 23, y: 15 }, { x: 21, y: 36 }, { x: 23, y: 44 }, { x: 22, y: 64 }, { x: 9, y: 64 }, { x: 9, y: 15 }];
    guardPoly = [
      { x: 2, y: 67 }, { x: 8, y: 62 }, { x: 24, y: 62 }, { x: 30, y: 67 },
      { x: 26, y: 70 }, { x: 6, y: 70 },
    ];
  } else if (style === 'claymore') {
    leftPoly = [{ x: 16, y: 3 }, { x: 10.5, y: 15 }, { x: 10.5, y: 64 }, { x: 16, y: 64 }];
    rightPoly = [{ x: 16, y: 3 }, { x: 21.5, y: 15 }, { x: 21.5, y: 64 }, { x: 16, y: 64 }];
    outlinePoly = [{ x: 16, y: 3 }, { x: 21.5, y: 15 }, { x: 21.5, y: 64 }, { x: 10.5, y: 64 }, { x: 10.5, y: 15 }];
    guardPoly = [
      { x: 3, y: 59 }, { x: 10, y: 63 }, { x: 22, y: 63 }, { x: 29, y: 59 },
      { x: 27, y: 68 }, { x: 20, y: 71 }, { x: 12, y: 71 }, { x: 5, y: 68 },
    ];
  } else if (style === 'katana') {
    leftPoly = [{ x: 18, y: 4 }, { x: 13.5, y: 16 }, { x: 12.5, y: 64 }, { x: 16, y: 64 }];
    rightPoly = [{ x: 18, y: 4 }, { x: 20.5, y: 17 }, { x: 19, y: 64 }, { x: 16, y: 64 }];
    outlinePoly = [{ x: 18, y: 4 }, { x: 20.5, y: 17 }, { x: 19, y: 64 }, { x: 12.5, y: 64 }, { x: 13.5, y: 16 }];
    guardPoly = [
      { x: 8, y: 63 }, { x: 24, y: 63 }, { x: 25, y: 67 }, { x: 7, y: 67 },
    ];
  } else if (style === 'reaver') {
    leftPoly = [{ x: 16, y: 3 }, { x: 10, y: 18 }, { x: 12, y: 31 }, { x: 9.5, y: 44 }, { x: 11, y: 64 }, { x: 16, y: 64 }];
    rightPoly = [{ x: 16, y: 3 }, { x: 22, y: 17 }, { x: 21, y: 64 }, { x: 16, y: 64 }];
    outlinePoly = [{ x: 16, y: 3 }, { x: 22, y: 17 }, { x: 21, y: 64 }, { x: 11, y: 64 }, { x: 9.5, y: 44 }, { x: 12, y: 31 }, { x: 10, y: 18 }];
    guardPoly = [
      { x: 2, y: 59 }, { x: 9, y: 64 }, { x: 23, y: 64 }, { x: 30, y: 59 },
      { x: 27, y: 69 }, { x: 19, y: 70 }, { x: 13, y: 70 }, { x: 5, y: 69 },
    ];
  } else {
    // Classic forged longsword
    leftPoly = [{ x: 16, y: 4 }, { x: 11.5, y: 17 }, { x: 10.5, y: 64 }, { x: 16, y: 64 }];
    rightPoly = [{ x: 16, y: 4 }, { x: 20.5, y: 17 }, { x: 21.5, y: 64 }, { x: 16, y: 64 }];
    outlinePoly = [{ x: 16, y: 4 }, { x: 20.5, y: 17 }, { x: 21.5, y: 64 }, { x: 10.5, y: 64 }, { x: 11.5, y: 17 }];
    guardPoly = [
      { x: 3, y: 61 }, { x: 9, y: 64 }, { x: 23, y: 64 }, { x: 29, y: 61 },
      { x: 27, y: 68 }, { x: 20, y: 70 }, { x: 12, y: 70 }, { x: 5, y: 68 },
    ];
  }

  // Subtle edge aura
  g.fillStyle(skin.edgeColor, 0.24);
  g.fillPoints(outlinePoly, true);

  // Left steel bevel (lit) & Right steel bevel (shaded)
  g.fillStyle(lightBlade, 1);
  g.fillPoints(leftPoly, true);
  g.fillStyle(darkBlade, 1);
  g.fillPoints(rightPoly, true);

  // Colored razor edge highlight
  g.lineStyle(1.4, brightEdge, 0.85);
  g.beginPath();
  g.moveTo(leftPoly[0].x, leftPoly[0].y + 0.5);
  for (let i = 1; i < leftPoly.length - 1; i++) {
    g.lineTo(leftPoly[i].x, leftPoly[i].y);
  }
  g.strokePath();

  g.lineStyle(1.5, skin.edgeColor, 0.9);
  g.beginPath();
  g.moveTo(rightPoly[0].x, rightPoly[0].y + 0.5);
  for (let i = 1; i < rightPoly.length - 1; i++) {
    g.lineTo(rightPoly[i].x, rightPoly[i].y);
  }
  g.strokePath();

  // Crisp dark steel blade outline
  g.lineStyle(1.8, 0x090d16, 1);
  g.strokePoints(outlinePoly, true);

  // Fuller & enchanted spine core
  g.fillStyle(0x0f172a, 0.55);
  g.fillRect(14.8, 17, 2.4, 43);
  g.fillStyle(skin.coreColor, 0.92);
  g.fillRect(15.3, 18, 1.4, 40);

  // Crossguard
  g.lineStyle(1.8, 0x090d16, 1);
  g.fillStyle(guardCol, 1);
  g.fillPoints(guardPoly, true);
  g.strokePoints(guardPoly, true);

  // Guard gem
  g.fillStyle(skin.edgeColor, 1);
  g.fillCircle(16, 66.5, 2.5);
  g.lineStyle(1, 0x090d16, 1);
  g.strokeCircle(16, 66.5, 2.5);

  // Leather grip
  g.fillStyle(0x451a03, 1);
  g.fillRoundedRect(13.3, 69.5, 5.4, 15.5, 1.5);
  g.lineStyle(1.5, 0x090d16, 1);
  g.strokeRoundedRect(13.3, 69.5, 5.4, 15.5, 1.5);

  g.lineStyle(1.2, 0x78350f, 0.95);
  for (let wy = 72.5; wy <= 82; wy += 3) {
    g.beginPath();
    g.moveTo(13.6, wy);
    g.lineTo(18.4, wy + 1.2);
    g.strokePath();
  }

  // Pommel
  g.lineStyle(1.6, 0x090d16, 1);
  g.fillStyle(guardCol, 1);
  g.fillPoints(
    [
      { x: 16, y: 84 },
      { x: 20.5, y: 88.5 },
      { x: 16, y: 94 },
      { x: 11.5, y: 88.5 },
    ],
    true
  );
  g.strokePoints(
    [
      { x: 16, y: 84 },
      { x: 20.5, y: 88.5 },
      { x: 16, y: 94 },
      { x: 11.5, y: 88.5 },
    ],
    true
  );
  g.fillStyle(skin.edgeColor, 1);
  g.fillCircle(16, 89, 1.8);
}

function drawCollectibleSwordIcon(g, skin) {
  const lightBlade = skin.bladeColor;
  const darkBlade = shadeHexColor(skin.bladeColor, 0.65);
  const guardCol = skin.guardColor || 0x64748b;

  // Soft, subtle ground shimmer aura (no chunky cartoon ring)
  g.fillStyle(skin.edgeColor, 0.16);
  g.fillCircle(17, 17, 14);
  g.fillStyle(skin.coreColor, 0.14);
  g.fillCircle(17, 17, 9);

  // Crisp angled miniature forged blade (bottom-left 8,26 -> top-right 29,5)
  g.fillStyle(lightBlade, 1);
  g.fillPoints(
    [
      { x: 29, y: 5 },
      { x: 24, y: 6.5 },
      { x: 11.5, y: 19 },
      { x: 13.5, y: 21 },
    ],
    true
  );
  g.fillStyle(darkBlade, 1);
  g.fillPoints(
    [
      { x: 29, y: 5 },
      { x: 27.5, y: 10 },
      { x: 15, y: 22.5 },
      { x: 13.5, y: 21 },
    ],
    true
  );
  g.lineStyle(1.3, 0x090d16, 1);
  g.strokePoints(
    [
      { x: 29, y: 5 },
      { x: 27.5, y: 10 },
      { x: 15, y: 22.5 },
      { x: 11.5, y: 19 },
      { x: 24, y: 6.5 },
    ],
    true
  );

  // Glowing fuller vein
  g.lineStyle(1.2, skin.edgeColor, 0.95);
  g.beginPath();
  g.moveTo(25.5, 8.5);
  g.lineTo(14, 20);
  g.strokePath();

  // Compact crossguard
  g.lineStyle(1.2, 0x090d16, 1);
  g.fillStyle(guardCol, 1);
  g.fillPoints(
    [
      { x: 8.5, y: 17.5 },
      { x: 16.5, y: 25.5 },
      { x: 14.5, y: 27 },
      { x: 7, y: 19.5 },
    ],
    true
  );
  g.strokePoints(
    [
      { x: 8.5, y: 17.5 },
      { x: 16.5, y: 25.5 },
      { x: 14.5, y: 27 },
      { x: 7, y: 19.5 },
    ],
    true
  );

  // Grip & jewel pommel
  g.lineStyle(2.6, 0x451a03, 1);
  g.beginPath();
  g.moveTo(11, 23);
  g.lineTo(6.8, 27.2);
  g.strokePath();
  g.fillStyle(skin.edgeColor, 1);
  g.fillCircle(6, 28, 2.2);
  g.lineStyle(1, 0x090d16, 1);
  g.strokeCircle(6, 28, 2.2);
}

// Generates crisp textures into Phaser's texture cache once on boot.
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

  // 2. Orbs (XP, Large XP, Coin, Heal)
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
  makeOrb('orb_xp', 0x38bdf8, 0x0284c7);
  makeOrb('orb_xp_large', 0x34d399, 0x059669);
  makeOrb('orb_coin', 0xfbbf24, 0xd97706);
  makeOrb('orb_heal', 0xf43f5e, 0xbe123c);

  // Compact Professional Collectible Sword Pickups (34x34 per skin + default)
  for (const skin of SWORD_SKINS) {
    const g = scene.make.graphics({ x: 0, y: 0, add: false });
    drawCollectibleSwordIcon(g, skin);
    g.generateTexture(`orb_sword_${skin.id}`, 34, 34);
    g.destroy();
  }
  {
    const g = scene.make.graphics({ x: 0, y: 0, add: false });
    drawCollectibleSwordIcon(g, SWORD_SKINS[0]);
    g.generateTexture('orb_sword', 34, 34);
    g.destroy();
  }

  // 3. Hand-painted Arena Ground Tiles (256x256 seamless)
  for (const map of ARENA_MAPS) {
    const key = `tile_${map.id}`;
    const g = scene.make.graphics({ x: 0, y: 0, add: false });
    g.fillStyle(map.groundColor, 1);
    g.fillRect(0, 0, 256, 256);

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
    g.fillStyle(0x000000, 0.35);
    g.fillEllipse(32, 42, 42, 26);

    g.lineStyle(2.5, 0x090d16, 1);
    g.fillStyle(ch.primaryColor, 1);
    g.fillRoundedRect(16, 30, 32, 24, 8);
    g.strokeRoundedRect(16, 30, 32, 24, 8);

    g.fillStyle(ch.secondaryColor, 1);
    g.fillCircle(16, 30, 10);
    g.strokeCircle(16, 30, 10);
    g.fillCircle(48, 30, 10);
    g.strokeCircle(48, 30, 10);

    g.fillStyle(ch.primaryColor, 1);
    g.fillCircle(32, 32, 15);
    g.strokeCircle(32, 32, 15);

    g.fillStyle(ch.secondaryColor, 1);
    g.fillCircle(32, 24, 13);
    g.strokeCircle(32, 24, 13);

    g.fillStyle(0x0f172a, 1);
    g.fillRoundedRect(23, 21, 18, 7, 3);
    g.fillStyle(ch.visorColor, 1);
    g.fillCircle(27, 24.5, 2.3);
    g.fillCircle(37, 24.5, 2.3);

    g.generateTexture(`char_${ch.id}`, 64, 64);
    g.destroy();
  }

  // 5. Realistic Forged Sword Skins (32x96 beveled steel longswords)
  for (const skin of SWORD_SKINS) {
    const g = scene.make.graphics({ x: 0, y: 0, add: false });
    drawRealisticSword(g, skin);
    g.generateTexture(`sword_${skin.id}`, 32, 96);
    g.destroy();
  }

  // Giant Spinning Greatsword
  {
    const g = scene.make.graphics({ x: 0, y: 0, add: false });
    g.fillStyle(0xf43f5e, 0.35);
    g.fillTriangle(20, 2, 36, 78, 4, 78);
    g.lineStyle(2.5, 0x090d16, 1);
    g.fillStyle(0xe2e8f0, 1);
    g.fillTriangle(20, 6, 31, 78, 9, 78);
    g.strokeTriangle(20, 6, 31, 78, 9, 78);
    g.fillStyle(0xf97316, 0.95);
    g.fillTriangle(20, 16, 24, 75, 16, 75);
    g.fillStyle(0xf59e0b, 1);
    g.fillRoundedRect(6, 76, 28, 8, 3);
    g.strokeRoundedRect(6, 76, 28, 8, 3);
    g.fillStyle(0x334155, 1);
    g.fillRect(16, 84, 8, 16);
    g.generateTexture('sword_giant', 40, 104);
    g.destroy();
  }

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

  // 6. Champion / Boss Crown Badge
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
}
