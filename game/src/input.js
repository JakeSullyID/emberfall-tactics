// Mouse and keyboard input. Translates raw events into game intents via callbacks,
// converting screen pixels into the 1280×720 logical space the renderer draws in.

import { GRID_H, GRID_W } from './config.js';
import { VIEW_H, VIEW_W, pxToTile } from './render.js';

// attachInput(canvas, ui, handlers): handlers = { onTileClick(tile), onButton(id), onHover(tile, pos),
// onKey(key), onCursorMove(tile) }. ui.cursor / ui.keyboardMode are maintained here.
export function attachInput(canvas, ui, handlers) {
  const toLogical = (event) => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * VIEW_W,
      y: ((event.clientY - rect.top) / rect.height) * VIEW_H,
    };
  };

  canvas.addEventListener('mousemove', (event) => {
    const pos = toLogical(event);
    ui.mouse = pos;
    ui.keyboardMode = false;
    handlers.onHover(pxToTile(pos.x, pos.y), pos);
  });

  canvas.addEventListener('click', (event) => {
    const pos = toLogical(event);
    ui.mouse = pos;
    // Buttons win over board tiles (sidebar and panels sit above the field).
    for (let i = ui.buttons.length - 1; i >= 0; i--) {
      const b = ui.buttons[i];
      if (pos.x >= b.x && pos.x <= b.x + b.w && pos.y >= b.y && pos.y <= b.y + b.h) {
        handlers.onButton(b.id);
        return;
      }
    }
    const tile = pxToTile(pos.x, pos.y);
    if (tile) {
      ui.cursor = tile;
      handlers.onTileClick(tile);
    }
  });

  canvas.addEventListener('contextmenu', (event) => {
    event.preventDefault();
    handlers.onKey('escape');
  });

  window.addEventListener('keydown', (event) => {
    const key = event.key.toLowerCase();
    const arrows = {
      arrowup: [0, -1], w: [0, -1],
      arrowdown: [0, 1], s: [0, 1],
      arrowleft: [-1, 0], a: [-1, 0],
      arrowright: [1, 0], d: [1, 0],
    };
    if (arrows[key] && ui.screen === 'battle' && !ui.help) {
      event.preventDefault();
      const [dx, dy] = arrows[key];
      ui.cursor = {
        x: Math.max(0, Math.min(GRID_W - 1, ui.cursor.x + dx)),
        y: Math.max(0, Math.min(GRID_H - 1, ui.cursor.y + dy)),
      };
      ui.keyboardMode = true;
      handlers.onHover(ui.cursor, null);
      return;
    }
    if (key === ' ' || key === 'enter') event.preventDefault();
    handlers.onKey(key === ' ' ? 'space' : key);
  });
}
