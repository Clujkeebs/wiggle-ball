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
  });
})();
