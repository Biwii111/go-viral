// Synthesized Tactile Sound Engine (Web Audio API) — Zero external assets required.

const STORAGE_KEY = 'goviral_muted';

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = localStorage.getItem(STORAGE_KEY) === '1';
  }

  ensureContext() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  toggleMute() {
    this.muted = !this.muted;
    localStorage.setItem(STORAGE_KEY, this.muted ? '1' : '0');
    if (!this.muted) {
      this.playTap();
    }
    return this.muted;
  }

  playTone({ freq, endFreq = null, duration = 0.09, type = 'triangle', gain = 0.16, delay = 0 }) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (endFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), start + duration);
    }

    amp.gain.setValueAtTime(0.0001, start);
    amp.gain.linearRampToValueAtTime(gain, start + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    osc.connect(amp);
    amp.connect(ctx.destination);

    osc.start(start);
    osc.stop(start + duration + 0.015);
  }

  playTap() {
    this.playTone({ freq: 520, endFreq: 680, duration: 0.055, type: 'triangle', gain: 0.12 });
  }

  playGain(delta = 100) {
    const abs = Math.abs(delta);
    if (abs >= 500) {
      // Energetic 3-step viral burst
      this.playTone({ freq: 523.25, duration: 0.08, type: 'triangle', gain: 0.16, delay: 0 });
      this.playTone({ freq: 659.25, duration: 0.08, type: 'triangle', gain: 0.17, delay: 0.055 });
      this.playTone({ freq: 987.77, endFreq: 1046.5, duration: 0.16, type: 'sine', gain: 0.2, delay: 0.11 });
    } else if (abs >= 300) {
      this.playTone({ freq: 493.88, duration: 0.075, type: 'triangle', gain: 0.15, delay: 0 });
      this.playTone({ freq: 783.99, duration: 0.13, type: 'sine', gain: 0.18, delay: 0.06 });
    } else {
      this.playTone({ freq: 587.33, endFreq: 740, duration: 0.1, type: 'sine', gain: 0.15 });
    }
  }

  playLoss() {
    this.playTone({ freq: 310, endFreq: 165, duration: 0.16, type: 'sawtooth', gain: 0.09, delay: 0 });
    this.playTone({ freq: 220, endFreq: 130, duration: 0.18, type: 'triangle', gain: 0.13, delay: 0.05 });
  }

  playUndo() {
    this.playTone({ freq: 640, endFreq: 420, duration: 0.09, type: 'sine', gain: 0.12 });
  }

  playMilestone() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((n, idx) => {
      this.playTone({
        freq: n,
        duration: idx === notes.length - 1 ? 0.34 : 0.11,
        type: idx === notes.length - 1 ? 'triangle' : 'sine',
        gain: 0.18,
        delay: idx * 0.065,
      });
    });
  }

  playFinish() {
    const chord = [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((n, idx) => {
      this.playTone({
        freq: n,
        duration: 0.48,
        type: 'triangle',
        gain: 0.13,
        delay: idx * 0.05,
      });
    });
  }
}

export const sound = new SoundEngine();
