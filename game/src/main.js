// Emberfall Tactics — game orchestration: screens, activation flow, player commands,
// enemy turns, animations and screenshot staging (?shot=cover|ability|enemy|victory).

import { ABILITIES, MAPS } from './config.js';
import { planEnemyTurn } from './ai.js';
import { isMuted, setMuted, sfx } from './audio.js';
import { previewAttack, resolveAbility, resolveAttack, startOfActivation } from './combat.js';
import { attachInput } from './input.js';
import { attackTiles, inRange, reachableTiles, shapeTiles } from './pathfinding.js';
import { BOARD_X, BOARD_Y, TILE, VIEW_H, VIEW_W, drawGame } from './render.js';
import {
  activeUnit, aliveTeam, battleScore, checkBattleEnd, createBattle, pushLog, rebuildQueue, unitAt,
} from './state.js';

const canvas = document.getElementById('game');
canvas.width = VIEW_W;
canvas.height = VIEW_H;
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

const params = new URLSearchParams(location.search);
const shot = params.get('shot');
const seed = Number(params.get('seed') || 7);

const ui = {
  screen: 'title', battle: createBattle(0, 'normal', seed),
  mapIndex: 0, difficulty: 'normal',
  mode: 'move', hoverTile: null, hoverUnit: null, hoverPath: null,
  cursor: { x: 1, y: 3 }, keyboardMode: false, mouse: null,
  moveTiles: null, attackTilesList: null, abilityTilesList: null,
  preview: null, previewTarget: null, hasTargets: false,
  buttons: [], floaters: [], particles: [], projectiles: [],
  banner: null, help: false, muted: false, animating: false,
  endShown: false, finalScore: 0, time: 0, frozen: Boolean(shot),
};

let tasks = [];
let moving = null;
let preMove = null;
let lastPhase = null;

function schedule(fn, delay) {
  if (ui.frozen) return;
  tasks.push({ fn, at: performance.now() + delay });
}

function announce(line) {
  if (statusEl) statusEl.textContent = line;
}

function showBanner(title, sub, color) {
  ui.banner = { title, sub, color, at: ui.time };
}

// ---------- overlays & preview ----------

function refreshOverlays() {
  const battle = ui.battle;
  const unit = activeUnit(battle);
  ui.moveTiles = null;
  ui.attackTilesList = null;
  ui.abilityTilesList = null;
  ui.hasTargets = false;
  if (!unit || battle.over || unit.team !== 'hero' || ui.screen !== 'battle') return;
  if (!unit.moved && ui.mode !== 'target-ability') ui.moveTiles = reachableTiles(battle, unit);
  ui.attackTilesList = attackTiles(battle, unit);
  ui.hasTargets = aliveTeam(battle, 'enemy').some((e) => inRange(battle, unit, e.x, e.y));
  if (ui.mode === 'target-ability') {
    const ability = ABILITIES[unit.ability];
    ui.attackTilesList = null; // the orange ability shape is the only overlay that matters here
    const focus = ui.hoverTile || ui.cursor;
    if (focus && inRange(battle, unit, focus.x, focus.y, ability.range)) {
      ui.abilityTilesList = shapeTiles(ability.shape, focus.x, focus.y);
    }
  }
}

function refreshHover(tile) {
  ui.hoverTile = tile;
  ui.hoverUnit = tile ? unitAt(ui.battle, tile.x, tile.y) : null;
  ui.hoverPath = null;
  ui.preview = null;
  ui.previewTarget = null;
  const unit = activeUnit(ui.battle);
  if (tile && ui.moveTiles) {
    const node = ui.moveTiles.get(`${tile.x},${tile.y}`);
    if (node) ui.hoverPath = node.path;
  }
  if (unit && unit.team === 'hero' && ui.hoverUnit && ui.hoverUnit.team === 'enemy'
      && inRange(ui.battle, unit, ui.hoverUnit.x, ui.hoverUnit.y)) {
    ui.preview = previewAttack(ui.battle, unit, ui.hoverUnit);
    ui.previewTarget = ui.hoverUnit;
  }
  if (unit && ui.mode === 'target-ability' && tile) {
    const ability = ABILITIES[unit.ability];
    if (inRange(ui.battle, unit, tile.x, tile.y, ability.range)) {
      const tiles = shapeTiles(ability.shape, tile.x, tile.y);
      const victim = ui.battle.units.find((u) => u.alive && u.team === 'enemy'
        && tiles.some((t) => t.x === u.x && t.y === u.y));
      if (victim && ability.power) {
        ui.preview = previewAttack(ui.battle, unit, victim, ability.power);
        ui.previewTarget = victim;
      }
    }
  }
  refreshOverlays();
}

