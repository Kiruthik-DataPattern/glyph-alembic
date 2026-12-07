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