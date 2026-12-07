'use strict';
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const W = canvas.width;
const H = canvas.height;
const DPR = Math.min(window.devicePixelRatio || 1, 2);
const REDUCE_MOTION = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
canvas.width = W * DPR;
canvas.height = H * DPR;
ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

const COLORS = {
  bg: '#1c1815', grid: '#262019', sand: '#d8c39b', sandDark: '#a88f66',
  ink: '#171513', paper: '#e9e2d1', muted: '#9a8b73',
  heat: '#d8614c', elixir: '#79c7b5', cool: '#5d8ea1'
};

const MOVE = 190;
const HEAT_RATE = 24;
const COOL_RATE = 30;
const PURITY_RATE = 34;
const SAFE_MIN = 20;
const SAFE_MAX = 85;
const CRACK = 100;
const WIND_HEAT = 8;
const TILE_W = 120;
const FLOOR_Y = 470;

const LEVELS = [
  {
    name: 'Sandstone Court',
    hint: 'Stand at a station. Hold Space while heat is in the teal 20-85 band.',
    stations: [{ x: 230, heat: 0, purity: 0 }, { x: 480, heat: 0, purity: 0 }],
    tiles: false, wind: false
  },
  {
    name: 'Eroded Court',
    hint: 'Station tiles are reinforced. Other tiles crumble two seconds after you step on them.',
    stations: [{ x: 200, heat: 0, purity: 0 }, { x: 480, heat: 0, purity: 0 }, { x: 760, heat: 0, purity: 0 }],
    tiles: true, wind: true
  }
];

const dom = {
  level: document.getElementById('level'),
  pure: document.getElementById('pure'),
  time: document.getElementById('time'),
  score: document.getElementById('score'),
  best: document.getElementById('best'),
  health: document.getElementById('health'),
  wind: document.getElementById('wind'),
  objective: document.getElementById('objective'),
  message: document.getElementById('message'),
  restart: document.getElementById('restart')
};
const input = { left: false, right: false, condense: false };
let levelIndex = 0;
let level = null;
let player = null;
let tiles = [];
let runState = 'play';
let score = 0;
let elapsed = 0;
let levelTime = 0;
let health = 3;
let pureCount = 0;
let banner = { text: '', timer: 0 };
let particles = [];
let accumulator = 0;
let lastTime = 0;
let paused = false;
let hudClock = 0;
let audio = null;
let bestScore = 0;

try { bestScore = Number(localStorage.getItem('glyphAlembicBest') || 0) || 0; } catch (error) { bestScore = 0; }

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return String(m).padStart(2, '0') + ':' + s.toFixed(1).padStart(4, '0');
}

function setMessage(text) {
  dom.message.textContent = text;
  dom.message.classList.toggle('alert', /crack|collapse|fail|hit|lost/i.test(text));
}

function loadLevel(index) {
  levelIndex = index;
  level = LEVELS[index];
  levelTime = 0;
  health = 3;
  pureCount = 0;
  runState = 'play';
  particles = [];
  banner = { text: level.name, timer: 1.8 };
  player = { x: 60, vx: 0, w: 22, h: 34, invuln: 0, pose: 0 };
  tiles = [];
  for (let i = 0; i < Math.ceil(W / TILE_W); i++) {
    const centerX = (i + 0.5) * TILE_W;
    const stable = level.tiles &&
      (i === 0 || level.stations.some((station) => Math.abs(centerX - station.x) < 70));
    tiles.push({ timer: -1, broken: 0, stable });
  }
  for (const station of level.stations) {
    station.heat = 0;
    station.purity = 0;
  }
  dom.objective.textContent = index === 0
    ? 'Fill both flasks to 100% purity.'
    : 'Fill three flasks while the floor erodes.';
  setMessage(level.hint);
  syncHud();
}

function restartLevel() { loadLevel(levelIndex); }
function startRun() { score = 0; elapsed = 0; loadLevel(0); }

