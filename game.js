'use strict';
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const W = canvas.width;
const H = canvas.height;
const DPR = Math.min(window.devicePixelRatio || 1, 2);
canvas.width = W * DPR;
canvas.height = H * DPR;
ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

const COLORS = {
  bg: '#1c1815', grid: '#262019', sand: '#d8c39b', sandDark: '#a88f66',
  ink: '#171513', paper: '#e9e2d1', muted: '#9a8b73',
  heat: '#d8614c', elixir: '#79c7b5', cool: '#5d8ea1'
};

const MOVE = 190;
const HEAT_RATE = 30;
const COOL_RATE = 22;
const PURITY_RATE = 26;
const SAFE_MIN = 25;
const SAFE_MAX = 80;
const CRACK = 100;
const WIND_HEAT = 14;
const TILE_W = 120;
const FLOOR_Y = 470;

const LEVELS = [
  {
    name: 'Sandstone Court',
    hint: 'Stand at a station. Hold Space only while heat sits in the green band.',
    stations: [{ x: 230, heat: 0, purity: 0 }, { x: 480, heat: 0, purity: 0 }],
    tiles: false, wind: false
  },
  {
    name: 'Eroded Court',
    hint: 'Tiles crumble two seconds after you step on them. Keep moving.',
    stations: [{ x: 200, heat: 0, purity: 0 }, { x: 480, heat: 0, purity: 0 }, { x: 760, heat: 0, purity: 0 }],
    tiles: true, wind: true
  }
];

const dom = {
  level: document.getElementById('level'),
  pure: document.getElementById('pure'),
  time: document.getElementById('time'),
  score: document.getElementById('score'),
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
    tiles.push({ timer: -1, broken: 0 });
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
    if (tile.timer >= 0) {
      tile.timer -= dt;
      if (tile.timer < 0) {
        tile.broken = 3.5;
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
      station.heat = clamp(station.heat + (HEAT_RATE + (gust ? WIND_HEAT : 0)) * dt, 0, 100);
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
    setMessage('Both courts settled. Press R to run again.');
  }
}

function fallDamage() {
  health--;
  player.invuln = 1.2;
  shake = 1;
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

    const gx = x - 50;
    ctx.fillStyle = COLORS.ink;
    ctx.fillRect(gx - 4, 246, 108, 96);
    ctx.strokeStyle = '#4a3f31';
    ctx.lineWidth = 1;
    ctx.strokeRect(gx - 4, 246, 108, 96);

    ctx.font = '10px Consolas, monospace';
    ctx.fillStyle = COLORS.muted;
    ctx.fillText('PURITY', gx, 266);
    ctx.fillText('HEAT', gx, 306);
    ctx.fillStyle = '#332c22';
    ctx.fillRect(gx, 272, 100, 10);
    ctx.fillStyle = COLORS.elixir;
    ctx.fillRect(gx, 272, station.purity, 10);
    ctx.fillStyle = '#332c22';
    ctx.fillRect(gx, 312, 100, 10);
    ctx.fillStyle = '#263a34';
    ctx.fillRect(gx + SAFE_MIN, 312, SAFE_MAX - SAFE_MIN, 10);
    ctx.fillStyle = station.heat > SAFE_MAX ? COLORS.heat : COLORS.sand;
    ctx.fillRect(gx, 312, station.heat, 10);
    ctx.fillStyle = station.purity >= 100 ? COLORS.elixir : COLORS.muted;
    ctx.fillText(station.purity >= 100 ? 'PURE' : Math.round(station.purity) + '%', gx + 70, 266);
  }
}