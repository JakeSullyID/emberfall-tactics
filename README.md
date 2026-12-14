# Emberfall Tactics — The Ashen Ford

[![make.fun bounty](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=emberfall-tactics)
[![make.fun rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/JakeSullyID/emberfall-tactics/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=emberfall-tactics)
[![make.fun reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/JakeSullyID/emberfall-tactics/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=emberfall-tactics)

An original turn-based tactics game built for make.fun's
[“Make the best turn-based tactics game” bounty](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600).

Five heroes — Bram the Knight, Lyra the Archer, Sera the Ember Mage, Miren the Cleric and
Fenn the Scout — fight through three hand-built battles: the Ashen Ford bridge, the Sunken
Chapel ruins, and the Ember Crown against the Ember Golem. Units act one at a time in
initiative order (fastest first, shown in the turn strip). On each activation a unit moves
once over terrain that matters — cinder forest, high ground, broken ruins, rivers and
bridges, burning ember vents and healing wayshrines — then attacks, uses its signature
ability (Shieldwall, Arrow Volley, Ember Nova, Mend, Poison Dagger), or waits.

Combat is honest: hovering a foe shows the exact damage, hit chance, crit chance and the
counterattack you will eat, with the terrain and flanking reasons spelled out. The enemy
force has its own brain: brutes slam clustered heroes, hexers nova them, wraiths poison the
back line, acolytes heal their wounded, and wounded enemies fall back to their healer.

## Play

No build step, no network, no assets — every figure is drawn in code and every sound is
synthesised with WebAudio.

```sh
node serve.ts          # then open http://localhost:8080
```

Or open `game/index.html` in a desktop browser. Mouse: click a blue tile to move, click a
foe in range to strike. Keyboard: arrows/WASD + Enter, `1` attack, `2` ability, `Q` cycle
targets, `Space` wait, `U` undo move, `H` help, `M` mute.

## Layout

- `game/index.html` + `game/src/` — the playable game (`config`, `state`, `pathfinding`,
  `combat`, `ai`, `render`, `input`, `audio`, `main`; one clear job per file)
- `main.ts` — the entry program: copies `game/` and `screenshots/` to the output directory
  and writes `dossier.json` with the vendored make.fun library
- `vendor/makefun-game.ts` — the kit library, unchanged
- `screenshots/` — four real renders of the game (cover, ability targeting, enemy phase, victory)
- `shots.json` — how each screenshot was staged (`?shot=cover|ability|enemy|victory`)

MIT licensed; see `LICENSE`.