// ---------- effects from combat events ----------

function tileCenter(unit) {
  return {
    x: BOARD_X + (unit.px + 0.5) * TILE,
    y: BOARD_Y + (unit.py + 0.5) * TILE - 14,
  };
}

function burst(x, y, color, count = 16, speed = 130) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const v = speed * (0.3 + Math.random() * 0.9);
    ui.particles.push({
      x, y, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v - 50,
      r: 2 + Math.random() * 3.4, color, age: 0, life: 520 + Math.random() * 420,
    });
  }
}

function applyEvents(events) {
  for (const event of events) {
    if (event.type === 'floater') {
      const c = tileCenter(event.unit);
      ui.floaters.push({
        text: event.text, x: c.x, y: c.y - 26, color: event.color, big: event.big, age: 0, life: 1250,
      });
      if (event.text === 'MISS') sfx('miss');
      else if (event.text.includes('CRIT')) sfx('crit');
      else if (event.text.startsWith('−')) sfx('hit');
    } else if (event.type === 'strike') {
      const from = tileCenter(event.from);
      const to = tileCenter(event.to);
      if (event.ranged) {
        ui.projectiles.push({
          x0: from.x, y0: from.y, x1: to.x, y1: to.y, age: 0, dur: 300,
          color: event.from.team === 'hero' ? '#ffe9b0' : '#ffb37a',
        });
        sfx('swing');
      } else {
        const dx = Math.sign(event.to.x - event.from.x) * 16;
        const dy = Math.sign(event.to.y - event.from.y) * 12;
        event.from.lungeX = dx;
        event.from.lungeY = dy;
        sfx('swing');
      }
    } else if (event.type === 'blast') {
      sfx('blast');
      for (const t of event.tiles) {
        burst(BOARD_X + (t.x + 0.5) * TILE, BOARD_Y + (t.y + 0.5) * TILE,
          event.kind === 'volley' ? '#ffe9b0' : '#ff8a3c', 9, 105);
      }
    } else if (event.type === 'heal') {
      const c = tileCenter(event.unit);
      burst(c.x, c.y, '#8dffb0', 18, 80);
      sfx('heal');
    } else if (event.type === 'death') {
      const c = tileCenter(event.unit);
      burst(c.x, c.y, event.unit.team === 'hero' ? '#6eb4ff' : '#ff8a6a', 30, 170);
      sfx('death');
    } else if (event.type === 'ability') {
      const c = tileCenter(event.unit);
      burst(c.x, c.y - 18, '#ffd97a', 14, 90);
    }
  }
}

// ---------- movement animation ----------

function animateMove(unit, path, done) {
  if (!path || path.length < 2) { done(); return; }
  ui.animating = true;
  sfx('move');
  moving = { unit, path, seg: 0, t: 0, done };
}

function stepMovement(dt) {
  if (!moving) return;
  const speed = 5.2; // tiles per second
  moving.t += (dt / 1000) * speed;
  const { unit, path } = moving;
  while (moving.t >= 1 && moving.seg < path.length - 1) {
    moving.t -= 1;
    moving.seg++;
  }
  const from = path[moving.seg];
  const to = path[Math.min(moving.seg + 1, path.length - 1)];
  const t = Math.min(1, moving.t);
  unit.px = from.x + (to.x - from.x) * t;
  unit.py = from.y + (to.y - from.y) * t;
  if (moving.seg >= path.length - 1) {
    unit.px = unit.x;
    unit.py = unit.y;
    const done = moving.done;
    moving = null;
    ui.animating = false;
    done();
  }
}

// ---------- activation flow ----------

function newBattle(mapIndex, difficulty) {
  ui.mapIndex = mapIndex;
  ui.difficulty = difficulty;
  ui.battle = createBattle(mapIndex, difficulty, seed + mapIndex * 31);
  ui.screen = 'battle';
  ui.endShown = false;
  ui.floaters = []; ui.particles = []; ui.projectiles = [];
  tasks = []; moving = null; preMove = null; lastPhase = null;
  showBanner(ui.battle.map.name, ui.battle.map.objective, 'rgba(38,30,58,0.95)');
  announce(`${ui.battle.map.name}. ${ui.battle.map.objective}`);
  schedule(() => startActivation(), 500);
}

