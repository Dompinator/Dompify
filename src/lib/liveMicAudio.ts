// Real-time Web Audio PCM capture & jitter-buffered playback for Radio Owner LIVE Mic Broadcasts.
// Captures mono 16kHz Int16 PCM frames (~1.25s each) so every listener's browser decodes frames
// reliably via AudioContext.createBuffer without container header issues.

const TARGET_SAMPLE_RATE = 16000;
const FRAME_DURATION_SEC = 1.25;
const SAMPLES_PER_FRAME = Math.floor(TARGET_SAMPLE_RATE * FRAME_DURATION_SEC); // 20,000 samples (~40KB raw)

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToInt16(base64: string): Int16Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Int16Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 2));
}

function downsampleFloat32ToInt16(
  input: Float32Array,
  inputRate: number,
  outputRate: number
): Int16Array {
  if (inputRate === outputRate) {
    const out = new Int16Array(input.length);
    for (let i = 0; i < input.length; i++) {
      const clamped = Math.max(-1, Math.min(1, input[i]));
      out[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    }
    return out;
  }
  const ratio = inputRate / outputRate;
  const newLength = Math.max(1, Math.floor(input.length / ratio));
  const out = new Int16Array(newLength);
  for (let i = 0; i < newLength; i++) {
    const pos = i * ratio;
    const idx0 = Math.floor(pos);
    const idx1 = Math.min(input.length - 1, idx0 + 1);
    const frac = pos - idx0;
    const sample = input[idx0] * (1 - frac) + input[idx1] * frac;
    const clamped = Math.max(-1, Math.min(1, sample));
    out[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }
  return out;
}

export class LiveMicBroadcaster {
  private stream: MediaStream | null = null;
  private ctx: AudioContext | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private processor: ScriptProcessorNode | null = null;
  private analyser: AnalyserNode | null = null;
  private muteSink: GainNode | null = null;
  private pendingChunks: Int16Array[] = [];
  private pendingLength = 0;
  private onFrameCallback: ((dataBase64: string, sampleRate: number) => void) | null = null;
  private stopped = true;

  public async start(
    onFrame: (dataBase64: string, sampleRate: number) => void
  ): Promise<void> {
    this.stop(false);
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      throw new Error('Microphone recording is not supported in this browser.');
    }

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 64;
    analyser.smoothingTimeConstant = 0.72;

    const processor = ctx.createScriptProcessor(4096, 1, 1);
    const muteSink = ctx.createGain();
    muteSink.gain.value = 0;

    this.stream = stream;
    this.ctx = ctx;
    this.source = source;
    this.analyser = analyser;
    this.processor = processor;
    this.muteSink = muteSink;
    this.pendingChunks = [];
    this.pendingLength = 0;
    this.onFrameCallback = onFrame;
    this.stopped = false;

    processor.onaudioprocess = (ev) => {
      if (this.stopped || !this.ctx || !this.onFrameCallback) return;
      const mono = ev.inputBuffer.getChannelData(0);
      const pcm16 = downsampleFloat32ToInt16(mono, this.ctx.sampleRate, TARGET_SAMPLE_RATE);
      this.pendingChunks.push(pcm16);
      this.pendingLength += pcm16.length;

      if (this.pendingLength >= SAMPLES_PER_FRAME) {
        this.flushPending(SAMPLES_PER_FRAME);
      }
    };

    source.connect(analyser);
    analyser.connect(processor);
    processor.connect(muteSink);
    muteSink.connect(ctx.destination);
  }

  private flushPending(exactSize?: number): void {
    if (!this.onFrameCallback || this.pendingLength === 0) return;
    const takeCount = exactSize ? Math.min(exactSize, this.pendingLength) : this.pendingLength;
    const merged = new Int16Array(takeCount);
    let offset = 0;
    const leftover: Int16Array[] = [];

    for (const chunk of this.pendingChunks) {
      if (offset >= takeCount) {
        leftover.push(chunk);
        continue;
      }
      const need = takeCount - offset;
      if (chunk.length <= need) {
        merged.set(chunk, offset);
        offset += chunk.length;
      } else {
        merged.set(chunk.subarray(0, need), offset);
        offset += need;
        leftover.push(chunk.subarray(need));
      }
    }

    this.pendingChunks = leftover;
    this.pendingLength = leftover.reduce((acc, c) => acc + c.length, 0);

    const bytes = new Uint8Array(merged.buffer, merged.byteOffset, merged.byteLength);
    const base64 = uint8ToBase64(bytes);
    if (base64.length > 0) {
      this.onFrameCallback(base64, TARGET_SAMPLE_RATE);
    }
  }

  public stop(flushTail = true): void {
    if (flushTail && !this.stopped && this.pendingLength >= 1600) {
      this.flushPending();
    }
    this.stopped = true;
    this.onFrameCallback = null;
    this.pendingChunks = [];
    this.pendingLength = 0;

    if (this.processor) {
      this.processor.onaudioprocess = null;
      try {
        this.processor.disconnect();
      } catch {
        // Ignore
      }
      this.processor = null;
    }
    if (this.analyser) {
      try {
        this.analyser.disconnect();
      } catch {
        // Ignore
      }
      this.analyser = null;
    }
    if (this.source) {
      try {
        this.source.disconnect();
      } catch {
        // Ignore
      }
      this.source = null;
    }
    if (this.muteSink) {
      try {
        this.muteSink.disconnect();
      } catch {
        // Ignore
      }
      this.muteSink = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // Ignore
        }
      });
      this.stream = null;
    }
    if (this.ctx) {
      void this.ctx.close().catch(() => {
        // Ignore
      });
      this.ctx = null;
    }
  }

  public getFrequencyData(target: Uint8Array): boolean {
    if (this.stopped || !this.analyser) return false;
    try {
      this.analyser.getByteFrequencyData(target as Uint8Array<ArrayBuffer>);
      return true;
    } catch {
      return false;
    }
  }
}

