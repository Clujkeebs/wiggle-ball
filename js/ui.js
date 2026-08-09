// Screen management + DOM wiring + the interactive at-bat loop.
// Batting/pitching uses a real-time cursor (arrow keys or mouse/touch drag)
// aimed at a ball that actually travels across the screen — SNES-style —
// instead of an abstract meter.
window.WB = window.WB || {};

WB.UI = (function () {
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));
  const Sim = WB.Sim;

  let selectedTeamId = null;
  let gameMode = null; // 'exhibition' | 'retroball'
  let colorsCache = null;

  // ----------------------------------------------------------------
  // Screen navigation
  // ----------------------------------------------------------------
  function showScreen(id) {
    $$('.screen').forEach((s) => s.classList.remove('active'));
    const el = document.getElementById(id);
    if (el) el.classList.add('active');
    const scroller = document.getElementById('gb-screen');
    if (scroller) scroller.scrollTo(0, 0);
    if (WB.GBNav) WB.GBNav.focusFirst();
  }

  function gotoTitle() {
    endSession();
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
      card.tabIndex = 0;
      card.innerHTML = `
        <div class="swatch" style="background:${WB.GB.quantize(team.primary, 'dark')}"></div>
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
    const selected = grid.querySelector('.team-card.selected');
    if (selected) selected.focus();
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
  // Real-time cursor input (arrow keys / WASD + mouse/touch drag)
  // ----------------------------------------------------------------
  const heldKeys = new Set();
  const KEY_MAP = {
    ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down',
    a: 'left', d: 'right', w: 'up', s: 'down',
    A: 'left', D: 'right', W: 'up', S: 'down',
  };
  let cursor = { x: 0, y: 0 };
  let session = null; // { mode:'batting'|'pitching-aim', pending, colors, resolved, startTime, ... }
  let loopId = null;
  let lastFrameT = null;
  let pointerDown = false;

  function bindInputOnce() {
    if (bindInputOnce._bound) return;
    bindInputOnce._bound = true;

    document.addEventListener('keydown', (e) => {
      if (KEY_MAP[e.key]) { heldKeys.add(KEY_MAP[e.key]); if (session) e.preventDefault(); }
    });
    document.addEventListener('keyup', (e) => {
      if (KEY_MAP[e.key]) heldKeys.delete(KEY_MAP[e.key]);
    });

    const canvas = $('#field-canvas');
    const move = (clientX, clientY) => {
      const rect = canvas.getBoundingClientRect();
      const scaleX = canvas.width / rect.width;
      const scaleY = canvas.height / rect.height;
      const px = (clientX - rect.left) * scaleX;
      const py = (clientY - rect.top) * scaleY;
      const z = WB.Render.pxToZone(px, py);
      cursor.x = Sim.clampCoord(z.x);
      cursor.y = Sim.clampCoord(z.y);
    };
    canvas.addEventListener('pointerdown', (e) => { pointerDown = true; move(e.clientX, e.clientY); });
    window.addEventListener('pointerup', () => { pointerDown = false; });
    canvas.addEventListener('pointermove', (e) => { if (pointerDown && session) move(e.clientX, e.clientY); });
    canvas.addEventListener('touchstart', (e) => { if (session) e.preventDefault(); }, { passive: false });
    canvas.addEventListener('touchmove', (e) => { if (session) e.preventDefault(); }, { passive: false });
  }

  function updateCursorFromKeys(dt) {
    const speed = 2.6; // normalized units / second
    let dx = 0, dy = 0;
    if (heldKeys.has('left')) dx -= 1;
    if (heldKeys.has('right')) dx += 1;
    if (heldKeys.has('up')) dy += 1;
    if (heldKeys.has('down')) dy -= 1;
    if (dx || dy) {
      const len = Math.hypot(dx, dy) || 1;
      cursor.x = Sim.clampCoord(cursor.x + (dx / len) * speed * dt);
      cursor.y = Sim.clampCoord(cursor.y + (dy / len) * speed * dt);
    }
  }

  function runLoop() {
    cancelAnimationFrame(loopId);
    lastFrameT = null;
    function frame(now) {
      if (!session) return;
      const dt = lastFrameT ? Math.min(0.05, (now - lastFrameT) / 1000) : 0;
      lastFrameT = now;
      updateCursorFromKeys(dt);

      if (session.mode === 'batting') {
        const t = Math.min(1, (now - session.startTime) / session.pending.duration);
        WB.Render.drawPitchCam({ mode: 'batting', pending: session.pending, t, cursor, colors: session.colors });
      } else if (session.mode === 'pitching-aim') {
        WB.Render.drawPitchCam({ mode: 'pitching', pending: null, t: null, cursor, colors: session.colors });
      }
      if (session && !session.resolved) loopId = requestAnimationFrame(frame);
    }
    loopId = requestAnimationFrame(frame);
  }

  function endSession() {
    session = null;
    cancelAnimationFrame(loopId);
    heldKeys.clear();
  }

  // Called by a batting phase (exhibition or RetroBall) to arm the cursor +
  // moving ball, then invoke onResult(result, batterLabel) once resolved.
  function startBattingSession(pending, colors, resolveFn, onResult) {
    endSession();
    cursor = { x: 0, y: 0 };
    session = { mode: 'batting', pending, colors, resolved: false, startTime: performance.now() };
    session.timeoutId = setTimeout(() => {
      if (session && !session.resolved) confirmBattingAction(true);
    }, pending.duration + 340);
    session.resolveFn = resolveFn;
    session.onResult = onResult;
    runLoop();
  }

  function confirmBattingAction(isTimeout) {
    if (!session || session.mode !== 'batting' || session.resolved) return;
    session.resolved = true;
    clearTimeout(session.timeoutId);
    cancelAnimationFrame(loopId);

    const pending = session.pending;
    let timingQuality;
    const finalize = () => {
      const result = session.resolveFn(timingQuality);
      const cb = session.onResult;
      session = null;
      cb && cb(result);
    };

    if (isTimeout) {
      timingQuality = 'none';
      finalize();
      return;
    }

    const elapsed = performance.now() - session.startTime;
    const timingOffsetMs = elapsed - pending.duration;
    const tAtSwing = Sim.clamp(elapsed / pending.duration, 0, 1.5);
    const ballPos = Sim.pitchPathPosition(pending, Math.min(tAtSwing, 1));
    const spatialDist = Math.hypot(cursor.x - ballPos.x, cursor.y - ballPos.y);
    timingQuality = Sim.classifySwing(spatialDist, timingOffsetMs, pending.type);

    WB.Render.playSwingImpact({ mode: 'batting', pending, cursor, colors: colorsCache }, finalize);
  }

  // Called by the pitching phase (player pitching to CPU) to arm the aim
  // reticle, then invoke onThrow(x, y) once the player confirms the target.
  function startPitchingAimSession(colors, onThrow) {
    endSession();
    cursor = { x: 0, y: 0 };
    session = { mode: 'pitching-aim', colors, resolved: false, startTime: performance.now(), onThrow };
    session.timeoutId = setTimeout(() => confirmPitchAim(), 6000);
    runLoop();
  }

  function confirmPitchAim() {
    if (!session || session.mode !== 'pitching-aim' || session.resolved) return;
    session.resolved = true;
    clearTimeout(session.timeoutId);
    cancelAnimationFrame(loopId);
    const target = { x: cursor.x, y: cursor.y };
    const cb = session.onThrow;
    session = null;
    cb && cb(target);
  }

  // Public confirm — SPACE key or the big action button call this; it does
  // the right thing depending on which phase is currently active.
  function triggerAction() {
    if (!session) return;
    if (session.mode === 'batting') confirmBattingAction(false);
    else if (session.mode === 'pitching-aim') confirmPitchAim();
  }

  function animatePitchFlight(pending, colors, onDone) {
    const start = performance.now();
    function frame(now) {
      const t = Math.min(1, (now - start) / pending.duration);
      WB.Render.drawPitchCam({ mode: 'pitching', pending, t, cursor: null, colors });
      if (t < 1) loopId = requestAnimationFrame(frame);
      else { loopId = null; onDone && onDone(); }
    }
    loopId = requestAnimationFrame(frame);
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
        <div class="sb-inning">${arrow} Inning ${st.inning}</div>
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
    bindInputOnce();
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
    const batter = WB.Engine.currentBatter();
    const pitcher = WB.Engine.currentPitcher();
    const box = $('#action-box');
    box.innerHTML = `
      <div class="pitcher-hud">Facing <b>${pitcher.name}</b> (CTRL ${pitcher.control} / STUFF ${pitcher.stuff}) &middot; At bat: <b>${batter.name}</b> (CON ${batter.contact}/PWR ${batter.power}/SPD ${batter.speed})</div>
      <button class="big-action-btn" id="action-btn">Swing!</button>
      <p class="hint-text">D-Pad (arrow keys) or drag to aim your bat &middot; (A) / SPACE or tap SWING to hit</p>
    `;
    $('#action-btn').addEventListener('click', () => triggerAction());

    const pending = WB.Engine.cpuPitchForPlayerBatting();
    startBattingSession(pending, colorsCache, WB.Engine.resolvePlayerSwing, (result) => {
      handleExhibitionResult(result, batter.name);
    });
  }

  function exhibitionPitchingPhase() {
    const batter = WB.Engine.currentBatter();
    const pitcher = WB.Engine.currentPitcher();
    const box = $('#action-box');
    box.innerHTML = `
      <div class="pitcher-hud">Pitching: <b>${pitcher.name}</b> (CTRL ${pitcher.control}/STUFF ${pitcher.stuff}) vs <b>${batter.name}</b> (CON ${batter.contact}/PWR ${batter.power})</div>
      <div class="pitch-type-row" id="pitch-type-row">
        <button class="pitch-type-btn" data-type="fastball">Fastball</button>
        <button class="pitch-type-btn" data-type="curve">Curveball</button>
        <button class="pitch-type-btn" data-type="change">Changeup</button>
      </div>
      <p class="hint-text" id="pitch-hint">Pick a pitch, then aim with the D-Pad/drag and press (A) / SPACE to throw.</p>
    `;
    WB.Render.drawPitchCam({ mode: 'pitching', pending: null, t: null, cursor: null, colors: colorsCache });

    $$('#pitch-type-row .pitch-type-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        $$('#pitch-type-row .pitch-type-btn').forEach((b) => { b.disabled = true; });
        btn.classList.add('chosen');
        const box = $('#action-box');
        box.insertAdjacentHTML('beforeend', '<button class="big-action-btn" id="action-btn">Throw!</button>');
        $('#action-btn').addEventListener('click', () => triggerAction());
        $('#pitch-hint').textContent = 'Aim with the D-Pad or drag, then (A) / SPACE / tap THROW to pitch.';

        startPitchingAimSession(colorsCache, (target) => {
          const result = WB.Engine.pitchSelected(target.x, target.y, btn.dataset.type);
          const pending = WB.Engine.get().pendingPitch;
          animatePitchFlight(pending, colorsCache, () => handleExhibitionResult(result, result.batter));
        });
      });
    });
  }

  function handleExhibitionResult(result, batterName) {
    const st = WB.Engine.get();
    renderExhibitionScoreboard();
    playResultSound(result);

    const finish = () => {
      renderExhibitionScoreboard();
      renderLog(WB.Engine.get().log);
      if (WB.Engine.get().gameOver) { setTimeout(finishExhibition, 700); }
      else setTimeout(exhibitionNextPA, 500);
    };

    const line = formatResultLine(result, batterName);
    if (line) { WB.Engine.log(line, 'fresh'); renderLog(WB.Engine.get().log); }

    if (result.battedOutcome) {
      WB.Render.playFieldingPlay({
        outcome: result.battedOutcome,
        basesBefore: result.basesBefore,
        basesAfter: result.basesAfter || st.bases.map((r) => !!r),
        runsScored: result.runsOnPlay || 0,
        colors: colorsCache,
      }, finish);
    } else {
      WB.Render.drawPitchCam({
        mode: 'batting', pending: null, t: null, cursor: null, colors: colorsCache,
        flash: flashForResult(result),
      });
      setTimeout(finish, result.endOfPA ? 550 : 320);
    }
  }

  function flashForResult(result) {
    if (result.contact === 'ball') return { text: 'BALL' };
    if (result.contact === 'strike-looking') return { text: 'STRIKE!' };
    if (result.contact === 'miss') return { text: 'SWING & MISS!' };
    if (result.contact === 'foul') return { text: 'FOUL BALL' };
    return null;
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
    endSession();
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
    colorsCache = { primary: WB.GB.LIGHT, secondary: WB.GB.DARKEST };
    WB.Render.init($('#field-canvas'));
    bindInputOnce();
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
      <button class="big-action-btn" id="action-btn">Swing!</button>
      <p class="hint-text">D-Pad (arrow keys) or drag to aim your bat &middot; (A) / SPACE or tap SWING to hit</p>
    `;
    $('#action-btn').addEventListener('click', () => triggerAction());

    const pending = WB.RetroBall.nextPitch();
    startBattingSession(pending, colorsCache, WB.RetroBall.resolveSwing, (result) => {
      handleRetroResult(result);
    });
  }

  function handleRetroResult(result) {
    const st = WB.RetroBall.get();
    playResultSound(result);
    const line = formatResultLine(result, 'You');
    if (line) { WB.RetroBall.log(line); renderLog(WB.RetroBall.get().log); }
    renderRetroBallScoreboard();

    const finish = () => {
      renderRetroBallScoreboard();
      renderLog(WB.RetroBall.get().log);
      if (WB.RetroBall.get().gameOver) setTimeout(finishRetroBall, 700);
      else setTimeout(retroNextPitch, 450);
    };

    if (result.battedOutcome) {
      WB.Render.playFieldingPlay({
        outcome: result.battedOutcome,
        basesBefore: result.basesBefore,
        basesAfter: result.basesAfter || st.bases.map((r) => !!r),
        runsScored: result.runsOnPlay || 0,
        colors: colorsCache,
      }, finish);
    } else {
      WB.Render.drawPitchCam({
        mode: 'batting', pending: null, t: null, cursor: null, colors: colorsCache,
        flash: flashForResult(result),
      });
      setTimeout(finish, result.endOfPA ? 500 : 280);
    }
  }

  function finishRetroBall() {
    endSession();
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
    triggerSwing: triggerAction, playAgain,
    toast,
  };
})();