function startActivation() {
  const battle = ui.battle;
  if (checkBattleEnd(battle)) return finishBattle();
  const unit = activeUnit(battle);
  if (!unit || !unit.alive) return advanceTurn();
  ui.cursor = { x: unit.x, y: unit.y };
  ui.mode = unit.team === 'hero' ? 'move' : 'enemy';
  preMove = null;
  const events = [];
  startOfActivation(battle, unit, events);
  applyEvents(events);
  const phase = unit.team;
  if (phase !== lastPhase) {
    lastPhase = phase;
    if (phase === 'enemy') showBanner('ENEMY PHASE', `${unit.name} moves first — hold the line!`, 'rgba(84,26,32,0.95)');
    else if (battle.round > 1 || battle.log.length > 2) {
      showBanner('YOUR TURN', `${unit.name} the ${unit.cls} is ready.`, 'rgba(28,48,84,0.95)');
    }
    sfx('turn');
  }
  announce(`${unit.name}'s activation. HP ${unit.hp} of ${unit.maxHp}.`);
  refreshHover(ui.cursor);
  if (battle.over) return schedule(finishBattle, 800);
  if (!unit.alive) return schedule(advanceTurn, 700);
  if (unit.team === 'enemy') schedule(() => enemyTurn(unit), 780);
}

function advanceTurn() {
  const battle = ui.battle;
  if (checkBattleEnd(battle)) return finishBattle();
  battle.turnIndex++;
  while (battle.turnIndex < battle.queue.length) {
    const next = battle.units.find((u) => u.id === battle.queue[battle.turnIndex]);
    if (next && next.alive) break;
    battle.turnIndex++;
  }
  if (battle.turnIndex >= battle.queue.length) {
    battle.round++;
    rebuildQueue(battle);
    pushLog(battle, `— Round ${battle.round} —`);
    showBanner(`ROUND ${battle.round}`, 'Initiative reshuffles. Fastest first.', 'rgba(38,30,58,0.95)');
    lastPhase = null;
    schedule(startActivation, 650);
    return;
  }
  startActivation();
}

function finishBattle() {
  const battle = ui.battle;
  ui.finalScore = battleScore(battle);
  ui.mode = 'over';
  refreshOverlays();
  sfx(battle.over === 'victory' ? 'victory' : 'defeat');
  announce(battle.over === 'victory' ? 'Victory!' : 'Defeat.');
  schedule(() => { ui.endShown = true; }, 950);
}

function endActivation(unit) {
  unit.acted = true;
  ui.mode = 'done';
  ui.preview = null;
  ui.previewTarget = null;
  refreshOverlays();
  schedule(advanceTurn, 720);
}

// ---------- player commands ----------

function playerUnit() {
  const unit = activeUnit(ui.battle);
  return unit && unit.team === 'hero' && !ui.battle.over && !ui.animating && !ui.help ? unit : null;
}

function doPlayerMove(unit, node) {
  preMove = { x: unit.x, y: unit.y };
  unit.x = node.x;
  unit.y = node.y;
  unit.moved = true;
  ui.mode = 'action';
  animateMove(unit, node.path, () => {
    ui.cursor = { x: unit.x, y: unit.y };
    refreshHover(ui.cursor);
    announce(`${unit.name} moved. Choose an attack, ability, or wait.`);
  });
  refreshOverlays();
}

function doPlayerAttack(unit, target) {
  const events = [];
  resolveAttack(ui.battle, unit, target, events);
  applyEvents(events);
  endActivation(unit);
}

function doPlayerAbility(unit, target) {
  const events = [];
  resolveAbility(ui.battle, unit, target, events);
  applyEvents(events);
  endActivation(unit);
}

