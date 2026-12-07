function makeElement(id) {
  return {
    id, textContent: '', innerHTML: '', className: '', classList: { toggle() {} }, dataset: {},
    width: 960, height: 540,
    getContext() {
      return new Proxy({}, {
        get(t, k) { return k in t ? t[k] : () => {}; },
        set(t, k, v) { t[k] = v; return true; }
      });
    },
    appendChild() {}, addEventListener() {}, setPointerCapture() {}
  };
}
function harness() {
  const elements = new Map();
  const document = {
    getElementById(id) { if (!elements.has(id)) elements.set(id, makeElement(id)); return elements.get(id); },
    querySelectorAll() { return []; },
    createElement() { return makeElement('created'); }
  };
  const window = { addEventListener() {}, devicePixelRatio: 1 };
  let frame = null;
  const sandbox = { document, window, console, requestAnimationFrame(cb) { frame = cb; } };
  return { elements, sandbox, tick(frames) {
    let clock = 0;
    for (let i = 0; i < frames; i++) {
      clock += 1000 / 60;
      const cb = frame; frame = null; cb(clock);
    }
  } };
}
module.exports = { harness };