import { ARENA_RADIUS } from '../../src/data/gameConfig.js';

// Deterministic, server-controlled AI bot steering using fast squared-distance scans
export function updateBotInput(bot, state, _dt, isPvpMode) {
  if (!bot.alive) return { dirX: 0, dirY: 0 };

  const difficulty = bot.botDifficulty || 'veteran';
  const reactRadius = difficulty === 'ace' ? 460 : difficulty === 'veteran' ? 380 : 300;
  const reactRadiusSq = reactRadius * reactRadius;
  const fleeHpRatio = difficulty === 'ace' ? 0.25 : difficulty === 'veteran' ? 0.3 : 0.2;

  let steerX = 0;
  let steerY = 0;

  // 1. Keep away from arena boundary
  const bx = bot.x;
  const by = bot.y;
  const distSqCenter = bx * bx + by * by;
  const safeBorder = ARENA_RADIUS - 160;
  if (distSqCenter > safeBorder * safeBorder) {
    const distFromCenter = Math.sqrt(distSqCenter) || 1;
    const push = (distFromCenter - safeBorder) / 120;
    steerX -= (bx / distFromCenter) * push * 2.5;
    steerY -= (by / distFromCenter) * push * 2.5;
  }

  // 2. Evaluate nearby enemies (boss telegraph dodge + prey/threat)
  let nearestPrey = null;
  let nearestPreyDistSq = Infinity;
  let nearestThreat = null;
  let nearestThreatDistSq = 230 * 230;

  state.enemies.forEach((enemy) => {
    if (enemy.isBoss && enemy.telegraphTimer > 0 && enemy.telegraphRadius > 0) {
      const tx = bx - enemy.telegraphX;
      const ty = by - enemy.telegraphY;
      const tdSq = tx * tx + ty * ty;
      const avoidR = enemy.telegraphRadius + 45;
      if (tdSq < avoidR * avoidR) {
        const td = Math.sqrt(tdSq);
        const nx = td > 0.1 ? tx / td : Math.cos(bot.id.length);
        const ny = td > 0.1 ? ty / td : Math.sin(bot.id.length);
        steerX += nx * 3.5;
        steerY += ny * 3.5;
      }
    }

    const dx = enemy.x - bx;
    const dy = enemy.y - by;
    const dSq = dx * dx + dy * dy;
    if ((enemy.swordCount || 1) >= bot.swordCount) {
      if (dSq < nearestThreatDistSq) {
        nearestThreatDistSq = dSq;
        nearestThreat = enemy;
      }
    } else if (dSq < nearestPreyDistSq) {
      nearestPreyDistSq = dSq;
      nearestPrey = enemy;
    }
  });

  // 3. Find nearest Sword/XP/Coin/Heal orb within reactRadius
  let nearestOrb = null;
  let nearestOrbScoreSq = Infinity;
  state.orbs.forEach((orb) => {
    const dx = orb.x - bx;
    const dy = orb.y - by;
    const dSq = dx * dx + dy * dy;
    if (dSq > reactRadiusSq) return;
    const weightSq =
      orb.kind === 'sword'
        ? 0.11
        : orb.kind === 'xp_large'
        ? 0.42
        : 1.0;
    const scoreSq = dSq * weightSq;
    if (scoreSq < nearestOrbScoreSq) {
      nearestOrbScoreSq = scoreSq;
      nearestOrb = orb;
    }
  });

  // 4. PvP target & soft separation in a single player scan
  let nearestRival = null;
  let nearestRivalDistSq = 360 * 360;
  state.players.forEach((other) => {
    if (other.id === bot.id || !other.alive) return;
    const dx = bx - other.x;
    const dy = by - other.y;
    const dSq = dx * dx + dy * dy;
    if (dSq > 0 && dSq < 65 * 65) {
      const d = Math.sqrt(dSq);
      steerX += (dx / d) * 0.9;
      steerY += (dy / d) * 0.9;
    }
    if (isPvpMode && other.invulnTimer <= 0 && bot.swordCount > other.swordCount && dSq < nearestRivalDistSq) {
      nearestRivalDistSq = dSq;
      nearestRival = other;
    }
  });

  const lowSwords = (bot.swordCount || 0) <= 1;

  if (nearestThreat) {
    const dx = bx - nearestThreat.x;
    const dy = by - nearestThreat.y;
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    steerX += (dx / d) * 2.5;
    steerY += (dy / d) * 2.5;
  } else if (lowSwords && nearestPrey && nearestPreyDistSq < 180 * 180) {
    const dx = bx - nearestPrey.x;
    const dy = by - nearestPrey.y;
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    steerX += (dx / d) * 1.8;
    steerY += (dy / d) * 1.8;
  } else if (nearestOrb && nearestOrbScoreSq < 240 * 240) {
    const dx = nearestOrb.x - bx;
    const dy = nearestOrb.y - by;
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    steerX += (dx / d) * 1.6;
    steerY += (dy / d) * 1.6;
  } else if (nearestRival) {
    const dx = nearestRival.x - bx;
    const dy = nearestRival.y - by;
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    steerX += (dx / d) * 1.3;
    steerY += (dy / d) * 1.3;
  } else if (nearestPrey) {
    const dx = nearestPrey.x - bx;
    const dy = nearestPrey.y - by;
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    steerX += (dx / d) * 1.15;
    steerY += (dy / d) * 1.15;
  } else {
    const seed = bot.botSeed || 1;
    const angle = state.matchTime * 0.6 + seed * 1.7;
    steerX += Math.cos(angle) * 0.8;
    steerY += Math.sin(angle) * 0.8;
  }

  const magSq = steerX * steerX + steerY * steerY;
  if (magSq < 0.0025) return { dirX: 0, dirY: 0 };
  const mag = Math.sqrt(magSq);
  return { dirX: steerX / mag, dirY: steerY / mag };
}

export function pickBotUpgrade(choices) {
  if (!choices || choices.length === 0) return null;
  const priority = ['add_orbit', 'unlock_lightning', 'unlock_fire', 'unlock_shield', 'unlock_shadow', 'stat_damage'];
  for (const id of priority) {
    const found = choices.find((c) => c.id === id);
    if (found) return found.id;
  }
  return choices[0].id;
}
