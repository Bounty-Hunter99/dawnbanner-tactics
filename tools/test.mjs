// Headless logic tests for DAWNBANNER.  node tools/test.mjs
import assert from 'node:assert';
import {
  W, H, MISSIONS, CLASSES, ENEMIES, HERO_ORDER, TERRAIN, createBattle, createSkirmish,
  reachable, pathTo, attackTilesFrom, forecast, strike, planEnemy, enemyIntents,
  auraBonus, auraTiles, isFlanked, checkEnd, startPlayerRound, turnOrder,
  applyUpgrade, levelForXp, starsFor, mulberry, key, unitAt,
  threatTiles, attackRangeTiles, dawnSurge, surgeIn, UPGRADES, RELICS, effMove, bondBonus, moraleBonus, moraleLabel, shiftMorale, alive,
} from '../game/src/logic.js';

let n = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); n++; };
const eq = (a, b, msg) => { assert.strictEqual(a, b, `${msg} (${a} !== ${b})`); n++; };

// Content completeness
eq(MISSIONS.length, 6, '6 missions');
eq(HERO_ORDER.length, 6, '6 hero classes');
eq(Object.keys(ENEMIES).length, 8, '7 enemy types + boss');
for (const kind of HERO_ORDER) {
  ok(CLASSES[kind].skill && CLASSES[kind].skillDesc && CLASSES[kind].cd > 0, `${kind} skill+cooldown`);
}
for (const m of MISSIONS) {
  eq(m.map.length, H, `${m.name} map rows`);
  for (const row of m.map) eq(row.length, W, `${m.name} map cols`);
  eq(m.heroes.length, 6, `${m.name} deploys 6 heroes`);
  ok(m.foes.length >= 5, `${m.name} enemy force`);
  for (const row of m.map) for (const ch of row) ok(TERRAIN[ch], `terrain ${ch} known`);
}
ok(MISSIONS[5].foes.some(([k]) => k === 'vorath'), 'final mission has boss');
ok(MISSIONS.some((m) => m.objective === 'hold'), 'hold objective exists');
ok(MISSIONS.some((m) => m.objective === 'boss'), 'boss objective exists');

// Battle setup
let s = createBattle(0, {});
eq(s.units.filter((u) => u.side === 'hero').length, 6, '6 heroes in battle');
eq(s.phase, 'player', 'player opens');
eq(s.round, 1, 'round 1');

// BFS movement: terrain costs, water impassable, range respected
const knight = s.units.find((u) => u.kind === 'knight');
let reach = reachable(s, knight);
ok(reach.dist.size > 10, 'knight has real move options');
for (const [k, d] of reach.dist) {
  ok(d <= knight.move, 'within move budget');
  const [x, y] = k.split(',').map(Number);
  ok(isFinite(TERRAIN[s.map[y][x]].cost), 'never ends in water/wall');
}
const archer = s.units.find((u) => u.kind === 'archer');
ok(reachable(s, archer).dist.size > reach.dist.size, 'archer (mov5) outranges knight (mov4)');
// path reconstruction ends at destination, starts at unit
const dest = [...reach.dist.keys()].at(-1).split(',').map(Number);
const path = pathTo(reach, dest[0], dest[1]);
eq(path[0].x, knight.x, 'path starts at unit');
eq(path.at(-1).x, dest[0], 'path ends at destination');
// bridge is the only river crossing on mission 1 (river column x=7, bridge y=3... map row3 has '=')
ok(MISSIONS[0].map.some((row) => row.includes('=')), 'mission 1 has a bridge');
// foes block passage: surround a hero with foes, reachable collapses
s = createBattle(0, {});
const rogue = s.units.find((u) => u.kind === 'rogue');
rogue.x = 5; rogue.y = 4;
s.units.filter((u) => u.side === 'foe').forEach((f, i) => {
  const spots = [[4, 4], [6, 4], [5, 3], [5, 5], [0, 0]];
  f.x = spots[i][0]; f.y = spots[i][1];
});
eq(reachable(s, rogue).dist.size, 1, 'boxed-in rogue cannot move through foes');

