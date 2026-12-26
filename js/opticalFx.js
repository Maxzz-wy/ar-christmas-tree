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
    // 26 out-of-focus warm bokeh circles drifting softly across the AR frame (Screenshot 1)
    this.bokehOrbs = Array.from({ length: 26 }, (_, i) => ({
      x: Math.random(),
      y: Math.random(),
      r: 10 + Math.random() * 34,
      vx: (Math.random() - 0.5) * 0.018,
      vy: (Math.random() - 0.5) * 0.015 - 0.004,
      phase: Math.random() * Math.PI * 2,
      colorIdx: i % 4,
      alpha: 0.25 + Math.random() * 0.45,
    }));

    // 44 delicate 4-point diamond stars (✦) twinkling across the whole screen
    this.twinkleStars = Array.from({ length: 44 }, () => ({
      x: Math.random(),
      y: Math.random(),
      size: 2.8 + Math.random() * 5.2,
      phase: Math.random() * Math.PI * 2,
      speed: 1.6 + Math.random() * 2.6,
      driftX: (Math.random() - 0.5) * 0.012,
      driftY: (Math.random() - 0.5) * 0.012,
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
  triggerBloomStreaks(originX, originY, count = 42) {
    this.burstFlash = 1.0;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
      const speed = 260 + Math.random() * 580;
      this.streaks.push({
        x: originX + (Math.random() - 0.5) * 28,
        y: originY + (Math.random() - 0.5) * 36,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        length: 26 + Math.random() * 68,
        width: 1.1 + Math.random() * 1.9,
        life: 1.0,
        decay: 0.9 + Math.random() * 0.8,
        warm: Math.random() < 0.65,
      });
    }
  }

  _spawnAmbientStreak(originX, originY, spreadPx) {
    if (this.streaks.length > 72) return;
    const angle = Math.random() * Math.PI * 2;
    const startR = spreadPx * (0.25 + Math.random() * 0.55);
    const speed = 95 + Math.random() * 210;
    this.streaks.push({
      x: originX + Math.cos(angle) * startR,
      y: originY + Math.sin(angle) * startR,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      length: 16 + Math.random() * 44,
      width: 0.9 + Math.random() * 1.3,
      life: 0.9,
      decay: 0.75 + Math.random() * 0.65,
      warm: Math.random() < 0.55,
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

      // Gentle ongoing radial shooting streaks while the tree is open
      if (Math.random() < 0.34 * treePower) {
        this._spawnAmbientStreak(anchors.mid.x, anchors.mid.y, treeH * 0.52);
      }

      // 3. Dreamy Out-of-Focus Bokeh Light Circles across the AR screen
      for (const b of this.bokehOrbs) {
        b.x = (b.x + b.vx * safeDt + 1) % 1;
        b.y = (b.y + b.vy * safeDt + 1) % 1;
        const pulse = 0.72 + 0.28 * Math.sin(elapsedSec * 1.4 + b.phase);
        const bx = b.x * w;
        const by = b.y * h;
        const a = b.alpha * 0.42 * pulse * treePower;
        if (a < 0.015) continue;

        const rgb = theme.bokehRgbs[b.colorIdx % theme.bokehRgbs.length];
        const grad = ctx.createRadialGradient(bx, by, b.r * 0.15, bx, by, b.r);
        grad.addColorStop(0.0, this._rgba(rgb, a * 0.72));
        grad.addColorStop(0.76, this._rgba(rgb, a * 0.92));
        grad.addColorStop(0.92, this._rgba(rgb, a * 0.35));
        grad.addColorStop(1.0, "rgba(0, 0, 0, 0)");

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(bx, by, b.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // 4. Twinkling 4-point diamond stars (✦) across the full AR view
      for (const s of this.twinkleStars) {
        s.x = (s.x + s.driftX * safeDt + 1) % 1;
        s.y = (s.y + s.driftY * safeDt + 1) % 1;
        const tw = Math.pow(Math.max(0, Math.sin(elapsedSec * s.speed + s.phase)), 3.0);
        this._drawDiamondSparkle(ctx, s.x * w, s.y * h, s.size * (0.65 + 0.4 * tw), tw * 0.48 * treePower);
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
