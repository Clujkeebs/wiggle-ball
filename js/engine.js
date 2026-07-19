// Exhibition mode game engine — a full 3-inning game with lineups, box score,
// and both player-batting and player-pitching plate appearances.
window.WB = window.WB || {};

WB.Engine = (function () {
  const Sim = WB.Sim;
  let state = null;

  function freshBattingLine() { return { ab: 0, h: 0, r: 0, rbi: 0, hr: 0, bb: 0, so: 0 }; }
  function freshPitchingLine() { return { outs: 0, h: 0, bb: 0, so: 0, r: 0, hr: 0 }; }

  function makeTeamState(team) {
    return {
      team,
      lineupIndex: 0,
      lines: team.batters.reduce((acc, b) => { acc[b.order] = freshBattingLine(); return acc; }, {}),
      pitching: freshPitchingLine(),
    };
  }

  function start(playerTeamId, opts) {
    opts = opts || {};
    WB.RNG.seed((Date.now() ^ WB.hashString(playerTeamId)) >>> 0);
    const playerTeam = WB.Teams.byId(playerTeamId);
    const others = WB.Teams.all().filter((t) => t.id !== playerTeamId);
    const cpuTeam = opts.cpuTeamId ? WB.Teams.byId(opts.cpuTeamId) : WB.RNG.pick(others);

    const playerIsHome = WB.RNG.chance(0.5);

    state = {
      mode: 'exhibition',
      playerTeamId,
      cpuTeamId: cpuTeam.id,
      playerSide: playerIsHome ? 'home' : 'away',
      away: makeTeamState(playerIsHome ? cpuTeam : playerTeam),
      home: makeTeamState(playerIsHome ? playerTeam : cpuTeam),
      inning: 1,
      maxInnings: 3,
      half: 'top',
      outs: 0,
      balls: 0,
      strikes: 0,
      bases: [null, null, null],
      score: { away: 0, home: 0 },
      linescore: { away: [], home: [] },
      log: [],
      gameOver: false,
      winner: null,
      pendingPitch: null,
      pendingPitchCall: null,
      flags: {
        homeRunsByPlayer: 0,
        grandSlam: false,
        opponentHits: 0,
        opponentWalks: 0,
        playerHits: 0,
      },
      inningRunsAcc: 0,
    };
    return state;
  }

  function get() { return state; }

  function battingSide() { return state.half === 'top' ? 'away' : 'home'; }
  function pitchingSide() { return state.half === 'top' ? 'home' : 'away'; }
  function isPlayerBattingNow() { return battingSide() === state.playerSide; }

  function currentBatter() {
    const side = battingSide();
    const ts = state[side];
    return ts.team.batters[ts.lineupIndex % ts.team.batters.length];
  }
  function currentPitcher() {
    const ts = state[pitchingSide()];
    return ts.team.pitcher;
  }

  function log(msg, cls) {
    state.log.push({ msg, cls: cls || '' });
    if (state.log.length > 60) state.log.shift();
  }

  // ---------------------------------------------------------------------
  // Pitch AI: CPU pitching to human batter
  // ---------------------------------------------------------------------
  function buildPendingPitch(x, y, inZone, type) {
    const flight = Sim.makePitchFlight(type, WB.RNG);
    return { x, y, inZone, type, ...flight, duration: Sim.PITCH_TYPES[type].duration };
  }

  function cpuChoosePitch(pitcher) {
    const target = Sim.aiPitchTarget(WB.RNG);
    const stuff = pitcher.stuff;
    const typeWeights = {
      fastball: 0.55 - stuff * 0.0018,
      curve: 0.22 + stuff * 0.0012,
      change: 0.2 + stuff * 0.0012,
    };
    const type = Sim.weightedPick(typeWeights, WB.RNG);
    const intentionalBallChance = (state.strikes === 2 && state.balls < 3) ? 0.16 : 0.04;
    return { x: target.x, y: target.y, type, intentionalBallChance };
  }

  // Called by UI to get the pitch the CPU is about to throw the human batter.
  function cpuPitchForPlayerBatting() {
    const pitcher = currentPitcher();
    const { x, y, type, intentionalBallChance } = cpuChoosePitch(pitcher);
    const actual = Sim.resolvePitchXY(x, y, pitcher.control, WB.RNG, intentionalBallChance);
    state.pendingPitch = buildPendingPitch(actual.x, actual.y, actual.inZone, type);
    return state.pendingPitch;
  }

  // UI calls this once the player swings (timingQuality) or takes ('none').
  function resolvePlayerSwing(timingQuality) {
    const pitch = state.pendingPitch;
    const batter = currentBatter();
    const contact = Sim.resolveContact(timingQuality, pitch.inZone, batter.contact, WB.RNG);
    return applyContactResult(contact, 'player-bat');
  }

  // ---------------------------------------------------------------------
  // Human pitching to CPU batter
  // ---------------------------------------------------------------------
  function pitchSelected(targetX, targetY, pitchType) {
    const pitcher = currentPitcher();
    const batter = currentBatter();
    const actual = Sim.resolvePitchXY(targetX, targetY, pitcher.control, WB.RNG, 0);
    state.pendingPitch = buildPendingPitch(actual.x, actual.y, actual.inZone, pitchType);

    // CPU batter decision: swing or take.
    let swingProb;
    if (actual.inZone) {
      swingProb = 0.66 + (state.strikes === 2 ? 0.16 : 0) + (batter.power - 50) * 0.001;
    } else {
      swingProb = 0.24 - (state.balls === 3 ? 0.12 : 0) + Math.max(0, (50 - batter.contact)) * 0.003;
    }
    swingProb = Sim.clamp(swingProb, 0.05, 0.95);
    const swings = WB.RNG.chance(swingProb);

    let timingQuality = 'none';
    if (swings) {
      let skillDiff = batter.contact - pitcher.stuff;
      if (pitchType === 'change') skillDiff -= 14;
      else if (pitchType === 'curve') skillDiff -= 7;
      if (!actual.inZone) skillDiff -= 18;
      skillDiff += (WB.RNG.next() - 0.5) * 30; // luck/noise

      if (skillDiff >= 18) timingQuality = 'perfect';
      else if (skillDiff >= -5) timingQuality = 'good';
      else if (skillDiff >= -28) timingQuality = 'ok';
      else timingQuality = 'miss';
    }

    const contact = Sim.resolveContact(timingQuality, actual.inZone, batter.contact, WB.RNG);
    return applyContactResult(contact, 'player-pitch');
  }

  // ---------------------------------------------------------------------
  // Shared plate-appearance resolution
  // ---------------------------------------------------------------------
  function applyContactResult(contact, source) {
    const battingKey = battingSide();
    const pitchingKey = pitchingSide();
    const batter = currentBatter();
    const bLine = state[battingKey].lines[batter.order];
    const pLine = state[pitchingKey].pitching;
    const battingIsPlayer = battingKey === state.playerSide;

    const result = { contact, source, events: [], batter: batter.name, endOfPA: false };

    if (contact === 'ball') {
      state.balls++;
      result.events.push('Ball');
      if (state.balls >= 4) {
        walk(bLine, pLine, batter);
        result.events.push(`${batter.name} draws a walk.`);
        result.endOfPA = true;
      }
    } else if (contact === 'strike-looking' || contact === 'miss') {
      state.strikes++;
      result.events.push(contact === 'miss' ? 'Swinging strike' : 'Called strike');
      if (state.strikes >= 3) {
        strikeout(bLine, pLine, batter, battingIsPlayer);
        result.events.push(`${batter.name} strikes out.`);
        result.endOfPA = true;
      }
    } else if (contact === 'foul') {
      if (state.strikes < 2) state.strikes++;
      result.events.push('Foul ball');
    } else {
      // Ball in play: weak / solid / perfect
      const batted = Sim.resolveBattedBall(contact, batter.power, batter.speed, WB.RNG);
      result.battedOutcome = batted.outcome;
      bLine.ab++;

      const runnerId = batter.name;
      const before = state.bases.map((r) => r);
      const outsBefore = state.outs;
      const adv = Sim.advanceRunners(state.bases, batted.outcome, { speed: batter.speed, id: runnerId }, outsBefore, WB.RNG);
      state.bases = adv.bases;
      state.outs += adv.outsAdded;
      result.basesBefore = before.map((r) => !!r);

      if (batted.isHit) {
        bLine.h++;
        if (['single', 'infield_single'].includes(batted.outcome)) result.hitLabel = 'Single';
        else if (batted.outcome === 'double') result.hitLabel = 'Double';
        else if (batted.outcome === 'triple') result.hitLabel = 'Triple';
        else if (batted.outcome === 'homerun') { result.hitLabel = 'Home Run'; bLine.hr++; }
        pLine.h++;
        if (battingIsPlayer) state.flags.playerHits++; else state.flags.opponentHits++;
      } else {
        result.outLabel = { groundout: 'Groundout', popout: 'Pop out', flyout: 'Fly out', lineout: 'Line out' }[batted.outcome] || 'Out';
        if (adv.doublePlay) result.outLabel = 'Double Play';
      }

      if (adv.runs > 0) {
        state.score[battingKey] += adv.runs;
        state.inningRunsAcc += adv.runs;
        pLine.r += adv.runs;
        bLine.rbi += adv.runs;
        if (battingIsPlayer && batted.outcome === 'homerun') {
          state.flags.homeRunsByPlayer++;
          const loaded = before[0] && before[1] && before[2];
          if (loaded) state.flags.grandSlam = true;
        }
      }

      result.runsOnPlay = adv.runs;
      result.basesAfter = state.bases.map((r) => !!r);
      result.outsAdded = adv.outsAdded;
      result.sacFly = adv.sacFly;
      result.endOfPA = true;
    }

    if (result.endOfPA) {
      state.balls = 0;
      state.strikes = 0;
      state[battingKey].lineupIndex++;
    }

    checkHalfInningEnd();
    checkWalkoff();
    return result;
  }

  function walk(bLine, pLine, batter) {
    bLine.bb++;
    pLine.bb++;
    const battingKey = battingSide();
    const battingIsPlayer = battingKey === state.playerSide;
    if (!battingIsPlayer) state.flags.opponentWalks++;
    // force advance
    const b = state.bases;
    if (b[0] && b[1] && b[2]) {
      state.score[battingKey] += 1;
      state.inningRunsAcc += 1;
      pLine.r += 1;
      bLine.rbi += 1;
      b[2] = b[1]; b[1] = b[0]; b[0] = { speed: batter.speed, id: batter.name };
    } else if (b[0] && b[1]) {
      b[2] = b[1]; b[1] = b[0]; b[0] = { speed: batter.speed, id: batter.name };
    } else if (b[0]) {
      b[1] = b[0]; b[0] = { speed: batter.speed, id: batter.name };
    } else {
      b[0] = { speed: batter.speed, id: batter.name };
    }
  }

  function strikeout(bLine, pLine, batter, battingIsPlayer) {
    bLine.ab++;
    bLine.so++;
    pLine.so++;
    pLine.outs++;
    state.outs++;
  }

  function checkHalfInningEnd() {
    if (state.outs < 3) return;
    // record runs for this half-inning into linescore
    const key = battingSide();
    state.linescore[key].push(state.inningRunsAcc);
    state.inningRunsAcc = 0;
    state.outs = 0;
    state.balls = 0;
    state.strikes = 0;
    state.bases = [null, null, null];

    if (state.half === 'top') {
      if (state.inning >= state.maxInnings && state.score.home > state.score.away) {
        finishGame('home-lead-no-need-to-bat');
        return;
      }
      state.half = 'bottom';
      log(`--- Bottom of inning ${state.inning} ---`);
    } else {
      if (state.inning >= state.maxInnings) {
        if (state.score.home !== state.score.away) { finishGame('regulation'); return; }
        state.maxInnings++;
        state.inning++;
        state.half = 'top';
        log(`--- Extra innings! Top of inning ${state.inning} ---`);
      } else {
        state.inning++;
        state.half = 'top';
        log(`--- Top of inning ${state.inning} ---`);
      }
    }
  }

  function checkWalkoff() {
    if (state.gameOver) return;
    if (state.half === 'bottom' && state.inning >= state.maxInnings && state.score.home > state.score.away) {
      finishGame('walkoff');
    }
  }

  function finishGame(reason) {
    state.gameOver = true;
    // pad linescores to equal length for display purposes only
    state.finishReason = reason;
    const playerScore = state.score[state.playerSide];
    const cpuKey = state.playerSide === 'home' ? 'away' : 'home';
    const cpuScore = state.score[cpuKey];
    state.winner = playerScore === cpuScore ? 'tie' : (playerScore > cpuScore ? 'player' : 'cpu');
  }

  function summary() {
    const playerKey = state.playerSide;
    const cpuKey = playerKey === 'home' ? 'away' : 'home';
    const win = state.winner === 'player';
    return {
      mode: 'exhibition',
      teamId: state.playerTeamId,
      opponentTeamId: state.cpuTeamId,
      win,
      tie: state.winner === 'tie',
      runsFor: state.score[playerKey],
      runsAgainst: state.score[cpuKey],
      hits: state.flags.playerHits,
      homeRuns: state.flags.homeRunsByPlayer,
      grandSlam: state.flags.grandSlam,
      shutout: state.score[cpuKey] === 0,
      noHitter: state.flags.opponentHits === 0 && state.flags.opponentWalks === 0,
      strikeoutsThrown: state[playerKey].pitching.so,
    };
  }

  return {
    start, get,
    battingSide, pitchingSide, isPlayerBattingNow,
    currentBatter, currentPitcher,
    cpuPitchForPlayerBatting, resolvePlayerSwing,
    pitchSelected,
    log,
    summary,
  };
})();
