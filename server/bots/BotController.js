import { ARENA_RADIUS, UPGRADE_POOL } from '../../src/data/gameConfig.js';

// Deterministic, server-controlled AI bot steering and upgrade selection
export function updateBotInput(bot, state, dt, isPvpMode) {
  if (!bot.alive) return { dirX: 0, dirY: 0 };

  const difficulty = bot.botDifficulty || 'veteran';
  const reactRadius = difficulty === 'ace' ? 460 : difficulty === 'veteran' ? 380 : 300;
  const fleeHpRatio = difficulty === 'ace' ? 0.25 : difficulty === 'veteran' ? 0.3 : 0.2;

  let steerX = 0;
  let steerY = 0;

  // 1. Keep away from arena boundary
  const distFromCenter = Math.hypot(bot.x, bot.y);
  if (distFromCenter > ARENA_RADIUS - 160) {
    const push = (distFromCenter - (ARENA_RADIUS - 160)) / 120;
    steerX -= (bot.x / (distFromCenter || 1)) * push * 2.5;
    steerY -= (bot.y / (distFromCenter || 1)) * push * 2.5;
  }

  // 2. Dodge boss telegraph AoE zones
  state.enemies.forEach((enemy) => {
    if (enemy.isBoss && enemy.telegraphTimer > 0 && enemy.telegraphRadius > 0) {
      const dx = bot.x - enemy.telegraphX;
      const dy = bot.y - enemy.telegraphY;
      const d = Math.hypot(dx, dy);
      if (d < enemy.telegraphRadius + 45) {
        const nx = d > 0.1 ? dx / d : Math.cos(bot.id.length);
        const ny = d > 0.1 ? dy / d : Math.sin(bot.id.length);
        steerX += nx * 3.5;
        steerY += ny * 3.5;
      }
    }
  });

  // 3. Evaluate nearby enemies by sword count (hunt weaker, flee stronger)
  let nearestPrey = null;
  let nearestPreyDist = Infinity;
  let nearestThreat = null;
  let nearestThreatDist = 230;
  state.enemies.forEach((enemy) => {
    const d = Math.hypot(enemy.x - bot.x, enemy.y - bot.y);
    if ((enemy.swordCount || 1) >= bot.swordCount) {
      if (d < nearestThreatDist) {
        nearestThreatDist = d;
        nearestThreat = enemy;
      }
    } else if (d < nearestPreyDist) {
      nearestPreyDist = d;
      nearestPrey = enemy;
    }
  });

  // 4. Find nearest Sword/XP/Coin/Heal orb
  let nearestOrb = null;
  let nearestOrbScore = Infinity;
  state.orbs.forEach((orb) => {
    const d = Math.hypot(orb.x - bot.x, orb.y - bot.y);
    if (d > reactRadius) return;
    const weight =
      orb.kind === 'sword'
        ? 0.36
        : orb.kind === 'heal' && bot.hp < bot.maxHp * 0.7
        ? 0.35
        : orb.kind === 'xp_large'
        ? 0.65
        : 1.0;
    if (d * weight < nearestOrbScore) {
      nearestOrbScore = d * weight;
      nearestOrb = orb;
    }
  });

  // 5. PvP target evaluation
  let nearestRival = null;
  let nearestRivalDist = Infinity;
  if (isPvpMode) {
    state.players.forEach((other) => {
      if (other.id === bot.id || !other.alive || other.invulnTimer > 0) return;
      const d = Math.hypot(other.x - bot.x, other.y - bot.y);
      if (d < nearestRivalDist) {
        nearestRivalDist = d;
        nearestRival = other;
      }
    });
  }

  const lowHp = bot.hp < bot.maxHp * fleeHpRatio;

  if (nearestThreat) {
    const dx = bot.x - nearestThreat.x;
    const dy = bot.y - nearestThreat.y;
    const d = Math.hypot(dx, dy) || 1;
    steerX += (dx / d) * 2.5;
    steerY += (dy / d) * 2.5;
  } else if (lowHp && nearestPrey && nearestPreyDist < 180) {
    const dx = bot.x - nearestPrey.x;
    const dy = bot.y - nearestPrey.y;
    const d = Math.hypot(dx, dy) || 1;
    steerX += (dx / d) * 1.8;
    steerY += (dy / d) * 1.8;
  } else if (nearestOrb && nearestOrbScore < 240) {
    const dx = nearestOrb.x - bot.x;
    const dy = nearestOrb.y - bot.y;
    const d = Math.hypot(dx, dy) || 1;
    steerX += (dx / d) * 1.6;
    steerY += (dy / d) * 1.6;
  } else if (isPvpMode && nearestRival && nearestRivalDist < 360 && bot.swordCount > nearestRival.swordCount) {
    const dx = nearestRival.x - bot.x;
    const dy = nearestRival.y - bot.y;
    const d = Math.hypot(dx, dy) || 1;
    steerX += (dx / d) * 1.3;
    steerY += (dy / d) * 1.3;
  } else if (nearestPrey) {
    const dx = nearestPrey.x - bot.x;
    const dy = nearestPrey.y - bot.y;
    const d = Math.hypot(dx, dy) || 1;
    steerX += (dx / d) * 1.15;
    steerY += (dy / d) * 1.15;
  } else {
    // Gentle patrol wander deterministic by time & bot id
    const seed = bot.botSeed || 1;
    const angle = state.matchTime * 0.6 + seed * 1.7;
    steerX += Math.cos(angle) * 0.8;
    steerY += Math.sin(angle) * 0.8;
  }

  // Soft separation from other players to prevent clumping
  state.players.forEach((other) => {
    if (other.id === bot.id || !other.alive) return;
    const dx = bot.x - other.x;
    const dy = bot.y - other.y;
    const d = Math.hypot(dx, dy);
    if (d > 0 && d < 65) {
      steerX += (dx / d) * 0.9;
      steerY += (dy / d) * 0.9;
    }
  });

  const mag = Math.hypot(steerX, steerY);
  if (mag < 0.05) return { dirX: 0, dirY: 0 };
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
