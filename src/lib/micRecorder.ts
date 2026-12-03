import * as lamejs from '@breezystack/lamejs';

export interface MicRecordingSession {
  stop: () => Promise<{
    file: File;
    durationSeconds: number;
    mimeType: 'audio/wav' | 'audio/mpeg';
  }>;
  cancel: () => void;
}

function writeString(view: DataView, offset: number, str: string) {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

function floatToInt16Pcm(samples: Float32Array): Int16Array {
  const out = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return out;
}

function encodeMonoWavBlob(samples: Float32Array, sampleRate: number): Blob {
  const pcm = floatToInt16Pcm(samples);
  const buffer = new ArrayBuffer(44 + pcm.length * 2);
  const view = new DataView(buffer);

  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + pcm.length * 2, true);
  writeString(view, 8, 'WAVE');
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // Linear PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // Byte rate
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // Bits per sample
  writeString(view, 36, 'data');
  view.setUint32(40, pcm.length * 2, true);

  let offset = 44;
  for (let i = 0; i < pcm.length; i++) {
    view.setInt16(offset, pcm[i], true);
    offset += 2;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

function encodeMonoMp3Blob(samples: Float32Array, sampleRate: number): Blob {
  const pcm = floatToInt16Pcm(samples);
  const Mp3EncoderCtor = lamejs.Mp3Encoder as unknown as new (
    channels: number,
    samplerate: number,
    kbps: number
  ) => {
    encodeBuffer: (left: Int16Array) => Int8Array;
    flush: () => Int8Array;
  };
  const encoder = new Mp3EncoderCtor(1, sampleRate, 128);
  const blockSize = 1152;
  const mp3Chunks: BlobPart[] = [];

  for (let i = 0; i < pcm.length; i += blockSize) {
    const chunk = pcm.subarray(i, i + blockSize);
    const encoded = encoder.encodeBuffer(chunk);
    if (encoded.length > 0) {
      mp3Chunks.push(new Uint8Array(encoded));
    }
  }
  const flushed = encoder.flush();
  if (flushed.length > 0) {
    mp3Chunks.push(new Uint8Array(flushed));
  }

  return new Blob(mp3Chunks, { type: 'audio/mpeg' });
}

async function decodeAndResampleTo44kMono(rawBlob: Blob): Promise<{
  samples: Float32Array;
  sampleRate: number;
  durationSeconds: number;
}> {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    throw new Error('Your browser does not support Web Audio microphone decoding.');
  }
  const ctx = new AudioCtx();
  try {
    const arrBuf = await rawBlob.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arrBuf.slice(0));
    const targetRate = 44100;
    const frameCount = Math.max(1, Math.ceil(decoded.duration * targetRate));
    const offline = new OfflineAudioContext(1, frameCount, targetRate);
    const src = offline.createBufferSource();
    src.buffer = decoded;
    src.connect(offline.destination);
    src.start(0);
    const rendered = await offline.startRendering();
    const channelData = rendered.getChannelData(0);
    return {
      samples: channelData,
      sampleRate: targetRate,
      durationSeconds: Math.max(0.5, decoded.duration),
    };
  } finally {
    void ctx.close().catch(() => {});
  }
}

export async function startMicRecording(options: {
  preferWavUnder20s?: boolean;
  fileNameBase?: string;
  onLevel?: (level01: number) => void;
}): Promise<MicRecordingSession> {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error('Microphone recording is not supported in this browser.');
  }

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
  });

  const preferredMimes = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    '',
  ];
  const chosenMime =
    preferredMimes.find((m) => !m || MediaRecorder.isTypeSupported(m)) || '';

  const recorder = chosenMime
    ? new MediaRecorder(stream, { mimeType: chosenMime })
    : new MediaRecorder(stream);

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) {
      chunks.push(e.data);
    }
  };

  let rafId = 0;
  let audioCtx: AudioContext | null = null;
  if (options.onLevel) {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        audioCtx = new AudioCtx();
        const src = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 128;
        src.connect(analyser);
        const data = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => {
          analyser.getByteTimeDomainData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i++) {
            const v = (data[i] - 128) / 128;
            sum += v * v;
          }
          const rms = Math.sqrt(sum / data.length);
          options.onLevel?.(Math.min(1, rms * 3.2));
          rafId = requestAnimationFrame(tick);
        };
        tick();
      }
    } catch {
      // Non-fatal level meter fallback
    }
  }

  const cleanupTracks = () => {
    if (rafId) cancelAnimationFrame(rafId);
    options.onLevel?.(0);
    stream.getTracks().forEach((t) => t.stop());
    if (audioCtx) {
      void audioCtx.close().catch(() => {});
      audioCtx = null;
    }
  };

  recorder.start(250);

  return {
    cancel: () => {
      try {
        if (recorder.state !== 'inactive') {
          recorder.stop();
        }
      } catch {
        // Ignore
      }
      cleanupTracks();
    },
    stop: () =>
      new Promise((resolve, reject) => {
        if (recorder.state === 'inactive') {
          cleanupTracks();
          reject(new Error('Recording is not active.'));
          return;
        }
        recorder.onstop = () => {
          void (async () => {
            try {
              const rawBlob = new Blob(chunks, {
                type: recorder.mimeType || chosenMime || 'audio/webm',
              });
              cleanupTracks();
              if (rawBlob.size === 0) {
                throw new Error('No microphone audio was captured.');
              }
              const { samples, sampleRate, durationSeconds } =
                await decodeAndResampleTo44kMono(rawBlob);

              const base = (options.fileNameBase || 'mic_recording').replace(
                /[^a-zA-Z0-9_-]/g,
                '_'
              );

              // Strict user rule: .wav ONLY for audio under 20 seconds; encode >= 20s as .mp3
              const useWav = Boolean(options.preferWavUnder20s && durationSeconds < 19.8);
              const outBlob = useWav
                ? encodeMonoWavBlob(samples, sampleRate)
                : encodeMonoMp3Blob(samples, sampleRate);
              const mimeType: 'audio/wav' | 'audio/mpeg' = useWav
                ? 'audio/wav'
                : 'audio/mpeg';
              const ext = useWav ? 'wav' : 'mp3';
              const file = new File([outBlob], `${base}.${ext}`, {
                type: mimeType,
                lastModified: Date.now(),
              });

              resolve({
                file,
                durationSeconds: useWav
                  ? Number(durationSeconds.toFixed(2))
                  : Math.max(1, Math.ceil(durationSeconds)),
                mimeType,
              });
            } catch (err) {
              cleanupTracks();
              reject(err instanceof Error ? err : new Error('Failed to process mic recording.'));
            }
          })();
        };
        recorder.onerror = () => {
          cleanupTracks();
          reject(new Error('Microphone recording failed.'));
        };
        recorder.stop();
      }),
  };
}
