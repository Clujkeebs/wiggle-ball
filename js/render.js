// Canvas rendering: SNES-style behind-the-plate "pitch cam" for the
// batting/pitching mini-game, plus an overhead field view with animated
// fielders/throws/runners for balls put in play.
window.WB = window.WB || {};

WB.Render = (function () {
  const Sim = WB.Sim;
  let canvas, ctx, W, H;
  let animId = null;

  function init(canvasEl) {
    canvas = canvasEl;
    ctx = canvas.getContext('2d');
    W = canvas.width;
    H = canvas.height;
  }

  function stopAnim() {
    if (animId) { cancelAnimationFrame(animId); animId = null; }
  }

  // =====================================================================
  // PITCH CAM — behind-the-plate view used for both batting and pitching
  // =====================================================================
  const ZONE_CX = 320;
  const ZONE_CY = 300;
  const ZONE_W = 176;
  const ZONE_H = 216;

  function zoneToPx(nx, ny) {
    return { x: ZONE_CX + nx * (ZONE_W / 2), y: ZONE_CY - ny * (ZONE_H / 2) };
  }

  // Inverse of zoneToPx — used to map pointer/touch input (in canvas pixel
  // space) back into normalized zone coordinates.
  function pxToZone(px, py) {
    return { x: (px - ZONE_CX) / (ZONE_W / 2), y: -(py - ZONE_CY) / (ZONE_H / 2) };
  }

  function drawStadiumBackdrop(colors) {
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#0d1a3d');
    sky.addColorStop(0.55, '#132a52');
    sky.addColorStop(1, '#0a1220');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    // outfield wall
    ctx.fillStyle = '#1c4a22';
    ctx.fillRect(0, 130, W, 90);
    ctx.fillStyle = '#173d18';
    ctx.fillRect(0, 210, W, 10);

    // crowd stands
    ctx.fillStyle = '#232a4d';
    ctx.fillRect(0, 30, W, 90);
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    for (let i = 0; i < 40; i++) {
      const px = (i * 53 + 17) % W;
      const py = 40 + ((i * 29) % 70);
      ctx.fillRect(px, py, 5, 5);
    }

    // foul poles / wall accent in team color
    ctx.fillStyle = colors.primary;
    ctx.globalAlpha = 0.5;
    ctx.fillRect(30, 60, 6, 150);
    ctx.fillRect(W - 36, 60, 6, 150);
    ctx.globalAlpha = 1;

    // dirt near the plate
    ctx.fillStyle = '#8a5a34';
    ctx.beginPath();
    ctx.ellipse(ZONE_CX, H - 20, 220, 60, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1c4a22';
    ctx.beginPath();
    ctx.ellipse(ZONE_CX, H - 20, 175, 42, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawPitcherFigure(t, colors) {
    // Simple windup: arm cocks back early, whips forward as t approaches 0.35, follow-through after.
    const px = ZONE_CX, py = 96;
    let armAngle;
    if (t === null) armAngle = -0.4; // idle/ready
    else if (t < 0.25) armAngle = -0.9 + (t / 0.25) * 0.5;
    else if (t < 0.4) armAngle = -0.4 + ((t - 0.25) / 0.15) * 1.6;
    else armAngle = 1.2 - Math.min(1, (t - 0.4) / 0.3) * 0.9;

    ctx.fillStyle = '#cfd8f5';
    ctx.fillRect(px - 6, py, 12, 26);
    ctx.beginPath();
    ctx.arc(px, py - 7, 7, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#cfd8f5';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(px, py + 4);
    ctx.lineTo(px + Math.cos(armAngle) * 20, py + 4 + Math.sin(armAngle) * 20);
    ctx.stroke();
    ctx.lineWidth = 1;

    ctx.fillStyle = colors.secondary;
    ctx.fillRect(px - 16, py + 26, 32, 8);
  }

  function drawBatterFigure(swingT, colors) {
    const bx = ZONE_CX - 108, by = ZONE_CY + 46;
    ctx.fillStyle = colors.primary;
    ctx.fillRect(bx - 6, by - 30, 12, 30);
    ctx.beginPath();
    ctx.arc(bx, by - 37, 8, 0, Math.PI * 2);
    ctx.fill();

    let batAngle = -0.9; // resting, bat up over shoulder
    if (swingT !== null) {
      batAngle = -0.9 + Math.min(1, swingT / 0.7) * 2.5;
    }
    ctx.strokeStyle = '#c9a15a';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(bx + 4, by - 22);
    ctx.lineTo(bx + 4 + Math.cos(batAngle) * 34, by - 22 + Math.sin(batAngle) * 34);
    ctx.stroke();
    ctx.lineWidth = 1;
  }

  function drawZoneBox(highlightBall) {
    const tl = zoneToPx(-Sim.ZONE_HALF, Sim.ZONE_HALF);
    ctx.strokeStyle = highlightBall ? 'rgba(255,210,63,0.85)' : 'rgba(233,241,255,0.55)';
    ctx.lineWidth = 3;
    ctx.strokeRect(tl.x, tl.y, ZONE_W, ZONE_H);
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(233,241,255,0.18)';
    ctx.beginPath();
    ctx.moveTo(tl.x + ZONE_W / 3, tl.y); ctx.lineTo(tl.x + ZONE_W / 3, tl.y + ZONE_H);
    ctx.moveTo(tl.x + (ZONE_W * 2) / 3, tl.y); ctx.lineTo(tl.x + (ZONE_W * 2) / 3, tl.y + ZONE_H);
    ctx.moveTo(tl.x, tl.y + ZONE_H / 3); ctx.lineTo(tl.x + ZONE_W, tl.y + ZONE_H / 3);
    ctx.moveTo(tl.x, tl.y + (ZONE_H * 2) / 3); ctx.lineTo(tl.x + ZONE_W, tl.y + (ZONE_H * 2) / 3);
    ctx.stroke();
  }

  // opts: { mode:'batting'|'pitching', pending, t (0..1 or null), cursor:{x,y} or null,
  //         swingT (0..1 or null), colors, flash:{text,color} }
  function drawPitchCam(opts) {
    if (!ctx) return;
    const colors = opts.colors || { primary: '#4CAF50', secondary: '#173d18' };
    drawStadiumBackdrop(colors);
    drawZoneBox(opts.t !== null && opts.t >= 0.85);
    drawPitcherFigure(opts.t, colors);
    drawBatterFigure(opts.swingT != null ? opts.swingT : null, colors);

    // Ball
    if (opts.pending && opts.t !== null) {
      const pos = Sim.pitchPathPosition(opts.pending, opts.t);
      const px = zoneToPx(pos.x, pos.y);
      const size = 3 + opts.t * 7;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(px.x, px.y, size, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#c0392b';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(px.x, px.y, size, 0.3, 2.4);
      ctx.stroke();
    }

    // Cursor / aim reticle
    if (opts.cursor) {
      const px = zoneToPx(opts.cursor.x, opts.cursor.y);
      const isPitching = opts.mode === 'pitching';
      ctx.strokeStyle = isPitching ? '#ff5d5d' : '#ffd23f';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(px.x, px.y, 13, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(px.x - 20, px.y); ctx.lineTo(px.x - 16, px.y);
      ctx.moveTo(px.x + 16, px.y); ctx.lineTo(px.x + 20, px.y);
      ctx.moveTo(px.x, px.y - 20); ctx.lineTo(px.x, px.y - 16);
      ctx.moveTo(px.x, px.y + 16); ctx.lineTo(px.x, px.y + 20);
      ctx.stroke();
      ctx.lineWidth = 1;
    }

    if (opts.flash) {
      ctx.save();
      ctx.font = 'bold 30px "Courier New", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillText(opts.flash.text, ZONE_CX + 2, 180 + 2);
      ctx.fillStyle = opts.flash.color || '#ffd23f';
      ctx.fillText(opts.flash.text, ZONE_CX, 180);
      ctx.restore();
    }
  }

  // Brief bat-swing freeze animation played right when the player/CPU swings.
  function playSwingImpact(opts, onDone) {
    stopAnim();
    const start = performance.now();
    const dur = 220;
    function frame(now) {
      const t = Math.min(1, (now - start) / dur);
      drawPitchCam({ ...opts, t: 1, swingT: t });
      if (t < 1) animId = requestAnimationFrame(frame);
      else { animId = null; onDone && onDone(); }
    }
    animId = requestAnimationFrame(frame);
  }

  // =====================================================================
  // FIELD VIEW — overhead diamond, idle display + animated fielding plays
  // =====================================================================
  function fieldGeo() {
    return { cx: W / 2, homeY: H - 46, dSize: 150 };
  }

  const FIELDER_POS = {
    P: { angle: 0, dist: 150 },
    C: { angle: 0, dist: 18 },
    '1B': { angle: 0.62, dist: 140 },
    '2B': { angle: 0.22, dist: 175 },
    SS: { angle: -0.22, dist: 175 },
    '3B': { angle: -0.62, dist: 140 },
    LF: { angle: -0.55, dist: 265 },
    CF: { angle: 0, dist: 285 },
    RF: { angle: 0.55, dist: 265 },
  };

  function fielderPx(key, geo) {
    const f = FIELDER_POS[key];
    return { x: geo.cx + Math.sin(f.angle) * f.dist, y: geo.homeY - Math.cos(f.angle) * f.dist };
  }

  function drawField(bases, colors, fielderOverride) {
    if (!ctx) return;
    colors = colors || { primary: '#4CAF50', secondary: '#173d18' };
    ctx.clearRect(0, 0, W, H);

    ctx.fillStyle = '#0a1220';
    ctx.fillRect(0, 0, W, H);

    const { cx, homeY, dSize } = fieldGeo();
    ctx.fillStyle = '#1c4a22';
    ctx.beginPath();
    ctx.moveTo(cx, homeY);
    ctx.arc(cx, homeY, 320, Math.PI * 1.18, Math.PI * 1.82, false);
    ctx.closePath();
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, homeY, 320, Math.PI * 1.18, Math.PI * 1.82, false);
    ctx.lineTo(cx, homeY);
    ctx.closePath();
    ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,0.03)';
    for (let i = -6; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(cx + i * 40, homeY);
      ctx.lineTo(cx + i * 40 + 260, homeY - 320);
      ctx.lineTo(cx + i * 40 + 290, homeY - 320);
      ctx.lineTo(cx + i * 40 + 30, homeY);
      ctx.fill();
    }
    ctx.restore();

    ctx.fillStyle = '#8a5a34';
    ctx.beginPath();
    ctx.moveTo(cx, homeY);
    ctx.lineTo(cx + dSize, homeY - dSize);
    ctx.lineTo(cx, homeY - dSize * 2);
    ctx.lineTo(cx - dSize, homeY - dSize);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = colors.secondary;
    const grassSize = dSize * 0.62;
    ctx.beginPath();
    ctx.moveTo(cx, homeY - (dSize - grassSize));
    ctx.lineTo(cx + grassSize, homeY - dSize);
    ctx.lineTo(cx, homeY - dSize - grassSize + (dSize - grassSize));
    ctx.lineTo(cx - grassSize, homeY - dSize);
    ctx.closePath();
    ctx.globalAlpha = 0.5;
    ctx.fill();
    ctx.globalAlpha = 1;

    const baseCoords = {
      first: [cx + dSize, homeY - dSize],
      second: [cx, homeY - dSize * 2],
      third: [cx - dSize, homeY - dSize],
    };
    function drawBase(x, y, occupied) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = occupied ? '#ffd23f' : '#e9f1ff';
      ctx.shadowColor = occupied ? '#ffd23f' : 'transparent';
      ctx.shadowBlur = occupied ? 14 : 0;
      ctx.fillRect(-8, -8, 16, 16);
      ctx.restore();
    }
    drawBase(baseCoords.first[0], baseCoords.first[1], !!(bases && bases[0]));
    drawBase(baseCoords.second[0], baseCoords.second[1], !!(bases && bases[1]));
    drawBase(baseCoords.third[0], baseCoords.third[1], !!(bases && bases[2]));

    ctx.fillStyle = '#e9f1ff';
    ctx.beginPath();
    ctx.moveTo(cx - 9, homeY - 9);
    ctx.lineTo(cx + 9, homeY - 9);
    ctx.lineTo(cx + 9, homeY);
    ctx.lineTo(cx, homeY + 8);
    ctx.lineTo(cx - 9, homeY);
    ctx.closePath();
    ctx.fill();

    // fielders
    Object.keys(FIELDER_POS).forEach((key) => {
      const pos = (fielderOverride && fielderOverride[key]) || fielderPx(key, { cx, homeY, dSize });
      ctx.fillStyle = key === 'P' ? '#a9713f' : colors.primary;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, key === 'P' ? 9 : 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.4)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    });

    return { cx, homeY, dSize };
  }

  // ---- Outcome -> animation script -----------------------------------
  const OUTCOME_FIELD = {
    groundout: { fielder: 'SS', angle: -0.15, dist: 120, height: 6, dur: 420, kind: 'ground', throwTo: '1B' },
    infield_single: { fielder: '3B', angle: 0.35, dist: 105, height: 8, dur: 380, kind: 'ground' },
    popout: { fielder: 'C', angle: 0.08, dist: 62, height: 120, dur: 600, kind: 'air' },
    lineout: { fielder: 'SS', angle: 0.2, dist: 180, height: 30, dur: 360, kind: 'air' },
    flyout: { fielder: 'CF', angle: -0.3, dist: 225, height: 90, dur: 680, kind: 'air' },
    single: { fielder: 'RF', angle: 0.25, dist: 195, height: 40, dur: 480, kind: 'air' },
    double: { fielder: 'LF', angle: -0.4, dist: 265, height: 70, dur: 620, kind: 'air' },
    triple: { fielder: 'RF', angle: 0.5, dist: 285, height: 80, dur: 720, kind: 'air' },
    homerun: { fielder: 'CF', angle: -0.05, dist: 335, height: 155, dur: 900, kind: 'air' },
  };
  const OUT_OUTCOMES = new Set(['groundout', 'popout', 'flyout', 'lineout']);

  function landingPx(cfg, geo) {
    return { x: geo.cx + Math.sin(cfg.angle) * cfg.dist, y: geo.homeY - Math.cos(cfg.angle) * cfg.dist };
  }

  // opts: { outcome, basesBefore, basesAfter, runsScored, colors }
  function playFieldingPlay(opts, onDone) {
    stopAnim();
    const cfg = OUTCOME_FIELD[opts.outcome] || OUTCOME_FIELD.single;
    const geo = fieldGeo();
    const isOut = OUT_OUTCOMES.has(opts.outcome);
    const land = landingPx(cfg, geo);
    const fStart = fielderPx(cfg.fielder, geo);
    const fielderDur = cfg.dur * (isOut ? 0.92 : 1.28);
    const start = performance.now();

    function ballPos(t) {
      const bx = geo.cx + (land.x - geo.cx) * t;
      const by = geo.homeY + (land.y - geo.homeY) * t - Math.sin(t * Math.PI) * cfg.height;
      return { x: bx, y: by };
    }

    function frame(now) {
      const t = Math.min(1, (now - start) / cfg.dur);
      const ft = Math.min(1, (now - start) / fielderDur);
      const fx = fStart.x + (land.x - fStart.x) * ft;
      const fy = fStart.y + (land.y - fStart.y) * ft;
      drawField(opts.basesBefore, opts.colors, { [cfg.fielder]: { x: fx, y: fy } });

      const b = ballPos(t);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(b.x, b.y, 4, 0, Math.PI * 2);
      ctx.fill();

      if (t < 1) {
        animId = requestAnimationFrame(frame);
      } else if (opts.outcome === 'homerun') {
        animId = null;
        sparkBurst(b.x, b.y, opts.colors, () => runnerPhase());
      } else if (isOut) {
        animId = null;
        catchFlash(land, () => {
          if (cfg.throwTo) throwAnimation(land, cfg.throwTo, geo, () => finish());
          else finish();
        });
      } else {
        animId = null;
        runnerPhase();
      }
    }
    animId = requestAnimationFrame(frame);

    function runnerPhase() {
      drawField(opts.basesAfter, opts.colors);
      if (opts.runsScored > 0) {
        floatingText(`+${opts.runsScored} RUN${opts.runsScored > 1 ? 'S' : ''}`, geo.cx, geo.homeY - 30, opts.colors, finish);
      } else {
        setTimeout(finish, 260);
      }
    }

    function finish() {
      drawField(opts.basesAfter, opts.colors);
      onDone && onDone();
    }
  }

  function catchFlash(pos, onDone) {
    const start = performance.now();
    const dur = 260;
    function frame(now) {
      const t = Math.min(1, (now - start) / dur);
      ctx.save();
      ctx.globalAlpha = 1 - t;
      ctx.strokeStyle = '#e9f1ff';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, 10 + t * 16, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      if (t < 1) animId = requestAnimationFrame(frame);
      else { animId = null; onDone && onDone(); }
    }
    animId = requestAnimationFrame(frame);
  }

  function throwAnimation(from, toKey, geo, onDone) {
    const to = fielderPx(toKey, geo);
    const start = performance.now();
    const dur = 260;
    function frame(now) {
      const t = Math.min(1, (now - start) / dur);
      const x = from.x + (to.x - from.x) * t;
      const y = from.y + (to.y - from.y) * t;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, Math.PI * 2);
      ctx.fill();
      if (t < 1) animId = requestAnimationFrame(frame);
      else { animId = null; onDone && onDone(); }
    }
    animId = requestAnimationFrame(frame);
  }

  function floatingText(text, x, y, colors, onDone) {
    const start = performance.now();
    const dur = 700;
    function frame(now) {
      const t = Math.min(1, (now - start) / dur);
      ctx.save();
      ctx.globalAlpha = 1 - t;
      ctx.font = 'bold 20px "Courier New", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = colors.primary || '#ffd23f';
      ctx.fillText(text, x, y - t * 30);
      ctx.restore();
      if (t < 1) animId = requestAnimationFrame(frame);
      else { animId = null; onDone && onDone(); }
    }
    animId = requestAnimationFrame(frame);
  }

  function sparkBurst(x, y, colors, onDone) {
    const start = performance.now();
    const dur = 500;
    const n = 14;
    const dirs = Array.from({ length: n }, (_, i) => ({
      a: (i / n) * Math.PI * 2, r: 20 + Math.random() * 30,
    }));
    function frame(now) {
      const t = Math.min(1, (now - start) / dur);
      ctx.save();
      ctx.globalAlpha = 1 - t;
      dirs.forEach((d) => {
        const px = x + Math.cos(d.a) * d.r * t;
        const py = y + Math.sin(d.a) * d.r * t;
        ctx.fillStyle = colors.primary;
        ctx.fillRect(px - 2, py - 2, 4, 4);
      });
      ctx.restore();
      if (t < 1) animId = requestAnimationFrame(frame);
      else { animId = null; onDone && onDone(); }
    }
    animId = requestAnimationFrame(frame);
  }

  return { init, drawField, drawPitchCam, playSwingImpact, playFieldingPlay, stopAnim, zoneToPx, pxToZone };
})();
