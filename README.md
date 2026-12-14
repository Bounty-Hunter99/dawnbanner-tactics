# DAWNBANNER — Shrine of the First Light

[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/Bounty-Hunter99/dawnbanner-tactics/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/Bounty-Hunter99/dawnbanner-tactics/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

A complete turn-based tactics game in vanilla JavaScript + Canvas. No build
step, no network, no assets: every sprite, tile, sound and map is drawn or
synthesized in code.

## v6: bright dawn readability

The whole battle screen was rebuilt for 3-second readability: bright cream
panels on a deep-teal frame, a clickable hero roster (HP bar, MOV/RNG/DMG,
skill readiness per hero), an enemy-intents list pricing every foe's next
strike, an objective card, and a big forecast card over the board
(LETHAL, HIT/DMG/CRIT, full arithmetic, counter priced). Intent arrows stay
on the board; the clutter pills are gone.

## The hook: banner aura

Every hero carries a dawn-banner. Allies standing inside another hero's
**gold banner aura** (diamond radius 2) fight at **+3 ATK / +2 DEF**. A hero
can **plant** their banner instead of attacking: the planted banner projects
a wider, stronger aura (**+4 ATK / +3 DEF, radius 3**) from that tile while
the hero's carried aura switches off. Winning is about where the banners
stand, not just where the blades land. Every 3rd round a **Dawn Surge** flares:
foes caught inside the gold aura burn for 5, heroes inside it mend 4, and a
banner warns you the round before so you can herd foes into the light.
**Morale** tracks the party's heart: every kill lifts it +12, a fallen hero
crashes it −20; at 80+ the party is INSPIRED (+2 damage for every hero), at
20 or below SHAKEN (−1) — shown as a bar in the panel and priced into the
forecast like every other term. Flanking (an ally on the opposite side of your target) adds +4 damage and
+15% hit. Every foe wears a named **intent tag** (who it will strike, for how
much, at what hit chance — or who it hunts), the red hatch is the full foe
**threat map**, and the forecast panel shows its whole arithmetic: base ATK
+ aura + flank − DEF (base + terrain + aura + guard), hit terms, HP before →
after, and the counter-strike priced in. The preview never lies.

## What's inside

- **Grid 12×9** with terrain that matters: pine forest cover (+2 DEF, +20
  avoid), high hills, rivers crossed only at stone bridges, ruin walls, old
  roads, and the Shrine of the First Light (+3 DEF, heals, hold objective).
  Movement is Dijkstra over terrain costs; foes block passage.
- **6 hero classes, 18 skills** (3 per class, each with its own cooldown):
  Knight (Shield Wall / Rally Cry / Dawn Slam push), Archer (Piercing Shot /
  Pinning Shot slow / Arrow Rain), Mage (Dawn Meteor / Frost Nova / Dawn
  Blink), Cleric (First Light / Purge / Sanctuary), Rogue (Shadowstep /
  Poison Blade / Smoke Veil), Lancer (Suncharge / Banner Sweep / Sun Vault).
  Poison ticks 4/round, slow cuts move by 2 — both priced into intents.
- **7 enemy types + a boss**: Dusk Husk, Gloam Stinger, Cinder Brute, Night
  Hexer, Pale Wraith, Thorn Mauler, Ash Spitter, and VORATH, Eater of Dawn.
  Enemy AI picks the best reachable strike (kill > damage > hit chance,
  counter-aware) or advances on your heroes / the shrine.
- **Campaign of 6 hand-authored missions** on a map-select screen: rout,
  hold-the-shrine and boss objectives, par rounds, 1–3 stars, party XP and
  levels, and a **relic draft** after each victory: choose 1 of 3 from a pool
  of **12 relics**, half of them tradeoffs (Glass Dawn +3 ATK / −4 HP, Iron
  Procession +2 DEF / −1 SPD, Pilgrim Sandals +1 MOVE / −1 DEF, …).
- **Endless skirmish**: procedural maps, escalating waves, a boss every
  4th wave.
- Named turn-order cards (spd + HP), 6-action ability bar (attack / 3 skills /
  plant / wait, keys 1-6), content strip (6 missions · 6 classes · 18 skills ·
  12 relics · 8 foe types), terrain rules labelled on bevelled, textured
  tiles, saturated per-mission biomes, a boss who visually owns 2×2 of the
  board, anti-overlap nameplates and intent tags, hard round limits,
  incoming-damage total on the End Turn button, battle log, undo move,
  WebAudio synth SFX, keyboard + mouse, progress in `localStorage`.

## Controls

Click a hero → blue tiles move → foes in the red ring attack (hover for the
itemised forecast). `1` attack · `2`/`Q` skill · `3` skill 2 · `4` skill 3 ·
`5`/`B` plant banner · `6` wait · `Tab` cycle heroes · `U` undo move ·
`E` end turn · arrows/WASD + `Enter` fully keyboard-playable · `M` mute ·
`Esc` back.

## Run it

```sh
node serve.ts        # serves game/ on http://localhost:8080
node tools/test.mjs  # headless logic tests
node tools/playtest.mjs  # headless Chrome: screenshots + a real played slice
```

Screenshots are 4 live battles staged through the game's own code:
`?shot=cover` (boss, night), `?shot=pine` (forest cover), `?shot=shrine`
(hold + flank), `?shot=bridge` (river crossing, Suncharge).

## Layout

- `game/src/logic.js` — pure tactics logic (terrain, BFS movement, banner
  aura, forecasts, enemy AI, missions, progression); unit-tested headlessly.
- `game/src/render.js` — all canvas art: textured tiles, big labelled units,
  aura/move/attack overlays, intent arrows, panel, campaign and upgrade.
- `game/src/main.js` — game flow, input, enemy phase, staged scenes.
- `game/src/audio.js` — WebAudio synth, no audio files.
- `main.ts` + `vendor/makefun-game.ts` — dossier hand-in program.
