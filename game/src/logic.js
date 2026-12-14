// DAWNBANNER — pure tactics logic. No DOM, no rendering: the same module
// drives the browser game and the headless test suite (tools/test.mjs).
//
// Signature mechanic — BANNER AURA: every hero carries a dawn-banner. Allies
// standing inside another hero's aura (diamond radius 2) fight at +3 ATK /
// +2 DEF. A hero may PLANT their banner instead of attacking: the planted
// banner projects a wider, stronger aura (radius 3, +4 ATK / +3 DEF) from
// that tile while the hero's own carried aura switches off. Positioning the
// banners — not just the blades — wins battles.

export const W = 12, H = 9;
export const key = (x, y) => x + ',' + y;
export const inBounds = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
export const manhattan = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

export function mulberry(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Terrain: move cost to enter (Infinity = impassable), defensive bonus,
// hit-chance modifier for a defender standing on it.
export const TERRAIN = {
  '.': { name: 'Meadow', cost: 1, def: 0, avoid: 0, desc: 'Open grass. No cover.' },
  'f': { name: 'Pine Forest', cost: 2, def: 2, avoid: 20, desc: 'Cover: +2 DEF, +20 avoid. Slow to cross.' },
  'h': { name: 'High Hill', cost: 2, def: 1, avoid: 10, desc: 'High ground: +1 DEF, +10 avoid, +10 hit when attacking down.' },
  '~': { name: 'River', cost: Infinity, def: 0, avoid: 0, desc: 'Deep water. Impassable — use the bridge.' },
  '=': { name: 'Stone Bridge', cost: 1, def: 0, avoid: 0, desc: 'A narrow crossing. Hold it and the river fights for you.' },
  'S': { name: 'Shrine of First Light', cost: 1, def: 3, avoid: 10, desc: 'Sacred ground: +3 DEF, heals a hero 4 HP each round.' },
  'r': { name: 'Old Road', cost: 1, def: 0, avoid: 0, desc: 'Worn flagstones. Fast, exposed.' },
  '#': { name: 'Ruin Wall', cost: Infinity, def: 0, avoid: 0, desc: 'Broken masonry. Blocks movement and sight.' },
};
export const terrainAt = (state, x, y) => TERRAIN[state.map[y][x]] || TERRAIN['.'];

export const CLASSES = {
  knight: { cls: 'Knight', name: 'Bram', hp: 34, atk: 11, def: 6, spd: 5, move: 4, rMin: 1, rMax: 1, color: '#e8b64c', cloak: '#8a5a1e', skill: 'Shield Wall', skillDesc: 'Self + adjacent allies +4 DEF.', cd: 3, skill2: 'Rally Cry', skill2Desc: 'Adjacent allies heal 6, +2 DEF.', cd2: 3, skill3: 'Dawn Slam', skill3Desc: 'Adjacent foe 9 dmg, pushed 1.', cd3: 3 },
  archer: { cls: 'Archer', name: 'Wren', hp: 24, atk: 10, def: 3, spd: 9, move: 5, rMin: 2, rMax: 3, color: '#7ed957', cloak: '#2e6b34', skill: 'Piercing Shot', skillDesc: 'Range 2-4, ignores DEF+cover.', cd: 3, skill2: 'Pinning Shot', skill2Desc: 'Range 2-3: 6 dmg, SLOW move-2.', cd2: 3, skill3: 'Arrow Rain', skill3Desc: '3x3 volley 6 dmg, allies spared.', cd3: 4 },
  mage:   { cls: 'Mage', name: 'Solenne', hp: 22, atk: 13, def: 2, spd: 6, move: 4, rMin: 1, rMax: 2, color: '#c792ff', cloak: '#5b2a86', skill: 'Dawn Meteor', skillDesc: 'Blast 3x3 for 9 (allies spared).', cd: 4, skill2: 'Frost Nova', skill2Desc: 'Adjacent foes 7 dmg + SLOWED.', cd2: 3, skill3: 'Dawn Blink', skill3Desc: 'Teleport 3, still act after.', cd3: 3 },
  cleric: { cls: 'Cleric', name: 'Mira', hp: 26, atk: 8, def: 4, spd: 6, move: 4, rMin: 1, rMax: 2, color: '#ffe9a8', cloak: '#b8860b', skill: 'First Light', skillDesc: 'Heal ally range 3 for 16 HP.', cd: 3, skill2: 'Purge', skill2Desc: 'Range 1-2 foe takes 10 holy damage.', cd2: 3, skill3: 'Sanctuary', skill3Desc: 'Adjacent allies heal 4, +3 DEF.', cd3: 4 },
  rogue:  { cls: 'Rogue', name: 'Kett', hp: 26, atk: 11, def: 3, spd: 11, move: 6, rMin: 1, rMax: 1, color: '#5ee0d2', cloak: '#14555a', skill: 'Shadowstep', skillDesc: 'Teleport 4; next strike crits.', cd: 3, skill2: 'Poison Blade', skill2Desc: 'Adjacent: 7 + POISON 4/rnd x2.', cd2: 3, skill3: 'Smoke Veil', skill3Desc: 'Gain +4 DEF and next strike crits.', cd3: 3 },
  lancer: { cls: 'Lancer', name: 'Odile', hp: 30, atk: 12, def: 5, spd: 7, move: 6, rMin: 1, rMax: 1, color: '#ff9d5c', cloak: '#8a3b1e', skill: 'Suncharge', skillDesc: '+2 dmg per tile moved.', cd: 3, skill2: 'Banner Sweep', skill2Desc: 'All adjacent foes take 8 damage.', cd2: 3, skill3: 'Sun Vault', skill3Desc: 'Leap 3, +3 DEF, still act.', cd3: 3 },
};
export const HERO_ORDER = ['knight', 'archer', 'mage', 'cleric', 'rogue', 'lancer'];

export const ENEMIES = {
  husk:    { cls: 'Dusk Husk', hp: 20, atk: 8, def: 2, spd: 4, move: 4, rMin: 1, rMax: 1, color: '#9b7ed9', xp: 30 },
  stinger: { cls: 'Gloam Stinger', hp: 16, atk: 10, def: 1, spd: 10, move: 6, rMin: 1, rMax: 1, color: '#e05c7a', xp: 40 },
  brute:   { cls: 'Cinder Brute', hp: 34, atk: 12, def: 4, spd: 3, move: 3, rMin: 1, rMax: 1, color: '#e0703c', xp: 60 },
  hexer:   { cls: 'Night Hexer', hp: 18, atk: 11, def: 1, spd: 6, move: 4, rMin: 1, rMax: 2, color: '#b45ce0', xp: 50 },
  wraith:  { cls: 'Pale Wraith', hp: 22, atk: 11, def: 2, spd: 9, move: 5, rMin: 1, rMax: 1, color: '#a8d8e8', xp: 55 },
  mauler:  { cls: 'Thorn Mauler', hp: 28, atk: 13, def: 3, spd: 5, move: 5, rMin: 1, rMax: 1, color: '#7ab648', xp: 65 },
  spitter: { cls: 'Ash Spitter', hp: 18, atk: 9, def: 2, spd: 5, move: 4, rMin: 2, rMax: 3, color: '#d8c84c', xp: 45 },
  vorath:  { cls: 'VORATH', hp: 78, atk: 16, def: 6, spd: 6, move: 4, rMin: 1, rMax: 2, color: '#a81c3c', xp: 300, boss: true },
};

// Six hand-authored missions. Maps are 12x9; heroes deploy on the left,
// the enemy force holds the right. Objectives vary: rout, hold, boss.
export const MISSIONS = [
  {
    name: '1 · Ember Ford', sub: 'Cross the river. Rout the husks.',
    objective: 'rout', par: 6,
    map: [
      '....f..~....', '..f....~..f.', '....h..~....',
      '.f.....=..f.', '....rr.r~...', '..h....~..h.',
      '....f..~....', '.f.....~.f..', '....h..~....',
    ],
    heroes: [[1, 2], [1, 4], [1, 6], [2, 3], [2, 5], [0, 4]],
    foes: [['husk', 9, 2], ['husk', 10, 4], ['stinger', 9, 6], ['spitter', 11, 3], ['husk', 10, 7]],
  },
  {
    name: '2 · Shrine of First Light', sub: 'Hold the shrine for 3 rounds.',
    objective: 'hold', holdRounds: 3, par: 7,
    map: [
      '..f....f....', '....h.......', '.f....SS..f.',
      '......SS....', '..h..f......', '....f....h..',
      '.f..........', '.....h...f..', '..f......f..',
    ],
    heroes: [[1, 2], [1, 4], [1, 6], [2, 3], [2, 5], [0, 4]],
    foes: [['husk', 9, 1], ['stinger', 10, 3], ['hexer', 11, 2], ['husk', 9, 6], ['mauler', 10, 7], ['stinger', 11, 5]],
  },
  {
    name: '3 · The Broken Bridge', sub: 'One bridge. A brute holds it. Rout them.',
    objective: 'rout', par: 7,
    map: [
      '...f.~...f..', '..h..~......', '.....~..f...',
      '.f...=..h...', '....r=rr....', '..f..~...f..',
      '.....~......', '.h...~..h...', '...f.~....f.',
    ],
    heroes: [[1, 2], [1, 4], [1, 6], [2, 3], [2, 5], [0, 4]],
    foes: [['brute', 8, 4], ['spitter', 10, 2], ['husk', 9, 6], ['hexer', 11, 4], ['stinger', 9, 1], ['husk', 10, 7]],
  },
  {
    name: '4 · Pinewood Ambush', sub: 'Wraiths in the trees. Use the forest cover.',
    objective: 'rout', par: 7,
    map: [
      '.f.f..f..f..', '..f.ff...f..', '.f....h..f..',
      '...f..f.....', '.h..f...f.h.', '....f..f....',
      '..f....f..f.', '.f..h....f..', '...f..f..f..',
    ],
    heroes: [[1, 2], [1, 4], [1, 6], [2, 3], [2, 5], [0, 4]],
    foes: [['wraith', 8, 2], ['wraith', 9, 5], ['stinger', 10, 3], ['hexer', 11, 6], ['mauler', 9, 7], ['husk', 10, 1], ['wraith', 11, 4]],
  },
  {
    name: '5 · Ruins of the Old Road', sub: 'Hold the shrine. The maulers are coming.',
    objective: 'hold', holdRounds: 4, par: 8,
    map: [
      '..#....#....', '....rr......', '.f..rr..SS..',
      '....rr..SS..', '..h.rr......', '....rr..f...',
      '.f..rr......', '....rr...h..', '..#....#..f.',
    ],
    heroes: [[1, 2], [1, 4], [1, 6], [2, 3], [2, 5], [0, 4]],
    foes: [['mauler', 9, 1], ['brute', 10, 4], ['hexer', 11, 2], ['stinger', 9, 7], ['wraith', 11, 6], ['spitter', 10, 8], ['husk', 9, 5]],
  },
  {
    name: '6 · VORATH, Eater of Dawn', sub: 'Kill the boss before the light goes out.',
    objective: 'boss', par: 9,
    map: [
      '....f....f..', '..h....#....', '.....SS.....',
      '.f...SS...f.', '....r..r....', '..f......f..',
      '.....h......', '.h....#...h.', '....f....f..',
    ],
    heroes: [[1, 2], [1, 4], [1, 6], [2, 3], [2, 5], [0, 4]],
    foes: [['vorath', 10, 4], ['hexer', 11, 1], ['wraith', 9, 2], ['brute', 9, 6], ['spitter', 11, 7], ['stinger', 8, 4], ['mauler', 10, 8]],
  },
];

// Per-mission biome + hard round limit: the map always ends.
const MISSION_META = [
  { theme: 'ember', limit: 10 }, { theme: 'shrine', limit: 11 },
  { theme: 'bridge', limit: 11 }, { theme: 'pine', limit: 11 },
  { theme: 'ruins', limit: 12 }, { theme: 'night', limit: 13 },
];
MISSIONS.forEach((m, i) => Object.assign(m, MISSION_META[i]));

let nextId = 1;
export function makeUnit(side, kind, x, y, mods = {}) {
  const base = side === 'hero' ? CLASSES[kind] : ENEMIES[kind];
  return {
    id: nextId++, side, kind, cls: base.cls, name: base.name || base.cls,
    x, y, hp: base.hp + (mods.hp || 0), maxHp: base.hp + (mods.hp || 0),
    atk: base.atk + (mods.atk || 0), def: base.def + (mods.def || 0),
    spd: base.spd + (mods.spd || 0), move: Math.max(2, base.move + (mods.move || 0)),
    rMin: base.rMin, rMax: base.rMax, color: base.color, cloak: base.cloak || '#3a2a4a',
    skill: base.skill || null, skillDesc: base.skillDesc || '', cdMax: base.cd || 0, cd: 0,
    skill2: base.skill2 || null, skill2Desc: base.skill2Desc || '', cd2Max: base.cd2 || 0, cd2: 0,
    skill3: base.skill3 || null, skill3Desc: base.skill3Desc || '', cd3Max: base.cd3 || 0, cd3: 0,
    poison: 0, slow: 0,
    xp: base.xp || 0, boss: !!base.boss, acted: false, moved: false,
    movedTiles: 0, planted: false, guard: 0, critNext: false, level: mods.level || 1,
  };
}

export function createBattle(missionIdx, partyMods = {}, opts = {}) {
  const m = MISSIONS[missionIdx];
  const units = [];
  HERO_ORDER.forEach((kind, i) => {
    const [x, y] = m.heroes[i];
    units.push(makeUnit('hero', kind, x, y, partyMods[kind] || {}));
  });
  for (const [kind, x, y] of m.foes) units.push(makeUnit('foe', kind, x, y, opts.foeMods || {}));
  return {
    missionIdx, mission: m, map: m.map.slice(), units, banners: [],
    round: 1, phase: 'player', log: [`${m.name} — ${m.sub}`],
    objective: m.objective, holdLeft: m.holdRounds || 0, over: null,
    seed: opts.seed || 12345, kills: 0, xpEarned: 0, combo: 0, bestCombo: 0, reinforcements: 0, morale: 50,
  };
}

// Endless skirmish: procedural map + escalating waves on one endless field.
export function createSkirmish(wave, partyMods = {}, seed = 777) {
  const rng = mulberry(seed + wave * 131);
  const rows = [];
  for (let y = 0; y < H; y++) {
    let row = '';
    for (let x = 0; x < W; x++) {
      const r = rng();
      row += x < 3 || x > 8 ? '.' : r < 0.14 ? 'f' : r < 0.2 ? 'h' : r < 0.24 ? '~' : '.';
    }
    rows.push(row);
  }
  rows[4] = rows[4].slice(0, 5) + 'S' + rows[4].slice(6);
  const kinds = ['husk', 'stinger', 'spitter', 'hexer', 'wraith', 'mauler', 'brute'];
  const foes = [];
  const n = Math.min(5 + wave, 9);
  for (let i = 0; i < n; i++) {
    foes.push([wave % 4 === 0 && i === 0 ? 'vorath' : kinds[Math.floor(rng() * kinds.length)],
      9 + Math.floor(rng() * 3), Math.floor(rng() * H)]);
  }
  const mission = { name: `Skirmish · Wave ${wave}`, sub: 'Endless dawn. Survive the wave.', objective: 'rout', map: rows,
    heroes: [[1, 2], [1, 4], [1, 6], [2, 3], [2, 5], [0, 4]], foes, par: 99 };
  const saved = MISSIONS.length;
  MISSIONS.push(mission);
  const state = createBattle(saved, partyMods, { seed, foeMods: { hp: wave * 2, atk: Math.floor(wave / 2) } });
  MISSIONS.pop();
  state.missionIdx = -1; state.wave = wave;
  return state;
}

export const unitAt = (state, x, y) => state.units.find((u) => u.hp > 0 && u.x === x && u.y === y);
export const alive = (state, side) => state.units.filter((u) => u.hp > 0 && (!side || u.side === side));

// --- Banner aura -----------------------------------------------------------
export function auraSources(state) {
  const src = [];
  for (const u of alive(state, 'hero')) if (!u.planted) src.push({ x: u.x, y: u.y, r: 2, atk: 3, def: 2, owner: u.id, planted: false });
  for (const b of state.banners) src.push({ x: b.x, y: b.y, r: 3, atk: 4, def: 3, owner: b.owner, planted: true });
  return src;
}
// Best aura bonus covering a tile for a hero (own carried banner excluded —
// a banner inspires the allies around its bearer, not the bearer alone).
export function auraBonus(state, unit) {
  if (unit.side !== 'hero') return { atk: 0, def: 0 };
  let best = { atk: 0, def: 0 };
  for (const s of auraSources(state)) {
    if (!s.planted && s.owner === unit.id) continue;
    if (Math.abs(s.x - unit.x) + Math.abs(s.y - unit.y) <= s.r && s.atk > best.atk) best = { atk: s.atk, def: s.def };
  }
  return best;
}
export function auraTiles(state) {
  const set = new Map();
  for (const s of auraSources(state)) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (Math.abs(s.x - x) + Math.abs(s.y - y) <= s.r) set.set(key(x, y), s.planted ? 2 : 1);
    }
  }
  return set;
}

