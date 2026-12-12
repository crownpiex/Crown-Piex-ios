/* Lumen Drift — an original lantern-spirit survival game. Vanilla JS + Canvas, no dependencies. */
(() => {
'use strict';
const $ = id => document.getElementById(id);
const cv = $('game'), ctx = cv.getContext('2d', { alpha: false });
const stage = $('stage'), W = 960, H = 600, TAU = Math.PI * 2;
const rnd = (a, b) => a + Math.random() * (b - a);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/* ---------- CrazyGames SDK (safe: game runs fine if the SDK is missing) ---------- */
const CG = { sdk: null };
const cg = (mod, fn, ...a) => { try { const m = CG.sdk && CG.sdk[mod]; if (m && typeof m[fn] === 'function') return m[fn](...a); } catch (e) {} };
(async () => { try { if (window.CrazyGames && window.CrazyGames.SDK) { await window.CrazyGames.SDK.init(); CG.sdk = window.CrazyGames.SDK; cg('game', 'loadingStart'); } } catch (e) {} })();

/* ---------- Persistence ---------- */
const load = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
let S = Object.assign({ sfx: 1, music: 1, q: 2 }, load('lumen_s', {}));
let HS = +load('lumen_hs', 0), ACH = load('lumen_a', {});

/* ---------- Levels ---------- */
const LV = [
  { n: 'Dusk Meadow', h: 265 }, { n: 'Hollow Woods', h: 150 }, { n: 'Mirror Lake', h: 200 },
  { n: 'Ashen Ruins', h: 15 }, { n: 'The Eclipse', h: 320 }
];
const ACHS = {
  spark: 'First Spark — collect a shard', combo: 'Chain Reaction — reach x5 combo',
  clean: 'Untouchable — clear a level unhurt', nova: 'Supernova — use a Nova', dawn: 'Dawn Bringer — defeat the Eclipse Warden', surge: 'Blazing Chain — reach x8 combo', phase: 'Eclipsed — push the Warden to phase 3', hunter: 'Shade Hunter — shoot down 10 shades in one run'
};

/* ---------- Audio (synthesised, no files) ---------- */
let ac;
const audio = () => { if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} } if (ac && ac.state === 'suspended') ac.resume(); return ac; };
function tone(f, d = .1, type = 'sine', v = .07, slide = 0, music) {
  if (!(music ? S.music : S.sfx)) return;
  const a = audio(); if (!a) return;
  const t = a.currentTime, o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, f + slide), t + d);
  g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0001, t + d);
  o.connect(g); g.connect(a.destination); o.start(t); o.stop(t + d);
}
let beat = 0;
setInterval(() => { // gentle pentatonic loop, pitch shifts per level
  if (st !== 'play') return;
  const sc = [0, 3, 5, 7, 10, 12, 10, 7], base = 110 * Math.pow(2, (lvl - 1) / 12);
  tone(base * Math.pow(2, sc[beat % 8] / 12), .55, 'triangle', .035, 0, true);
  if (beat % 4 === 0) tone(base / 2, .9, 'sine', .04, 0, true);
  beat++;
}, 320);

/* ---------- State ---------- */
let st = 'loading', lvl = 1, score = 0, combo = 1, comboT = 0, p, shards, en, pu, pt;
let need, got, hurtLvl, clearT, spawnT, shardT, puT, evT, ev, evLeft, shake = 0, bannerT = 0, bannerTxt = '', last = 0, time = 0;
let amb = [];
let eggs = [], pb = [], shotKills = 0, mouseDown = false, touchFire = false; const aim = { x: W / 2, y: H / 2, on: false };
const stars = Array.from({ length: 70 }, () => ({ x: rnd(0, W), y: rnd(0, H), r: rnd(.5, 1.8), p: rnd(0, TAU) }));

/* ---------- UI helpers ---------- */
const panels = ['loading', 'menu', 'settings', 'tutorial', 'pause', 'over', 'win'];
function show(id) { panels.forEach(x => $(x).classList.toggle('hidden', x !== id)); const pl = st === 'play' || st === 'pause'; 
  $('pauseBtn').classList.toggle('hidden', st !== 'play'); const touch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  $('dashBtn').classList.toggle('hidden', !(touch && st === 'play')); $('fireBtn').classList.toggle('hidden', !(touch && st === 'play')); mouseDown = false; touchFire = false; $('joy').classList.add('hidden'); }
function refreshUI() {
  $('tSfx').textContent = 'Sound effects: ' + (S.sfx ? 'On' : 'Off');
  $('tMusic').textContent = 'Music: ' + (S.music ? 'On' : 'Off');
  $('tFx').textContent = 'Graphics: ' + ['Low', 'Medium', 'High'][S.q];
  $('menuHS').textContent = HS; $('menuAch').textContent = Object.keys(ACH).length + '/' + Object.keys(ACHS).length;
}
let toastTO;
function toast(t) { const e = $('toast'); e.textContent = t; e.classList.add('show'); clearTimeout(toastTO); toastTO = setTimeout(() => e.classList.remove('show'), 2600); }
function ach(id) { if (ACH[id]) return; ACH[id] = 1; save('lumen_a', ACH); toast('Achievement: ' + ACHS[id]); tone(880, .3, 'triangle', .08, 440); refreshUI(); }
function banner(t) { bannerTxt = t; bannerT = 2.2; }

function fit() {
  const s = Math.min(innerWidth / W, innerHeight / H);
  stage.style.transform = `scale(${s})`; stage.style.transformOrigin = 'center center'; fit.s = s;
}
addEventListener('resize', fit); fit();