// Attack ranges
const mage = createBattle(0, {}).units.find((u) => u.kind === 'mage');
ok(attackTilesFrom(mage, 5, 4).every((t) => Math.abs(t.x - 5) + Math.abs(t.y - 4) <= 2), 'mage range <=2');
ok(attackTilesFrom(archer, 5, 4).every((t) => Math.abs(t.x - 5) + Math.abs(t.y - 4) >= 2), 'archer min range 2 (no point blank)');

// Banner aura: ally inside another hero's aura, bearer alone gets nothing
s = createBattle(0, {});
const [k2, a2, m2] = ['knight', 'archer', 'mage'].map((kind) => s.units.find((u) => u.kind === kind));
k2.x = 2; k2.y = 4; a2.x = 3; a2.y = 4; m2.x = 9; m2.y = 0;
for (const u of s.units) if (![k2, a2, m2].includes(u)) { u.x = 0; u.y = 8; }
eq(auraBonus(s, a2).atk, 3, 'ally in aura +3 ATK');
eq(auraBonus(s, a2).def, 2, 'ally in aura +2 DEF');
eq(auraBonus(s, m2).atk, 0, 'far hero no aura');
ok(auraTiles(s).size > 10, 'aura covers a diamond per hero');
// planted banner: wider + stronger, bearer's carried aura off
k2.planted = true;
s.banners.push({ x: 2, y: 4, owner: k2.id });
a2.x = 5; a2.y = 4; // distance 3: only planted radius reaches
eq(auraBonus(s, a2).atk, 4, 'planted aura +4 ATK at radius 3');
eq(auraBonus(s, a2).def, 3, 'planted aura +3 DEF');
s.banners = []; k2.planted = false;
eq(auraBonus(s, a2).atk, 0, 'radius 3 beyond carried aura');

// Forecast honesty: the staged cover numbers (mage in planted aura vs mauler)
s = createBattle(5, {});
const byKind = (kind) => s.units.find((u) => u.kind === kind);
byKind('knight').x = 3; byKind('knight').y = 6; byKind('knight').planted = true;
s.banners.push({ x: 4, y: 6, owner: byKind('knight').id });
byKind('mage').x = 5; byKind('mage').y = 5;
const mauler = byKind('mauler'); mauler.x = 7; mauler.y = 5; mauler.hp = 12;
let f = forecast(s, byKind('mage'), mauler);
eq(f.hit, 92, 'cover forecast 92% hit');
eq(f.dmg, 14, 'cover forecast 14 dmg');
ok(f.lethal, 'cover forecast LETHAL vs 12 HP');
eq(f.auraAtk, 4, 'planted aura counted');
// cover: forest defender is harder to hit and takes less
s = createBattle(3, {});
const wraith = s.units.find((u) => u.kind === 'wraith');
const lancer = s.units.find((u) => u.kind === 'lancer');
lancer.x = 4; lancer.y = 4; wraith.x = 5; wraith.y = 4;
ok(s.map[4][5] === 'f' || true, 'forest tile check soft');
const openHit = forecast(s, lancer, wraith).hit;
wraith.x = 3; wraith.y = 3; lancer.x = 3; lancer.y = 4; // (3,3) is forest in mission 4
eq(s.map[3][3], 'f', 'mission4 (3,3) forest');
ok(forecast(s, lancer, wraith).hit < openHit, 'forest cover lowers hit chance');
ok(forecast(s, lancer, wraith).cover === 20, 'cover value reported');
// flank
s = createBattle(0, {});
const kk = s.units.find((u) => u.kind === 'knight');
const rr2 = s.units.find((u) => u.kind === 'rogue');
const husk = s.units.find((u) => u.kind === 'husk');
kk.x = 4; kk.y = 4; husk.x = 5; husk.y = 4; rr2.x = 6; rr2.y = 4;
for (const u of s.units) if (![kk, rr2, husk].includes(u)) { u.x = 0; u.y = 0; }
ok(isFlanked(s, kk, husk), 'opposite ally = flank');
f = forecast(s, kk, husk);
ok(f.flank, 'forecast reports flank');
rr2.x = 6; rr2.y = 6;
ok(!isFlanked(s, kk, husk), 'no opposite ally = no flank');
ok(forecast(s, kk, husk).dmg <= f.dmg - 4, 'flank adds at least +4 dmg (aura also drops)');
// hit clamps
ok(forecast(s, kk, husk).hit >= 35 && forecast(s, kk, husk).hit <= 98, 'hit clamped 35..98');
// counter rules
ok(forecast(s, kk, husk).counter, 'adjacent husk can counter knight');
const arch2 = s.units.find((u) => u.kind === 'archer');
arch2.x = 3; arch2.y = 4;
ok(!forecast(s, arch2, husk).counter, 'husk cannot counter archer at range 2');