export const effMove = (unit) => Math.max(1, unit.move - (unit.slow > 0 ? 2 : 0));
// --- Movement: Dijkstra over terrain costs ---------------------------------
export function reachable(state, unit) {
  const dist = new Map([[key(unit.x, unit.y), 0]]);
  const prev = new Map();
  const queue = [[0, unit.x, unit.y]];
  while (queue.length) {
    queue.sort((a, b) => a[0] - b[0]);
    const [d, x, y] = queue.shift();
    if (d > dist.get(key(x, y))) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (!inBounds(nx, ny)) continue;
      const cost = terrainAt(state, nx, ny).cost;
      if (!isFinite(cost)) continue;
      const occ = unitAt(state, nx, ny);
      if (occ && occ.side !== unit.side) continue; // cannot pass through foes
      const nd = d + cost;
      if (nd > effMove(unit)) continue;
      if (nd < (dist.get(key(nx, ny)) ?? Infinity)) {
        dist.set(key(nx, ny), nd);
        prev.set(key(nx, ny), key(x, y));
        queue.push([nd, nx, ny]);
      }
    }
  }
  // Tiles occupied by anyone are not legal destinations.
  for (const k of [...dist.keys()]) {
    const [x, y] = k.split(',').map(Number);
    const occ = unitAt(state, x, y);
    if (occ && occ.id !== unit.id) dist.delete(k);
  }
  return { dist, prev };
}
export function pathTo(reach, x, y) {
  const path = [];
  let k = key(x, y);
  while (k) { const [px, py] = k.split(',').map(Number); path.unshift({ x: px, y: py }); k = reach.prev.get(k); }
  return path;
}

