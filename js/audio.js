// Tiny synthesized retro sound effects via WebAudio — no external assets.
window.WB = window.WB || {};

WB.Audio = (function () {
  let ctx = null;
  function ensureCtx() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) ctx = new AC();
    }
    if (ctx && ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function enabled() {
    return WB.Storage.get().settings.sound !== false;
  }

  function tone(freq, dur, type, gainVal, delay) {
    if (!enabled()) return;
    const c = ensureCtx();
    if (!c) return;
    const t0 = c.currentTime + (delay || 0);
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type || 'square';
    osc.frequency.setValueAtTime(freq, t0);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(gainVal || 0.15, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(c.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  // Only pulse (square) and the wave channel's simple triangle ramp are
  // native to the DMG's 4-channel APU — no saw/sine, so every effect below
  // sticks to those two waveforms for a real Game Boy chiptune feel.
  return {
    unlock() { ensureCtx(); },
    swing() { tone(220, 0.08, 'square', 0.12); },
    contactWeak() { tone(180, 0.12, 'triangle', 0.18); },
    contactSolid() { tone(340, 0.14, 'square', 0.2); tone(500, 0.12, 'square', 0.12, 0.03); },
    homerun() {
      [440, 554, 659, 880].forEach((f, i) => tone(f, 0.18, 'square', 0.16, i * 0.09));
    },
    strike() { tone(140, 0.16, 'square', 0.18); },
    ball() { tone(300, 0.09, 'triangle', 0.1); },
    out() { tone(110, 0.22, 'square', 0.16); },
    walk() { tone(260, 0.1, 'triangle', 0.1); tone(330, 0.1, 'triangle', 0.1, 0.1); },
    score() { [523, 659, 784].forEach((f, i) => tone(f, 0.15, 'square', 0.15, i * 0.07)); },
    achievement() {
      [660, 880, 1108, 1320].forEach((f, i) => tone(f, 0.2, 'triangle', 0.18, i * 0.1));
    },
    click() { tone(600, 0.04, 'square', 0.08); },
    gameEnd(win) {
      if (win) [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.22, 'square', 0.17, i * 0.12));
      else [392, 349, 294, 220].forEach((f, i) => tone(f, 0.24, 'square', 0.15, i * 0.12));
    },
  };
})();