export class LiveMicStreamPlayer {
  private ctx: AudioContext | null = null;
  private gainNode: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private nextPlayTime = 0;
  private activeSources = new Set<AudioBufferSourceNode>();
  private volume = 0.9;
  private muted = false;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.gainNode = this.ctx.createGain();
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 64;
      this.analyser.smoothingTimeConstant = 0.72;
      this.gainNode.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
      this.applyGain();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {
        // Ignore autoplay suspension until gesture
      });
    }
    return this.ctx;
  }

  private applyGain(): void {
    if (!this.gainNode || !this.ctx) return;
    const target = this.muted ? 0 : this.volume;
    this.gainNode.gain.setTargetAtTime(target, this.ctx.currentTime, 0.03);
  }

  public unlock(): void {
    this.ensureContext();
  }

  public setVolume(vol: number, muted: boolean): void {
    this.volume = Math.max(0, Math.min(1.2, vol));
    this.muted = muted;
    this.applyGain();
  }

  public enqueuePcmBase64(dataBase64: string, sampleRate = TARGET_SAMPLE_RATE): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.gainNode) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {
        // Ignore
      });
    }

    try {
      const pcm16 = base64ToInt16(dataBase64);
      if (pcm16.length === 0) return;

      const safeRate = Math.max(8000, Math.min(48000, Math.round(sampleRate || TARGET_SAMPLE_RATE)));
      const audioBuffer = ctx.createBuffer(1, pcm16.length, safeRate);
      const channelData = audioBuffer.getChannelData(0);
      for (let i = 0; i < pcm16.length; i++) {
        channelData[i] = pcm16[i] / 32768;
      }

      const source = ctx.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(this.gainNode);

      const now = ctx.currentTime;
      if (this.nextPlayTime < now + 0.02 || this.nextPlayTime > now + 4.0) {
        this.nextPlayTime = now + 0.06;
      }

      const startAt = this.nextPlayTime;
      this.nextPlayTime = startAt + audioBuffer.duration;

      this.activeSources.add(source);
      source.onended = () => {
        this.activeSources.delete(source);
      };
      source.start(startAt);
    } catch {
      // Skip malformed audio frame cleanly
    }
  }

  public stop(): void {
    this.nextPlayTime = 0;
    this.activeSources.forEach((src) => {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // Ignore
      }
    });
    this.activeSources.clear();
  }

  public getFrequencyData(target: Uint8Array): boolean {
    if (!this.analyser || this.activeSources.size === 0) return false;
    try {
      this.analyser.getByteFrequencyData(target as Uint8Array<ArrayBuffer>);
      return true;
    } catch {
      return false;
    }
  }
}

export const liveMicBroadcaster = new LiveMicBroadcaster();
export const liveMicStreamPlayer = new LiveMicStreamPlayer();
