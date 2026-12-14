// DAWNBANNER — game flow, input, enemy phase, staged screenshot scenes.
import {
  MISSIONS, UPGRADES, HERO_ORDER, createBattle, createSkirmish, reachable, pathTo,
  attackTilesFrom, forecast, strike, planEnemy, enemyIntents, checkEnd,
  startPlayerRound, unitAt, alive, manhattan, applyUpgrade, levelForXp, starsFor,
  terrainAt, mulberry, key, threatTiles, attackRangeTiles,
} from './logic.js';
import { drawBattle, drawCampaign, drawUpgrade, tileAt, tileCX, tileCY, buttons, VW, VH } from './render.js';
import { sfx, setMuted, isMuted } from './audio.js';

const canvas = document.getElementById('game');
canvas.width = VW; canvas.height = VH;
const ctx = canvas.getContext('2d');
function fit() {
  const s = Math.min(innerWidth / VW, innerHeight / VH);
  canvas.style.width = VW * s + 'px'; canvas.style.height = VH * s + 'px';
}
addEventListener('resize', fit); fit();

const SAVE_KEY = 'dawnbanner-save-v1';
function loadSave() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY));
    if (s && s.partyMods) return s;
  } catch { /* fresh save */ }
  return { unlocked: 0, stars: {}, xp: 0, wave: 1, partyMods: {}, relics: [] };
}
const save = loadSave();
function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { /* private mode */ } }

const view = {
  screen: 'campaign', state: null, selected: null, cursor: { x: 5, y: 5 },
  moveTiles: [], attackTiles: [], rangeTiles: [], skillTiles: [], preview: null, intents: [], threat: null,
  floaters: [], particles: [], anim: new Map(), time: 0, message: '',
  save, campaignSel: Math.min(save.unlocked, 5), upgradeChoices: [], upgradeSel: 0,
  stars: 0, upgradeTitle: '', upgradeStats: '', canUndo: false, cursorTerrain: null,
  intentForSelected: '', partyLevel: levelForXp(save.xp),
};
let mode = 'idle'; // idle | skill | skill2 | skill3
let reach = null, undoSnap = null, busy = false, rng = mulberry(Date.now() % 100000);
let pendingUpgradeNext = null; // {type:'mission',idx} | {type:'skirmish',wave}

function partyMods() {
  const lvl = levelForXp(save.xp) - 1;
  const mods = {};
  for (const kind of HERO_ORDER) {
    const m = { ...(save.partyMods[kind] || {}) };
    m.atk = (m.atk || 0) + lvl; m.hp = (m.hp || 0) + lvl * 3; m.level = lvl + 1;
    mods[kind] = m;
  }
  return mods;
}

function refreshIntents() {
  const live = view.state && view.state.phase === 'player' && !view.state.over;
  view.intents = live ? enemyIntents(view.state) : [];
  view.threat = live ? threatTiles(view.state) : null;
}
function selectUnit(u) {
  view.selected = u;
  mode = 'idle'; view.skillTiles = []; view.preview = null;
  if (!u) { view.moveTiles = []; view.attackTiles = []; view.rangeTiles = []; return; }
  view.cursor = { x: u.x, y: u.y };
  view.cursorTerrain = terrainAt(view.state, u.x, u.y);
  const intent = view.intents.find((i) => i.foe.id === u.id);
  view.intentForSelected = intent && intent.forecast
    ? `⚠ Intent: strikes ${intent.target.name} for ${intent.forecast.dmg} dmg (${intent.forecast.hit}% hit) next phase.`
    : intent && intent.nearest ? `Intent: advances on ${intent.nearest.name} next phase.`
    : 'No strike in reach next phase — it will advance.';
  if (u.side === 'hero' && !u.acted && view.state.phase === 'player') {
    reach = u.moved ? null : reachable(view.state, u);
    view.moveTiles = reach
      ? [...reach.dist.keys()].map((k) => { const [x, y] = k.split(',').map(Number); return { x, y }; })
          .filter((t) => !(t.x === u.x && t.y === u.y))
      : [];
    view.attackTiles = attackTilesFrom(u, u.x, u.y)
      .filter((t) => { const o = unitAt(view.state, t.x, t.y); return o && o.side === 'foe'; });
    view.rangeTiles = attackRangeTiles(view.state, u);
  } else { view.moveTiles = []; view.attackTiles = []; view.rangeTiles = []; }
  view.canUndo = !!(undoSnap && undoSnap.unitId === u.id && !u.acted);
}
function nextHero() {
  const ready = alive(view.state, 'hero').filter((u) => !u.acted);
  selectUnit(ready[0] || alive(view.state, 'hero')[0] || null);
  if (!ready.length && !view.state.over) view.message = 'All heroes acted — END TURN (E) when ready.';
}
function burst(x, y, color, n = 14) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, sp = 0.6 + Math.random() * 1.8;
    view.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 0.8, r: 2 + Math.random() * 3, color, age: 0 });
  }
}
function floater(unit, text, color, size = 22) {
  view.floaters.push({ x: tileCX(unit.x), y: tileCY(unit.y) - 34, text, color, size, age: 0 });
}
function applyEvents(events) {
  for (const e of events) {
    const def = view.state.units.find((u) => u.id === e.defender);
    if (!def) continue;
    if (e.type === 'hit' || e.type === 'counter') {
      floater(def, `-${e.dmg}${e.crit ? ' CRIT' : ''}`, e.crit ? '#ffd94d' : '#ff6b6b', e.crit ? 28 : 23);
      burst(tileCX(def.x), tileCY(def.y), e.crit ? '#ffd94d' : '#ff8a5c');
      if (e.killed) { floater(def, 'FELLED', '#fff', 20); sfx.die(); }
      else if (e.crit) sfx.crit(); else sfx.hit();
    } else { floater(def, 'MISS', '#cfe4ff', 19); sfx.miss(); }
  }
}
function afterAction(unit) {
  unit.acted = true; undoSnap = null; view.canUndo = false;
  checkEnd(view.state);
  refreshIntents();
  if (view.state.over) { finishBattle(); return; }
  nextHero();
}

