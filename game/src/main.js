// DAWNBANNER — game flow, input, enemy phase, staged screenshot scenes.
import {
  MISSIONS, UPGRADES, HERO_ORDER, createBattle, createSkirmish, reachable, pathTo,
  attackTilesFrom, forecast, strike, planEnemy, enemyIntents, checkEnd,
  startPlayerRound, unitAt, alive, manhattan, applyUpgrade, levelForXp, starsFor,
  terrainAt, mulberry, key,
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
  return { unlocked: 0, stars: {}, xp: 0, wave: 1, partyMods: {} };
}
const save = loadSave();
function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { /* private mode */ } }

const view = {
  screen: 'campaign', state: null, selected: null, cursor: { x: 5, y: 5 },
  moveTiles: [], attackTiles: [], skillTiles: [], preview: null, intents: [],
  floaters: [], particles: [], anim: new Map(), time: 0, message: '',
  save, campaignSel: Math.min(save.unlocked, 5), upgradeChoices: [], upgradeSel: 0,
  stars: 0, upgradeTitle: '', upgradeStats: '', canUndo: false, cursorTerrain: null,
  intentForSelected: '', partyLevel: levelForXp(save.xp),
};
let mode = 'idle'; // idle | skill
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
  view.intents = view.state && view.state.phase === 'player' ? enemyIntents(view.state) : [];
}
function selectUnit(u) {
  view.selected = u;
  mode = 'idle'; view.skillTiles = []; view.preview = null;
  if (!u) { view.moveTiles = []; view.attackTiles = []; return; }
  view.cursor = { x: u.x, y: u.y };
  view.cursorTerrain = terrainAt(view.state, u.x, u.y);
  const intent = view.intents.find((i) => i.foe.id === u.id);
  view.intentForSelected = intent
    ? `⚠ Intent: strikes ${intent.target.name} for ${intent.forecast.dmg} dmg (${intent.forecast.hit}% hit) next phase.`
    : 'No strike in reach next phase — it will advance.';
  if (u.side === 'hero' && !u.acted && view.state.phase === 'player') {
    reach = u.moved ? null : reachable(view.state, u);
    view.moveTiles = reach
      ? [...reach.dist.keys()].map((k) => { const [x, y] = k.split(',').map(Number); return { x, y }; })
          .filter((t) => !(t.x === u.x && t.y === u.y))
      : [];
    view.attackTiles = attackTilesFrom(u, u.x, u.y)
      .filter((t) => { const o = unitAt(view.state, t.x, t.y); return o && o.side === 'foe'; });
    // also show the full red threat ring faintly via attack tiles on foes only;
    // empty red tiles would bury the blue move range.
  } else { view.moveTiles = []; view.attackTiles = []; }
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
    const pool = UPGRADES.slice();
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
  view.moveTiles = []; view.attackTiles = []; view.skillTiles = []; view.preview = null; view.intents = [];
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
  view.message = view.intents.length
    ? `⚠ ${view.intents.length} foe(s) will strike next phase — red arrows show who and how hard.`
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
function enterSkillMode(u) {
  if (!u || u.side !== 'hero' || u.acted || u.cd > 0 || busy) return;
  mode = 'skill'; view.preview = null;
  const state = view.state;
  if (u.kind === 'knight') view.skillTiles = [{ x: u.x, y: u.y }];
  else if (u.kind === 'archer') view.skillTiles = alive(state, 'foe')
    .filter((f) => { const d = manhattan(u, f); return d >= 2 && d <= 4; }).map((f) => ({ x: f.x, y: f.y }));
  else if (u.kind === 'mage') view.skillTiles = [];
  else if (u.kind === 'cleric') view.skillTiles = alive(state, 'hero')
    .filter((a) => manhattan(u, a) <= 3).map((a) => ({ x: a.x, y: a.y }));
  else if (u.kind === 'rogue') {
    view.skillTiles = [];
    for (let y = 0; y < 9; y++) for (let x = 0; x < 12; x++) {
      if (manhattan(u, { x, y }) <= 4 && !unitAt(state, x, y) && isFinite(terrainAt(state, x, y).cost)) view.skillTiles.push({ x, y });
    }
  } else if (u.kind === 'lancer') view.skillTiles = alive(state, 'foe')
    .filter((f) => manhattan(u, f) === 1).map((f) => ({ x: f.x, y: f.y }));
  if (u.kind === 'mage') {
    view.skillTiles = [];
    for (let y = 0; y < 9; y++) for (let x = 0; x < 12; x++) {
      if (manhattan(u, { x, y }) <= 3 && manhattan(u, { x, y }) >= 1) view.skillTiles.push({ x, y });
    }
  }
  view.message = `✦ ${u.skill}: ${u.skillDesc} Click a violet tile (Esc cancels).`;
  sfx.select();
}
function doSkill(u, t) {
  const state = view.state;
  const target = unitAt(state, t.x, t.y);
  u.cd = u.cdMax;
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
      if (Math.abs(foe.x - t.x) <= 1 && Math.abs(foe.y - t.y) <= 1) {
        foe.hp = Math.max(0, foe.hp - 9); hitAny = true;
        floater(foe, '-9 METEOR', '#e0aaff', 21);
        burst(tileCX(foe.x), tileCY(foe.y), '#c792ff', 18);
        if (foe.hp <= 0) { state.kills++; state.xpEarned += foe.xp; state.log.push(`Dawn Meteor fells ${foe.name}.`); }
      }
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
    mode = 'idle'; view.skillTiles = [];
    refreshIntents(); selectUnit(u);
    view.message = `${u.name} can still strike — guaranteed crit.`;
    return; // shadowstep does not end the activation
  } else if (u.kind === 'lancer' && target) {
    const bonus = u.movedTiles * 2;
    state.log.push(`${u.name}'s Suncharge (+${bonus} from momentum).`);
    doAttack(u, target, { bonusDmg: bonus }); return;
  } else { u.cd = 0; return; }
  mode = 'idle'; view.skillTiles = [];
  afterAction(u);
}