/* ---------- Flow ---------- */
function newGame() {
  score = 0; combo = 1; shotKills = 0;
  p = { x: W / 2, y: H / 2, vx: 0, vy: 0, r: 12, hp: 3, dash: 0, cd: 0, inv: 0, sh: 0, mg: 0, fz: 0, fx: 1, fy: 0, light: 100, lt: 0, ft: 0 };
  pt = []; startLevel(1); st = 'play'; show(null); audio(); cg('game', 'gameplayStart');
}
function startLevel(n) {
  lvl = n; shards = []; en = []; pu = []; pb = []; eggs = []; need = n === 5 ? 999 : 5 + n * 3;
  amb = Array.from({ length: [0, 20, 40][S.q] }, () => ({ x: rnd(0, W), y: rnd(0, H), s: rnd(1, 2.5), v: rnd(8, 26) })); got = 0; hurtLvl = false; clearT = 0;
  spawnT = 2; shardT = 0; puT = rnd(7, 11); evT = rnd(16, 24); ev = ''; evLeft = 0;
  p.light = 100; p.x = W / 2; p.y = H / 2; p.vx = p.vy = 0;
  for (let i = 0; i < 5; i++) spawnShard();
  if (n === 5) en.push({ t: 'boss', x: W / 2, y: 80, vx: 0, vy: 0, r: 38, s: 38, tm: 0, a: 0, hp: 30, mx: 30, ph: 1, cd: 2.5, wind: 0, chg: 0, fl: 0, dead: 0 });
  banner('Level ' + n + ' — ' + LV[n - 1].n);
}
function gameOver() {
  st = 'over'; cg('game', 'gameplayStop'); if (score > HS) { HS = score; save('lumen_hs', HS); }
  $('overScore').textContent = score; $('overBest').textContent = 'Best ' + HS; show('over'); refreshUI();
  tone(220, .8, 'sawtooth', .1, -150);
}
function victory() {
  st = 'win'; cg('game', 'gameplayStop'); cg('game', 'happytime'); ach('dawn'); if (score > HS) { HS = score; save('lumen_hs', HS); }
  $('winScore').textContent = score; $('winBest').textContent = 'Best ' + HS; show('win'); refreshUI();
  [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, .5, 'triangle', .09), i * 160));
}
function togglePause() {
  if (st === 'play') { st = 'pause'; cg('game', 'gameplayStop'); show('pause'); } else if (st === 'pause') { st = 'play'; last = performance.now(); show(null); cg('game', 'gameplayStart'); }
}

/* ---------- Spawning ---------- */
function spawnShard(x, y) {
  let tries = 0, s;
  do { s = { x: x ?? rnd(40, W - 40), y: y ?? rnd(70, H - 40), ph: rnd(0, TAU) }; tries++; } while (x === undefined && dist(s, p) < 90 && tries < 20);
  shards.push(s);
}
function spawnEnemy() {
  const types = ['wisp']; if (lvl >= 2) types.push('dasher'); if (lvl >= 3) types.push('spore');
  const t = types[(Math.random() * types.length) | 0]; let x, y, k = 0;
  do { const side = (Math.random() * 4) | 0; x = side < 2 ? rnd(0, W) : side === 2 ? 10 : W - 10; y = side === 0 ? 10 : side === 1 ? H - 10 : rnd(0, H); k++; } while (Math.hypot(x - p.x, y - p.y) < 220 && k < 20);
  const e = { t, x, y, vx: 0, vy: 0, r: 11, s: 62 + lvl * 9, tm: rnd(0, 2), a: 0, w: rnd(0, TAU), hp: t === 'wisp' ? 1 : t === 'dasher' ? 2 : 3 };
  if (t === 'spore') { e.r = 16; e.s = 80 + lvl * 6; const a = rnd(0, TAU); e.vx = Math.cos(a) * e.s; e.vy = Math.sin(a) * e.s; }
  if (t === 'dasher') e.r = 12;
  en.push(e);
}
function dropEgg(x, y, chance) { if (eggs.length < 3 && Math.random() < chance) eggs.push({ x, y, life: 9, ph: rnd(0, TAU) }); }
function spawnPower() {
  const types = ['shield', 'magnet', 'freeze', 'nova'], t = types[(Math.random() * 4) | 0];
  pu.push({ t, x: rnd(60, W - 60), y: rnd(90, H - 60), life: 12 });
}

/* ---------- Particles ---------- */
function burst(x, y, c, n, sp = 160) {
  n = (n * [.25, .6, 1][S.q]) | 0;
  for (let i = 0; i < n && pt.length < [90, 200, 320][S.q]; i++) { const a = rnd(0, TAU), v = rnd(20, sp); pt.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, l: rnd(.3, .8), m: .8, c, s: rnd(1.5, 3.5) }); }
}

