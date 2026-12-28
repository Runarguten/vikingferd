/**
 * Original procedural Web Audio API foley, combat SFX, and expressive NPC speech chirps
 * for Vikingferd (v2). Zero music tracks, zero external downloads — instant mobile unlock.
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
    const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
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

  /**
   * Charming Hollow Knight / Well Dweller melodic speech chirps for every character.
   * Supported voiceId: 'hen' | 'skald' | 'goat' | 'smith' | 'boss' | 'hero'
   */
  playVoice(voiceId) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const jitter = 0.96 + Math.random() * 0.08;

    if (voiceId === 'hen') {
      // Playful staccato cluck-chirps (Gyda the Seer Hen)
      const notes = [
        [0.00, 680, 960, 0.055, 0.11],
        [0.07, 820, 610, 0.050, 0.09],
        [0.14, 740, 1080, 0.065, 0.10],
      ];
      for (const [dt, f0, f1, dur, vol] of notes) {
        this._tone(t + dt, 'triangle', f0 * jitter, f1 * jitter, dur, vol);
      }
    } else if (voiceId === 'skald') {
      // Dramatic melodic baritone singing cadence (Eirik the Skald)
      const notes = [
        [0.00, 262, 330, 0.095, 0.12],
        [0.10, 392, 349, 0.090, 0.11],
        [0.20, 330, 440, 0.130, 0.10],
      ];
      for (const [dt, f0, f1, dur, vol] of notes) {
        this._tone(t + dt, 'triangle', f0 * jitter, f1 * jitter, dur, vol);
        this._tone(t + dt, 'sine', f0 * 0.5 * jitter, f1 * 0.5 * jitter, dur, vol * 0.45);
      }
    } else if (voiceId === 'goat') {
      // Comedic warbling horned-goat bleat (Bjarne the Goat)
      this._warbleTone(t, 'sawtooth', 245 * jitter, 205 * jitter, 0.24, 0.09, 26, 22);
      this._warbleTone(t + 0.09, 'triangle', 310 * jitter, 250 * jitter, 0.15, 0.06, 28, 18);
    } else if (voiceId === 'smith') {
      // Warm, confident Nordic alto chime-syllables (Astrid the Shieldsmith)
      const notes = [
        [0.00, 330, 370, 0.085, 0.11],
        [0.09, 370, 440, 0.085, 0.11],
        [0.19, 415, 355, 0.110, 0.10],
      ];
      for (const [dt, f0, f1, dur, vol] of notes) {
        this._tone(t + dt, 'triangle', f0 * jitter, f1 * jitter, dur, vol);
        this._tone(t + dt + 0.01, 'sine', f0 * 1.5 * jitter, f1 * 1.5 * jitter, dur * 0.7, vol * 0.3);
      }
    } else if (voiceId === 'boss') {
      // Deep echoing Storm Draugr bass chant (Jarl Skallagrim)
      const notes = [
        [0.00, 118, 92, 0.15, 0.15],
        [0.14, 132, 86, 0.18, 0.14],
        [0.31, 98, 72, 0.24, 0.13],
      ];
      for (const [dt, f0, f1, dur, vol] of notes) {
        this._filteredTone(t + dt, 'sawtooth', f0 * jitter, f1 * jitter, dur, vol, 360);
        this._tone(t + dt, 'sine', f0 * 0.5 * jitter, f1 * 0.5 * jitter, dur, vol * 0.65);
      }
    } else {
      // Bright eager young Viking chirps ('hero' — Tore)
      const notes = [
        [0.00, 430, 540, 0.065, 0.10],
        [0.075, 500, 620, 0.075, 0.10],
      ];
      for (const [dt, f0, f1, dur, vol] of notes) {
        this._tone(t + dt, 'sine', f0 * jitter, f1 * jitter, dur, vol);
        this._tone(t + dt, 'triangle', f0 * 0.5 * jitter, f1 * 0.5 * jitter, dur, vol * 0.4);
      }
    }
  }

  play(kind, pitch = 1.0) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    if (typeof kind === 'string' && kind.startsWith('voice_')) {
      this.playVoice(kind.slice(6));
      return;
    }

    const t = this.ctx.currentTime;

    if (kind === 'step') {
      this._noiseBurst(t, 0.045, 520 * pitch, 0.08);
    } else if (kind === 'splash') {
      this._noiseBurst(t, 0.16, 1250 * pitch, 0.13, 'bandpass');
    } else if (kind === 'jump') {
      this._tone(t, 'triangle', 190 * pitch, 370 * pitch, 0.13, 0.14);
    } else if (kind === 'wind_jump') {
      this._noiseBurst(t, 0.12, 1600 * pitch, 0.11, 'highpass');
      this._tone(t, 'triangle', 290 * pitch, 590 * pitch, 0.14, 0.13);
      this._tone(t + 0.02, 'sine', 520 * pitch, 820 * pitch, 0.12, 0.07);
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
    } else if (kind === 'slash') {
      // Crisp Rune-Blade crescent whoosh + subtle steel shimmer
      this._noiseBurst(t, 0.10, 1450 * pitch, 0.17, 'bandpass');
      this._tone(t, 'triangle', 540 * pitch, 190 * pitch, 0.09, 0.11);
    } else if (kind === 'hit') {
      // Hollow Knight crisp impact thwack
      this._tone(t, 'square', 195 * pitch, 68 * pitch, 0.095, 0.17);
      this._noiseBurst(t, 0.075, 920 * pitch, 0.19, 'bandpass');
    } else if (kind === 'pogo') {
      // Bright metallic pogo spring-ping
      this._tone(t, 'triangle', 420 * pitch, 890 * pitch, 0.13, 0.16);
      this._tone(t + 0.015, 'sine', 1180 * pitch, 1420 * pitch, 0.11, 0.10);
    } else if (kind === 'clank') {
      // Metallic iron shield parry clank (Shield Draugr)
      this._tone(t, 'triangle', 1320 * pitch, 960 * pitch, 0.12, 0.14);
      this._tone(t, 'square', 1880 * pitch, 1410 * pitch, 0.07, 0.08);
      this._noiseBurst(t, 0.05, 2400, 0.12, 'bandpass');
    } else if (kind === 'hurt') {
      // Heavy player damage thump + dissonant crunch
      this._filteredTone(t, 'sawtooth', 220, 74, 0.22, 0.20, 680);
      this._noiseBurst(t, 0.16, 480, 0.22, 'lowpass');
    } else if (kind === 'enemy_die') {
      // Spectral Draugr burst + crisp pop
      this._noiseBurst(t, 0.18, 880 * pitch, 0.22, 'bandpass');
      this._tone(t, 'triangle', 360 * pitch, 120 * pitch, 0.18, 0.15);
      this._tone(t + 0.04, 'sine', 680 * pitch, 980 * pitch, 0.16, 0.09);
    } else if (kind === 'heal') {
      // Golden Nordic Rune-Spirit healing chord swell
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((f, idx) => {
        this._tone(t + idx * 0.045, 'sine', f * 0.99, f, 0.42, 0.11);
        this._tone(t + idx * 0.045, 'triangle', f * 0.5, f * 0.5, 0.36, 0.06);
      });
    } else if (kind === 'orb') {
      // Luminous Ori-style spirit shard chime
      this._tone(t, 'sine', 960 * pitch, 1340 * pitch, 0.11, 0.10);
      this._tone(t + 0.02, 'triangle', 1440 * pitch, 1760 * pitch, 0.09, 0.05);
    } else if (kind === 'boss_roar') {
      // Deep Norse Storm-Draugr battle horn & rumble
      this._filteredTone(t, 'sawtooth', 96 * pitch, 68 * pitch, 0.85, 0.18, 420);
      this._filteredTone(t + 0.03, 'sawtooth', 144 * pitch, 104 * pitch, 0.80, 0.13, 520);
      this._tone(t + 0.05, 'triangle', 192 * pitch, 146 * pitch, 0.72, 0.09);
      this._noiseBurst(t, 0.55, 280, 0.22, 'lowpass');
    } else if (kind === 'lightning') {
      this._noiseBurst(t, 0.30, 1650, 0.24, 'bandpass');
      this._noiseBurst(t + 0.04, 0.42, 240, 0.22, 'lowpass');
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
      this.playVoice('goat');
    } else if (kind === 'lur') {
      // Monumental Viking Bronze Lur / Great Hall Finale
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
    osc.frequency.setValueAtTime(Math.max(20, f0), t);
    if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(vol, t + Math.min(0.018, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  _filteredTone(t, type, f0, f1, dur, vol, cutoff) {
    const osc = this.ctx.createOscillator();
    const flt = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, f0), t);
    if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    flt.type = 'lowpass';
    flt.frequency.value = cutoff;
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(vol, t + Math.min(0.025, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    osc.connect(flt).connect(g).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  _warbleTone(t, type, f0, f1, dur, vol, lfoRate, lfoDepth) {
    const osc = this.ctx.createOscillator();
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    const flt = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, f0), t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    lfo.frequency.value = lfoRate;
    lfoGain.gain.value = lfoDepth;
    lfo.connect(lfoGain).connect(osc.frequency);
    flt.type = 'bandpass';
    flt.frequency.value = 680;
    flt.Q.value = 1.6;
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    osc.connect(flt).connect(g).connect(this.ctx.destination);
    osc.start(t);
    lfo.start(t);
    osc.stop(t + dur + 0.02);
    lfo.stop(t + dur + 0.02);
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