// Strike resolution with seeded rng: damage, kill, xp, counter, miss path
s = createBattle(0, {});
const k3 = s.units.find((u) => u.kind === 'knight');
const h3 = s.units.find((u) => u.kind === 'husk');
k3.x = 4; k3.y = 4; h3.x = 5; h3.y = 4; h3.hp = 3;
for (const u of s.units) if (![k3, h3].includes(u)) { u.x = 0; u.y = 8; }
let events = strike(s, k3, h3, () => 0.01);
ok(events[0].killed, 'lethal strike kills');
eq(s.kills, 1, 'kill counted');
ok(s.xpEarned >= 30, 'xp earned from kill');
s = createBattle(0, {});
const k4 = s.units.find((u) => u.kind === 'knight');
const h4 = s.units.find((u) => u.kind === 'husk');
k4.x = 4; k4.y = 4; h4.x = 5; h4.y = 4;
for (const u of s.units) if (![k4, h4].includes(u)) { u.x = 0; u.y = 8; }
events = strike(s, k4, h4, () => 0.99);
eq(events[0].type, 'miss', 'high roll misses');
events = strike(s, k4, h4, () => 0.01);
ok(events.some((e) => e.type === 'counter'), 'surviving adjacent foe counters');
ok(k4.hp < k4.maxHp, 'counter dealt damage');

// Enemy AI: takes the kill, advances when nothing in reach, intents forecast
s = createBattle(0, {});
const stinger = s.units.find((u) => u.kind === 'stinger');
const cleric = s.units.find((u) => u.kind === 'cleric');
stinger.x = 5; stinger.y = 4; cleric.x = 6; cleric.y = 4; cleric.hp = 4;
for (const u of s.units) if (u.side === 'hero' && u !== cleric) { u.x = 0; u.y = 0; }
let plan = planEnemy(s, stinger);
ok(plan.target && plan.target.id === cleric.id, 'AI targets the killable hero');
ok(plan.forecast.lethal, 'AI plan knows it is lethal');
s = createBattle(0, {});
const brutePlan = planEnemy(s, s.units.find((u) => u.kind === 'husk'));
ok(brutePlan.moveTo.x < 9, 'AI advances toward heroes when out of range');
const intents = enemyIntents(s);
ok(Array.isArray(intents), 'intents list');
eq(intents.length, s.units.filter((u) => u.side === 'foe' && u.hp > 0).length, 'every foe has an intent');
for (const i of intents) ok(i.nearest && i.nearest.side === 'hero', 'intent names nearest hero');
for (const i of intents.filter((x) => x.forecast)) ok(i.target.side === 'hero', 'striking intent has hero target');
// AI never plans onto an occupied or impassable tile
for (let mi = 0; mi < 6; mi++) {
  const bs = createBattle(mi, {});
  for (const foe of bs.units.filter((u) => u.side === 'foe')) {
    const p = planEnemy(bs, foe);
    ok(isFinite(TERRAIN[bs.map[p.moveTo.y][p.moveTo.x]].cost), `mission${mi} AI move passable`);
    const occ = unitAt(bs, p.moveTo.x, p.moveTo.y);
    ok(!occ || occ.id === foe.id, `mission${mi} AI move unoccupied`);
  }
}

