// Canvas rendering: SNES-style behind-the-plate "pitch cam" for the
// batting/pitching mini-game, plus an overhead field view with animated
// fielders/throws/runners for balls put in play.
window.WB = window.WB || {};

WB.Render = (function () {
  const Sim = WB.Sim;
  const GB = WB.GB;
  // All existing drawing code targets `ctx`, an offscreen full-precision
  // canvas at LOGICAL_W x LOGICAL_H — nothing about that math changes below.
  // Canvas vector fills always anti-alias their edges regardless of
  // imageSmoothingEnabled (that flag only governs drawImage), so the only
  // reliable way to get true chunky, hard-edged retro pixels is to render at
  // full precision, then let the browser's own nearest-neighbor image
  // downscale do the pixelation when we blit down to the tiny visible canvas.
  let canvas, vctx, ctx, work, W, H;
  let visW, visH;
  let animId = null;

  const LOGICAL_W = 640, LOGICAL_H = 420;
  const DOWNSCALE = 0.28; // ~179x118 visible backing resolution — deliberately chunky

  function init(canvasEl) {
    canvas = canvasEl;
    work = document.createElement('canvas');
    work.width = LOGICAL_W;
    work.height = LOGICAL_H;
    ctx = work.getContext('2d');

    visW = Math.round(LOGICAL_W * DOWNSCALE);
    visH = Math.round(LOGICAL_H * DOWNSCALE);
    canvas.width = visW;
    canvas.height = visH;
    vctx = canvas.getContext('2d');
    vctx.imageSmoothingEnabled = false;

    W = LOGICAL_W;
    H = LOGICAL_H;
  }

  // Blit the full-precision work canvas down to the tiny visible one —
  // nearest-neighbor sampling turns smooth vector art into hard pixel blocks.
  function commit() {
    vctx.imageSmoothingEnabled = false;
    vctx.clearRect(0, 0, visW, visH);
    vctx.drawImage(work, 0, 0, LOGICAL_W, LOGICAL_H, 0, 0, visW, visH);
  }

  // Pixel-art sprite drawing: rows of characters, each mapped to a flat fill
  // color via `palette`. Space = transparent. No curves, no gradients, no
  // anti-aliased strokes — just blocks, like a real 16-bit sprite sheet.
  function drawSprite(ox, oy, unit, rows, palette) {
    for (let ry = 0; ry < rows.length; ry++) {
      const row = rows[ry];
      for (let rx = 0; rx < row.length; rx++) {
        const ch = row[rx];
        if (ch === ' ' || !palette[ch]) continue;
        ctx.fillStyle = palette[ch];
        ctx.fillRect(Math.round(ox + rx * unit), Math.round(oy + ry * unit), unit, unit);
      }
    }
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

  // Real dot-matrix dithering: alternate two shades pixel-by-pixel instead
  // of blending, since the DMG LCD had no intermediate tones at all.
  function fillDither(x, y, w, h, cA, cB, cell) {
    const c = cell || 4;
    for (let gy = 0; gy < h; gy += c) {
      for (let gx = 0; gx < w; gx += c) {
        const checker = (Math.floor((x + gx) / c) + Math.floor((y + gy) / c)) % 2 === 0;
        ctx.fillStyle = checker ? cA : cB;
        ctx.fillRect(x + gx, y + gy, c, c);
      }
    }
  }

  function drawStadiumBackdrop(colors) {
    ctx.fillStyle = GB.LIGHTEST;
    ctx.fillRect(0, 0, W, H);

    // crowd stands — solid block + pixel-dot crowd texture, no alpha blur
    ctx.fillStyle = GB.DARK;
    ctx.fillRect(0, 30, W, 90);
    ctx.fillStyle = GB.DARKEST;
    for (let i = 0; i < 46; i++) {
      const px = Math.round((i * 53 + 17) % W / 6) * 6;
      const py = Math.round((40 + ((i * 29) % 70)) / 6) * 6;
      ctx.fillRect(px, py, 6, 6);
    }

    // outfield wall
    ctx.fillStyle = GB.DARK;
    ctx.fillRect(0, 130, W, 80);
    ctx.fillStyle = GB.DARKEST;
    ctx.fillRect(0, 210, W, 10);

    // foul poles / wall accent in team color (clamped dark so it pops)
    const teamDark = GB.quantize(colors.secondary, 'dark');
    const teamLight = GB.quantize(colors.primary, 'light');
    ctx.fillStyle = teamDark;
    ctx.fillRect(30, 60, 8, 150);
    ctx.fillRect(W - 38, 60, 8, 150);
    ctx.fillStyle = teamLight;
    ctx.fillRect(30, 60, 8, 8);
    ctx.fillRect(W - 38, 60, 8, 8);

    // dirt near the plate — flat polygon, dithered instead of a solid brown
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(ZONE_CX - 220, H);
    ctx.lineTo(ZONE_CX - 150, H - 60);
    ctx.lineTo(ZONE_CX + 150, H - 60);
    ctx.lineTo(ZONE_CX + 220, H);
    ctx.closePath();
    ctx.clip();
    fillDither(ZONE_CX - 220, H - 60, 440, 60, GB.DARK, GB.LIGHT, 4);
    ctx.restore();

    ctx.fillStyle = GB.LIGHT;
    ctx.beginPath();
    ctx.moveTo(ZONE_CX - 160, H);
    ctx.lineTo(ZONE_CX - 110, H - 42);
    ctx.lineTo(ZONE_CX + 110, H - 42);
    ctx.lineTo(ZONE_CX + 160, H);
    ctx.closePath();
    ctx.fill();
  }

  const SKIN = GB.LIGHT;
  const UNIT = 4;

  // Discrete windup frames (no smooth tweening) — pick a bucket from t, like a
  // real sprite sheet flipping frames rather than rotating a limb.
  function pitcherFrame(t) {
    if (t === null) return 'idle';
    if (t < 0.22) return 'cock';
    if (t < 0.42) return 'release';
    return 'follow';
  }

  function drawPitcherFigure(t, colors) {
    const px = ZONE_CX - 12, py = 78;
    const pal = { 1: GB.quantize(colors.primary, 'dark'), 2: SKIN, 3: GB.quantize(colors.secondary, 'dark'), 4: GB.LIGHTEST };
    const body = [
      '  333  ',
      ' 32223 ',
      ' 32223 ',
      '  111  ',
      ' 11111 ',
      ' 11111 ',
      ' 1  41 ',
      ' 3    3',
      ' 3    3',
      ' 33  33',
    ];
    drawSprite(px, py, UNIT, body, pal);

    const frame = pitcherFrame(t);
    ctx.fillStyle = GB.LIGHTEST;
    ctx.strokeStyle = GB.DARKEST;
    if (frame === 'idle') {
      ctx.fillRect(px + 7 * UNIT, py + 5 * UNIT, UNIT, UNIT * 3);
    } else if (frame === 'cock') {
      ctx.fillRect(px + 6 * UNIT, py - 2 * UNIT, UNIT * 2, UNIT);
      ctx.fillRect(px + 7 * UNIT, py - 3 * UNIT, UNIT, UNIT);
    } else if (frame === 'release') {
      ctx.fillRect(px + 8 * UNIT, py + 3 * UNIT, UNIT * 3, UNIT);
      ctx.fillRect(px + 10 * UNIT, py + 2 * UNIT, UNIT, UNIT);
    } else {
      ctx.fillRect(px + 5 * UNIT, py + 7 * UNIT, UNIT * 2, UNIT);
    }
  }

  // Discrete swing frames.
  function batterFrame(swingT) {
    if (swingT === null) return 'stance';
    if (swingT < 0.34) return 'load';
    if (swingT < 0.7) return 'contact';
    return 'follow';
  }

  function drawBatterFigure(swingT, colors) {
    const bx = ZONE_CX - 116, by = ZONE_CY + 14;
    const pal = { 1: GB.quantize(colors.primary, 'dark'), 2: SKIN, 3: GB.quantize(colors.secondary, 'dark'), 4: GB.LIGHTEST };
    const body = [
      '  33  ',
      ' 3223 ',
      ' 3223 ',
      '  11  ',
      ' 1111 ',
      ' 1111 ',
      ' 1  1 ',
      ' 3  3 ',
      ' 3  3 ',
      '33  33',
    ];
    drawSprite(bx, by, UNIT, body, pal);

    const frame = batterFrame(swingT);
    ctx.fillStyle = GB.DARK;
    if (frame === 'stance') {
      ctx.fillRect(bx + 5 * UNIT, by - 3 * UNIT, UNIT, UNIT * 4);
    } else if (frame === 'load') {
      ctx.fillRect(bx + 6 * UNIT, by - 1 * UNIT, UNIT, UNIT * 4);
      ctx.fillRect(bx + 5 * UNIT, by - 2 * UNIT, UNIT, UNIT);
    } else if (frame === 'contact') {
      ctx.fillRect(bx + 6 * UNIT, by + 2 * UNIT, UNIT * 4, UNIT);
      ctx.fillRect(bx + 9 * UNIT, by + 1 * UNIT, UNIT, UNIT);
    } else {
      ctx.fillRect(bx + 3 * UNIT, by - 4 * UNIT, UNIT, UNIT * 4);
      ctx.fillRect(bx + 2 * UNIT, by - 5 * UNIT, UNIT, UNIT);
    }
  }

  // Flat pixel-block ball with a couple of "stitch" accent pixels — no arcs.
  function drawPixelBall(x, y, size) {
    const s = Math.max(4, Math.round(size / UNIT) * UNIT);
    const ox = Math.round(x - s / 2), oy = Math.round(y - s / 2);
    ctx.fillStyle = GB.LIGHTEST;
    ctx.fillRect(ox, oy, s, s);
    ctx.fillStyle = GB.DARKEST;
    ctx.fillRect(ox, oy + s / 2 - 1, s, 2);
    ctx.fillStyle = GB.LIGHT;
    ctx.fillRect(ox, oy, s, 2);
  }

  // Blocky corner-bracket reticle instead of a smooth stroked circle.
  // Each corner is an (outer anchor point, inward direction) pair; negative
  // fillRect dimensions draw back toward that anchor, so every bracket hugs
  // its true outer edge instead of just the inner corner.
  function drawReticle(x, y, color) {
    ctx.fillStyle = color || GB.DARKEST;
    const r = 16, L = 9, t = 3;
    const corners = [[-r, -r, 1, 1], [r, -r, -1, 1], [-r, r, 1, -1], [r, r, -1, -1]];
    corners.forEach(([ax, ay, dx, dy]) => {
      ctx.fillRect(x + ax, y + ay, L * dx, t * dy);
      ctx.fillRect(x + ax, y + ay, t * dx, L * dy);
    });
  }

  function drawZoneBox(highlightBall) {
    const tl = zoneToPx(-Sim.ZONE_HALF, Sim.ZONE_HALF);
    ctx.strokeStyle = highlightBall ? GB.DARKEST : GB.DARK;
    ctx.lineWidth = 3;
    ctx.strokeRect(tl.x, tl.y, ZONE_W, ZONE_H);
    ctx.lineWidth = 1;
    ctx.strokeStyle = GB.DARK;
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
    const colors = opts.colors || { primary: GB.LIGHT, secondary: GB.DARKEST };
    drawStadiumBackdrop(colors);
    drawZoneBox(opts.t !== null && opts.t >= 0.85);
    drawPitcherFigure(opts.t, colors);
    drawBatterFigure(opts.swingT != null ? opts.swingT : null, colors);

    // Ball — a flat pixel block, not a smooth anti-aliased circle
    if (opts.pending && opts.t !== null) {
      const pos = Sim.pitchPathPosition(opts.pending, opts.t);
      const px = zoneToPx(pos.x, pos.y);
      drawPixelBall(px.x, px.y, 3 + opts.t * 6);
    }

    // Cursor / aim reticle — blocky corner brackets, like a menu cursor
    if (opts.cursor) {
      const px = zoneToPx(opts.cursor.x, opts.cursor.y);
      drawReticle(px.x, px.y, GB.DARKEST);
    }

    if (opts.flash) {
      ctx.save();
      ctx.font = 'bold 26px "Courier New", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = GB.DARKEST;
      ctx.fillText(opts.flash.text, ZONE_CX + 3, 180 + 3);
      ctx.fillStyle = GB.LIGHTEST;
      ctx.fillText(opts.flash.text, ZONE_CX, 180);
      ctx.restore();
    }
    commit();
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

  // Tiny 2-block "running figure" blip for the overhead field view.
  function drawFielderBlip(x, y, color) {
    const ox = Math.round(x / 3) * 3, oy = Math.round(y / 3) * 3;
    ctx.fillStyle = GB.DARKEST;
    ctx.fillRect(ox - 4, oy + 5, 8, 2);
    ctx.fillStyle = color;
    ctx.fillRect(ox - 3, oy - 6, 6, 6);
    ctx.fillStyle = GB.LIGHTEST;
    ctx.fillRect(ox - 2, oy - 9, 4, 3);
  }

  function fielderPx(key, geo) {
    const f = FIELDER_POS[key];
    return { x: geo.cx + Math.sin(f.angle) * f.dist, y: geo.homeY - Math.cos(f.angle) * f.dist };
  }

  function drawField(bases, colors, fielderOverride) {
    if (!ctx) return;
    colors = colors || { primary: GB.LIGHT, secondary: GB.DARKEST };
    ctx.clearRect(0, 0, W, H);

    ctx.fillStyle = GB.LIGHTEST;
    ctx.fillRect(0, 0, W, H);

    const { cx, homeY, dSize } = fieldGeo();
    ctx.fillStyle = GB.LIGHT;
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
    ctx.fillStyle = GB.LIGHTEST;
    ctx.globalAlpha = 0.5;
    for (let i = -6; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(cx + i * 40, homeY);
      ctx.lineTo(cx + i * 40 + 260, homeY - 320);
      ctx.lineTo(cx + i * 40 + 290, homeY - 320);
      ctx.lineTo(cx + i * 40 + 30, homeY);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx, homeY);
    ctx.lineTo(cx + dSize, homeY - dSize);
    ctx.lineTo(cx, homeY - dSize * 2);
    ctx.lineTo(cx - dSize, homeY - dSize);
    ctx.closePath();
    ctx.clip();
    fillDither(cx - dSize, homeY - dSize * 2, dSize * 2, dSize * 2, GB.DARK, GB.LIGHT, 4);
    ctx.restore();

    ctx.fillStyle = GB.quantize(colors.secondary, 'dark');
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
      if (occupied) {
        ctx.fillStyle = GB.DARKEST;
        ctx.fillRect(-10, -10, 20, 20);
      }
      ctx.fillStyle = GB.LIGHTEST;
      ctx.fillRect(-8, -8, 16, 16);
      ctx.restore();
    }
    drawBase(baseCoords.first[0], baseCoords.first[1], !!(bases && bases[0]));
    drawBase(baseCoords.second[0], baseCoords.second[1], !!(bases && bases[1]));
    drawBase(baseCoords.third[0], baseCoords.third[1], !!(bases && bases[2]));

    ctx.fillStyle = GB.LIGHTEST;
    ctx.beginPath();
    ctx.moveTo(cx - 9, homeY - 9);
    ctx.lineTo(cx + 9, homeY - 9);
    ctx.lineTo(cx + 9, homeY);
    ctx.lineTo(cx, homeY + 8);
    ctx.lineTo(cx - 9, homeY);
    ctx.closePath();
    ctx.fill();

    // fielders — tiny pixel-blob sprites (head + body blocks), not circles
    const fielderColor = GB.quantize(colors.primary, 'dark');
    Object.keys(FIELDER_POS).forEach((key) => {
      const pos = (fielderOverride && fielderOverride[key]) || fielderPx(key, { cx, homeY, dSize });
      drawFielderBlip(pos.x, pos.y, key === 'P' ? GB.DARK : fielderColor);
    });

    commit();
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
      drawPixelBall(b.x, b.y, 5);
      commit();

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
      const r = 8 + t * 14;
      ctx.fillStyle = GB.DARKEST;
      const s = 3;
      ctx.fillRect(pos.x - r, pos.y - s / 2, s, s);
      ctx.fillRect(pos.x + r - s, pos.y - s / 2, s, s);
      ctx.fillRect(pos.x - s / 2, pos.y - r, s, s);
      ctx.fillRect(pos.x - s / 2, pos.y + r - s, s, s);
      ctx.restore();
      commit();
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
      drawPixelBall(x, y, 4);
      commit();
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
      ctx.fillStyle = GB.DARKEST;
      ctx.fillText(text, x, y - t * 30);
      ctx.restore();
      commit();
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
        ctx.fillStyle = GB.DARKEST;
        ctx.fillRect(px - 2, py - 2, 4, 4);
      });
      ctx.restore();
      commit();
      if (t < 1) animId = requestAnimationFrame(frame);
      else { animId = null; onDone && onDone(); }
    }
    animId = requestAnimationFrame(frame);
  }

  return { init, drawField, drawPitchCam, playSwingImpact, playFieldingPlay, stopAnim, zoneToPx, pxToZone };
})();
