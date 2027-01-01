// 合成音效与决赛彩蛋 "雨爱 DJ"：不依赖任何外部音频文件。
import { RAIN_DJ_AUDIO_SRC } from '../core/config.js';

export class Sfx {
  constructor() {
    this.audio = null;
    this.enabled = false;
    this.lastSound = 0;
    this.rainTriggered = false;
    this.rainFileAudio = null;
    this.rainContext = null;
    this.rainSource = null;
    this.rainGain = null;
    this.rainBuffer = null;
  }

  async toggle() {
    if (this.enabled) {
      this.enabled = false;
      return { enabled: false };
    }
    try {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtor) throw new Error('no AudioContext');
      this.audio ??= new AudioCtor();
      await this.audio.resume();
      this.enabled = true;
      return { enabled: true };
    } catch (error) {
      return { enabled: false, error };
    }
  }

  hit(e) {
    if (e.kind === 'cast' || e.kind === 'heal' || !this.enabled || this.audio?.state !== 'running') return;
    const t = this.audio.currentTime;
    if (t - this.lastSound < 0.024) return;
    this.lastSound = t;
    const clash = e.kind === 'clash' || e.kind === 'deflect';
    const bump = e.kind === 'bump';
    const wall = e.kind === 'wall';
    const oscillator = this.audio.createOscillator();
    const gain = this.audio.createGain();
    oscillator.type = clash ? 'triangle' : 'sine';
    const startPitch = wall ? 170 : clash ? 860 : bump ? 210 : e.dodged ? 515 : e.special ? 320 : 410;
    const length = clash ? 0.15 : e.special ? 0.15 : 0.075;
    oscillator.frequency.setValueAtTime(startPitch, t);
    oscillator.frequency.exponentialRampToValueAtTime(startPitch * 0.43, t + length);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.exponentialRampToValueAtTime(wall ? 0.025 : e.special ? 0.15 : bump ? 0.05 : 0.09, t + 0.009);
    gain.gain.exponentialRampToValueAtTime(0.001, t + length);
    oscillator.connect(gain).connect(this.audio.destination);
    oscillator.start(t);
    oscillator.stop(t + length);
  }

  _buildRainBuffer(ctx) {
    const sr = ctx.sampleRate;
    const bpm = 128, beat = 60 / bpm, step = beat / 4, bars = 8, totalBeats = bars * 4;
    const length = Math.ceil(totalBeats * beat * sr);
    const buffer = ctx.createBuffer(1, length, sr);
    const data = buffer.getChannelData(0);
    let seed = 20261231;
    const noise = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 2147483648 - 1;
    };
    const tone = (t0, dur, f0, amp, kind = 'sine', f1 = null) => {
      const start = Math.max(0, Math.floor(t0 * sr));
      const n = Math.min(length - start, Math.ceil(dur * sr));
      if (n <= 0) return;
      let phase = 0;
      for (let i = 0; i < n; i++) {
        const k = i / n;
        const f = f1 === null ? f0 : f0 + (f1 - f0) * k;
        phase += (2 * Math.PI * f) / sr;
        let v;
        if (kind === 'sine') v = Math.sin(phase);
        else if (kind === 'saw') v = 2 * ((phase / (2 * Math.PI)) % 1) - 1;
        else if (kind === 'square') v = Math.sin(phase) >= 0 ? 1 : -1;
        else v = (2 / Math.PI) * Math.asin(Math.sin(phase));
        const env = Math.min(1, k * 60) * Math.pow(1 - k, 1.6);
        data[start + i] += v * amp * env;
      }
    };
    const hiss = (t0, dur, amp) => {
      const start = Math.max(0, Math.floor(t0 * sr));
      const n = Math.min(length - start, Math.ceil(dur * sr));
      if (n <= 0) return;
      let prev = 0;
      for (let i = 0; i < n; i++) {
        const k = i / n;
        const w = noise();
        const v = w - prev * 0.65;
        prev = w;
        const env = Math.min(1, k * 80) * Math.pow(1 - k, 2.2);
        data[start + i] += v * amp * env;
      }
    };
    const chords = [
      [220.00, 261.63, 329.63, 440.00],
      [174.61, 220.00, 261.63, 349.23],
      [261.63, 329.63, 392.00, 523.25],
      [196.00, 246.94, 293.66, 392.00],
    ];
    const bass = [110.00, 87.31, 130.81, 98.00];
    for (let b = 0; b < totalBeats; b++) {
      const t = b * beat;
      const bar = Math.floor(b / 4) % 4;
      tone(t, 0.30, 145, 0.62, 'sine', 43);
      if (b % 2 === 1) {
        hiss(t, 0.16, 0.34);
        tone(t, 0.10, 190, 0.16, 'triangle');
      }
      for (let s = 0; s < 4; s++) if (s % 2 === 1) hiss(t + s * step, 0.045, 0.11);
      for (let s = 0; s < 4; s += 2) tone(t + s * step, step * 1.8, bass[bar], 0.18, 'saw');
      const chord = chords[bar];
      for (let s = 0; s < 4; s++) tone(t + s * step, step * 0.9, chord[(s + (b % 2) * 2) % 4] * 2, 0.075, 'saw');
    }
    const melody = [
      [0, 0, 523.25, 0.3], [0, 1, 659.25, 0.3], [0, 2, 783.99, 0.5], [0, 3, 659.25, 0.3],
      [1, 0, 587.33, 0.3], [1, 1, 698.46, 0.3], [1, 2, 880.00, 0.5], [1, 3, 698.46, 0.3],
      [2, 0, 523.25, 0.3], [2, 1, 659.25, 0.3], [2, 2, 783.99, 0.5], [2, 3, 987.77, 0.3],
      [3, 0, 587.33, 0.3], [3, 1, 698.46, 0.3], [3, 2, 880.00, 0.5], [3, 3, 783.99, 0.4],
      [4, 0, 440.00, 0.4], [4, 1, 523.25, 0.3], [4, 2, 659.25, 0.5], [4, 3, 523.25, 0.3],
      [5, 0, 523.25, 0.3], [5, 1, 587.33, 0.3], [5, 2, 698.46, 0.5], [5, 3, 587.33, 0.3],
      [6, 0, 440.00, 0.3], [6, 1, 523.25, 0.3], [6, 2, 659.25, 0.5], [6, 3, 783.99, 0.3],
      [7, 0, 587.33, 0.3], [7, 1, 783.99, 0.3], [7, 2, 987.77, 0.6], [7, 3, 880.00, 0.4],
    ];
    for (const [bar, beatIdx, freq, amp] of melody) {
      const t = (bar * 4 + beatIdx) * beat;
      tone(t, beat * 0.9, freq, amp * 0.42, 'square');
      tone(t, beat * 0.9, freq * 0.5, amp * 0.20, 'triangle');
    }
    for (const beatIdx of [30, 31]) for (let s = 0; s < 4; s++) hiss((beatIdx * 4 + s) * step, 0.05, 0.1);
    let peak = 0;
    for (let i = 0; i < length; i++) {
      data[i] *= 0.75;
      peak = Math.max(peak, Math.abs(data[i]));
    }
    if (peak > 0.96) {
      const scale = 0.96 / peak;
      for (let i = 0; i < length; i++) data[i] *= scale;
    }
    return buffer;
  }

  startRainLove() {
    try {
      if (RAIN_DJ_AUDIO_SRC) {
        this.rainFileAudio ??= new Audio(RAIN_DJ_AUDIO_SRC);
        this.rainFileAudio.currentTime = 0;
        this.rainFileAudio.play().catch(() => {});
        return;
      }
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtor) return;
      this.rainContext ??= new AudioCtor();
      if (this.rainContext.state === 'suspended') this.rainContext.resume().catch(() => {});
      if (this.rainSource) return;
      this.rainBuffer ??= this._buildRainBuffer(this.rainContext);
      this.rainGain = this.rainContext.createGain();
      this.rainGain.gain.value = 0.55;
      this.rainSource = this.rainContext.createBufferSource();
      this.rainSource.buffer = this.rainBuffer;
      this.rainSource.loop = true;
      this.rainSource.connect(this.rainGain);
      this.rainGain.connect(this.rainContext.destination);
      this.rainSource.start();
    } catch (error) {
      console.warn('雨爱 DJ 无法播放', error);
    }
  }

  stopRainLove() {
    if (this.rainFileAudio) {
      try { this.rainFileAudio.pause(); } catch (error) { /* ignore */ }
      this.rainFileAudio = null;
    }
    if (this.rainSource) {
      try { this.rainSource.stop(); } catch (error) { /* ignore */ }
      try { this.rainSource.disconnect(); } catch (error) { /* ignore */ }
      this.rainSource = null;
    }
    if (this.rainGain) {
      try { this.rainGain.disconnect(); } catch (error) { /* ignore */ }
      this.rainGain = null;
    }
  }

  resetRain() {
    this.stopRainLove();
    this.rainTriggered = false;
  }
}
