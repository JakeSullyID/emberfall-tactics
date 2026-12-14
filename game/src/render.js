// Canvas renderer: the board, terrain, unit figures, range overlays, turn-order strip,
// sidebar (unit card, actions, damage preview, log) and the title / end / help panels.
// Pure drawing — it reads ui state, registers clickable buttons, and never mutates the battle.

import { ABILITIES, CLASSES, DIFFICULTIES, ENEMY_COLORS, GRID_H, GRID_W, HERO_COLORS, MAPS, TERRAIN } from './config.js';
import { activeUnit, terrainAt, terrainChar, upcomingTurns } from './state.js';

export const VIEW_W = 1280;
export const VIEW_H = 720;
export const BOARD_X = 24;
export const BOARD_Y = 96;
export const TILE = 66;
export const SIDE_X = 840;
export const SIDE_W = 416;

export const tileToPx = (x, y) => ({ px: BOARD_X + x * TILE, py: BOARD_Y + y * TILE });
export function pxToTile(px, py) {
  const x = Math.floor((px - BOARD_X) / TILE);
  const y = Math.floor((py - BOARD_Y) / TILE);
  return x >= 0 && y >= 0 && x < GRID_W && y < GRID_H ? { x, y } : null;
}

const INK = '#f3ead8';
const DIM = '#b8ab90';
const PANEL = 'rgba(24,20,32,0.92)';
const GOLD = '#ffd97a';

function hash(x, y, n) {
  let h = (x * 374761393 + y * 668265263 + n * 2246822519) >>> 0;
  h = (h ^ (h >> 13)) * 1274126177 >>> 0;
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function panel(ctx, x, y, w, h, fill = PANEL) {
  rr(ctx, x, y, w, h, 12);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,217,122,0.35)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function text(ctx, str, x, y, size, color = INK, align = 'left', weight = '600', font = 'Georgia, serif') {
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

function wrap(ctx, str, x, y, maxW, size, color = DIM, lineH = null, font = 'Verdana, sans-serif') {
  ctx.font = `400 ${size}px ${font}`;
  const words = str.split(' ');
  let line = '';
  let cy = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxW && line) {
      text(ctx, line, x, cy, size, color, 'left', '400', font);
      line = word;
      cy += lineH || size + 5;
    } else line = trial;
  }
  if (line) text(ctx, line, x, cy, size, color, 'left', '400', font);
  return cy + (lineH || size + 5);
}

function button(ctx, ui, id, x, y, w, h, label, opts = {}) {
  const enabled = opts.enabled !== false;
  const hovered = ui.mouse && ui.mouse.x >= x && ui.mouse.x <= x + w && ui.mouse.y >= y && ui.mouse.y <= y + h;
  rr(ctx, x, y, w, h, 9);
  ctx.fillStyle = !enabled ? 'rgba(70,64,80,0.55)'
    : opts.primary ? (hovered ? '#e8a83e' : '#c98a2d')
    : opts.active ? '#37507e'
    : hovered ? 'rgba(84,72,110,0.95)' : 'rgba(52,44,72,0.92)';
  ctx.fill();
  ctx.strokeStyle = opts.active ? GOLD : 'rgba(255,217,122,0.45)';
  ctx.lineWidth = opts.active ? 2.5 : 1.2;
  ctx.stroke();
  text(ctx, label, x + w / 2, y + h / 2 + 1, opts.size || 16,
    !enabled ? '#8b8496' : opts.primary ? '#241708' : INK, 'center', '700', 'Verdana, sans-serif');
  if (enabled) ui.buttons.push({ id, x, y, w, h });
}

// ---------- terrain ----------

const TILE_FILL = {
  '.': ['#6d6248', '#655a42'], 'F': ['#3f5a3a', '#385134'], 'H': ['#7d6c4c', '#746344'],
  'R': ['#6a6258', '#61584e'], '~': ['#2c5d7d', '#285671'], '=': ['#8a6f4d', '#806647'],
  'V': ['#4c3a36', '#44322e'], '+': ['#5d6b52', '#54634a'], '#': ['#3c3a44', '#35333d'],
};

