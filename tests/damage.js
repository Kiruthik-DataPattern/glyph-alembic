'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { harness } = require('./harness');
const h = harness();
vm.createContext(h.sandbox);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'game.js'), 'utf8'), h.sandbox, { filename: 'game.js' });
h.tick(10);
for (let i = 0; i < 3; i++) {
  vm.runInContext('player.invuln = 0; fallDamage();', h.sandbox);
}
if (!h.elements.get('message').textContent.includes('Press R to retry')) throw new Error('Failure state missing');
vm.runInContext('restartLevel();', h.sandbox);
const state = vm.runInContext('({ health, state: runState })', h.sandbox);
if (state.health !== 3 || state.state !== 'play') throw new Error('Recovery failed');
console.log('damage ok â€” collapse failure and recovery');