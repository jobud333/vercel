/* Bbeeps Centrale Audio Engine - Web Audio API Synthesizer */

class BiteAlarmAudioEngine {
  constructor() {
    this.ctx = null;
    this.volume = 0.8; // 0 to 1
    this.sirenType = 'polyphonic'; // classic, polyphonic, deep, chirp, siren
    this.differentiateReturn = true;
    this.activeOscillators = [];
    this.activeGainNodes = [];
    this.runIntervalId = null;
    this.isMuted = false;
  }

  // Lazy initialize AudioContext on user interaction to comply with browser autoplay policies
  initContext() {
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  setVolume(percent) {
    this.volume = Math.max(0, Math.min(100, percent)) / 100;
  }

  setSirenType(type) {
    this.sirenType = type;
  }

  setDifferentiateReturn(value) {
    this.differentiateReturn = !!value;
  }

  toggleMute() {
    this.isMuted = !this.isMuted;
    return this.isMuted;
  }

  // Play a single short beep
  playSingleBeep(isReturn = false) {
    if (this.isMuted) return;
    this.initContext();
    
    const now = this.ctx.currentTime;
    const duration = isReturn ? 0.18 : 0.08;
    
    // Get frequency config based on type and return state
    let { freq, type, sweep } = this.getFrequencyConfig(isReturn);

    if (isReturn && this.differentiateReturn) {
      // Return bite: play a distinctive double-beep lower tone
      this.triggerTone(freq, type, now, 0.06, sweep);
      this.triggerTone(freq, type, now + 0.1, 0.06, sweep);
    } else {
      // Normal bite: play a clean quick crisp beep
      this.triggerTone(freq, type, now, duration, sweep);
    }
  }

  // Start continuous siren for a "Run"
  startRunSiren(isReturn = false) {
    if (this.isMuted) return;
    this.initContext();
    this.stopRunSiren(); // Prevent overlaps

    let { freq, type, sweep } = this.getFrequencyConfig(isReturn);
    let runSpeed = isReturn ? 220 : 130; // ms between beeps

    if (isReturn && this.differentiateReturn) {
      // Continuous double-beeps for drop-back run
      this.runIntervalId = setInterval(() => {
        const now = this.ctx.currentTime;
        this.triggerTone(freq - 150, type, now, 0.07, false);
        this.triggerTone(freq - 150, type, now + 0.09, 0.07, false);
      }, runSpeed * 1.8);
    } else {
      // Classic rapid run beeps or continuous oscillating siren
      if (this.sirenType === 'siren' || this.sirenType === 'polyphonic') {
        // Real continuous sweep oscillation
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        
        osc.type = type;
        osc.frequency.setValueAtTime(freq, this.ctx.currentTime);
        
        // Modulate frequency over time (sweep siren effect)
        const modulationFreq = this.sirenType === 'siren' ? 1.5 : 4; // LFO speed
        const modulationRange = this.sirenType === 'siren' ? 300 : 150;
        
        osc.frequency.linearRampToValueAtTime(freq + modulationRange, this.ctx.currentTime);
        
        // Setup low-frequency oscillator (LFO) to sweep pitch
        const lfo = this.ctx.createOscillator();
        const lfoGain = this.ctx.createGain();
        
        lfo.frequency.value = modulationFreq; 
        lfoGain.gain.value = modulationRange;
        
        lfo.connect(osc.frequency);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        
        gain.gain.setValueAtTime(0, this.ctx.currentTime);
        gain.gain.linearRampToValueAtTime(this.volume, this.ctx.currentTime + 0.05);
        
        osc.start();
        lfo.start();
        
        this.activeOscillators.push(osc, lfo);
        this.activeGainNodes.push(gain);
      } else {
        // Fast repeating individual beeps (classic, deep, chirp)
        this.runIntervalId = setInterval(() => {
          const now = this.ctx.currentTime;
          this.triggerTone(freq, type, now, runSpeed / 1000 * 0.7, sweep);
        }, runSpeed);
      }
    }
  }

  // Stop the run sound
  stopRunSiren() {
    if (this.runIntervalId) {
      clearInterval(this.runIntervalId);
      this.runIntervalId = null;
    }

    // Stop and clean up any ongoing continuous oscillators
    this.activeOscillators.forEach(osc => {
      try { osc.stop(); } catch(e) {}
    });
    this.activeOscillators = [];

    this.activeGainNodes.forEach(gain => {
      try {
        gain.gain.setValueAtTime(gain.gain.value, this.ctx.currentTime);
        gain.gain.linearRampToValueAtTime(0, this.ctx.currentTime + 0.05);
      } catch(e) {}
    });
    this.activeGainNodes = [];
  }

  // Helper: Trigger a precise synthesizer tone with envelope
  triggerTone(frequency, type, startTime, duration, sweep = false) {
    if (!this.ctx) return;

    const osc = this.ctx.createOscillator();
    const gainNode = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(frequency, startTime);

    if (sweep) {
      // Frequency sweep (e.g. chirp)
      osc.frequency.exponentialRampToValueAtTime(frequency * 1.5, startTime + duration);
    }

    // Volume Envelope to avoid audio clicks
    gainNode.gain.setValueAtTime(0, startTime);
    gainNode.gain.linearRampToValueAtTime(this.volume, startTime + 0.005);
    gainNode.gain.setValueAtTime(this.volume, startTime + duration - 0.015);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(gainNode);
    gainNode.connect(this.ctx.destination);

    osc.start(startTime);
    osc.stop(startTime + duration);
  }

  // Helper: Map settings to synthesizer frequencies and waves
  getFrequencyConfig(isReturn = false) {
    let freq = 880;
    let type = 'sine'; // sine, square, sawtooth, triangle
    let sweep = false;

    switch (this.sirenType) {
      case 'classic':
        freq = 950;
        type = 'square';
        break;
      case 'polyphonic':
        freq = 1100;
        type = 'triangle';
        break;
      case 'deep':
        freq = 280;
        type = 'sawtooth';
        break;
      case 'chirp':
        freq = 1400;
        type = 'sine';
        sweep = true;
        break;
      case 'siren':
        freq = 700;
        type = 'sine';
        break;
    }

    // Adjust frequency if drop-back return is detected
    if (isReturn && this.differentiateReturn) {
      freq = freq * 0.65; // Much lower pitch for returns
    }

    return { freq, type, sweep };
  }
}

// Global singleton instance
const audioEngine = new BiteAlarmAudioEngine();