function drawTerrain(ctx, battle, x, y, time) {
  const ch = terrainChar(battle, x, y);
  const { px, py } = tileToPx(x, y);
  const [a, b] = TILE_FILL[ch];
  ctx.fillStyle = (x + y) % 2 ? a : b;
  ctx.fillRect(px, py, TILE, TILE);
  // Deterministic ground speckle so the field reads as painted, not flat.
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    ctx.arc(px + 6 + hash(x, y, i) * (TILE - 12), py + 6 + hash(y, x, i + 9) * (TILE - 12), 1.6, 0, 7);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(20,16,24,0.35)';
  ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
  const cx = px + TILE / 2, cy = py + TILE / 2;

  if (ch === 'F') {
    for (const [ox, oy, s] of [[-16, 8, 1], [14, 12, 0.85], [0, -8, 1.15]]) {
      ctx.fillStyle = '#4a3421';
      ctx.fillRect(cx + ox - 2.5, cy + oy + 8 * s, 5, 9 * s);
      for (let tier = 0; tier < 3; tier++) {
        ctx.fillStyle = ['#2c4a2e', '#35603a', '#407348'][tier];
        ctx.beginPath();
        const w = (17 - tier * 4.5) * s, top = cy + oy - 22 * s + tier * 10 * s;
        ctx.moveTo(cx + ox - w, top + 16 * s);
        ctx.lineTo(cx + ox, top);
        ctx.lineTo(cx + ox + w, top + 16 * s);
        ctx.closePath(); ctx.fill();
      }
    }
  } else if (ch === 'H') {
    ctx.fillStyle = 'rgba(255,240,200,0.20)';
    ctx.beginPath(); ctx.ellipse(cx, cy + 6, 26, 15, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(60,44,24,0.55)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(cx, cy + 6, 26, 15, 0, Math.PI * 0.1, Math.PI * 0.9); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(cx, cy + 2, 16, 9, 0, Math.PI * 0.1, Math.PI * 0.9); ctx.stroke();
    text(ctx, '▲', cx, py + 12, 13, 'rgba(255,240,200,0.8)', 'center', '700', 'Verdana, sans-serif');
  } else if (ch === 'R') {
    ctx.fillStyle = '#9a9184';
    ctx.fillRect(px + 8, py + 18, 9, 30);
    ctx.fillRect(px + TILE - 18, py + 26, 9, 22);
    ctx.fillStyle = '#b3aa9a';
    ctx.fillRect(px + 5, py + 13, 15, 7);
    ctx.fillRect(px + TILE - 21, py + 21, 15, 7);
    ctx.fillStyle = '#7e7668';
    ctx.beginPath(); ctx.arc(px + 24, py + TILE - 12, 6, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(px + TILE - 26, py + TILE - 9, 4.5, 0, 7); ctx.fill();
  } else if (ch === '~') {
    ctx.strokeStyle = 'rgba(190,230,255,0.55)'; ctx.lineWidth = 2.4;
    for (let i = 0; i < 3; i++) {
      const wy = py + 16 + i * 17;
      const off = Math.sin(time / 480 + x * 1.7 + i * 2.1) * 4;
      ctx.beginPath();
      ctx.moveTo(px + 7 + off, wy);
      ctx.quadraticCurveTo(px + TILE / 2 + off, wy - 6, px + TILE - 7 + off, wy);
      ctx.stroke();
    }
  } else if (ch === '=') {
    ctx.fillStyle = '#6e5638';
    ctx.fillRect(px, py + 5, TILE, 7);
    ctx.fillRect(px, py + TILE - 12, TILE, 7);
    ctx.strokeStyle = 'rgba(40,26,12,0.6)'; ctx.lineWidth = 2;
    for (let i = 1; i < 4; i++) {
      ctx.beginPath(); ctx.moveTo(px + (TILE / 4) * i, py + 12); ctx.lineTo(px + (TILE / 4) * i, py + TILE - 12); ctx.stroke();
    }
  } else if (ch === 'V') {
    const glow = 0.65 + Math.sin(time / 260 + x * 3 + y) * 0.3;
    ctx.fillStyle = '#241a18';
    ctx.beginPath(); ctx.ellipse(cx, cy + 4, 22, 14, 0, 0, 7); ctx.fill();
    const grad = ctx.createRadialGradient(cx, cy + 4, 2, cx, cy + 4, 20);
    grad.addColorStop(0, `rgba(255,190,80,${glow})`);
    grad.addColorStop(0.55, `rgba(240,90,40,${glow * 0.8})`);
    grad.addColorStop(1, 'rgba(120,30,20,0)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.ellipse(cx, cy + 4, 20, 13, 0, 0, 7); ctx.fill();
    text(ctx, '♨', cx, py + 12, 14, 'rgba(255,180,110,0.95)', 'center', '700', 'Verdana, sans-serif');
  } else if (ch === '+') {
    ctx.strokeStyle = 'rgba(200,255,210,0.5)'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.ellipse(cx, cy + 8, 23, 13, 0, 0, 7); ctx.stroke();
    ctx.fillStyle = '#8fe3b0';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 22); ctx.lineTo(cx + 8, cy - 6); ctx.lineTo(cx, cy + 6); ctx.lineTo(cx - 8, cy - 6);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath(); ctx.moveTo(cx, cy - 22); ctx.lineTo(cx + 8, cy - 6); ctx.lineTo(cx, cy - 6); ctx.closePath(); ctx.fill();
  } else if (ch === '#') {
    ctx.fillStyle = '#55525f';
    ctx.fillRect(px + 5, py + 12, TILE - 10, TILE - 20);
    ctx.fillStyle = '#686473';
    ctx.fillRect(px + 5, py + 12, TILE - 10, 10);
    ctx.strokeStyle = 'rgba(16,14,20,0.7)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(px + TILE / 2, py + 22); ctx.lineTo(px + TILE / 2 - 5, py + TILE - 8); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(px + 8, py + 38); ctx.lineTo(px + TILE - 8, py + 34); ctx.stroke();
  }
}

// ---------- unit figures ----------

function drawFigure(ctx, unit, cx, cy, scale, time, ghost = false) {
  const colors = unit.team === 'hero' ? HERO_COLORS : ENEMY_COLORS;
  const big = unit.cls === 'golem' || unit.cls === 'brute';
  const s = scale * (big ? 1.14 : 1);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  if (ghost) ctx.globalAlpha = 0.55;
  // Shadow + cloak body.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(0, 24, 17, 6, 0, 0, 7); ctx.fill();
  const bodyGrad = ctx.createLinearGradient(0, -14, 0, 26);
  bodyGrad.addColorStop(0, colors.main);
  bodyGrad.addColorStop(1, colors.dark);
  ctx.fillStyle = unit.flash > 0.4 ? '#ffffff' : bodyGrad;
  ctx.beginPath();
  ctx.moveTo(-13, 25); ctx.quadraticCurveTo(-15, -4, -8, -13);
  ctx.lineTo(8, -13); ctx.quadraticCurveTo(15, -4, 13, 25);
  ctx.quadraticCurveTo(0, 20, -13, 25);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(10,8,14,0.65)'; ctx.lineWidth = 1.6; ctx.stroke();
  // Belt + trim.
  ctx.fillStyle = colors.trim;
  ctx.fillRect(-10, 6, 20, 3.4);
  // Head.
  const skin = unit.cls === 'wraith' ? '#cfd6cf' : unit.cls === 'golem' ? '#6b6672' : '#e8b98d';
  ctx.fillStyle = skin;
  ctx.beginPath(); ctx.arc(0, -19, 8.2, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(10,8,14,0.5)'; ctx.stroke();
  // Eyes.
  ctx.fillStyle = unit.team === 'enemy' ? '#ff5a3c' : '#20242e';
  ctx.beginPath(); ctx.arc(-2.8, -19, 1.25, 0, 7); ctx.arc(2.8, -19, 1.25, 0, 7); ctx.fill();

  const steel = '#c9d2dc', wood = '#7a5230';
  switch (unit.cls) {
    case 'knight': {
      ctx.fillStyle = steel;
      ctx.beginPath(); ctx.arc(0, -21, 9, Math.PI, 0); ctx.fill();
      ctx.fillRect(-9, -21, 18, 4);
      ctx.fillStyle = '#e8a83e';
      ctx.beginPath(); ctx.moveTo(0, -34); ctx.quadraticCurveTo(9, -28, 6, -20); ctx.lineTo(0, -24); ctx.closePath(); ctx.fill();
      // Shield + sword.
      ctx.fillStyle = '#37507e';
      ctx.beginPath(); ctx.moveTo(-19, -8); ctx.lineTo(-9, -11); ctx.lineTo(-9, 8); ctx.quadraticCurveTo(-14, 15, -19, 8); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = GOLD; ctx.lineWidth = 1.6; ctx.stroke();
      text(ctx, '✦', -14, 0, 11, GOLD, 'center', '700', 'Verdana, sans-serif');
      ctx.strokeStyle = steel; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(13, 4); ctx.lineTo(22, -14); ctx.stroke();
      ctx.strokeStyle = wood; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(10, 1); ctx.lineTo(16, 6); ctx.stroke();
      break;
    }
    case 'archer': case 'stinger': {
      ctx.fillStyle = unit.cls === 'archer' ? '#3f6b3a' : '#5e2a33';
      ctx.beginPath(); ctx.arc(0, -20, 10, Math.PI * 0.95, Math.PI * 2.05); ctx.lineTo(8, -12); ctx.lineTo(-8, -12); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = wood; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(15, -2, 16, -1.25, 1.25); ctx.stroke();
      ctx.strokeStyle = 'rgba(240,240,240,0.85)'; ctx.lineWidth = 1.2;
      const bx = 15 + Math.cos(1.25) * 16, by = Math.sin(1.25) * 16;
      ctx.beginPath(); ctx.moveTo(bx, -2 - by); ctx.lineTo(bx - 5, -2); ctx.lineTo(bx, -2 + by); ctx.stroke();
      ctx.strokeStyle = steel; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(2, -2); ctx.lineTo(bx + 4, -2); ctx.stroke();
      break;
    }
    case 'mage': case 'hexer': {
      ctx.fillStyle = unit.cls === 'mage' ? '#5a3d8a' : '#3d2150';
      ctx.beginPath(); ctx.moveTo(-11, -24); ctx.lineTo(3, -42); ctx.lineTo(11, -24); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.ellipse(0, -24, 13, 4, 0, 0, 7); ctx.fill();
      text(ctx, '✦', 0, -31, 10, GOLD, 'center', '700', 'Verdana, sans-serif');
      ctx.strokeStyle = wood; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(15, 16); ctx.lineTo(17, -20); ctx.stroke();
      const pulse = 4.6 + Math.sin(time / 240 + unit.id) * 1.1;
      const orb = ctx.createRadialGradient(17, -24, 1, 17, -24, pulse + 5);
      orb.addColorStop(0, '#ffe9b0'); orb.addColorStop(0.5, '#ff8a3c'); orb.addColorStop(1, 'rgba(255,90,40,0)');
      ctx.fillStyle = orb;
      ctx.beginPath(); ctx.arc(17, -24, pulse + 5, 0, 7); ctx.fill();
      break;
    }
    case 'cleric': case 'acolyte': {
      ctx.strokeStyle = GOLD; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.ellipse(0, -31, 9, 3.4, 0, 0, 7); ctx.stroke();
      ctx.strokeStyle = wood; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(15, 16); ctx.lineTo(15, -18); ctx.stroke();
      ctx.strokeStyle = unit.cls === 'cleric' ? '#8fe3b0' : '#ffb37a'; ctx.lineWidth = 3.4;
      ctx.beginPath(); ctx.moveTo(15, -26); ctx.lineTo(15, -14); ctx.moveTo(9, -21); ctx.lineTo(21, -21); ctx.stroke();
      break;
    }
    case 'scout': case 'wraith': {
      ctx.fillStyle = unit.cls === 'scout' ? '#2e4a4f' : '#2c2c38';
      ctx.beginPath(); ctx.arc(0, -20, 10, Math.PI * 0.9, Math.PI * 2.1); ctx.lineTo(7, -11); ctx.lineTo(-7, -11); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(12,12,18,0.85)';
      ctx.fillRect(-7, -17, 14, 5);
      ctx.strokeStyle = steel; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.moveTo(12, 6); ctx.lineTo(21, -4); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-12, 6); ctx.lineTo(-19, -2); ctx.stroke();
      break;
    }
    case 'brute': {
      ctx.fillStyle = '#e8dcc4';
      for (const dir of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(dir * 7, -25); ctx.quadraticCurveTo(dir * 17, -30, dir * 16, -18);
        ctx.quadraticCurveTo(dir * 11, -21, dir * 7, -19); ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = colors.dark;
      ctx.beginPath(); ctx.arc(-14, -10, 8, 0, 7); ctx.arc(14, -10, 8, 0, 7); ctx.fill();
      ctx.strokeStyle = wood; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(16, 8); ctx.lineTo(24, -14); ctx.stroke();
      ctx.fillStyle = '#5d4630';
      ctx.beginPath(); ctx.arc(25, -17, 7, 0, 7); ctx.fill();
      break;
    }
    case 'golem': {
      ctx.fillStyle = '#55525f';
      ctx.beginPath(); ctx.arc(-15, -11, 9.5, 0, 7); ctx.arc(15, -11, 9.5, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(20,18,26,0.8)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(-6, -8); ctx.lineTo(-2, 4); ctx.lineTo(-7, 14); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(8, -6); ctx.lineTo(5, 6); ctx.stroke();
      const core = 5 + Math.sin(time / 300) * 1.4;
      const grad = ctx.createRadialGradient(0, 1, 1, 0, 1, core + 6);
      grad.addColorStop(0, '#fff0c0'); grad.addColorStop(0.5, '#ff7a30'); grad.addColorStop(1, 'rgba(255,80,30,0)');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(0, 1, core + 6, 0, 7); ctx.fill();
      break;
    }
    default: break;
  }
  ctx.restore();
}

function drawUnit(ctx, battle, unit, ui, time) {
  const isActive = activeUnit(battle)?.id === unit.id && !battle.over;
  const bob = isActive ? Math.sin(time / 280) * 2.2 : 0;
  const cx = BOARD_X + (unit.px + 0.5) * TILE + unit.lungeX;
  const cy = BOARD_Y + (unit.py + 0.5) * TILE + 4 + bob + unit.lungeY;
  const { px, py } = tileToPx(unit.x, unit.y);
  // Team ring on the ground.
  ctx.strokeStyle = unit.team === 'hero' ? 'rgba(110,180,255,0.95)' : 'rgba(255,110,90,0.95)';
  ctx.lineWidth = isActive ? 3.6 : 2.2;
  ctx.beginPath();
  ctx.ellipse(px + TILE / 2, py + TILE - 9, isActive ? 25 : 21, isActive ? 9 : 7.5, 0, 0, 7);
  ctx.stroke();
  if (isActive) {
    ctx.fillStyle = GOLD;
    const ay = py + 2 + Math.sin(time / 220) * 2.5;
    ctx.beginPath();
    ctx.moveTo(px + TILE / 2 - 8, ay); ctx.lineTo(px + TILE / 2 + 8, ay); ctx.lineTo(px + TILE / 2, ay + 10);
    ctx.closePath(); ctx.fill();
  }
  drawFigure(ctx, unit, cx, cy, 1, time);
  // HP bar + shield + status.
  const bw = 46, bx = px + (TILE - bw) / 2, by = py + TILE - 8;
  ctx.fillStyle = 'rgba(10,8,14,0.8)';
  rr(ctx, bx - 1, by - 1, bw + 2, 8, 3); ctx.fill();
  const frac = Math.max(0, unit.hp / unit.maxHp);
  ctx.fillStyle = frac > 0.5 ? '#57c96b' : frac > 0.28 ? '#e8b83e' : '#e05252';
  if (frac > 0) { rr(ctx, bx, by, bw * frac, 6, 3); ctx.fill(); }
  if (unit.shield > 0) {
    ctx.fillStyle = '#7ac7ff';
    rr(ctx, bx, by - 5, Math.min(bw, unit.shield * 4), 3.6, 2); ctx.fill();
  }
  text(ctx, `${unit.hp}`, px + TILE - 5, py + 10, 13, '#ffffff', 'right', '800', 'Verdana, sans-serif');
  let sx = px + 7;
  if (unit.burn > 0) { text(ctx, '🔥', sx, py + 10, 12, '#ffb37a', 'left', '700', 'Verdana, sans-serif'); sx += 15; }
  if (unit.poison > 0) { text(ctx, '☠', sx, py + 10, 13, '#b6ff7a', 'left', '700', 'Verdana, sans-serif'); sx += 15; }
  if (unit.shield > 0) { text(ctx, '🛡', sx, py + 10, 11, '#9fd8ff', 'left', '700', 'Verdana, sans-serif'); }
  if (isActive || ui.hoverUnit?.id === unit.id || ui.previewTarget?.id === unit.id) {
    const label = `${unit.name} · ${CLASSES[unit.cls].name}`;
    ctx.font = '700 13px Verdana, sans-serif';
    const w = ctx.measureText(label).width + 16;
    const lx = Math.max(4, Math.min(VIEW_W - w - 4, px + TILE / 2 - w / 2));
    rr(ctx, lx, py - 24, w, 20, 6);
    ctx.fillStyle = 'rgba(16,13,24,0.92)'; ctx.fill();
    ctx.strokeStyle = unit.team === 'hero' ? '#6eb4ff' : '#ff6e5a'; ctx.lineWidth = 1.4; ctx.stroke();
    text(ctx, label, lx + w / 2, py - 13, 13, INK, 'center', '700', 'Verdana, sans-serif');
  }
}

// ---------- overlays ----------

function drawOverlays(ctx, ui, time) {
  const pulse = 0.16 + Math.sin(time / 300) * 0.05;
  if (ui.moveTiles) {
    for (const node of ui.moveTiles.values()) {
      const { px, py } = tileToPx(node.x, node.y);
      ctx.fillStyle = `rgba(80,190,255,${pulse + 0.1})`;
      ctx.fillRect(px + 2, py + 2, TILE - 4, TILE - 4);
      ctx.strokeStyle = 'rgba(140,220,255,0.75)'; ctx.lineWidth = 1.6;
      ctx.strokeRect(px + 2.5, py + 2.5, TILE - 5, TILE - 5);
    }
  }
  if (ui.attackTilesList) {
    for (const t of ui.attackTilesList) {
      const { px, py } = tileToPx(t.x, t.y);
      ctx.fillStyle = `rgba(255,70,50,${pulse})`;
      ctx.fillRect(px + 2, py + 2, TILE - 4, TILE - 4);
      ctx.strokeStyle = 'rgba(255,110,90,0.9)'; ctx.lineWidth = 2;
      const c = 13;
      for (const [ox, oy, dx, dy] of [[3, 3, 1, 1], [TILE - 3, 3, -1, 1], [3, TILE - 3, 1, -1], [TILE - 3, TILE - 3, -1, -1]]) {
        ctx.beginPath();
        ctx.moveTo(px + ox + dx * c, py + oy); ctx.lineTo(px + ox, py + oy); ctx.lineTo(px + ox, py + oy + dy * c);
        ctx.stroke();
      }
    }
  }
  if (ui.abilityTilesList) {
    for (const t of ui.abilityTilesList) {
      const { px, py } = tileToPx(t.x, t.y);
      ctx.fillStyle = `rgba(255,150,50,${pulse + 0.14})`;
      ctx.fillRect(px + 2, py + 2, TILE - 4, TILE - 4);
      ctx.strokeStyle = '#ffb37a'; ctx.lineWidth = 2.4;
      ctx.strokeRect(px + 3, py + 3, TILE - 6, TILE - 6);
    }
  }
  if (ui.hoverPath && ui.hoverPath.length > 1) {
    ctx.fillStyle = '#ffffff';
    for (const step of ui.hoverPath.slice(1)) {
      const { px, py } = tileToPx(step.x, step.y);
      ctx.beginPath(); ctx.arc(px + TILE / 2, py + TILE / 2, 5, 0, 7); ctx.fill();
    }
  }
  const focus = ui.hoverTile || ui.cursor;
  if (focus && ui.screen === 'battle') {
    const { px, py } = tileToPx(focus.x, focus.y);
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.6;
    ctx.strokeRect(px + 1.5, py + 1.5, TILE - 3, TILE - 3);
  }
  if (ui.cursor && ui.keyboardMode) {
    const { px, py } = tileToPx(ui.cursor.x, ui.cursor.y);
    ctx.strokeStyle = GOLD; ctx.lineWidth = 2.6; ctx.setLineDash([7, 5]);
    ctx.strokeRect(px + 5, py + 5, TILE - 10, TILE - 10);
    ctx.setLineDash([]);
  }
}

// ---------- chrome: background, turn strip, sidebar ----------

function drawBackground(ctx, time) {
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  grad.addColorStop(0, '#241d33');
  grad.addColorStop(0.55, '#1a1626');
  grad.addColorStop(1, '#120f1a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // Ember motes drifting up.
  for (let i = 0; i < 42; i++) {
    const mx = (hash(i, 7, 1) * VIEW_W + Math.sin(time / 1600 + i) * 14) % VIEW_W;
    const my = VIEW_H - ((hash(i, 3, 2) * VIEW_H + time / (26 + (i % 5) * 7)) % VIEW_H);
    ctx.fillStyle = `rgba(255,${140 + (i % 4) * 24},70,${0.16 + hash(i, 5, 3) * 0.3})`;
    ctx.beginPath(); ctx.arc(mx, my, 1.4 + hash(i, 9, 4) * 2, 0, 7); ctx.fill();
  }
}

function drawTurnStrip(ctx, battle, ui) {
  panel(ctx, 16, 12, VIEW_W - 32, 72);
  text(ctx, 'EMBERFALL', 34, 34, 24, GOLD, 'left', '800');
  text(ctx, 'TACTICS', 34, 60, 15, DIM, 'left', '700', 'Verdana, sans-serif');
  text(ctx, 'TURN ORDER →', 196, 24, 11, DIM, 'left', '700', 'Verdana, sans-serif');
  const order = upcomingTurns(battle, 10);
  order.forEach((unit, i) => {
    const x = 196 + i * 62, y = 34;
    const colors = unit.team === 'hero' ? HERO_COLORS : ENEMY_COLORS;
    rr(ctx, x, y, 54, 42, 9);
    ctx.fillStyle = i === 0 ? colors.main : 'rgba(52,44,72,0.9)';
    ctx.fill();
    ctx.strokeStyle = i === 0 ? GOLD : colors.main;
    ctx.lineWidth = i === 0 ? 3 : 1.6;
    ctx.stroke();
    text(ctx, CLASSES[unit.cls].glyph, x + 27, y + 13, 18, '#ffffff', 'center', '800', 'Verdana, sans-serif');
    text(ctx, unit.name.slice(0, 7), x + 27, y + 28, 10.5, i === 0 ? '#ffffff' : DIM, 'center', '700', 'Verdana, sans-serif');
    // Mini HP bar.
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(x + 6, y + 35, 42, 3.4);
    ctx.fillStyle = unit.team === 'hero' ? '#57c96b' : '#e05252';
    ctx.fillRect(x + 6, y + 35, 42 * Math.max(0, unit.hp / unit.maxHp), 3.4);
  });
  text(ctx, `ROUND ${battle.round}`, VIEW_W - 34, 30, 19, INK, 'right', '800', 'Verdana, sans-serif');
  const heroes = battle.units.filter((u) => u.alive && u.team === 'hero').length;
  const foes = battle.units.filter((u) => u.alive && u.team === 'enemy').length;
  text(ctx, `Heroes ${heroes}  ·  Foes ${foes}`, VIEW_W - 34, 56, 14, DIM, 'right', '600', 'Verdana, sans-serif');
}

function statChip(ctx, x, y, label, value) {
  rr(ctx, x, y, 62, 40, 8);
  ctx.fillStyle = 'rgba(52,44,72,0.85)'; ctx.fill();
  text(ctx, label, x + 31, y + 11, 10, DIM, 'center', '700', 'Verdana, sans-serif');
  text(ctx, `${value}`, x + 31, y + 28, 17, INK, 'center', '800', 'Verdana, sans-serif');
}

function drawSidebar(ctx, battle, ui) {
  const x = SIDE_X, w = SIDE_W;
  panel(ctx, x, BOARD_Y, w, 528);
  const unit = activeUnit(battle);
  text(ctx, battle.map.name.toUpperCase(), x + 18, BOARD_Y + 22, 16, GOLD, 'left', '800', 'Verdana, sans-serif');
  wrap(ctx, battle.map.objective, x + 18, BOARD_Y + 42, w - 36, 13, DIM, 17);
  if (!unit) return;
  const colors = unit.team === 'hero' ? HERO_COLORS : ENEMY_COLORS;
  const phase = battle.over ? 'Battle over'
    : unit.team === 'enemy' ? 'ENEMY PHASE'
    : ui.mode === 'target-attack' ? 'CHOOSE A TARGET'
    : ui.mode === 'target-ability' ? 'CHOOSE ABILITY TARGET'
    : unit.moved ? 'YOUR TURN — ACT' : 'YOUR TURN — MOVE + ACT';
  rr(ctx, x + 18, BOARD_Y + 62, w - 36, 30, 8);
  ctx.fillStyle = unit.team === 'hero' ? 'rgba(61,123,214,0.35)' : 'rgba(194,69,58,0.38)';
  ctx.fill();
  text(ctx, phase, x + w / 2, BOARD_Y + 78, 15, '#ffffff', 'center', '800', 'Verdana, sans-serif');

  // Active unit card.
  const cy = BOARD_Y + 104;
  ctx.beginPath(); ctx.arc(x + 52, cy + 34, 34, 0, 7);
  ctx.fillStyle = colors.dark; ctx.fill();
  ctx.save();
  ctx.beginPath(); ctx.arc(x + 52, cy + 34, 33, 0, 7); ctx.clip();
  drawFigure(ctx, unit, x + 52, cy + 42, 0.92, ui.time);
  ctx.restore();
  ctx.beginPath(); ctx.arc(x + 52, cy + 34, 34, 0, 7);
  ctx.strokeStyle = colors.main; ctx.lineWidth = 3; ctx.stroke();
  text(ctx, `${unit.name}`, x + 98, cy + 14, 24, INK, 'left', '800');
  text(ctx, CLASSES[unit.cls].name, x + 98, cy + 38, 15, colors.trim, 'left', '700', 'Verdana, sans-serif');
  // HP bar with numbers.
  const bw = w - 116;
  rr(ctx, x + 98, cy + 50, bw, 16, 5);
  ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fill();
  const frac = Math.max(0, unit.hp / unit.maxHp);
  ctx.fillStyle = frac > 0.5 ? '#57c96b' : frac > 0.28 ? '#e8b83e' : '#e05252';
  if (frac > 0) { rr(ctx, x + 98, cy + 50, bw * frac, 16, 5); ctx.fill(); }
  text(ctx, `HP ${unit.hp}/${unit.maxHp}${unit.shield ? `  +${unit.shield} shield` : ''}`,
    x + 98 + bw / 2, cy + 59, 12.5, '#ffffff', 'center', '800', 'Verdana, sans-serif');

  const sy = cy + 78;
  statChip(ctx, x + 18, sy, 'ATK', unit.atk);
  statChip(ctx, x + 86, sy, 'DEF', unit.def);
  statChip(ctx, x + 154, sy, 'MOVE', unit.move);
  statChip(ctx, x + 222, sy, 'RANGE', unit.range[0] === unit.range[1] ? unit.range[0] : `${unit.range[0]}–${unit.range[1]}`);
  statChip(ctx, x + 290, sy, 'SPEED', unit.spd);
  const ability = ABILITIES[unit.ability];
  text(ctx, `✦ ${ability.name}`, x + 18, sy + 58, 16, GOLD, 'left', '800', 'Verdana, sans-serif');
  wrap(ctx, ability.blurb, x + 18, sy + 78, w - 36, 12.5, DIM, 16);

  // Action buttons (player activations only).
  const by = sy + 98;
  const mine = unit.team === 'hero' && !battle.over && !ui.animating;
  button(ctx, ui, 'attack', x + 18, by, 186, 44, '⚔  Attack  [1]',
    { enabled: mine && ui.hasTargets, active: ui.mode === 'target-attack', size: 16 });
  button(ctx, ui, 'ability', x + 212, by, 186, 44, `✦  ${ability.name.split(' ')[0]}  [2]`,
    { enabled: mine, active: ui.mode === 'target-ability', size: 16 });
  button(ctx, ui, 'wait', x + 18, by + 50, 186, 38, '⏳  Wait  [Space]', { enabled: mine, size: 15 });
  button(ctx, ui, 'undo', x + 212, by + 50, 186, 38, '↩  Undo move  [U]',
    { enabled: mine && unit.moved && !unit.acted, size: 15 });

  // Damage preview or hovered-tile intel.
  const py = by + 98;
  rr(ctx, x + 18, py, w - 36, 92, 10);
  ctx.fillStyle = 'rgba(16,13,24,0.75)'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,217,122,0.3)'; ctx.lineWidth = 1.2; ctx.stroke();
  if (ui.preview && ui.previewTarget) {
    const p = ui.preview, t = ui.previewTarget;
    text(ctx, `${unit.name} → ${t.name}  (${CLASSES[t.cls].name}, HP ${t.hp}/${t.maxHp})`,
      x + 32, py + 17, 14.5, INK, 'left', '800', 'Verdana, sans-serif');
    text(ctx, `DMG ${p.damage}`, x + 32, py + 42, 21, GOLD, 'left', '800', 'Verdana, sans-serif');
    text(ctx, `HIT ${p.hit}%`, x + 132, py + 42, 18, '#8fe3b0', 'left', '800', 'Verdana, sans-serif');
    text(ctx, `CRIT ${p.crit}% (${p.critDamage})`, x + 228, py + 42, 15, '#ffb37a', 'left', '800', 'Verdana, sans-serif');
    if (p.kills) {
      rr(ctx, x + w - 96, py + 30, 62, 24, 6);
      ctx.fillStyle = '#c2453a'; ctx.fill();
      text(ctx, 'KILL!', x + w - 65, py + 43, 15, '#ffffff', 'center', '800', 'Verdana, sans-serif');
    }
    const counterLine = p.counter
      ? `Counter: ${p.counter.damage} dmg at ${p.counter.hit}% if ${t.name} survives.`
      : 'No counterattack — out of their range.';
    text(ctx, counterLine, x + 32, py + 66, 12.5, DIM, 'left', '600', 'Verdana, sans-serif');
    text(ctx, p.reasons.join(' · ') || 'Clean shot, no terrain modifiers.',
      x + 32, py + 84, 12, '#9fb4d8', 'left', '600', 'Verdana, sans-serif');
  } else if (ui.hoverTile) {
    const ground = terrainAt(battle, ui.hoverTile.x, ui.hoverTile.y);
    const occupant = ui.hoverUnit;
    text(ctx, occupant ? `${occupant.name} · ${CLASSES[occupant.cls].name} · HP ${occupant.hp}/${occupant.maxHp}`
      : ground.name, x + 32, py + 18, 15, INK, 'left', '800', 'Verdana, sans-serif');
    wrap(ctx, occupant ? CLASSES[occupant.cls].blurb : ground.blurb, x + 32, py + 40, w - 64, 12.5, DIM, 16);
    text(ctx, `Terrain: ${ground.name} — ${ground.blurb}`, x + 32, py + 82, 11.5, '#9fb4d8', 'left', '600', 'Verdana, sans-serif');
  } else {
    text(ctx, 'Hover a tile for intel. Blue = move, red corners = attack range.',
      x + 32, py + 24, 13, DIM, 'left', '600', 'Verdana, sans-serif');
    wrap(ctx, 'Forest and ruins blunt attacks, high ground extends bows, vents burn, shrines heal. Flank with an ally for +damage and +crit.',
      x + 32, py + 48, w - 64, 12.5, DIM, 16);
  }

  // Battle log.
  const ly = py + 100;
  text(ctx, 'BATTLE LOG', x + 18, ly, 11, DIM, 'left', '800', 'Verdana, sans-serif');
  battle.log.slice(-3).forEach((line, i) => {
    text(ctx, line.length > 58 ? `${line.slice(0, 57)}…` : line, x + 18, ly + 15 + i * 14, 11.5,
      i === 2 ? INK : DIM, 'left', '400', 'Verdana, sans-serif');
  });
}

function drawBottomBar(ctx, ui) {
  panel(ctx, 16, 636, VIEW_W - 32, 68);
  const chips = [
    ['rgba(80,190,255,0.9)', 'Move range'], ['rgba(255,90,70,0.95)', 'Attack range'],
    ['rgba(255,150,50,0.95)', 'Ability area'], [GOLD, 'Active unit'],
  ];
  chips.forEach(([color, label], i) => {
    const x = 34 + i * 168;
    rr(ctx, x, 652, 22, 22, 5);
    ctx.fillStyle = color; ctx.fill();
    text(ctx, label, x + 30, 664, 13.5, INK, 'left', '700', 'Verdana, sans-serif');
  });
  text(ctx, 'Click: move / attack · Arrows+Enter: cursor · 1/2: attack/ability · Space: wait · H: help · M: sound',
    34, 690, 13, DIM, 'left', '400', 'Verdana, sans-serif');
  button(ctx, ui, 'help', VIEW_W - 316, 650, 88, 40, '？ Help', { size: 14 });
  button(ctx, ui, 'sound', VIEW_W - 218, 650, 88, 40, ui.muted ? '🔇 Off' : '🔊 On', { size: 14 });
  button(ctx, ui, 'menu', VIEW_W - 120, 650, 88, 40, '☰ Menu', { size: 14 });
}

// ---------- panels: title, end, help, banner ----------

function drawTitle(ctx, ui) {
  ctx.fillStyle = 'rgba(10,8,16,0.55)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  panel(ctx, 90, 58, 1100, 604, 'rgba(22,18,34,0.96)');
  text(ctx, 'EMBERFALL TACTICS', VIEW_W / 2, 116, 56, GOLD, 'center', '800');
  text(ctx, '—  THE ASHEN FORD  —', VIEW_W / 2, 156, 19, DIM, 'center', '700', 'Verdana, sans-serif');
  wrap(ctx, 'Five heroes. Three battles. One ember crown. Command Bram, Lyra, Sera, Miren and Fenn on a grid where forest, high ground, bridges and burning vents decide who walks away. Every activation: move, then strike, cast, heal — or hold the line.',
    240, 192, 800, 15, INK, 21);
  text(ctx, 'CHOOSE YOUR BATTLE', 150, 262, 14, DIM, 'left', '800', 'Verdana, sans-serif');
  MAPS.forEach((map, i) => {
    button(ctx, ui, `map-${i}`, 150 + i * 336, 282, 320, 64,
      `${map.name}  ·  ${map.enemies.length} foes`,
      { active: ui.mapIndex === i, size: 16 });
  });
  text(ctx, 'DIFFICULTY', 150, 378, 14, DIM, 'left', '800', 'Verdana, sans-serif');
  Object.entries(DIFFICULTIES).forEach(([keyName, d], i) => {
    button(ctx, ui, `diff-${keyName}`, 150 + i * 336, 398, 320, 52,
      `${d.name} — ${d.blurb}`, { active: ui.difficulty === keyName, size: 14.5 });
  });
  button(ctx, ui, 'start', 440, 478, 400, 66, '⚔  START BATTLE', { primary: true, size: 24 });
  text(ctx, 'Mouse: click a blue tile to move, a red-marked foe to strike.  Keyboard: arrows + Enter, 1 attack, 2 ability, Space wait, U undo, H help.',
    VIEW_W / 2, 574, 13.5, DIM, 'center', '400', 'Verdana, sans-serif');
  text(ctx, 'Win by defeating the whole enemy force. Lose if every hero falls. Terrain is a weapon — use it.',
    VIEW_W / 2, 600, 13.5, DIM, 'center', '400', 'Verdana, sans-serif');
}

function drawEndPanel(ctx, battle, ui) {
  const victory = battle.over === 'victory';
  ctx.fillStyle = 'rgba(10,8,16,0.5)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  panel(ctx, 340, 120, 600, 470, 'rgba(22,18,34,0.97)');
  text(ctx, victory ? '🏆  VICTORY' : '💀  DEFEAT', VIEW_W / 2, 182, 48, victory ? GOLD : '#ff8a7a', 'center', '800');
  text(ctx, victory ? `${battle.map.name} is yours. The ford runs quiet again.`
    : 'The ember court holds the field… this time.',
    VIEW_W / 2, 226, 16, INK, 'center', '400', 'Verdana, sans-serif');
  const heroesAlive = battle.units.filter((u) => u.alive && u.team === 'hero').length;
  const rows = [
    ['Rounds fought', battle.round],
    ['Foes defeated', battle.kills],
    ['Heroes standing', `${heroesAlive} / 5`],
    ['Damage dealt', battle.damageDealt],
    ['Damage taken', battle.damageTaken],
    ['Battle score', ui.finalScore],
  ];
  rows.forEach(([label, value], i) => {
    const y = 272 + i * 36;
    text(ctx, label, 440, y, 16, DIM, 'left', '600', 'Verdana, sans-serif');
    text(ctx, `${value}`, 840, y, 18, i === rows.length - 1 ? GOLD : INK, 'right', '800', 'Verdana, sans-serif');
    ctx.strokeStyle = 'rgba(255,217,122,0.18)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(440, y + 17); ctx.lineTo(840, y + 17); ctx.stroke();
  });
  const finalWin = victory && battle.mapIndex >= MAPS.length - 1;
  if (finalWin) {
    text(ctx, '👑 The Ember Crown is yours, tactician!', VIEW_W / 2, 484, 18, GOLD, 'center', '800', 'Verdana, sans-serif');
  }
  const btnY = finalWin ? 508 : 500;
  if (victory && battle.mapIndex < MAPS.length - 1) {
    button(ctx, ui, 'next', 390, btnY, 240, 56, 'Next battle →', { primary: true, size: 18 });
  }
  button(ctx, ui, 'retry', victory && battle.mapIndex < MAPS.length - 1 ? 650 : 390, btnY, 240, 56,
    victory ? '↻ Replay map' : '↻ Try again', { primary: !victory, size: 18 });
  if (!(victory && battle.mapIndex < MAPS.length - 1)) {
    button(ctx, ui, 'menu', 650, btnY, 240, 56, '☰ Campaign menu', { size: 18 });
  }
}

function drawHelp(ctx, ui) {
  ctx.fillStyle = 'rgba(10,8,16,0.62)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  panel(ctx, 240, 70, 800, 580, 'rgba(22,18,34,0.98)');
  text(ctx, 'HOW TO COMMAND', VIEW_W / 2, 116, 34, GOLD, 'center', '800');
  const lines = [
    ['Turn order', 'Units act one at a time, fastest first — the strip at the top is the queue. On your activation: move once (blue tiles), then attack, use your ability, or wait. Undo refunds a move before you act.'],
    ['Combat', 'Hover a foe for an honest preview: damage, hit %, crit and their counterattack. Archers cannot shoot adjacent tiles; high ground adds +1 range. An ally beside your target grants flank damage and crit.'],
    ['Terrain', 'Forest: +1 DEF, −15% to be hit, costs 2. Ruins: +2 DEF. High ground: +1 DEF and bow range. River and walls block; bridges funnel armies. Ember vents burn 3, wayshrines heal 4.'],
    ['Abilities', 'Knight Shieldwall shields neighbours. Archer Volley and Mage Ember Nova hit areas (nova burns). Cleric Mend heals 14 and cleanses. Scout poison ticks every activation. From round 15 an ember storm burns everyone — finish the fight.'],
    ['Enemy force', 'Brutes slam areas, hexers nova clusters, wraiths poison your back line, acolytes heal — kill the healer first, spread out against area attacks, and never end a turn on a vent.'],
    ['Controls', 'Mouse click to move/attack. Arrows or WASD move the gold cursor, Enter confirms, Q cycles targets, 1 attack, 2 ability, Space wait, U undo, Esc cancel, H help, M mute.'],
  ];
  let y = 156;
  for (const [head, body] of lines) {
    text(ctx, head, 290, y, 16, GOLD, 'left', '800', 'Verdana, sans-serif');
    y = wrap(ctx, body, 290, y + 24, 700, 13.5, INK, 18) + 14;
  }
  button(ctx, ui, 'close-help', 540, 588, 200, 48, 'Back to battle', { primary: true, size: 17 });
}

function drawBanner(ctx, ui) {
  if (!ui.banner) return;
  const age = ui.time - ui.banner.at;
  if (age > 1500) return;
  const alpha = age < 180 ? age / 180 : age > 1150 ? (1500 - age) / 350 : 1;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  const w = 470;
  rr(ctx, 420 - w / 2, 300, w, 92, 14);
  ctx.fillStyle = ui.banner.color || 'rgba(24,20,36,0.94)';
  ctx.fill();
  ctx.strokeStyle = GOLD; ctx.lineWidth = 2; ctx.stroke();
  text(ctx, ui.banner.title, 420, 332, 34, '#ffffff', 'center', '800');
  if (ui.banner.sub) text(ctx, ui.banner.sub, 420, 366, 14.5, INK, 'center', '600', 'Verdana, sans-serif');
  ctx.restore();
}

function drawEffects(ctx, ui) {
  for (const p of ui.particles) {
    ctx.globalAlpha = Math.max(0, 1 - p.age / p.life);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const proj of ui.projectiles) {
    const t = Math.min(1, proj.age / proj.dur);
    const x = proj.x0 + (proj.x1 - proj.x0) * t;
    const y = proj.y0 + (proj.y1 - proj.y0) * t - Math.sin(t * Math.PI) * 46;
    ctx.strokeStyle = proj.color; ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.moveTo(x - 12, y + 5); ctx.lineTo(x, y); ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(x, y, 3.6, 0, 7); ctx.fill();
  }
  for (const f of ui.floaters) {
    const t = f.age / f.life;
    ctx.globalAlpha = Math.max(0, 1 - t * t);
    text(ctx, f.text, f.x, f.y - t * 52, f.big ? 27 : 20, f.color, 'center', '800', 'Verdana, sans-serif');
  }
  ctx.globalAlpha = 1;
}

// drawGame(ctx, ui): one full frame. ui.buttons is rebuilt for the input layer each frame.
export function drawGame(ctx, ui) {
  ui.buttons = [];
  drawBackground(ctx, ui.time);
  const battle = ui.battle;
  if (battle) {
    drawTurnStrip(ctx, battle, ui);
    // Board frame + tiles.
    rr(ctx, BOARD_X - 8, BOARD_Y - 8, GRID_W * TILE + 16, GRID_H * TILE + 16, 14);
    ctx.fillStyle = 'rgba(16,13,24,0.9)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,217,122,0.4)'; ctx.lineWidth = 2; ctx.stroke();
    for (let y = 0; y < GRID_H; y++) {
      for (let x = 0; x < GRID_W; x++) drawTerrain(ctx, battle, x, y, ui.time);
    }
    if (ui.screen === 'battle') drawOverlays(ctx, ui, ui.time);
    const sorted = [...battle.units].filter((u) => u.alive).sort((a, b) => a.py - b.py);
    for (const unit of sorted) drawUnit(ctx, battle, unit, ui, ui.time);
    drawEffects(ctx, ui);
    drawSidebar(ctx, battle, ui);
    drawBottomBar(ctx, ui);
  }
  if (ui.screen === 'title') drawTitle(ctx, ui);
  if (ui.screen === 'battle' && battle && battle.over && ui.endShown) drawEndPanel(ctx, battle, ui);
  if (ui.help) drawHelp(ctx, ui);
  drawBanner(ctx, ui);
}

export { TERRAIN };
