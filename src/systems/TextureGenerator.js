import Phaser from 'phaser';
import { ARENA_MAPS, CHARACTERS, SWORD_SKINS } from '../data/gameConfig.js';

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

  // Collectible Sword Pickup (glowing golden-orange aura with metallic blade)
  {
    const g = scene.make.graphics({ x: 0, y: 0, add: false });
    g.fillStyle(0xf97316, 0.3);
    g.fillCircle(20, 20, 18);
    g.lineStyle(2, 0xfbbf24, 0.85);
    g.strokeCircle(20, 20, 15);
    // Angled metallic blade
    g.lineStyle(2, 0x0f172a, 1);
    g.fillStyle(0xe2e8f0, 1);
    g.fillTriangle(29, 8, 17, 25, 13, 21);
    g.strokeTriangle(29, 8, 17, 25, 13, 21);
    g.fillStyle(0xf97316, 0.9);
    g.fillTriangle(27, 10, 18, 22, 16, 20);
    // Crossguard & hilt
    g.fillStyle(0xfbbf24, 1);
    g.fillRoundedRect(10, 20, 10, 4, 1.5);
    g.fillStyle(0x7c2d12, 1);
    g.fillCircle(12, 27, 3);
    g.generateTexture('orb_sword', 40, 40);
    g.destroy();
  }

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

  // 5. Sword Skins (24x64 sharp metallic blades with glowing edges)
  for (const skin of SWORD_SKINS) {
    const g = scene.make.graphics({ x: 0, y: 0, add: false });
    // Outer edge glow
    g.fillStyle(skin.edgeColor, 0.45);
    g.fillTriangle(12, 2, 22, 44, 2, 44);

    // Metallic blade body
    g.lineStyle(2, 0x0f172a, 1);
    g.fillStyle(skin.bladeColor, 1);
    g.fillTriangle(12, 5, 19, 44, 5, 44);
    g.strokeTriangle(12, 5, 19, 44, 5, 44);

    // Glowing molten/rune core edge
    g.fillStyle(skin.coreColor, 0.9);
    g.fillTriangle(12, 10, 14, 42, 10, 42);

    // Crossguard
    g.fillStyle(0x475569, 1);
    g.fillRoundedRect(4, 43, 16, 6, 2);
    g.strokeRoundedRect(4, 43, 16, 6, 2);

    // Grip & Pommel
    g.fillStyle(0x7c2d12, 1);
    g.fillRect(10, 49, 4, 10);
    g.fillStyle(skin.edgeColor, 1);
    g.fillCircle(12, 60, 3.5);

    g.generateTexture(`sword_${skin.id}`, 24, 64);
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
}
