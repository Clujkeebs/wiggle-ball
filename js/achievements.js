// Achievement definitions + unlock checking for Wiggle Ball.
window.WB = window.WB || {};

WB.Achievements = (function () {
  const LIST = [
    {
      id: 'first-swing', icon: '⚾', name: 'First Swing',
      desc: 'Play your first game.',
      test: (p, rb, g) => p.gamesPlayed >= 1,
    },
    {
      id: 'first-win', icon: '🏆', name: 'W Is For Wiggle',
      desc: 'Win a game in Exhibition mode.',
      test: (p, rb, g) => p.wins >= 1,
    },
    {
      id: 'dinger', icon: '💥', name: 'Dinger',
      desc: 'Hit a home run.',
      test: (p, rb, g) => !!g && g.homeRuns >= 1,
    },
    {
      id: 'grand-slam', icon: '🎇', name: 'Bases Cleared',
      desc: 'Hit a grand slam.',
      test: (p, rb, g) => !!g && g.grandSlam === true,
    },
    {
      id: 'golden-arm', icon: '🧤', name: 'Golden Arm',
      desc: 'Pitch a shutout in Exhibition mode.',
      test: (p, rb, g) => !!g && g.mode === 'exhibition' && g.win && g.shutout,
    },
    {
      id: 'perfect-game', icon: '✨', name: 'Untouchable',
      desc: 'Allow zero hits and zero walks in an Exhibition game.',
      test: (p, rb, g) => !!g && g.mode === 'exhibition' && g.noHitter,
    },
    {
      id: 'slugger', icon: '🪵', name: 'Slugger',
      desc: 'Hit 10 career home runs.',
      test: (p, rb, g) => p.careerHR >= 10,
    },
    {
      id: 'century', icon: '📅', name: 'Regular',
      desc: 'Play 10 total games.',
      test: (p, rb, g) => p.gamesPlayed + rb.timesPlayed >= 10,
    },
    {
      id: 'undefeated', icon: '🔥', name: 'Undefeated',
      desc: 'Win 5 Exhibition games in a row.',
      test: (p, rb, g) => p.winStreakBest >= 5,
    },
    {
      id: 'wiggle-master', icon: '🌀', name: 'Wiggle Master',
      desc: 'Win an Exhibition game with every team.',
      test: (p, rb, g) => {
        const total = WB.Teams ? WB.Teams.all().length : 6;
        return Object.keys(p.teamsWonWith || {}).filter((k) => p.teamsWonWith[k] > 0).length >= total;
      },
    },
    {
      id: 'retroball-rookie', icon: '🕹️', name: 'RetroBall Rookie',
      desc: 'Score a run in RetroBall mode.',
      test: (p, rb, g) => !!g && g.mode === 'retroball' && g.runsFor >= 1,
    },
    {
      id: 'retroball-legend', icon: '👑', name: 'RetroBall Legend',
      desc: 'Score 10+ runs in a single RetroBall run.',
      test: (p, rb, g) => rb.highScore >= 10,
    },
  ];

  function checkAll(save, lastGame) {
    const unlocked = [];
    const now = Date.now();
    LIST.forEach((a) => {
      if (save.achievements[a.id]) return;
      try {
        if (a.test(save.profile, save.retroball, lastGame)) {
          save.achievements[a.id] = now;
          unlocked.push(a);
        }
      } catch (e) { /* defensive: never let a bad test crash the game */ }
    });
    return unlocked;
  }

  return { list: () => LIST, checkAll };
})();
