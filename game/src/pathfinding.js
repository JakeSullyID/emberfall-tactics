// Movement and range geometry: Dijkstra over terrain costs, attack-range tiles, ability shapes.
// Enemies block movement entirely; allies can be passed through but not stopped on.

import { GRID_H, GRID_W } from './config.js';
import { terrainAt, unitAt } from './state.js';

export const key = (x, y) => `${x},${y}`;
export const manhattan = (ax, ay, bx, by) => Math.abs(ax - bx) + Math.abs(ay - by);
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

// reachableTiles(battle, unit) -> Map "x,y" -> {x, y, cost, path:[{x,y}...]} for every tile the
// unit can end its move on within its movement points (including staying put at cost 0).
export function reachableTiles(battle, unit) {
  const best = new Map();
  const start = { x: unit.x, y: unit.y, cost: 0, path: [{ x: unit.x, y: unit.y }] };
  best.set(key(unit.x, unit.y), start);
  const frontier = [start];
  while (frontier.length) {
    frontier.sort((a, b) => a.cost - b.cost);
    const cur = frontier.shift();
    if (best.get(key(cur.x, cur.y)).cost < cur.cost) continue;
    for (const [dx, dy] of DIRS) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (nx < 0 || ny < 0 || nx >= GRID_W || ny >= GRID_H) continue;
      const terrain = terrainAt(battle, nx, ny);
      if (!terrain || !Number.isFinite(terrain.cost)) continue;
      const occupant = unitAt(battle, nx, ny);
      if (occupant && occupant.team !== unit.team) continue; // enemies block the path
      const cost = cur.cost + terrain.cost;
      if (cost > unit.move) continue;
      const prev = best.get(key(nx, ny));
      if (prev && prev.cost <= cost) continue;
      const node = { x: nx, y: ny, cost, path: [...cur.path, { x: nx, y: ny }] };
      best.set(key(nx, ny), node);
      frontier.push(node);
    }
  }
  // Cannot stop on an ally's tile.
  for (const [k, node] of [...best]) {
    const occupant = unitAt(battle, node.x, node.y);
    if (occupant && occupant.id !== unit.id) best.delete(k);
  }
  return best;
}

// Effective [min, max] range from a tile: high ground extends ranged attacks by one.
export function effectiveRange(battle, unit, fromX = unit.x, fromY = unit.y, range = unit.range) {
  const terrain = terrainAt(battle, fromX, fromY);
  const bonus = terrain && terrain.rangeBonus && range[1] > 1 ? terrain.rangeBonus : 0;
  return [range[0], range[1] + bonus];
}

export function inRange(battle, unit, tx, ty, range = unit.range, fromX = unit.x, fromY = unit.y) {
  const [lo, hi] = effectiveRange(battle, unit, fromX, fromY, range);
  const d = manhattan(fromX, fromY, tx, ty);
  return d >= lo && d <= hi;
}

// Every tile the unit could attack from its current position (for the red range overlay).
export function attackTiles(battle, unit, range = unit.range) {
  const tiles = [];
  for (let y = 0; y < GRID_H; y++) {
    for (let x = 0; x < GRID_W; x++) {
      if (inRange(battle, unit, x, y, range)) tiles.push({ x, y });
    }
  }
  return tiles;
}

// Union of attack tiles from every reachable tile — the full threat zone shown while moving.
export function threatTiles(battle, unit) {
  const seen = new Set();
  const tiles = [];
  for (const node of reachableTiles(battle, unit).values()) {
    for (let y = 0; y < GRID_H; y++) {
      for (let x = 0; x < GRID_W; x++) {
        if (seen.has(key(x, y))) continue;
        if (inRange(battle, unit, x, y, unit.range, node.x, node.y)) {
          seen.add(key(x, y));
          tiles.push({ x, y });
        }
      }
    }
  }
  return tiles;
}

// Tiles an ability shape covers around a centre tile, clipped to the board.
export function shapeTiles(shape, cx, cy) {
  const offsets = {
    single: [[0, 0]],
    plus: [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]],
    cross: [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2]],
    block: [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]],
  }[shape] || [[0, 0]];
  return offsets
    .map(([dx, dy]) => ({ x: cx + dx, y: cy + dy }))
    .filter((t) => t.x >= 0 && t.y >= 0 && t.x < GRID_W && t.y < GRID_H);
}

// Adjacent living units of a team (flank/support maths and Shieldwall).
export function adjacentUnits(battle, x, y, team = null) {
  return DIRS
    .map(([dx, dy]) => unitAt(battle, x + dx, y + dy))
    .filter((u) => u && (!team || u.team === team));
}
