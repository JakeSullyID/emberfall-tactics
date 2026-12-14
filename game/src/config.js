// Emberfall Tactics — static game data: terrain, unit classes, abilities and the three campaign maps.
// Everything the battle rules need is declared here so balance lives in one readable place.

export const GRID_W = 12;
export const GRID_H = 8;

// Terrain keyed by the single character used in the map rows below.
// cost: movement points to enter (Infinity = impassable). def: flat damage reduction for a unit
// standing there. evade: hit-chance penalty for attackers. rangeBonus: extra max range for ranged
// units. heal/hazard: HP change at the start of the standing unit's activation.
export const TERRAIN = {
  '.': { name: 'Ashen Plain', cost: 1, def: 0, evade: 0, blurb: 'Open ground. No bonus.' },
  'F': { name: 'Cinder Forest', cost: 2, def: 1, evade: 15, blurb: '+1 DEF, attackers −15% hit. Costs 2 to enter.' },
  'H': { name: 'High Ground', cost: 2, def: 1, evade: 0, rangeBonus: 1, blurb: '+1 DEF, ranged units +1 range. Costs 2.' },
  'R': { name: 'Broken Ruins', cost: 1, def: 2, evade: 10, blurb: '+2 DEF, attackers −10% hit.' },
  '~': { name: 'River', cost: Infinity, def: 0, evade: 0, blurb: 'Impassable. Cross at the bridge.' },
  '=': { name: 'Stone Bridge', cost: 1, def: 0, evade: 0, blurb: 'A narrow crossing. Hold it or rush it.' },
  'V': { name: 'Ember Vent', cost: 1, def: 0, evade: 0, hazard: 3, blurb: 'Burns for 3 HP at the start of your activation.' },
  '+': { name: 'Wayshrine', cost: 1, def: 1, evade: 0, heal: 4, blurb: 'Heals 4 HP at the start of your activation. +1 DEF.' },
  '#': { name: 'Basalt Wall', cost: Infinity, def: 0, evade: 0, blurb: 'Impassable. Blocks movement.' },
};

// Unit classes. range is [min, max] in Manhattan tiles. spd decides the initiative order.
// ability: the class signature move (see ABILITIES). glyph is the letter drawn on the portrait chip.
export const CLASSES = {
  knight: { name: 'Knight', glyph: 'K', hp: 36, atk: 10, def: 5, move: 4, range: [1, 1], spd: 5, ability: 'shieldwall',
    blurb: 'Armoured front line. Shieldwall protects nearby allies.' },
  archer: { name: 'Archer', glyph: 'A', hp: 23, atk: 9, def: 2, move: 4, range: [2, 3], spd: 8, ability: 'volley',
    blurb: 'Long bow, dead zone up close. Volley rains on a cross of tiles.' },
  mage: { name: 'Ember Mage', glyph: 'M', hp: 21, atk: 11, def: 1, move: 4, range: [1, 2], spd: 6, ability: 'nova',
    blurb: 'Glass cannon. Ember Nova burns a plus-shaped area.' },
  cleric: { name: 'Cleric', glyph: 'C', hp: 25, atk: 7, def: 3, move: 4, range: [1, 2], spd: 7, ability: 'mend',
    blurb: 'Keeps the line alive. Mend heals an ally at range 3.' },
  scout: { name: 'Scout', glyph: 'S', hp: 25, atk: 9, def: 3, move: 6, range: [1, 1], spd: 10, ability: 'poison',
    blurb: 'Fastest on the field. Poisoned dagger, flank bonuses.' },
  brute: { name: 'Ash Brute', glyph: 'B', hp: 29, atk: 8, def: 2, move: 3, range: [1, 1], spd: 4, ability: 'slam',
    blurb: 'Slow, huge, hits like a falling gate.' },
  stinger: { name: 'Stinger', glyph: 'T', hp: 17, atk: 7, def: 1, move: 4, range: [2, 3], spd: 8, ability: 'volley',
    blurb: 'Enemy crossbow. Punishes clustered heroes.' },
  hexer: { name: 'Hexer', glyph: 'X', hp: 16, atk: 8, def: 0, move: 4, range: [1, 2], spd: 6, ability: 'nova',
    blurb: 'Enemy ember-caster. Do not stand in a plus shape.' },
  wraith: { name: 'Cinder Wraith', glyph: 'W', hp: 18, atk: 7, def: 1, move: 6, range: [1, 1], spd: 11, ability: 'poison',
    blurb: 'Moves first, strikes from the flank, poisons.' },
  acolyte: { name: 'Ash Acolyte', glyph: 'Y', hp: 18, atk: 5, def: 1, move: 4, range: [1, 2], spd: 7, ability: 'mend',
    blurb: 'Heals the enemy force. Kill it early.' },
  golem: { name: 'Ember Golem', glyph: 'G', hp: 44, atk: 10, def: 4, move: 3, range: [1, 1], spd: 3, ability: 'slam',
    blurb: 'The crown’s guardian. Shieldwall and poison wear it down.' },
};