function startBattle(state, next) {
  view.state = state; view.screen = 'battle';
  pendingUpgradeNext = next; undoSnap = null; busy = false;
  rng = mulberry(state.seed + state.round * 97 + Math.floor(Math.random() * 9999));
  view.message = state.mission.sub;
  refreshIntents();
  selectUnit(alive(state, 'hero')[0]);
}
function startMission(idx) {
  sfx.turn();
  startBattle(createBattle(idx, partyMods(), { seed: 4000 + idx * 131 }),
    { type: 'mission', idx });
}
function startSkirmish(wave) {
  sfx.turn();
  startBattle(createSkirmish(wave, partyMods(), 9000 + wave * 77),
    { type: 'skirmish', wave });
}

function finishBattle() {
  const state = view.state;
  if (state.over === 'victory') {
    sfx.victory();
    view.stars = starsFor(state);
    const xpGain = state.xpEarned + 100;
    save.xp += xpGain;
    view.partyLevel = levelForXp(save.xp);
    if (pendingUpgradeNext?.type === 'mission') {
      const idx = pendingUpgradeNext.idx;
      save.stars[idx] = Math.max(save.stars[idx] || 0, view.stars);
      save.unlocked = Math.min(5, Math.max(save.unlocked, idx + 1));
      view.upgradeTitle = `${state.mission.name} cleared in ${state.round} rounds`;
    } else {
      save.wave = Math.max(save.wave || 1, (pendingUpgradeNext?.wave || 1) + 1);
      view.upgradeTitle = `Skirmish wave ${pendingUpgradeNext?.wave} survived`;
    }
    view.upgradeStats = `${state.kills} foes felled · +${xpGain} party XP · party Lv ${view.partyLevel}`;
    save.relics = save.relics || [];
    const pool = UPGRADES.filter((up) => !save.relics.includes(up.id));
    view.upgradeChoices = [];
    const r = mulberry(save.xp + state.round * 31);
    while (view.upgradeChoices.length < 3 && pool.length) {
      view.upgradeChoices.push(pool.splice(Math.floor(r() * pool.length), 1)[0]);
    }
    view.upgradeSel = 0;
    persist();
    setTimeout(() => { view.screen = 'upgrade'; }, 1100);
  } else {
    sfx.defeat();
    setTimeout(() => { view.screen = 'campaign'; }, 1400);
  }
}

async function enemyPhase() {
  const state = view.state;
  if (busy || state.phase !== 'player' || state.over) return;
  busy = true; state.phase = 'enemy';
  view.moveTiles = []; view.attackTiles = []; view.rangeTiles = []; view.skillTiles = []; view.preview = null; view.intents = []; view.threat = null;
  state.log.push('— Enemy phase —');
  sfx.turn();
  const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
  await sleep(380);
  for (const foe of alive(state, 'foe')) {
    if (state.over) break;
    if (foe.hp <= 0) continue;
    const plan = planEnemy(state, foe);
    if (plan.moveTo.x !== foe.x || plan.moveTo.y !== foe.y) {
      foe.x = plan.moveTo.x; foe.y = plan.moveTo.y; sfx.move();
      burst(tileCX(foe.x), tileCY(foe.y) + 16, '#8a7ab8', 6);
      await sleep(300);
    }
    if (plan.target && plan.target.hp > 0) {
      view.anim.set(foe.id, { x: Math.sign(plan.target.x - foe.x) * 14, y: Math.sign(plan.target.y - foe.y) * 10 });
      await sleep(150);
      applyEvents(strike(state, foe, plan.target, rng));
      view.anim.delete(foe.id);
      await sleep(430);
    }
    checkEnd(state);
  }
  if (state.over) { busy = false; finishBattle(); return; }
  state.round++;
  startPlayerRound(state);
  state.log.push(`— Round ${state.round}: your move —`);
  busy = false;
  if (state.over) { finishBattle(); return; }
  refreshIntents();
  nextHero();
  const strikers = view.intents.filter((i) => i.forecast);
  view.message = strikers.length
    ? `⚠ ${strikers.length} foe(s) will strike next phase — red tags show who and how hard.`
    : 'No foe can strike next phase. Push forward.';
}

