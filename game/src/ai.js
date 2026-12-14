// Enemy AI: scores every reachable tile × every legal action and picks the best plan.
// It values kills, expected damage, focusing wounded heroes, good terrain and staying out of
// counterattack range — and it heals or uses area abilities when those beat a plain attack.

import { ABILITIES } from './config.js';
import { previewAttack } from './combat.js';
import { inRange, reachableTiles, shapeTiles } from './pathfinding.js';
import { aliveTeam, terrainAt } from './state.js';

// How much the AI wants to remove this hero: healers and mages first, wounded heroes sooner.
function targetValue(hero) {
  const classWeight = { cleric: 14, mage: 12, archer: 10, scout: 8, knight: 5 }[hero.cls] || 8;
  const wounded = (1 - hero.hp / hero.maxHp) * 16;
  return classWeight + wounded;
}

// Danger of ending a move on a tile: heroes who can reach it next activation, minus terrain cover.
function tileRisk(battle, unit, x, y) {
  const ground = terrainAt(battle, x, y);
  let risk = ground ? -(ground.def * 2 + ground.evade / 8) : 0;
  if (ground && ground.hazard) risk += 7;
  for (const hero of aliveTeam(battle, 'hero')) {
    const dist = Math.abs(hero.x - x) + Math.abs(hero.y - y);
    if (dist <= hero.move + hero.range[1]) risk += hero.atk * 0.32;
    if (dist === 1) risk += 2.5; // standing next to a hero invites flanks
  }
  return risk;
}

// Score attacking `hero` from tile (x,y) with the given power multiplier.
function attackScore(battle, unit, hero, x, y, power = 1) {
  const ghost = { ...unit, x, y };
  const p = previewAttack(battle, ghost, hero, power);
  const expected = (p.damage * p.hit) / 100 + ((p.critDamage - p.damage) * p.crit * p.hit) / 10000;
  let score = expected * 2.2 + targetValue(hero);
  if (p.kills && p.hit >= 70) score += 46; // secure the kill
  else if (p.damage >= hero.hp + hero.shield) score += 18;
  if (p.counter) score -= (p.counter.damage * p.counter.hit) / 100 * 1.5;
  return score;
}

// planEnemyTurn(battle, unit) -> { moveTo:{x,y,path}, action:{kind:'attack'|'ability'|'wait', target} }
export function planEnemyTurn(battle, unit) {
  const reachable = [...reachableTiles(battle, unit).values()];
  const heroes = aliveTeam(battle, 'hero');
  const ability = ABILITIES[unit.ability];
  let best = null;

  const consider = (score, moveTo, action) => {
    if (!best || score > best.score) best = { score, moveTo, action };
  };

  for (const node of reachable) {
    const risk = tileRisk(battle, unit, node.x, node.y);
    const advance = -Math.min(...heroes.map((h) => Math.abs(h.x - node.x) + Math.abs(h.y - node.y))) * 1.1;

    // Plain attacks from this tile.
    for (const hero of heroes) {
      if (inRange(battle, unit, hero.x, hero.y, unit.range, node.x, node.y)) {
        consider(attackScore(battle, unit, hero, node.x, node.y) - risk, node,
          { kind: 'attack', target: hero });
      }
    }

    // Signature ability from this tile.
    if (unit.ability === 'mend') {
      const wounded = aliveTeam(battle, 'enemy')
        .filter((a) => a.hp < a.maxHp - 4 && inRange(battle, unit, a.x, a.y, ability.range, node.x, node.y))
        .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
      if (wounded) {
        const healed = Math.min(ability.heal, wounded.maxHp - wounded.hp);
        consider(16 + healed * 1.7 - risk, node, { kind: 'ability', target: wounded });
      }
    } else if (unit.ability === 'shieldwall') {
      const near = aliveTeam(battle, 'enemy')
        .filter((a) => Math.abs(a.x - node.x) + Math.abs(a.y - node.y) <= 1).length;
      consider(6 + near * 5 - risk, node, { kind: 'ability', target: unit });
    } else if (unit.ability === 'poison') {
      for (const hero of heroes) {
        if (inRange(battle, unit, hero.x, hero.y, ability.range, node.x, node.y)) {
          consider(attackScore(battle, unit, hero, node.x, node.y) + 7 - risk, node,
            { kind: 'ability', target: hero });
        }
      }
    } else {
      // Area ability: try centring on each hero (and the tile between pairs) within range.
      const centres = new Set();
      for (const hero of heroes) {
        centres.add(`${hero.x},${hero.y}`);
        centres.add(`${hero.x + 1},${hero.y}`);
        centres.add(`${hero.x},${hero.y + 1}`);
      }
      for (const c of centres) {
        const [cx, cy] = c.split(',').map(Number);
        if (!inRange(battle, unit, cx, cy, ability.range, node.x, node.y)) continue;
        const tiles = shapeTiles(ability.shape, cx, cy);
        const victims = heroes.filter((h) => tiles.some((t) => t.x === h.x && t.y === h.y));
        if (victims.length === 0) continue;
        let score = victims.reduce(
          (s, h) => s + attackScore(battle, unit, h, node.x, node.y, ability.power) * 0.62, 0);
        if (victims.length >= 2) score += 14; // clustering heroes get punished
        if (ability.burn) score += victims.length * 4;
        consider(score - risk, node, { kind: 'ability', target: { x: cx, y: cy } });
      }
    }

    // No attack available: advance toward the heroes, preferring covered ground.
    consider(advance - risk + (node.x === unit.x && node.y === unit.y ? -6 : 0), node, { kind: 'wait' });
  }

  // A badly wounded non-brute enemy sometimes falls back toward its healer instead of trading.
  if (unit.hp <= unit.maxHp * 0.25 && unit.cls !== 'brute' && unit.cls !== 'golem' && best.action.kind === 'wait') {
    const healer = aliveTeam(battle, 'enemy').find((a) => a.ability === 'mend');
    if (healer) {
      const retreat = reachable
        .map((node) => ({ node, d: Math.abs(node.x - healer.x) + Math.abs(node.y - healer.y) }))
        .sort((a, b) => a.d - b.d)[0];
      if (retreat) return { moveTo: retreat.node, action: { kind: 'wait' } };
    }
  }
  return { moveTo: best.moveTo, action: best.action };
}