/* ---------- Input ---------- */
const keys = {}; const joy = { x: 0, y: 0, id: null, ox: 0, oy: 0 };
addEventListener('keydown', e => {
  keys[e.code] = 1;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if ((e.code === 'Space' || e.code === 'ShiftLeft') && !e.repeat) dash();
  if ((e.code === 'KeyP' || e.code === 'Escape') && !e.repeat) togglePause();
});
addEventListener('keyup', e => { keys[e.code] = 0; });
addEventListener('blur', () => { for (const k in keys) keys[k] = 0; if (st === 'play') togglePause(); });
const toStage = e => { const r = stage.getBoundingClientRect(), s = fit.s; return { x: (e.clientX - r.left) / s, y: (e.clientY - r.top) / s }; };
stage.addEventListener('pointerdown', e => {
  if (st !== 'play' || e.pointerType !== 'touch' || joy.id !== null || e.target.tagName === 'BUTTON') return;
  const q = toStage(e); if (q.x > W * .55) return;
  joy.id = e.pointerId; joy.ox = e.clientX; joy.oy = e.clientY;
  const j = $('joy'); j.classList.remove('hidden'); j.style.left = (q.x - 52) + 'px'; j.style.top = (q.y - 52) + 'px'; j.style.bottom = 'auto';
});
stage.addEventListener('pointermove', e => {
  if (e.pointerId !== joy.id) return;
  const dx = (e.clientX - joy.ox) / fit.s, dy = (e.clientY - joy.oy) / fit.s, l = Math.min(1, Math.hypot(dx, dy) / 45) , a = Math.atan2(dy, dx);
  joy.x = Math.cos(a) * l; joy.y = Math.sin(a) * l;
  $('joy').firstElementChild.style.transform = `translate(${joy.x * 30}px,${joy.y * 30}px)`;
});
const endJoy = e => { if (e.pointerId === joy.id) { joy.id = null; joy.x = joy.y = 0; $('joy').classList.add('hidden'); $('joy').firstElementChild.style.transform = ''; } };
stage.addEventListener('pointerup', endJoy); stage.addEventListener('pointercancel', endJoy);
$('dashBtn').addEventListener('pointerdown', e => { e.preventDefault(); dash(); });
/* Shooting: hold mouse (aims at cursor), hold J / K (auto-aims at nearest shade), or hold the Fire button on touch */
stage.addEventListener('pointerdown', e => {
  if (e.pointerType !== 'mouse' || e.button !== 0 || st !== 'play' || e.target.tagName === 'BUTTON') return;
  const q = toStage(e); aim.x = q.x; aim.y = q.y; aim.on = true; mouseDown = true;
});
stage.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { const q = toStage(e); aim.x = q.x; aim.y = q.y; aim.on = true; } });
addEventListener('pointerup', e => { if (e.pointerType === 'mouse') mouseDown = false; });
$('fireBtn').addEventListener('pointerdown', e => { e.preventDefault(); touchFire = true; });
['pointerup', 'pointercancel', 'pointerleave'].forEach(t => $('fireBtn').addEventListener(t, () => { touchFire = false; }));

function shoot() {
  let tx, ty;
  if (mouseDown && aim.on) { tx = aim.x; ty = aim.y; }
  else {
    let best = 1e9, tg; for (const e of en) { if (e.t === 'bul' || e.dead) continue; const d = dist(e, p); if (d < best) { best = d; tg = e; } }
    if (tg) { tx = tg.x; ty = tg.y; } else { tx = p.x + p.fx; ty = p.y + p.fy; }
  }
  const a = Math.atan2(ty - p.y, tx - p.x), c = Math.cos(a), sn = Math.sin(a);
  pb.push({ x: p.x + c * p.r, y: p.y + sn * p.r, vx: c * 560, vy: sn * 560, life: 1.1, r: 4 });
  p.ft = .24; p.light = Math.max(0, p.light - 2.5); tone(900, .07, 'square', .03, -500);
}
function updateShots(dt) {
  for (let i = pb.length - 1; i >= 0; i--) {
    const b = pb[i]; b.x += b.vx * dt; b.y += b.vy * dt;
    if ((b.life -= dt) < 0 || b.x < -10 || b.x > W + 10 || b.y < -10 || b.y > H + 10) { pb.splice(i, 1); continue; }
    for (let j = en.length - 1; j >= 0; j--) {
      const e = en[j]; if (e.t === 'bul' || e.dead || dist(b, e) >= e.r + b.r) continue;
      pb.splice(i, 1);
      if (e.t === 'boss') damageBoss(.3, true);
      else if (--e.hp <= 0) {
        en.splice(j, 1); dropEgg(e.x, e.y, .3); addScore(20); burst(e.x, e.y, '#ff5d7a', 14, 180); tone(520, .12, 'triangle', .06, 200);
        if (++shotKills >= 10) ach('hunter');
      } else { burst(e.x, e.y, '#ffd36b', 4, 100); tone(360, .05, 'square', .04); }
      break;
    }
  }
}

function dash() {
  if (st !== 'play' || p.cd > 0 || clearT > 0) return;
  p.dash = .17; p.cd = 1.3; p.inv = Math.max(p.inv, .3); p.vx = p.fx * 760; p.vy = p.fy * 760;
  burst(p.x, p.y, '#ffb84d', 14, 120); tone(520, .15, 'square', .05, 400);
}

