/**
 * Optical Screen-Blend Flare, Bokeh, Starburst & Shooting-Streak Renderer.
 *
 * Renders on a dedicated transparent Canvas2D layered with CSS `mix-blend-mode: screen`.
 * This delivers true HDR-style additive lens flares, starburst diffraction rays,
 * warm dreamy bokeh circles, and radial stardust streaks over live camera video
 * with 100% iOS Safari / Android Chrome compatibility and zero dark-alpha fringes.
 */

export class OpticalFxLayer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d", { alpha: true });
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.bokehOrbs = [];
    this.twinkleStars = [];
    this.streaks = [];
    this.burstFlash = 0;

    this._initAtmosphere();
    this.resize(this.width, this.height);
  }

  _initAtmosphere() {
    // 36 multi-depth warm out-of-focus bokeh circles (including larger lens bokeh near corners like Screenshot 1)
    this.bokehOrbs = Array.from({ length: 36 }, (_, i) => {
      const isForeground = i < 10;
      // Push foreground large bokeh gently toward outer perimeter so tree center stays super sharp
      let x = Math.random();
      let y = Math.random();
      if (isForeground) {
        const ang = (i / 10) * Math.PI * 2 + Math.random() * 0.45;
        const rad = 0.36 + Math.random() * 0.24;
        x = (0.5 + Math.cos(ang) * rad + 1) % 1;
        y = (0.5 + Math.sin(ang) * rad + 1) % 1;
      }
      return {
        x,
        y,
        r: isForeground ? 26 + Math.random() * 30 : 9 + Math.random() * 20,
        vx: (Math.random() - 0.5) * (isForeground ? 0.022 : 0.016),
        vy: (Math.random() - 0.5) * 0.015 - 0.005,
        phase: Math.random() * Math.PI * 2,
        colorIdx: i % 4,
        alpha: isForeground ? 0.34 + Math.random() * 0.28 : 0.28 + Math.random() * 0.42,
      };
    });

    // 68 delicate 4-point diamond stars (✦) twinkling across the outer AR space
    this.twinkleStars = Array.from({ length: 68 }, () => ({
      x: Math.random(),
      y: Math.random(),
      size: 2.6 + Math.random() * 5.6,
      phase: Math.random() * Math.PI * 2,
      speed: 1.8 + Math.random() * 2.8,
      driftX: (Math.random() - 0.5) * 0.016,
      driftY: (Math.random() - 0.5) * 0.016,
    }));

    // 54 floating soft micro-dust motes across the camera view
    this.outerMotes = Array.from({ length: 54 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: 1.0 + Math.random() * 2.4,
      vx: (Math.random() - 0.5) * 0.024,
      vy: 0.012 + Math.random() * 0.028,
      phase: Math.random() * Math.PI * 2,
    }));

    // Radial shooting stardust streaks pool
    this.streaks = [];
  }

  resize(width, height) {
    this.width = width;
    this.height = height;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(width * this.dpr);
    this.canvas.height = Math.round(height * this.dpr);
  }

  /**
   * Trigger dramatic shooting-star explosion when palm opens (Fist -> Christmas Tree!).
   */
  triggerBloomStreaks(originX, originY, count = 68) {
    this.burstFlash = 1.0;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.28;
      const speed = 280 + Math.random() * 680;
      this.streaks.push({
        x: originX + (Math.random() - 0.5) * 34,
        y: originY + (Math.random() - 0.5) * 44,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        length: 30 + Math.random() * 82,
        width: 1.1 + Math.random() * 2.0,
        life: 1.0,
        decay: 0.72 + Math.random() * 0.68,
        warm: Math.random() < 0.62,
      });
    }
  }

  _spawnAmbientStreak(originX, originY, spreadPx) {
    if (this.streaks.length > 115) return;
    const angle = Math.random() * Math.PI * 2;
    const startR = spreadPx * (0.38 + Math.random() * 0.85);
    const speed = 130 + Math.random() * 280;
    this.streaks.push({
      x: originX + Math.cos(angle) * startR,
      y: originY + Math.sin(angle) * startR,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      length: 22 + Math.random() * 56,
      width: 0.95 + Math.random() * 1.45,
      life: 0.95,
      decay: 0.62 + Math.random() * 0.55,
      warm: Math.random() < 0.56,
    });
  }

  _rgba(rgb, alpha) {
    const a = Math.max(0, Math.min(1, alpha));
    return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${a.toFixed(3)})`;
  }

  _drawStarFlare(ctx, x, y, radius, intensity, rotation, rgb) {
    if (intensity <= 0.01 || radius <= 2) return;
    const clampedI = Math.min(1.25, intensity);
    ctx.save();
    ctx.translate(x, y);

    // 1. Soft atmospheric bloom halo
    const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, radius * 1.9);
    halo.addColorStop(0.0, this._rgba([255, 252, 236], 0.62 * clampedI));
    halo.addColorStop(0.20, this._rgba(rgb, 0.40 * clampedI));
    halo.addColorStop(0.50, this._rgba(rgb, 0.14 * clampedI));
    halo.addColorStop(1.0, "rgba(0, 0, 0, 0)");

    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 1.9, 0, Math.PI * 2);
    ctx.fill();

    // 2. Primary 4-point diffraction cross rays
    ctx.rotate(rotation);
    const drawRayPair = (len, thick, alpha) => {
      const g = ctx.createLinearGradient(-len, 0, len, 0);
      g.addColorStop(0.0, "rgba(255, 255, 255, 0)");
      g.addColorStop(0.42, this._rgba(rgb, 0.34 * alpha));
      g.addColorStop(0.5, this._rgba([255, 253, 240], 0.72 * alpha));
      g.addColorStop(0.58, this._rgba(rgb, 0.34 * alpha));
      g.addColorStop(1.0, "rgba(255, 255, 255, 0)");

      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(0, 0, len, thick, 0, 0, Math.PI * 2);
      ctx.fill();
    };

    drawRayPair(radius * 1.95, Math.max(1.0, radius * 0.075), clampedI * 0.72);
    ctx.rotate(Math.PI * 0.5);
    drawRayPair(radius * 1.72, Math.max(1.0, radius * 0.075), clampedI * 0.68);

    // 3. Secondary diagonal shimmer rays
    ctx.rotate(Math.PI * 0.25);
    drawRayPair(radius * 1.05, Math.max(0.8, radius * 0.05), clampedI * 0.38);
    ctx.rotate(Math.PI * 0.5);
    drawRayPair(radius * 1.05, Math.max(0.8, radius * 0.05), clampedI * 0.38);

    ctx.restore();
  }

  _drawDiamondSparkle(ctx, x, y, size, alpha) {
    if (alpha <= 0.02) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = `rgba(255, 252, 238, ${alpha})`;
    ctx.beginPath();
    const inner = size * 0.16;
    ctx.moveTo(0, -size);
    ctx.quadraticCurveTo(inner, -inner, size, 0);
    ctx.quadraticCurveTo(inner, inner, 0, size);
    ctx.quadraticCurveTo(-inner, inner, -size, 0);
    ctx.quadraticCurveTo(-inner, -inner, 0, -size);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  update(dt, elapsedSec, anchors) {
    const safeDt = Math.min(dt, 0.05);
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const vis = anchors.visibility;
    if (vis <= 0.01 && this.streaks.length === 0) {
      ctx.restore();
      return;
    }

    const morph = anchors.morph;
    const theme = anchors.theme;
    const treeH = Math.max(anchors.treeHeightPx, 80);

    // Decay bloom flash
    this.burstFlash = Math.max(0, this.burstFlash - safeDt * 2.2);

    // 1. Fist Energy Orb Starburst (Screenshot 2: dazzling white-gold core on closed fist!)
    const orbPower = (1.0 - Math.min(1, morph * 1.45)) * vis;
    if (orbPower > 0.01) {
      const orbRadius = Math.max(22, treeH * 0.19) * (0.94 + 0.10 * Math.sin(elapsedSec * 7.2));
      this._drawStarFlare(
        ctx,
        anchors.orb.x,
        anchors.orb.y,
        orbRadius,
        orbPower * 1.05,
        elapsedSec * 0.45,
        [255, 206, 98]
      );
      // Warm incandescent inner core halo
      const coreGrad = ctx.createRadialGradient(
        anchors.orb.x,
        anchors.orb.y,
        0,
        anchors.orb.x,
        anchors.orb.y,
        orbRadius * 0.72
      );
      coreGrad.addColorStop(0.0, `rgba(255, 255, 252, ${orbPower})`);
      coreGrad.addColorStop(0.35, `rgba(255, 232, 162, ${0.85 * orbPower})`);
      coreGrad.addColorStop(1.0, "rgba(255, 160, 30, 0)");
      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(anchors.orb.x, anchors.orb.y, orbRadius * 0.72, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Tree Warm Volumetric Glow & Star Topper Diffraction Flare (Screenshot 1!)
    const treePower = Math.max(0, (morph - 0.18) / 0.82) * vis;
    if (treePower > 0.01) {
      // Subtle ambient glow radiating from the tree into the room
      const auraR = treeH * 0.92;
      const aura = ctx.createRadialGradient(
        anchors.mid.x,
        anchors.mid.y,
        treeH * 0.05,
        anchors.mid.x,
        anchors.mid.y,
        auraR
      );
      aura.addColorStop(0.0, this._rgba(theme.flareRgb, 0.20 * treePower));
      aura.addColorStop(0.45, this._rgba(theme.flareRgb, 0.08 * treePower));
      aura.addColorStop(1.0, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(anchors.mid.x, anchors.mid.y, auraR, 0, Math.PI * 2);
      ctx.fill();

      // Refined 5-pointed star topper optical flare (warm gold glow without white-out)
      const starRadius = Math.max(11, treeH * 0.075) * (0.95 + 0.06 * Math.sin(elapsedSec * 4.2));
      this._drawStarFlare(
        ctx,
        anchors.star.x,
        anchors.star.y,
        starRadius,
        treePower * (0.42 + this.burstFlash * 0.2),
        Math.sin(elapsedSec * 0.6) * 0.14,
        theme.flareRgb
      );

      // Lively ongoing radial shooting streaks radiating outward across the screen (Screenshot 1!)
      if (Math.random() < 0.72 * treePower) {
        this._spawnAmbientStreak(anchors.mid.x, anchors.mid.y, treeH * 0.58);
      }

      // 3. Rich Multi-Depth Out-of-Focus Bokeh Light Circles across the AR screen
      for (const b of this.bokehOrbs) {
        b.x = (b.x + b.vx * safeDt + 1) % 1;
        b.y = (b.y + b.vy * safeDt + 1) % 1;
        const pulse = 0.74 + 0.26 * Math.sin(elapsedSec * 1.4 + b.phase);
        const bx = b.x * w;
        const by = b.y * h;
        const a = b.alpha * 0.52 * pulse * treePower;
        if (a < 0.015) continue;

        const rgb = theme.bokehRgbs[b.colorIdx % theme.bokehRgbs.length];
        const grad = ctx.createRadialGradient(bx, by, b.r * 0.12, bx, by, b.r);
        grad.addColorStop(0.0, this._rgba(rgb, a * 0.68));
        grad.addColorStop(0.78, this._rgba(rgb, a * 0.95));
        grad.addColorStop(0.93, this._rgba(rgb, a * 0.42));
        grad.addColorStop(1.0, "rgba(0, 0, 0, 0)");

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(bx, by, b.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // 4. Floating outer-air micro-stardust motes across the camera frame
      for (const m of this.outerMotes) {
        m.x = (m.x + m.vx * safeDt + 1) % 1;
        m.y = (m.y + m.vy * safeDt + 1) % 1;
        const tw = 0.45 + 0.55 * Math.sin(elapsedSec * 2.4 + m.phase);
        const alpha = 0.48 * tw * treePower;
        if (alpha < 0.03) continue;
        ctx.fillStyle = `rgba(255, 250, 236, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(m.x * w, m.y * h, m.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // 5. Delicate 4-point diamond stars (✦) twinkling across the outer AR space
      for (const s of this.twinkleStars) {
        s.x = (s.x + s.driftX * safeDt + 1) % 1;
        s.y = (s.y + s.driftY * safeDt + 1) % 1;
        const tw = Math.pow(Math.max(0, Math.sin(elapsedSec * s.speed + s.phase)), 2.6);
        this._drawDiamondSparkle(ctx, s.x * w, s.y * h, s.size * (0.68 + 0.42 * tw), tw * 0.54 * treePower);
      }
    }

    // 5. Burst flash ring when opening palm
    if (this.burstFlash > 0.02) {
      const flashR = treeH * (0.45 + (1.0 - this.burstFlash) * 1.35);
      const g = ctx.createRadialGradient(
        anchors.mid.x,
        anchors.mid.y,
        flashR * 0.25,
        anchors.mid.x,
        anchors.mid.y,
        flashR
      );
      g.addColorStop(0.0, this._rgba([255, 250, 224], 0.42 * this.burstFlash));
      g.addColorStop(0.55, this._rgba(theme.flareRgb, 0.18 * this.burstFlash));
      g.addColorStop(1.0, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(anchors.mid.x, anchors.mid.y, flashR, 0, Math.PI * 2);
      ctx.fill();
    }

    // 6. Radial Shooting Stardust Streaks (Screenshot 1 signature motion streaks!)
    const nextStreaks = [];
    for (const st of this.streaks) {
      st.life -= safeDt * st.decay;
      if (st.life <= 0) continue;

      st.x += st.vx * safeDt;
      st.y += st.vy * safeDt;
      st.vx *= Math.exp(-1.1 * safeDt);
      st.vy *= Math.exp(-1.1 * safeDt);

      const speed = Math.hypot(st.vx, st.vy) + 1e-4;
      const dx = (st.vx / speed) * st.length * Math.min(1, st.life * 1.4);
      const dy = (st.vy / speed) * st.length * Math.min(1, st.life * 1.4);

      const g = ctx.createLinearGradient(st.x, st.y, st.x - dx, st.y - dy);
      const headAlpha = Math.min(1, st.life * 1.2) * (0.55 + 0.45 * vis);
      if (st.warm) {
        g.addColorStop(0.0, `rgba(255, 252, 232, ${headAlpha})`);
        g.addColorStop(0.35, `rgba(255, 214, 128, ${headAlpha * 0.65})`);
        g.addColorStop(1.0, "rgba(255, 180, 64, 0)");
      } else {
        g.addColorStop(0.0, `rgba(255, 255, 255, ${headAlpha})`);
        g.addColorStop(0.4, `rgba(215, 235, 255, ${headAlpha * 0.55})`);
        g.addColorStop(1.0, "rgba(180, 210, 255, 0)");
      }

      ctx.strokeStyle = g;
      ctx.lineWidth = st.width;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(st.x, st.y);
      ctx.lineTo(st.x - dx, st.y - dy);
      ctx.stroke();

      nextStreaks.push(st);
    }
    this.streaks = nextStreaks;

    ctx.restore();
  }
}
