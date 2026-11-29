// Pure offline Web Audio API synthesizer for puzzle tactile sounds and Beethoven's Für Elise

class PuzzleSoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private activeTimers: number[] = [];
  private activeOscillators: AudioNode[] = [];

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
    if (muted) {
      this.stopMusic();
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  /** Crisp wooden/tactile "딱/딸깍" snap sound when a piece locks into place */
  public playSnap() {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    // Short wood percussive click
    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(520, now);
    osc1.frequency.exponentialRampToValueAtTime(190, now + 0.055);
    gain1.gain.setValueAtTime(0.24, now);
    gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.07);

    // Subtle crisp high overtone
    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(1180, now + 0.008);
    osc2.frequency.exponentialRampToValueAtTime(880, now + 0.07);
    gain2.gain.setValueAtTime(0.09, now + 0.008);
    gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start(now + 0.008);
    osc2.stop(now + 0.085);
  }

  /** Gentle dual chime when two loose pieces merge into a cluster */
  public playMerge() {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const freqs = [587.33, 880]; // D5 -> A5
    freqs.forEach((f, idx) => {
      const start = now + idx * 0.045;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, start);
      gain.gain.setValueAtTime(0.11, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.15);
    });
  }

  /** Subtle mechanical tick when rotating a piece */
  public playRotate() {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(280, now + 0.03);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.04);
  }

  public stopMusic() {
    this.activeTimers.forEach((id) => window.clearTimeout(id));
    this.activeTimers = [];
    this.activeOscillators.forEach((node) => {
      try {
        if ('stop' in node && typeof (node as OscillatorNode).stop === 'function') {
          (node as OscillatorNode).stop();
        }
        node.disconnect();
      } catch {
        // Ignore already stopped nodes
      }
    });
    this.activeOscillators = [];
  }

  /**
   * Plays Beethoven's "Für Elise" (WoO 59) opening motif & resolution
   * using a warm offline music-box / piano synthesizer.
   */
  public playFurElise(onComplete?: () => void) {
    this.stopMusic();
    const ctx = this.ensureContext();
    if (!ctx) return;

    // MIDI note -> frequency helper
    const midiToFreq = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

    // Note MIDI numbers
    const E2 = 40, G2 = 43, A2 = 45, C3 = 48, E3 = 52, G3 = 55, Gs3 = 56, A3 = 57, B3 = 59;
    const C4 = 60, D4 = 62, E4 = 64, F4 = 65, G4 = 67, Gs4 = 68, A4 = 69, B4 = 71;
    const C5 = 72, D5 = 74, Ds5 = 75, E5 = 76, F5 = 77;

    // Beat unit in seconds (gentle, expressive 3/8 tempo)
    const s = 0.21;

    // Sequence of [startTimeInUnits, midi, durationInUnits, velocity]
    const score: Array<[number, number, number, number]> = [
      // Pickup: E5 D#5
      [0, E5, 1, 0.22],
      [1, Ds5, 1, 0.2],
      // Bar 1: E5 D#5 E5 B4 D5 C5
      [2, E5, 1, 0.22],
      [3, Ds5, 1, 0.2],
      [4, E5, 1, 0.22],
      [5, B4, 1, 0.2],
      [6, D5, 1, 0.21],
      [7, C5, 1, 0.2],
      // Bar 2: A4 + A minor arpeggio, C4 E4 A4
      [8, A4, 2.5, 0.24],
      [8, A2, 1.5, 0.14],
      [9, E3, 1.5, 0.12],
      [10, A3, 1.5, 0.12],
      [11, C4, 1, 0.18],
      [12, E4, 1, 0.18],
      [13, A4, 1, 0.2],
      // Bar 3: B4 + E major arpeggio, E4 G#4 B4
      [14, B4, 2.5, 0.24],
      [14, E2, 1.5, 0.14],
      [15, E3, 1.5, 0.12],
      [16, Gs3, 1.5, 0.12],
      [17, E4, 1, 0.18],
      [18, Gs4, 1, 0.19],
      [19, B4, 1, 0.2],
      // Bar 4: C5 + A minor arpeggio, E4 E5 D#5
      [20, C5, 2.5, 0.24],
      [20, A2, 1.5, 0.14],
      [21, E3, 1.5, 0.12],
      [22, A3, 1.5, 0.12],
      [23, E4, 1, 0.17],
      [24, E5, 1, 0.22],
      [25, Ds5, 1, 0.2],
      // Bar 5: E5 D#5 E5 B4 D5 C5
      [26, E5, 1, 0.22],
      [27, Ds5, 1, 0.2],
      [28, E5, 1, 0.22],
      [29, B4, 1, 0.2],
      [30, D5, 1, 0.21],
      [31, C5, 1, 0.2],
      // Bar 6: A4 + A minor arpeggio, C4 E4 A4
      [32, A4, 2.5, 0.24],
      [32, A2, 1.5, 0.14],
      [33, E3, 1.5, 0.12],
      [34, A3, 1.5, 0.12],
      [35, C4, 1, 0.18],
      [36, E4, 1, 0.18],
      [37, A4, 1, 0.2],
      // Bar 7: B4 + E major arpeggio, E4 C5 B4
      [38, B4, 2.5, 0.24],
      [38, E2, 1.5, 0.14],
      [39, E3, 1.5, 0.12],
      [40, Gs3, 1.5, 0.12],
      [41, E4, 1, 0.18],
      [42, C5, 1, 0.21],
      [43, B4, 1, 0.2],
      // Bar 8: A4 resolve + B4 C5 D5
      [44, A4, 2.5, 0.24],
      [44, A2, 1.5, 0.14],
      [45, E3, 1.5, 0.12],
      [46, A3, 1.5, 0.12],
      [47, B4, 1, 0.19],
      [48, C5, 1, 0.2],
      [49, D5, 1, 0.21],
      // Bar 9: E5 + C major arpeggio, G4 F5 E5
      [50, E5, 2.5, 0.24],
      [50, C3, 1.5, 0.14],
      [51, G3, 1.5, 0.12],
      [52, C4, 1.5, 0.12],
      [53, G4, 1, 0.18],
      [54, F5, 1, 0.22],
      [55, E5, 1, 0.21],
      // Bar 10: D5 + G major arpeggio, F4 E5 D5
      [56, D5, 2.5, 0.24],
      [56, G2, 1.5, 0.14],
      [57, G3, 1.5, 0.12],
      [58, B3, 1.5, 0.12],
      [59, F4, 1, 0.18],
      [60, E5, 1, 0.22],
      [61, D5, 1, 0.2],
      // Bar 11: C5 + A minor arpeggio, E4 D5 C5
      [62, C5, 2.5, 0.24],
      [62, A2, 1.5, 0.14],
      [63, E3, 1.5, 0.12],
      [64, A3, 1.5, 0.12],
      [65, E4, 1, 0.18],
      [66, D5, 1, 0.21],
      [67, C5, 1, 0.2],
      // Bar 12: B4 + E major, final serene A4 cadence
      [68, B4, 2.5, 0.22],
      [68, E2, 1.5, 0.14],
      [69, E3, 1.5, 0.12],
      [70, Gs3, 1.5, 0.12],
      [71, E5, 1, 0.2],
      [72, Ds5, 1, 0.18],
      [73, E5, 1, 0.2],
      [74, B4, 1, 0.18],
      [75, D5, 1, 0.19],
      [76, C5, 1, 0.18],
      [77, A4, 4.5, 0.24],
      [77, A2, 4.5, 0.14],
      [77.5, E3, 4.0, 0.11],
      [78, A3, 3.5, 0.11],
    ];

    const baseTime = ctx.currentTime + 0.08;
    const masterFilter = ctx.createBiquadFilter();
    masterFilter.type = 'lowpass';
    masterFilter.frequency.setValueAtTime(2800, baseTime);
    masterFilter.connect(ctx.destination);

    let maxEnd = 0;

    for (const [beat, midi, dur, vel] of score) {
      const startTime = baseTime + beat * s;
      const durationSec = dur * s + 0.16;
      const endTime = startTime + durationSec;
      if (endTime > maxEnd) maxEnd = endTime;

      const freq = midiToFreq(midi);

      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const noteGain = ctx.createGain();

      osc1.type = 'triangle';
      osc1.frequency.setValueAtTime(freq, startTime);

      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(freq * 2, startTime);

      const harmGain = ctx.createGain();
      harmGain.gain.setValueAtTime(0.18, startTime);

      noteGain.gain.setValueAtTime(0.0001, startTime);
      noteGain.gain.linearRampToValueAtTime(vel, startTime + 0.014);
      noteGain.gain.exponentialRampToValueAtTime(vel * 0.45, startTime + 0.12);
      noteGain.gain.exponentialRampToValueAtTime(0.0001, endTime);

      osc1.connect(noteGain);
      osc2.connect(harmGain);
      harmGain.connect(noteGain);
      noteGain.connect(masterFilter);

      osc1.start(startTime);
      osc2.start(startTime);
      osc1.stop(endTime + 0.02);
      osc2.stop(endTime + 0.02);

      this.activeOscillators.push(osc1, osc2);
    }

    const totalMs = Math.ceil((maxEnd - baseTime) * 1000) + 120;
    const timer = window.setTimeout(() => {
      if (onComplete) onComplete();
    }, totalMs);
    this.activeTimers.push(timer);
  }
}

export const soundEngine = new PuzzleSoundEngine();
