// Headless playtest + screenshot capture for DAWNBANNER.
// Serves game/, drives headless Chrome over CDP, captures the 4 staged scenes
// into screenshots/ (1280x720), then actually plays: campaign -> mission ->
// mouse move -> undo -> plant banner -> end turn -> enemy phase -> round 2,
// asserting state moves and zero page errors.   node tools/playtest.mjs

import { spawn } from 'node:child_process';
import { mkdirSync, statSync, writeFileSync } from 'node:fs';

const PORT = 8951;
const CDP_PORT = 9355;
const BASE = `http://127.0.0.1:${PORT}`;
const SHOT_DIR = new URL('../screenshots/', import.meta.url).pathname;
mkdirSync(SHOT_DIR, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const server = spawn('node', ['serve.ts', String(PORT)], { stdio: 'ignore' });
const chrome = spawn(
  process.env.CHROME_BIN || '/home/hatch/.cache/ms-playwright/chromium_headless_shell-1200/chrome-headless-shell-linux64/chrome-headless-shell',
  ['--headless=new', '--disable-gpu', '--no-sandbox',
    `--remote-debugging-port=${CDP_PORT}`, '--window-size=1280,720',
    '--user-data-dir=/tmp/dawnbanner-profile', '--hide-scrollbars', 'about:blank'],
  { stdio: 'ignore' },
);

async function connect() {
  for (let i = 0; i < 80; i++) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json`)).json();
      const page = targets.find((t) => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch { /* chrome not up yet */ }
    await sleep(250);
  }
  throw new Error('chrome did not start');
}

const ws = new WebSocket(await connect());
await new Promise((resolve) => ws.addEventListener('open', resolve, { once: true }));
let nextId = 1;
const pending = new Map();
const pageErrors = [];
ws.addEventListener('message', (event) => {
  const msg = JSON.parse(event.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  if (msg.method === 'Runtime.exceptionThrown') pageErrors.push(msg.params.exceptionDetails?.text || 'exception');
  if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') pageErrors.push(msg.params.entry.text);
});
function send(method, params = {}) {
  const id = nextId++;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve) => pending.set(id, resolve));
}
async function evaluate(expression) {
  const res = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (res.result?.exceptionDetails) throw new Error(JSON.stringify(res.result.exceptionDetails).slice(0, 300));
  return res.result?.result?.value;
}
async function goto(url) { await send('Page.navigate', { url }); await sleep(700); }
async function tap(code, keyName) {
  await send('Input.dispatchKeyEvent', { type: 'keyDown', code, key: keyName, windowsVirtualKeyCode: 0 });
  await sleep(90);
  await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: keyName, windowsVirtualKeyCode: 0 });
  await sleep(160);
}
async function click(x, y) {
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await sleep(120);
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await sleep(80);
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  await sleep(220);
}
const tileXY = (x, y) => [14 + x * 62 + 31, 66 + y * 62 + 31];

await send('Page.enable');
await send('Runtime.enable');
await send('Log.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });

const shots = [
  ['1-cover.jpg', 'cover'],
  ['2-campaign.jpg', 'campaign'],
  ['3-boss.jpg', 'boss'],
  ['4-upgrade.jpg', 'upgrade'],
];
for (const [name, scene] of shots) {
  await goto(`${BASE}/?shot=${scene}`);
  for (let i = 0; i < 40; i++) {
    if (await evaluate('Boolean(window.__dawnbanner)').catch(() => false)) break;
    await sleep(250);
  }
  await sleep(350);
  const shot = await send('Page.captureScreenshot', { format: 'jpeg', quality: 80 });
  writeFileSync(SHOT_DIR + name, Buffer.from(shot.result.data, 'base64'));
  console.log(name, statSync(SHOT_DIR + name).size, 'bytes');
}

// Play a real slice with mouse + keyboard.
await goto(`${BASE}/`);
await evaluate('localStorage.clear()');
await goto(`${BASE}/`);
const screen0 = await evaluate('window.__dawnbanner.screen');
await tap('Enter', 'Enter');
await sleep(300);
const battle = await evaluate(`(() => { const d = window.__dawnbanner; return {
  screen: d.screen, heroes: d.state.units.filter(u => u.side === 'hero').length,
  foes: d.state.units.filter(u => u.side === 'foe').length,
  selected: d.selected.kind, kx: d.state.units.find(u => u.kind === 'knight').x,
  ky: d.state.units.find(u => u.kind === 'knight').y,
  intents: d.view.intents.length }; })()`);
// Knight (selected) mouse-moves to tile (3,2), undo with U, move again, plant with B.
await click(...tileXY(3, 2));
const afterMove = await evaluate(`(() => { const k = __dawnbanner.state.units.find(u => u.kind === 'knight');
  return { x: k.x, y: k.y, moved: k.moved }; })()`);
await tap('KeyU', 'u');
const afterUndo = await evaluate(`(() => { const k = __dawnbanner.state.units.find(u => u.kind === 'knight');
  return { x: k.x, y: k.y, moved: k.moved }; })()`);
await click(...tileXY(3, 2));
await tap('KeyB', 'b');
const afterPlant = await evaluate(`(() => { const s = __dawnbanner.state;
  const k = s.units.find(u => u.kind === 'knight');
  return { planted: k.planted, banners: s.banners.length, acted: k.acted,
    logHasPlant: s.log.some(l => l.includes('plants the dawn-banner')) }; })()`);
// Skill mode on the next hero (Q then Esc), then end turn and ride the enemy phase.
await tap('Tab', 'Tab'); // archer -> mage (meteor tiles exist at spawn)
await tap('KeyQ', 'q');
const skillTiles = await evaluate('window.__dawnbanner.view.skillTiles.length');
await tap('Escape', 'Escape');
await tap('KeyE', 'e');
let round2 = null;
for (let i = 0; i < 60; i++) {
  await sleep(300);
  round2 = await evaluate(`(() => { const s = __dawnbanner.state;
    return { round: s.round, phase: s.phase,
      heroesAlive: s.units.filter(u => u.side === 'hero' && u.hp > 0).length,
      logLines: s.log.length }; })()`);
  if (round2.round === 2 && round2.phase === 'player') break;
}
console.log(JSON.stringify({ screen0, battle, afterMove, afterUndo, afterPlant, skillTiles, round2, pageErrors }));

const ok = screen0 === 'campaign' && battle.screen === 'battle' && battle.heroes === 6
  && battle.foes === 5 && battle.selected === 'knight'
  && afterMove.x === 3 && afterMove.y === 2 && afterMove.moved
  && afterUndo.x === battle.kx && afterUndo.y === battle.ky && !afterUndo.moved
  && afterPlant.planted && afterPlant.banners === 1 && afterPlant.acted && afterPlant.logHasPlant
  && skillTiles > 0
  && round2 && round2.round === 2 && round2.phase === 'player' && round2.heroesAlive === 6
  && pageErrors.length === 0;
console.log(ok ? 'playtest OK' : 'playtest FAILED');
ws.close();
chrome.kill();
server.kill();
process.exit(ok ? 0 : 1);
