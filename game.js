"use strict";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

const WIDTH = 960;
const HEIGHT = 540;
const STEP = 1 / 60;
const COURT = { x: 40, y: 96, cols: 22, rows: 9, tile: 40 };
COURT.w = COURT.cols * COURT.tile;
COURT.h = COURT.rows * COURT.tile;

const COLORS = {
  ink: "#253633",
  deep: "#20312f",
  sand: "#b99a68",
  sandLight: "#d2b982",
  sandPale: "#e4d1a5",
  stone: "#806847",
  stoneDark: "#5e4b35",
  ochre: "#a65f35",
  teal: "#176b68",
  tealLight: "#4b9b88",
  cream: "#f0e2bd",
  danger: "#a34332",
};

let lastTime = 0;
let accumulator = 0;

function update(dt) {
  // Simulation systems are added in focused steps.
}

function render() {
  ctx.fillStyle = COLORS.deep;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.fillStyle = COLORS.sand;
  ctx.fillRect(COURT.x, COURT.y, COURT.w, COURT.h);
  ctx.strokeStyle = COLORS.stoneDark;
  ctx.lineWidth = 2;
  ctx.strokeRect(COURT.x, COURT.y, COURT.w, COURT.h);
}

function frame(time) {
  if (!lastTime) lastTime = time;
  const elapsed = Math.min((time - lastTime) / 1000, 0.25);
  lastTime = time;
  accumulator += elapsed;

  while (accumulator >= STEP) {
    update(STEP);
    accumulator -= STEP;
  }

  render();
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