function syncHud() {
  dom.level.textContent = (levelIndex + 1) + ' / 2';
  dom.pure.textContent = pureCount + ' / ' + level.stations.length;
  dom.time.textContent = formatTime(elapsed);
  dom.score.textContent = String(score).padStart(4, '0');
  dom.best.textContent = String(bestScore).padStart(4, '0');
  dom.health.innerHTML = '';
  for (let i = 0; i < 3; i++) {
    const bar = document.createElement('i');
    if (i >= health) bar.className = 'empty';
    dom.health.appendChild(bar);
  }
  const gust = windActive();
  dom.wind.textContent = level.wind ? (gust ? 'Wind: gusting (+ heat)' : 'Wind: calm') : 'Wind: none';
  dom.wind.classList.toggle('active', gust);
}
function ensureAudio() {
  if (!audio) {
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (AudioCtor) audio = new AudioCtor();
  }
  if (audio && audio.state === 'suspended') audio.resume();
}

function playTone(kind) {
  if (!audio) return;
  const presets = {
    pure: [700, 0.1, 'sine', 0.045],
    clear: [540, 0.2, 'triangle', 0.05],
    fail: [130, 0.18, 'sawtooth', 0.05],
    step: [250, 0.04, 'square', 0.02]
  };
  const p = presets[kind];
  if (!p) return;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = p[2];
  osc.frequency.setValueAtTime(p[0], audio.currentTime);
  gain.gain.setValueAtTime(p[3], audio.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + p[1]);
  osc.connect(gain).connect(audio.destination);
  osc.start();
  osc.stop(audio.currentTime + p[1]);
}

const KEY_MAP = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'condense' };

window.addEventListener('keydown', (event) => {
  const action = KEY_MAP[event.code];
  if (action) event.preventDefault();
  ensureAudio();
  if (event.code === 'KeyR') { restartLevel(); return; }
  if (action) input[action] = true;
});

window.addEventListener('keyup', (event) => {
  const action = KEY_MAP[event.code];
  if (action) { event.preventDefault(); input[action] = false; }
});

window.addEventListener('blur', () => {
  input.left = false;
  input.right = false;
  input.condense = false;
  paused = true;
});
window.addEventListener('focus', () => { paused = false; });

for (const button of document.querySelectorAll('[data-key]')) {
  const action = button.dataset.key;
  button.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    ensureAudio();
    button.setPointerCapture(event.pointerId);
    input[action] = true;
  });
  button.addEventListener('pointerup', () => { input[action] = false; });
  button.addEventListener('pointercancel', () => { input[action] = false; });
}
dom.restart.addEventListener('click', restartLevel);

function nearestStation() {
  let best = null;
  let distance = 60;
  for (const station of level.stations) {
    const d = Math.abs(player.x + player.w / 2 - station.x);
    if (d < distance) { distance = d; best = station; }
  }
  return best;
}
let shake = 0;

function windActive() {
  const t = levelTime % 8;
  return level.wind && t > 5.5 && t < 7.2;
}

function spawnParticles(x, y, color, count, spread) {
  for (let i = 0; i < count; i++) {
    particles.push({
      x: x + (Math.random() - 0.5) * spread,
      y: y + (Math.random() - 0.5) * spread,
      vx: (Math.random() - 0.5) * 60 + (windActive() ? 90 : 0),
      vy: -20 - Math.random() * 60,
      life: 0.35 + Math.random() * 0.35,
      max: 0.7,
      size: 2 + Math.random() * 2,
      color: color
    });
  }
}

function updateMovement(dt) {
  if (runState !== 'play') return;
  const direction = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  player.vx = direction * MOVE;
  player.x = clamp(player.x + player.vx * dt, 0, W - player.w);
  player.invuln = Math.max(0, player.invuln - dt);
  player.pose = input.condense ? 1 : 0;
}