// Tiles a unit could strike from a given position.
export function attackTilesFrom(unit, x, y, rMaxBonus = 0) {
  const tiles = [];
  for (let ty = 0; ty < H; ty++) for (let tx = 0; tx < W; tx++) {
    const d = Math.abs(tx - x) + Math.abs(ty - y);
    if (d >= unit.rMin && d <= unit.rMax + rMaxBonus) tiles.push({ x: tx, y: ty });
  }
  return tiles;
}

// --- Combat forecast: exactly what the preview panel shows -----------------
export function isFlanked(state, attacker, defender) {
  if (manhattan(attacker, defender) !== 1) return false;
  const ox = defender.x + (defender.x - attacker.x), oy = defender.y + (defender.y - attacker.y);
  const ally = unitAt(state, ox, oy);
  return !!(ally && ally.side === attacker.side && ally.id !== attacker.id);
}
export const BONDS = { knight:'cleric', cleric:'knight', archer:'rogue', rogue:'archer', mage:'lancer', lancer:'mage' };
export function bondBonus(state, unit) {
  if (unit.side !== 'hero') return 0;
  const mate = alive(state,'hero').find(u=>u.kind===BONDS[unit.kind]);
  return mate && manhattan(unit,mate) <= 2 ? 2 : 0;
}
export const comboBonus = (state, unit) => unit.side==='hero' ? Math.min(3, state.combo||0) : 0;
// Morale: kills lift the party, fallen heroes break it. >=80 INSPIRED +2 dmg, <=20 SHAKEN -1.
export const moraleBonus = (state, unit) => unit.side!=='hero' ? 0 : (state.morale??50) >= 80 ? 2 : (state.morale??50) <= 20 ? -1 : 0;
export const moraleLabel = (state) => (state.morale??50) >= 80 ? 'INSPIRED +2 DMG' : (state.morale??50) <= 20 ? 'SHAKEN -1 DMG' : 'STEADY';
export const shiftMorale = (state, d) => { state.morale = Math.max(0, Math.min(100, (state.morale??50) + d)); return state.morale; };
function forecastCore(state, attacker, defender, opts = {}) {
  const aAura = auraBonus(state, attacker);
  const dAura = auraBonus(state, defender);
  const flank = isFlanked(state, attacker, defender);
  const dTerr = terrainAt(state, defender.x, defender.y);
  const aTerr = terrainAt(state, attacker.x, attacker.y);
  let hit = 86 + (attacker.spd - defender.spd) * 2 - dTerr.avoid + (aTerr.name === 'High Hill' ? 10 : 0);
  if (flank) hit += 15;
  if (aAura.atk) hit += 4;
  if (opts.ignoreCover) hit = 92;
  hit = Math.max(35, Math.min(98, Math.round(hit)));
  const defTotal = opts.ignoreDef ? 0 : defender.def + dTerr.def + dAura.def + (defender.guard || 0);
  const bond = bondBonus(state, attacker), combo = comboBonus(state, attacker), morale = moraleBonus(state, attacker);
  let dmg = attacker.atk + aAura.atk + (flank ? 4 : 0) + bond + combo + morale + (opts.bonusDmg || 0) - defTotal;
  dmg = Math.max(1, dmg);
  const crit = attacker.critNext ? 100 : 10 + Math.max(0, attacker.spd - defender.spd);
  return {
    hit, dmg, crit: Math.min(100, crit), critDmg: Math.ceil(dmg * 1.5),
    lethal: dmg >= defender.hp, flank, auraAtk: aAura.atk, auraDef: dAura.def,
    cover: dTerr.avoid, counter: canCounter(state, defender, attacker),
    // Open arithmetic for the preview panel: every term that made the number.
    baseAtk: attacker.atk, flankBonus: flank ? 4 : 0, bondBonus: bond, comboBonus: combo, moraleBonus: morale, bonusDmg: opts.bonusDmg || 0,
    defBase: opts.ignoreDef ? 0 : defender.def, terrainDef: opts.ignoreDef ? 0 : dTerr.def,
    guardDef: opts.ignoreDef ? 0 : (defender.guard || 0), defTotal,
    hpAfter: Math.max(0, defender.hp - dmg),
    hitBase: 86, spdDiff: attacker.spd - defender.spd,
    highBonus: aTerr.name === 'High Hill' ? 10 : 0,
  };
}
// Full forecast: the strike plus the counter-strike it invites, both priced.
export function forecast(state, attacker, defender, opts = {}) {
  const f = forecastCore(state, attacker, defender, opts);
  f.counterF = f.counter && !f.lethal ? forecastCore(state, defender, attacker) : null;
  return f;
}
export function canCounter(state, defender, attacker) {
  if (defender.hp <= 0) return false;
  const d = manhattan(defender, attacker);
  return d >= defender.rMin && d <= defender.rMax;
}

