// Screen management + DOM wiring + the interactive at-bat loop.
window.WB = window.WB || {};

WB.UI = (function () {
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  let selectedTeamId = null;
  let gameMode = null; // 'exhibition' | 'retroball'
  let activeSwing = null;
  let colorsCache = null;

  // ----------------------------------------------------------------
  // Screen navigation
  // ----------------------------------------------------------------
  function showScreen(id) {
    $$('.screen').forEach((s) => s.classList.remove('active'));
    const el = document.getElementById(id);
    if (el) el.classList.add('active');
    window.scrollTo(0, 0);
  }

  function gotoTitle() {
    WB.Render.stopAnim();
    updateSaveSummary();
    showScreen('screen-title');
  }

  function updateSaveSummary() {
    const s = WB.Storage.get();
    const totalGames = s.profile.gamesPlayed + s.retroball.timesPlayed;
    const unlocked = Object.keys(s.achievements).length;
    const total = WB.Achievements.list().length;
    const el = $('#save-summary');
    if (!el) return;
    if (totalGames === 0) {
      el.textContent = 'No save data yet — play a game to start your career.';
    } else {
      el.textContent = `Career: ${s.profile.wins}-${s.profile.losses} · RetroBall best: ${s.retroball.highScore} runs · ${unlocked}/${total} achievements`;
    }
  }

  function resetSave() {
    if (!confirm('Erase all saved progress, stats, and achievements? This cannot be undone.')) return;
    WB.Storage.reset();
    updateSaveSummary();
    toast('Save data erased.');
  }

  // ----------------------------------------------------------------
  // Exhibition setup / team select
  // ----------------------------------------------------------------
  function renderTeamGrid() {
    const grid = $('#team-select-grid');
    grid.innerHTML = '';
    WB.Teams.all().forEach((team) => {
      const card = document.createElement('div');
      card.className = 'team-card' + (team.id === selectedTeamId ? ' selected' : '');
      card.innerHTML = `
        <div class="swatch" style="background:${team.primary}"></div>
        <div class="tname">${team.name}</div>
        <div class="tabbr">${team.abbr}</div>
      `;
      card.addEventListener('click', () => {
        selectedTeamId = team.id;
        renderTeamGrid();
        renderTeamPreview(team);
        $('#btn-start-exhibition').disabled = false;
      });
      grid.appendChild(card);
    });
  }

  function renderTeamPreview(team) {
    const box = $('#team-preview');
    box.hidden = false;
    const rows = team.batters.map((b) => `
      <tr><td>${b.pos}</td><td>${b.name}</td><td>${b.contact}</td><td>${b.power}</td><td>${b.speed}</td></tr>
    `).join('');
    box.innerHTML = `
      <h4>${team.name} (${team.abbr})</h4>
      <table class="roster-table">
        <thead><tr><th>Pos</th><th>Name</th><th>CON</th><th>PWR</th><th>SPD</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <p style="margin:10px 0 0;color:var(--ink-dim)">Pitcher: <b style="color:var(--ink)">${team.pitcher.name}</b> &middot; CTRL ${team.pitcher.control} &middot; STUFF ${team.pitcher.stuff}</p>
    `;
  }

  function gotoExhibitionSetup() {
    selectedTeamId = null;
    $('#btn-start-exhibition').disabled = true;
    $('#team-preview').hidden = true;
    renderTeamGrid();
    showScreen('screen-exsetup');
  }

  // ----------------------------------------------------------------
  // RetroBall setup
  // ----------------------------------------------------------------
  function gotoRetroBallSetup() {
    const s = WB.Storage.get();
    $('#rb-best-summary').innerHTML = `
      <span>High Score: <b>${s.retroball.highScore} runs</b></span>
      <span>Runs (career): <b>${s.retroball.totalRuns}</b></span>
      <span>Best HR in a run: <b>${s.retroball.bestHR}</b></span>
      <span>Times Played: <b>${s.retroball.timesPlayed}</b></span>
    `;
    showScreen('screen-rbsetup');
  }

  // ----------------------------------------------------------------
  // Stats / achievements screen
  // ----------------------------------------------------------------
  function gotoStats() {
    const s = WB.Storage.get();
    const p = s.profile;
    const winPct = p.gamesPlayed ? Math.round((p.wins / p.gamesPlayed) * 100) : 0;
    const tiles = [
      ['Exhibition Games', p.gamesPlayed],
      ['Record', `${p.wins}-${p.losses}`],
      ['Win %', `${winPct}%`],
      ['Best Win Streak', p.winStreakBest],
      ['Career Hits', p.careerHits],
      ['Career HR', p.careerHR],
      ['Career Runs', p.careerRuns],
      ['Shutouts Thrown', p.shutoutsThrown],
      ['RetroBall Best', `${s.retroball.highScore} runs`],
      ['RetroBall Games', s.retroball.timesPlayed],
    ];
    $('#career-stats-grid').innerHTML = tiles.map(([lbl, val]) => `
      <div class="stat-tile"><div class="val">${val}</div><div class="lbl">${lbl}</div></div>
    `).join('');

    const list = WB.Achievements.list();
    $('#achievements-grid').innerHTML = list.map((a) => {
      const unlocked = !!s.achievements[a.id];
      return `
        <div class="achv-card ${unlocked ? 'unlocked' : ''}">
          <div class="achv-icon">${unlocked ? a.icon : '🔒'}</div>
          <div>
            <div class="achv-name">${a.name}</div>
            <div class="achv-desc">${a.desc}</div>
          </div>
        </div>
      `;
    }).join('');

    showScreen('screen-stats');
  }

  // ----------------------------------------------------------------
  // Toasts
  // ----------------------------------------------------------------
  function toast(msg) {
    const t = document.createElement('div');
    t.className = 'toast';
    t.textContent = msg;
    $('#toast-container').appendChild(t);
    setTimeout(() => t.remove(), 3100);
  }

  function announceAchievements(unlocked) {
    if (!unlocked.length) return;
    WB.Audio.achievement();
    unlocked.forEach((a, i) => {
      setTimeout(() => toast(`🏅 Achievement Unlocked: ${a.name}`), i * 900);
    });
  }

  // ----------------------------------------------------------------
  // Shared: swing meter
  // ----------------------------------------------------------------
  function armSwingMeter(duration, onResolved) {
    disarmSwingMeter();
    const start = performance.now();
    activeSwing = { start, duration, resolved: false, onResolved };
    activeSwing.timeoutId = setTimeout(() => {
      if (activeSwing && !activeSwing.resolved) {
        activeSwing.resolved = true;
        onResolved(null);
      }
    }, duration + 260);
    animateMeter();
  }

  function disarmSwingMeter() {
    if (activeSwing) {
      clearTimeout(activeSwing.timeoutId);
      activeSwing = null;
    }
  }

  function triggerSwing() {
    if (!activeSwing || activeSwing.resolved) return;
    activeSwing.resolved = true;
    clearTimeout(activeSwing.timeoutId);
    const elapsed = performance.now() - activeSwing.start;
    const offset = elapsed - activeSwing.duration / 2;
    activeSwing.onResolved(offset);
  }

  function animateMeter() {
    const marker = $('#swing-marker');
    if (!marker || !activeSwing) return;
    const s = activeSwing;
    function frame(now) {
      if (!activeSwing || activeSwing !== s) return;
      const t = Math.min(1, (now - s.start) / s.duration);
      marker.style.left = `${t * 100}%`;
      if (t < 1 && !s.resolved) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  function buildSwingMeterHTML(goodPct) {
    return `
      <div class="swing-meter-wrap">
        <div class="swing-meter-track">
          <div class="swing-meter-zone" style="left:${50 - goodPct / 2}%;width:${goodPct}%"></div>
          <div class="swing-meter-marker" id="swing-marker" style="left:0%"></div>
        </div>
      </div>
      <button class="big-action-btn" id="swing-btn">Swing!</button>
      <p class="hint-text">Press SPACE or tap SWING when the marker crosses the bright zone.</p>
    `;
  }

  function buildZoneGridHTML(interactive) {
    let cells = '';
    for (let i = 0; i < 9; i++) {
      cells += `<div class="zone-cell" data-zone="${i}" ${interactive ? '' : 'style="pointer-events:none"'}></div>`;
    }
    return `<div class="zone-grid" id="zone-grid">${cells}</div>`;
  }

  function flashZone(zoneIndex, inZone, ms) {
    const grid = $('#zone-grid');
    if (!grid) return;
    const cell = grid.querySelector(`[data-zone="${zoneIndex}"]`);
    if (!cell) return;
    cell.classList.add('pitch-flash');
    if (inZone) cell.classList.add('instrike');
    setTimeout(() => {
      cell.classList.remove('pitch-flash', 'instrike');
    }, ms || 350);
  }

  // ----------------------------------------------------------------
  // Scoreboard + log rendering
  // ----------------------------------------------------------------
  function renderLog(logArr) {
    const box = $('#play-log');
    if (!box) return;
    const recent = logArr.slice(-6);
    box.innerHTML = recent.map((l, i) => `<div class="${i === recent.length - 1 ? 'fresh' : ''}">${l.msg}</div>`).join('');
    box.scrollTop = box.scrollHeight;
  }

  function countDots(n, max, cls) {
    let out = '<span>';
    for (let i = 0; i < max; i++) out += `<span class="count-dot ${i < n ? 'on ' + cls : ''}"></span>`;
    return out + '</span>';
  }

  function renderExhibitionScoreboard() {
    const st = WB.Engine.get();
    const awayTeam = st.away.team, homeTeam = st.home.team;
    const arrow = st.half === 'top' ? '▲' : '▼';
    $('#scoreboard').innerHTML = `
      <div class="sb-team away">
        <div class="sb-name">${awayTeam.abbr}${st.playerSide === 'away' ? ' (YOU)' : ''}</div>
        <div class="sb-score">${st.score.away}</div>
      </div>
      <div class="sb-mid">
        <div class="sb-inning">${arrow} Inning ${st.inning}${st.inning > st.maxInnings || (st.inning === st.maxInnings) ? '' : ''}</div>
        <div class="sb-count">
          ${countDots(st.balls, 4, 'ball')}
          ${countDots(st.strikes, 3, 'strike')}
          ${countDots(st.outs, 3, 'out')}
        </div>
      </div>
      <div class="sb-team home">
        <div class="sb-name">${homeTeam.abbr}${st.playerSide === 'home' ? ' (YOU)' : ''}</div>
        <div class="sb-score">${st.score.home}</div>
      </div>
    `;
  }

  function renderRetroBallScoreboard() {
    const st = WB.RetroBall.get();
    $('#scoreboard').innerHTML = `
      <div class="sb-team away">
        <div class="sb-name">RETROBALL</div>
        <div class="sb-score">${st.runs}</div>
      </div>
      <div class="sb-mid">
        <div class="sb-inning">Inning ${WB.RetroBall.currentInning()} / 3</div>
        <div class="sb-count">
          ${countDots(st.balls, 4, 'ball')}
          ${countDots(st.strikes, 3, 'strike')}
          ${countDots(st.outs % 3, 3, 'out')}
        </div>
      </div>
      <div class="sb-team home">
        <div class="sb-name">HITS: ${st.hits}</div>
        <div class="sb-score" style="font-size:1.1rem">HR ${st.homeRuns}</div>
      </div>
    `;
  }

  // ----------------------------------------------------------------
  // Exhibition play loop
  // ----------------------------------------------------------------
  function startExhibitionFromSelection() {
    if (!selectedTeamId) return;
    startExhibition(selectedTeamId);
  }

  function startExhibition(teamId) {
    gameMode = 'exhibition';
    const st = WB.Engine.start(teamId);
    colorsCache = WB.Teams.byId(teamId);
    WB.Render.init($('#field-canvas'));
    WB.Engine.log(`Play ball! ${st.away.team.name} at ${st.home.team.name}.`);
    showScreen('screen-game');
    renderExhibitionScoreboard();
    renderLog(st.log);
    WB.Render.drawField([null, null, null], colorsCache);
    setTimeout(exhibitionNextPA, 500);
  }

  function exhibitionNextPA() {
    const st = WB.Engine.get();
    if (st.gameOver) { return finishExhibition(); }
    renderExhibitionScoreboard();

    if (WB.Engine.isPlayerBattingNow()) {
      exhibitionBattingPhase();
    } else {
      exhibitionPitchingPhase();
    }
  }

  function exhibitionBattingPhase() {
    const st = WB.Engine.get();
    const batter = WB.Engine.currentBatter();
    const pitcher = WB.Engine.currentPitcher();
    const box = $('#action-box');
    box.innerHTML = `
      <div class="pitcher-hud">Facing <b>${pitcher.name}</b> (CTRL ${pitcher.control} / STUFF ${pitcher.stuff})</div>
      ${buildZoneGridHTML(false)}
      <div id="swing-meter-slot"></div>
      <div class="pitcher-hud">At bat: <b>${batter.name}</b> (CON ${batter.contact} / PWR ${batter.power} / SPD ${batter.speed})</div>
    `;

    const pitch = WB.Engine.cpuPitchForPlayerBatting();
    const cfg = WB.Sim.PITCH_TYPES[pitch.type];
    flashZone(pitch.zone, pitch.inZone, 380);

    const goodPct = (cfg.goodWindow * 2 / cfg.duration) * 100;
    $('#swing-meter-slot').innerHTML = buildSwingMeterHTML(goodPct);
    $('#swing-btn').addEventListener('click', () => triggerSwing());

    armSwingMeter(cfg.duration, (offsetMs) => {
      const timingQuality = offsetMs === null ? 'none' : WB.Sim.classifyTiming(offsetMs, pitch.type);
      const result = WB.Engine.resolvePlayerSwing(timingQuality);
      handleExhibitionResult(result, batter.name);
    });
  }

  function exhibitionPitchingPhase() {
    const st = WB.Engine.get();
    const batter = WB.Engine.currentBatter();
    const pitcher = WB.Engine.currentPitcher();
    const box = $('#action-box');
    box.innerHTML = `
      <div class="pitcher-hud">Pitching: <b>${pitcher.name}</b> (CTRL ${pitcher.control} / STUFF ${pitcher.stuff}) vs <b>${batter.name}</b> (CON ${batter.contact}/PWR ${batter.power})</div>
      ${buildZoneGridHTML(true)}
      <div class="pitch-type-row" id="pitch-type-row">
        <button class="pitch-type-btn" data-type="fastball">Fastball</button>
        <button class="pitch-type-btn" data-type="curve">Curveball</button>
        <button class="pitch-type-btn" data-type="change">Changeup</button>
      </div>
      <p class="hint-text" id="pitch-hint">Pick a target zone, then choose a pitch type to throw.</p>
    `;

    let chosenZone = null;
    $$('#zone-grid .zone-cell').forEach((cell) => {
      cell.addEventListener('click', () => {
        $$('#zone-grid .zone-cell').forEach((c) => c.classList.remove('chosen'));
        cell.classList.add('chosen');
        chosenZone = Number(cell.dataset.zone);
      });
    });

    $$('#pitch-type-row .pitch-type-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (chosenZone === null) {
          $('#pitch-hint').textContent = 'Pick a target zone first!';
          return;
        }
        $$('#zone-grid .zone-cell').forEach((c) => { c.style.pointerEvents = 'none'; });
        $$('#pitch-type-row .pitch-type-btn').forEach((b) => { b.disabled = true; });
        btn.classList.add('chosen');
        const result = WB.Engine.pitchSelected(chosenZone, btn.dataset.type);
        const pendingPitch = WB.Engine.get().pendingPitch;
        flashZone(pendingPitch.zone, pendingPitch.inZone, 400);
        setTimeout(() => handleExhibitionResult(result, result.batter), 500);
      });
    });
  }

  function handleExhibitionResult(result, batterName) {
    const st = WB.Engine.get();
    renderExhibitionScoreboard();
    renderLog(st.log);
    playResultSound(result);

    const finish = () => {
      renderExhibitionScoreboard();
      renderLog(WB.Engine.get().log);
      if (WB.Engine.get().gameOver) { setTimeout(finishExhibition, 700); }
      else setTimeout(exhibitionNextPA, 550);
    };

    if (result.battedOutcome) {
      const line = formatResultLine(result, batterName);
      WB.Engine.log(line, 'fresh');
      renderLog(WB.Engine.get().log);
      WB.Render.playHitAnimation(result.battedOutcome, result.basesAfter || WB.Engine.get().bases.map((r) => !!r), colorsCache, finish);
    } else {
      const line = formatResultLine(result, batterName);
      if (line) { WB.Engine.log(line); renderLog(WB.Engine.get().log); }
      WB.Render.drawField(WB.Engine.get().bases.map((r) => !!r), colorsCache);
      setTimeout(finish, result.endOfPA ? 500 : 250);
    }
  }

  function playResultSound(result) {
    if (result.contact === 'ball') WB.Audio.ball();
    else if (result.contact === 'strike-looking' || result.contact === 'miss') WB.Audio.strike();
    else if (result.contact === 'foul') WB.Audio.swing();
    else if (result.battedOutcome === 'homerun') WB.Audio.homerun();
    else if (result.battedOutcome && ['single', 'double', 'triple', 'infield_single'].includes(result.battedOutcome)) WB.Audio.contactSolid();
    else if (result.battedOutcome) WB.Audio.out();
    if (result.events && result.events.some((e) => /walk/i.test(e))) WB.Audio.walk();
  }

  function formatResultLine(result, batterName) {
    if (result.hitLabel || result.outLabel) {
      const label = result.hitLabel || result.outLabel;
      if (result.sacFly) return `${batterName} — Sac Fly! A run scores.`;
      let s = `${batterName} — ${label}!`;
      if (result.runsOnPlay > 0) s += ` ${result.runsOnPlay} run${result.runsOnPlay > 1 ? 's' : ''} score!`;
      return s;
    }
    if (result.events && result.events.length) return result.events[result.events.length - 1];
    return '';
  }

  function finishExhibition() {
    disarmSwingMeter();
    WB.Render.stopAnim();
    const summary = WB.Engine.summary();
    const save = WB.Storage.get();
    const p = save.profile;

    p.gamesPlayed++;
    p.teamsPlayed[summary.teamId] = (p.teamsPlayed[summary.teamId] || 0) + 1;
    p.careerHits += summary.hits;
    p.careerHR += summary.homeRuns;
    p.careerRuns += summary.runsFor;
    if (summary.shutout && summary.win) p.shutoutsThrown++;

    if (summary.win) {
      p.wins++;
      p.winStreakCurrent++;
      p.winStreakBest = Math.max(p.winStreakBest, p.winStreakCurrent);
      p.teamsWonWith[summary.teamId] = (p.teamsWonWith[summary.teamId] || 0) + 1;
    } else if (!summary.tie) {
      p.losses++;
      p.winStreakCurrent = 0;
    }

    const unlocked = WB.Achievements.checkAll(save, summary);
    WB.Storage.save();

    showGameOverExhibition(summary, unlocked);
  }

  function showGameOverExhibition(summary, unlocked) {
    const st = WB.Engine.get();
    const title = $('#gameover-title');
    title.textContent = summary.tie ? 'Tie Game!' : (summary.win ? 'Victory!' : 'Defeat');
    WB.Audio.gameEnd(summary.win);

    const awayTeam = st.away.team.name, homeTeam = st.home.team.name;
    $('#gameover-summary').innerHTML = `
      <div class="big">${st.score.away} — ${st.score.home}</div>
      <div>${awayTeam} at ${homeTeam}</div>
      <div style="margin-top:8px">Your line: ${summary.hits} H, ${summary.homeRuns} HR, ${summary.runsFor} R</div>
      ${summary.noHitter ? '<div style="color:var(--accent-3)">Your pitcher threw a no-hitter!</div>' : ''}
    `;

    renderGameOverAchievements(unlocked);
    showScreen('screen-gameover');
    announceAchievements(unlocked);
  }

  function renderGameOverAchievements(unlocked) {
    const box = $('#gameover-achievements');
    if (!unlocked.length) { box.innerHTML = ''; return; }
    box.innerHTML = unlocked.map((a) => `
      <div class="achv-toast-row"><span>${a.icon}</span><span><b>${a.name}</b> — ${a.desc}</span></div>
    `).join('');
  }

  // ----------------------------------------------------------------
  // RetroBall play loop
  // ----------------------------------------------------------------
  function startRetroBall() {
    gameMode = 'retroball';
    const st = WB.RetroBall.start();
    colorsCache = { primary: '#38c9ff', secondary: '#023047' };
    WB.Render.init($('#field-canvas'));
    WB.RetroBall.log('RetroBall! Swing away — 9 outs on the clock.');
    showScreen('screen-game');
    renderRetroBallScoreboard();
    renderLog(st.log);
    WB.Render.drawField([null, null, null], colorsCache);
    setTimeout(retroNextPitch, 500);
  }

  function retroNextPitch() {
    const st = WB.RetroBall.get();
    if (st.gameOver) return finishRetroBall();
    renderRetroBallScoreboard();

    const box = $('#action-box');
    box.innerHTML = `
      <div class="pitcher-hud">Pitch #${st.pitchNumber + 1} — keep your eye on the ball!</div>
      ${buildZoneGridHTML(false)}
      <div id="swing-meter-slot"></div>
    `;

    const pitch = WB.RetroBall.nextPitch();
    const cfg = WB.Sim.PITCH_TYPES[pitch.type];
    const duration = Math.max(420, cfg.duration * pitch.difficulty);
    flashZone(pitch.zone, pitch.inZone, 320);

    const goodPct = (cfg.goodWindow * 2 / cfg.duration) * 100;
    $('#swing-meter-slot').innerHTML = buildSwingMeterHTML(goodPct);
    $('#swing-btn').addEventListener('click', () => triggerSwing());

    armSwingMeter(duration, (offsetMs) => {
      let timingQuality;
      if (offsetMs === null) timingQuality = 'none';
      else timingQuality = WB.Sim.classifyTiming(offsetMs / pitch.difficulty, pitch.type);
      const result = WB.RetroBall.resolveSwing(timingQuality);
      handleRetroResult(result);
    });
  }

  function handleRetroResult(result) {
    const st = WB.RetroBall.get();
    playResultSound(result);
    const line = formatResultLine(result, 'You');
    if (line) WB.RetroBall.log(line);
    renderRetroBallScoreboard();
    renderLog(st.log);

    const finish = () => {
      renderRetroBallScoreboard();
      renderLog(WB.RetroBall.get().log);
      if (WB.RetroBall.get().gameOver) setTimeout(finishRetroBall, 700);
      else setTimeout(retroNextPitch, 500);
    };

    if (result.battedOutcome) {
      WB.Render.playHitAnimation(result.battedOutcome, result.basesAfter || st.bases.map((r) => !!r), colorsCache, finish);
    } else {
      WB.Render.drawField(st.bases.map((r) => !!r), colorsCache);
      setTimeout(finish, result.endOfPA ? 450 : 220);
    }
  }

  function finishRetroBall() {
    disarmSwingMeter();
    WB.Render.stopAnim();
    const st = WB.RetroBall.get();
    const summary = WB.RetroBall.summary();
    const save = WB.Storage.get();
    const rb = save.retroball;

    rb.timesPlayed++;
    rb.totalRuns += summary.runsFor;
    rb.highScore = Math.max(rb.highScore, summary.runsFor);
    rb.bestHR = Math.max(rb.bestHR, summary.homeRuns);

    const unlocked = WB.Achievements.checkAll(save, summary);
    WB.Storage.save();

    $('#gameover-title').textContent = 'RetroBall — Final Score';
    WB.Audio.gameEnd(true);
    $('#gameover-summary').innerHTML = `
      <div class="big">${summary.runsFor} runs</div>
      <div>${st.hits} hits &middot; ${summary.homeRuns} home runs &middot; ${st.strikeouts} strikeouts</div>
      <div style="margin-top:8px">${summary.runsFor >= rb.highScore && summary.runsFor > 0 ? 'New high score!' : `Best: ${rb.highScore} runs`}</div>
    `;
    renderGameOverAchievements(unlocked);
    showScreen('screen-gameover');
    announceAchievements(unlocked);
  }

  // ----------------------------------------------------------------
  // Game over -> play again
  // ----------------------------------------------------------------
  function playAgain() {
    if (gameMode === 'exhibition') gotoExhibitionSetup();
    else if (gameMode === 'retroball') startRetroBall();
    else gotoTitle();
  }

  return {
    showScreen, gotoTitle, resetSave,
    gotoExhibitionSetup, gotoRetroBallSetup, gotoStats,
    startExhibition, startExhibitionFromSelection, startRetroBall,
    triggerSwing, playAgain,
    toast,
  };
})();