// Signature abilities. target: 'self' | 'ally' | 'enemy' | 'tile'. shape: tiles hit around the target.
export const ABILITIES = {
  shieldwall: { name: 'Shieldwall', target: 'self', range: [0, 0], shape: 'plus',
    blurb: 'You and adjacent allies gain 6 shield.' },
  volley: { name: 'Arrow Volley', target: 'tile', range: [2, 3], shape: 'cross', power: 0.7,
    blurb: '70% damage to every enemy on a cross of tiles.' },
  nova: { name: 'Ember Nova', target: 'tile', range: [1, 2], shape: 'plus', power: 0.8, burn: 2,
    blurb: '80% damage in a plus shape and sets targets burning (2/turn).' },
  mend: { name: 'Mend', target: 'ally', range: [0, 3], shape: 'single', heal: 14,
    blurb: 'Restore 14 HP to an ally within 3 tiles and cleanse status.' },
  poison: { name: 'Poison Dagger', target: 'enemy', range: [1, 1], shape: 'single', power: 1, poison: 3,
    blurb: 'Full damage and poison: 3 HP at each activation start.' },
  slam: { name: 'Gate Slam', target: 'tile', range: [1, 1], shape: 'plus', power: 0.8,
    blurb: '80% damage to every foe around the target tile.' },
};

export const DIFFICULTIES = {
  story: { name: 'Story', enemyHp: 0.85, enemyAtk: -1, blurb: 'A gentler crossing.' },
  normal: { name: 'Normal', enemyHp: 1, enemyAtk: 0, blurb: 'The intended fight.' },
  brutal: { name: 'Brutal', enemyHp: 1.2, enemyAtk: 2, blurb: 'For tacticians who count tiles.' },
};

// Three hand-built battles. rows use TERRAIN characters; spawns are [class, name, x, y].
export const MAPS = [
  {
    name: 'I. The Ashen Ford',
    objective: 'Defeat the raiders holding the bridge.',
    rows: [
      '....F..~~...',
      '.FF....~~.H.',
      '....RR.~~...',
      '..H....==.F.',
      '.......==...',
      '.F..V..~~.R.',
      '.......+~~..',
      '..F....~~.H.',
    ],
    heroes: [
      ['knight', 'Bram', 1, 3], ['archer', 'Lyra', 0, 2], ['mage', 'Sera', 0, 5],
      ['cleric', 'Miren', 1, 5], ['scout', 'Fenn', 2, 4],
    ],
    enemies: [
      ['brute', 'Ghor', 8, 3], ['stinger', 'Vess', 10, 2], ['wraith', 'Ith', 9, 5],
      ['hexer', 'Mora', 10, 5], ['brute', 'Dun', 8, 6], ['acolyte', 'Pell', 11, 4],
    ],
  },
  {
    name: 'II. The Sunken Chapel',
    objective: 'Break the hexer’s guard among the ruins.',
    rows: [
      'F..R....R..F',
      '..##..++..##',
      '.R....FF...R',
      '...V....V...',
      '.H..R..R..H.',
      '...F.##.F...',
      '..R......R..',
      'F....HH....F',
    ],
    heroes: [
      ['knight', 'Bram', 5, 7], ['archer', 'Lyra', 3, 7], ['mage', 'Sera', 7, 7],
      ['cleric', 'Miren', 6, 6], ['scout', 'Fenn', 4, 6],
    ],
    enemies: [
      ['hexer', 'Mora', 5, 1], ['brute', 'Ghor', 4, 2], ['brute', 'Dun', 7, 2],
      ['stinger', 'Vess', 2, 1], ['stinger', 'Rusk', 9, 1], ['wraith', 'Ith', 6, 3],
      ['acolyte', 'Pell', 6, 1],
    ],
  },
  {
    name: 'III. The Ember Crown',
    objective: 'Destroy the Ember Golem and its court.',
    rows: [
      '..H..VV..H..',
      '.F...##...F.',
      '....R..R....',
      '.V...++...V.',
      '....R..R....',
      '.F...##...F.',
      '..H..VV..H..',
      '.....++.....',
    ],
    heroes: [
      ['knight', 'Bram', 5, 6], ['archer', 'Lyra', 3, 7], ['mage', 'Sera', 8, 7],
      ['cleric', 'Miren', 6, 7], ['scout', 'Fenn', 4, 5],
    ],
    enemies: [
      ['golem', 'Ember Golem', 5, 1], ['hexer', 'Mora', 3, 2], ['hexer', 'Sable', 8, 2],
      ['brute', 'Ghor', 4, 3], ['brute', 'Dun', 7, 3], ['wraith', 'Ith', 2, 4],
      ['stinger', 'Vess', 9, 4], ['acolyte', 'Pell', 6, 0],
    ],
  },
];

export const HERO_COLORS = { main: '#3d7bd6', dark: '#1d3f73', trim: '#ffd97a' };
export const ENEMY_COLORS = { main: '#c2453a', dark: '#5e1a24', trim: '#ffb37a' };