function handleTile(t) {
  const state = view.state;
  if (!state || busy || state.phase !== 'player' || state.over) return;
  view.cursor = t;
  view.cursorTerrain = terrainAt(state, t.x, t.y);
  const clicked = unitAt(state, t.x, t.y);
  const u = view.selected;
  if (mode === 'skill' && u) {
    if (view.skillTiles.some((s) => s.x === t.x && s.y === t.y)) { doSkill(u, t); return; }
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
  if (id === 'endturn') enemyPhase();
  else if (id === 'skill') enterSkillMode(u);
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
  else if (k === 'q') { enterSkillMode(view.selected); return; }
  else if (k === 'b') { const u = view.selected; if (u && !u.acted && !u.planted) doPlant(u); return; }
  else if (k === 'u') { doUndo(); return; }
  else if (k === 'escape') {
    if (mode === 'skill') { mode = 'idle'; view.skillTiles = []; selectUnit(view.selected); }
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

// --- Staged screenshot scenes (?shot=cover|campaign|boss|upgrade) ----------------
function stageCover() {
  const state = createBattle(5, {}, { seed: 4242 });
  state.round = 4;
  const byKind = (kind) => state.units.find((u) => u.kind === kind);
  const place = (kind, x, y, hp) => { const u = byKind(kind); u.x = x; u.y = y; if (hp) u.hp = hp; return u; };
  place('knight', 3, 6, 29); place('archer', 2, 7, 24); place('mage', 5, 5, 19);
  place('cleric', 3, 7, 26); place('rogue', 6, 7, 21); place('lancer', 4, 4, 27);
  place('vorath', 10, 3, 58); place('mauler', 7, 5, 12); place('wraith', 9, 5, 22);
  place('hexer', 11, 1, 18); place('brute', 9, 7, 30); place('stinger', 7, 7, 16);
  place('spitter', 11, 6, 18);
  state.map = state.map.map((row, y) => row.slice(0, 8) + (y === 5 ? '=' : '~') + row.slice(9));
  const knight = byKind('knight');
  knight.planted = true; knight.acted = true;
  state.banners.push({ x: 4, y: 6, owner: knight.id });
  state.log = [
    'Bram plants the dawn-banner! Aura +4 ATK / +3 DEF, radius 3.',
    'Odile spears the Pale Wraith for 14 (banner aura).',
    '⚠ Stinger threatens Kett — banner aura blunts it to 4 dmg.',
    'Solenne lines up Dawn Meteor — the Mauler is in range.',
  ];
  view.state = state; view.screen = 'battle';
  view.message = 'Gold = banner aura · blue = move · red = attack · red arrow = enemy intent.';
  refreshIntents();
  view.intents = view.intents.filter((i) => i.foe.kind === 'stinger' || i.foe.kind === 'mauler');
  const mage = byKind('mage'), mauler = byKind('mauler');
  selectUnit(mage);
  view.cursor = { x: mauler.x, y: mauler.y };
  view.cursorTerrain = terrainAt(state, mauler.x, mauler.y);
  view.preview = { attacker: mage, defender: mauler, f: forecast(state, mage, mauler) };
}
function stageBoss() {
  stageCover();
  const state = view.state;
  state.round = 7;
  const byKind = (kind) => state.units.find((u) => u.kind === kind);
  byKind('vorath').hp = 34; byKind('mauler').hp = 0; byKind('stinger').hp = 0;
  byKind('knight').x = 6; byKind('knight').y = 4; byKind('knight').acted = false;
  byKind('lancer').x = 7; byKind('lancer').y = 3;
  byKind('rogue').x = 7; byKind('rogue').y = 6;
  byKind('brute').x = 7; byKind('brute').y = 4; byKind('brute').hp = 18;
  state.log = [
    'VORATH roars — the shrine light gutters.',
    'Mira heals Bram for 16. Hold the line!',
    '⚠ Red arrows forecast every foe strike — move or guard.',
    'Flank the boss: opposite-side ally = +4 dmg, +15% hit.',
  ];
  refreshIntents();
  view.intents = view.intents.slice(0, 2);
  const knight2 = byKind('knight'), brute2 = byKind('brute');
  selectUnit(knight2);
  view.cursor = { x: brute2.x, y: brute2.y };
  view.cursorTerrain = terrainAt(state, brute2.x, brute2.y);
  view.preview = { attacker: knight2, defender: brute2, f: forecast(state, knight2, brute2) };
  view.message = 'Boss fight: flank VORATH inside the banner aura, watch the intent arrows.';
}
const shot = new URLSearchParams(location.search).get('shot');
if (shot === 'cover') stageCover();
else if (shot === 'boss') stageBoss();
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
  view.upgradeChoices = [UPGRADES[0], UPGRADES[1], UPGRADES[2]];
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
  'Dawnbanner: turn-based tactics. Six heroes carry dawn-banners whose gold aura grants allies +3 attack and +2 defense; plant a banner for a wider, stronger aura. Move on the blue tiles, strike red foes with an honest damage preview, flank for bonus damage, read red enemy-intent arrows, hold the shrine, and defeat Vorath across 6 campaign missions or endless skirmish waves.';
