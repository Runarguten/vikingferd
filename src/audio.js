/**
 * Original procedural Web Audio API foley & environmental sound effects for Vikingferd.
 * Zero music tracks, zero external downloads — instant mobile unlock on first gesture.
 */
export class VikingAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.ambientNode = null;
    this.ambientGain = null;
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
      this._startAmbience();
    } catch {
      this.ctx = null;
    }
  }

  setMuted(m) {
    this.muted = !!m;
    if (this.ambientGain && this.ctx) {
      this.ambientGain.gain.setTargetAtTime(this.muted ? 0 : 0.045, this.ctx.currentTime, 0.08);
    }
  }

  _startAmbience() {
    if (!this.ctx) return;
    // Soft filtered fjord wind/wave noise bed (no music)
    const sr = this.ctx.sampleRate;
    const len = sr * 3;
    const buf = this.ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    let b = 0;
    for (let i = 0; i < len; i++) {
      b = b * 0.985 + (Math.random() * 2 - 1) * 0.015;
      data[i] = b * 2.4;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 420;
    const g = this.ctx.createGain();
    g.gain.value = this.muted ? 0 : 0.045;
    src.connect(lp).connect(g).connect(this.ctx.destination);
    src.start();
    this.ambientNode = src;
    this.ambientGain = g;
  }

  play(kind, pitch = 1.0) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;

    if (kind === 'step') {
      this._noiseBurst(t, 0.045, 520 * pitch, 0.08);
    } else if (kind === 'splash') {
      this._noiseBurst(t, 0.16, 1250 * pitch, 0.13, 'bandpass');
    } else if (kind === 'jump') {
      this._tone(t, 'triangle', 190 * pitch, 370 * pitch, 0.13, 0.14);
    } else if (kind === 'land') {
      this._tone(t, 'sine', 135, 62, 0.09, 0.16);
      this._noiseBurst(t, 0.05, 380, 0.09);
    } else if (kind === 'bounce') {
      this._tone(t, 'triangle', 180, 520, 0.20, 0.18);
    } else if (kind === 'dash') {
      this._noiseBurst(t, 0.18, 900, 0.20, 'bandpass');
      this._tone(t, 'sawtooth', 320, 140, 0.15, 0.10);
    } else if (kind === 'smash') {
      this._noiseBurst(t, 0.24, 420, 0.28);
      this._tone(t, 'square', 140, 52, 0.18, 0.18);
    } else if (kind === 'lantern') {
      this._tone(t, 'sine', 520, 780, 0.32, 0.14);
      this._tone(t + 0.04, 'triangle', 780, 1040, 0.34, 0.08);
    } else if (kind === 'rune') {
      // Resonant Nordic stone/horn fifth chord
      this._tone(t, 'triangle', 293.66 * pitch, 293.66 * pitch, 0.75, 0.16);
      this._tone(t + 0.03, 'sine', 440.0 * pitch, 440.0 * pitch, 0.85, 0.12);
      this._tone(t + 0.06, 'sine', 587.33 * pitch, 587.33 * pitch, 0.65, 0.07);
    } else if (kind === 'bark') {
      this._tone(t, 'triangle', 480, 720, 0.07, 0.12);
      this._tone(t + 0.09, 'triangle', 520, 660, 0.07, 0.10);
    } else if (kind === 'goat') {
      this._tone(t, 'sawtooth', 260, 210, 0.22, 0.10);
    } else if (kind === 'lur') {
      // Monumental Viking Bronze Lur / Great Hall Finale!
      const freqs = [110, 220, 329.6, 440, 554.4];
      freqs.forEach((f, idx) => {
        this._tone(t + idx * 0.015, idx < 2 ? 'sawtooth' : 'triangle', f * 0.99, f, 2.8, 0.12 / (idx * 0.45 + 1));
      });
    }
  }

  _tone(t, type, f0, f1, dur, vol) {
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(vol, t + Math.min(0.018, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  _noiseBurst(t, dur, freq, vol, filterType = 'lowpass') {
    const sr = this.ctx.sampleRate;
    const n = Math.max(1, Math.floor(sr * dur));
    const buf = this.ctx.createBuffer(1, n, sr);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const flt = this.ctx.createBiquadFilter();
    flt.type = filterType;
    flt.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(flt).connect(g).connect(this.ctx.destination);
    src.start(t);
  }
}