// Resolve one strike. rng is a function returning [0,1). Returns events.
export function strike(state, attacker, defender, rng, opts = {}) {
  const f = forecast(state, attacker, defender, opts);
  const events = [];
  const roll = rng() * 100;
  if (roll < f.hit) {
    const isCrit = rng() * 100 < f.crit;
    const dmg = isCrit ? f.critDmg : f.dmg;
    defender.hp = Math.max(0, defender.hp - dmg);
    events.push({ type: 'hit', attacker: attacker.id, defender: defender.id, dmg, crit: isCrit, killed: defender.hp <= 0, flank: f.flank, aura: f.auraAtk });
    if (defender.hp <= 0) {
      if (defender.side === 'hero') { shiftMorale(state, -20); state.log.push(`Morale crashes to ${state.morale} — ${defender.name} has fallen!`); }
      state.log.push(`${attacker.name} fells ${defender.name}${f.flank ? ' (FLANK!)' : ''}.`);
      if (defender.side === 'foe') { state.kills++; state.xpEarned += defender.xp; shiftMorale(state, 12); if (attacker.side==='hero') { state.combo=(state.combo||0)+1; state.bestCombo=Math.max(state.bestCombo||0,state.combo); state.log.push(`⚑ OATH COMBO x${state.combo} — heroes +${Math.min(3,state.combo)} dmg while it holds.`); } }
    } else {
      state.log.push(`${attacker.name} hits ${defender.name} for ${dmg}${isCrit ? ' CRIT' : ''}${f.auraAtk ? ' (banner aura)' : ''}.`);
    }
  } else {
    events.push({ type: 'miss', attacker: attacker.id, defender: defender.id }); if (attacker.side==='hero' && state.combo) { state.combo=0; state.log.push('Oath Combo broken by the miss.'); }
    state.log.push(`${attacker.name} misses ${defender.name} (${f.hit}% hit).`);
  }
  attacker.critNext = false;
  // Counterattack if the defender survived and can reach.
  if (defender.hp > 0 && !opts.noCounter && canCounter(state, defender, attacker)) {
    const cf = forecast(state, defender, attacker);
    if (rng() * 100 < cf.hit) {
      attacker.hp = Math.max(0, attacker.hp - cf.dmg);
      events.push({ type: 'counter', attacker: defender.id, defender: attacker.id, dmg: cf.dmg, killed: attacker.hp <= 0 });
      state.log.push(`${defender.name} counters ${attacker.name} for ${cf.dmg}.`);
    } else {
      events.push({ type: 'counter-miss', attacker: defender.id, defender: attacker.id });
      state.log.push(`${defender.name}'s counter misses.`);
    }
  }
  return events;
}