function onTileClick(tile) {
  const unit = playerUnit();
  if (!unit || ui.screen !== 'battle' || ui.endShown) return;
  const battle = ui.battle;
  const occupant = unitAt(battle, tile.x, tile.y);
  const ability = ABILITIES[unit.ability];

  if (ui.mode === 'target-attack') {
    if (occupant && occupant.team === 'enemy' && inRange(battle, unit, tile.x, tile.y)) {
      return doPlayerAttack(unit, occupant);
    }
    ui.mode = unit.moved ? 'action' : 'move';
    return refreshHover(tile);
  }
  if (ui.mode === 'target-ability') {
    if (ability.target === 'ally' && occupant && occupant.team === 'hero'
        && inRange(battle, unit, tile.x, tile.y, ability.range)) {
      return doPlayerAbility(unit, occupant);
    }
    if (ability.target === 'enemy' && occupant && occupant.team === 'enemy'
        && inRange(battle, unit, tile.x, tile.y, ability.range)) {
      return doPlayerAbility(unit, occupant);
    }
    if (ability.target === 'tile' && inRange(battle, unit, tile.x, tile.y, ability.range)) {
      return doPlayerAbility(unit, tile);
    }
    ui.mode = unit.moved ? 'action' : 'move';
    return refreshHover(tile);
  }
  // Direct attack: clicking a foe in range strikes without entering target mode first.
  if (occupant && occupant.team === 'enemy' && inRange(battle, unit, tile.x, tile.y)) {
    return doPlayerAttack(unit, occupant);
  }
  if (!unit.moved && ui.moveTiles) {
    const node = ui.moveTiles.get(`${tile.x},${tile.y}`);
    if (node && (node.x !== unit.x || node.y !== unit.y)) return doPlayerMove(unit, node);
  }
  if (occupant && occupant.id === unit.id) sfx('select');
  refreshHover(tile);
}

function onButton(id) {
  sfx('select');
  if (id.startsWith('map-')) { ui.mapIndex = Number(id.slice(4)); return; }
  if (id.startsWith('diff-')) { ui.difficulty = id.slice(5); return; }
  if (id === 'start') return newBattle(ui.mapIndex, ui.difficulty);
  if (id === 'menu') {
    ui.screen = 'title';
    ui.battle = createBattle(ui.mapIndex, ui.difficulty, seed);
    ui.endShown = false;
    tasks = [];
    return;
  }
  if (id === 'next') return newBattle(Math.min(MAPS.length - 1, ui.battle.mapIndex + 1), ui.difficulty);
  if (id === 'retry') return newBattle(ui.battle.mapIndex, ui.difficulty);
  if (id === 'help') { ui.help = true; return; }
  if (id === 'close-help') { ui.help = false; return; }
  if (id === 'sound') { ui.muted = !ui.muted; setMuted(ui.muted); return; }

  const unit = playerUnit();
  if (!unit) return;
  if (id === 'attack' && ui.hasTargets) {
    ui.mode = 'target-attack';
    const first = aliveTeam(ui.battle, 'enemy').find((e) => inRange(ui.battle, unit, e.x, e.y));
    if (first) { ui.cursor = { x: first.x, y: first.y }; refreshHover(ui.cursor); }
  } else if (id === 'ability') {
    if (unit.ability === 'shieldwall') doPlayerAbility(unit, unit);
    else {
      ui.mode = 'target-ability';
      refreshHover(ui.cursor);
    }
  } else if (id === 'wait') {
    pushLog(ui.battle, `${unit.name} holds position.`);
    endActivation(unit);
  } else if (id === 'undo' && unit.moved && preMove) {
    unit.x = preMove.x; unit.y = preMove.y;
    unit.px = unit.x; unit.py = unit.y;
    unit.moved = false;
    preMove = null;
    ui.mode = 'move';
    ui.cursor = { x: unit.x, y: unit.y };
    refreshHover(ui.cursor);
  }
  refreshOverlays();
}

function cycleTarget() {
  const unit = playerUnit();
  if (!unit) return;
  const ability = ABILITIES[unit.ability];
  const pool = ui.mode === 'target-ability' && ability.target === 'ally'
    ? aliveTeam(ui.battle, 'hero')
    : aliveTeam(ui.battle, 'enemy');
  const range = ui.mode === 'target-ability' ? ability.range : unit.range;
  const targets = pool.filter((t) => inRange(ui.battle, unit, t.x, t.y, range));
  if (!targets.length) return;
  const idx = targets.findIndex((t) => t.x === ui.cursor.x && t.y === ui.cursor.y);
  const next = targets[(idx + 1) % targets.length];
  ui.cursor = { x: next.x, y: next.y };
  ui.keyboardMode = true;
  refreshHover(ui.cursor);
}

function onKey(key) {
  if (key === 'h') { ui.help = !ui.help; return; }
  if (key === 'm') { ui.muted = !ui.muted; setMuted(ui.muted); return; }
  if (ui.help) { if (key === 'escape' || key === 'enter') ui.help = false; return; }
  if (ui.screen === 'title') { if (key === 'enter' || key === 'space') newBattle(ui.mapIndex, ui.difficulty); return; }
  if (ui.endShown) { if (key === 'enter') onButton(ui.battle.over === 'victory' && ui.battle.mapIndex < 2 ? 'next' : 'retry'); return; }
  const unit = playerUnit();
  if (!unit) return;
  if (key === '1') onButton('attack');
  else if (key === '2') onButton('ability');
  else if (key === 'space') onButton('wait');
  else if (key === 'u') onButton('undo');
  else if (key === 'q' || key === 'tab') cycleTarget();
  else if (key === 'escape') {
    ui.mode = unit.moved ? 'action' : 'move';
    refreshHover(ui.cursor);
  } else if (key === 'enter') onTileClick(ui.cursor);
}

