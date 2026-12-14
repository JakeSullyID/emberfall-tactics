// Battle state: builds a fight from a map definition and owns the initiative (turn) order.
// A battle is plain data; rules modules read it, the renderer only draws it.

import { CLASSES, DIFFICULTIES, GRID_H, GRID_W, MAPS, TERRAIN } from './config.js';

// Small seeded RNG so a battle (and every screenshot staging) is reproducible from its seed.
export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

let nextId = 1;

function makeUnit([cls, name, x, y], team, difficulty) {
  const c = CLASSES[cls];
  const hpScale = team === 'enemy' ? difficulty.enemyHp : 1;
  const maxHp = Math.round(c.hp * hpScale);
  return {
    id: nextId++, cls, name, team, x, y,
    hp: maxHp, maxHp,
    atk: c.atk + (team === 'enemy' ? difficulty.enemyAtk : 0),
    def: c.def, move: c.move, range: [...c.range], spd: c.spd,
    ability: c.ability, shield: 0, burn: 0, poison: 0,
    moved: false, acted: false, alive: true,
    px: x, py: y, // pixel-space position (in tiles) for slide animation
    flash: 0, lungeX: 0, lungeY: 0,
  };
}

// createBattle(mapIndex, difficultyKey, seed) -> fresh battle state for that map.
export function createBattle(mapIndex, difficultyKey = 'normal', seed = 1) {
  const map = MAPS[mapIndex];
  const difficulty = DIFFICULTIES[difficultyKey];
  const units = [
    ...map.heroes.map((s) => makeUnit(s, 'hero', difficulty)),
    ...map.enemies.map((s) => makeUnit(s, 'enemy', difficulty)),
  ];
  const battle = {
    mapIndex, map, difficultyKey, seed,
    rng: makeRng(seed * 7919 + mapIndex * 104729 + 13),
    units, round: 1, queue: [], turnIndex: 0,
    log: [`${map.name} — ${map.objective}`],
    kills: 0, losses: 0, damageDealt: 0, damageTaken: 0, over: null,
  };
  rebuildQueue(battle);
  return battle;
}

// Initiative: fastest first; ties go to heroes, then to the unit that spawned earlier.
export function rebuildQueue(battle) {
  battle.queue = battle.units
    .filter((u) => u.alive)
    .sort((a, b) => b.spd - a.spd || (a.team === b.team ? a.id - b.id : a.team === 'hero' ? -1 : 1))
    .map((u) => u.id);
  battle.turnIndex = 0;
}

export function unitById(battle, id) {
  return battle.units.find((u) => u.id === id) || null;
}

export function activeUnit(battle) {
  return unitById(battle, battle.queue[battle.turnIndex]);
}

export function unitAt(battle, x, y) {
  return battle.units.find((u) => u.alive && u.x === x && u.y === y) || null;
}

export function terrainAt(battle, x, y) {
  if (x < 0 || y < 0 || x >= GRID_W || y >= GRID_H) return null;
  return TERRAIN[battle.map.rows[y][x]];
}

export function terrainChar(battle, x, y) {
  return battle.map.rows[y][x];
}

export function aliveTeam(battle, team) {
  return battle.units.filter((u) => u.alive && u.team === team);
}

// Upcoming activations after the current one, wrapping into a fresh round — for the turn-order strip.
export function upcomingTurns(battle, count = 9) {
  const out = [];
  const alive = new Set(battle.units.filter((u) => u.alive).map((u) => u.id));
  let idx = battle.turnIndex;
  let guard = 0;
  while (out.length < count && guard++ < 200) {
    const id = battle.queue[idx % battle.queue.length];
    if (alive.has(id)) out.push(unitById(battle, id));
    idx++;
    if (idx % battle.queue.length === 0 && out.length > 0) {
      // Next round re-sorts; approximate with the same order for display purposes.
    }
  }
  return out;
}

export function pushLog(battle, line) {
  battle.log.push(line);
  if (battle.log.length > 40) battle.log.shift();
}

// Win/lose check. Returns 'victory' | 'defeat' | null and stamps battle.over.
export function checkBattleEnd(battle) {
  if (battle.over) return battle.over;
  if (aliveTeam(battle, 'enemy').length === 0) battle.over = 'victory';
  else if (aliveTeam(battle, 'hero').length === 0) battle.over = 'defeat';
  return battle.over;
}

// Score shown on the victory panel: speed, survival and damage all count.
export function battleScore(battle) {
  const heroesAlive = aliveTeam(battle, 'hero').length;
  const hpLeft = aliveTeam(battle, 'hero').reduce((s, u) => s + u.hp, 0);
  return Math.max(0, 1000 + heroesAlive * 250 + hpLeft * 5 - (battle.round - 1) * 60 + battle.kills * 40);
}