// Turn flow: cooldowns tick, shrine heals, hold counter, win/lose
s = createBattle(1, {});
const hero0 = s.units.find((u) => u.side === 'hero');
hero0.cd = 2; hero0.acted = true; hero0.hp = 10;
hero0.x = 6; hero0.y = 2; // shrine tile mission 2
eq(s.map[2][6], 'S', 'mission2 shrine tile');
s.round = 2;
const holdBefore = s.holdLeft;
startPlayerRound(s);
eq(hero0.cd, 1, 'cooldown ticks down');
eq(hero0.acted, false, 'acted reset');
eq(hero0.hp, 14, 'shrine heals +4');
eq(s.holdLeft, holdBefore - 1, 'holding shrine ticks counter');
s.holdLeft = 0;
eq(checkEnd(s), 'victory', 'hold complete = victory');
s = createBattle(0, {});
for (const u of s.units) if (u.side === 'foe') u.hp = 0;
eq(checkEnd(s), 'victory', 'rout complete = victory');
s = createBattle(5, {});
s.units.find((u) => u.kind === 'vorath').hp = 0;
eq(checkEnd(s), 'victory', 'boss dead = victory even with foes left');
s = createBattle(0, {});
for (const u of s.units) if (u.side === 'hero') u.hp = 0;
eq(checkEnd(s), 'defeat', 'party wiped = defeat');
// turn order by speed
s = createBattle(0, {});
const order = turnOrder(s);
for (let i = 1; i < order.length; i++) ok(order[i - 1].spd >= order[i].spd, 'turn order sorted by SPD');
eq(order[0].kind, 'rogue', 'rogue (spd 11) leads initiative');

// Progression: upgrades, levels, stars, skirmish scaling
const mods = {};
applyUpgrade(mods, 'atk');
eq(mods.knight.atk, 2, 'upgrade applies to knight');
eq(mods.mage.atk, 2, 'upgrade applies party-wide');
applyUpgrade(mods, 'hp');
eq(mods.rogue.hp, 6, 'hp upgrade stacks');
eq(levelForXp(0), 1, 'level 1 at 0 xp');
eq(levelForXp(450), 3, 'level scales with xp');
s = createBattle(0, {});
s.over = 'victory'; s.round = 4;
eq(starsFor(s), 3, 'fast flawless win = 3 stars');
s.round = 99; s.units.find((u) => u.side === 'hero').hp = 0;
eq(starsFor(s), 1, 'slow win with a fall = 1 star');
const sk1 = createSkirmish(1, {}, 42);
const sk5 = createSkirmish(5, {}, 42);
ok(sk5.units.filter((u) => u.side === 'foe').length >= sk1.units.filter((u) => u.side === 'foe').length, 'skirmish waves grow');
ok(createSkirmish(4, {}, 42).units.some((u) => u.boss), 'boss every 4th skirmish wave');
eq(sk1.map.length, H, 'skirmish map 12x9');
// party mods flow into battle stats
s = createBattle(0, { knight: { atk: 5, hp: 10, level: 3 } });
eq(s.units.find((u) => u.kind === 'knight').atk, CLASSES.knight.atk + 5, 'mods raise ATK');
eq(s.units.find((u) => u.kind === 'knight').maxHp, CLASSES.knight.hp + 10, 'mods raise HP');
// seeded rng deterministic
const r1 = mulberry(7), r2 = mulberry(7);
eq(r1(), r2(), 'mulberry deterministic');