// --- Enemy AI ---------------------------------------------------------------
// Plan one foe: best reachable strike (kill > damage > hit chance), else
// advance toward the nearest hero (or the shrine on hold missions).
export function planEnemy(state, foe) {
  const reach = reachable(state, foe);
  const heroes = alive(state, 'hero');
  let best = null;
  for (const k of reach.dist.keys()) {
    const [x, y] = k.split(',').map(Number);
    const ghost = { ...foe, x, y };
    for (const hero of heroes) {
      const d = manhattan(ghost, hero);
      if (d < foe.rMin || d > foe.rMax) continue;
      const saved = { x: foe.x, y: foe.y };
      foe.x = x; foe.y = y;
      const f = forecast(state, foe, hero);
      foe.x = saved.x; foe.y = saved.y;
      const score = (f.lethal ? 1000 : 0) + f.dmg * 10 + f.hit - (f.counter ? 25 : 0);
      if (!best || score > best.score) best = { moveTo: { x, y }, target: hero, forecast: f, score };
    }
  }
  if (best) return best;
  // Advance: reachable tile minimizing distance to nearest hero / shrine.
  const shrine = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (state.map[y][x] === 'S') shrine.push({ x, y });
  const goals = state.objective === 'hold' && shrine.length && foe.id % 2 === 0 ? shrine : heroes;
  let moveTo = { x: foe.x, y: foe.y }, bestD = Infinity;
  for (const k of reach.dist.keys()) {
    const [x, y] = k.split(',').map(Number);
    const d = Math.min(...goals.map((g) => Math.abs(g.x - x) + Math.abs(g.y - y)));
    if (d < bestD) { bestD = d; moveTo = { x, y }; }
  }
  return { moveTo, target: null, forecast: null, score: 0 };
}
// Intent forecast shown during the player phase: who each foe will hit.
export function enemyIntents(state) {
  const heroes = alive(state, 'hero');
  return alive(state, 'foe').map((foe) => {
    const plan = planEnemy(state, foe);
    const nearest = heroes.slice().sort((a, b) => manhattan(foe, a) - manhattan(foe, b))[0] || null;
    return { foe, moveTo: plan.moveTo, target: plan.target, forecast: plan.forecast, nearest };
  });
}
// Every tile any foe could strike next phase (move + range): the threat map.
export function threatTiles(state) {
  const set = new Set();
  for (const foe of alive(state, 'foe')) {
    for (const k of reachable(state, foe).dist.keys()) {
      const [x, y] = k.split(',').map(Number);
      for (const t of attackTilesFrom(foe, x, y)) set.add(key(t.x, t.y));
    }
  }
  return set;
}
// Every tile a hero could strike this turn after moving (move + range ring).
export function attackRangeTiles(state, unit) {
  const set = new Set();
  const reach = unit.moved ? null : reachable(state, unit);
  const spots = reach ? [...reach.dist.keys()].map((k) => k.split(',').map(Number)) : [[unit.x, unit.y]];
  for (const [x, y] of spots) for (const t of attackTilesFrom(unit, x, y)) set.add(key(t.x, t.y));
  return [...set].map((k) => { const [x, y] = k.split(',').map(Number); return { x, y }; });
}
// DAWN SURGE: at the start of every 3rd round the banners flare — foes caught
// inside the gold aura burn for 5, heroes inside it mend 4. Position for it.
export const surgeIn = (state) => (3 - (state.round % 3)) % 3;
export function dawnSurge(state) {
  const aura = auraTiles(state);
  let burned = 0, mended = 0;
  for (const foe of alive(state, 'foe')) {
    if (!aura.has(key(foe.x, foe.y))) continue;
    foe.hp = Math.max(0, foe.hp - 5); burned++;
    if (foe.hp <= 0) { state.kills++; state.xpEarned += foe.xp; state.log.push(`Dawn Surge burns ${foe.name} down!`); }
  }
  for (const hero of alive(state, 'hero')) {
    if (auraBonus(state, hero).atk > 0 && hero.hp < hero.maxHp) {
      hero.hp = Math.min(hero.maxHp, hero.hp + 4); mended++;
    }
  }
  state.log.push(`☀ DAWN SURGE — ${burned} foe(s) in the aura burn for 5, ${mended} hero(es) mend 4.`);
  return { burned, mended };
}

