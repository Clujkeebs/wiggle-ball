// LocalStorage persistence layer for Wiggle Ball.
window.WB = window.WB || {};

WB.Storage = (function () {
  const KEY = 'wiggleball_save_v1';

  function defaultSave() {
    return {
      version: 1,
      settings: { sound: true },
      profile: {
        gamesPlayed: 0,
        wins: 0,
        losses: 0,
        winStreakCurrent: 0,
        winStreakBest: 0,
        careerHR: 0,
        careerHits: 0,
        careerRuns: 0,
        careerStrikeoutsThrown: 0,
        shutoutsThrown: 0,
        teamsPlayed: {},   // teamId -> games played
        teamsWonWith: {},  // teamId -> wins
      },
      retroball: {
        timesPlayed: 0,
        highScore: 0,
        totalRuns: 0,
        bestHR: 0,
      },
      achievements: {}, // id -> timestamp unlocked
    };
  }

  let cache = null;

  function load() {
    if (cache) return cache;
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) { cache = defaultSave(); return cache; }
      const parsed = JSON.parse(raw);
      // shallow-merge with defaults to tolerate future added fields
      const def = defaultSave();
      cache = {
        ...def,
        ...parsed,
        settings: { ...def.settings, ...(parsed.settings || {}) },
        profile: { ...def.profile, ...(parsed.profile || {}) },
        retroball: { ...def.retroball, ...(parsed.retroball || {}) },
        achievements: { ...(parsed.achievements || {}) },
      };
    } catch (e) {
      console.warn('WB.Storage: save data unreadable, starting fresh.', e);
      cache = defaultSave();
    }
    return cache;
  }

  function save() {
    if (!cache) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(cache));
    } catch (e) {
      console.warn('WB.Storage: failed to persist save data.', e);
    }
  }

  function reset() {
    cache = defaultSave();
    save();
    return cache;
  }

  return {
    get() { return load(); },
    save,
    reset,
    hasSave() {
      try { return !!localStorage.getItem(KEY); } catch (e) { return false; }
    },
  };
})();