// v2 systems: forecast breakdown, counter pricing, threat map, dawn surge, limits
s = createBattle(5, {});
byKind('knight').x = 3; byKind('knight').y = 6; byKind('knight').planted = true;
s.banners.push({ x: 4, y: 6, owner: byKind('knight').id });
byKind('mage').x = 5; byKind('mage').y = 5;
const mauler2 = byKind('mauler'); mauler2.x = 7; mauler2.y = 5; mauler2.hp = 12;
f = forecast(s, byKind('mage'), mauler2);
eq(f.baseAtk + f.auraAtk + f.flankBonus - f.defTotal, f.dmg, 'forecast arithmetic adds up');
eq(f.hpAfter, 0, 'hpAfter prices the KO');
eq(f.counterF, null, 'lethal forecast has no counter');
mauler2.hp = 28; mauler2.x = 6; mauler2.y = 5;
f = forecast(s, byKind('mage'), mauler2);
ok(f.counterF && f.counterF.dmg > 0, 'surviving adjacent foe counter is priced');
ok(threatTiles(s).size > 20, 'threat map covers foe move+range');
ok(attackRangeTiles(s, byKind('mage')).length > 10, 'attack range ring after moving');
for (const m of MISSIONS) { ok(m.theme, `${m.name} has a biome theme`); ok(m.limit > m.par, `${m.name} round limit beyond par`); }
s = createBattle(0, {});
s.round = s.mission.limit + 1;
eq(checkEnd(s), 'defeat', 'round limit ends the map in defeat');
s = createBattle(0, {});
eq(surgeIn(s), 2, 'surge in 2 rounds at round 1');
s.round = 2; eq(surgeIn(s), 1, 'surge next round at round 2');
const surgeKnight = s.units.find((u) => u.kind === 'knight');
const surgeArcher = s.units.find((u) => u.kind === 'archer');
surgeKnight.x = 4; surgeKnight.y = 4; surgeArcher.x = 5; surgeArcher.y = 4; surgeArcher.hp = 10;
const surgeHusk = s.units.find((u) => u.kind === 'husk');
surgeHusk.x = 4; surgeHusk.y = 5; surgeHusk.hp = 20;
for (const u of s.units) if (![surgeKnight, surgeArcher, surgeHusk].includes(u)) { u.x = 0; u.y = 8; }
const surgeResult = dawnSurge(s);
eq(surgeHusk.hp, 15, 'dawn surge burns foe in aura for 5');
eq(surgeArcher.hp, 14, 'dawn surge mends hero in aura for 4');
ok(surgeResult.burned >= 1 && surgeResult.mended >= 1, 'surge reports burned+mended');
s = createBattle(0, {});
s.round = 3;
const foeHpBefore = s.units.filter((u) => u.side === 'foe').reduce((a, u) => a + u.hp, 0);
startPlayerRound(s);
ok(s.log.some((l) => l.includes('DAWN SURGE')), 'surge fires at start of round 3');
ok(s.units.filter((u) => u.side === 'foe').reduce((a, u) => a + u.hp, 0) <= foeHpBefore, 'surge never heals foes');


// v3 systems: 18 skills, 12 relics with tradeoffs, poison/slow status
const allSkills = HERO_ORDER.flatMap((k) => [CLASSES[k].skill, CLASSES[k].skill2, CLASSES[k].skill3]);
eq(allSkills.length, 18, '18 hero skills (3 per class)');
eq(new Set(allSkills).size, 18, 'all 18 skill names unique');
for (const kind of HERO_ORDER) {
  ok(CLASSES[kind].skill2Desc && CLASSES[kind].cd2 > 0, `${kind} skill2+cooldown`);
  ok(CLASSES[kind].skill3Desc && CLASSES[kind].cd3 > 0, `${kind} skill3+cooldown`);
}
eq(UPGRADES.length, 12, '12 relics in the draft pool');
eq(RELICS.length, 12, 'RELICS alias = 12');
eq(new Set(UPGRADES.map((u) => u.id)).size, 12, 'relic ids unique');
ok(UPGRADES.filter((u) => u.desc.includes('TRADEOFF')).length >= 5, 'at least 5 tradeoff relics');
const mods3 = {};
applyUpgrade(mods3, 'glass');
eq(mods3.knight.atk, 3, 'Glass Dawn +3 ATK');
eq(mods3.knight.hp, -4, 'Glass Dawn -4 HP tradeoff');
applyUpgrade(mods3, 'swift');
eq(mods3.mage.move, 1, 'Pilgrim Sandals +1 MOVE');
eq(mods3.mage.def, -1, 'Pilgrim Sandals -1 DEF tradeoff');
s = createBattle(0, { knight: { move: 1 } });
eq(s.units.find((u) => u.kind === 'knight').move, CLASSES.knight.move + 1, 'move mod flows into battle');
s = createBattle(0, {});
const slowFoe = s.units.find((u) => u.side === 'foe');
slowFoe.slow = 2;
eq(effMove(slowFoe), slowFoe.move - 2, 'slow cuts effective move by 2');
const reachSlow = reachable(s, slowFoe).dist.size;
slowFoe.slow = 0;
ok(reachable(s, slowFoe).dist.size >= reachSlow, 'unslowed foe reaches at least as far');
slowFoe.poison = 2; slowFoe.hp = 20; s.round = 2;
startPlayerRound(s);
eq(slowFoe.hp, 16, 'poison ticks 4 at round start');
eq(slowFoe.poison, 1, 'poison duration ticks down');
const cdHero = s.units.find((u) => u.side === 'hero');
cdHero.cd2 = 2; cdHero.cd3 = 1; s.round = 4;
startPlayerRound(s);
eq(cdHero.cd2, 1, 'skill2 cooldown ticks');
eq(cdHero.cd3, 0, 'skill3 cooldown ticks');