// --- Actions -------------------------------------------------------------------
function doMove(u, t) {
  const path = pathTo(reach, t.x, t.y);
  undoSnap = { unitId: u.id, x: u.x, y: u.y };
  u.movedTiles = Math.max(0, path.length - 1);
  u.x = t.x; u.y = t.y; u.moved = true;
  sfx.move();
  burst(tileCX(u.x), tileCY(u.y) + 18, '#ffe9a8', 8);
  view.message = `${u.name} moved ${u.movedTiles} tile(s). Attack a red foe, use a skill, plant, or Wait. Undo: U.`;
  refreshIntents();
  selectUnit(u);
}
function doAttack(u, foe, opts = {}) {
  view.anim.set(u.id, { x: Math.sign(foe.x - u.x) * 14, y: Math.sign(foe.y - u.y) * 10 });
  setTimeout(() => view.anim.delete(u.id), 220);
  applyEvents(strike(view.state, u, foe, rng, opts));
  afterAction(u);
}
function doPlant(u) {
  view.state.banners = view.state.banners.filter((b) => b.owner !== u.id);
  view.state.banners.push({ x: u.x, y: u.y, owner: u.id });
  u.planted = true;
  view.state.log.push(`${u.name} plants the dawn-banner! Aura +4 ATK / +3 DEF, radius 3.`);
  floater(u, 'BANNER PLANTED +4', '#ffd94d', 20);
  burst(tileCX(u.x), tileCY(u.y) - 10, '#ffd94d', 22);
  sfx.plant();
  afterAction(u);
}
function skillInfo(u, which) {
  if (which === 'skill2') return { name: u.skill2, desc: u.skill2Desc, cd: u.cd2 };
  if (which === 'skill3') return { name: u.skill3, desc: u.skill3Desc, cd: u.cd3 };
  return { name: u.skill, desc: u.skillDesc, cd: u.cd };
}
function enterSkillMode(u, which = 'skill') {
  if (!u || u.side !== 'hero' || u.acted || busy) return;
  const info = skillInfo(u, which);
  if (!info.name || info.cd > 0) return;
  mode = which; view.preview = null;
  const state = view.state;
  const foesIn = (lo, hi) => alive(state, 'foe').filter((f) => { const d = manhattan(u, f); return d >= lo && d <= hi; }).map((f) => ({ x: f.x, y: f.y }));
  const alliesIn = (hi) => alive(state, 'hero').filter((a) => manhattan(u, a) <= hi).map((a) => ({ x: a.x, y: a.y }));
  const tilesIn = (lo, hi, freeOnly = false) => {
    const out = [];
    for (let y = 0; y < 9; y++) for (let x = 0; x < 12; x++) {
      const d = manhattan(u, { x, y });
      if (d >= lo && d <= hi && isFinite(terrainAt(state, x, y).cost) && (!freeOnly || !unitAt(state, x, y))) out.push({ x, y });
    }
    return out;
  };
  if (which === 'skill') {
    if (u.kind === 'knight') view.skillTiles = [{ x: u.x, y: u.y }];
    else if (u.kind === 'archer') view.skillTiles = foesIn(2, 4);
    else if (u.kind === 'mage') view.skillTiles = tilesIn(1, 3);
    else if (u.kind === 'cleric') view.skillTiles = alliesIn(3);
    else if (u.kind === 'rogue') view.skillTiles = tilesIn(1, 4, true);
    else if (u.kind === 'lancer') view.skillTiles = foesIn(1, 1);
  } else if (which === 'skill2') {
    if (u.kind === 'knight' || u.kind === 'cleric') view.skillTiles = [{ x: u.x, y: u.y }];
    else if (u.kind === 'archer') view.skillTiles = foesIn(2, 3);
    else if (u.kind === 'mage') view.skillTiles = [{ x: u.x, y: u.y }];
    else view.skillTiles = foesIn(1, u.kind === 'cleric' ? 2 : 1);
    if (u.kind === 'cleric') view.skillTiles = foesIn(1, 2);
    if (u.kind === 'lancer') view.skillTiles = [{ x: u.x, y: u.y }];
  } else { // skill3
    if (u.kind === 'knight' || u.kind === 'rogue') view.skillTiles = u.kind === 'knight' ? foesIn(1, 1) : [{ x: u.x, y: u.y }];
    else if (u.kind === 'archer') view.skillTiles = tilesIn(2, 4);
    else if (u.kind === 'mage' || u.kind === 'lancer') view.skillTiles = tilesIn(1, 3, true);
    else if (u.kind === 'cleric') view.skillTiles = [{ x: u.x, y: u.y }];
  }
  view.message = `✦ ${info.name}: ${info.desc} Click a violet tile (Esc cancels).`;
  sfx.select();
}
function hurtFoe(u, foe, dmg, label) {
  const state = view.state;
  foe.hp = Math.max(0, foe.hp - dmg);
  floater(foe, `-${dmg} ${label}`, '#e0aaff', 20);
  burst(tileCX(foe.x), tileCY(foe.y), '#c792ff', 14);
  if (foe.hp <= 0) { state.kills++; state.xpEarned += foe.xp; state.log.push(`${u.name}'s ${label} fells ${foe.name}.`); }
}
function doSkill(u, t, which = 'skill') {
  const state = view.state;
  const target = unitAt(state, t.x, t.y);
  const info = skillInfo(u, which);
  if (which === 'skill2') u.cd2 = u.cd2Max; else if (which === 'skill3') u.cd3 = u.cd3Max; else u.cd = u.cdMax;
  const done = () => { mode = 'idle'; view.skillTiles = []; afterAction(u); };
  const stay = (msg) => { mode = 'idle'; view.skillTiles = []; refreshIntents(); selectUnit(u); view.message = msg; };
  if (which === 'skill2') {
    if (u.kind === 'knight') {
      for (const a of alive(state, 'hero')) if (manhattan(u, a) <= 1) { a.hp = Math.min(a.maxHp, a.hp + 6); a.guard = Math.max(a.guard, 2); }
      state.log.push(`${u.name}'s Rally Cry: line heals 6, +2 DEF.`); floater(u, 'RALLY +6 HP', '#7ed957', 19); sfx.heal();
    } else if (u.kind === 'archer' && target) {
      target.slow = 2; state.log.push(`${u.name} pins ${target.name} — SLOWED, move -2.`); hurtFoe(u, target, 6, 'PINNED'); sfx.skill();
    } else if (u.kind === 'mage') {
      for (const foe of alive(state, 'foe')) if (manhattan(u, foe) === 1) { foe.slow = 2; hurtFoe(u, foe, 7, 'FROST'); }
      state.log.push(`${u.name}'s Frost Nova slows every adjacent foe.`); sfx.crit();
    } else if (u.kind === 'cleric' && target) {
      state.log.push(`${u.name} purges ${target.name} with first light.`); hurtFoe(u, target, 10, 'PURGE'); sfx.skill();
    } else if (u.kind === 'rogue' && target) {
      target.poison = 2; state.log.push(`${u.name} poisons ${target.name} — 4 damage a round.`); hurtFoe(u, target, 7, 'POISON'); sfx.skill();
    } else if (u.kind === 'lancer') {
      for (const foe of alive(state, 'foe')) if (manhattan(u, foe) === 1) hurtFoe(u, foe, 8, 'SWEEP');
      state.log.push(`${u.name} sweeps the banner through every adjacent foe.`); sfx.crit();
    } else { u.cd2 = 0; return; }
    done(); return;
  }
  if (which === 'skill3') {
    if (u.kind === 'knight' && target) {
      hurtFoe(u, target, 9, 'SLAM');
      const dx = Math.sign(target.x - u.x), dy = Math.sign(target.y - u.y);
      const nx = target.x + dx, ny = target.y + dy;
      if (target.hp > 0 && nx >= 0 && nx < 12 && ny >= 0 && ny < 9 && !unitAt(state, nx, ny) && isFinite(terrainAt(state, nx, ny).cost)) { target.x = nx; target.y = ny; }
      state.log.push(`${u.name}'s Dawn Slam shoves ${target.name} back.`); sfx.crit();
    } else if (u.kind === 'archer') {
      for (const foe of alive(state, 'foe')) if (Math.abs(foe.x - t.x) <= 1 && Math.abs(foe.y - t.y) <= 1) hurtFoe(u, foe, 6, 'RAIN');
      state.log.push(`${u.name}'s Arrow Rain falls in a 3x3.`); sfx.crit();
    } else if (u.kind === 'mage' || u.kind === 'lancer') {
      u.x = t.x; u.y = t.y; u.moved = true;
      if (u.kind === 'lancer') u.guard = Math.max(u.guard, 3);
      state.log.push(`${u.name} ${u.kind === 'mage' ? 'blinks' : 'vaults'} across the field — still to act.`);
      floater(u, info.name.toUpperCase(), '#5ee0d2', 18); sfx.skill();
      stay(`${u.name} can still strike after ${info.name}.`); return;
    } else if (u.kind === 'cleric') {
      for (const a of alive(state, 'hero')) if (manhattan(u, a) <= 1) { a.hp = Math.min(a.maxHp, a.hp + 4); a.guard = Math.max(a.guard, 3); }
      state.log.push(`${u.name}'s Sanctuary: +4 HP, +3 DEF to the line.`); floater(u, 'SANCTUARY', '#ffe9a8', 19); sfx.heal();
    } else if (u.kind === 'rogue') {
      u.guard = Math.max(u.guard, 4); u.critNext = true;
      state.log.push(`${u.name} vanishes in smoke — +4 DEF, next strike crits.`); floater(u, 'SMOKE VEIL', '#5ee0d2', 18); sfx.skill();
      stay(`${u.name} can still strike — guaranteed crit, +4 DEF.`); return;
    } else { u.cd3 = 0; return; }
    done(); return;
  }
  // signature skill (unchanged from v2)
  if (u.kind === 'knight') {
    u.guard = 4;
    for (const a of alive(state, 'hero')) if (manhattan(u, a) === 1) a.guard = 4;
    state.log.push(`${u.name}'s Shield Wall: +4 DEF to the line.`);
    floater(u, 'SHIELD WALL +4 DEF', '#9fd8ff', 19); sfx.skill();
  } else if (u.kind === 'archer' && target) {
    state.log.push(`${u.name}'s Piercing Shot ignores armor.`);
    doAttack(u, target, { ignoreDef: true, ignoreCover: true, noCounter: true }); return;
  } else if (u.kind === 'mage') {
    let hitAny = false;
    for (const foe of alive(state, 'foe')) {
      if (Math.abs(foe.x - t.x) <= 1 && Math.abs(foe.y - t.y) <= 1) { hitAny = true; hurtFoe(u, foe, 9, 'METEOR'); }
    }
    state.log.push(hitAny ? `${u.name}'s Dawn Meteor crashes down.` : `${u.name}'s Dawn Meteor scorches empty ground.`);
    sfx.crit();
  } else if (u.kind === 'cleric' && target) {
    target.hp = Math.min(target.maxHp, target.hp + 16);
    if (target.cd > 0) target.cd--;
    state.log.push(`${u.name} heals ${target.name} for 16.`);
    floater(target, '+16 HP', '#7ed957', 22); burst(tileCX(target.x), tileCY(target.y), '#ffe9a8', 16); sfx.heal();
  } else if (u.kind === 'rogue') {
    u.x = t.x; u.y = t.y; u.critNext = true; u.moved = true;
    state.log.push(`${u.name} shadowsteps — next strike always crits.`);
    floater(u, 'SHADOWSTEP', '#5ee0d2', 19); burst(tileCX(u.x), tileCY(u.y), '#5ee0d2', 16); sfx.skill();
    stay(`${u.name} can still strike — guaranteed crit.`); return;
  } else if (u.kind === 'lancer' && target) {
    const bonus = u.movedTiles * 2;
    state.log.push(`${u.name}'s Suncharge (+${bonus} from momentum).`);
    doAttack(u, target, { bonusDmg: bonus }); return;
  } else { u.cd = 0; return; }
  done();
}
function handleTile(t) {
  const state = view.state;
  if (!state || busy || state.phase !== 'player' || state.over) return;
  view.cursor = t;
  view.cursorTerrain = terrainAt(state, t.x, t.y);
  const clicked = unitAt(state, t.x, t.y);
  const u = view.selected;
  if (mode !== 'idle' && u) {
    if (view.skillTiles.some((s) => s.x === t.x && s.y === t.y)) { doSkill(u, t, mode); return; }
    mode = 'idle'; view.skillTiles = []; selectUnit(u); return;
  }
  if (u && u.side === 'hero' && !u.acted) {
    if (clicked && clicked.side === 'foe' && view.attackTiles.some((a) => a.x === t.x && a.y === t.y)) {
      doAttack(u, clicked); return;
    }
    if (!u.moved && reach && reach.dist.has(key(t.x, t.y)) && !(t.x === u.x && t.y === u.y)) {
      doMove(u, t); return;
    }
  }
  if (clicked) { selectUnit(clicked); sfx.select(); }
}
function handleButton(id) {
  if (view.screen === 'campaign') {
    if (id.startsWith('mission')) { view.campaignSel = Number(id.slice(7)); sfx.select(); }
    else if (id === 'begin') startMission(view.campaignSel);
    else if (id === 'skirmish') startSkirmish(save.wave || 1);
    return;
  }
  if (view.screen === 'upgrade') {
    if (id.startsWith('upgrade')) chooseUpgrade(Number(id.slice(7)));
    return;
  }
  const u = view.selected;
  if (id.startsWith('hero')) { const h = view.state.units.find((x) => x.id === Number(id.slice(4)) && x.hp > 0); if (h) { selectUnit(h); sfx.select(); } }
  else if (id === 'attack') view.message = u ? `${u.name}: click a foe in the red ring — forecast prices the strike and the counter.` : '';
  else if (id === 'endturn') enemyPhase();
  else if (id === 'skill') enterSkillMode(u, 'skill');
  else if (id === 'skill2') enterSkillMode(u, 'skill2');
  else if (id === 'skill3') enterSkillMode(u, 'skill3');
  else if (id === 'plant' && u && !u.acted && !u.planted) doPlant(u);
  else if (id === 'wait' && u && !u.acted) { view.state.log.push(`${u.name} holds position.`); afterAction(u); }
  else if (id === 'undo') doUndo();
}
function doUndo() {
  const u = view.selected;
  if (!undoSnap || !u || undoSnap.unitId !== u.id || u.acted) return;
  u.x = undoSnap.x; u.y = undoSnap.y; u.moved = false; u.movedTiles = 0;
  undoSnap = null; view.canUndo = false;
  view.message = `${u.name} steps back. Move again or act from here.`;
  sfx.select(); refreshIntents(); selectUnit(u);
}
function chooseUpgrade(i) {
  const up = view.upgradeChoices[i];
  if (!up) return;
  applyUpgrade(save.partyMods, up.id);
  save.relics = save.relics || [];
  if (!save.relics.includes(up.id)) save.relics.push(up.id);
  persist(); sfx.heal();
  view.screen = 'campaign';
  view.campaignSel = Math.min(save.unlocked, 5);
}