/* ---------- Game rules ---------- */
function hurt() {
  if (p.inv > 0 || p.dash > 0) return false;
  if (p.sh > 0) { p.inv = .25; burst(p.x, p.y, '#7ff0ff', 8, 140); tone(300, .08, 'square', .04); return false; } // shield blocks everything while it lasts
  p.hp--; p.inv = 1.4; hurtLvl = true; combo = 1; shake = 14; burst(p.x, p.y, '#ff5d7a', 26);
  tone(130, .35, 'sawtooth', .11, -70);
  if (p.hp <= 0) gameOver();
  return true;
}
function addScore(n) { score += n * combo; }
function damageBoss(n, quiet) {
  const e = en.find(x => x.t === 'boss'); if (!e || e.dead) return;
  e.hp -= n; e.fl = .15; if (quiet) { burst(e.x, e.y, '#ffd36b', 4, 120); tone(300, .05, 'square', .03); } else { burst(e.x, e.y, '#ffd36b', 14, 200); tone(220, .2, 'sawtooth', .08); addScore(15); }
  if (e.hp <= 0) { e.hp = 0; e.dead = 2.5; en = en.filter(x => x === e); banner('The Warden falls!'); shake = 14; return; }
  const ph = e.hp > e.mx * .66 ? 1 : e.hp > e.mx * .33 ? 2 : 3;
  if (ph !== e.ph) { e.ph = ph; e.wind = 0; e.chg = 0; e.cd = 2; banner('Phase ' + ph + '!'); if (ph === 3) ach('phase'); }
}
function bossFire(e) {
  const a0 = Math.atan2(p.y - e.y, p.x - e.x), b = (a, v) => en.push({ t: 'bul', x: e.x, y: e.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: 5, life: 6 });
  if (e.atk === 'ring') { const n = 8 + e.ph * 4; e.a += .4; for (let k = 0; k < n; k++) b(e.a + k / n * TAU, 130 + e.ph * 15); }
  else if (e.atk === 'fan') { const n = 3 + e.ph * 2; for (let k = 0; k < n; k++) b(a0 + (k - (n - 1) / 2) * .22, 200 + e.ph * 20); }
  else e.chg = .55;
  shake = Math.max(shake, 5); tone(110, .3, 'sawtooth', .08, -30);
}
function collectShard(s) {
  got++; comboT = 2.6; combo = Math.min(8, combo + 1); p.light = Math.min(100, p.light + 16);
  addScore(10); burst(s.x, s.y, '#ffd36b', 10, 120); tone(660 + combo * 50, .15, 'triangle', .07);
  ach('spark'); if (combo >= 5) ach('combo'); if (combo >= 8) ach('surge'); if (lvl === 5) damageBoss(combo >= 5 ? 2 : 1);
}
function usePower(t) {
  tone(740, .25, 'triangle', .08, 300);
  if (t === 'shield') p.sh = 5; else if (t === 'magnet') p.mg = 8; else if (t === 'freeze') p.fz = 5;
  else { // nova: blast away nearby shades
    ach('nova'); burst(p.x, p.y, '#fff', 50, 380); shake = 10; damageBoss(6);
    en = en.filter(e => { if (e.t !== 'boss' && dist(e, p) < 260) { dropEgg(e.x, e.y, .1); addScore(25); burst(e.x, e.y, '#ff5d7a', 12); return false; } return true; });
  }
}

