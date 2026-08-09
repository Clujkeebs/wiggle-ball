// Bootstrap: wires data-action buttons + keyboard input.
(function () {
  const ACTIONS = {
    'goto-title': () => WB.UI.gotoTitle(),
    'goto-howto': () => WB.UI.showScreen('screen-howto'),
    'goto-exhibition-setup': () => WB.UI.gotoExhibitionSetup(),
    'goto-retroball-setup': () => WB.UI.gotoRetroBallSetup(),
    'goto-stats': () => WB.UI.gotoStats(),
    'reset-save': () => WB.UI.resetSave(),
    'start-exhibition': () => WB.UI.startExhibitionFromSelection(),
    'start-retroball': () => WB.UI.startRetroBall(),
    'play-again': () => WB.UI.playAgain(),
  };

  function unlockAudioOnce() {
    WB.Audio.unlock();
    document.removeEventListener('pointerdown', unlockAudioOnce);
    document.removeEventListener('keydown', unlockAudioOnce);
  }

  // The physical D-Pad/A/B glued to the console shell just impersonate the
  // real keyboard — that keeps them wired into the exact same aiming
  // (heldKeys), menu-focus (GBNav), and swing (Space) logic as a keyboard.
  const DPAD_KEYS = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' };

  function sendKey(type, code, key) {
    document.dispatchEvent(new KeyboardEvent(type, { code, key, bubbles: true, cancelable: true }));
  }

  function wireDpad() {
    document.querySelectorAll('.gb-dpad [data-dir]').forEach((btn) => {
      const dir = btn.dataset.dir;
      const code = DPAD_KEYS[dir];
      const press = (e) => { e.preventDefault(); sendKey('keydown', code, dir); };
      const release = (e) => { e.preventDefault(); sendKey('keyup', code, dir); };
      btn.addEventListener('pointerdown', press);
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointerleave', release);
      btn.addEventListener('pointercancel', release);
    });
  }

  function pressA() {
    const screen = document.querySelector('.screen.active');
    const active = document.activeElement;
    if (screen && active && active !== document.body && screen.contains(active) && typeof active.click === 'function') {
      active.click();
      return;
    }
    sendKey('keydown', 'Space', ' ');
  }

  function pressB() {
    const screen = document.querySelector('.screen.active');
    if (!screen) return;
    const back = screen.querySelector('[data-action="goto-title"], .menu-btn.ghost');
    if (back) back.click();
  }

  function wireAB() {
    const a = document.getElementById('gb-btn-a');
    const b = document.getElementById('gb-btn-b');
    if (a) a.addEventListener('pointerdown', (e) => { e.preventDefault(); pressA(); });
    if (b) b.addEventListener('pointerdown', (e) => { e.preventDefault(); pressB(); });
  }

  document.addEventListener('DOMContentLoaded', () => {
    WB.UI.gotoTitle();

    document.addEventListener('click', (e) => {
      const el = e.target.closest('[data-action]');
      if (!el) return;
      const action = el.dataset.action;
      if (ACTIONS[action]) {
        WB.Audio.click();
        ACTIONS[action]();
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.code === 'Space') {
        const gameScreen = document.getElementById('screen-game');
        if (gameScreen && gameScreen.classList.contains('active')) {
          e.preventDefault();
          WB.UI.triggerSwing();
        }
      }
    });

    document.addEventListener('pointerdown', unlockAudioOnce);
    document.addEventListener('keydown', unlockAudioOnce);

    wireDpad();
    wireAB();
  });
})();
