/**
 * Generative crystalline Web Audio synthesizer for AR magic feedback.
 * Zero external audio assets required; unlocks cleanly on user tap.
 */
export class MagicAudio {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.lastBurstTime = 0;
  }

  unlock() {
    if (!this.enabled) return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
  }

  setEnabled(flag) {
    this.enabled = flag;
    if (flag) this.unlock();
  }

  /**
   * Shimmering harp/bell glissando played when palm opens and tree blooms.
   */
  playBloomChime() {
    if (!this.enabled || !this.ctx || this.ctx.state !== "running") return;
    const now = this.ctx.currentTime;
    if (now - this.lastBurstTime < 0.45) return;
    this.lastBurstTime = now;

    // Warm Lydian Christmas sparkle notes (C5, E5, G5, B5, D6, F#6, G6)
    const freqs = [523.25, 659.25, 783.99, 987.77, 1174.66, 1479.98, 1567.98];

    const master = this.ctx.createGain();
    master.gain.setValueAtTime(0.001, now);
    master.gain.linearRampToValueAtTime(0.18, now + 0.04);
    master.gain.exponentialRampToValueAtTime(0.0008, now + 1.85);
    master.connect(this.ctx.destination);

    freqs.forEach((f, idx) => {
      const t = now + idx * 0.045;
      const osc = this.ctx.createOscillator();
      const overtone = this.ctx.createOscillator();
      const noteGain = this.ctx.createGain();

      osc.type = "sine";
      osc.frequency.setValueAtTime(f, t);

      overtone.type = "triangle";
      overtone.frequency.setValueAtTime(f * 2.0, t);

      const overGain = this.ctx.createGain();
      overGain.gain.setValueAtTime(0.16, t);

      noteGain.gain.setValueAtTime(0.0001, t);
      noteGain.gain.linearRampToValueAtTime(0.22 / (1 + idx * 0.14), t + 0.015);
      noteGain.gain.exponentialRampToValueAtTime(0.0001, t + 1.15);

      osc.connect(noteGain);
      overtone.connect(overGain);
      overGain.connect(noteGain);
      noteGain.connect(master);

      osc.start(t);
      overtone.start(t);
      osc.stop(t + 1.25);
      overtone.stop(t + 1.25);
    });
  }

  /**
   * Soft inward magnetic pulse played when closing fist to condense into the golden orb.
   */
  playOrbCondense() {
    if (!this.enabled || !this.ctx || this.ctx.state !== "running") return;
    const now = this.ctx.currentTime;
    if (now - this.lastBurstTime < 0.4) return;
    this.lastBurstTime = now;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(196, now + 0.36);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.42);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.45);
  }
}
