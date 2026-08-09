// Real Game Boy menus are driven entirely by the D-Pad + A button — no mouse.
// This gives every menu screen a keyboard/D-Pad focus cursor so the whole
// game (not just batting/pitching) can be played that way, same as the
// on-screen D-Pad/A/B buttons which just dispatch these same key events.
window.WB = window.WB || {};

WB.GBNav = (function () {
  function activeScreen() {
    return document.querySelector('.screen.active');
  }

  function focusables(screen) {
    if (!screen) return [];
    return Array.from(screen.querySelectorAll('button:not(:disabled), [tabindex="0"]'))
      .filter((el) => el.offsetParent !== null);
  }

  function gameScreenActive() {
    const el = document.getElementById('screen-game');
    return !!(el && el.classList.contains('active'));
  }

  function move(dir) {
    const screen = activeScreen();
    const els = focusables(screen);
    if (!els.length) return;
    let idx = els.indexOf(document.activeElement);
    idx = idx === -1 ? 0 : (idx + dir + els.length) % els.length;
    els[idx].focus();
  }

  function focusFirst() {
    // Arrow keys belong to the bat/pitch aiming cursor while the game
    // screen owns them, so don't steal focus into it.
    if (gameScreenActive()) return;
    const els = focusables(activeScreen());
    if (els.length) els[0].focus();
  }

  document.addEventListener('keydown', (e) => {
    if (gameScreenActive()) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { move(1); e.preventDefault(); }
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { move(-1); e.preventDefault(); }
  });

  return { focusFirst };
})();
