'use strict';

(() => {
  const canvas = document.getElementById('hearth-canvas');
  const ctx = canvas.getContext('2d', { alpha: false });
  const sceneEl = document.getElementById('scene');
  const controlBar = document.getElementById('control-bar');
  const hintPill = document.getElementById('hint-pill');
  const btnAudio = document.getElementById('btn-audio');
  const audioLabel = document.getElementById('audio-label');
  const btnPulse = document.getElementById('btn-pulse');
  const btnFullscreen = document.getElementById('btn-fullscreen');
  const warpSlider = document.getElementById('warp-slider');
  const warpReadout = document.getElementById('warp-readout');

  const audio = new window.HearthAudioEngine();

  // Normalized bounding boxes measured from hearth-frame.webp (1344x756)
  const FRAME_W = 1344;
  const FRAME_H = 756;
  const FIREBOX = { x0: 0.112, y0: 0.332, x1: 0.390, y1: 0.670 };
  const VIEWPORT = { x0: 0.508, y0: 0.268, x1: 1.000, y1: 0.720 };

  // Load lightweight transparent WebP cutouts
  const frameImg = new Image();
  frameImg.src = '/assets/hearth-frame.webp?v=2';
  const fuelImg = new Image();
  fuelImg.src = '/assets/fuel-core.webp';

  let width = 1280;
  let height = 720;
  let dpr = 1;
  let frameRect = { x: 0, y: 0, w: 1280, h: 720 };

  // Interactive state
  let warpTarget = 0.18;
  let warp = 0.18;
  let pulseEnergy = 0; // decays from 1 -> 0
  let pulseWaves = []; // expanding plasma rings
  let time = 0;
  let lastTs = 0;
  let hasInteracted = false;
  let hideTimer = null;

  // Starfield for viewport
  const STAR_COUNT = 210;
  const stars = [];
  for (let i = 0; i < STAR_COUNT; i++) {
    stars.push(makeStar(true));
  }

  function makeStar(randomX) {
    const huePick = Math.random();
    let color = '#fff7ec';
    if (huePick < 0.18) color = '#a8d5ff';
    else if (huePick < 0.32) color = '#ffd8a8';
    else if (huePick < 0.42) color = '#f7b2d9';
    return {
      x: randomX ? Math.random() : 1.04 + Math.random() * 0.12,
      y: Math.random(),
      z: 0.2 + Math.random() * 0.95, // depth / speed multiplier
      size: 0.7 + Math.random() * 1.9,
      twinklePhase: Math.random() * Math.PI * 2,
      twinkleSpeed: 1.2 + Math.random() * 2.5,
      color,
    };
  }

  // Passing shaded asteroids for viewport
  const asteroids = [];
  for (let i = 0; i < 6; i++) {
    asteroids.push(makeAsteroid(true));
  }

  function makeAsteroid(randomX) {
    const sides = 7 + Math.floor(Math.random() * 4);
    const verts = [];
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      const r = 0.72 + Math.random() * 0.38;
      verts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
    }
    return {
      x: randomX ? Math.random() * 1.2 - 0.1 : 1.12 + Math.random() * 0.35,
      y: 0.12 + Math.random() * 0.76,
      r: 0.025 + Math.random() * 0.055, // relative to viewport height
      speed: 0.018 + Math.random() * 0.036,
      angle: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 0.45,
      verts,
      tint: Math.random() < 0.5 ? '#5c5552' : '#4a4e5c',
    };
  }

  // Flame ribbons & plasma embers inside firebox
  const flames = [];
  for (let i = 0; i < 36; i++) {
    flames.push(makeFlame(true));
  }

  function makeFlame(randomLife) {
    return {
      x: 0.12 + Math.random() * 0.76, // normalized inside firebox
      y: 0.78 + Math.random() * 0.12,
      vx: (Math.random() - 0.5) * 0.06,
      vy: 0.42 + Math.random() * 0.52,
      life: randomLife ? Math.random() : 0,
      maxLife: 0.55 + Math.random() * 0.65,
      radius: 0.075 + Math.random() * 0.105,
      phase: Math.random() * Math.PI * 2,
      kind: Math.random(), // 0..0.7 warm amber, 0.7..1 white-gold/peach
    };
  }

  const embers = [];
  for (let i = 0; i < 55; i++) {
    embers.push(makeEmber(true));
  }

  function makeEmber(randomLife) {
    return {
      x: 0.10 + Math.random() * 0.80,
      y: 0.72 + Math.random() * 0.22,
      vx: (Math.random() - 0.5) * 0.14,
      vy: 0.28 + Math.random() * 0.55,
      life: randomLife ? Math.random() : 0,
      maxLife: 1.0 + Math.random() * 1.4,
      size: 1.1 + Math.random() * 2.4,
      phase: Math.random() * Math.PI * 2,
      cyan: false,
    };
  }

  // Soft fairy light positions along top bulkhead (normalized to frame image)
  const fairyLights = [
    [0.127, 0.132], [0.165, 0.151], [0.205, 0.166], [0.246, 0.171],
    [0.288, 0.166], [0.332, 0.153], [0.378, 0.139], [0.432, 0.158],
    [0.486, 0.178], [0.542, 0.176], [0.598, 0.162], [0.654, 0.148],
    [0.712, 0.162], [0.768, 0.172], [0.824, 0.165], [0.880, 0.150],
    [0.935, 0.138],
  ];

  // Viewport condensation / frost glints ("window weather")
  const frostSpecks = [];
  for (let i = 0; i < 42; i++) {
    frostSpecks.push({
      x: Math.random(),
      y: Math.random(),
      r: 0.8 + Math.random() * 2.2,
      alpha: 0.05 + Math.random() * 0.14,
      phase: Math.random() * Math.PI * 2,
    });
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Cover-fit calculation so frame fills edge-to-edge cleanly
    const imgAspect = FRAME_W / FRAME_H;
    const viewAspect = width / height;
    let rw, rh, rx, ry;
    if (viewAspect > imgAspect) {
      rw = width;
      rh = width / imgAspect;
      rx = 0;
      ry = (height - rh) * 0.5;
    } else {
      rh = height;
      rw = height * imgAspect;
      rx = (width - rw) * 0.5;
      ry = 0;
    }
    frameRect = { x: rx, y: ry, w: rw, h: rh };
  }

  function normToFrame(nx, ny) {
    return {
      x: frameRect.x + nx * frameRect.w,
      y: frameRect.y + ny * frameRect.h,
    };
  }

  function getWarpLabel(val) {
    if (val < 12) return 'Adrift';
    if (val < 30) return 'Cruise';
    if (val < 52) return 'Warp 2';
    if (val < 74) return 'Warp 5';
    if (val < 92) return 'Warp 8';
    return 'Slipstream';
  }

  function updateWarpUI() {
    const pct = Number(warpSlider.value);
    warpSlider.style.setProperty('--pct', `${pct}%`);
    warpReadout.textContent = getWarpLabel(pct);
    warpTarget = pct / 100;
    audio.setWarp(warpTarget);
  }

  function triggerPulse(clientX, clientY) {
    pulseEnergy = Math.min(1.35, pulseEnergy + 1.0);
    hasInteracted = true;
    hintPill.classList.remove('visible');

    // Determine pulse origin normalized inside firebox
    const fx0 = frameRect.x + FIREBOX.x0 * frameRect.w;
    const fy0 = frameRect.y + FIREBOX.y0 * frameRect.h;
    const fw = (FIREBOX.x1 - FIREBOX.x0) * frameRect.w;
    const fh = (FIREBOX.y1 - FIREBOX.y0) * frameRect.h;

    let ox = 0.5;
    let oy = 0.62;
    if (typeof clientX === 'number' && typeof clientY === 'number') {
      const lx = (clientX - fx0) / fw;
      const ly = (clientY - fy0) / fh;
      if (lx >= 0 && lx <= 1 && ly >= 0 && ly <= 1) {
        ox = lx;
        oy = ly;
      }
    }

    pulseWaves.push({ x: ox, y: oy, r: 0.04, life: 0, maxLife: 0.95 });

    // Spawn extra plasma sparks bursting upward
    for (let i = 0; i < 26; i++) {
      const angle = -Math.PI * 0.1 - Math.random() * Math.PI * 0.8;
      const speed = 0.35 + Math.random() * 0.78;
      embers.push({
        x: ox + (Math.random() - 0.5) * 0.18,
        y: oy + (Math.random() - 0.5) * 0.1,
        vx: Math.cos(angle) * speed * 0.65,
        vy: Math.abs(Math.sin(angle)) * speed + 0.25,
        life: 0,
        maxLife: 0.8 + Math.random() * 1.1,
        size: 1.5 + Math.random() * 3.0,
        phase: Math.random() * Math.PI * 2,
        cyan: Math.random() < 0.35,
      });
    }
    if (embers.length > 140) {
      embers.splice(0, embers.length - 140);
    }

    audio.pulse();
    showControls();
  }

  function showControls() {
    controlBar.classList.remove('hidden');
    if (hideTimer) clearTimeout(hideTimer);
    hideTimer = window.setTimeout(() => {
      controlBar.classList.add('hidden');
    }, 3600);
  }

  function drawViewport(dt) {
    const vx = frameRect.x + VIEWPORT.x0 * frameRect.w;
    const vy = frameRect.y + VIEWPORT.y0 * frameRect.h;
    const vw = (VIEWPORT.x1 - VIEWPORT.x0) * frameRect.w;
    const vh = (VIEWPORT.y1 - VIEWPORT.y0) * frameRect.h;

    ctx.save();
    ctx.beginPath();
    ctx.rect(vx, vy, vw, vh);
    ctx.clip();

    // Deep space backdrop
    const bg = ctx.createLinearGradient(vx, vy, vx + vw, vy + vh);
    bg.addColorStop(0, '#070914');
    bg.addColorStop(0.55, '#0b0c1c');
    bg.addColorStop(1, '#120b18');
    ctx.fillStyle = bg;
    ctx.fillRect(vx, vy, vw, vh);

    // Glowing multi-layered holiday nebula (drifts gently + brightens softly at high warp)
    const drift = Math.sin(time * 0.08) * vw * 0.03;
    const warpGlow = 0.85 + warp * 0.45 + pulseEnergy * 0.12;

    const nebulas = [
      { cx: vx + vw * 0.34 + drift, cy: vy + vh * 0.44, r: vw * 0.46, c0: `rgba(182, 68, 128, ${0.34 * warpGlow})`, c1: 'rgba(65, 22, 72, 0)' },
      { cx: vx + vw * 0.62 - drift * 0.8, cy: vy + vh * 0.56, r: vw * 0.42, c0: `rgba(64, 152, 198, ${0.30 * warpGlow})`, c1: 'rgba(18, 52, 88, 0)' },
      { cx: vx + vw * 0.48 + Math.cos(time * 0.06) * vw * 0.025, cy: vy + vh * 0.38, r: vw * 0.30, c0: `rgba(255, 168, 92, ${0.24 * warpGlow})`, c1: 'rgba(160, 62, 24, 0)' },
      { cx: vx + vw * 0.82, cy: vy + vh * 0.30, r: vw * 0.28, c0: `rgba(128, 86, 220, ${0.22 * warpGlow})`, c1: 'rgba(32, 18, 72, 0)' },
    ];

    ctx.globalCompositeOperation = 'screen';
    for (const n of nebulas) {
      const g = ctx.createRadialGradient(n.cx, n.cy, 0, n.cx, n.cy, n.r);
      g.addColorStop(0, n.c0);
      g.addColorStop(1, n.c1);
      ctx.fillStyle = g;
      ctx.fillRect(vx, vy, vw, vh);
    }

    // Distant nebula dust ribbons
    ctx.globalAlpha = 0.14 + warp * 0.08;
    const ribbon = ctx.createLinearGradient(vx, vy + vh * 0.2, vx + vw, vy + vh * 0.8);
    ribbon.addColorStop(0, 'rgba(255, 182, 128, 0)');
    ribbon.addColorStop(0.35, 'rgba(255, 162, 130, 0.5)');
    ribbon.addColorStop(0.65, 'rgba(120, 210, 255, 0.45)');
    ribbon.addColorStop(1, 'rgba(140, 110, 255, 0)');
    ctx.fillStyle = ribbon;
    ctx.beginPath();
    ctx.moveTo(vx, vy + vh * 0.16);
    ctx.bezierCurveTo(
      vx + vw * 0.35, vy + vh * (0.36 + Math.sin(time * 0.1) * 0.04),
      vx + vw * 0.65, vy + vh * (0.58 - Math.cos(time * 0.09) * 0.04),
      vx + vw, vy + vh * 0.42
    );
    ctx.lineTo(vx + vw, vy + vh * 0.72);
    ctx.bezierCurveTo(
      vx + vw * 0.6, vy + vh * (0.80 - Math.cos(time * 0.09) * 0.04),
      vx + vw * 0.3, vy + vh * (0.56 + Math.sin(time * 0.1) * 0.04),
      vx, vy + vh * 0.40
    );
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    // Stars & dynamic warp-speed star trails
    const speedFactor = 0.015 + Math.pow(warp, 2.1) * 1.45;
    const trailLenFactor = Math.pow(warp, 1.8) * vw * 0.28;

    for (let i = 0; i < stars.length; i++) {
      const s = stars[i];
      s.x -= speedFactor * s.z * dt;
      if (s.x < -0.15) {
        stars[i] = makeStar(false);
        continue;
      }

      const sx = vx + s.x * vw;
      const sy = vy + s.y * vh;
      const twinkle = 0.62 + 0.38 * Math.sin(time * s.twinkleSpeed + s.twinklePhase);
      const trailLen = trailLenFactor * s.z;

      if (trailLen > 2.2) {
        const grad = ctx.createLinearGradient(sx, sy, sx + trailLen, sy);
        grad.addColorStop(0, s.color);
        grad.addColorStop(0.35, warp > 0.6 ? 'rgba(182, 224, 255, 0.65)' : 'rgba(255, 228, 198, 0.45)');
        grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.strokeStyle = grad;
        ctx.lineWidth = Math.max(0.8, s.size * (0.7 + warp * 0.5));
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + trailLen, sy);
        ctx.stroke();
      } else {
        ctx.globalAlpha = twinkle;
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(sx, sy, s.size * s.z, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }

    // Passing shaded asteroids with warm rim highlight
    const astSpeedMult = 0.7 + Math.pow(warp, 1.6) * 4.8;
    for (let i = 0; i < asteroids.length; i++) {
      const a = asteroids[i];
      a.x -= a.speed * astSpeedMult * dt;
      a.angle += a.spin * (0.8 + warp * 0.9) * dt;
      if (a.x < -0.22) {
        asteroids[i] = makeAsteroid(false);
        continue;
      }

      const ax = vx + a.x * vw;
      const ay = vy + a.y * vh;
      const ar = a.r * vh;

      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(a.angle);

      ctx.beginPath();
      for (let k = 0; k < a.verts.length; k++) {
        const pt = a.verts[k];
        if (k === 0) ctx.moveTo(pt.x * ar, pt.y * ar);
        else ctx.lineTo(pt.x * ar, pt.y * ar);
      }
      ctx.closePath();

      const ag = ctx.createRadialGradient(-ar * 0.35, -ar * 0.3, ar * 0.1, 0, 0, ar * 1.15);
      ag.addColorStop(0, '#9b897e');
      ag.addColorStop(0.45, a.tint);
      ag.addColorStop(1, '#191a24');
      ctx.fillStyle = ag;
      ctx.fill();

      // Subtle warm rim from the ship's nebula side
      ctx.strokeStyle = 'rgba(255, 198, 152, 0.28)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.restore();
    }

    // Subtle viewport glass shimmer & faint frost specks ("window weather")
    for (let i = 0; i < frostSpecks.length; i++) {
      const f = frostSpecks[i];
      const fx = vx + f.x * vw;
      const fy = vy + f.y * vh;
      const shimmer = f.alpha * (0.65 + 0.35 * Math.sin(time * 0.9 + f.phase));
      ctx.fillStyle = `rgba(218, 236, 255, ${shimmer.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(fx, fy, f.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Diagonal faint viewport glass sheen
    const sheen = ctx.createLinearGradient(vx, vy, vx + vw * 0.65, vy + vh);
    sheen.addColorStop(0, 'rgba(255, 224, 192, 0.06)');
    sheen.addColorStop(0.4, 'rgba(180, 220, 255, 0.025)');
    sheen.addColorStop(1, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(vx, vy, vw, vh);

    ctx.restore();
  }

  function drawFirebox(dt) {
    const fx = frameRect.x + FIREBOX.x0 * frameRect.w;
    const fy = frameRect.y + FIREBOX.y0 * frameRect.h;
    const fw = (FIREBOX.x1 - FIREBOX.x0) * frameRect.w;
    const fh = (FIREBOX.y1 - FIREBOX.y0) * frameRect.h;

    const flickerFreq = 5.5 + warp * 9.5;
    const flicker =
      0.86 +
      0.08 * Math.sin(time * flickerFreq) +
      0.06 * Math.sin(time * (flickerFreq * 2.13) + 1.4) +
      pulseEnergy * 0.45;

    ctx.save();
    ctx.beginPath();
    ctx.rect(fx, fy, fw, fh);
    ctx.clip();

    // Recessed firebox chamber backplate
    const back = ctx.createRadialGradient(
      fx + fw * 0.5, fy + fh * 0.72, fw * 0.05,
      fx + fw * 0.5, fy + fh * 0.58, fw * 0.78
    );
    back.addColorStop(0, pulseEnergy > 0.25 ? '#7c3416' : '#4a1d0b');
    back.addColorStop(0.55, '#1d0d08');
    back.addColorStop(1, '#090606');
    ctx.fillStyle = back;
    ctx.fillRect(fx, fy, fw, fh);

    // Subtle recessed steel chamber ribs
    ctx.strokeStyle = 'rgba(255, 165, 92, 0.07)';
    ctx.lineWidth = 1;
    for (let i = 1; i <= 4; i++) {
      const lx = fx + (fw * i) / 5;
      ctx.beginPath();
      ctx.moveTo(lx, fy);
      ctx.lineTo(lx, fy + fh);
      ctx.stroke();
    }

    // Rear plasma core glow behind fuel logs
    ctx.globalCompositeOperation = 'lighter';
    const coreGlow = ctx.createRadialGradient(
      fx + fw * 0.5, fy + fh * 0.68, 0,
      fx + fw * 0.5, fy + fh * 0.68, fw * (0.48 + pulseEnergy * 0.22)
    );
    coreGlow.addColorStop(0, `rgba(255, 224, 150, ${Math.min(1, 0.58 * flicker)})`);
    coreGlow.addColorStop(0.45, `rgba(255, 118, 34, ${Math.min(1, 0.44 * flicker)})`);
    if (warp > 0.45 || pulseEnergy > 0.15) {
      coreGlow.addColorStop(0.75, `rgba(92, 188, 255, ${Math.min(0.45, (warp * 0.2 + pulseEnergy * 0.35))})`);
    }
    coreGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = coreGlow;
    ctx.fillRect(fx, fy, fw, fh);

    // Sculpted flickering plasma flame tongues (behind fuel sprite)
    const speedBoost = 1 + warp * 0.75 + pulseEnergy * 0.85;
    for (let i = 0; i < flames.length; i++) {
      const p = flames[i];
      p.life += dt * (0.95 + warp * 0.55);
      if (p.life >= p.maxLife) {
        flames[i] = makeFlame(false);
        continue;
      }

      const t = p.life / p.maxLife;
      const fade = Math.sin(t * Math.PI);
      const sway = Math.sin(time * (4.2 + warp * 6.0) + p.phase + t * 5.0) * 0.04;
      p.x += (p.vx + sway) * dt * (1 + warp * 0.35);
      p.y -= p.vy * speedBoost * dt * 0.44;

      const px = fx + p.x * fw;
      const py = fy + p.y * fh;
      const flameW = p.radius * fw * 0.62 * (1 - t * 0.45) * (0.92 + pulseEnergy * 0.3);
      const flameH = flameW * (2.35 + warp * 0.55 + Math.sin(time * 8 + p.phase) * 0.25);
      const tipX = px + Math.sin(time * (5.2 + warp * 5.5) + p.phase) * flameW * 0.65;
      const tipY = py - flameH;

      const g = ctx.createLinearGradient(px, py + flameW * 0.4, tipX, tipY);
      if (pulseEnergy > 0.28 && i % 4 === 0) {
        g.addColorStop(0, `rgba(220, 246, 255, ${0.58 * fade})`);
        g.addColorStop(0.45, `rgba(98, 194, 255, ${0.38 * fade})`);
        g.addColorStop(1, 'rgba(30, 80, 180, 0)');
      } else if (p.kind > 0.6) {
        g.addColorStop(0, `rgba(255, 248, 212, ${0.65 * fade})`);
        g.addColorStop(0.38, `rgba(255, 178, 56, ${0.46 * fade})`);
        g.addColorStop(0.75, `rgba(235, 76, 14, ${0.22 * fade})`);
        g.addColorStop(1, 'rgba(140, 22, 0, 0)');
      } else {
        g.addColorStop(0, `rgba(255, 208, 92, ${0.55 * fade})`);
        g.addColorStop(0.45, `rgba(242, 92, 18, ${0.34 * fade})`);
        g.addColorStop(1, 'rgba(120, 18, 0, 0)');
      }

      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(px - flameW * 0.65, py + flameW * 0.25);
      ctx.bezierCurveTo(
        px - flameW * 0.85, py - flameH * 0.35,
        tipX - flameW * 0.25, tipY + flameH * 0.22,
        tipX, tipY
      );
      ctx.bezierCurveTo(
        tipX + flameW * 0.25, tipY + flameH * 0.22,
        px + flameW * 0.85, py - flameH * 0.35,
        px + flameW * 0.65, py + flameW * 0.25
      );
      ctx.quadraticCurveTo(px, py + flameW * 0.6, px - flameW * 0.65, py + flameW * 0.25);
      ctx.closePath();
      ctx.fill();
    }

    ctx.globalCompositeOperation = 'source-over';

    // Draw the Nano Banana transparent fuel-core.webp sprite seated inside the hearth
    if (fuelImg.complete && fuelImg.naturalWidth > 0) {
      const spriteW = fw * 0.84;
      const spriteH = spriteW * (fuelImg.naturalHeight / fuelImg.naturalWidth);
      const sx = fx + (fw - spriteW) * 0.5;
      const sy = fy + fh * 0.96 - spriteH;
      ctx.drawImage(fuelImg, sx, sy, spriteW, spriteH);

      // Subtle glowing pulse overlay on the thermal cracks
      if (pulseEnergy > 0.04 || warp > 0.35) {
        ctx.globalCompositeOperation = 'screen';
        const fuelGlow = ctx.createRadialGradient(
          fx + fw * 0.5, sy + spriteH * 0.55, spriteW * 0.05,
          fx + fw * 0.5, sy + spriteH * 0.55, spriteW * 0.52
        );
        fuelGlow.addColorStop(0, `rgba(255, 188, 98, ${Math.min(0.65, 0.14 + pulseEnergy * 0.42 + warp * 0.12)})`);
        fuelGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = fuelGlow;
        ctx.fillRect(fx, fy, fw, fh);
        ctx.globalCompositeOperation = 'source-over';
      }
    }

    // Foreground soft flame wisps & rising embers
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 12; i++) {
      const p = flames[i];
      const t = p.life / p.maxLife;
      const fade = Math.sin(t * Math.PI) * 0.48;
      const px = fx + p.x * fw;
      const py = fy + (p.y + 0.04) * fh;
      const rad = p.radius * fw * 0.65 * (1 - t * 0.5);
      const g = ctx.createRadialGradient(px, py, 0, px, py, rad);
      g.addColorStop(0, `rgba(255, 232, 168, ${fade})`);
      g.addColorStop(0.55, `rgba(255, 118, 28, ${fade * 0.5})`);
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(px, py, rad, 0, Math.PI * 2);
      ctx.fill();
    }

    // Rising embers & plasma sparks
    for (let i = embers.length - 1; i >= 0; i--) {
      const e = embers[i];
      e.life += dt;
      if (e.life >= e.maxLife) {
        if (i < 55) {
          embers[i] = makeEmber(false);
        } else {
          embers.splice(i, 1);
        }
        continue;
      }

      const t = e.life / e.maxLife;
      e.x += (e.vx + Math.sin(time * 5 + e.phase) * 0.08) * dt;
      e.y -= e.vy * (0.75 + warp * 0.55) * dt;

      const ex = fx + e.x * fw;
      const ey = fy + e.y * fh;
      const alpha = (1 - t) * (0.75 + 0.25 * Math.sin(time * 18 + e.phase));

      ctx.fillStyle = e.cyan
        ? `rgba(148, 226, 255, ${alpha.toFixed(3)})`
        : `rgba(255, ${Math.round(215 - t * 95)}, ${Math.round(110 - t * 80)}, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(ex, ey, e.size * (1 - t * 0.4), 0, Math.PI * 2);
      ctx.fill();
    }

    // Expanding plasma pulse rings
    for (let i = pulseWaves.length - 1; i >= 0; i--) {
      const w = pulseWaves[i];
      w.life += dt;
      if (w.life >= w.maxLife) {
        pulseWaves.splice(i, 1);
        continue;
      }
      const t = w.life / w.maxLife;
      const eased = 1 - Math.pow(1 - t, 3);
      const rx = fx + w.x * fw;
      const ry = fy + w.y * fh;
      const rad = (0.04 + eased * 0.65) * fw;
      const alpha = (1 - t) * 0.72;

      ctx.strokeStyle = `rgba(255, 220, 168, ${alpha.toFixed(3)})`;
      ctx.lineWidth = Math.max(1, (1 - t) * 4.5);
      ctx.beginPath();
      ctx.arc(rx, ry, rad, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = `rgba(110, 204, 255, ${(alpha * 0.55).toFixed(3)})`;
      ctx.lineWidth = Math.max(0.8, (1 - t) * 2.2);
      ctx.beginPath();
      ctx.arc(rx, ry, rad * 0.88, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawAmbientLighting() {
    const flicker =
      0.88 +
      0.07 * Math.sin(time * (5.5 + warp * 9.5)) +
      0.05 * Math.sin(time * 13.7 + 0.8) +
      pulseEnergy * 0.42;

    const hcx = frameRect.x + 0.250 * frameRect.w;
    const hcy = frameRect.y + 0.510 * frameRect.h;
    const hr = frameRect.w * (0.28 + pulseEnergy * 0.08);

    ctx.save();
    ctx.globalCompositeOperation = 'screen';

    // Warm firelight spilling onto brushed steel wall, mug, and mini tree
    const spill = ctx.createRadialGradient(hcx, hcy, hr * 0.15, hcx, hcy, hr);
    spill.addColorStop(0, `rgba(255, 148, 56, ${Math.min(0.45, 0.22 * flicker)})`);
    spill.addColorStop(0.55, `rgba(255, 102, 28, ${Math.min(0.28, 0.10 * flicker)})`);
    spill.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = spill;
    ctx.fillRect(0, 0, width, height);

    // Subtle twinkle on the holiday string lights along top bulkhead
    for (let i = 0; i < fairyLights.length; i++) {
      const [nx, ny] = fairyLights[i];
      const p = normToFrame(nx, ny);
      const tw = 0.55 + 0.45 * Math.sin(time * (1.8 + (i % 3) * 0.6) + i * 1.37);
      const lr = Math.max(8, frameRect.w * 0.012) * (0.85 + tw * 0.3);
      const lg = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, lr);
      lg.addColorStop(0, `rgba(255, 224, 152, ${(0.42 * tw).toFixed(3)})`);
      lg.addColorStop(1, 'rgba(255, 160, 64, 0)');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.arc(p.x, p.y, lr, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  function render(ts) {
    if (!lastTs) lastTs = ts;
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;
    time += dt;

    // Smooth warp and pulse decay
    warp += (warpTarget - warp) * Math.min(1, dt * 4.5);
    pulseEnergy *= Math.pow(0.22, dt);
    if (pulseEnergy < 0.005) pulseEnergy = 0;

    ctx.fillStyle = '#08090c';
    ctx.fillRect(0, 0, width, height);

    // 1. Space viewport behind right cutout
    drawViewport(dt);

    // 2. Plasma firebox + fuel core sprite behind left cutout
    drawFirebox(dt);

    // 3. Brushed steel room frame cutout on top
    if (frameImg.complete && frameImg.naturalWidth > 0) {
      ctx.drawImage(frameImg, frameRect.x, frameRect.y, frameRect.w, frameRect.h);
    }

    // 4. Warm firelight spill & fairy light twinkle composited over frame
    drawAmbientLighting();

    requestAnimationFrame(render);
  }

  // Event listeners
  window.addEventListener('resize', resize);

  sceneEl.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.control-bar')) return;
    triggerPulse(e.clientX, e.clientY);
  });

  ['pointermove', 'touchstart', 'keydown'].forEach((evt) => {
    window.addEventListener(evt, showControls, { passive: true });
  });

  btnAudio.addEventListener('click', async (e) => {
    e.stopPropagation();
    const isOn = await audio.toggle();
    btnAudio.setAttribute('aria-pressed', String(isOn));
    audioLabel.textContent = isOn ? 'Mute' : 'Sound';
    showControls();
  });

  btnPulse.addEventListener('click', (e) => {
    e.stopPropagation();
    triggerPulse();
  });

  warpSlider.addEventListener('input', () => {
    updateWarpUI();
    showControls();
  });

  btnFullscreen.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
    showControls();
  });

  document.addEventListener('fullscreenchange', () => {
    btnFullscreen.setAttribute('aria-pressed', String(Boolean(document.fullscreenElement)));
  });

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space') {
      e.preventDefault();
      triggerPulse();
    } else if (e.key === 'm' || e.key === 'M') {
      btnAudio.click();
    } else if (e.key === 'f' || e.key === 'F') {
      btnFullscreen.click();
    }
  });

  // Boot straight into the fireplace
  resize();
  updateWarpUI();
  showControls();

  window.setTimeout(() => {
    if (!hasInteracted) hintPill.classList.add('visible');
    window.setTimeout(() => hintPill.classList.remove('visible'), 5200);
  }, 1000);

  requestAnimationFrame(render);
})();