/* ---------- Update ---------- */
function update(dt) {
  time += dt;
  // events: banner-announced twists
  if (!ev && (evT -= dt) < 0 && clearT <= 0) {
    if (Math.random() < .5) { banner('Shard storm!'); for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; spawnShard(W / 2 + Math.cos(a) * 200, H / 2 + Math.sin(a) * 160); } evT = rnd(18, 26); tone(300, .6, 'sine', .08, 600); }
    else { ev = 'dark'; evLeft = 6; banner('Blackout — shades surge!'); tone(90, .8, 'sawtooth', .08, -40); }
  }
  if (ev) { evLeft -= dt; p.light -= dt * 4; if (evLeft <= 0) { ev = ''; evT = rnd(18, 26); } }

  // player movement
  let ix = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + joy.x;
  let iy = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0) + joy.y;
  const il = Math.hypot(ix, iy); if (il > 1) { ix /= il; iy /= il; }
  if (il > .1) { p.fx = ix / (il > 1 ? 1 : il); p.fy = iy / (il > 1 ? 1 : il); const fl = Math.hypot(p.fx, p.fy) || 1; p.fx /= fl; p.fy /= fl; }
  if (p.dash > 0) { p.dash -= dt; if (S.q) pt.length < 320 && pt.push({ x: p.x, y: p.y, vx: 0, vy: 0, l: .3, m: .3, c: '#ffb84d', s: 8 }); }
  else { const k = Math.min(1, 10 * dt); p.vx += (ix * 250 - p.vx) * k; p.vy += (iy * 250 - p.vy) * k; }
  p.x = Math.max(p.r, Math.min(W - p.r, p.x + p.vx * dt)); p.y = Math.max(p.r, Math.min(H - p.r, p.y + p.vy * dt));
  p.cd = Math.max(0, p.cd - dt); p.inv = Math.max(0, p.inv - dt); p.mg = Math.max(0, p.mg - dt); p.fz = Math.max(0, p.fz - dt); p.sh = Math.max(0, p.sh - dt);
  if (comboT > 0 && (comboT -= dt) <= 0) combo = 1;
  p.ft = Math.max(0, p.ft - dt);
  if ((keys.KeyJ || keys.KeyK || mouseDown || touchFire) && p.ft <= 0 && clearT <= 0 && p.light >= 4) shoot();

  // light meter: drains over time, darkness hurts
  p.light -= dt * (2.2 + lvl * .5);
  if (p.light <= 0) { p.light = 0; p.lt += dt; if (p.lt > 2) { p.lt = 0; hurt(); } } else p.lt = 0;

  // shards
  if (shards.length < 4 && (shardT -= dt) < 0) { spawnShard(); shardT = .8; }
  for (let i = shards.length - 1; i >= 0; i--) {
    const s = shards[i], d = dist(s, p), pull = p.mg > 0 ? 240 : 70;
    if (d < pull) { const a = Math.atan2(p.y - s.y, p.x - s.x), v = 320 * dt; s.x += Math.cos(a) * v; s.y += Math.sin(a) * v; }
    if (d < p.r + 10) { shards.splice(i, 1); collectShard(s); }
  }
  // power-ups
  if ((puT -= dt) < 0 && pu.length < 2) { spawnPower(); puT = rnd(9, 14); }
  for (let i = pu.length - 1; i >= 0; i--) {
    const o = pu[i]; if ((o.life -= dt) < 0) { pu.splice(i, 1); continue; }
    if (dist(o, p) < p.r + 14) { usePower(o.t); pu.splice(i, 1); }
  }
  // shield eggs: dropped by defeated shades, 5s of protection
  for (let i = eggs.length - 1; i >= 0; i--) {
    const g = eggs[i]; if ((g.life -= dt) < 0) { eggs.splice(i, 1); continue; }
    if (dist(g, p) < p.r + 14) { eggs.splice(i, 1); p.sh = 5; burst(g.x, g.y, '#7ff0ff', 22, 200); tone(700, .3, 'triangle', .08, 500); }
  }
  // enemies
  let mn = 0, bs; for (const q of en) { if (q.t === 'boss') bs = q; else if (q.t !== 'bul') mn++; }
  if (clearT <= 0 && !(bs && bs.dead) && (spawnT -= dt) < 0 && mn < (lvl === 5 ? 3 : 4 + lvl * 2)) { spawnEnemy(); spawnT = Math.max(.9, 3.2 - lvl * .35); }
  const sp = (p.fz > 0 ? .35 : 1) * (ev === 'dark' ? 1.4 : 1);
  for (let i = en.length - 1; i >= 0; i--) {
    const e = en[i], dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy) || 1; e.tm += dt * sp;
    if (e.t === 'wisp') { e.w += dt * 3; const wob = Math.sin(e.w) * .5; e.x += (dx / d + -dy / d * wob) * e.s * sp * dt; e.y += (dy / d + dx / d * wob) * e.s * sp * dt; }
    else if (e.t === 'dasher') {
      if (e.a === 0) { e.x += dx / d * 60 * sp * dt; e.y += dy / d * 60 * sp * dt; if (e.tm > 1.8) { e.a = 1; e.tm = 0; e.vx = dx / d; e.vy = dy / d; } }
      else if (e.a === 1) { if (e.tm > .7) { e.a = 2; e.tm = 0; } }
      else { e.x += e.vx * 520 * sp * dt; e.y += e.vy * 520 * sp * dt; if (e.tm > .45) { e.a = 0; e.tm = 0; } }
    } else if (e.t === 'spore') {
      e.x += e.vx * sp * dt; e.y += e.vy * sp * dt;
      if (e.x < e.r || e.x > W - e.r) e.vx *= -1; if (e.y < e.r || e.y > H - e.r) e.vy *= -1;
    } else if (e.t === 'boss') {
      if (e.fl > 0) e.fl -= dt;
      if (e.dead) { e.dead -= dt; if (Math.random() < .6) burst(e.x + rnd(-40, 40), e.y + rnd(-40, 40), '#ffb84d', 10); shake = 8; if (e.dead <= 0) { en = []; victory(); return; } continue; }
      if (e.chg > 0) { e.chg -= dt * sp; e.x += e.vx * 480 * sp * dt; e.y += e.vy * 480 * sp * dt; }
      else if (e.wind > 0) { e.wind -= dt * sp; if (e.wind <= 0) bossFire(e); }
      else {
        e.x += dx / d * e.s * (.8 + .3 * e.ph) * sp * dt; e.y += dy / d * e.s * (.8 + .3 * e.ph) * sp * dt;
        if ((e.cd -= dt * sp) <= 0) { e.atk = ['ring', 'fan', 'charge'][(Math.random() * e.ph) | 0]; e.wind = e.atk === 'charge' ? 1 : .9; e.cd = 3 - e.ph * .5; if (e.atk === 'charge') { e.vx = dx / d; e.vy = dy / d; } tone(200, .3, 'square', .06); }
      }
    } else if (e.t === 'bul') { e.x += e.vx * sp * dt; e.y += e.vy * sp * dt; if ((e.life -= dt) < 0 || e.x < -20 || e.x > W + 20 || e.y < -20 || e.y > H + 20) { en.splice(i, 1); continue; } }
    if (e.t !== 'bul') { e.x = Math.max(e.r, Math.min(W - e.r, e.x)); e.y = Math.max(e.r, Math.min(H - e.r, e.y)); }
    if (dist(e, p) < e.r + p.r - 2) { hurt(); if (e.t === 'bul') en.splice(i, 1); if (st !== 'play') return; }
  }
  updateShots(dt);
  // level clear
  if (lvl < 5 && got >= need && clearT <= 0) {
    clearT = 2; en.forEach(e => burst(e.x, e.y, '#ff5d7a', 10)); en = [];
    score += 100 * lvl + p.hp * 50; if (!hurtLvl) ach('clean'); tone(784, .5, 'triangle', .09, 300); banner('Level clear!');
  }
  if (clearT > 0 && (clearT -= dt) <= 0) { if (lvl >= 5) victory(); else { p.hp = Math.min(3, p.hp + 1); startLevel(lvl + 1); } }
  // particles + shake
  for (let i = pt.length - 1; i >= 0; i--) { const q = pt[i]; q.x += q.vx * dt; q.y += q.vy * dt; if ((q.l -= dt) <= 0) pt.splice(i, 1); }
  for (const m of amb) { m.y += (lvl === 4 ? 1 : -1) * m.v * dt; m.x += Math.sin(time + m.v) * 10 * dt; if (m.y < -4) m.y = H + 4; if (m.y > H + 4) m.y = -4; }
  shake = Math.max(0, shake - 40 * dt); if (bannerT > 0) bannerT -= dt;
}

