export class SoundEngine {
  private context: AudioContext | null = null;
  private hum: { oscillators: OscillatorNode[]; gain: GainNode } | null = null;
  private hold: { oscillator: OscillatorNode; gain: GainNode } | null = null;
  private lastTick: number | null = null;
  private muted = true;

  async enable() {
    const context = this.context ?? new AudioContext();
    this.context = context;
    await context.resume();
    if (context.state !== "running") throw new Error("Audio context did not start.");
    this.muted = false;
    this.startHum();
  }

  mute() {
    this.muted = true;
    this.stopHold();
    if (this.hum && this.context) {
      const { oscillators, gain } = this.hum;
      const now = this.context.currentTime;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setTargetAtTime(0, now, 0.04);
      oscillators.forEach((oscillator) => oscillator.stop(now + 0.2));
      this.hum = null;
    }
  }

  private startHum() {
    if (!this.context || this.muted || this.hum) return;
    const context = this.context;
    const gain = context.createGain();
    const filter = context.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 130;
    gain.gain.setValueAtTime(0, context.currentTime);
    gain.gain.linearRampToValueAtTime(0.018, context.currentTime + 1);
    filter.connect(gain).connect(context.destination);
    const oscillators = [54, 54.6].map((frequency) => {
      const oscillator = context.createOscillator();
      oscillator.type = "sine";
      oscillator.frequency.value = frequency;
      oscillator.connect(filter);
      oscillator.start();
      return oscillator;
    });
    this.hum = { oscillators, gain };
  }

  startHold() {
    if (!this.context || this.muted || this.hold) return;
    const now = this.context.currentTime;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(120, now);
    oscillator.frequency.exponentialRampToValueAtTime(440, now + 2);
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.025, now + 0.15);
    oscillator.connect(gain).connect(this.context.destination);
    oscillator.start();
    this.hold = { oscillator, gain };
  }

  stopHold() {
    if (!this.hold || !this.context) return;
    const now = this.context.currentTime;
    this.hold.gain.gain.cancelScheduledValues(now);
    this.hold.gain.gain.setTargetAtTime(0, now, 0.03);
    this.hold.oscillator.stop(now + 0.15);
    this.hold = null;
  }

  tick(remainingSeconds: number) {
    const second = Math.ceil(remainingSeconds);
    if (second > 180) {
      this.lastTick = null;
      return;
    }
    if (!this.context || this.muted || second <= 0 || second === this.lastTick) return;
    this.lastTick = second;
    this.previewTick(second <= 60);
  }

  previewTick(urgent: boolean) {
    this.tone(urgent ? 170 : 110, urgent ? 0.035 : 0.02, 0.09);
  }

  seal() {
    this.stopHold();
    this.tone(80, 0.09, 0.4, 35);
  }

  private tone(frequency: number, volume: number, duration: number, endFrequency = frequency) {
    if (!this.context || this.muted) return;
    const now = this.context.currentTime;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(frequency, now);
    oscillator.frequency.exponentialRampToValueAtTime(endFrequency, now + duration);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    oscillator.connect(gain).connect(this.context.destination);
    oscillator.start(now);
    oscillator.stop(now + duration);
  }

  async dispose() {
    this.mute();
    const context = this.context;
    this.context = null;
    if (context && context.state !== "closed") await context.close();
  }
}