// --- Pointer + keyboard ----------------------------------------------------------
function toGame(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) * VW / r.width, y: (e.clientY - r.top) * VH / r.height };
}
canvas.addEventListener('pointermove', (e) => {
  const p = toGame(e);
  if (view.screen !== 'battle' || !view.state) return;
  const t = tileAt(p.x, p.y);
  if (!t) return;
  view.cursor = t;
  view.cursorTerrain = terrainAt(view.state, t.x, t.y);
  const hovered = unitAt(view.state, t.x, t.y);
  const u = view.selected;
  view.preview = null;
  if (u && u.side === 'hero' && !u.acted && hovered && hovered.side === 'foe'
      && view.attackTiles.some((a) => a.x === t.x && a.y === t.y)) {
    view.preview = { attacker: u, defender: hovered, f: forecast(view.state, u, hovered) };
  }
});
canvas.addEventListener('pointerdown', (e) => {
  const p = toGame(e);
  const b = buttons.find((btn) => p.x >= btn.x && p.x <= btn.x + btn.w && p.y >= btn.y && p.y <= btn.y + btn.h);
  if (b) { handleButton(b.id); return; }
  if (view.screen === 'battle') {
    const t = tileAt(p.x, p.y);
    if (t) handleTile(t);
  }
});
addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (k === 'm') { setMuted(!isMuted()); view.message = isMuted() ? 'Sound off.' : 'Sound on.'; return; }
  if (view.screen === 'campaign') {
    if (k === 'arrowleft' || k === 'a') view.campaignSel = Math.max(0, view.campaignSel - 1);
    else if (k === 'arrowright' || k === 'd') view.campaignSel = Math.min(Math.min(save.unlocked, 5), view.campaignSel + 1);
    else if (k === 'enter' || k === ' ') startMission(view.campaignSel);
    else if (k === 's') startSkirmish(save.wave || 1);
    return;
  }
  if (view.screen === 'upgrade') {
    if (['1', '2', '3'].includes(k)) chooseUpgrade(Number(k) - 1);
    else if (k === 'arrowleft') view.upgradeSel = Math.max(0, view.upgradeSel - 1);
    else if (k === 'arrowright') view.upgradeSel = Math.min(2, view.upgradeSel + 1);
    else if (k === 'enter') chooseUpgrade(view.upgradeSel);
    return;
  }
  if (!view.state || busy) return;
  const cur = { ...view.cursor };
  if (k === 'arrowleft' || k === 'a') cur.x = Math.max(0, cur.x - 1);
  else if (k === 'arrowright' || k === 'd') cur.x = Math.min(11, cur.x + 1);
  else if (k === 'arrowup' || k === 'w') cur.y = Math.max(0, cur.y - 1);
  else if (k === 'arrowdown' || k === 's') cur.y = Math.min(8, cur.y + 1);
  else if (k === 'enter' || k === ' ') { handleTile(view.cursor); return; }
  else if (k === 'tab') {
    e.preventDefault();
    const ready = alive(view.state, 'hero').filter((u) => !u.acted);
    if (ready.length) {
      const idx = ready.findIndex((u) => view.selected && u.id === view.selected.id);
      selectUnit(ready[(idx + 1) % ready.length]); sfx.select();
    }
    return;
  }
  else if (k === 'e') { enemyPhase(); return; }
  else if (k === '1') { handleButton('attack'); return; }
  else if (k === '2' || k === 'q') { enterSkillMode(view.selected, 'skill'); return; }
  else if (k === '3') { enterSkillMode(view.selected, 'skill2'); return; }
  else if (k === '4') { enterSkillMode(view.selected, 'skill3'); return; }
  else if (k === '5') { const u = view.selected; if (u && !u.acted && !u.planted) doPlant(u); return; }
  else if (k === '6') { const u = view.selected; if (u && !u.acted) { view.state.log.push(`${u.name} holds position.`); afterAction(u); } return; }
  else if (k === 'b') { const u = view.selected; if (u && !u.acted && !u.planted) doPlant(u); return; }
  else if (k === 'u') { doUndo(); return; }
  else if (k === 'escape') {
    if (mode !== 'idle') { mode = 'idle'; view.skillTiles = []; selectUnit(view.selected); }
    else { view.screen = 'campaign'; }
    return;
  } else return;
  view.cursor = cur;
  view.cursorTerrain = terrainAt(view.state, cur.x, cur.y);
  const hovered = unitAt(view.state, cur.x, cur.y);
  const u = view.selected;
  view.preview = (u && u.side === 'hero' && !u.acted && hovered && hovered.side === 'foe'
    && view.attackTiles.some((a) => a.x === cur.x && a.y === cur.y))
    ? { attacker: u, defender: hovered, f: forecast(view.state, u, hovered) } : null;
});

