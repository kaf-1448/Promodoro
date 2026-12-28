import type { AmbientTrackConfig, AmbientTrackId } from '../types/cadence';

export const INITIAL_AMBIENT_TRACKS: AmbientTrackConfig[] = [
  {
    id: 'rain',
    label: 'Steady Rain',
    description: 'Soft window rainfall with distant wash',
    active: false,
    volume: 0.45,
  },
  {
    id: 'brownNoise',
    label: 'Brown Noise',
    description: 'Deep warm frequency blanket for concentration',
    active: false,
    volume: 0.4,
  },
  {
    id: 'fireplace',
    label: 'Fireplace',
    description: 'Low hearth rumble with gentle ember crackle',
    active: false,
    volume: 0.4,
  },
  {
    id: 'forestWind',
    label: 'Forest Breeze',
    description: 'Slowly drifting air through pine canopy',
    active: false,
    volume: 0.45,
  },
  {
    id: 'cafe',
    label: 'Quiet Cafe',
    description: 'Warm room murmur and soft acoustic hum',
    active: false,
    volume: 0.35,
  },
  {
    id: 'binaural',
    label: 'Alpha Tone',
    description: 'Subtle 10 Hz stereo focus drone (headphones)',
    active: false,
    volume: 0.25,
  },
];

interface RunningTrackNodes {
  gain: GainNode;
  stop: () => void;
}

class AmbientAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private running = new Map<AmbientTrackId, RunningTrackNodes>();
  private noiseBuffers = new Map<'white' | 'pink' | 'brown', AudioBuffer>();
  private masterVolume = 0.7;
  private muted = false;

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.masterVolume;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private getNoiseBuffer(kind: 'white' | 'pink' | 'brown'): AudioBuffer {
    const existing = this.noiseBuffers.get(kind);
    if (existing) return existing;

    const ctx = this.ensureContext();
    const length = ctx.sampleRate * 4;
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);

    for (let ch = 0; ch < 2; ch++) {
      const output = buffer.getChannelData(ch);
      if (kind === 'white') {
        for (let i = 0; i < length; i++) {
          output[i] = Math.random() * 2 - 1;
        }
      } else if (kind === 'pink') {
        let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
        for (let i = 0; i < length; i++) {
          const white = Math.random() * 2 - 1;
          b0 = 0.99886 * b0 + white * 0.0555179;
          b1 = 0.99332 * b1 + white * 0.0750759;
          b2 = 0.96900 * b2 + white * 0.1538520;
          b3 = 0.86650 * b3 + white * 0.3104856;
          b4 = 0.55000 * b4 + white * 0.5329522;
          b5 = -0.7616 * b5 - white * 0.0168980;
          output[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.08;
          b6 = white * 0.115926;
        }
      } else {
        let lastOut = 0;
        for (let i = 0; i < length; i++) {
          const white = Math.random() * 2 - 1;
          output[i] = (lastOut + 0.02 * white) / 1.02;
          lastOut = output[i];
          output[i] *= 2.8;
        }
      }
    }

    this.noiseBuffers.set(kind, buffer);
    return buffer;
  }

  private createLoopSource(kind: 'white' | 'pink' | 'brown'): AudioBufferSourceNode {
    const ctx = this.ensureContext();
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(kind);
    src.loop = true;
    return src;
  }

  private startTrack(id: AmbientTrackId, volume: number): void {
    if (this.running.has(id)) return;
    const ctx = this.ensureContext();
    if (!this.masterGain) return;

    const trackGain = ctx.createGain();
    trackGain.gain.setValueAtTime(0.0001, ctx.currentTime);
    trackGain.gain.linearRampToValueAtTime(Math.max(0.0001, volume * 0.55), ctx.currentTime + 0.25);
    trackGain.connect(this.masterGain);

    const cleanups: Array<() => void> = [];

    if (id === 'rain') {
      const src = this.createLoopSource('pink');
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 350;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 3200;

      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.09;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 500;
      lfo.connect(lfoGain);
      lfoGain.connect(lp.frequency);

      src.connect(hp);
      hp.connect(lp);
      lp.connect(trackGain);
      src.start();
      lfo.start();
      cleanups.push(() => {
        src.stop();
        lfo.stop();
      });
    } else if (id === 'brownNoise') {
      const src = this.createLoopSource('brown');
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 420;
      src.connect(lp);
      lp.connect(trackGain);
      src.start();
      cleanups.push(() => src.stop());
    } else if (id === 'fireplace') {
      const rumble = this.createLoopSource('brown');
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 210;
      const rumbleGain = ctx.createGain();
      rumbleGain.gain.value = 0.85;
      rumble.connect(lp);
      lp.connect(rumbleGain);
      rumbleGain.connect(trackGain);
      rumble.start();

      // Subtle random ember crackles
      const crackleTimer = window.setInterval(() => {
        if (!this.ctx || this.ctx.state !== 'running') return;
        if (Math.random() > 0.55) return;
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const env = this.ctx.createGain();
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1400 + Math.random() * 2400;
        bp.Q.value = 3;
        osc.type = 'triangle';
        osc.frequency.value = 800 + Math.random() * 2600;
        env.gain.setValueAtTime(0.0001, now);
        env.gain.exponentialRampToValueAtTime(0.07 + Math.random() * 0.06, now + 0.004);
        env.gain.exponentialRampToValueAtTime(0.0001, now + 0.025 + Math.random() * 0.02);
        osc.connect(bp);
        bp.connect(env);
        env.connect(trackGain);
        osc.start(now);
        osc.stop(now + 0.06);
      }, 170);

      cleanups.push(() => {
        rumble.stop();
        window.clearInterval(crackleTimer);
      });
    } else if (id === 'forestWind') {
      const src = this.createLoopSource('pink');
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 540;
      bp.Q.value = 1.6;

      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.07;
      const lfoDepth = ctx.createGain();
      lfoDepth.gain.value = 280;
      lfo.connect(lfoDepth);
      lfoDepth.connect(bp.frequency);

      src.connect(bp);
      bp.connect(trackGain);
      src.start();
      lfo.start();
      cleanups.push(() => {
        src.stop();
        lfo.stop();
      });
    } else if (id === 'cafe') {
      const murmur = this.createLoopSource('pink');
      const bp1 = ctx.createBiquadFilter();
      bp1.type = 'bandpass';
      bp1.frequency.value = 480;
      bp1.Q.value = 0.9;

      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.14;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 120;
      lfo.connect(lfoGain);
      lfoGain.connect(bp1.frequency);

      const warmth = this.createLoopSource('brown');
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 280;
      const warmthGain = ctx.createGain();
      warmthGain.gain.value = 0.45;

      murmur.connect(bp1);
      bp1.connect(trackGain);
      warmth.connect(lp);
      lp.connect(warmthGain);
      warmthGain.connect(trackGain);

      murmur.start();
      warmth.start();
      lfo.start();
      cleanups.push(() => {
        murmur.stop();
        warmth.stop();
        lfo.stop();
      });
    } else if (id === 'binaural') {
      const leftOsc = ctx.createOscillator();
      const rightOsc = ctx.createOscillator();
      leftOsc.type = 'sine';
      rightOsc.type = 'sine';
      leftOsc.frequency.value = 196;
      rightOsc.frequency.value = 206; // Gentle 10Hz Alpha difference

      const panL = ctx.createStereoPanner();
      const panR = ctx.createStereoPanner();
      panL.pan.value = -0.8;
      panR.pan.value = 0.8;

      const softGain = ctx.createGain();
      softGain.gain.value = 0.22;

      leftOsc.connect(panL);
      rightOsc.connect(panR);
      panL.connect(softGain);
      panR.connect(softGain);
      softGain.connect(trackGain);

      leftOsc.start();
      rightOsc.start();
      cleanups.push(() => {
        leftOsc.stop();
        rightOsc.stop();
      });
    }

    this.running.set(id, {
      gain: trackGain,
      stop: () => {
        const now = ctx.currentTime;
        try {
          trackGain.gain.cancelScheduledValues(now);
          trackGain.gain.setValueAtTime(trackGain.gain.value, now);
          trackGain.gain.linearRampToValueAtTime(0.0001, now + 0.18);
        } catch {
          // ignore if context closed
        }
        window.setTimeout(() => {
          cleanups.forEach((fn) => {
            try {
              fn();
            } catch {
              // ignore already stopped nodes
            }
          });
          try {
            trackGain.disconnect();
          } catch {
            // ignore
          }
        }, 210);
      },
    });
  }

  private stopTrack(id: AmbientTrackId): void {
    const node = this.running.get(id);
    if (!node) return;
    this.running.delete(id);
    node.stop();
  }

  public sync(
    tracks: AmbientTrackConfig[],
    masterVolume: number,
    muted: boolean,
    shouldPlay: boolean,
  ): void {
    this.masterVolume = masterVolume;
    this.muted = muted;

    const anyRequested = shouldPlay && tracks.some((t) => t.active && t.volume > 0);
    if (!anyRequested && !this.ctx) {
      return;
    }

    const ctx = this.ensureContext();
    if (this.masterGain) {
      const targetMaster = muted ? 0.0001 : Math.max(0.0001, masterVolume);
      this.masterGain.gain.cancelScheduledValues(ctx.currentTime);
      this.masterGain.gain.setTargetAtTime(targetMaster, ctx.currentTime, 0.05);
    }

    for (const track of tracks) {
      const isActive = shouldPlay && track.active && track.volume > 0;
      const existing = this.running.get(track.id);
      if (isActive) {
        if (!existing) {
          this.startTrack(track.id, track.volume);
        } else {
          existing.gain.gain.setTargetAtTime(Math.max(0.0001, track.volume * 0.55), ctx.currentTime, 0.05);
        }
      } else if (existing) {
        this.stopTrack(track.id);
      }
    }
  }

  public playCompletionChime(kind: 'focus' | 'break'): void {
    const ctx = this.ensureContext();
    const now = ctx.currentTime;
    const notes = kind === 'focus' ? [523.25, 659.25, 783.99] : [587.33, 440.0];

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);

      gain.gain.setValueAtTime(0.0001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.18, now + idx * 0.14 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.14 + 1.15);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 1.2);
    });
  }

  public stopAll(): void {
    for (const id of Array.from(this.running.keys())) {
      this.stopTrack(id);
    }
  }
}

export const ambientAudio = new AmbientAudioEngine();