function updateTiles(dt) {
  if (!level.tiles || runState !== 'play') return;
  const index = clamp(Math.floor(player.x / TILE_W), 0, tiles.length - 1);
  const current = tiles[index];
  if (current.timer < 0 && current.broken <= 0) current.timer = 2;
  for (const tile of tiles) {
    if (tile.stable) {
      tile.timer = -1;
      tile.broken = 0;
      continue;
    }
    if (tile.timer >= 0) {
      tile.timer -= dt;
      if (tile.timer < 0) {
        tile.broken = 2.5;
        spawnParticles(W / 2, FLOOR_Y, COLORS.sandDark, 6, 900);
      }
    } else if (tile.broken > 0) {
      tile.broken = Math.max(0, tile.broken - dt);
    }
  }
  if (current.broken > 0 && player.invuln <= 0) fallDamage();
}
function updateCondense(dt) {
  if (runState !== 'play') return;
  const target = nearestStation();
  const condensing = input.condense && target !== null;
  const gust = windActive();

  for (const station of level.stations) {
    if (condensing && station === target) {
      const heatRate = (HEAT_RATE + (gust ? WIND_HEAT : 0)) * (station.heat > SAFE_MAX ? 0.55 : 1);
      station.heat = clamp(station.heat + heatRate * dt, 0, 100);
      if (station.heat >= SAFE_MIN && station.heat <= SAFE_MAX) {
        station.purity = clamp(station.purity + PURITY_RATE * dt, 0, 100);
        if (Math.random() < 0.28) spawnParticles(station.x, 330, COLORS.elixir, 1, 16);
      }
    } else {
      const cooling = station.heat - COOL_RATE * dt + (gust ? WIND_HEAT * 0.25 * dt : 0);
      station.heat = clamp(cooling, 0, 100);
    }
    if (station.heat >= CRACK) {
      runState = 'fail';
      setMessage('A flask cracked from overheating. Press R to retry.');
      playTone('fail');
      return;
    }
  }

  const done = level.stations.filter((station) => station.purity >= 100).length;
  if (done !== pureCount) {
    pureCount = done;
    score += 300;
    playTone('pure');
    setMessage('Elixir isolated. ' + done + ' of ' + level.stations.length + ' flasks pure.');
  }
  if (done === level.stations.length) completeLevel();
}

function completeLevel() {
  score += 1500 + Math.max(0, Math.round(240 - levelTime * 8));
  playTone('clear');
  if (levelIndex === 0) {
    loadLevel(1);
    setMessage('Second court. The floor will not wait for you.');
  } else {
    runState = 'complete';
    if (score > bestScore) {
      bestScore = score;
      try { localStorage.setItem('glyphAlembicBest', String(bestScore)); } catch (error) { /* storage optional */ }
    }
    setMessage('Both courts settled. Press R to run again.');
  }
}

function fallDamage() {
  health--;
  player.invuln = 1.2;
  shake = REDUCE_MOTION ? 0 : 1;
  playTone('fail');
  spawnParticles(player.x, FLOOR_Y, COLORS.sand, 12, 30);
  if (health <= 0) {
    runState = 'fail';
    setMessage('The court gave way. Press R to retry.');
    return;
  }
  player.x = 40;
  tiles[0].timer = -1;
  tiles[0].broken = 0;
  setMessage('Floor collapsed. Returned to the entrance.');
}
function drawBackground() {
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#262019';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 48; x < W; x += 48) { ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, H); }
  for (let y = 48; y < H; y += 48) { ctx.moveTo(0, y + 0.5); ctx.lineTo(W, y + 0.5); }
  ctx.stroke();
}

function drawFloor() {
  if (!level.tiles) {
    ctx.fillStyle = COLORS.sand;
    ctx.fillRect(0, FLOOR_Y, W, H - FLOOR_Y);
    ctx.fillStyle = COLORS.sandDark;
    ctx.fillRect(0, FLOOR_Y, W, 4);
    return;
  }
  for (let i = 0; i < tiles.length; i++) {
    const tile = tiles[i];
    const x = i * TILE_W;
    if (tile.broken > 0) {
      ctx.fillStyle = '#0f0d0b';
      ctx.fillRect(x + 2, FLOOR_Y, TILE_W - 4, H - FLOOR_Y);
      ctx.fillStyle = COLORS.sandDark;
      ctx.fillRect(x + 2, FLOOR_Y, TILE_W - 4, 3);
      continue;
    }
    ctx.fillStyle = COLORS.sand;
    ctx.fillRect(x + 2, FLOOR_Y, TILE_W - 4, H - FLOOR_Y);
    ctx.fillStyle = COLORS.sandDark;
    ctx.fillRect(x + 2, FLOOR_Y, TILE_W - 4, 4);
    if (tile.stable) {
      ctx.fillStyle = COLORS.sandDark;
      for (let bolt = x + 24; bolt < x + TILE_W - 12; bolt += 36) {
        ctx.fillRect(bolt, FLOOR_Y + 30, 3, 3);
      }
      ctx.fillStyle = 'rgba(23, 21, 19, 0.28)';
      ctx.fillRect(x + 12, FLOOR_Y + 12, TILE_W - 24, 2);
    }
    if (tile.timer >= 0) {
      ctx.strokeStyle = COLORS.heat;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x + 10, FLOOR_Y + 12);
      ctx.lineTo(x + TILE_W - 10, FLOOR_Y + 26);
      ctx.moveTo(x + TILE_W - 10, FLOOR_Y + 12);
      ctx.lineTo(x + 10, FLOOR_Y + 26);
      ctx.stroke();
      ctx.fillStyle = COLORS.heat;
      ctx.font = '10px Consolas, monospace';
      ctx.fillText(tile.timer.toFixed(1), x + 8, FLOOR_Y + 45);
    }
  }
}

