# DAWNBANNER — Shrine of the First Light

[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/Bounty-Hunter99/dawnbanner-tactics/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/Bounty-Hunter99/dawnbanner-tactics/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

A complete turn-based tactics game in vanilla JavaScript + Canvas. No build
step, no network, no assets: every sprite, tile, sound and map is drawn or
synthesized in code.

## The hook: banner aura

Every hero carries a dawn-banner. Allies standing inside another hero's
**gold banner aura** (diamond radius 2) fight at **+3 ATK / +2 DEF**. A hero
can **plant** their banner instead of attacking: the planted banner projects
a wider, stronger aura (**+4 ATK / +3 DEF, radius 3**) from that tile while
the hero's carried aura switches off. Winning is about where the banners
stand, not just where the blades land. Flanking (an ally on the opposite side
of your target) adds +4 damage and +15% hit, and red **enemy-intent arrows**
forecast exactly who each foe will strike next phase, for how much, at what
hit chance — the damage preview never lies.

## What's inside

- **Grid 12×9** with terrain that matters: pine forest cover (+2 DEF, +20
  avoid), high hills, rivers crossed only at stone bridges, ruin walls, old
  roads, and the Shrine of the First Light (+3 DEF, heals, hold objective).
  Movement is Dijkstra over terrain costs; foes block passage.
- **6 hero classes**, each with a unique skill and cooldown: Knight (Shield
  Wall), Archer (Piercing Shot), Mage (Dawn Meteor 3×3), Cleric (First Light
  heal), Rogue (Shadowstep, guaranteed crit), Lancer (Suncharge momentum).
- **7 enemy types + a boss**: Dusk Husk, Gloam Stinger, Cinder Brute, Night
  Hexer, Pale Wraith, Thorn Mauler, Ash Spitter, and VORATH, Eater of Dawn.
  Enemy AI picks the best reachable strike (kill > damage > hit chance,
  counter-aware) or advances on your heroes / the shrine.
- **Campaign of 6 hand-authored missions** on a map-select screen: rout,
  hold-the-shrine and boss objectives, par rounds, 1–3 stars, party XP and
  levels, and a choice of 3 permanent party-wide blessings after each victory.
- **Endless skirmish**: procedural maps, escalating waves, a boss every
  4th wave.
- Turn-order strip by initiative, battle log, undo move, WebAudio synth SFX,
  keyboard + mouse, progress in `localStorage`.

## Controls

Click a hero → blue tiles move → red foes attack (hover for the damage
preview). `Tab` cycle heroes · `Q` skill · `B` plant banner · `U` undo move ·
`E` end turn · arrows/WASD + `Enter` fully keyboard-playable · `M` mute ·
`Esc` back.

## Run it

```sh
node serve.ts        # serves game/ on http://localhost:8080
node tools/test.mjs  # headless logic tests
node tools/playtest.mjs  # headless Chrome: screenshots + a real played slice
```

Screenshots are staged through the game's own code: `?shot=cover`,
`?shot=campaign`, `?shot=boss`, `?shot=upgrade`.

## Layout

- `game/src/logic.js` — pure tactics logic (terrain, BFS movement, banner
  aura, forecasts, enemy AI, missions, progression); unit-tested headlessly.
- `game/src/render.js` — all canvas art: textured tiles, big labelled units,
  aura/move/attack overlays, intent arrows, panel, campaign and upgrade.
- `game/src/main.js` — game flow, input, enemy phase, staged scenes.
- `game/src/audio.js` — WebAudio synth, no audio files.
- `main.ts` + `vendor/makefun-game.ts` — dossier hand-in program.
