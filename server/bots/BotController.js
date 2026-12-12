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

  // 1. Keep inside current safe zone & arena boundary
  const bx = bot.x;
  const by = bot.y;
  const distSqCenter = bx * bx + by * by;
  const activeZone = Math.min(ARENA_RADIUS, state.safeRadius || ARENA_RADIUS);
  const safeBorder = Math.max(120, activeZone - 240);
  if (distSqCenter > safeBorder * safeBorder) {
    const distFromCenter = Math.sqrt(distSqCenter) || 1;
    const push = Math.min(4.2, (distFromCenter - safeBorder) / 95 + 1.0);
    steerX -= (bx / distFromCenter) * push * 2.6;
    steerY -= (by / distFromCenter) * push * 2.6;
  }

  const mySwords = bot.swordCount || 1;

  // 2. Evaluate ALL fighters equally (NPC enemies + rival players)
  let nearestPrey = null;
  let nearestPreyDistSq = 780 * 780;
  let nearestThreat = null;
  let nearestThreatDistSq = 540 * 540;

  const evaluateTarget = (other) => {
    const dx = other.x - bx;
    const dy = other.y - by;
    const dSq = dx * dx + dy * dy;
    const oSwords = other.swordCount || 1;

    if (oSwords > mySwords || (mySwords <= 2 && oSwords >= mySwords)) {
      const dangerR = oSwords >= mySwords + 4 ? 540 : 450;
      if (dSq < dangerR * dangerR && dSq < nearestThreatDistSq) {
        nearestThreatDistSq = dSq;
        nearestThreat = other;
      }
    } else if (bot.isKing || mySwords > oSwords || (mySwords >= 2 && mySwords === oSwords && dSq < 360 * 360)) {
      if (dSq < nearestPreyDistSq) {
        nearestPreyDistSq = dSq;
        nearestPrey = other;
      }
    }
  };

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
    evaluateTarget(enemy);
  });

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
    if (isPvpMode && other.invulnTimer <= 0.35) {
      evaluateTarget(other);
    }
  });

  // 3. Find nearest Sword/XP/Coin orb within reactRadius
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

  const lowSwords = mySwords <= 2;

  if (nearestThreat && nearestThreatDistSq > 90 * 90) {
    const d = Math.sqrt(nearestThreatDistSq) || 1;
    const awayX = (bx - nearestThreat.x) / d;
    const awayY = (by - nearestThreat.y) / d;
    steerX += awayX * 2.6;
    steerY += awayY * 2.6;
    if (nearestOrb && nearestOrb.kind === 'sword') {
      const ox = nearestOrb.x - bx;
      const oy = nearestOrb.y - by;
      const od = Math.hypot(ox, oy) || 1;
      if ((ox / od) * awayX + (oy / od) * awayY > 0.15) {
        steerX += (ox / od) * 0.9;
        steerY += (oy / od) * 0.9;
      }
    }
  } else if (lowSwords && nearestOrb) {
    const dx = nearestOrb.x - bx;
    const dy = nearestOrb.y - by;
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    steerX += (dx / d) * 1.6;
    steerY += (dy / d) * 1.6;
  } else if (nearestPrey && (mySwords > (nearestPrey.swordCount || 1) || nearestPreyDistSq < 540 * 540 || bot.isKing || !nearestOrb)) {
    const dx = nearestPrey.x - bx;
    const dy = nearestPrey.y - by;
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    steerX += (dx / d) * 1.55;
    steerY += (dy / d) * 1.55;
  } else if (nearestOrb) {
    const dx = nearestOrb.x - bx;
    const dy = nearestOrb.y - by;
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    steerX += (dx / d) * 1.4;
    steerY += (dy / d) * 1.4;
  } else {
    const seed = bot.botSeed || 1;
    const angle = state.matchTime * 0.6 + seed * 1.7;
    steerX += Math.cos(angle) * 0.9;
    steerY += Math.sin(angle) * 0.9;
  }

  const magSq = steerX * steerX + steerY * steerY;
  if (magSq < 0.0025) return { dirX: 0, dirY: 0 };
  const mag = Math.sqrt(magSq);
  const ndx = steerX / mag;
  const ndy = steerY / mag;

  // Snap to 8-way keyboard directions (smooth human-like WASD quantization)
  const absX = Math.abs(ndx);
  const absY = Math.abs(ndy);
  let qx = 0;
  let qy = 0;
  if (absX > 0.38 && absY > 0.38) {
    qx = ndx > 0 ? 0.707 : -0.707;
    qy = ndy > 0 ? 0.707 : -0.707;
  } else if (absX >= absY) {
    qx = ndx > 0 ? 1 : -1;
    qy = 0;
  } else {
    qx = 0;
    qy = ndy > 0 ? 1 : -1;
  }

  return { dirX: qx, dirY: qy };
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