/* ---------- Render ---------- */
const POW = { shield: ['#7ff0ff', 'S'], magnet: ['#ffd36b', 'M'], freeze: ['#8fb4ff', 'F'], nova: ['#ffffff', 'N'] };
function draw() {
  const h = LV[lvl - 1].h;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, `hsl(${h},45%,13%)`); g.addColorStop(1, `hsl(${h + 30},50%,6%)`);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  if (shake > 0) ctx.translate(rnd(-shake, shake) / 2, rnd(-shake, shake) / 2);
  ctx.fillStyle = `hsla(${h},60%,80%,.5)`;
  for (const s of stars) { ctx.globalAlpha = .4 + .4 * Math.sin(time * 1.5 + s.p); ctx.fillRect(s.x, s.y, s.r, s.r); }
  ctx.globalAlpha = 1;
  ctx.fillStyle = `hsla(${h + 20},80%,75%,.5)`; for (const m of amb) ctx.fillRect(m.x, m.y, m.s, m.s);
  if (!p) return;

  for (const s of shards) { const z = 7 + Math.sin(time * 4 + s.ph) * 1.5; ctx.fillStyle = '#ffd36b'; ctx.beginPath(); ctx.moveTo(s.x, s.y - z); ctx.lineTo(s.x + z * .7, s.y); ctx.lineTo(s.x, s.y + z); ctx.lineTo(s.x - z * .7, s.y); ctx.fill(); }
  for (const o of pu) {
    const c = POW[o.t]; ctx.globalAlpha = o.life < 3 ? .5 + .5 * Math.sin(time * 14) : 1; ctx.strokeStyle = c[0]; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(o.x, o.y, 13 + Math.sin(time * 5) * 1.5, 0, TAU); ctx.stroke();
    ctx.fillStyle = c[0]; ctx.font = '700 14px system-ui'; ctx.textAlign = 'center'; ctx.fillText(c[1], o.x, o.y + 5); ctx.globalAlpha = 1;
  }
  for (const g of eggs) {
    const a = g.life < 3 ? .5 + .5 * Math.sin(time * 14) : 1, by = g.y + Math.sin(time * 3 + g.ph) * 2; ctx.globalAlpha = a;
    ctx.fillStyle = 'rgba(127,240,255,.25)'; ctx.beginPath(); ctx.arc(g.x, by, 20, 0, TAU); ctx.fill();
    ctx.fillStyle = '#7ff0ff'; ctx.beginPath(); ctx.ellipse(g.x, by, 9, 12, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.beginPath(); ctx.ellipse(g.x - 3, by - 4, 2.5, 4, -.4, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
  }
  for (const e of en) {
    if (e.t === 'bul') { ctx.fillStyle = '#ff8aa0'; ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, TAU); ctx.fill(); continue; }
    ctx.fillStyle = e.t === 'dasher' ? (e.a === 1 && Math.sin(time * 40) > 0 ? '#fff' : '#d04dff') : e.t === 'spore' ? '#4d7bff' : e.t === 'boss' ? (e.fl > 0 ? '#fff' : ['', '#7a1030', '#a01848', '#d02050'][e.ph]) : '#ff5d7a';
    ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, TAU); ctx.fill();
    if (e.t === 'dasher' && e.a === 1) { ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.lineTo(e.x + e.vx * 220, e.y + e.vy * 220); ctx.stroke(); }
    if (e.t === 'spore') { ctx.strokeStyle = '#9ab4ff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(e.x, e.y, e.r + 4 + Math.sin(time * 6) * 2, 0, TAU); ctx.stroke(); }
    if (e.t === 'boss' && e.wind > 0) { const fan = e.atk === 'fan', a = fan ? Math.atan2(p.y - e.y, p.x - e.x) : Math.atan2(e.vy, e.vx); ctx.strokeStyle = `rgba(255,93,122,${.4 + .4 * Math.sin(time * 30)})`; ctx.lineWidth = 3; ctx.beginPath();
      if (e.atk === 'ring') ctx.arc(e.x, e.y, e.r + 10 + (1 - e.wind) * 70, 0, TAU); else { const L = fan ? 260 : 520; ctx.moveTo(e.x, e.y); ctx.lineTo(e.x + Math.cos(a) * L, e.y + Math.sin(a) * L); } ctx.stroke(); }
    // eyes
    const ang = Math.atan2(p.y - e.y, p.x - e.x), er = e.r * .35; ctx.fillStyle = '#fff';
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(e.x + Math.cos(ang + s * .6) * er * 1.6, e.y + Math.sin(ang + s * .6) * er * 1.6, er * .6, 0, TAU); ctx.fill(); }
  }
  ctx.globalCompositeOperation = 'lighter';
  for (const b of pb) { ctx.fillStyle = '#fff4d6'; ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, TAU); ctx.fill(); ctx.globalAlpha = .35; ctx.beginPath(); ctx.arc(b.x, b.y, b.r * 2.4, 0, TAU); ctx.fill(); ctx.globalAlpha = 1; }
  for (const q of pt) { ctx.globalAlpha = Math.max(0, q.l / q.m); ctx.fillStyle = q.c; ctx.fillRect(q.x - q.s / 2, q.y - q.s / 2, q.s, q.s); }
  ctx.globalAlpha = 1;
  // player glow + body
  const blink = p.inv > 0 && Math.sin(time * 40) > 0;
  if (!blink) {
    const gl = ctx.createRadialGradient(p.x, p.y, 2, p.x, p.y, 40); gl.addColorStop(0, 'rgba(255,184,77,.8)'); gl.addColorStop(1, 'rgba(255,184,77,0)');
    ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(p.x, p.y, 40, 0, TAU); ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
  if (!blink) { ctx.fillStyle = '#fff4d6'; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (.85 + .08 * Math.sin(time * 8)), 0, TAU); ctx.fill(); }
  if (p.sh > 0 && (p.sh > 1.5 || Math.sin(time * 30) > 0)) { ctx.fillStyle = 'rgba(127,240,255,.15)'; ctx.strokeStyle = '#7ff0ff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(p.x, p.y, p.r + 8, 0, TAU); ctx.fill(); ctx.stroke(); }

  // darkness: radius follows remaining light
  const lr = 110 + p.light * 2.4, dk = ctx.createRadialGradient(p.x, p.y, lr * .35, p.x, p.y, lr);
  dk.addColorStop(0, 'rgba(5,3,15,0)'); dk.addColorStop(1, 'rgba(5,3,15,.86)');
  ctx.fillStyle = dk; ctx.fillRect(-20, -20, W + 40, H + 40);
  ctx.setTransform(1, 0, 0, 1, 0, 0);

  if (aim.on && st === 'play') { ctx.strokeStyle = 'rgba(255,244,214,.7)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(aim.x, aim.y, 8, 0, TAU); ctx.moveTo(aim.x - 13, aim.y); ctx.lineTo(aim.x - 4, aim.y); ctx.moveTo(aim.x + 4, aim.y); ctx.lineTo(aim.x + 13, aim.y); ctx.moveTo(aim.x, aim.y - 13); ctx.lineTo(aim.x, aim.y - 4); ctx.moveTo(aim.x, aim.y + 4); ctx.lineTo(aim.x, aim.y + 13); ctx.stroke(); }
  // HUD
  ctx.textAlign = 'left'; ctx.font = '700 20px system-ui'; ctx.fillStyle = '#f3ecff'; ctx.fillText('Score ' + score, 16, 28);
  ctx.font = '600 14px system-ui'; ctx.fillStyle = '#9a8cc0'; ctx.fillText('Best ' + Math.max(HS, score) + '   ' + LV[lvl - 1].n, 16, 48);
  ctx.fillStyle = '#ff5d7a'; ctx.font = '22px system-ui'; ctx.fillText('♥'.repeat(Math.max(0, p.hp)), 16, 76);
  if (combo > 1) { ctx.fillStyle = '#ffb84d'; ctx.font = '700 18px system-ui'; ctx.fillText('x' + combo, 110, 76); }
  ctx.textAlign = 'center'; ctx.fillStyle = '#ffffff22'; ctx.fillRect(W / 2 - 120, 14, 240, 10);
  ctx.fillStyle = '#ffd36b'; ctx.fillRect(W / 2 - 120, 14, 240 * (lvl === 5 ? 0 : Math.min(1, got / need)), 10);
  ctx.fillStyle = '#9a8cc0'; ctx.font = '600 12px system-ui'; ctx.fillText(lvl === 5 ? 'Shards strike the Warden' : `Shards ${got}/${need}`, W / 2, 42);
  ctx.fillStyle = '#ffffff22'; ctx.fillRect(W / 2 - 120, 52, 240, 6); ctx.fillStyle = p.light < 25 ? '#ff5d7a' : '#5be3c7'; ctx.fillRect(W / 2 - 120, 52, 2.4 * p.light, 6);
  ctx.fillStyle = '#9a8cc0'; ctx.fillText('Light', W / 2, 74);
  ctx.textAlign = 'left'; ctx.fillStyle = p.cd > 0 ? '#9a8cc0' : '#ffb84d'; ctx.fillText(p.cd > 0 ? 'Dash ' + p.cd.toFixed(1) + 's' : 'Dash ready', 16, H - 16);
  let ty = H - 36; ctx.fillStyle = '#7ff0ff';
  if (p.sh > 0) { ctx.fillText('Shield ' + p.sh.toFixed(1) + 's', 16, ty); ty -= 18; } ctx.fillStyle = '#ffd36b'; if (p.mg > 0) { ctx.fillText('Magnet ' + p.mg.toFixed(0), 16, ty); ty -= 18; }
  ctx.fillStyle = '#8fb4ff'; if (p.fz > 0) ctx.fillText('Freeze ' + p.fz.toFixed(0), 16, ty);
  const bo = en.find(e => e.t === 'boss');
  if (bo) { ctx.fillStyle = '#ffffff22'; ctx.fillRect(180, H - 34, 600, 12); ctx.fillStyle = bo.fl > 0 ? '#fff' : '#ff5d7a'; ctx.fillRect(180, H - 34, 600 * bo.hp / bo.mx, 12);
    ctx.fillStyle = '#ffffff55'; [.33, .66].forEach(f => ctx.fillRect(180 + 600 * f - 1, H - 34, 2, 12)); ctx.fillStyle = '#f3ecff'; ctx.font = '700 13px system-ui'; ctx.textAlign = 'center'; ctx.fillText('Eclipse Warden — Phase ' + bo.ph, W / 2, H - 40); }
  if (bannerT > 0) { ctx.globalAlpha = Math.min(1, bannerT); ctx.textAlign = 'center'; ctx.fillStyle = '#ffb84d'; ctx.font = '700 34px Palatino,Georgia,serif'; ctx.fillText(bannerTxt, W / 2, H / 2 - 120); ctx.globalAlpha = 1; }
}

/* ---------- Main loop (delta-time, so 60Hz and 144Hz play the same) ---------- */
function loop(now) {
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  if (st === 'play') update(dt);
  if (st === 'play' || st === 'pause' || st === 'over' || st === 'win') draw();
  else { ctx.fillStyle = '#0b0818'; ctx.fillRect(0, 0, W, H); }
  requestAnimationFrame(loop);
}

/* ---------- Tutorial ---------- */
const TUT = [
  { t: 'Move', d: '<span class="d-p"></span><span class="d-s"></span>',
    b: 'Use <kbd>W A S D</kbd> or the <kbd>arrow keys</kbd> to drift around.<br>On touch, drag the left side of the screen.' },
  { t: 'Shards &amp; Light', d: '<span class="d-s"></span><span class="d-s"></span><span class="d-bar"><b></b></span>',
    b: 'Collect golden <b>shards</b> to score and refill your <b>Light</b>. Chain them quickly for a combo.<br>Your Light drains over time — at zero it hurts you.' },
  { t: 'Dash', d: '<span class="d-b" style="opacity:.3"></span><span class="d-b" style="opacity:.6"></span><span class="d-p"></span>',
    b: 'Press <kbd>Space</kbd> (or the <b>Dash</b> button) to burst forward.<br>You cannot be hurt while dashing. Short cooldown.' },
  { t: 'Shoot', d: '<span class="d-p"></span><span class="d-b"></span><span class="d-b"></span><span class="d-e"></span>',
    b: '<b>Click</b> to shoot at your cursor, or hold <kbd>J</kbd> to auto-aim at the nearest shade. On touch, hold <b>Fire</b>.<br>Each shot costs a little Light, so pick your moments.' },
  { t: 'Shield Eggs', d: '<span class="d-e"></span><span class="d-egg"></span><span class="d-p"></span>',
    b: 'Defeated shades sometimes drop a glowing <b style="color:#7ff0ff">Shield Egg</b>. Grab it for <b>5 seconds</b> of full protection.<br>Power-up orbs: <b>S</b> Shield · <b>M</b> Magnet · <b>F</b> Freeze · <b>N</b> Nova.' },
  { t: 'The Eclipse', d: '<span class="d-e" style="width:2.6em;height:2.6em;background:#a01848"></span>',
    b: 'Clear four levels, then face the <b>Eclipse Warden</b>.<br>Shards wound it, a Nova scorches it, and your shots chip away too.<br><kbd>P</kbd> pauses the game.' }
];
let tutI = 0, tutThen = 'menu';
function renderTut() {
  const t = TUT[tutI], last = tutI === TUT.length - 1;
  $('tutTitle').innerHTML = t.t; $('tutDemo').innerHTML = t.d; $('tutBody').innerHTML = t.b;
  $('tutDots').innerHTML = TUT.map((_, i) => '<i' + (i === tutI ? ' class="on"' : '') + '></i>').join('');
  $('tutBack').style.visibility = tutI ? 'visible' : 'hidden';
  $('tutNext').textContent = last ? (tutThen === 'play' ? "Let's play!" : 'Got it') : 'Next';
}
function openTut(then) { tutI = 0; tutThen = then; st = 'tutorial'; renderTut(); show('tutorial'); }
function closeTut() { save('lumen_tut', 1); if (tutThen === 'play') newGame(); else { st = 'menu'; show('menu'); } }

/* ---------- Wire up buttons ---------- */
const on = (id, fn) => $(id).addEventListener('click', () => { audio(); tone(440, .08, 'square', .04); fn(); });
on('playBtn', () => { if (!load('lumen_tut', 0)) openTut('play'); else newGame(); }); on('retryBtn', newGame); on('againBtn', newGame); on('restartBtn', newGame);
on('setBtn', () => { st = 'settings'; show('settings'); });
on('howBtn', () => openTut('menu'));
on('tutNext', () => { if (tutI >= TUT.length - 1) closeTut(); else { tutI++; renderTut(); } });
on('tutBack', () => { if (tutI > 0) { tutI--; renderTut(); } });
on('tutSkip', closeTut);
on('setBack', () => { st = 'menu'; show('menu'); });
on('resumeBtn', togglePause); $('pauseBtn').addEventListener('click', togglePause);
['quitBtn', 'overMenu', 'winMenu'].forEach(id => on(id, () => { cg('game', 'gameplayStop'); st = 'menu'; show('menu'); refreshUI(); }));
on('tSfx', () => { S.sfx ^= 1; save('lumen_s', S); refreshUI(); });
on('tMusic', () => { S.music ^= 1; save('lumen_s', S); refreshUI(); });
on('tFx', () => { S.q = (S.q + 1) % 3; save('lumen_s', S); refreshUI(); });
on('resetBtn', () => { HS = 0; save('lumen_hs', 0); refreshUI(); toast('Best score reset'); });

/* ---------- Boot: short loading screen, then menu ---------- */
refreshUI(); show('loading'); requestAnimationFrame(t => { last = t; loop(t); });
let lp = 0; const li = setInterval(() => { lp += rnd(12, 28); $('loadBar').style.width = Math.min(100, lp) + '%';
  if (lp >= 100) { clearInterval(li); setTimeout(() => { st = 'menu'; show('menu'); cg('game', 'loadingStop'); }, 250); } }, 150);
})();
