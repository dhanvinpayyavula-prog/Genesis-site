// sound.js - Procedural Web Audio Synthesizer (Zero external files needed)
class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  init() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  playTone(freq, type = 'sine', duration = 0.15, volume = 0.15, slideTo = null) {
    if (this.muted) return;
    this.init();
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
    }

    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  playWeld() {
    this.playTone(880, 'sawtooth', 0.12, 0.08, 320);
  }

  playPlace() {
    this.playTone(140, 'triangle', 0.2, 0.22, 45);
  }

  playDestroy() {
    this.playTone(110, 'sawtooth', 0.35, 0.25, 30);
  }

  playBeacon() {
    this.playTone(520, 'sine', 0.25, 0.15, 1040);
  }

  playQuake() {
    this.playTone(65, 'sawtooth', 0.8, 0.3, 35);
  }

  playClick() {
    this.playTone(600, 'sine', 0.06, 0.1, 800);
  }
}

export const sound = new SoundEngine();
export default sound;
