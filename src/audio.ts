/** Modal struck-bar synthesis. The simulation's collision callback is the only note source. */
export class InstrumentAudio {
  private context?: AudioContext;
  private master?: GainNode;
  private dry?: GainNode;
  private reverb?: ConvolverNode;
  private wet?: GainNode;
  private recorder?: MediaStreamAudioDestinationNode;
  private voices = new Set<OscillatorNode>();
  private isMuted = false;
  private isPaused = false;
  private received = 0;
  private sounded = 0;
  private lastSimulationTime: number | null = null;
  private lastAudioTime: number | null = null;
  private maxScheduleDelay = 0;

  get muted() {
    return this.isMuted;
  }
  get stream(): MediaStream | undefined {
    return this.recorder?.stream;
  }
  get diagnostics() {
    return {
      receivedImpacts: this.received,
      audibleStrikes: this.sounded,
      lastSimulationTime: this.lastSimulationTime,
      lastAudioTime: this.lastAudioTime,
      // Requested scheduling offset, not a measurement of audiovisual latency.
      requestedAttackOffsetSeconds: this.maxScheduleDelay,
      baseLatencySeconds: this.context?.baseLatency ?? null,
      contextState: this.context?.state ?? "uninitialized",
    };
  }

  async enable(): Promise<void> {
    if (!this.context) {
      const ctx = new AudioContext({ latencyHint: "interactive" });
      this.context = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = this.isMuted || this.isPaused ? 0 : 0.72;
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -15;
      compressor.knee.value = 12;
      compressor.ratio.value = 5;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.18;
      this.master.connect(compressor);
      compressor.connect(ctx.destination);
      this.recorder = ctx.createMediaStreamDestination();
      compressor.connect(this.recorder);
      this.dry = ctx.createGain();
      this.dry.gain.value = 0.9;
      this.dry.connect(this.master);
      this.reverb = ctx.createConvolver();
      const impulse = ctx.createBuffer(
        2,
        Math.floor(ctx.sampleRate * 1.5),
        ctx.sampleRate,
      );
      let seed = 1729;
      for (let channel = 0; channel < 2; channel++) {
        const samples = impulse.getChannelData(channel);
        let previous = 0;
        for (let i = 0; i < samples.length; i++) {
          seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
          const noise = (seed / 4294967296) * 2 - 1;
          previous = previous * 0.55 + noise * 0.45;
          samples[i] =
            previous *
            Math.exp((-i / ctx.sampleRate) * 5) *
            Math.min(1, i / 350);
        }
      }
      this.reverb.buffer = impulse;
      const wet = ctx.createGain();
      this.wet = wet;
      wet.gain.value = 0.13;
      this.reverb.connect(wet).connect(this.master);
    }
    await this.context.resume();
  }

  setMuted(muted: boolean): void {
    this.isMuted = muted;
    this.updateGain();
  }
  pause(paused: boolean): void {
    this.isPaused = paused;
    this.updateGain();
  }

  private updateGain(): void {
    if (!this.context || !this.master) return;
    const now = this.context.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(
      this.isMuted || this.isPaused ? 0 : 0.72,
      now,
      0.015,
    );
  }

  strike(event: {
    midi: number;
    speed: number;
    lane: number;
    time: number;
  }): void {
    this.received++;
    this.lastSimulationTime = event.time;
    const ctx = this.context;
    if (
      !ctx ||
      !this.dry ||
      !this.reverb ||
      this.isMuted ||
      this.isPaused ||
      ctx.state !== "running"
    )
      return;
    if (!Number.isFinite(event.midi) || !Number.isFinite(event.speed)) return;
    this.sounded++;
    const now = ctx.currentTime;
    // A tiny attack offset avoids scheduling in an already-rendering audio block.
    const start = now + 0.003;
    this.lastAudioTime = start;
    this.maxScheduleDelay = Math.max(this.maxScheduleDelay, start - now);
    const frequency = 440 * 2 ** ((event.midi - 69) / 12);
    const velocity = Math.min(1, Math.max(0.12, event.speed / 8));
    const panner = ctx.createStereoPanner();
    panner.pan.value = Math.max(
      -0.7,
      Math.min(0.7, ((event.lane - 4) / 4) * 0.65),
    );
    panner.connect(this.dry);
    panner.connect(this.reverb);
    const isDrum = event.lane >= 7;
    // Circular membrane modes decay quickly; the brief pitch fall models tension
    // relaxation after a strike. Both drums share the live/recording signal path.
    const modes = isDrum
      ? [
          [1, 0.27, 0.56],
          [1.593, 0.075, 0.25],
          [2.136, 0.043, 0.18],
          [2.296, 0.025, 0.13],
          [2.653, 0.018, 0.085],
        ]
      : [
          [1, 0.19, 1.35],
          [2, 0.055, 0.62],
          [2.756, 0.032, 0.26],
          [4, 0.018, 0.18],
          [5.404, 0.012, 0.12],
          [8.933, 0.004, 0.07],
        ];
    let remaining = modes.filter(
      ([ratio]) => frequency * ratio < ctx.sampleRate * 0.45,
    ).length;
    for (const [ratio, amplitude, decay] of modes) {
      if (frequency * ratio >= ctx.sampleRate * 0.45) continue;
      const oscillator = ctx.createOscillator();
      const envelope = ctx.createGain();
      oscillator.frequency.value = frequency * ratio;
      if (isDrum) {
        oscillator.frequency.setValueAtTime(frequency * ratio * 1.12, start);
        oscillator.frequency.exponentialRampToValueAtTime(
          frequency * ratio,
          start + 0.075,
        );
      }
      const duration = decay * Math.min(1.3, Math.max(0.65, 440 / frequency));
      envelope.gain.setValueAtTime(0, start);
      envelope.gain.linearRampToValueAtTime(
        amplitude * velocity,
        start + 0.002,
      );
      envelope.gain.exponentialRampToValueAtTime(0.00001, start + duration);
      oscillator.connect(envelope).connect(panner);
      this.voices.add(oscillator);
      oscillator.onended = () => {
        this.voices.delete(oscillator);
        oscillator.disconnect();
        envelope.disconnect();
        if (--remaining === 0) panner.disconnect();
      };
      oscillator.start(start);
      oscillator.stop(start + duration + 0.01);
    }
  }

  reset(): void {
    for (const voice of this.voices) {
      voice.disconnect();
      try {
        voice.stop();
      } catch {
        /* Already ended. */
      }
    }
    this.voices.clear();
    // A new convolver has no retained impulse history. Existing stopped voices
    // remain attached to the disconnected old node until their ended cleanup.
    if (this.context && this.reverb && this.wet) {
      const impulse = this.reverb.buffer;
      this.reverb.disconnect();
      this.reverb = this.context.createConvolver();
      this.reverb.buffer = impulse;
      this.reverb.connect(this.wet);
    }
    this.received = 0;
    this.sounded = 0;
    this.lastSimulationTime = null;
    this.lastAudioTime = null;
    this.maxScheduleDelay = 0;
  }

  dispose(): void {
    this.reset();
    this.recorder?.stream.getTracks().forEach((track) => track.stop());
    void this.context?.close();
    this.context = undefined;
    this.master = undefined;
    this.dry = undefined;
    this.reverb = undefined;
    this.wet = undefined;
    this.recorder = undefined;
  }
}
