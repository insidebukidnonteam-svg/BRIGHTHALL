import type { VoicePresetId } from '../types/classroom';

export interface VoicePresetConfig {
  id: VoicePresetId;
  label: string;
  description: string;
  semitones: number;
  highPassHz: number;
  presenceGainDb: number;
  airGainDb: number;
}

export const VOICE_PRESETS: VoicePresetConfig[] = [
  {
    id: 'off',
    label: 'Natural (Off)',
    description: 'Original microphone voice with zero pitch shift.',
    semitones: 0,
    highPassHz: 80,
    presenceGainDb: 0,
    airGainDb: 0,
  },
  {
    id: 'soft-girl',
    label: 'Soft Girl',
    description: 'Gentle +3.5 semitones lift with warm vocal clarity.',
    semitones: 3.5,
    highPassHz: 145,
    presenceGainDb: 4,
    airGainDb: 3,
  },
  {
    id: 'bright-girl',
    label: 'Bright Girl',
    description: 'Crisp +5.0 semitones female formant brightening.',
    semitones: 5.0,
    highPassHz: 165,
    presenceGainDb: 5.5,
    airGainDb: 4.5,
  },
  {
    id: 'sweet-high',
    label: 'Sweet High',
    description: 'Light, airy +7.0 semitones expressive pitch shift.',
    semitones: 7.0,
    highPassHz: 185,
    presenceGainDb: 6,
    airGainDb: 6,
  },
];

export function semitonesToPitchFactor(semitones: number): number {
  return Math.pow(2, semitones / 12);
}

/**
 * Real-time Web Audio API dual-tap granular delay pitch shifter + formant EQ.
 * Takes a live microphone MediaStream and outputs a pitch-shifted MediaStream
 * ready for WebRTC RTCPeerConnection transmission or local monitoring.
 */
export class GirlVoiceProcessor {
  private ctx: AudioContext | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private destination: MediaStreamAudioDestinationNode | null = null;
  private monitorGain: GainNode | null = null;
  private highPass: BiquadFilterNode | null = null;
  private presenceFilter: BiquadFilterNode | null = null;
  private airShelf: BiquadFilterNode | null = null;
  private lfoA: OscillatorNode | null = null;
  private lfoB: OscillatorNode | null = null;
  private modGainA: GainNode | null = null;
  private modGainB: GainNode | null = null;
  private delayA: DelayNode | null = null;
  private delayB: DelayNode | null = null;
  private wetGainA: GainNode | null = null;
  private wetGainB: GainNode | null = null;
  private envLfo: OscillatorNode | null = null;
  private envGainA: GainNode | null = null;
  private envGainB: GainNode | null = null;
  private dryGain: GainNode | null = null;
  private wetMasterGain: GainNode | null = null;

  private active = false;