// --- Turn flow ---------------------------------------------------------------
export function checkEnd(state) {
  if (state.over) return state.over;
  const heroes = alive(state, 'hero').length;
  const foes = alive(state, 'foe');
  if (heroes === 0) state.over = 'defeat';
  else if (state.mission.limit && state.round > state.mission.limit) state.over = 'defeat';
  else if (state.objective === 'boss' && !foes.some((f) => f.boss)) state.over = 'victory';
  else if (state.objective === 'rout' && foes.length === 0) state.over = 'victory';
  else if (state.objective === 'hold' && state.holdLeft <= 0) state.over = 'victory';
  else if (state.objective === 'hold' && foes.length === 0) state.over = 'victory';
  return state.over;
}
export function startPlayerRound(state) {
  state.phase = 'player';
  for (const u of alive(state)) {
    u.acted = false; u.moved = false; u.movedTiles = 0;
    if (u.cd > 0) u.cd--;
    if (u.cd2 > 0) u.cd2--;
    if (u.cd3 > 0) u.cd3--;
    if (u.guard > 0) u.guard = 0;
    if (u.slow > 0) u.slow--;
    if (u.poison > 0 && u.hp > 0) {
      u.hp = Math.max(0, u.hp - 4); u.poison--;
      state.log.push(`Poison bites ${u.name} for 4.`);
      if (u.hp <= 0 && u.side === 'foe') { state.kills++; state.xpEarned += u.xp; }
    }
  }
  // Shrine mends heroes standing on it; hold counter ticks if a hero holds it.
  let holding = false;
  for (const u of alive(state, 'hero')) {
    if (state.map[u.y][u.x] === 'S') {
      holding = true;
      if (u.hp < u.maxHp) { u.hp = Math.min(u.maxHp, u.hp + 4); state.log.push(`The shrine mends ${u.name} (+4 HP).`); }
    }
  }
  if (state.objective === 'hold' && holding && state.round > 1) {
    state.holdLeft--;
    state.log.push(`Shrine held — ${Math.max(0, state.holdLeft)} round(s) to dawn.`);
  }
  if ((state.round === 4 || state.round === 7) && !state.over && state.missionIdx >= 0) {
    const kinds = state.round === 4 ? ['stinger','husk'] : ['wraith','hexer'];
    let spawned = 0;
    kinds.forEach((kind,i)=>{ const x=11, y=i===0?1:7; if (!unitAt(state,x,y) && terrainAt(state,x,y).cost!==Infinity) { state.units.push(makeUnit('foe',kind,x,y)); spawned++; } });
    if (spawned) { state.reinforcements=(state.reinforcements||0)+spawned; state.log.push(`☾ DUSK REINFORCEMENTS — ${spawned} foe(s) enter from the east edge!`); }
  }
  if (state.round > 1 && state.round % 3 === 0) dawnSurge(state);
  else if (surgeIn(state) === 1) state.log.push('☀ Dawn Surge NEXT round — pull foes into the aura, heroes inside it.');
  checkEnd(state);
}
export function turnOrder(state) {
  return alive(state).slice().sort((a, b) => b.spd - a.spd || (a.side === b.side ? a.id - b.id : a.side === 'hero' ? -1 : 1));
}