function drawStations() {
  for (const station of level.stations) {
    const x = station.x;
    ctx.fillStyle = COLORS.sandDark;
    ctx.fillRect(x - 15, 386, 30, FLOOR_Y - 386);
    ctx.fillStyle = COLORS.sand;
    ctx.fillRect(x - 11, 390, 22, FLOOR_Y - 394);
    ctx.fillStyle = COLORS.ink;
    ctx.fillRect(x - 4, 410, 8, 8);
    ctx.fillRect(x - 2, 430, 4, 16);

    const gx = x - 52;
    ctx.fillStyle = COLORS.ink;
    ctx.fillRect(gx - 4, 238, 112, 118);
    ctx.strokeStyle = station.heat > SAFE_MAX ? COLORS.heat : '#4a3f31';
    ctx.lineWidth = station.heat > SAFE_MAX ? 2 : 1;
    ctx.strokeRect(gx - 4, 238, 112, 118);

    ctx.font = '9px Consolas, monospace';
    ctx.fillStyle = COLORS.muted;
    ctx.fillText('PURITY', gx, 254);
    ctx.fillText('HEAT', gx, 300);

    ctx.fillStyle = '#332c22';
    ctx.fillRect(gx, 260, 100, 12);
    ctx.fillStyle = COLORS.elixir;
    ctx.fillRect(gx, 260, station.purity, 12);

    ctx.fillStyle = '#332c22';
    ctx.fillRect(gx, 306, 100, 12);
    ctx.fillStyle = station.heat > SAFE_MAX ? COLORS.heat : COLORS.sand;
    ctx.fillRect(gx, 306, station.heat, 12);

    ctx.fillStyle = 'rgba(121, 199, 181, 0.16)';
    ctx.fillRect(gx + SAFE_MIN, 306, SAFE_MAX - SAFE_MIN, 12);
    ctx.strokeStyle = COLORS.elixir;
    ctx.lineWidth = 1;
    ctx.strokeRect(gx + SAFE_MIN, 306, SAFE_MAX - SAFE_MIN, 12);
    ctx.fillStyle = COLORS.elixir;
    ctx.fillRect(gx + SAFE_MIN, 303, 1, 3);
    ctx.fillRect(gx + SAFE_MAX, 303, 1, 3);

    ctx.fillStyle = station.purity >= 100 ? COLORS.elixir : COLORS.muted;
    ctx.textAlign = 'right';
    ctx.fillText(station.purity >= 100 ? 'PURE' : Math.round(station.purity) + '%', gx + 100, 254);
    ctx.fillStyle = station.heat > SAFE_MAX ? COLORS.heat : COLORS.muted;
    ctx.fillText(Math.round(station.heat) + '%', gx + 100, 300);
    ctx.textAlign = 'left';

    let stateLabel = 'WARMING';
    let stateColor = COLORS.muted;
    if (station.heat > SAFE_MAX) {
      stateLabel = 'COOL NOW';
      stateColor = COLORS.heat;
    } else if (station.heat >= SAFE_MIN) {
      stateLabel = 'CONDENSING';
      stateColor = COLORS.elixir;
    }
    ctx.fillStyle = stateColor;
    ctx.font = '9px Consolas, monospace';
    ctx.fillText(stateLabel, gx, 334);
    if (station.purity < 100) {
      ctx.fillStyle = COLORS.muted;
      ctx.fillText('HOLD SPACE', gx, 348);
    }
  }
}
function drawPlayer() {
  if (player.invuln > 0 && Math.floor(player.invuln * 18) % 2 === 0) return;
  const x = player.x;
  const y = FLOOR_Y - player.h;
  ctx.fillStyle = COLORS.ink;
  ctx.fillRect(x + 3, y + 26, 5, 8);
  ctx.fillRect(x + 14, y + 26, 5, 8);
  ctx.fillStyle = COLORS.sand;
  ctx.fillRect(x + 2, y + 8, 18, 19);
  ctx.fillStyle = COLORS.elixir;
  ctx.fillRect(x + 6, y + 12, 10, 6);
  ctx.fillStyle = COLORS.sandDark;
  ctx.fillRect(x + 1, y + 6, 20, 3);
  if (player.pose) {
    ctx.fillStyle = COLORS.sand;
    ctx.fillRect(x + 19, y + 13, 10, 4);
  }
}

