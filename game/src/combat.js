// Combat maths and resolution: damage previews the player can trust, hit/crit rolls,
// counterattacks, status effects (burn, poison, shield) and ability effects.
// The preview and the resolution share one formula, so the numbers on screen are honest.

import { ABILITIES } from './config.js';
import { adjacentUnits, inRange, shapeTiles } from './pathfinding.js';
import { checkBattleEnd, pushLog, terrainAt } from './state.js';

// previewAttack(battle, attacker, defender, power=1) -> every number the UI shows before confirming:
// damage, hit chance, crit chance/damage, and the defender's counterattack if it survives in range.
export function previewAttack(battle, attacker, defender, power = 1) {
  const ground = terrainAt(battle, defender.x, defender.y);
  const highGround = terrainAt(battle, attacker.x, attacker.y)?.rangeBonus && attacker.range[1] > 1;
  // Support: each ally of the attacker standing next to the defender adds +1 (flanking pressure).
  const support = adjacentUnits(battle, defender.x, defender.y, attacker.team)
    .filter((u) => u.id !== attacker.id).length;
  const flank = support > 0 ? support : 0;
  const raw = Math.round(attacker.atk * power) + flank + (highGround ? 1 : 0);
  const damage = Math.max(1, raw - defender.def - (ground ? ground.def : 0));
  const hit = clamp(90 - (ground ? ground.evade : 0) + (highGround ? 5 : 0), 45, 100);
  const crit = 10 + flank * 5;
  const critDamage = Math.round(damage * 1.5);
  let counter = null;
  if (defender.alive && inRange(battle, defender, attacker.x, attacker.y)) {
    const cGround = terrainAt(battle, attacker.x, attacker.y);
    const cDamage = Math.max(1, Math.round(defender.atk * 0.6) - attacker.def - (cGround ? cGround.def : 0));
    counter = { damage: cDamage, hit: clamp(85 - (cGround ? cGround.evade : 0), 40, 100) };
  }
  const reasons = [];
  if (ground && ground.def) reasons.push(`${ground.name} +${ground.def} DEF`);
  if (ground && ground.evade) reasons.push(`${ground.name} −${ground.evade}% to be hit`);
  if (flank) reasons.push(`Flank support +${flank} damage`);
  if (highGround) reasons.push('High ground +1 damage, +5% hit');
  return { damage, hit, crit, critDamage, counter, reasons, kills: damage >= defender.hp + defender.shield };
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// Apply damage through shield first. Returns the HP actually lost. Handles death + bookkeeping.
export function dealDamage(battle, source, target, amount, events, label = '') {
  let left = amount;
  if (target.shield > 0) {
    const absorbed = Math.min(target.shield, left);
    target.shield -= absorbed;
    left -= absorbed;
    if (absorbed > 0) events.push({ type: 'floater', unit: target, text: `shield −${absorbed}`, color: '#9fd8ff' });
  }
  target.hp -= left;
  target.flash = 1;
  if (source && source.team === 'hero' && target.team === 'enemy') battle.damageDealt += amount;
  if (source && source.team === 'enemy' && target.team === 'hero') battle.damageTaken += amount;
  events.push({ type: 'floater', unit: target, text: `−${amount}${label}`, color: target.team === 'hero' ? '#ff8a7a' : '#ffd97a', big: amount >= 10 });
  if (target.hp <= 0 && target.alive) {
    target.hp = 0;
    target.alive = false;
    if (target.team === 'enemy') battle.kills++;
    else battle.losses++;
    events.push({ type: 'death', unit: target });
    pushLog(battle, `${target.name} falls!`);
  }
  checkBattleEnd(battle);
  return left;
}

// Resolve one attack (with counterattack). Pushes animation/log events; returns a summary.
export function resolveAttack(battle, attacker, defender, events, power = 1, verb = 'attacks') {
  const p = previewAttack(battle, attacker, defender, power);
  events.push({ type: 'strike', from: attacker, to: defender, ranged: attacker.range[1] > 1 });
  const roll = battle.rng() * 100;
  if (roll > p.hit) {
    events.push({ type: 'floater', unit: defender, text: 'MISS', color: '#cfd8e3' });
    pushLog(battle, `${attacker.name} ${verb} ${defender.name} — miss (${p.hit}% to hit).`);
    return { hit: false, damage: 0 };
  }
  const crit = battle.rng() * 100 < p.crit;
  const dmg = crit ? p.critDamage : p.damage;
  dealDamage(battle, attacker, defender, dmg, events, crit ? ' CRIT' : '');
  pushLog(battle, `${attacker.name} ${verb} ${defender.name} for ${dmg}${crit ? ' (critical!)' : ''}.`);
  // Counterattack: only a living defender whose weapon reaches the attacker.
  if (defender.alive && p.counter && !battle.over) {
    events.push({ type: 'strike', from: defender, to: attacker, ranged: defender.range[1] > 1, counter: true });
    if (battle.rng() * 100 <= p.counter.hit) {
      dealDamage(battle, defender, attacker, p.counter.damage, events);
      pushLog(battle, `${defender.name} counters for ${p.counter.damage}.`);
    } else {
      events.push({ type: 'floater', unit: attacker, text: 'MISS', color: '#cfd8e3' });
      pushLog(battle, `${defender.name} counters — miss.`);
    }
  }
  return { hit: true, damage: dmg, crit };
}

// Resolve a signature ability. target is a unit (ally/enemy/self) or a tile {x,y} for area abilities.
export function resolveAbility(battle, unit, target, events) {
  const ability = ABILITIES[unit.ability];
  pushLog(battle, `${unit.name} uses ${ability.name}!`);
  events.push({ type: 'ability', unit, name: ability.name });
  if (unit.ability === 'shieldwall') {
    const allies = [unit, ...adjacentUnits(battle, unit.x, unit.y, unit.team)];
    for (const ally of allies) {
      ally.shield = Math.min(12, ally.shield + 6);
      events.push({ type: 'floater', unit: ally, text: '+6 shield', color: '#9fd8ff' });
    }
    return { ok: true };
  }
  if (unit.ability === 'mend') {
    const healed = Math.min(ability.heal, target.maxHp - target.hp);
    target.hp += healed;
    target.burn = 0; target.poison = 0;
    events.push({ type: 'floater', unit: target, text: `+${healed} HP`, color: '#8dffb0', big: true });
    events.push({ type: 'heal', unit: target });
    pushLog(battle, `${target.name} recovers ${healed} HP and shakes off status effects.`);
    return { ok: true };
  }
  if (unit.ability === 'poison') {
    const result = resolveAttack(battle, unit, target, events, ability.power, 'stabs');
    if (result.hit && target.alive) {
      target.poison = Math.max(target.poison, ability.poison);
      events.push({ type: 'floater', unit: target, text: 'POISONED', color: '#b6ff7a' });
    }
    return result;
  }
  // Area abilities: volley / nova / slam hit every opposing unit on the shape.
  const tiles = shapeTiles(ability.shape, target.x, target.y);
  events.push({ type: 'blast', tiles, kind: unit.ability });
  const victims = battle.units.filter(
    (u) => u.alive && u.team !== unit.team && tiles.some((t) => t.x === u.x && t.y === u.y),
  );
  if (victims.length === 0) pushLog(battle, `${ability.name} hits empty ground.`);
  for (const victim of victims) {
    const p = previewAttack(battle, unit, victim, ability.power);
    if (battle.rng() * 100 > p.hit) {
      events.push({ type: 'floater', unit: victim, text: 'MISS', color: '#cfd8e3' });
      pushLog(battle, `${victim.name} dodges the ${ability.name}.`);
      continue;
    }
    dealDamage(battle, unit, victim, p.damage, events);
    pushLog(battle, `${ability.name} hits ${victim.name} for ${p.damage}.`);
    if (ability.burn && victim.alive) {
      victim.burn = Math.max(victim.burn, ability.burn);
      events.push({ type: 'floater', unit: victim, text: 'BURNING', color: '#ffb37a' });
    }
  }
  return { ok: true, victims: victims.length };
}

// Start-of-activation effects: burn/poison tick, vent hazard, shrine healing. May kill the unit.
export function startOfActivation(battle, unit, events) {
  const ground = terrainAt(battle, unit.x, unit.y);
  // Ember storm: from round 15 the sky itself burns, so no battle can stall forever.
  if (battle.round >= 15) {
    const storm = 3 + (battle.round - 15);
    pushLog(battle, `The ember storm scorches ${unit.name} for ${storm}.`);
    dealDamage(battle, null, unit, storm, events, ' storm');
    if (!unit.alive) return;
  }
  if (unit.burn > 0) {
    pushLog(battle, `${unit.name} burns for ${unit.burn}.`);
    dealDamage(battle, null, unit, unit.burn, events, ' burn');
  }
  if (unit.alive && unit.poison > 0) {
    pushLog(battle, `Poison saps ${unit.name} for ${unit.poison}.`);
    dealDamage(battle, null, unit, unit.poison, events, ' poison');
  }
  if (unit.alive && ground && ground.hazard) {
    pushLog(battle, `The ember vent scorches ${unit.name} for ${ground.hazard}.`);
    dealDamage(battle, null, unit, ground.hazard, events, ' vent');
  }
  if (unit.alive && ground && ground.heal && unit.hp < unit.maxHp) {
    const healed = Math.min(ground.heal, unit.maxHp - unit.hp);
    unit.hp += healed;
    events.push({ type: 'floater', unit, text: `+${healed} HP`, color: '#8dffb0' });
    pushLog(battle, `The wayshrine restores ${unit.name} (+${healed}).`);
  }
  unit.moved = false;
  unit.acted = false;
}