// --- Progression -------------------------------------------------------------
// 12 relics, drafted 1-of-3 after every victory. Half are pure gains, half
// are tradeoffs — the draft is a build decision, not a victory lap.
export const UPGRADES = [
  { id: 'atk', icon: '⚔', name: 'Sharpened Dawnsteel', desc: 'Every hero +2 ATK, forever.', apply: (m) => { m.atk = (m.atk || 0) + 2; } },
  { id: 'hp', icon: '🛡', name: 'Bannercloth Padding', desc: 'Every hero +6 max HP, forever.', apply: (m) => { m.hp = (m.hp || 0) + 6; } },
  { id: 'spd', icon: '☀', name: 'First-Light Boots', desc: 'Every hero +2 SPD (hit, crit, turn order).', apply: (m) => { m.spd = (m.spd || 0) + 2; } },
  { id: 'def', icon: '⬢', name: 'Shrine-Forged Mail', desc: 'Every hero +1 DEF, forever.', apply: (m) => { m.def = (m.def || 0) + 1; } },
  { id: 'glass', icon: '◆', name: 'Glass Dawn', desc: 'TRADEOFF: +3 ATK, but -4 max HP.', apply: (m) => { m.atk = (m.atk || 0) + 3; m.hp = (m.hp || 0) - 4; } },
  { id: 'iron', icon: '⬣', name: 'Iron Procession', desc: 'TRADEOFF: +2 DEF, but -1 SPD.', apply: (m) => { m.def = (m.def || 0) + 2; m.spd = (m.spd || 0) - 1; } },
  { id: 'swift', icon: '➤', name: 'Pilgrim Sandals', desc: 'TRADEOFF: +1 MOVE, but -1 DEF.', apply: (m) => { m.move = (m.move || 0) + 1; m.def = (m.def || 0) - 1; } },
  { id: 'heart', icon: '♥', name: 'Ember Heart', desc: 'TRADEOFF: +10 max HP, but -1 ATK.', apply: (m) => { m.hp = (m.hp || 0) + 10; m.atk = (m.atk || 0) - 1; } },
  { id: 'duelist', icon: '✦', name: 'Duelist Sigil', desc: 'Every hero +1 ATK and +1 SPD.', apply: (m) => { m.atk = (m.atk || 0) + 1; m.spd = (m.spd || 0) + 1; } },
  { id: 'warden', icon: '♜', name: 'Warden Mantle', desc: 'Every hero +4 max HP and +1 DEF.', apply: (m) => { m.hp = (m.hp || 0) + 4; m.def = (m.def || 0) + 1; } },
  { id: 'zeal', icon: '☼', name: 'Zealot Censer', desc: 'TRADEOFF: +2 SPD, but -3 max HP.', apply: (m) => { m.spd = (m.spd || 0) + 2; m.hp = (m.hp || 0) - 3; } },
  { id: 'banner', icon: '⚑', name: 'Second Banner', desc: 'Every hero +1 ATK, +1 DEF, +2 max HP.', apply: (m) => { m.atk = (m.atk || 0) + 1; m.def = (m.def || 0) + 1; m.hp = (m.hp || 0) + 2; } },
];
export const RELICS = UPGRADES;
export function applyUpgrade(partyMods, upgradeId) {
  const up = UPGRADES.find((u) => u.id === upgradeId);
  if (!up) return partyMods;
  for (const kind of HERO_ORDER) { partyMods[kind] = partyMods[kind] || {}; up.apply(partyMods[kind]); }
  return partyMods;
}
export function levelForXp(xp) { return 1 + Math.floor(xp / 200); }
export function starsFor(state) {
  if (state.over !== 'victory') return 0;
  const fallen = state.units.filter((u) => u.side === 'hero' && u.hp <= 0).length;
  return 1 + (state.round <= state.mission.par ? 1 : 0) + (fallen === 0 ? 1 : 0);
}