function drawWind() {
  if (!windActive()) return;
  ctx.strokeStyle = 'rgba(216, 195, 155, 0.28)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  const offset = (levelTime * 260) % 180;
  for (let i = -1; i < 7; i++) {
    const x = i * 180 + offset;
    ctx.moveTo(x, 92);
    ctx.lineTo(x + 90, 92);
    ctx.moveTo(x + 40, 128);
    ctx.lineTo(x + 150, 128);
  }
  ctx.stroke();
}

function drawParticles() {
  for (const p of particles) {
    ctx.globalAlpha = clamp(p.life / p.max, 0, 1);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x, p.y, p.size, p.size);
  }
  ctx.globalAlpha = 1;
}

function drawBanner() {
  if (banner.timer <= 0) return;
  ctx.globalAlpha = clamp(banner.timer, 0, 1);
  ctx.fillStyle = COLORS.ink;
  ctx.fillRect(W / 2 - 160, 28, 320, 38);
  ctx.strokeStyle = 'rgba(233, 226, 209, 0.18)';
  ctx.strokeRect(W / 2 - 160, 28, 320, 38);
  ctx.fillStyle = COLORS.paper;
  ctx.font = '600 15px Segoe UI, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(banner.text, W / 2, 52);
  ctx.textAlign = 'left';
  ctx.globalAlpha = 1;
}

function drawOverlay() {
  if (runState === 'play') return;
  const cleared = runState === 'complete';
  ctx.fillStyle = 'rgba(23, 21, 19, 0.9)';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(W / 2 - 230, 172, 460, 190);
  ctx.strokeStyle = cleared ? COLORS.elixir : COLORS.heat;
  ctx.lineWidth = 2;
  ctx.strokeRect(W / 2 - 230, 172, 460, 190);
  ctx.textAlign = 'center';
  ctx.fillStyle = cleared ? COLORS.elixir : COLORS.heat;
  ctx.font = '600 27px Segoe UI, Arial, sans-serif';
  ctx.fillText(cleared ? 'COURTS SETTLED' : 'ALCHEMY FAILED', W / 2, 224);
  ctx.fillStyle = COLORS.paper;
  ctx.font = '14px Consolas, monospace';
  ctx.fillText('Score ' + String(score).padStart(4, '0') + '   Time ' + formatTime(elapsed), W / 2, 266);
  ctx.fillStyle = COLORS.muted;
  ctx.font = '12px Consolas, monospace';
  ctx.fillText(cleared ? 'Press R to run again' : 'Press R to retry this court', W / 2, 310);
  ctx.textAlign = 'left';
}

function draw() {
  ctx.save();
  if (shake > 0 && !REDUCE_MOTION) ctx.translate((Math.random() - 0.5) * shake * 6, (Math.random() - 0.5) * shake * 6);
  drawBackground();
  drawFloor();
  drawStations();
  drawWind();
  drawParticles();
  drawPlayer();
  ctx.restore();
  drawBanner();
  drawOverlay();
}
const STEP = 1 / 120;

function update(dt) {
  levelTime += dt;
  if (runState === 'play') elapsed += dt;
  banner.timer = Math.max(0, banner.timer - dt);
  shake = Math.max(0, shake - dt * 2.5);
  for (const p of particles) {
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 120 * dt;
  }
  particles = particles.filter((p) => p.life > 0);
  updateMovement(dt);
  updateTiles(dt);
  updateCondense(dt);
  hudClock += dt;
  if (hudClock > 0.1) { hudClock = 0; syncHud(); }
}

function frame(now) {
  if (!lastTime) lastTime = now;
  let delta = (now - lastTime) / 1000;
  lastTime = now;
  if (delta > 0.1) delta = 0.1;
  if (paused) accumulator = 0;
  else accumulator += delta;
  while (!paused && accumulator >= STEP) { update(STEP); accumulator -= STEP; }
  draw();
  requestAnimationFrame(frame);
}

loadLevel(0);
requestAnimationFrame(frame);