// --- Staged screenshot scenes: 4 real battles, 4 missions, 4 biomes ---------
// Every shot is a live battle state built through the game's own logic:
// grid, move + range rings, named turn order, forecast, intent tags.
function stageBattle({ mission, round, heroes, foes, banners = [], acted = [], guard = {}, movedTiles = {}, holdLeft, log, select, preview, message, combo = 0, morale = 50 }) {
  const state = createBattle(mission, {}, { seed: 4242 + mission });
  state.round = round;
  if (holdLeft !== undefined) state.holdLeft = holdLeft;
  for (const [kind, [x, y, hp]] of Object.entries(heroes)) {
    const u = state.units.find((v) => v.kind === kind);
    u.x = x; u.y = y; if (hp) u.hp = hp;
    if (acted.includes(kind)) u.acted = true;
    if (guard[kind]) u.guard = guard[kind];
    if (movedTiles[kind]) { u.moved = true; u.movedTiles = movedTiles[kind]; }
  }
  const foeUnits = state.units.filter((u) => u.side === 'foe');
  foes.forEach(([x, y, hp], idx) => { const u = foeUnits[idx]; u.x = x; u.y = y; if (hp) u.hp = hp; });
  for (const [x, y, ownerKind] of banners) {
    const owner = state.units.find((v) => v.kind === ownerKind);
    owner.planted = true;
    state.banners.push({ x, y, owner: owner.id });
  }
  state.combo = combo; state.bestCombo = combo; state.morale = morale;
  state.log = log;
  view.state = state; view.screen = 'battle'; view.message = message;
  refreshIntents();
  const sel = state.units.find((v) => v.kind === select);
  selectUnit(sel);
  if (preview) {
    const [atkKind, foeIdx, opts] = preview;
    const atk = state.units.find((v) => v.kind === atkKind);
    const def = foeUnits[foeIdx];
    view.cursor = { x: def.x, y: def.y };
    view.cursorTerrain = terrainAt(state, def.x, def.y);
    view.preview = { attacker: atk, defender: def, f: forecast(state, atk, def, opts || {}) };
  }
}
function stageCover() { // mission 6, night biome, boss + surge warning
  stageBattle({
    mission: 5, round: 2, combo: 2, morale: 86,
    heroes: { knight: [3, 6, 29], archer: [1, 7, 24], mage: [5, 5, 19], cleric: [2, 5, 26], rogue: [6, 7, 21], lancer: [4, 4, 27] },
    foes: [[9, 3, 58], [11, 1, 18], [6, 3, 22], [10, 7, 30], [11, 5, 18], [7, 7, 16], [7, 5, 12]],
    banners: [[4, 6, 'knight']], acted: ['knight'],
    log: ['Bram plants the dawn-banner! Aura +4 ATK / +3 DEF, radius 3.',
      'Odile spears the Pale Wraith for 14 (banner aura).',
      '⚠ Stinger will strike Kett — aura blunts it. Surge next round!',
      '⚑ COMBO x2 · bond +2 · MORALE 86 INSPIRED +2 dmg.'],
    select: 'mage', preview: ['mage', 6],
    message: 'Gold = banner aura · blue = move · red ring = range · red hatch = foe threat.',
  });
}
function stagePine() { // mission 4, pine biome, forest cover forecast
  stageBattle({
    mission: 3, round: 3,
    heroes: { knight: [3, 4, 30], archer: [5, 4, 24], mage: [2, 2, 22], cleric: [2, 6, 26], rogue: [5, 2, 21], lancer: [4, 7, 27] },
    foes: [[6, 3, 18], [9, 5, 22], [8, 3, 16], [11, 6, 18], [9, 7, 28], [10, 1, 20], [11, 4, 22]],
    banners: [[3, 4, 'knight']], acted: ['knight'],
    log: ['☀ DAWN SURGE — 2 foes in the aura burn for 5, 3 heroes mend 4.',
      'Wraiths in the pines: COVER +20 avoid, +2 DEF on forest tiles.',
      'Wren draws on the Wraith — Piercing Shot (key 2) ignores cover.',
      'Red hatch = where foes can strike next phase. Stay out or guard.'],
    select: 'archer', preview: ['archer', 0],
    message: 'Forest cover is priced into the forecast. Ability bar: 1 attack · 2 skill · 3 plant · 4 wait.',
  });
}
function stageShrine() { // mission 2, shrine hold, flank + guard
  stageBattle({
    mission: 1, round: 5, holdLeft: 2,
    heroes: { knight: [6, 2, 29], archer: [3, 4, 24], mage: [4, 6, 19], cleric: [5, 3, 26], rogue: [7, 4, 21], lancer: [9, 4, 27] },
    foes: [[9, 1, 20], [8, 3, 14], [11, 2, 18], [9, 6, 20], [8, 4, 17], [11, 5, 16]],
    banners: [[5, 3, 'cleric']], acted: ['cleric'], guard: { knight: 4 },
    log: ['Bram holds the shrine: +3 DEF, heals 4, Shield Wall +4 DEF.',
      'Shrine held — 2 round(s) to dawn. Hold objective, round 5 of 11.',
      'Kett flanks the Mauler: ally opposite = +4 dmg, +15% hit.',
      'Counter is priced in the forecast before you commit.'],
    select: 'rogue', preview: ['rogue', 4],
    message: 'Flank + aura stack. Surge next round burns foes inside the gold.',
  });
}
function stageBridge() { // mission 3, river + bridge, Suncharge momentum
  stageBattle({
    mission: 2, round: 4,
    heroes: { knight: [7, 4, 31], archer: [3, 3, 24], mage: [2, 5, 22], cleric: [3, 6, 26], rogue: [7, 6, 21], lancer: [5, 4, 27] },
    foes: [[6, 4, 18], [10, 2, 18], [9, 6, 20], [11, 4, 18], [9, 1, 16], [10, 7, 20]],
    banners: [[7, 4, 'knight']], acted: ['knight'], movedTiles: { lancer: 4 },
    log: ['One bridge over the river. Bram plants the banner beyond it.',
      'Odile Suncharges across: +2 dmg per tile moved (4 tiles = +8).',
      'Flanked Brute, inside the aura: forecast 24 dmg, HP 18 → 0 KO.',
      'Spitter hunts Wren — intent tags name every foe target.'],
    select: 'lancer', preview: ['lancer', 0, { bonusDmg: 8 }],
    message: 'Momentum + flank + aura: every term is in the forecast breakdown.',
  });
}
const shot = new URLSearchParams(location.search).get('shot');
if (shot === 'cover') stageCover();
else if (shot === 'pine') stagePine();
else if (shot === 'shrine') stageShrine();
else if (shot === 'bridge') stageBridge();
else if (shot === 'campaign') {
  save.unlocked = Math.max(save.unlocked, 3);
  save.stars = { 0: 3, 1: 2, 2: 3, ...save.stars };
  save.xp = Math.max(save.xp, 420);
  view.partyLevel = levelForXp(save.xp);
  view.campaignSel = 3; view.screen = 'campaign';
} else if (shot === 'upgrade') {
  view.screen = 'upgrade'; view.stars = 3;
  view.upgradeTitle = '3 · The Broken Bridge cleared in 6 rounds';
  view.upgradeStats = '6 foes felled · +340 party XP · party Lv 3';
  view.upgradeChoices = [UPGRADES[4], UPGRADES[6], UPGRADES[11]];
  view.upgradeSel = 0;
}

