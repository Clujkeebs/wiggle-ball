// RetroBall — the "simple mode". No lineups, no fielding, no team pick: just
// grab a bat and see how many runs you can push across before 9 outs (3 quick
// innings) against a CPU pitcher who ramps up in difficulty every pitch.
window.WB = window.WB || {};

WB.RetroBall = (function () {
  const Sim = WB.Sim;
  let state = null;

  const YOU = { contact: 58, power: 52, speed: 58 };

  function start() {
    WB.RNG.seed(Date.now() >>> 0);
    state = {
      mode: 'retroball',
      outs: 0,
      outsTotal: 9,
      balls: 0,
      strikes: 0,
      bases: [null, null, null],
      runs: 0,
      hits: 0,
      homeRuns: 0,
      grandSlam: false,
      strikeouts: 0,
      walks: 0,
      pitchNumber: 0,
      log: [],
      gameOver: false,
      pendingPitch: null,
    };
    return state;
  }

  function get() { return state; }

  function currentInning() { return Math.min(state.outsTotal / 3, Math.floor(state.outs / 3) + 1); }

  function log(msg) {
    state.log.push({ msg, cls: '' });
    if (state.log.length > 60) state.log.shift();
  }

  function difficultyFactor() {
    // Ramps from 1.0 to ~0.72 over the course of the run (faster/tighter windows).
    return Sim.clamp(1 - state.pitchNumber * 0.012, 0.72, 1);
  }

  function nextPitch() {
    state.pitchNumber++;
    const control = Sim.clamp(52 + state.pitchNumber * 1.1, 52, 88);
    const stuff = Sim.clamp(45 + state.pitchNumber * 1.4, 45, 92);
    const target = Sim.aiPitchTarget(WB.RNG);
    const typeWeights = { fastball: 0.55 - stuff * 0.0018, curve: 0.22 + stuff * 0.0012, change: 0.2 + stuff * 0.0012 };
    const type = Sim.weightedPick(typeWeights, WB.RNG);
    const actual = Sim.resolvePitchXY(target.x, target.y, control, WB.RNG, 0.05);
    const flight = Sim.makePitchFlight(type, WB.RNG);
    const difficulty = difficultyFactor();
    state.pendingPitch = {
      x: actual.x, y: actual.y, inZone: actual.inZone, type, ...flight,
      duration: Sim.PITCH_TYPES[type].duration * difficulty,
      difficulty,
    };
    return state.pendingPitch;
  }

  function resolveSwing(timingQuality) {
    const pitch = state.pendingPitch;
    const contact = Sim.resolveContact(timingQuality, pitch.inZone, YOU.contact, WB.RNG);
    const result = { contact, events: [], endOfPA: false };

    if (contact === 'ball') {
      state.balls++;
      result.events.push('Ball');
      if (state.balls >= 4) {
        walkAdvance();
        result.events.push('Walk!');
        result.endOfPA = true;
      }
    } else if (contact === 'strike-looking' || contact === 'miss') {
      state.strikes++;
      result.events.push(contact === 'miss' ? 'Swinging strike' : 'Called strike');
      if (state.strikes >= 3) {
        state.outs++;
        state.strikeouts++;
        result.events.push('Strikeout.');
        result.endOfPA = true;
        result.outsAdded = 1;
      }
    } else if (contact === 'foul') {
      if (state.strikes < 2) state.strikes++;
      result.events.push('Foul ball');
    } else {
      const batted = Sim.resolveBattedBall(contact, YOU.power, YOU.speed, WB.RNG);
      result.battedOutcome = batted.outcome;
      const before = state.bases.map((r) => r);
      const outsBefore = state.outs;
      const adv = Sim.advanceRunners(state.bases, batted.outcome, { speed: YOU.speed, id: 'you' }, outsBefore, WB.RNG);
      state.bases = adv.bases;
      state.outs += adv.outsAdded;
      result.basesBefore = before.map((r) => !!r);

      if (batted.isHit) {
        state.hits++;
        if (['single', 'infield_single'].includes(batted.outcome)) result.hitLabel = 'Single';
        else if (batted.outcome === 'double') result.hitLabel = 'Double';
        else if (batted.outcome === 'triple') result.hitLabel = 'Triple';
        else if (batted.outcome === 'homerun') {
          result.hitLabel = 'Home Run';
          state.homeRuns++;
          if (before[0] && before[1] && before[2]) state.grandSlam = true;
        }
      } else {
        result.outLabel = { groundout: 'Groundout', popout: 'Pop out', flyout: 'Fly out', lineout: 'Line out' }[batted.outcome] || 'Out';
        if (adv.doublePlay) result.outLabel = 'Double Play';
      }

      if (adv.runs > 0) state.runs += adv.runs;
      result.runsOnPlay = adv.runs;
      result.basesAfter = state.bases.map((r) => !!r);
      result.outsAdded = adv.outsAdded;
      result.endOfPA = true;
    }

    if (result.endOfPA) { state.balls = 0; state.strikes = 0; }
    if (state.outs >= state.outsTotal) { state.gameOver = true; state.bases = [null, null, null]; }
    return result;
  }

  function walkAdvance() {
    state.walks++;
    const b = state.bases;
    if (b[0] && b[1] && b[2]) { state.runs += 1; b[2] = b[1]; b[1] = b[0]; b[0] = { speed: YOU.speed, id: 'you' }; }
    else if (b[0] && b[1]) { b[2] = b[1]; b[1] = b[0]; b[0] = { speed: YOU.speed, id: 'you' }; }
    else if (b[0]) { b[1] = b[0]; b[0] = { speed: YOU.speed, id: 'you' }; }
    else { b[0] = { speed: YOU.speed, id: 'you' }; }
  }

  function summary() {
    return {
      mode: 'retroball',
      win: true,
      runsFor: state.runs,
      hits: state.hits,
      homeRuns: state.homeRuns,
      grandSlam: state.grandSlam,
    };
  }

  return { start, get, currentInning, nextPitch, resolveSwing, difficultyFactor, log, summary };
})();