  public start(
    inputStream: MediaStream,
    preset: VoicePresetConfig,
    semitonesOverride?: number,
    monitor = false
  ): MediaStream | null {
    this.stop();
    const audioTracks = inputStream.getAudioTracks();
    if (audioTracks.length === 0 || typeof window === 'undefined') {
      return null;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    const ctx = new AudioCtx();
    this.ctx = ctx;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const micOnlyStream = new MediaStream([audioTracks[0]]);
    const source = ctx.createMediaStreamSource(micOnlyStream);
    this.source = source;

    // Formant & brightness EQ chain
    const highPass = ctx.createBiquadFilter();
    highPass.type = 'highpass';
    highPass.frequency.value = preset.highPassHz;
    this.highPass = highPass;

    const presenceFilter = ctx.createBiquadFilter();
    presenceFilter.type = 'peaking';
    presenceFilter.frequency.value = 2900;
    presenceFilter.Q.value = 1.1;
    presenceFilter.gain.value = preset.presenceGainDb;
    this.presenceFilter = presenceFilter;

    const airShelf = ctx.createBiquadFilter();
    airShelf.type = 'highshelf';
    airShelf.frequency.value = 5400;
    airShelf.gain.value = preset.airGainDb;
    this.airShelf = airShelf;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -20;
    compressor.knee.value = 18;
    compressor.ratio.value = 3.5;

    // Dual delay line pitch shifter (Olsen method)
    const bufferWindow = 0.055; // 55ms grain window
    const delayA = ctx.createDelay(0.2);
    const delayB = ctx.createDelay(0.2);
    delayA.delayTime.value = bufferWindow / 2;
    delayB.delayTime.value = bufferWindow / 2;
    this.delayA = delayA;
    this.delayB = delayB;

    const wetGainA = ctx.createGain();
    const wetGainB = ctx.createGain();
    wetGainA.gain.value = 0.5;
    wetGainB.gain.value = 0.5;
    this.wetGainA = wetGainA;
    this.wetGainB = wetGainB;

    const wetMasterGain = ctx.createGain();
    const dryGain = ctx.createGain();
    this.wetMasterGain = wetMasterGain;
    this.dryGain = dryGain;

    // Sawtooth LFOs for delay-time ramp
    const lfoA = ctx.createOscillator();
    const lfoB = ctx.createOscillator();
    lfoA.type = 'sawtooth';
    lfoB.type = 'sawtooth';
    this.lfoA = lfoA;
    this.lfoB = lfoB;

    const modGainA = ctx.createGain();
    const modGainB = ctx.createGain();
    this.modGainA = modGainA;
    this.modGainB = modGainB;

    // Smooth crossfade envelope LFO
    const envLfo = ctx.createOscillator();
    envLfo.type = 'triangle';
    const envGainA = ctx.createGain();
    const envGainB = ctx.createGain();
    envGainA.gain.value = 0.45;
    envGainB.gain.value = -0.45;
    this.envLfo = envLfo;
    this.envGainA = envGainA;
    this.envGainB = envGainB;

    const destination = ctx.createMediaStreamDestination();
    this.destination = destination;

    const monitorGain = ctx.createGain();
    monitorGain.gain.value = monitor ? 0.85 : 0;
    this.monitorGain = monitorGain;

    // Wire graph
    source.connect(highPass);
    highPass.connect(dryGain);
    highPass.connect(delayA);
    highPass.connect(delayB);

    delayA.connect(wetGainA);
    delayB.connect(wetGainB);
    wetGainA.connect(wetMasterGain);
    wetGainB.connect(wetMasterGain);

    dryGain.connect(presenceFilter);
    wetMasterGain.connect(presenceFilter);

    presenceFilter.connect(airShelf);
    airShelf.connect(compressor);
    compressor.connect(destination);
    compressor.connect(monitorGain);
    monitorGain.connect(ctx.destination);

    lfoA.connect(modGainA);
    lfoB.connect(modGainB);
    modGainA.connect(delayA.delayTime);
    modGainB.connect(delayB.delayTime);

    envLfo.connect(envGainA);
    envLfo.connect(envGainB);
    envGainA.connect(wetGainA.gain);
    envGainB.connect(wetGainB.gain);

    this.active = true;
    this.updateParameters(preset, semitonesOverride ?? preset.semitones, monitor);

    const now = ctx.currentTime;
    lfoA.start(now);
    lfoB.start(now + 0.025);
    envLfo.start(now);

    return destination.stream;
  }

  public updateParameters(
    preset: VoicePresetConfig,
    semitones: number,
    monitor: boolean
  ): void {
    if (!this.active || !this.ctx) return;

    const factor = semitonesToPitchFactor(semitones);
    const isOff = preset.id === 'off' || Math.abs(semitones) < 0.1;
    const bufferWindow = 0.055;
    // Pitch-up rate: negative slope on sawtooth reduces delay over time
    const modFreq = Math.max(0.5, Math.abs(factor - 1) / bufferWindow);
    const depth = (factor >= 1 ? -1 : 1) * (bufferWindow / 2);

    if (this.dryGain && this.wetMasterGain) {
      this.dryGain.gain.setTargetAtTime(isOff ? 1 : 0, this.ctx.currentTime, 0.02);
      this.wetMasterGain.gain.setTargetAtTime(isOff ? 0 : 1.05, this.ctx.currentTime, 0.02);
    }
    if (this.highPass) {
      this.highPass.frequency.setTargetAtTime(preset.highPassHz, this.ctx.currentTime, 0.03);
    }
    if (this.presenceFilter) {
      this.presenceFilter.gain.setTargetAtTime(
        isOff ? 0 : preset.presenceGainDb,
        this.ctx.currentTime,
        0.03
      );
    }
    if (this.airShelf) {
      this.airShelf.gain.setTargetAtTime(isOff ? 0 : preset.airGainDb, this.ctx.currentTime, 0.03);
    }
    if (this.lfoA && this.lfoB && this.envLfo) {
      this.lfoA.frequency.setTargetAtTime(modFreq, this.ctx.currentTime, 0.02);
      this.lfoB.frequency.setTargetAtTime(modFreq, this.ctx.currentTime, 0.02);
      this.envLfo.frequency.setTargetAtTime(modFreq, this.ctx.currentTime, 0.02);
    }
    if (this.modGainA && this.modGainB) {
      this.modGainA.gain.setTargetAtTime(depth, this.ctx.currentTime, 0.02);
      this.modGainB.gain.setTargetAtTime(depth, this.ctx.currentTime, 0.02);
    }
    if (this.monitorGain) {
      this.monitorGain.gain.setTargetAtTime(monitor ? 0.85 : 0, this.ctx.currentTime, 0.03);
    }
  }

  public stop(): void {
    this.active = false;
    try {
      this.lfoA?.stop();
      this.lfoB?.stop();
      this.envLfo?.stop();
    } catch {
      // Ignore already stopped oscillators
    }
    try {
      this.source?.disconnect();
      this.ctx?.close();
    } catch {
      // Ignore close errors
    }
    this.ctx = null;
    this.source = null;
    this.destination = null;
    this.monitorGain = null;
  }
}
