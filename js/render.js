// Canvas rendering: a small retro diamond, runners on base, and a flourish
// ball animation when a batted ball is put in play.
window.WB = window.WB || {};

WB.Render = (function () {
  let canvas, ctx, W, H;
  let animId = null;

  function init(canvasEl) {
    canvas = canvasEl;
    ctx = canvas.getContext('2d');
    W = canvas.width;
    H = canvas.height;
  }

  function drawField(bases, colors) {
    if (!ctx) return;
    colors = colors || { primary: '#4CAF50', secondary: '#173d18' };
    ctx.clearRect(0, 0, W, H);

    // sky/backdrop
    ctx.fillStyle = '#0a1220';
    ctx.fillRect(0, 0, W, H);

    // outfield grass
    const cx = W / 2;
    const homeY = H - 46;
    ctx.fillStyle = '#1c4a22';
    ctx.beginPath();
    ctx.moveTo(cx, homeY);
    ctx.arc(cx, homeY, 300, Math.PI * 1.18, Math.PI * 1.82, false);
    ctx.closePath();
    ctx.fill();

    // mown stripes
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, homeY, 300, Math.PI * 1.18, Math.PI * 1.82, false);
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

    // dirt infield diamond
    const dSize = 150;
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

    // base positions
    const baseCoords = {
      home: [cx, homeY],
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

    // home plate (pentagon-ish)
    ctx.fillStyle = '#e9f1ff';
    ctx.beginPath();
    ctx.moveTo(cx - 9, homeY - 9);
    ctx.lineTo(cx + 9, homeY - 9);
    ctx.lineTo(cx + 9, homeY);
    ctx.lineTo(cx, homeY + 8);
    ctx.lineTo(cx - 9, homeY);
    ctx.closePath();
    ctx.fill();

    // pitcher's mound
    ctx.fillStyle = '#a9713f';
    ctx.beginPath();
    ctx.ellipse(cx, homeY - dSize, 16, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    // batter figure
    ctx.fillStyle = colors.primary;
    ctx.fillRect(cx - 24, homeY - 34, 10, 26);
    ctx.beginPath();
    ctx.arc(cx - 19, homeY - 40, 7, 0, Math.PI * 2);
    ctx.fill();

    // pitcher figure
    ctx.fillStyle = '#cfd8f5';
    ctx.fillRect(cx - 5, homeY - dSize - 22, 10, 22);
    ctx.beginPath();
    ctx.arc(cx, homeY - dSize - 28, 6, 0, Math.PI * 2);
    ctx.fill();

    return { cx, homeY, dSize };
  }

  function stopAnim() {
    if (animId) { cancelAnimationFrame(animId); animId = null; }
  }

  // Simple flourish: arcs a dot from home plate outward based on outcome.
  function playHitAnimation(outcome, bases, colors, onDone) {
    stopAnim();
    const geo = drawField(bases, colors);
    if (!geo) { onDone && onDone(); return; }
    const { cx, homeY } = geo;

    const paths = {
      groundout: { angle: -0.15, dist: 130, height: 6, dur: 420 },
      infield_single: { angle: 0.35, dist: 110, height: 8, dur: 380 },
      popout: { angle: 0.05, dist: 70, height: 120, dur: 650 },
      lineout: { angle: 0.2, dist: 190, height: 30, dur: 380 },
      flyout: { angle: -0.3, dist: 230, height: 90, dur: 700 },
      single: { angle: 0.25, dist: 200, height: 40, dur: 500 },
      double: { angle: -0.4, dist: 270, height: 70, dur: 650 },
      triple: { angle: 0.5, dist: 290, height: 80, dur: 750 },
      homerun: { angle: -0.05, dist: 340, height: 160, dur: 950 },
    };
    const p = paths[outcome] || paths.single;
    const start = performance.now();

    function frame(now) {
      const t = Math.min(1, (now - start) / p.dur);
      drawField(bases, colors);
      const dist = p.dist * t;
      const bx = cx + Math.sin(p.angle) * dist;
      const by = homeY - Math.cos(p.angle) * dist - Math.sin(t * Math.PI) * p.height;

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(bx, by, 4, 0, Math.PI * 2);
      ctx.fill();

      // trailing dot
      ctx.globalAlpha = 0.35;
      const t2 = Math.max(0, t - 0.08);
      const bx2 = cx + Math.sin(p.angle) * (p.dist * t2);
      const by2 = homeY - Math.cos(p.angle) * (p.dist * t2) - Math.sin(t2 * Math.PI) * p.height;
      ctx.beginPath();
      ctx.arc(bx2, by2, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;

      if (t < 1) {
        animId = requestAnimationFrame(frame);
      } else {
        animId = null;
        if (outcome === 'homerun') sparkBurst(bx, by, colors, () => onDone && onDone());
        else onDone && onDone();
      }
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

  return { init, drawField, playHitAnimation, stopAnim };
})();
