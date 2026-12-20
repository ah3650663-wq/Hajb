export type AudioLevelMode = 'normal' | 'soft' | 'muted';

class AmbientAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private intervalId: number | null = null;
  private isPlaying = false;
  private levelMode: AudioLevelMode = 'normal';

  private getTargetGain(): number {
    if (this.levelMode === 'muted') return 0;
    if (this.levelMode === 'soft') return 0.014; // ~15% soft fade
    return 0.085;
  }

  start(mode: 'game' | 'movie') {
    if (this.isPlaying) return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.getTargetGain();
    this.masterGain.connect(this.ctx.destination);

    this.isPlaying = true;
    const notes =
      mode === 'game' ? [261.63, 329.63, 392.0, 523.25] : [174.61, 220.0, 261.63, 329.63];
    let step = 0;

    const triggerNote = () => {
      if (!this.ctx || !this.masterGain || !this.isPlaying || this.ctx.state === 'closed') {
        return;
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      const osc = this.ctx.createOscillator();
      const noteGain = this.ctx.createGain();
      osc.type = mode === 'game' ? 'triangle' : 'sine';
      osc.frequency.value = notes[step % notes.length];
      step += 1;

      const now = this.ctx.currentTime;
      noteGain.gain.setValueAtTime(0.001, now);
      noteGain.gain.exponentialRampToValueAtTime(0.45, now + 0.08);
      noteGain.gain.exponentialRampToValueAtTime(0.001, now + 0.65);

      osc.connect(noteGain);
      noteGain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.7);
    };

    triggerNote();
    this.intervalId = window.setInterval(triggerNote, mode === 'game' ? 520 : 850);
  }

  setAudioLevel(mode: AudioLevelMode) {
    this.levelMode = mode;
    if (this.masterGain && this.ctx && this.ctx.state !== 'closed') {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      // Smooth 0.45s fade transition so volume never cuts harshly
      this.masterGain.gain.setTargetAtTime(
        this.getTargetGain(),
        this.ctx.currentTime,
        0.15
      );
    }
  }

  stop() {
    this.isPlaying = false;
    if (this.intervalId !== null) {
      window.clearInterval(this.intervalId);
      this.intervalId = null;
    }
    if (this.ctx) {
      if (this.ctx.state !== 'closed') {
        this.ctx.close().catch(() => {});
      }
      this.ctx = null;
      this.masterGain = null;
    }
  }
}

export const ambientAudio = new AmbientAudioEngine();