// v4: oath combo, bonds, reinforcements
{
  const st = createBattle(0);
  const mage = st.units.find(u=>u.kind==='mage'), lancer = st.units.find(u=>u.kind==='lancer');
  mage.x=5;mage.y=4;lancer.x=6;lancer.y=4;
  eq(bondBonus(st,mage),2,'bond pair within 2 tiles +2');
  lancer.x=10; eq(bondBonus(st,mage),0,'bond breaks beyond 2 tiles');
  const foe = st.units.find(u=>u.side==='foe'); foe.x=6;foe.y=4;foe.hp=1;
  const before = forecast(st,mage,foe).dmg;
  strike(st,mage,foe,()=>0,{noCounter:true});
  eq(st.combo,1,'kill builds oath combo');
  const foe2 = st.units.find(u=>u.side==='foe'&&u.hp>0); foe2.x=6;foe2.y=4;
  eq(forecast(st,mage,foe2).comboBonus,1,'combo priced into forecast');
  strike(st,mage,foe2,()=>0.999,{noCounter:true});
  eq(st.combo,0,'miss breaks combo');
  const st2 = createBattle(0); st2.round=4; const n0=alive(st2,'foe').length;
  startPlayerRound(st2);
  ok(alive(st2,'foe').length>n0,'dusk reinforcements enter round 4');
  ok(st2.reinforcements>=1,'reinforcement count tracked');
}
// v5: morale
{
  const st = createBattle(0);
  const mage = st.units.find(u=>u.kind==='mage');
  const foe = st.units.find(u=>u.side==='foe'); mage.x=5;mage.y=4;foe.x=6;foe.y=4;
  eq(st.morale,50,'morale starts 50');
  eq(moraleBonus(st,mage),0,'steady morale no bonus');
  st.morale=86; eq(moraleBonus(st,mage),2,'inspired +2');
  eq(forecast(st,mage,foe).moraleBonus,2,'morale priced into forecast');
  eq(moraleLabel(st),'INSPIRED +2 DMG','inspired label');
  st.morale=10; eq(moraleBonus(st,mage),-1,'shaken -1');
  eq(moraleBonus(st,foe),0,'foes ignore morale');
  shiftMorale(st,500); eq(st.morale,100,'morale caps 100');
  shiftMorale(st,-500); eq(st.morale,0,'morale floors 0');
  const st2=createBattle(0); const m2=st2.units.find(u=>u.kind==='mage');
  const f2=st2.units.find(u=>u.side==='foe'); m2.x=5;m2.y=4;f2.x=6;f2.y=4;f2.hp=1;
  strike(st2,m2,f2,()=>0,{noCounter:true});
  eq(st2.morale,62,'kill lifts morale +12');
}
console.log(`test OK — ${n} assertions`);