// ---------- enemy turn ----------

function enemyTurn(unit) {
  const battle = ui.battle;
  if (battle.over || !unit.alive) return advanceTurn();
  const plan = planEnemyTurn(battle, unit);
  const node = plan.moveTo;
  const moved = node && (node.x !== unit.x || node.y !== unit.y);
  if (moved) {
    unit.x = node.x;
    unit.y = node.y;
    unit.moved = true;
  }
  animateMove(unit, moved ? node.path : null, () => {
    if (battle.over) return finishBattle();
    const events = [];
    if (plan.action.kind === 'attack' && plan.action.target.alive) {
      resolveAttack(battle, unit, plan.action.target, events);
    } else if (plan.action.kind === 'ability') {
      resolveAbility(battle, unit, plan.action.target, events);
    } else {
      pushLog(battle, `${unit.name} advances and waits.`);
    }
    applyEvents(events);
    endActivation(unit);
  });
}

// ---------- screenshot staging ----------

function place(unit, x, y, hp = null) {
  unit.x = x; unit.y = y; unit.px = x; unit.py = y;
  if (hp !== null) unit.hp = hp;
}
function byName(name) { return ui.battle.units.find((u) => u.name === name); }
function setActive(name) {
  const unit = byName(name);
  ui.battle.queue = [unit.id, ...ui.battle.queue.filter((id) => id !== unit.id)];
  ui.battle.turnIndex = 0;
  unit.moved = false; unit.acted = false;
  ui.cursor = { x: unit.x, y: unit.y };
  return unit;
}

