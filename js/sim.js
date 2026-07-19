// Pure gameplay simulation functions shared by Exhibition (engine.js) and
// RetroBall (retroball.js). Nothing here touches the DOM or localStorage.
window.WB = window.WB || {};

WB.Sim = (function () {
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function weightedPick(weights, rng) {
    // weights: { key: number }
    const entries = Object.entries(weights).filter(([, w]) => w > 0);
    const total = entries.reduce((s, [, w]) => s + w, 0);
    let roll = rng.next() * total;
    for (const [key, w] of entries) {
      if (roll < w) return key;
      roll -= w;
    }
    return entries.length ? entries[entries.length - 1][0] : null;
  }

  // ---- Pitch location ----
  // targetZone: 0-8 (3x3 grid, row-major). intentionalBallChance: 0-1, used by
  // AI pitchers that are nibbling/pitching around a dangerous hitter.
  function resolvePitchActual(targetZone, control, rng, intentionalBallChance) {
    const missChance = clamp(0.42 - control * 0.0038, 0.05, 0.4) + (intentionalBallChance || 0);
    const inZone = rng.next() >= missChance;
    return { zone: targetZone, inZone };
  }

  // ---- Contact quality ----
  // timingQuality: 'perfect' | 'good' | 'ok' | 'miss' | 'none' (none = took the pitch)
  function resolveContact(timingQuality, inZone, batterContact, rng) {
    if (timingQuality === 'none') return inZone ? 'strike-looking' : 'ball';
    if (timingQuality === 'miss') return rng.next() < 0.8 ? 'miss' : 'foul';

    const contactBonus = (batterContact - 50) / 480; // -0.06..0.09
    let weights;
    switch (timingQuality) {
      case 'perfect':
        weights = { perfect: 0.42 + contactBonus, solid: 0.4, foul: 0.12, weak: 0.06, miss: 0 };
        break;
      case 'good':
        weights = { solid: 0.32 + contactBonus, foul: 0.28, weak: 0.26, perfect: 0.08, miss: 0.06 };
        break;
      case 'ok':
      default:
        weights = { foul: 0.38, weak: 0.28, miss: 0.24, solid: 0.1, perfect: 0 };
        break;
    }
    if (!inZone) {
      // Chasing a pitch out of the zone: much harder to square up.
      weights = {
        perfect: (weights.perfect || 0) * 0.25,
        solid: (weights.solid || 0) * 0.35,
        foul: (weights.foul || 0) * 1.3,
        weak: (weights.weak || 0) * 1.2,
        miss: (weights.miss || 0) * 1.6 + 0.15,
      };
    }
    return weightedPick(weights, rng);
  }

  // ---- Batted ball outcome ----
  function resolveBattedBall(contactQuality, batterPower, batterSpeed, rng) {
    const powerMult = clamp(batterPower / 58, 0.45, 1.9);
    const speedMult = clamp(batterSpeed / 55, 0.5, 1.8);

    let weights;
    if (contactQuality === 'weak') {
      weights = {
        groundout: 0.42, popout: 0.18, flyout: 0.14,
        infield_single: 0.14 * speedMult, single: 0.1,
      };
    } else if (contactQuality === 'solid') {
      weights = {
        single: 0.36, groundout: 0.17, flyout: 0.15, lineout: 0.1,
        double: 0.13, triple: 0.02 * speedMult, homerun: 0.02 * powerMult,
      };
    } else { // perfect
      weights = {
        homerun: 0.28 * powerMult, double: 0.2, single: 0.19,
        triple: 0.05 * speedMult, lineout: 0.11, flyout: 0.09, groundout: 0.05,
      };
    }
    const outcome = weightedPick(weights, rng);
    const isOut = ['groundout', 'popout', 'flyout', 'lineout'].includes(outcome);
    return { outcome, isOut, isHit: !isOut };
  }

  // ---- Baserunning ----
  // bases: [runnerOrNull, runnerOrNull, runnerOrNull] where runner = {speed, id}
  function advanceRunners(bases, outcome, batter, outsBefore, rng) {
    const b = bases.slice();
    let runs = 0;
    const scoredIds = [];
    let outsAdded = 0;
    let doublePlay = false;
    let sacFly = false;

    function score(runner) {
      if (!runner) return;
      runs++;
      scoredIds.push(runner.id);
    }

    switch (outcome) {
      case 'infield_single':
      case 'single': {
        score(b[2]); b[2] = null;
        if (b[1]) {
          const scores = b[1].speed >= 35 || outsBefore === 2 || rng.next() < 0.55;
          if (scores) { score(b[1]); b[1] = null; } else { b[2] = b[1]; b[1] = null; }
        }
        if (b[0]) {
          const toThird = b[0].speed >= 70 && (outsBefore === 2 || rng.next() < 0.4);
          if (toThird && !b[2]) { b[2] = b[0]; b[0] = null; }
          else { b[1] = b[0]; b[0] = null; }
        }
        b[0] = { speed: batter.speed, id: batter.id };
        break;
      }
      case 'double': {
        score(b[2]); b[2] = null;
        score(b[1]); b[1] = null;
        if (b[0]) {
          const scores = b[0].speed >= 75 || outsBefore === 2;
          if (scores) { score(b[0]); } else { b[2] = b[0]; }
          b[0] = null;
        }
        b[1] = { speed: batter.speed, id: batter.id };
        break;
      }
      case 'triple': {
        score(b[2]); score(b[1]); score(b[0]);
        b[0] = null; b[1] = null; b[2] = { speed: batter.speed, id: batter.id };
        break;
      }
      case 'homerun': {
        score(b[2]); score(b[1]); score(b[0]);
        b[0] = null; b[1] = null; b[2] = null;
        score({ id: batter.id });
        break;
      }
      case 'groundout': {
        outsAdded = 1;
        if (b[0] && outsBefore < 2) {
          const dpChance = clamp(0.45 - batter.speed * 0.004, 0.1, 0.45);
          if (rng.next() < dpChance) {
            doublePlay = true;
            outsAdded = 2;
            b[0] = null;
          }
        }
        break;
      }
      case 'flyout': {
        outsAdded = 1;
        if (b[2] && outsBefore < 2) {
          sacFly = true;
          score(b[2]); b[2] = null;
        }
        break;
      }
      case 'popout':
      case 'lineout': {
        outsAdded = 1;
        break;
      }
      case 'strikeout': {
        outsAdded = 1;
        break;
      }
      default:
        break;
    }

    return { bases: b, runs, scoredIds, outsAdded: outsAdded || 0, doublePlay, sacFly };
  }

  // ---- Pitch types (shared timing config for render.js swing meter + engine classification) ----
  const PITCH_TYPES = {
    fastball: { label: 'Fastball', duration: 900, perfectWindow: 90, goodWindow: 180, okWindow: 320 },
    curve: { label: 'Curveball', duration: 1150, perfectWindow: 80, goodWindow: 160, okWindow: 300 },
    change: { label: 'Changeup', duration: 1400, perfectWindow: 100, goodWindow: 200, okWindow: 340 },
  };

  function classifyTiming(offsetMsAbs, pitchType) {
    const cfg = PITCH_TYPES[pitchType] || PITCH_TYPES.fastball;
    const a = Math.abs(offsetMsAbs);
    if (a <= cfg.perfectWindow) return 'perfect';
    if (a <= cfg.goodWindow) return 'good';
    if (a <= cfg.okWindow) return 'ok';
    return 'miss';
  }

  return {
    clamp, weightedPick, resolvePitchActual, resolveContact, resolveBattedBall, advanceRunners,
    PITCH_TYPES, classifyTiming,
  };
})();
