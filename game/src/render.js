// DAWNBANNER rendering — canvas 1280x720, all art drawn in code.
// Layout: dark frame, bright teal-green grid left (~59%), dense panel right,
// turn-order strip on top, banner-aura strip along the bottom.
import { W, H, TERRAIN, terrainAt, auraTiles, auraBonus, turnOrder, alive, key, MISSIONS, CLASSES, HERO_ORDER, surgeIn } from './logic.js';

export const VW = 1280, VH = 720;
export const GX = 14, GY = 66, TILE = 62;
export const PX = 772, PW = 494;
export const tileCX = (x) => GX + x * TILE + TILE / 2;
export const tileCY = (y) => GY + y * TILE + TILE / 2;
export function tileAt(px, py) {
  const x = Math.floor((px - GX) / TILE), y = Math.floor((py - GY) / TILE);
  return x >= 0 && y >= 0 && x < W && y < H ? { x, y } : null;
}
export let buttons = [];
function btn(id, x, y, w, h) { buttons.push({ id, x, y, w, h }); }

const INK = '#f4ead2', DIM = '#b8ab8d', GOLD = '#f2c14e', PANEL = '#16203a', PANEL2 = '#1d2a4a', LINE = '#3a4a75';
function rr(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
function txt(c, s, x, y, size = 14, color = INK, align = 'left', weight = 700) {
  c.font = `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;
  c.textAlign = align; c.textBaseline = 'middle'; c.fillStyle = color;
  c.fillText(s, x, y);
}
function hash(x, y, i) { let n = (x * 374761393 + y * 668265263 + i * 2246822519) >>> 0; n = (n ^ (n >> 13)) >>> 0; return ((n * 1274126177) >>> 0) / 4294967296; }
function pill(c, s, x, y, bg, fg = '#fff', size = 11) {
  c.font = `800 ${size}px "Segoe UI", system-ui, sans-serif`;
  const w = c.measureText(s).width + 12;
  c.fillStyle = bg; rr(c, x - w / 2, y - 9, w, 18, 9); c.fill();
  txt(c, s, x, y + 0.5, size, fg, 'center', 800);
  return w;
}

// Biome palettes: every mission reads as a different place at a glance.
const THEMES = {
  ember:  { a: '#d9a84e', b: '#c89438', bot: '#8a5f22', forest: ['#7a7a2e', '#66662a'], hill: '#e8c268', accent: '#ff8a3c' },
  shrine: { a: '#58b878', b: '#46a668', bot: '#256b44', forest: ['#1e7a4a', '#16603a'], hill: '#8fd86a', accent: '#ffd94d' },
  bridge: { a: '#b87a4a', b: '#a86a3e', bot: '#6e4426', forest: ['#8a4a2a', '#743c22'], hill: '#d8a05c', accent: '#ffb03c' },
  pine:   { a: '#1e7a52', b: '#176845', bot: '#0c4530', forest: ['#0c4a34', '#083a2a'], hill: '#3a9a66', accent: '#9fe8c0' },
  ruins:  { a: '#d8b878', b: '#c8a862', bot: '#8a7444', forest: ['#7a9448', '#68843c'], hill: '#e8d098', accent: '#fff0c0' },
  night:  { a: '#4a3a72', b: '#3e3162', bot: '#241a42', forest: ['#1e4a52', '#163a42'], hill: '#6a5a96', accent: '#ff5c7a' },
};
const SHORT = { husk: 'Husk', stinger: 'Stinger', brute: 'Brute', hexer: 'Hexer', wraith: 'Wraith', mauler: 'Mauler', spitter: 'Spitter', vorath: 'VORATH' };
export const shortName = (u) => u.side === 'hero' ? u.name : (SHORT[u.kind] || u.name);

// --- Terrain tiles: layered texture, never flat ------------------------------
function drawTile(c, state, x, y, t) {
  const px = GX + x * TILE, py = GY + y * TILE;
  const kind = state.map[y][x];
  const alt = (x + y) % 2 === 0;
  let top, bot;
  if (kind === '~') { top = '#2e9ec4'; bot = '#1b6f96'; }
  else if (kind === '=') { top = '#9a7b52'; bot = '#77592f'; }
  else if (kind === 'S') { top = '#f7e3a1'; bot = '#e3b95e'; }
  else if (kind === 'r') { top = '#b8a888'; bot = '#96876a'; }
  else if (kind === '#') { top = '#6b7280'; bot = '#454b57'; }
  else {
    const th = THEMES[state.mission.theme] || THEMES.shrine;
    if (kind === 'h') { top = th.hill; bot = th.bot; }
    else if (kind === 'f') { top = alt ? th.forest[0] : th.forest[1]; bot = th.bot; }
    else { top = alt ? th.a : th.b; bot = th.bot; }
  }
  const g = c.createLinearGradient(px, py, px, py + TILE);
  g.addColorStop(0, top); g.addColorStop(1, bot);
  c.fillStyle = bot; c.fillRect(px, py, TILE, TILE);
  // bevelled slab: lit top face, dark south lip — tiles read as raised ground
  c.fillStyle = g; rr(c, px + 1.5, py + 1.5, TILE - 3, TILE - 7, 7); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.20)'; rr(c, px + 3, py + 2.5, TILE - 6, 9, 5); c.fill();
  c.fillStyle = 'rgba(0,0,0,0.28)'; c.fillRect(px + 3, py + TILE - 6, TILE - 6, 4);
  c.strokeStyle = 'rgba(0,0,0,0.35)'; c.lineWidth = 1.4;
  rr(c, px + 1.5, py + 1.5, TILE - 3, TILE - 7, 7); c.stroke();
  // speckles + grass blades (deterministic per tile)
  for (let i = 0; i < 15; i++) {
    const sx = px + 4 + hash(x, y, i) * (TILE - 8), sy = py + 4 + hash(x, y, i + 40) * (TILE - 8);
    if (kind === '~') {
      c.strokeStyle = i % 3 ? 'rgba(190,240,255,0.75)' : 'rgba(255,255,255,0.95)'; c.lineWidth = 2.2; c.beginPath();
      c.arc(sx, sy + Math.sin(t / 500 + i * 1.3 + x) * 2, 7, Math.PI * 0.12, Math.PI * 0.88); c.stroke();
      if (i % 5 === 0) { c.fillStyle = 'rgba(255,255,255,0.8)'; c.beginPath(); c.arc(sx + 8, sy - 3 + Math.sin(t / 400 + i) * 1.6, 1.8, 0, 7); c.fill(); }
    } else if (kind === '=' || kind === 'r' || kind === 'S' || kind === '#') {
      c.fillStyle = 'rgba(0,0,0,0.13)'; c.beginPath(); c.ellipse(sx, sy, 4, 2.4, 0, 0, 7); c.fill();
    } else {
      c.strokeStyle = i % 3 ? 'rgba(10,60,35,0.65)' : 'rgba(235,255,200,0.7)'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(sx, sy); c.lineTo(sx - 3, sy - 9); c.moveTo(sx + 3, sy); c.lineTo(sx + 6, sy - 10); c.moveTo(sx + 1, sy); c.lineTo(sx + 1, sy - 8); c.stroke();
      if (i === 2 && hash(x, y, 99) > 0.55) { c.fillStyle = hash(x, y, 7) > 0.5 ? '#fff3b0' : '#ffb3d9'; c.beginPath(); c.arc(sx, sy - 5, 3, 0, 7); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(sx, sy - 5, 1.3, 0, 7); c.fill(); }
      if (i === 5 && hash(x, y, 55) > 0.6) { c.fillStyle = 'rgba(90,90,100,0.8)'; c.beginPath(); c.ellipse(sx, sy, 5, 3.4, 0.4, 0, 7); c.fill(); c.fillStyle = 'rgba(255,255,255,0.35)'; c.beginPath(); c.ellipse(sx - 1.5, sy - 1.2, 2.4, 1.4, 0.4, 0, 7); c.fill(); }
    }
  }
  if (kind === 'h') {
    c.strokeStyle = 'rgba(70,120,50,0.65)'; c.lineWidth = 3;
    for (const r of [10, 18, 26]) { c.beginPath(); c.arc(px + TILE / 2, py + TILE * 0.72, r, Math.PI * 1.08, Math.PI * 1.92); c.stroke(); }
    c.fillStyle = 'rgba(255,255,255,0.75)'; c.beginPath();
    c.moveTo(px + 24, py + 14); c.lineTo(px + 31, py + 6); c.lineTo(px + 38, py + 14); c.lineTo(px + 33, py + 17); c.lineTo(px + 28, py + 15); c.closePath(); c.fill();
  }
  if (kind === 'f') {
    for (const [ox, oy, s] of [[15, 22, 1.05], [44, 15, 1.3], [31, 40, 1.15]]) {
      const tx = px + ox, ty = py + oy;
      c.fillStyle = 'rgba(0,0,0,0.3)'; c.beginPath(); c.ellipse(tx + 3, ty + 16 * s, 13 * s, 4 * s, 0, 0, 7); c.fill();
      c.fillStyle = '#4a2f18'; c.fillRect(tx - 3, ty + 8 * s, 6, 11 * s);
      for (let layer = 0; layer < 3; layer++) {
        c.fillStyle = ['#1e6b3e', '#27854e', '#34a35f'][layer];
        const wdt = (24 - layer * 6) * s, yy = ty + 12 * s - layer * 10 * s;
        c.beginPath(); c.moveTo(tx - wdt / 2, yy); c.lineTo(tx + wdt / 2, yy); c.lineTo(tx, yy - 16 * s); c.closePath(); c.fill();
      }
      c.fillStyle = 'rgba(255,240,170,0.85)'; c.beginPath(); c.arc(tx, ty - 20 * s, 2, 0, 7); c.fill();
    }
  }
  if (kind === '=') {
    c.strokeStyle = 'rgba(60,40,18,0.8)'; c.lineWidth = 2.4;
    for (let i = 1; i < 4; i++) { c.beginPath(); c.moveTo(px + i * TILE / 4, py + 3); c.lineTo(px + i * TILE / 4, py + TILE - 3); c.stroke(); }
    c.fillStyle = '#6e4f2a'; c.fillRect(px, py + 2, TILE, 6); c.fillRect(px, py + TILE - 8, TILE, 6);
    c.fillStyle = '#c9a86a'; for (const ox of [8, 30, 52]) { c.beginPath(); c.arc(px + ox, py + 5, 2.2, 0, 7); c.arc(px + ox, py + TILE - 5, 2.2, 0, 7); c.fill(); }
  }
  if (kind === 'S') {
    const cx = px + TILE / 2, cy = py + TILE / 2;
    const glow = c.createRadialGradient(cx, cy, 2, cx, cy, 34);
    glow.addColorStop(0, 'rgba(255,250,200,0.95)'); glow.addColorStop(1, 'rgba(255,200,60,0)');
    c.fillStyle = glow; c.fillRect(px, py, TILE, TILE);
    c.strokeStyle = '#b8860b'; c.lineWidth = 2.5; c.beginPath(); c.arc(cx, cy, 19, 0, 7); c.stroke();
    c.beginPath(); c.arc(cx, cy, 13, 0, 7); c.stroke();
    // sun disc + rays
    c.fillStyle = '#ffdf6b'; c.beginPath(); c.arc(cx, cy, 8, 0, 7); c.fill();
    c.strokeStyle = '#e8a81c'; c.lineWidth = 2.6;
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4 + t / 2400;
      c.beginPath(); c.moveTo(cx + Math.cos(a) * 10, cy + Math.sin(a) * 10);
      c.lineTo(cx + Math.cos(a) * 16, cy + Math.sin(a) * 16); c.stroke();
    }
    for (const ox of [7, TILE - 7]) { c.fillStyle = '#e8dcc0'; c.fillRect(px + ox - 3, py + 8, 6, TILE - 16); c.fillStyle = GOLD; c.fillRect(px + ox - 4, py + 5, 8, 6); }
  }
  if (kind === '#') {
    c.fillStyle = '#596270'; rr(c, px + 6, py + 12, TILE - 12, TILE - 16, 4); c.fill();
    c.strokeStyle = 'rgba(0,0,0,0.4)'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(px + 8, py + 30); c.lineTo(px + TILE - 8, py + 30);
    c.moveTo(px + 30, py + 12); c.lineTo(px + 30, py + 30); c.moveTo(px + 18, py + 30); c.lineTo(px + 18, py + TILE - 6); c.stroke();
    c.fillStyle = '#7d8798'; c.fillRect(px + 6, py + 12, TILE - 12, 6);
  }
  if (state.mission.theme === 'night' && hash(x, y, 31) > 0.82) { // ember cracks in the dusk
    c.strokeStyle = 'rgba(255,110,60,0.8)'; c.lineWidth = 1.8; c.beginPath();
    c.moveTo(px + 10, py + 46); c.lineTo(px + 24, py + 38); c.lineTo(px + 36, py + 44); c.stroke();
  }
  // Terrain label: the rule is written on the tile it applies to.
  const LABEL = { f: 'COVER +20', h: 'HIGH +10', S: 'SHRINE +3', '~': 'RIVER ✕', '=': 'BRIDGE', '#': 'WALL ✕', r: 'ROAD' };
  if (LABEL[kind]) {
    c.font = '800 8.5px "Segoe UI", system-ui, sans-serif';
    const w = c.measureText(LABEL[kind]).width + 8;
    c.fillStyle = 'rgba(8,14,24,0.62)'; rr(c, px + 3, py + TILE - 15, w, 12, 4); c.fill();
    txt(c, LABEL[kind], px + 3 + w / 2, py + TILE - 8.5, 8.5, '#ffeec2', 'center', 800);
  }
}

// --- Units: big, detailed, labelled ------------------------------------------
const SILHOUETTE = { // width / height multipliers: no two classes share an outline
  knight: [1.28, 1.02], brute: [1.34, 1.06], vorath: [1.3, 1.12], mauler: [1.22, 0.98],
  rogue: [0.8, 0.94], stinger: [0.78, 0.96], wraith: [0.86, 1.14], mage: [0.92, 1.16],
  hexer: [0.9, 1.14], cleric: [0.98, 1.1], archer: [0.88, 1.04], lancer: [0.96, 1.08], husk: [1.05, 0.9], spitter: [1.08, 0.96],
};
export function drawUnit(c, u, cx, cy, s = 1, t = 0, opts = {}) {
  const bob = opts.still ? 0 : Math.sin(t / 420 + u.id * 1.7) * 1.6 * s;
  cy += bob;
  const [sw, sh] = SILHOUETTE[u.kind] || [1, 1];
  c.save(); c.translate(cx, cy + 24 * s); c.scale(sw, sh); c.translate(-cx, -(cy + 24 * s));
  const hero = u.side === 'hero';
  // shadow
  c.fillStyle = 'rgba(0,0,0,0.32)'; c.beginPath();
  c.ellipse(cx, cy + 24 * s, 19 * s, 6 * s, 0, 0, 7); c.fill();
  // hero banner on the back — the signature silhouette
  if (hero) {
    const bx = cx - 17 * s;
    c.strokeStyle = '#6e4f2a'; c.lineWidth = 3.4 * s;
    c.beginPath(); c.moveTo(bx, cy + 20 * s); c.lineTo(bx, cy - 44 * s); c.stroke();
    const wave = Math.sin(t / 300 + u.id) * 3 * s;
    c.fillStyle = u.planted ? '#8a7a4a' : GOLD;
    c.beginPath();
    c.moveTo(bx, cy - 44 * s);
    c.quadraticCurveTo(bx + 14 * s, cy - 42 * s + wave, bx + 24 * s, cy - 36 * s + wave);
    c.quadraticCurveTo(bx + 13 * s, cy - 31 * s, bx, cy - 27 * s);
    c.closePath(); c.fill();
    c.fillStyle = '#fff7d6'; c.beginPath(); c.arc(bx + 8 * s, cy - 36 * s + wave * 0.4, 3.6 * s, 0, 7); c.fill();
    c.fillStyle = '#ffdf6b'; c.beginPath(); c.arc(bx, cy - 46 * s, 3.4 * s, 0, 7); c.fill();
  }
  if (u.boss) { // vast bat wings: the boss owns his 2x2 of board
    for (const dir of [-1, 1]) {
      const wg = c.createLinearGradient(cx, cy - 34 * s, cx + dir * 46 * s, cy + 22 * s);
      wg.addColorStop(0, '#4a1638'); wg.addColorStop(1, '#1c0a26');
      c.fillStyle = wg;
      c.beginPath(); c.moveTo(cx + dir * 6 * s, cy - 14 * s);
      c.quadraticCurveTo(cx + dir * 34 * s, cy - 44 * s, cx + dir * 48 * s, cy - 30 * s);
      c.quadraticCurveTo(cx + dir * 40 * s, cy - 14 * s, cx + dir * 46 * s, cy + 4 * s);
      c.quadraticCurveTo(cx + dir * 34 * s, cy - 2 * s, cx + dir * 36 * s, cy + 18 * s);
      c.quadraticCurveTo(cx + dir * 22 * s, cy + 8 * s, cx + dir * 12 * s, cy + 20 * s);
      c.closePath(); c.fill();
      c.strokeStyle = '#ff5c7a'; c.lineWidth = 1.8 * s; c.stroke();
      c.strokeStyle = 'rgba(255,120,150,0.55)'; c.lineWidth = 1.4 * s;
      c.beginPath(); c.moveTo(cx + dir * 8 * s, cy - 12 * s); c.lineTo(cx + dir * 46 * s, cy - 29 * s);
      c.moveTo(cx + dir * 8 * s, cy - 10 * s); c.lineTo(cx + dir * 44 * s, cy + 3 * s); c.stroke();
    }
    // ember crown
    c.fillStyle = '#ff8a3c';
    for (let i = -2; i <= 2; i++) {
      const fx = cx + i * 6 * s, fh = (15 - Math.abs(i) * 3 + Math.sin(t / 180 + i) * 2.4) * s;
      c.beginPath(); c.moveTo(fx - 3.4 * s, cy - 36 * s); c.quadraticCurveTo(fx, cy - 36 * s - fh, fx + 3.4 * s, cy - 36 * s); c.closePath(); c.fill();
    }
  }
  if (u.kind === 'wraith') { // tattered ghost tail instead of legs
    c.fillStyle = 'rgba(168,216,232,0.5)';
    c.beginPath(); c.moveTo(cx - 14 * s, cy + 14 * s);
    for (let i = 0; i <= 4; i++) c.lineTo(cx - 14 * s + i * 7 * s, cy + (i % 2 ? 30 : 22) * s);
    c.lineTo(cx + 14 * s, cy + 14 * s); c.closePath(); c.fill();
  }
  if (u.kind === 'mauler' || u.kind === 'husk') { // thorn spikes / hunched spines
    c.strokeStyle = u.kind === 'mauler' ? '#3a6b22' : '#5a4a8a'; c.lineWidth = 3.4 * s; c.lineCap = 'round';
    for (const dir of [-1, 1]) for (let i = 0; i < 3; i++) {
      c.beginPath(); c.moveTo(cx + dir * 12 * s, cy + (2 - i * 9) * s);
      c.lineTo(cx + dir * (22 + i * 2) * s, cy + (-4 - i * 9) * s); c.stroke();
    }
  }
  if (u.kind === 'spitter') { // glowing venom sac
    const vg = c.createRadialGradient(cx - 15 * s, cy + 6 * s, 1, cx - 15 * s, cy + 6 * s, 11 * s);
    vg.addColorStop(0, '#f4ffb0'); vg.addColorStop(1, 'rgba(160,200,40,0)');
    c.fillStyle = vg; c.beginPath(); c.arc(cx - 15 * s, cy + 6 * s, 11 * s, 0, 7); c.fill();
  }
  if (u.kind === 'archer') { // quiver on the back
    c.fillStyle = '#6e4f2a'; c.save(); c.translate(cx - 14 * s, cy - 2 * s); c.rotate(0.5);
    c.fillRect(-4 * s, -12 * s, 8 * s, 22 * s); c.restore();
    c.strokeStyle = '#e8eef8'; c.lineWidth = 1.8 * s;
    for (const ox of [-17, -13]) { c.beginPath(); c.moveTo(cx + ox * s, cy - 12 * s); c.lineTo(cx + (ox - 3) * s, cy - 24 * s); c.stroke(); }
  }
  // cloak / body
  const body = c.createLinearGradient(cx, cy - 14 * s, cx, cy + 24 * s);
  body.addColorStop(0, u.color); body.addColorStop(1, u.cloak);
  c.fillStyle = body;
  c.beginPath();
  c.moveTo(cx - 15 * s, cy + 23 * s);
  c.quadraticCurveTo(cx - 17 * s, cy - 8 * s, cx - 8 * s, cy - 15 * s);
  c.lineTo(cx + 8 * s, cy - 15 * s);
  c.quadraticCurveTo(cx + 17 * s, cy - 8 * s, cx + 15 * s, cy + 23 * s);
  c.quadraticCurveTo(cx, cy + 27 * s, cx - 15 * s, cy + 23 * s);
  c.closePath(); c.fill();
  c.strokeStyle = 'rgba(8,6,18,0.85)'; c.lineWidth = 3 * s; c.stroke();
  c.strokeStyle = 'rgba(255,255,255,0.4)'; c.lineWidth = 1.6 * s;
  c.beginPath(); c.moveTo(cx - 13 * s, cy + 18 * s); c.quadraticCurveTo(cx - 15 * s, cy - 8 * s, cx - 7 * s, cy - 14 * s); c.stroke();
  // belt + chest emblem
  c.fillStyle = hero ? GOLD : '#1c1026'; c.fillRect(cx - 12 * s, cy + 6 * s, 24 * s, 4.4 * s);
  c.fillStyle = hero ? '#fff7d6' : '#ff4d6d';
  c.beginPath(); c.arc(cx, cy - 4 * s, 4.4 * s, 0, 7); c.fill();
  // head
  c.fillStyle = hero ? '#f2c49b' : '#cdb8d8';
  c.beginPath(); c.arc(cx, cy - 24 * s, 10.5 * s, 0, 7); c.fill();
  c.strokeStyle = 'rgba(0,0,0,0.3)'; c.lineWidth = 1.2 * s; c.stroke();
  // eyes
  c.fillStyle = hero ? '#26221c' : '#ff3355';
  c.beginPath(); c.arc(cx - 3.6 * s, cy - 24 * s, 1.5 * s, 0, 7); c.arc(cx + 3.6 * s, cy - 24 * s, 1.5 * s, 0, 7); c.fill();
  // headgear / horns by kind
  c.fillStyle = u.cloak;
  if (u.kind === 'knight' || u.kind === 'brute') {
    c.beginPath(); c.arc(cx, cy - 27 * s, 11 * s, Math.PI, 0); c.fill();
    c.fillStyle = hero ? GOLD : '#888'; c.fillRect(cx - 2 * s, cy - 42 * s, 4 * s, 9 * s);
    c.fillStyle = '#d8dee8'; c.fillRect(cx - 11 * s, cy - 28 * s, 22 * s, 3.4 * s);
  } else if (u.kind === 'mage' || u.kind === 'hexer') {
    c.beginPath(); c.moveTo(cx - 13 * s, cy - 29 * s); c.lineTo(cx + 13 * s, cy - 29 * s); c.lineTo(cx + 3 * s, cy - 50 * s); c.closePath(); c.fill();
    c.fillStyle = GOLD; c.beginPath(); c.arc(cx + 3 * s, cy - 50 * s, 3 * s, 0, 7); c.fill();
  } else if (u.kind === 'cleric') {
    c.strokeStyle = GOLD; c.lineWidth = 2.6 * s;
    c.beginPath(); c.ellipse(cx, cy - 38 * s, 9 * s, 3.4 * s, 0, 0, 7); c.stroke();
    c.fillStyle = '#fff3d6'; c.beginPath(); c.arc(cx, cy - 29 * s, 11 * s, Math.PI * 1.05, Math.PI * 1.95); c.fill();
  } else if (u.kind === 'archer' || u.kind === 'rogue' || u.kind === 'stinger' || u.kind === 'wraith') {
    c.beginPath(); c.arc(cx, cy - 25 * s, 12 * s, Math.PI * 0.95, Math.PI * 2.05);
    c.quadraticCurveTo(cx + 13 * s, cy - 12 * s, cx + 8 * s, cy - 13 * s);
    c.lineTo(cx - 8 * s, cy - 13 * s); c.quadraticCurveTo(cx - 13 * s, cy - 12 * s, cx - 12 * s, cy - 25 * s);
    c.closePath(); c.fill();
  } else if (u.kind === 'lancer' || u.kind === 'mauler') {
    c.fillStyle = hero ? '#ff9d5c' : '#4a6b2a';
    for (let i = -2; i <= 2; i++) { c.beginPath(); c.moveTo(cx + i * 5 * s - 2.4 * s, cy - 31 * s); c.lineTo(cx + i * 5 * s, cy - 44 * s); c.lineTo(cx + i * 5 * s + 2.4 * s, cy - 31 * s); c.closePath(); c.fill(); }
  }
  if (!hero) { // horns
    c.strokeStyle = '#e8dcc8'; c.lineWidth = 3 * s; c.lineCap = 'round';
    for (const dir of [-1, 1]) {
      c.beginPath(); c.moveTo(cx + dir * 8 * s, cy - 32 * s);
      c.quadraticCurveTo(cx + dir * 16 * s, cy - 40 * s, cx + dir * (u.boss ? 20 : 15) * s, cy - (u.boss ? 52 : 42) * s); c.stroke();
    }
  }
  // weapon (right hand)
  const wx = cx + 16 * s, wy = cy + 2 * s;
  c.lineCap = 'round';
  if (u.kind === 'archer' || u.kind === 'spitter') {
    c.strokeStyle = '#7a4a22'; c.lineWidth = 3 * s;
    c.beginPath(); c.arc(wx, wy - 8 * s, 15 * s, -1.25, 1.25); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,0.85)'; c.lineWidth = 1.2 * s;
    c.beginPath(); c.moveTo(wx + Math.cos(-1.25) * 15 * s, wy - 8 * s + Math.sin(-1.25) * 15 * s);
    c.lineTo(wx + Math.cos(1.25) * 15 * s, wy - 8 * s + Math.sin(1.25) * 15 * s); c.stroke();
    c.strokeStyle = '#d8dee8'; c.lineWidth = 2 * s;
    c.beginPath(); c.moveTo(wx - 8 * s, wy - 8 * s); c.lineTo(wx + 14 * s, wy - 8 * s); c.stroke();
  } else if (u.kind === 'mage' || u.kind === 'hexer' || u.kind === 'cleric') {
    c.strokeStyle = '#6e4f2a'; c.lineWidth = 3.2 * s;
    c.beginPath(); c.moveTo(wx, wy + 18 * s); c.lineTo(wx + 4 * s, wy - 26 * s); c.stroke();
    const glow = c.createRadialGradient(wx + 4 * s, wy - 30 * s, 1, wx + 4 * s, wy - 30 * s, 13 * s);
    glow.addColorStop(0, '#fffbe8'); glow.addColorStop(0.4, u.color); glow.addColorStop(1, 'rgba(255,220,100,0)');
    c.fillStyle = glow; c.beginPath(); c.arc(wx + 4 * s, wy - 30 * s, 13 * s, 0, 7); c.fill();
    c.fillStyle = '#fffbe8'; c.beginPath(); c.arc(wx + 4 * s, wy - 30 * s, 4.4 * s, 0, 7); c.fill();
  } else if (u.kind === 'lancer') {
    c.strokeStyle = '#8a6a3a'; c.lineWidth = 3.4 * s;
    c.beginPath(); c.moveTo(wx - 6 * s, wy + 20 * s); c.lineTo(wx + 12 * s, wy - 34 * s); c.stroke();
    c.fillStyle = '#e8eef8'; c.beginPath();
    c.moveTo(wx + 12 * s, wy - 44 * s); c.lineTo(wx + 17 * s, wy - 30 * s); c.lineTo(wx + 8 * s, wy - 31 * s); c.closePath(); c.fill();
    c.fillStyle = '#ff9d5c'; c.beginPath(); c.moveTo(wx + 11 * s, wy - 32 * s); c.lineTo(wx + 22 * s, wy - 26 * s); c.lineTo(wx + 10 * s, wy - 22 * s); c.closePath(); c.fill();
  } else if (u.kind === 'rogue' || u.kind === 'stinger' || u.kind === 'wraith') {
    c.strokeStyle = '#e8eef8'; c.lineWidth = 3 * s;
    c.beginPath(); c.moveTo(wx, wy + 6 * s); c.lineTo(wx + 13 * s, wy - 12 * s); c.stroke();
    c.beginPath(); c.moveTo(cx - 16 * s, wy + 8 * s); c.lineTo(cx - 26 * s, wy - 6 * s); c.stroke();
  } else { // sword / axe / claws
    c.strokeStyle = '#e8eef8'; c.lineWidth = 4 * s;
    c.beginPath(); c.moveTo(wx, wy + 8 * s); c.lineTo(wx + 10 * s, wy - 24 * s); c.stroke();
    c.strokeStyle = GOLD; c.lineWidth = 3 * s;
    c.beginPath(); c.moveTo(wx - 4 * s, wy + 2 * s); c.lineTo(wx + 6 * s, wy + 8 * s); c.stroke();
    if (u.kind === 'knight') { // shield
      c.fillStyle = '#c33d3d'; c.beginPath();
      c.moveTo(cx - 24 * s, cy - 8 * s); c.lineTo(cx - 10 * s, cy - 8 * s); c.lineTo(cx - 10 * s, cy + 8 * s);
      c.quadraticCurveTo(cx - 17 * s, cy + 18 * s, cx - 24 * s, cy + 8 * s); c.closePath(); c.fill();
      c.strokeStyle = GOLD; c.lineWidth = 2.2 * s; c.stroke();
      c.fillStyle = '#fff7d6'; c.beginPath(); c.arc(cx - 17 * s, cy + 1 * s, 3.6 * s, 0, 7); c.fill();
    }
  }
  if (u.guard > 0) { c.strokeStyle = 'rgba(120,200,255,0.9)'; c.lineWidth = 2.6 * s; c.beginPath(); c.arc(cx, cy - 6 * s, 26 * s, 0, 7); c.stroke(); }
  if (opts.dim) { c.fillStyle = 'rgba(10,14,30,0.45)'; c.beginPath(); c.ellipse(cx, cy - 8 * s, 24 * s, 34 * s, 0, 0, 7); c.fill(); }
  if (u.poison > 0) { c.fillStyle = '#7ed957'; c.beginPath(); c.arc(cx + 18 * s, cy - 34 * s, 5.5 * s, 0, 7); c.fill(); txt(c, '☠', cx + 18 * s, cy - 34 * s, 8 * s, '#12300f', 'center', 900); }
  if (u.slow > 0) { c.fillStyle = '#9fd8ff'; c.beginPath(); c.arc(cx - 18 * s, cy - 34 * s, 5.5 * s, 0, 7); c.fill(); txt(c, '❄', cx - 18 * s, cy - 34 * s, 8 * s, '#10304a', 'center', 900); }
  c.restore();
}

// Anti-overlap label layout: every nameplate gets a rect, collisions are
// pushed apart (vertically first, then horizontally) and clamped to the board.
export function layoutLabels(units, posOf) {
  const items = units.map((u) => {
    const { cx, cy, s } = posOf(u);
    const label = u.boss ? `VORATH · BOSS · ${u.hp}` : `${shortName(u)} · ${u.hp}`;
    const w = u.boss ? 148 : Math.max(58, label.length * 6.6 + 14);
    return { u, label, w, h: 30, x: cx, y: cy - (u.boss ? 148 : 76) };
  });
  for (let iter = 0; iter < 60; iter++) {
    let moved = false;
    for (const it of items) {
      it.x = Math.max(GX + it.w / 2 + 2, Math.min(GX + W * TILE - it.w / 2 - 2, it.x));
      it.y = Math.max(GY + 16, Math.min(GY + H * TILE - 20, it.y));
    }
    for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
      const a = items[i], b = items[j];
      const ox = (a.w + b.w) / 2 + 3 - Math.abs(a.x - b.x);
      const oy = (a.h + b.h) / 2 + 2 - Math.abs(a.y - b.y);
      if (ox > 0 && oy > 0) {
        moved = true;
        if (oy <= ox) { const d = oy / 2 + 0.5, dir = a.y <= b.y ? -1 : 1; a.y += dir * d; b.y -= dir * d; }
        else { const d = ox / 2 + 0.5, dir = a.x <= b.x ? -1 : 1; a.x += dir * d; b.x -= dir * d; }
      }
    }
    if (!moved) break;
  }
  return new Map(items.map((it) => [it.u.id, it]));
}
function drawUnitLabel(c, it) {
  const u = it.u, cx = it.x, ly = it.y, w = it.w;
  c.fillStyle = 'rgba(8,12,26,0.88)'; rr(c, cx - w / 2, ly - 11, w, 22, 6); c.fill();
  c.strokeStyle = u.side === 'hero' ? GOLD : '#ff5c7a'; c.lineWidth = u.boss ? 2.2 : 1.5; c.stroke();
  txt(c, it.label, cx, ly, u.boss ? 14.5 : 11.5, '#fff', 'center', 900);
  const bw = w - 8, frac = Math.max(0, u.hp / u.maxHp);
  c.fillStyle = 'rgba(0,0,0,0.65)'; rr(c, cx - bw / 2, ly + 13, bw, 6, 3); c.fill();
  c.fillStyle = frac > 0.5 ? '#57d977' : frac > 0.25 ? '#f2c14e' : '#ff4d4d';
  if (frac > 0) { rr(c, cx - bw / 2, ly + 13, bw * frac, 6, 3); c.fill(); }
}

// --- Battle screen -------------------------------------------------------------
function frame(c, view) {
  const g = c.createLinearGradient(0, 0, 0, VH);
  g.addColorStop(0, '#1b2a52'); g.addColorStop(0.55, '#101a36'); g.addColorStop(1, '#0a1024');
  c.fillStyle = g; c.fillRect(0, 0, VW, VH);
  // dawn glow top-left
  const glow = c.createRadialGradient(120, -40, 10, 120, -40, 520);
  glow.addColorStop(0, 'rgba(255,190,90,0.35)'); glow.addColorStop(1, 'rgba(255,190,90,0)');
  c.fillStyle = glow; c.fillRect(0, 0, VW, 300);
}

function topStrip(c, view) {
  const { state } = view;
  c.fillStyle = 'rgba(10,16,36,0.94)'; c.fillRect(0, 0, VW, 56);
  c.fillStyle = GOLD; c.fillRect(0, 56, VW, 2.5);
  txt(c, 'DAWNBANNER', 14, 19, 20, GOLD, 'left', 900);
  txt(c, state.mission.name, 14, 41, 10.5, INK, 'left', 700);
  // Turn order as named cards: who acts, how fast, how hurt — readable at a glance.
  txt(c, 'TURN ORDER · SPD →', 196, 10, 9, DIM, 'left', 800);
  const order = turnOrder(state);
  order.slice(0, 13).forEach((u, i) => {
    const x = 196 + i * 53, y = 16, w = 50, h = 36;
    const active = view.selected && view.selected.id === u.id;
    c.fillStyle = u.side === 'hero' ? '#243a6e' : '#4a1e33'; rr(c, x, y, w, h, 6); c.fill();
    c.strokeStyle = active ? '#fff' : u.side === 'hero' ? GOLD : '#ff5c7a';
    c.lineWidth = active ? 3 : 1.6; c.stroke();
    if (u.side === 'hero' && u.acted) { c.fillStyle = 'rgba(6,8,18,0.55)'; rr(c, x, y, w, h, 6); c.fill(); }
    txt(c, shortName(u).slice(0, 7), x + w / 2, y + 10, 10, '#fff', 'center', 900);
    txt(c, `${u.spd} spd · ${u.hp}`, x + w / 2, y + 24, 8.5, u.side === 'hero' ? '#ffe9a8' : '#ffb3c0', 'center', 700);
    const frac = Math.max(0, u.hp / u.maxHp);
    c.fillStyle = 'rgba(0,0,0,0.6)'; c.fillRect(x + 4, y + h - 5, w - 8, 3);
    c.fillStyle = frac > 0.5 ? '#57d977' : frac > 0.25 ? GOLD : '#ff4d4d';
    c.fillRect(x + 4, y + h - 5, (w - 8) * frac, 3);
  });
  const foes = alive(state, 'foe').length;
  const obj = state.objective === 'hold' ? `HOLD SHRINE ${Math.max(0, state.holdLeft)}r`
    : state.objective === 'boss' ? 'DEFEAT VORATH' : 'ROUT ALL FOES';
  const limit = state.mission.limit ? `/${state.mission.limit}` : '';
  txt(c, `ROUND ${state.round}${limit}`, 1266, 16, 17, '#fff', 'right', 900);
  txt(c, `${obj} · ${foes} left · par ${state.mission.par}`, 1266, 39, 12, GOLD, 'right', 800);
}

function drawOverlays(c, view) {
  const { state } = view;
  // banner aura (gold) under everything else
  for (const [k, lvl] of auraTiles(state)) {
    const [x, y] = k.split(',').map(Number);
    c.fillStyle = lvl === 2 ? 'rgba(255,185,30,0.44)' : 'rgba(255,205,70,0.30)';
    c.fillRect(GX + x * TILE + 1, GY + y * TILE + 1, TILE - 2, TILE - 2);
  }
  // aura boundary ticks
  const aura = auraTiles(state);
  c.strokeStyle = 'rgba(255,215,90,0.95)'; c.lineWidth = 2.4; c.setLineDash([7, 5]);
  for (const k of aura.keys()) {
    const [x, y] = k.split(',').map(Number);
    const px = GX + x * TILE, py = GY + y * TILE;
    c.beginPath();
    if (!aura.has(key(x, y - 1))) { c.moveTo(px, py); c.lineTo(px + TILE, py); }
    if (!aura.has(key(x, y + 1))) { c.moveTo(px, py + TILE); c.lineTo(px + TILE, py + TILE); }
    if (!aura.has(key(x - 1, y))) { c.moveTo(px, py); c.lineTo(px, py + TILE); }
    if (!aura.has(key(x + 1, y))) { c.moveTo(px + TILE, py); c.lineTo(px + TILE, py + TILE); }
    c.stroke();
  }
  c.setLineDash([]);
  // Threat map: red hatch on every tile a foe can strike next phase.
  if (view.threat && state.phase === 'player') {
    c.strokeStyle = 'rgba(255,60,80,0.34)'; c.lineWidth = 2;
    c.beginPath();
    for (const k of view.threat) {
      const [x, y] = k.split(',').map(Number);
      const px = GX + x * TILE, py = GY + y * TILE;
      c.moveTo(px + 4, py + TILE - 4); c.lineTo(px + TILE - 4, py + 4);
    }
    c.stroke();
  }
  const paint = (tiles, fill, stroke) => {
    for (const t of tiles || []) {
      c.fillStyle = fill; c.fillRect(GX + t.x * TILE + 2, GY + t.y * TILE + 2, TILE - 4, TILE - 4);
      c.strokeStyle = stroke; c.lineWidth = 2;
      c.strokeRect(GX + t.x * TILE + 2.5, GY + t.y * TILE + 2.5, TILE - 5, TILE - 5);
    }
  };
  paint(view.rangeTiles, 'rgba(255,60,60,0.08)', 'rgba(255,120,120,0.55)');
  paint(view.moveTiles, 'rgba(50,140,255,0.55)', 'rgba(160,215,255,0.98)');
  for (const t of view.moveTiles || []) {
    c.fillStyle = 'rgba(220,242,255,0.95)'; c.beginPath();
    c.arc(tileCX(t.x), tileCY(t.y), 4.5, 0, 7); c.fill();
  }
  paint(view.attackTiles, 'rgba(255,60,60,0.40)', 'rgba(255,140,140,0.95)');
  paint(view.skillTiles, 'rgba(190,90,255,0.42)', 'rgba(225,170,255,0.95)');
  // planted banners
  for (const b of state.banners) {
    const cx = tileCX(b.x), cy = tileCY(b.y);
    c.strokeStyle = '#6e4f2a'; c.lineWidth = 5;
    c.beginPath(); c.moveTo(cx, cy + 24); c.lineTo(cx, cy - 40); c.stroke();
    c.fillStyle = GOLD; c.beginPath();
    c.moveTo(cx, cy - 40); c.quadraticCurveTo(cx + 22, cy - 36, cx + 30, cy - 26);
    c.quadraticCurveTo(cx + 16, cy - 20, cx, cy - 16); c.closePath(); c.fill();
    c.fillStyle = '#fff7d6'; c.beginPath(); c.arc(cx + 11, cy - 28, 5, 0, 7); c.fill();
    pill(c, 'PLANTED +4', cx + 16, cy + 38, 'rgba(140,95,10,0.94)', '#fff', 10.5);
  }
  // (intent arrows drawn after units, see drawIntents)
  for (const intent of []) {
    const x1 = tileCX(intent.foe.x), y1 = tileCY(intent.foe.y) - 18;
    const x2 = tileCX(intent.target.x), y2 = tileCY(intent.target.y) - 18;
    const mx = (x1 + x2) / 2, my = Math.min(y1, y2) - 34;
    c.strokeStyle = 'rgba(255,70,90,0.95)'; c.lineWidth = 3.4; c.setLineDash([8, 6]);
    c.beginPath(); c.moveTo(x1, y1); c.quadraticCurveTo(mx, my, x2, y2); c.stroke();
    c.setLineDash([]);
    const ang = Math.atan2(y2 - my, x2 - mx);
    c.fillStyle = '#ff465a'; c.beginPath();
    c.moveTo(x2, y2); c.lineTo(x2 - Math.cos(ang - 0.45) * 15, y2 - Math.sin(ang - 0.45) * 15);
    c.lineTo(x2 - Math.cos(ang + 0.45) * 15, y2 - Math.sin(ang + 0.45) * 15); c.closePath(); c.fill();
    pill(c, `⚠ ${intent.forecast.dmg} dmg · ${intent.forecast.hit}%`, mx, my - 4, 'rgba(150,20,40,0.94)', '#fff', 11.5);
  }
  // cursor + hover
  if (view.cursor) {
    c.strokeStyle = '#fff'; c.lineWidth = 3;
    c.strokeRect(GX + view.cursor.x * TILE + 2, GY + view.cursor.y * TILE + 2, TILE - 4, TILE - 4);
  }
  if (view.selected && view.selected.hp > 0) {
    const cx = tileCX(view.selected.x), cy = tileCY(view.selected.y);
    c.strokeStyle = GOLD; c.lineWidth = 3.4;
    c.beginPath(); c.ellipse(cx, cy + 24, 27, 10, 0, 0, 7); c.stroke();
  }
}

function contentStrip(c, view) {
  const y = 626;
  c.fillStyle = 'rgba(10,16,36,0.96)'; rr(c, 14, y, 744, 20, 6); c.fill();
  c.strokeStyle = LINE; c.lineWidth = 1.2; c.stroke();
  const relics = (view.save && view.save.relics) ? view.save.relics.length : 0;
  txt(c, `6 MISSIONS · 18 SKILLS · 12 RELICS · OATH COMBO · 3 BONDS · REINFORCEMENTS R4/R7${relics ? ` · RELICS OWNED ${relics}` : ' · RELIC DRAFT AFTER EVERY VICTORY'}`,
    386, y + 10.5, 11.5, '#ffe9a8', 'center', 900);
}
function bottomStrip(c, view) {
  contentStrip(c, view);
  const y = 650, u = view.selected, state = view.state;
  if (u && u.side === 'hero') {
    const aura = auraBonus(state, u);
    const dmg = u.atk + aura.atk;
    const cards = [
      ['attack', '1·ATTACK', `${dmg} dmg rng ${u.rMin === u.rMax ? u.rMin : u.rMin + '-' + u.rMax}${aura.atk ? ' aura+' + aura.atk : ''}`, !u.acted, '#7a2a1e'],
      ['skill', `2·${u.skill.toUpperCase()}`, u.cd > 0 ? `cooldown ${u.cd}` : u.skillDesc, !u.acted && u.cd === 0, '#4a2a7a'],
      ['skill2', `3·${u.skill2.toUpperCase()}`, u.cd2 > 0 ? `cooldown ${u.cd2}` : u.skill2Desc, !u.acted && u.cd2 === 0, '#5a2a5e'],
      ['skill3', `4·${u.skill3.toUpperCase()}`, u.cd3 > 0 ? `cooldown ${u.cd3}` : u.skill3Desc, !u.acted && u.cd3 === 0, '#2a4a7a'],
      ['plant', '5·PLANT', u.planted ? 'planted +4/+3 r3' : 'banner aura +4/+3 r3', !u.acted && !u.planted, '#7a5a0a'],
      ['wait', '6·WAIT', u.acted ? 'already acted' : `hold mov ${u.move} spd ${u.spd}`, !u.acted, '#243a5e'],
    ];
    cards.forEach(([id, title, desc, enabled, bg], i) => {
      const x = 14 + i * 125, w = 119, h = 62;
      c.fillStyle = enabled ? bg : '#161e33'; rr(c, x, y, w, h, 9); c.fill();
      c.strokeStyle = enabled ? GOLD : LINE; c.lineWidth = enabled ? 2.2 : 1.4; c.stroke();
      txt(c, title, x + 8, y + 14, title.length > 14 ? 10.5 : 12, enabled ? '#fff' : DIM, 'left', 900);
      wrap(c, desc, x + 8, y + 30, w - 15, 10, enabled ? '#ffeec2' : DIM);
      if (enabled) btn(id, x, y, w, h);
    });
    return;
  }
  c.fillStyle = 'rgba(10,16,36,0.94)'; rr(c, 14, y, 744, 62, 10); c.fill();
  c.strokeStyle = GOLD; c.lineWidth = 2; c.stroke();
  txt(c, u ? `⚠ ${shortName(u)} — ${view.intentForSelected || ''}` : 'BANNER AURA +3 ATK / +2 DEF', 32, y + 20, 16, '#ffb3c0', 'left', 900);
  txt(c, view.message || 'Click a hero: blue = move, red ring = attack range, red hatch = foe threat.', 32, y + 44, 12.5, INK, 'left', 600);
}

function panelCard(c, x, y, w, h, title) {
  c.fillStyle = PANEL; rr(c, x, y, w, h, 10); c.fill();
  c.strokeStyle = LINE; c.lineWidth = 1.6; c.stroke();
  if (title) txt(c, title, x + 14, y + 15, 11, DIM, 'left', 800);
}

function drawPanel(c, view) {
  const { state, selected: u } = view;
  let y = GY;
  // Selected unit card
  panelCard(c, PX, y, PW, 150, null);
  if (u) {
    c.fillStyle = u.side === 'hero' ? '#24355f' : '#3d1e33'; rr(c, PX + 12, y + 12, 96, 96, 10); c.fill();
    c.strokeStyle = u.side === 'hero' ? GOLD : '#ff5c7a'; c.lineWidth = 2; c.stroke();
    drawUnit(c, u, PX + 60, y + 82, u.boss ? 0.78 : 1.12, view.time, { still: true });
    txt(c, u.boss ? 'VORATH' : u.name.toUpperCase(), PX + 122, y + 24, 23, '#fff', 'left', 900);
    txt(c, u.boss ? 'Eater of Dawn · BOSS' : `${u.cls}${u.side === 'hero' ? ' · Lv ' + u.level : ' · foe'}`, PX + 122, y + 47, 13.5, GOLD, 'left', 800);
    const aura = auraBonus(state, u);
    if (u.side === 'hero') pill(c, aura.atk ? `AURA +${aura.atk} ATK` : 'NO AURA', PX + 428, y + 24, aura.atk ? '#8a5f0a' : '#3a3f52', '#fff', 11);
    else pill(c, 'ENEMY', PX + 448, y + 24, '#7a1630', '#fff', 11);
    txt(c, `HP ${u.hp}/${u.maxHp}`, PX + 122, y + 68, 13, INK, 'left', 800);
    c.fillStyle = 'rgba(0,0,0,0.55)'; rr(c, PX + 192, y + 61, 258, 14, 7); c.fill();
    const frac = Math.max(0, u.hp / u.maxHp);
    c.fillStyle = frac > 0.5 ? '#57d977' : frac > 0.25 ? GOLD : '#ff4d4d';
    if (frac) { rr(c, PX + 192, y + 61, 258 * frac, 14, 7); c.fill(); }
    const stats = [['ATK', u.atk + aura.atk], ['DEF', u.def + aura.def], ['SPD', u.spd], ['MOV', u.move], ['RNG', u.rMin === u.rMax ? u.rMin : `${u.rMin}-${u.rMax}`]];
    stats.forEach(([k, v], i2) => {
      const sx = PX + 122 + i2 * 68;
      c.fillStyle = PANEL2; rr(c, sx, y + 82, 60, 32, 7); c.fill();
      txt(c, k, sx + 30, y + 91, 9.5, DIM, 'center', 800);
      txt(c, String(v), sx + 30, y + 105, 15, '#fff', 'center', 900);
    });
    const tags = [];
    if (u.guard > 0) tags.push([`GUARD +${u.guard} DEF`, '#1e5a7a']);
    if (u.poison > 0) tags.push([`POISON ${u.poison}r`, '#2e6b22']);
    if (u.slow > 0) tags.push([`SLOWED ${u.slow}r`, '#1e4a7a']);
    if (u.critNext) tags.push(['CRIT NEXT', '#7a5a0a']);
    if (u.planted) tags.push(['BANNER PLANTED', '#8a5f0a']);
    if (u.side === 'hero' && u.acted) tags.push(['ACTED', '#3a3f52']);
    if (u.side === 'hero' && u.moved && !u.acted) tags.push(['MOVED', '#243a6e']);
    let tx = PX + 14;
    for (const [label, bg] of tags) { const w = pill(c, label, tx + 40, y + 130, bg, '#fff', 11); tx += w + 8; }
    if (!tags.length) {
      txt(c, u.skill ? `✦ 2 ${u.skill}${u.cd > 0 ? ' cd' + u.cd : ''} · 3 ${u.skill2}${u.cd2 > 0 ? ' cd' + u.cd2 : ''} · 4 ${u.skill3}${u.cd3 > 0 ? ' cd' + u.cd3 : ''}` : (view.intentForSelected || ''), PX + 14, y + 130, 12, u.skill ? '#c792ff' : '#ffb3c0', 'left', 800);
    }
  }
  y += 158;
  // Forecast card: open arithmetic, HP before -> after, counter priced.
  const p = view.preview;
  panelCard(c, PX, y, PW, 146, p ? '⚔ FORECAST — click foe again / Enter to strike' : 'OBJECTIVE');
  if (p) {
    const f = p.f;
    txt(c, `${p.attacker.name} → ${shortName(p.defender)}`, PX + 14, y + 38, 17, '#fff', 'left', 900);
    txt(c, `HP ${p.defender.hp} → ${f.hpAfter}`, PX + 300, y + 38, 16, f.lethal ? '#ff6b6b' : INK, 'left', 900);
    if (f.lethal) pill(c, 'KO!', PX + 448, y + 38, '#c21725', '#fff', 14);
    txt(c, `${f.hit}% HIT`, PX + 14, y + 68, 26, '#7ed957', 'left', 900);
    txt(c, `${f.dmg} DMG`, PX + 162, y + 68, 26, GOLD, 'left', 900);
    txt(c, `crit ${f.crit}% · ${f.critDmg}`, PX + 300, y + 68, 14, DIM, 'left', 700);
    const dmgParts = [`ATK ${f.baseAtk}`];
    if (f.auraAtk) dmgParts.push(`+ aura ${f.auraAtk}`);
    if (f.flankBonus) dmgParts.push(`+ flank ${f.flankBonus}`);
    if (f.bondBonus) dmgParts.push(`+ bond ${f.bondBonus}`);
    if (f.comboBonus) dmgParts.push(`+ combo ${f.comboBonus}`);
    if (f.bonusDmg) dmgParts.push(`+ skill ${f.bonusDmg}`);
    dmgParts.push(`− DEF ${f.defTotal} (base ${f.defBase}${f.terrainDef ? ' + terrain ' + f.terrainDef : ''}${f.auraDef ? ' + aura ' + f.auraDef : ''}${f.guardDef ? ' + guard ' + f.guardDef : ''})`);
    txt(c, dmgParts.join(' ') + ` = ${f.dmg}`, PX + 14, y + 92, 12.5, INK, 'left', 700);
    const hitParts = [`Hit ${f.hitBase}`];
    if (f.spdDiff) hitParts.push(`${f.spdDiff > 0 ? '+' : ''}${f.spdDiff * 2} spd`);
    if (f.cover) hitParts.push(`− cover ${f.cover}`);
    if (f.highBonus) hitParts.push(`+ high ${f.highBonus}`);
    if (f.flank) hitParts.push('+ flank 15');
    if (f.auraAtk) hitParts.push('+ aura 4');
    txt(c, hitParts.join(' ') + ` = ${f.hit}%`, PX + 14, y + 110, 12.5, DIM, 'left', 700);
    if (f.counterF) txt(c, `⚠ Counter: ${f.counterF.hit}% · ${f.counterF.dmg} dmg (${p.attacker.name} ${p.attacker.hp} → ${Math.max(0, p.attacker.hp - f.counterF.dmg)})`, PX + 14, y + 128, 12.5, '#ffb3c0', 'left', 800);
    else txt(c, f.lethal ? 'No counter — target falls.' : 'No counter in range.', PX + 14, y + 128, 12.5, '#7ed957', 'left', 800);
  } else {
    const foes = alive(state, 'foe').length;
    const obj = state.objective === 'hold' ? `Hold the shrine ${Math.max(0, state.holdLeft)} more round(s)`
      : state.objective === 'boss' ? 'Defeat VORATH before the light goes out' : `Rout all foes — ${foes} left`;
    txt(c, obj, PX + 14, y + 38, 16, '#fff', 'left', 900);
    txt(c, `Round ${state.round}${state.mission.limit ? ' of ' + state.mission.limit : ''} · par ${state.mission.par} · ${state.kills} felled`, PX + 14, y + 60, 13, GOLD, 'left', 800);
    const si = surgeIn(state);
    txt(c, si === 1 ? '☀ DAWN SURGE NEXT ROUND: foes in gold aura burn 5, heroes mend 4'
      : si === 0 ? '☀ DAWN SURGE fired this round — next in 3 rounds'
      : `☀ Dawn Surge in ${si} rounds: foes in gold aura burn 5, heroes mend 4`,
      PX + 14, y + 82, 12.5, si === 1 ? '#ffd94d' : INK, 'left', 800);
    txt(c, 'Hover a foe in the red ring: forecast shows every number.', PX + 14, y + 104, 12.5, DIM, 'left', 600);
    txt(c, 'Blue = move · red ring = your range · red hatch = foe threat · gold = aura', PX + 14, y + 122, 11.5, DIM, 'left', 700);
  }
  y += 154;
  // Terrain under cursor + legend
  panelCard(c, PX, y, PW, 70, 'TERRAIN · LEGEND');
  const terr = view.cursorTerrain || TERRAIN['.'];
  txt(c, terr.name, PX + 14, y + 36, 15, '#fff', 'left', 900);
  txt(c, terr.desc, PX + 14, y + 56, 12, DIM, 'left', 600);
  txt(c, 'COVER +20 · HIGH +10 · SHRINE +3', PX + 262, y + 36, 11.5, '#ffeec2', 'left', 800);
  txt(c, 'RIVER/WALL ✕ · flank +4 dmg +15%', PX + 262, y + 56, 11.5, DIM, 'left', 700);
  y += 78;
  // Battle log
  panelCard(c, PX, y, PW, 96, 'BATTLE LOG');
  state.log.slice(-4).forEach((line, i2) => {
    txt(c, '› ' + line, PX + 14, y + 36 + i2 * 16, 12.5, i2 === 3 ? INK : DIM, 'left', 600);
  });
  y += 104;
  // End turn with incoming damage priced in
  const canEnd = state.phase === 'player' && !state.over;
  const strikers = (view.intents || []).filter((i2) => i2.forecast);
  const incoming = strikers.reduce((sum, i2) => sum + i2.forecast.dmg, 0);
  const eg = c.createLinearGradient(PX, y, PX, y + 58);
  eg.addColorStop(0, canEnd ? '#f2c14e' : '#5a5a6a'); eg.addColorStop(1, canEnd ? '#d98a1c' : '#3a3a48');
  c.fillStyle = eg; rr(c, PX, y, PW, 58, 12); c.fill();
  c.strokeStyle = '#fff2c8'; c.lineWidth = 2; c.stroke();
  txt(c, state.phase === 'enemy' ? 'ENEMY PHASE…' : `END TURN (E)${strikers.length ? ` · ⚠ incoming ~${incoming} HP from ${strikers.length} foe(s)` : ' · no foe can strike'}`, PX + PW / 2, y + 29, strikers.length ? 19 : 22, '#2a1a05', 'center', 900);
  if (canEnd) btn('endturn', PX, y, PW, 58);
}

function wrap(c, s, x, y, maxW, size, color) {
  c.font = `600 ${size}px "Segoe UI", system-ui, sans-serif`;
  const words = s.split(' '); let line = '', ly = y;
  for (const w of words) {
    if (c.measureText(line + w).width > maxW && line) { txt(c, line, x, ly, size, color, 'left', 600); line = ''; ly += size + 3; }
    line += w + ' ';
  }
  if (line) txt(c, line.trim(), x, ly, size, color, 'left', 600);
}

function drawIntents(c, view, labelLayout) {
  const placed = [...(labelLayout ? labelLayout.values() : [])].map((it) => ({ x: it.x, y: it.y, w: it.w, h: 32 }));
  for (const intent of view.intents || []) {
    const cx = tileCX(intent.foe.x), cy = tileCY(intent.foe.y);
    const label = intent.forecast && intent.target
      ? `⚠ ${intent.forecast.dmg}→${intent.target.name} ${intent.forecast.hit}%`
      : intent.nearest ? `→ hunts ${intent.nearest.name}` : null;
    if (!label) continue;
    if (intent.forecast && intent.target) {
      const x1 = cx, y1 = cy - 24;
      const x2 = tileCX(intent.target.x), y2 = tileCY(intent.target.y) - 24;
      const mx = (x1 + x2) / 2, my = Math.min(y1, y2) - 40;
      c.strokeStyle = 'rgba(255,70,90,0.85)'; c.lineWidth = 3; c.setLineDash([8, 6]);
      c.beginPath(); c.moveTo(x1, y1); c.quadraticCurveTo(mx, my, x2, y2); c.stroke();
      c.setLineDash([]);
      const ang = Math.atan2(y2 - my, x2 - mx);
      c.fillStyle = '#ff465a'; c.beginPath();
      c.moveTo(x2, y2); c.lineTo(x2 - Math.cos(ang - 0.45) * 14, y2 - Math.sin(ang - 0.45) * 14);
      c.lineTo(x2 - Math.cos(ang + 0.45) * 14, y2 - Math.sin(ang + 0.45) * 14); c.closePath(); c.fill();
    }
    c.font = '800 10.5px "Segoe UI", system-ui, sans-serif';
    const w = c.measureText(label).width + 14;
    let px = Math.max(GX + w / 2 + 2, Math.min(GX + W * TILE - w / 2 - 2, cx));
    let py = cy + 42;
    for (let iter = 0; iter < 40; iter++) {
      py = Math.max(GY + 14, Math.min(GY + H * TILE - 12, py));
      px = Math.max(GX + w / 2 + 2, Math.min(GX + W * TILE - w / 2 - 2, px));
      const hit = placed.find((r) => Math.abs(r.x - px) < (r.w + w) / 2 + 2 && Math.abs(r.y - py) < (r.h + 20) / 2 + 2);
      if (!hit) break;
      py = hit.y + (r_h(hit) / 2) + 13;
      if (py > GY + H * TILE - 12) { py = hit.y - r_h(hit) / 2 - 13; px += (px >= hit.x ? 1 : -1) * 26; }
    }
    function r_h(r) { return r.h; }
    placed.push({ x: px, y: py, w, h: 20 });
    pill(c, label, px, py, intent.forecast ? 'rgba(150,20,40,0.96)' : 'rgba(58,32,74,0.94)', '#fff', 10.5);
  }
}

export function drawBattle(c, view) {
  buttons = [];
  frame(c, view);
  const { state } = view;
  // grid backdrop + tiles
  c.fillStyle = '#0c2b26'; rr(c, GX - 5, GY - 5, W * TILE + 10, H * TILE + 10, 12); c.fill();
  c.strokeStyle = GOLD; c.lineWidth = 2.4; c.stroke();
  c.save(); rr(c, GX, GY, W * TILE, H * TILE, 8); c.clip();
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) drawTile(c, state, x, y, view.time);
  drawOverlays(c, view);
  const units = alive(state).slice().sort((a, b) => a.y - b.y);
  const posOf = (u) => {
    const off = (view.anim && view.anim.get(u.id)) || { x: 0, y: 0 };
    return { cx: tileCX(u.x) + off.x, cy: tileCY(u.y) + 8 + off.y, s: u.boss ? 2.18 : 1.32 };
  };
  for (const u of units) {
    const { cx, cy, s } = posOf(u);
    drawUnit(c, u, cx, cy, s, view.time,
      { dim: u.side === 'hero' && u.acted && state.phase === 'player' });
  }
  const labelLayout = layoutLabels(units, posOf);
  for (const u of units) drawUnitLabel(c, labelLayout.get(u.id));
  drawIntents(c, view, labelLayout);
  if (surgeIn(state) === 1 && state.phase === 'player' && !state.over) {
    c.fillStyle = 'rgba(122,58,8,0.94)'; rr(c, GX + 92, GY + 8, W * TILE - 184, 34, 9); c.fill();
    c.strokeStyle = '#ffd94d'; c.lineWidth = 2.2; c.stroke();
    txt(c, '☀ DAWN SURGE NEXT ROUND — foes in gold aura burn 5 · heroes mend 4', GX + W * TILE / 2, GY + 25, 14.5, '#fff7d6', 'center', 900);
    if (state.combo) { c.fillStyle='rgba(60,35,0,0.88)'; c.beginPath(); c.roundRect(GX+150, GY+H*TILE-34, 380, 26, 8); c.fill(); txt(c, `⚑ OATH COMBO x${state.combo}  +${Math.min(3,state.combo)} DMG · miss breaks it`, GX + W * TILE / 2, GY + H*TILE - 21, 13.5, '#ffe27a', 'center', 900); }
  }
  // floaters + particles
  for (const f of view.floaters || []) {
    c.globalAlpha = Math.max(0, 1 - f.age / 1100);
    txt(c, f.text, f.x, f.y - f.age / 22, f.size || 22, f.color, 'center', 900);
    c.globalAlpha = 1;
  }
  for (const p of view.particles || []) {
    c.globalAlpha = Math.max(0, 1 - p.age / 700);
    c.fillStyle = p.color; c.beginPath(); c.arc(p.x + p.vx * p.age / 60, p.y + p.vy * p.age / 60, p.r, 0, 7); c.fill();
    c.globalAlpha = 1;
  }
  c.restore();
  topStrip(c, view);
  bottomStrip(c, view);
  drawPanel(c, view);
  if (state.over) {
    c.fillStyle = 'rgba(6,8,20,0.55)'; c.fillRect(0, 58, VW, VH - 58);
    txt(c, state.over === 'victory' ? '☀ VICTORY — DAWN HOLDS' : '☾ DEFEAT — THE LIGHT FADES', VW / 2, 320, 44, state.over === 'victory' ? GOLD : '#ff8fa3', 'center', 900);
    txt(c, 'Press Enter to continue', VW / 2, 368, 17, INK, 'center', 700);
  }
}

// --- Campaign map ---------------------------------------------------------------
export function drawCampaign(c, view) {
  buttons = [];
  frame(c, view);
  // dawn landscape
  const sky = c.createLinearGradient(0, 0, 0, 470);
  sky.addColorStop(0, '#2a3d7a'); sky.addColorStop(0.55, '#c96a4a'); sky.addColorStop(1, '#f2b04e');
  c.fillStyle = sky; c.fillRect(0, 0, VW, 470);
  const sun = c.createRadialGradient(640, 430, 10, 640, 430, 300);
  sun.addColorStop(0, 'rgba(255,250,210,0.95)'); sun.addColorStop(0.25, 'rgba(255,210,110,0.55)'); sun.addColorStop(1, 'rgba(255,190,90,0)');
  c.fillStyle = sun; c.fillRect(300, 80, 680, 420);
  c.fillStyle = '#fff3c8'; c.beginPath(); c.arc(640, 430, 52, 0, 7); c.fill();
  // mountain layers
  for (const [base, color, seed] of [[470, '#3d4a7a', 3], [500, '#2a3560', 7], [545, '#1c2748', 11]]) {
    c.fillStyle = color; c.beginPath(); c.moveTo(0, VH);
    for (let x = 0; x <= VW; x += 80) c.lineTo(x, base - 60 - hash(x, seed, 1) * 130);
    c.lineTo(VW, VH); c.closePath(); c.fill();
  }
  c.fillStyle = 'rgba(8,12,28,0.35)'; c.fillRect(0, 545, VW, VH - 545);
  txt(c, 'DAWNBANNER', VW / 2, 62, 58, '#fff7d6', 'center', 900);
  txt(c, '— Shrine of the First Light —', VW / 2, 104, 20, GOLD, 'center', 800);
  txt(c, '18 SKILLS · 12 RELICS · OATH COMBO · BONDS · REINFORCEMENTS — gold aura +3 ATK / +2 DEF', VW / 2, 134, 15.5, INK, 'center', 800);
  // mission path nodes
  const nodes = [[190, 452], [360, 392], [520, 438], [680, 372], [840, 428], [1020, 352]];
  c.strokeStyle = 'rgba(255,240,200,0.85)'; c.lineWidth = 4; c.setLineDash([10, 9]);
  c.beginPath(); nodes.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.stroke();
  c.setLineDash([]);
  MISSIONS.forEach((m, i) => {
    const [x, y] = nodes[i];
    const unlocked = i <= view.save.unlocked;
    const stars = view.save.stars[i] || 0;
    const sel = view.campaignSel === i;
    c.fillStyle = unlocked ? (i === 5 ? '#7a1630' : '#24355f') : '#2a2f42';
    c.beginPath(); c.arc(x, y, sel ? 40 : 34, 0, 7); c.fill();
    c.strokeStyle = sel ? '#fff' : unlocked ? GOLD : '#555f7a'; c.lineWidth = sel ? 4 : 2.6; c.stroke();
    txt(c, unlocked ? String(i + 1) : '🔒', x, y - 2, 26, '#fff', 'center', 900);
    if (unlocked) txt(c, '★'.repeat(stars) + '☆'.repeat(3 - stars), x, y + 52, 15, GOLD, 'center', 800);
    if (unlocked) btn('mission' + i, x - 42, y - 42, 84, 84);
  });
  // selected mission card
  const m = MISSIONS[view.campaignSel];
  panelCard(c, 240, 548, 560, 148, null);
  txt(c, m.name, 264, 578, 24, '#fff', 'left', 900);
  txt(c, m.sub, 264, 606, 15, INK, 'left', 600);
  const obj = m.objective === 'hold' ? `Objective: HOLD the shrine ${m.holdRounds} rounds` : m.objective === 'boss' ? 'Objective: DEFEAT VORATH, Eater of Dawn' : `Objective: ROUT all ${m.foes.length} foes`;
  txt(c, `${obj} · par ${m.par} rounds`, 264, 632, 14, GOLD, 'left', 800);
  const bg = c.createLinearGradient(264, 650, 264, 688);
  bg.addColorStop(0, '#f2c14e'); bg.addColorStop(1, '#d98a1c');
  c.fillStyle = bg; rr(c, 264, 648, 300, 38, 9); c.fill();
  txt(c, '▶  BEGIN MISSION (Enter)', 414, 667, 17, '#2a1a05', 'center', 900);
  btn('begin', 264, 648, 300, 38);
  c.fillStyle = '#2a3d6e'; rr(c, 580, 648, 196, 38, 9); c.fill();
  c.strokeStyle = GOLD; c.lineWidth = 1.8; c.stroke();
  txt(c, `⚔ SKIRMISH · wave ${view.save.wave || 1}`, 678, 667, 15, '#fff', 'center', 900);
  btn('skirmish', 580, 648, 196, 38);
  // party roster right
  panelCard(c, 824, 548, 420, 148, 'YOUR BANNER PARTY');
  HERO_ORDER.forEach((kind, i) => {
    const base = CLASSES[kind];
    const x = 848 + (i % 3) * 134, y = 592 + Math.floor(i / 3) * 52;
    const fake = { id: i + 1, side: 'hero', kind, color: base.color, cloak: base.cloak, planted: false, guard: 0 };
    drawUnit(c, fake, x + 18, y + 16, 0.62, view.time, { still: true });
    txt(c, base.name, x + 44, y + 4, 14, '#fff', 'left', 900);
    txt(c, base.cls, x + 44, y + 22, 11.5, DIM, 'left', 700);
  });
  txt(c, `Party XP ${view.save.xp} · Lv ${view.partyLevel} · Relics ${(view.save.relics || []).length}/12`, 40, 578, 14, GOLD, 'left', 900);
  txt(c, 'Click a node · Enter · M mute', 40, 600, 12, DIM, 'left', 600);
  wrap(c, 'Plant banners to hold ground. Flank for +4. Read the red intent arrows before you end the turn.', 40, 626, 182, 12.5, DIM);
}

// --- Victory / upgrade ------------------------------------------------------------
export function drawUpgrade(c, view) {
  buttons = [];
  frame(c, view);
  const glow = c.createRadialGradient(640, 200, 10, 640, 200, 560);
  glow.addColorStop(0, 'rgba(255,205,100,0.4)'); glow.addColorStop(1, 'rgba(255,205,100,0)');
  c.fillStyle = glow; c.fillRect(0, 0, VW, VH);
  txt(c, '☀ VICTORY — DAWN HOLDS', VW / 2, 78, 46, GOLD, 'center', 900);
  txt(c, view.upgradeTitle || '', VW / 2, 122, 18, INK, 'center', 700);
  txt(c, '★'.repeat(view.stars) + '☆'.repeat(3 - view.stars), VW / 2, 162, 36, GOLD, 'center', 900);
  txt(c, view.upgradeStats || '', VW / 2, 198, 15, DIM, 'center', 700);
  txt(c, 'RELIC DRAFT — choose 1 of 3 relics for the whole party (keys 1-3). Half are tradeoffs:', VW / 2, 240, 17, '#fff', 'center', 800);
  (view.upgradeChoices || []).forEach((up, i) => {
    const x = 190 + i * 310, y = 272, w = 280, h = 210;
    const sel = view.upgradeSel === i;
    c.fillStyle = sel ? '#2a3d6e' : PANEL; rr(c, x, y, w, h, 14); c.fill();
    c.strokeStyle = sel ? '#fff' : GOLD; c.lineWidth = sel ? 3.6 : 2.2; c.stroke();
    txt(c, up.icon || '✦', x + w / 2, y + 52, 44, GOLD, 'center', 900);
    txt(c, up.name, x + w / 2, y + 104, 19, '#fff', 'center', 900);
    wrap(c, up.desc, x + 28, y + 136, w - 56, 14, INK);
    pill(c, `press ${i + 1}`, x + w / 2, y + h - 26, '#8a5f0a', '#fff', 12);
    btn('upgrade' + i, x, y, w, h);
  });
  // party celebrating
  HERO_ORDER.forEach((kind, i) => {
    const base = CLASSES[kind];
    const fake = { id: i + 1, side: 'hero', kind, color: base.color, cloak: base.cloak, planted: false, guard: 0 };
    drawUnit(c, fake, 340 + i * 120, 590, 1.15, view.time, {});
    txt(c, base.name, 340 + i * 120, 640, 13, INK, 'center', 800);
  });
  txt(c, 'Progress saved automatically · next mission unlocked', VW / 2, 682, 13, DIM, 'center', 600);
}
