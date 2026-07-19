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

  // ---- Pitch location (continuous, SNES-style) ----
  // The strike zone spans normalized coordinates x,y in [-1, 1]. Cursors/targets
  // may range further out ([-CURSOR_LIMIT, CURSOR_LIMIT]) to represent pitches
  // clearly out of the zone (balls) that a batter might still chase.
  const ZONE_HALF = 1;
  const CURSOR_LIMIT = 1.6;

  function clampCoord(v) { return clamp(v, -CURSOR_LIMIT, CURSOR_LIMIT); }

  // targetX/targetY: where the pitcher (AI or player) aimed, in normalized coords.
  // control: 0-100 pitcher stat — better control means the actual pitch lands
  // closer to the aim point. intentionalBallChance: 0-1, used by AI pitchers
  // nibbling/pitching around a dangerous hitter (nudges the pitch just outside).
  function resolvePitchXY(targetX, targetY, control, rng, intentionalBallChance) {
    const jitterScale = clamp(0.55 - control * 0.0045, 0.05, 0.5);
    let x = targetX + (rng.next() - 0.5) * 2 * jitterScale;
    let y = targetY + (rng.next() - 0.5) * 2 * jitterScale;
    if (intentionalBallChance && rng.next() < intentionalBallChance) {
      const side = rng.pick(['x+', 'x-', 'y+', 'y-']);
      if (side === 'x+') x = 1.05 + rng.next() * 0.4;
      else if (side === 'x-') x = -1.05 - rng.next() * 0.4;
      else if (side === 'y+') y = 1.05 + rng.next() * 0.4;
      else y = -1.05 - rng.next() * 0.4;
    }
    x = clampCoord(x); y = clampCoord(y);
    const inZone = Math.abs(x) <= ZONE_HALF && Math.abs(y) <= ZONE_HALF;
    return { x, y, inZone };
  }

  // Random aim target for the CPU pitcher AI — biased toward the edges/corners
  // of the zone since the fat middle gets crushed.
  function aiPitchTarget(rng) {
    let x, y;
    do {
      x = (rng.next() * 2 - 1) * 0.95;
      y = (rng.next() * 2 - 1) * 0.95;
    } while (Math.abs(x) < 0.28 && Math.abs(y) < 0.28 && rng.next() < 0.7);
    return { x, y };
  }

  // Per-pitch flight-path flavor: how much it curves/breaks and where it's
  // released from. Called once when a pitch is thrown; the result is stored on
  // the pending-pitch object and consumed every animation frame by pitchPathPosition.
  const CURVE_AMPLITUDE = { fastball: 0.1, curve: 0.5, change: 0.22 };
  function makePitchFlight(pitchType, rng) {
    const amp = CURVE_AMPLITUDE[pitchType] || 0.1;
    const sign = rng.next() < 0.5 ? 1 : -1;
    return {
      curveAmp: sign * amp * (0.7 + rng.next() * 0.6),
      releaseX: (rng.next() - 0.5) * 0.16,
    };
  }

  // Ball position at normalized flight-time t (0 = release, 1 = crosses the plate).
  // pending must have {x, y, curveAmp, releaseX}.
  function pitchPathPosition(pending, t) {
    const releaseY = 1.35;
    const bx = pending.releaseX + (pending.x - pending.releaseX) * t;
    const by = releaseY + (pending.y - releaseY) * t;
    const curve = pending.curveAmp * Math.sin(t * Math.PI);
    return { x: bx + curve, y: by };
  }

  // Combines how close the batter's cursor was to the ball (spatialDist, in the
  // same normalized units as the zone) with swing timing to classify contact.
  function classifySwing(spatialDist, timingOffsetMs, pitchType) {
    const cfg = PITCH_TYPES[pitchType] || PITCH_TYPES.fastball;
    const absT = Math.abs(timingOffsetMs);
    if (absT > cfg.okWindow) return 'miss';
    const timingAcc = clamp(1 - absT / cfg.okWindow, 0, 1);
    const spatialAcc = clamp(1 - spatialDist / 1.3, 0, 1);
    const combined = spatialAcc * (0.3 + 0.7 * timingAcc);
    if (combined >= 0.68) return 'perfect';
    if (combined >= 0.42) return 'good';
    if (combined >= 0.16) return 'ok';
    return 'miss';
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

  // ---- Pitch types (shared flight-time config for render.js + engine classification) ----
  const PITCH_TYPES = {
    fastball: { label: 'Fastball', duration: 950, perfectWindow: 90, goodWindow: 190, okWindow: 380 },
    curve: { label: 'Curveball', duration: 1200, perfectWindow: 85, goodWindow: 170, okWindow: 360 },
    change: { label: 'Changeup', duration: 1450, perfectWindow: 110, goodWindow: 220, okWindow: 400 },
  };

  return {
    clamp, weightedPick, resolveContact, resolveBattedBall, advanceRunners,
    ZONE_HALF, CURSOR_LIMIT, clampCoord,
    resolvePitchXY, aiPitchTarget, makePitchFlight, pitchPathPosition, classifySwing,
    PITCH_TYPES,
  };
})();