function stageShot() {
  ui.screen = 'battle';
  ui.time = 1400;
  if (shot === 'cover') {
    ui.battle = createBattle(0, 'normal', seed);
    place(byName('Lyra'), 6, 3, 17);
    place(byName('Bram'), 6, 4, 24);
    place(byName('Fenn'), 5, 5, 22);
    place(byName('Sera'), 4, 6, 18);
    place(byName('Miren'), 4, 3, 20);
    place(byName('Ghor'), 8, 3, 21);
    place(byName('Vess'), 10, 2, 19);
    place(byName('Ith'), 9, 5, 14);
    place(byName('Mora'), 10, 5, 18);
    byName('Bram').shield = 6;
    ui.battle.round = 3;
    ui.battle.log = [
      'Bram holds the bridge with Shieldwall (+6 shield).',
      'Ith poisons Fenn from the flank.',
      'Lyra draws on Ghor — check the preview!',
    ];
    const lyra = setActive('Lyra');
    ui.mode = 'target-attack';
    refreshOverlays();
    refreshHover({ x: 8, y: 3 });
    ui.cursor = { x: 8, y: 3 };
    announce(`${lyra.name} to act.`);
  } else if (shot === 'ability') {
    ui.battle = createBattle(1, 'normal', seed);
    ui.mapIndex = 1;
    place(byName('Sera'), 5, 5, 15);
    place(byName('Bram'), 4, 6, 26);
    place(byName('Lyra'), 3, 6, 20);
    place(byName('Miren'), 6, 6, 19);
    place(byName('Fenn'), 7, 5, 18);
    place(byName('Ghor'), 5, 3, 25);
    place(byName('Dun'), 6, 3, 24);
    place(byName('Ith'), 5, 4, 16);
    place(byName('Mora'), 5, 1, 18);
    place(byName('Vess'), 2, 1, 19);
    ui.battle.round = 2;
    ui.battle.log = [
      'The raiders cluster in the chapel door.',
      'Sera raises her ember staff…',
      'Ember Nova: plus-shaped fire, then burning.',
    ];
    setActive('Sera');
    ui.mode = 'target-ability';
    refreshOverlays();
    refreshHover({ x: 5, y: 3 });
    ui.cursor = { x: 5, y: 3 };
    // Blast preview particles frozen mid-air for the still.
    for (const t of shapeTiles('plus', 5, 3)) {
      burst(BOARD_X + (t.x + 0.5) * TILE, BOARD_Y + (t.y + 0.5) * TILE, '#ff8a3c', 7, 60);
    }
    ui.particles.forEach((p) => { p.age = 140; });
  } else if (shot === 'enemy') {
    ui.battle = createBattle(0, 'normal', seed);
    place(byName('Bram'), 7, 3, 15);
    place(byName('Lyra'), 5, 2, 17);
    place(byName('Fenn'), 6, 5, 13);
    place(byName('Sera'), 4, 5, 18);
    place(byName('Miren'), 5, 4, 20);
    place(byName('Ghor'), 8, 3, 26);
    place(byName('Ith'), 7, 5, 20);
    byName('Fenn').poison = 3;
    ui.battle.round = 4;
    ui.battle.log = [
      'Bram takes the bridge and braces.',
      'Ghor answers with a Gate Slam!',
      'Fenn is poisoned — Miren must cleanse him.',
    ];
    setActive('Ghor');
    ui.mode = 'enemy';
    ui.banner = { title: 'ENEMY PHASE', sub: 'Ghor the Ash Brute slams the bridge!', color: 'rgba(84,26,32,0.95)', at: 1150 };
    ui.floaters.push({
      text: '−9', x: BOARD_X + 7.5 * TILE, y: BOARD_Y + 3 * TILE - 34,
      color: '#ff8a7a', big: true, age: 120, life: 1250,
    });
    burst(BOARD_X + 7.5 * TILE, BOARD_Y + 3.5 * TILE, '#ffb37a', 18, 120);
    ui.particles.forEach((p) => { p.age = 180; });
    refreshOverlays();
    refreshHover({ x: 7, y: 3 });
  } else if (shot === 'victory') {
    ui.battle = createBattle(2, 'normal', seed);
    ui.mapIndex = 2;
    for (const enemy of aliveTeam(ui.battle, 'enemy')) { enemy.alive = false; enemy.hp = 0; }
    place(byName('Bram'), 5, 3, 19);
    place(byName('Lyra'), 4, 4, 14);
    place(byName('Sera'), 6, 4, 11);
    place(byName('Miren'), 5, 5, 17);
    place(byName('Fenn'), 6, 2, 9);
    byName('Bram').shield = 4;
    ui.battle.round = 7;
    ui.battle.kills = 8;
    ui.battle.damageDealt = 214;
    ui.battle.damageTaken = 96;
    ui.battle.over = 'victory';
    ui.finalScore = battleScore(ui.battle);
    ui.endShown = true;
    ui.mode = 'over';
    setActive('Bram');
    refreshOverlays();
  }
}

// ---------- main loop ----------

let lastFrame = performance.now();
function frame(now) {
  const dt = Math.min(80, now - lastFrame);
  lastFrame = now;
  if (!ui.frozen) {
    ui.time = now;
    const due = tasks.filter((t) => t.at <= now);
    tasks = tasks.filter((t) => t.at > now);
    for (const t of due) t.fn();
    stepMovement(dt);
    for (const list of [ui.floaters, ui.particles, ui.projectiles]) {
      for (const item of list) item.age += dt;
    }
    ui.floaters = ui.floaters.filter((f) => f.age < f.life);
    ui.particles = ui.particles.filter((p) => {
      p.x += (p.vx * dt) / 1000;
      p.y += (p.vy * dt) / 1000;
      p.vy += 260 * (dt / 1000);
      return p.age < p.life;
    });
    ui.projectiles = ui.projectiles.filter((p) => p.age < p.dur);
    for (const unit of ui.battle.units) {
      unit.flash = Math.max(0, unit.flash - dt / 260);
      unit.lungeX *= Math.pow(0.0018, dt / 1000);
      unit.lungeY *= Math.pow(0.0018, dt / 1000);
      if (Math.abs(unit.lungeX) < 0.2) unit.lungeX = 0;
      if (Math.abs(unit.lungeY) < 0.2) unit.lungeY = 0;
    }
  }
  drawGame(ctx, ui);
  requestAnimationFrame(frame);
}

attachInput(canvas, ui, {
  onTileClick,
  onButton,
  onHover: (tile) => { if (ui.screen === 'battle') refreshHover(tile); },
  onKey,
});

if (shot) stageShot();
else refreshOverlays();

// Handle for automated play-testing (headless verification drives the same handlers a player uses).
window.__emberfall = {
  ui, onTileClick, onButton, onKey, newBattle,
  active: () => activeUnit(ui.battle),
  muted: () => isMuted(),
};

requestAnimationFrame(frame);