let last = performance.now();
function loop(now) {
  view.time = now;
  const dt = Math.min(50, now - last); last = now;
  for (const f of view.floaters) f.age += dt;
  for (const p of view.particles) p.age += dt;
  view.floaters = view.floaters.filter((f) => f.age < 1150);
  view.particles = view.particles.filter((p) => p.age < 720);
  if (view.screen === 'battle') drawBattle(ctx, view);
  else if (view.screen === 'upgrade') drawUpgrade(ctx, view);
  else drawCampaign(ctx, view);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

window.__dawnbanner = {
  get screen() { return view.screen; },
  get state() { return view.state; },
  get selected() { return view.selected; },
  get save() { return save; },
  startMission, startSkirmish, enemyPhase, handleTile, selectUnit,
  view,
};
document.getElementById('status').textContent =
  'Dawnbanner v4: turn-based tactics. 6 missions, 6 hero classes with 18 skills (3 each), 12 relics drafted 1-of-3 after every victory (half are tradeoffs), 7 enemy types plus Vorath the boss, endless skirmish. Every hero carries a dawn-banner whose gold aura grants allies +3 attack and +2 defense; plant a banner for +4/+3 at radius 3. Every 3rd round a Dawn Surge burns foes inside the aura for 5 and mends heroes inside it. Oath Combo (kills stack +1 damage to +3, a miss breaks it), 3 bond pairs (+2 damage within 2 tiles), dusk reinforcements entering on rounds 4 and 7, poison and slow status effects, flank bonuses, named enemy-intent tags, a red threat map, and a fully itemised forecast (base, aura, flank, cover, counter, HP before and after) on every strike.';
