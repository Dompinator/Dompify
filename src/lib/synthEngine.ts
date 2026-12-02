// Procedural Web Audio soundscape engine for built-in starter tracks
// Real user-uploaded .mp3 / .m4a tracks use native HTML5 <audio> playback.

interface SynthPresetConfig {
  bpm: number;
  rootHz: number;
  scaleIntervals: number[];
  isTalkWarmth: boolean;
}

const PRESETS: Record<string, SynthPresetConfig> = {
  emerald_pulse: {
    bpm: 108,
    rootHz: 110, // A2
    scaleIntervals: [0, 3, 7, 10, 12, 15, 19],
    isTalkWarmth: false,
  },
  obsidian_drift: {
    bpm: 92,
    rootHz: 98, // G2
    scaleIntervals: [0, 2, 3, 7, 9, 12, 14],
    isTalkWarmth: false,
  },
  hex_substation: {
    bpm: 120,
    rootHz: 130.81, // C3
    scaleIntervals: [0, 3, 5, 7, 10, 12, 15],
    isTalkWarmth: false,
  },
  shield_signal_talk: {
    bpm: 76,
    rootHz: 146.83, // D3
    scaleIntervals: [0, 4, 7, 11, 12],
    isTalkWarmth: true,
  },
};

export class SynthAudioPlayer {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private timerId: number | null = null;
  private stepIndex = 0;
  private currentPresetId = '';
  private volume = 0.7;
  private muted = false;

  private ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 64;
      this.masterGain.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
      this.applyGain();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  private applyGain() {
    if (!this.masterGain || !this.ctx) return;
    const target = this.muted ? 0 : this.volume * 0.25;
    this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.05);
  }

  public setVolume(vol: number, muted: boolean) {
    this.volume = vol;
    this.muted = muted;
    this.applyGain();
  }

  public start(presetId: string, offsetSeconds: number) {
    this.stop();
    this.ensureContext();
    this.currentPresetId = presetId;
    const cfg = PRESETS[presetId] ?? PRESETS.emerald_pulse;
    const stepDurationMs = (60 / cfg.bpm / 2) * 1000;
    this.stepIndex = Math.floor((offsetSeconds * 1000) / stepDurationMs);

    const tick = () => {
      if (!this.ctx || !this.masterGain) return;
      const now = this.ctx.currentTime;
      const step = this.stepIndex++;
      const interval = cfg.scaleIntervals[(step * 3 + Math.floor(step / 4)) % cfg.scaleIntervals.length];
      const freq = cfg.rootHz * Math.pow(2, interval / 12);

      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const env = this.ctx.createGain();

      osc.type = cfg.isTalkWarmth ? 'sine' : step % 4 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(cfg.isTalkWarmth ? freq * 0.75 : freq, now);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(cfg.isTalkWarmth ? 700 : 1600, now);

      const peak = cfg.isTalkWarmth ? 0.16 : step % 4 === 0 ? 0.32 : 0.18;
      env.gain.setValueAtTime(0.001, now);
      env.gain.exponentialRampToValueAtTime(peak, now + 0.03);
      env.gain.exponentialRampToValueAtTime(0.001, now + (cfg.isTalkWarmth ? 0.5 : 0.34));

      osc.connect(filter);
      filter.connect(env);
      env.connect(this.masterGain);

      osc.start(now);
      osc.stop(now + 0.55);
    };

    tick();
    this.timerId = window.setInterval(tick, stepDurationMs);
  }

  public stop() {
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
    this.currentPresetId = '';
  }

  public getFrequencyData(target: Uint8Array): boolean {
    if (!this.analyser || !this.currentPresetId) return false;
    this.analyser.getByteFrequencyData(target as Uint8Array<ArrayBuffer>);
    return true;
  }
}

export const synthPlayer = new SynthAudioPlayer();
