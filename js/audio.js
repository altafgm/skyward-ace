// Cinematic Procedural Web Audio Engine — Realistic SFX & Hans Zimmer / IGI-1 Seasonal Soundtrack
// Zero external files required. Gentle compression & warm filtering prevent harshness.
(function (global) {
  function midiToHz(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  // Cinematic wide-stereo musical themes per season (look-ahead Web Audio precision clock)
  const SEASON_SCORES = {
    day: {
      bpm: 112,
      cutoff: 1250,
      chords: [
        [38, 45, 50, 53, 57], // Dm
        [34, 41, 46, 50, 53], // Bb
        [41, 48, 53, 57, 60], // F
        [36, 43, 48, 52, 55], // C
      ],
      arp: [2, 3, 4, 3, 2, 4, 3, 1],
    },
    dusk: {
      bpm: 102,
      cutoff: 1050,
      chords: [
        [33, 40, 45, 48, 52], // Am
        [29, 36, 41, 45, 48], // F
        [36, 43, 48, 52, 55], // C
        [31, 38, 43, 47, 50], // G
      ],
      arp: [2, 3, 4, 2, 3, 4, 2, 1],
    },
    night: {
      bpm: 98,
      cutoff: 780,
      chords: [
        [36, 43, 48, 51, 55], // Cm
        [32, 39, 44, 48, 51], // Ab
        [39, 46, 51, 55, 58], // Eb
        [34, 41, 46, 50, 53], // Bb
      ],
      arp: [1, 2, 3, 2, 4, 3, 2, 1],
    },
    rain: {
      bpm: 116,
      cutoff: 1150,
      chords: [
        [40, 47, 52, 55, 59], // Em
        [36, 43, 48, 52, 55], // C
        [31, 38, 43, 47, 50], // G
        [38, 45, 50, 54, 57], // D
      ],
      arp: [2, 4, 3, 2, 4, 3, 4, 1],
    },
    winter: {
      bpm: 92,
      cutoff: 980,
      chords: [
        [42, 49, 54, 57, 61], // F#m
        [38, 45, 50, 54, 57], // D
        [33, 40, 45, 49, 52], // A
        [40, 47, 52, 56, 59], // E
      ],
      arp: [2, 3, 4, 3, 2, 4, 3, 2],
    },
  };

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.comp = null;
      this.master = null;
      this.sfxGain = null;
      this.musicGain = null;
      this.reverbSend = null;
      this.reverbNode = null;
      this.muted = false;
      this.musicMuted = false;
      this.noiseBuffer = null;
      this.pinkBuffer = null;

      // Engine layers
      this.engineGain = null;
      this.engineLowFilter = null;
      this.engineAirFilter = null;
      this.engineAirGain = null;
      this.engineActive = false;

      // Music scheduler state
      this.seasonId = "day";
      this.musicTimer = null;
      this.stepIndex = 0;
      this.chordIndex = 0;
      this.activePadFilter = null;
      this.musicStarted = false;
      this.ducked = false;
      this.customAudio = null;
      this.customUrl = null;
      this.droneOsc1 = null;
      this.droneOsc2 = null;
      this.droneFilter = null;
      this.droneGain = null;

      // Cooldowns
      this.lastLockBeep = 0;
      this.lastWarnBeep = 0;
      this.lastCannonTime = 0;
      this.lastHitTime = 0;
      this.lastExplosionTime = 0;
      this.satNode = null;
      this.musicSatNode = null;
      this.initialized = false;
    }

    init() {
      if (this.initialized) {
        if (this.ctx && this.ctx.state === "suspended") {
          this.ctx.resume().catch(() => {});
        }
        return;
      }
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;

      try {
        this.ctx = new AudioCtx();

        // Warm gentle dynamics compressor prevents clipping & harsh spikes
        this.comp = this.ctx.createDynamicsCompressor();
        this.comp.threshold.value = -16;
        this.comp.knee.value = 18;
        this.comp.ratio.value = 4;
        this.comp.attack.value = 0.006;
        this.comp.release.value = 0.18;

        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.72;

        this.sfxGain = this.ctx.createGain();
        this.sfxGain.gain.value = 0.62;

        this.musicGain = this.ctx.createGain();
        this.musicGain.gain.value = this.musicMuted ? 0 : 0.44;

        // Shared soft sky reverb (compact 0.95s IR keeps audio thread fast at 120 FPS!)
        this.reverbNode = this.ctx.createConvolver();
        this.reverbNode.buffer = this._makeImpulseResponse(0.95, 2.8);
        this.reverbSend = this.ctx.createGain();
        this.reverbSend.gain.value = 0.28;

        this.sfxGain.connect(this.comp);
        this.musicGain.connect(this.comp);
        this.reverbSend.connect(this.reverbNode);
        this.reverbNode.connect(this.comp);
        this.comp.connect(this.master);
        this.master.connect(this.ctx.destination);

        // Single shared soft-clipper nodes (prevents WaveShaperNode leaks / crashes!)
        if (this.ctx.createWaveShaper) {
          this.satNode = this.ctx.createWaveShaper();
          this.satNode.curve = this._makeSoftClipCurve(10);
          this.satNode.oversample = "none";
          this.satNode.connect(this.sfxGain);

          this.musicSatNode = this.ctx.createWaveShaper();
          this.musicSatNode.curve = this._makeSoftClipCurve(8);
          this.musicSatNode.oversample = "none";
          this.musicSatNode.connect(this.musicGain);
        }

        this._buildNoiseBuffers();
        this._startEngineLoop();
        this._startMusicScheduler();
        this.initialized = true;
      } catch (e) {
        // Ignore restricted environments
      }
    }

    _buildNoiseBuffers() {
      const sr = this.ctx.sampleRate;
      const len = sr * 2.5;
      this.noiseBuffer = this.ctx.createBuffer(1, len, sr);
      const white = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) {
        white[i] = Math.random() * 2 - 1;
      }

      // Smooth pink noise (much warmer & more natural than white noise!)
      this.pinkBuffer = this.ctx.createBuffer(1, len, sr);
      const pink = this.pinkBuffer.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < len; i++) {
        const w = white[i];
        b0 = 0.99886 * b0 + w * 0.0555179;
        b1 = 0.99332 * b1 + w * 0.0750759;
        b2 = 0.96900 * b2 + w * 0.1538520;
        b3 = 0.86650 * b3 + w * 0.3104856;
        b4 = 0.55000 * b4 + w * 0.5329522;
        b5 = -0.7616 * b5 - w * 0.0168980;
        pink[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.05;
        b6 = w * 0.115926;
      }
    }

    _makeImpulseResponse(duration, decay) {
      const sr = this.ctx.sampleRate;
      const len = Math.floor(sr * duration);
      const buf = this.ctx.createBuffer(2, len, sr);
      for (let ch = 0; ch < 2; ch++) {
        const data = buf.getChannelData(ch);
        let lp = 0;
        for (let i = 0; i < len; i++) {
          const env = Math.pow(1 - i / len, decay);
          const n = (Math.random() * 2 - 1) * env;
          lp += (n - lp) * 0.18; // soft warm hall tail
          data[i] = lp * 1.6;
        }
      }
      return buf;
    }

    _startEngineLoop() {
      if (!this.ctx || !this.pinkBuffer) return;

      // Layer 1: Warm deep fuselage rumble
      const lowSrc = this.ctx.createBufferSource();
      lowSrc.buffer = this.pinkBuffer;
      lowSrc.loop = true;

      this.engineLowFilter = this.ctx.createBiquadFilter();
      this.engineLowFilter.type = "lowpass";
      this.engineLowFilter.frequency.value = 140;
      this.engineLowFilter.Q.value = 1.1;

      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;

      // Layer 2: Soft rushing jet airflow
      const airSrc = this.ctx.createBufferSource();
      airSrc.buffer = this.pinkBuffer;
      airSrc.loop = true;

      this.engineAirFilter = this.ctx.createBiquadFilter();
      this.engineAirFilter.type = "bandpass";
      this.engineAirFilter.frequency.value = 520;
      this.engineAirFilter.Q.value = 0.7;

      this.engineAirGain = this.ctx.createGain();
      this.engineAirGain.gain.value = 0;

      lowSrc.connect(this.engineLowFilter);
      this.engineLowFilter.connect(this.engineGain);
      this.engineGain.connect(this.sfxGain);

      airSrc.connect(this.engineAirFilter);
      this.engineAirFilter.connect(this.engineAirGain);
      this.engineAirGain.connect(this.sfxGain);

      lowSrc.start();
      airSrc.start();
    }

    // --- Soundtrack Scheduler (Zimmer / IGI-1 atmospheric pulse) ---
    setSeason(seasonId) {
      if (!SEASON_SCORES[seasonId]) return;
      this.seasonId = seasonId;
    }

    setMusicDucked(flag) {
      this.ducked = !!flag;
      this._updateMusicGain();
    }

    setCustomMusicFile(file) {
      if (!file) return;
      if (this.customAudio) {
        this.customAudio.pause();
        this.customAudio = null;
      }
      if (this.customUrl && URL.revokeObjectURL) {
        URL.revokeObjectURL(this.customUrl);
      }
      this.customUrl = URL.createObjectURL(file);
      const audio = new Audio(this.customUrl);
      audio.loop = true;
      audio.volume = this.muted || this.musicMuted ? 0 : this.ducked ? 0.18 : 0.42;
      this.customAudio = audio;
      if (!this.muted && !this.musicMuted) {
        audio.play().catch(() => {});
      }
      // Quiet the procedural drone whenever a custom real track is active
      if (this.droneGain && this.ctx) {
        this.droneGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.25);
      }
      return file.name;
    }

    _updateMusicGain() {
      if (this.customAudio) {
        this.customAudio.volume = this.muted || this.musicMuted ? 0 : this.ducked ? 0.16 : 0.42;
        if (this.muted || this.musicMuted) this.customAudio.pause();
        else this.customAudio.play().catch(() => {});
      }
      if (!this.musicGain || !this.ctx) return;
      const target = this.musicMuted || this.muted || this.customAudio ? 0 : this.ducked ? 0.16 : 0.44;
      this.musicGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.22);
    }

    setMuted(flag) {
      this.muted = !!flag;
      if (this.master && this.ctx) {
        this.master.gain.setTargetAtTime(this.muted ? 0 : 0.72, this.ctx.currentTime, 0.04);
      }
      this._updateMusicGain();
    }

    setSuspended(flag) {
      if (this.customAudio) {
        if (flag) this.customAudio.pause();
        else if (!this.muted && !this.musicMuted) this.customAudio.play().catch(() => {});
      }
      if (!this.ctx) return;
      if (flag && this.ctx.state === "running") {
        this.ctx.suspend().catch(() => {});
      } else if (!flag && !this.muted && this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
    }

    toggleMute() {
      this.setMuted(!this.muted);
      return this.muted;
    }

    toggleMusic() {
      this.musicMuted = !this.musicMuted;
      this._updateMusicGain();
      return this.musicMuted;
    }

    _startMusicScheduler() {
      if (this.musicStarted) return;
      this.musicStarted = true;
      let nextStepTime = 0;

      const scheduleStep = (stepTime) => {
        const sc = SEASON_SCORES[this.seasonId] || SEASON_SCORES.day;
        const stepDur = 60 / sc.bpm / 2; // 8th-note grid
        const barStep = this.stepIndex % 8;
        const chord = sc.chords[this.chordIndex % sc.chords.length];
        const energy = this.ducked ? 0.55 : 1.0;

        // 1. Wide-stereo warm string ensemble on every bar
        if (barStep === 0) {
          this._playStereoStrings(chord, stepTime, stepDur * 8.6, sc.cutoff, 0.17 * energy);
          // Deep saturated Zimmer sub-brass hit on bar 1 & 3
          if (this.chordIndex % 2 === 0 && !this.ducked) {
            this._playWarmBraaam(chord[0], stepTime, stepDur * 5.2, 0.11);
          }
        }

        // 2. Driving muted-cello octave ostinato (smooth pulse, tight groove)
        if (!this.ducked || barStep % 2 === 0) {
          const isAccent = barStep === 0 || barStep === 3 || barStep === 6;
          const oct = isAccent ? 12 : 0;
          this._playBassPulse(chord[0] + oct, stepTime, stepDur * 0.84, sc.cutoff * (isAccent ? 1.1 : 0.72));
        }

        // 3. Emotional warm piano-like arpeggio with stereo movement & sky reverb
        const noteIdx = sc.arp[barStep];
        const midi = chord[Math.min(chord.length - 1, noteIdx)] + (this.seasonId === "winter" ? 12 : 0);
        const pan = barStep % 2 === 0 ? -0.35 : 0.35;
        this._playPianoNote(midi, stepTime, stepDur * 3.4, (barStep === 0 ? 0.11 : 0.075) * energy, pan);

        // 4. Deep cinematic percussion (gentle, punchy, zero harsh fizz)
        if (!this.ducked) {
          if (barStep === 0 || barStep === 4) {
            this._playTaikoKick(stepTime, barStep === 0 ? 0.28 : 0.2);
          } else if (barStep === 6) {
            this._playMidTom(stepTime, 0.13);
          }
          if (barStep % 2 === 1) {
            this._playTacticalTick(stepTime, 0.032);
          }
        }

        this.stepIndex++;
        if (this.stepIndex % 8 === 0) {
          this.chordIndex = (this.chordIndex + 1) % sc.chords.length;
        }
        return stepDur;
      };

      const lookAhead = () => {
        if (!this.ctx || this.ctx.state !== "running" || this.muted || this.musicMuted || this.customAudio) {
          nextStepTime = 0;
          this.musicTimer = setTimeout(lookAhead, 180);
          return;
        }
        if (nextStepTime < this.ctx.currentTime - 0.1) {
          nextStepTime = this.ctx.currentTime + 0.04;
        }
        let guard = 0;
        while (nextStepTime < this.ctx.currentTime + 0.14 && guard < 3) {
          const stepDur = scheduleStep(nextStepTime);
          nextStepTime += Math.max(0.1, stepDur || 0.25);
          guard++;
        }
        this.musicTimer = setTimeout(lookAhead, 45);
      };
      this.musicTimer = setTimeout(lookAhead, 120);
    }

    _playStereoStrings(midiNotes, t, dur, cutoff, vol) {
      const notes = midiNotes.slice(1);
      notes.forEach((m, idx) => {
        const freq = midiToHz(m);
        const panVal = (idx / Math.max(1, notes.length - 1)) * 1.1 - 0.55;
        const panner = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
        if (panner) panner.pan.value = panVal;

        const filter = this.ctx.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.setValueAtTime(cutoff * 0.55, t);
        filter.frequency.linearRampToValueAtTime(cutoff, t + dur * 0.35);
        filter.frequency.linearRampToValueAtTime(cutoff * 0.5, t + dur);
        filter.Q.value = 0.6;

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.linearRampToValueAtTime(vol / notes.length, t + dur * 0.25);
        gain.gain.linearRampToValueAtTime((vol * 0.85) / notes.length, t + dur * 0.72);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

        for (const det of [-6, 6]) {
          const osc = this.ctx.createOscillator();
          osc.type = det < 0 ? "triangle" : "sawtooth";
          osc.frequency.value = freq;
          osc.detune.value = det;
          const og = this.ctx.createGain();
          og.gain.value = det < 0 ? 0.6 : 0.25;
          osc.connect(og);
          og.connect(filter);
          osc.start(t);
          osc.stop(t + dur + 0.08);
        }

        filter.connect(gain);
        if (panner) {
          gain.connect(panner);
          panner.connect(this.musicGain);
          panner.connect(this.reverbSend);
        } else {
          gain.connect(this.musicGain);
          gain.connect(this.reverbSend);
        }
      });
    }

    _playWarmBraaam(midiNote, t, dur, vol) {
      try {
        const dest = this.musicSatNode || this.musicGain;
        const filter = this.ctx.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.setValueAtTime(140, t);
        filter.frequency.linearRampToValueAtTime(420, t + dur * 0.38);
        filter.frequency.exponentialRampToValueAtTime(120, t + dur);
        filter.Q.value = 1.1;

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.linearRampToValueAtTime(vol, t + 0.22);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

        filter.connect(gain);
        gain.connect(dest);
        gain.connect(this.reverbSend);

        for (const det of [-5, 5]) {
          const osc = this.ctx.createOscillator();
          osc.type = "sawtooth";
          osc.frequency.value = midiToHz(midiNote);
          osc.detune.value = det;
          osc.connect(filter);
          osc.start(t);
          osc.stop(t + dur + 0.06);
        }
      } catch (e) {
        // Safe fallback
      }
    }

    _playPianoNote(midiNote, t, dur, vol, pan = 0) {
      const freq = midiToHz(midiNote);
      const osc1 = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();
      osc1.type = "sine";
      osc2.type = "triangle";
      osc1.frequency.value = freq;
      osc2.frequency.value = freq * 2;

      const g2 = this.ctx.createGain();
      g2.gain.value = 0.16;

      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(Math.min(2600, freq * 5), t);
      filter.frequency.exponentialRampToValueAtTime(Math.max(420, freq * 1.4), t + dur);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(vol, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      const panner = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
      if (panner) panner.pan.value = pan;

      osc1.connect(filter);
      osc2.connect(g2);
      g2.connect(filter);
      filter.connect(gain);
      if (panner) {
        gain.connect(panner);
        panner.connect(this.musicGain);
        panner.connect(this.reverbSend);
      } else {
        gain.connect(this.musicGain);
        gain.connect(this.reverbSend);
      }
      osc1.start(t);
      osc2.start(t);
      osc1.stop(t + dur + 0.06);
      osc2.stop(t + dur + 0.06);
    }

    _playHeroLead(midiNote, t, dur, vol, cutoff) {
      const freq = midiToHz(midiNote);
      const osc1 = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();
      osc1.type = "sawtooth";
      osc2.type = "triangle";
      osc1.frequency.value = freq;
      osc2.frequency.value = freq;
      osc2.detune.value = 6; // rich warm horn chorus

      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(Math.min(2200, cutoff * 1.4), t);
      filter.frequency.exponentialRampToValueAtTime(Math.max(480, cutoff * 0.65), t + dur);
      filter.Q.value = 1.0;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(vol, t + 0.045);
      gain.gain.linearRampToValueAtTime(vol * 0.78, t + dur * 0.65);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.06);

      osc1.connect(filter);
      osc2.connect(filter);
      filter.connect(gain);
      gain.connect(this.musicGain);
      gain.connect(this.reverbSend);
      osc1.start(t);
      osc2.start(t);
      osc1.stop(t + dur + 0.1);
      osc2.stop(t + dur + 0.1);
    }

    _playTaikoKick(t, vol) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(102, t);
      osc.frequency.exponentialRampToValueAtTime(38, t + 0.18);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(vol, t + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
      osc.connect(gain);
      gain.connect(this.musicGain);
      gain.connect(this.reverbSend);
      osc.start(t);
      osc.stop(t + 0.3);
    }

    _playMidTom(t, vol) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(155, t);
      osc.frequency.exponentialRampToValueAtTime(72, t + 0.14);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(vol, t + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      osc.connect(gain);
      gain.connect(this.musicGain);
      gain.connect(this.reverbSend);
      osc.start(t);
      osc.stop(t + 0.2);
    }

    _playPadChord(midiNotes, t, dur, score) {
      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(score.cutoff * 0.65, t);
      filter.frequency.linearRampToValueAtTime(score.cutoff, t + dur * 0.42);
      filter.frequency.linearRampToValueAtTime(score.cutoff * 0.58, t + dur);
      filter.Q.value = 0.8;
      this.activePadFilter = filter;

      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(score.padGain, t + dur * 0.28);
      env.gain.linearRampToValueAtTime(score.padGain * 0.82, t + dur * 0.75);
      env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      filter.connect(env);
      env.connect(this.musicGain);
      env.connect(this.reverbSend);

      // Detuned warm analog strings/synth ensemble
      midiNotes.slice(1).forEach((m, idx) => {
        const osc = this.ctx.createOscillator();
        osc.type = idx % 2 === 0 ? "sawtooth" : "triangle";
        osc.frequency.value = midiToHz(m);
        osc.detune.value = (idx % 2 === 0 ? -7 : 7);
        const og = this.ctx.createGain();
        og.gain.value = 0.14 / (idx * 0.25 + 1);
        osc.connect(og);
        og.connect(filter);
        osc.start(t);
        osc.stop(t + dur + 0.08);
      });
    }

    _playBrassSwell(midiNote, t, dur, vol) {
      const osc = this.ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.value = midiToHz(midiNote);

      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(160, t);
      filter.frequency.linearRampToValueAtTime(520, t + dur * 0.45);
      filter.frequency.exponentialRampToValueAtTime(150, t + dur);
      filter.Q.value = 1.4;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(vol, t + dur * 0.35);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.musicGain);
      gain.connect(this.reverbSend);
      osc.start(t);
      osc.stop(t + dur + 0.06);
    }

    _playBassPulse(midiNote, t, dur, cutoff) {
      const osc = this.ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.value = midiToHz(midiNote);

      const sub = this.ctx.createOscillator();
      sub.type = "sine";
      sub.frequency.value = midiToHz(midiNote - 12);

      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(Math.min(460, cutoff * 0.65), t);
      filter.frequency.exponentialRampToValueAtTime(115, t + dur);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.24, t + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      osc.connect(filter);
      sub.connect(filter);
      filter.connect(gain);
      gain.connect(this.musicGain);

      osc.start(t);
      sub.start(t);
      osc.stop(t + dur + 0.04);
      sub.stop(t + dur + 0.04);
    }

    _playTacticalTick(t, vol) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = 1650;
      filter.Q.value = 2.6;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(vol, t + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.musicGain);
      gain.connect(this.reverbSend);
      src.start(t);
      src.stop(t + 0.06);
    }

    _playEchoBell(midiNote, t, dur, vol) {
      const osc = this.ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.value = midiToHz(midiNote);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(vol, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      osc.connect(gain);
      gain.connect(this.musicGain);
      gain.connect(this.reverbSend);
      osc.start(t);
      osc.stop(t + dur + 0.05);
    }

    // --- Realistic Flight & Combat SFX ---
    updateEngine(active, speedRatio, boosting) {
      if (!this.initialized || !this.engineGain || !this.ctx) return;
      const t = this.ctx.currentTime;
      if (!active || this.muted) {
        this.engineGain.gain.setTargetAtTime(0, t, 0.14);
        this.engineAirGain.gain.setTargetAtTime(0, t, 0.14);
        return;
      }
      const clamped = Math.max(0.25, Math.min(1.5, speedRatio));
      this.engineGain.gain.setTargetAtTime(boosting ? 0.42 : 0.16 + clamped * 0.08, t, 0.1);
      this.engineLowFilter.frequency.setTargetAtTime(boosting ? 250 : 110 + clamped * 65, t, 0.1);
      this.engineAirGain.gain.setTargetAtTime(boosting ? 0.22 : 0.05 + clamped * 0.04, t, 0.12);
      this.engineAirFilter.frequency.setTargetAtTime(boosting ? 840 : 420 + clamped * 190, t, 0.12);
    }

    playCannon(heavy = false) {
      if (!this.initialized || this.muted || !this.ctx) return;
      const now = performance.now();
      if (now - this.lastCannonTime < 68) return;
      this.lastCannonTime = now;
      const t = this.ctx.currentTime;

      // Deep punchy muzzle thump (warm rotary cannon feel)
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(heavy ? 128 : 168, t);
      osc.frequency.exponentialRampToValueAtTime(heavy ? 36 : 48, t + 0.075);
      gain.gain.setValueAtTime(heavy ? 0.26 : 0.17, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.09);

      // Soft filtered muzzle crack (dry path avoids reverb storm during rapid fire)
      const src = this.ctx.createBufferSource();
      src.buffer = this.pinkBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = heavy ? 680 : 1050;
      filter.Q.value = 0.85;
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(heavy ? 0.42 : 0.28, t);
      nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
      src.connect(filter);
      filter.connect(nGain);
      nGain.connect(this.sfxGain);
      src.start(t);
      src.stop(t + 0.07);
    }

    playTurretShot() {
      if (!this.initialized || this.muted || !this.ctx) return;
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(145, t);
      osc.frequency.exponentialRampToValueAtTime(48, t + 0.06);
      gain.gain.setValueAtTime(0.075, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.07);
    }

    playHit(heavy = false) {
      if (!this.initialized || this.muted || !this.ctx) return;
      const now = performance.now();
      if (now - this.lastHitTime < 55) return;
      this.lastHitTime = now;

      try {
        const t = this.ctx.currentTime;
        const rnd = 0.92 + Math.random() * 0.16;

        // Clean, warm low thump (no harsh metal ping or distortion)
        const thump = this.ctx.createOscillator();
        const tGain = this.ctx.createGain();
        thump.type = "sine";
        thump.frequency.setValueAtTime((heavy ? 150 : 185) * rnd, t);
        thump.frequency.exponentialRampToValueAtTime(58, t + 0.045);
        tGain.gain.setValueAtTime(0.0001, t);
        tGain.gain.linearRampToValueAtTime(heavy ? 0.24 : 0.18, t + 0.004);
        tGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.055);
        thump.connect(tGain);
        tGain.connect(this.sfxGain);
        thump.start(t);
        thump.stop(t + 0.062);

        // Soft muffled air-punch burst (pink noise)
        const brush = this.ctx.createBufferSource();
        brush.buffer = this.pinkBuffer;
        const bFilter = this.ctx.createBiquadFilter();
        bFilter.type = "lowpass";
        bFilter.frequency.value = 920 * rnd;
        const bGain = this.ctx.createGain();
        bGain.gain.setValueAtTime(0.0001, t);
        bGain.gain.linearRampToValueAtTime(0.28, t + 0.005);
        bGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.042);
        brush.connect(bFilter);
        bFilter.connect(bGain);
        bGain.connect(this.sfxGain);
        brush.start(t);
        brush.stop(t + 0.05);
      } catch (e) {
        // Ignore audio issues
      }
    }

    playMissileLaunch() {
      if (!this.initialized || this.muted || !this.ctx) return;
      const t = this.ctx.currentTime;

      // Ignition whoosh (warm swept rocket motor roar)
      const src = this.ctx.createBufferSource();
      src.buffer = this.pinkBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(340, t);
      filter.frequency.exponentialRampToValueAtTime(1250, t + 0.16);
      filter.frequency.exponentialRampToValueAtTime(260, t + 0.65);
      filter.Q.value = 0.9;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.01, t);
      gain.gain.linearRampToValueAtTime(0.68, t + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxGain);
      gain.connect(this.reverbSend);
      src.start(t);
      src.stop(t + 0.72);

      // Low rail-ignition thump
      const osc = this.ctx.createOscillator();
      const og = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(110, t);
      osc.frequency.exponentialRampToValueAtTime(34, t + 0.18);
      og.gain.setValueAtTime(0.18, t);
      og.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      osc.connect(og);
      og.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.22);
    }

    playFlare() {
      if (!this.initialized || this.muted || !this.ctx) return;
      const t = this.ctx.currentTime;
      for (let i = 0; i < 3; i++) {
        const delay = i * 0.05;
        const src = this.ctx.createBufferSource();
        src.buffer = this.pinkBuffer;
        const filter = this.ctx.createBiquadFilter();
        filter.type = "bandpass";
        filter.frequency.value = 1750;
        filter.Q.value = 1.2;
        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.24, t + delay);
        gain.gain.exponentialRampToValueAtTime(0.001, t + delay + 0.11);
        src.connect(filter);
        filter.connect(gain);
        gain.connect(this.sfxGain);
        gain.connect(this.reverbSend);
        src.start(t + delay);
        src.stop(t + delay + 0.12);
      }
    }

    _makeSoftClipCurve(amount = 18) {
      if (this._clipCurve) return this._clipCurve;
      const samples = 256;
      const curve = new Float32Array(samples);
      for (let i = 0; i < samples; i++) {
        const x = (i * 2) / samples - 1;
        curve[i] = ((3 + amount) * x * 20 * (Math.PI / 180)) / (Math.PI + amount * Math.abs(x));
      }
      this._clipCurve = curve;
      return curve;
    }

    playExplosion(scale = 1) {
      if (!this.initialized || this.muted || !this.ctx) return;
      const now = performance.now();
      if (now - this.lastExplosionTime < 120) return;
      this.lastExplosionTime = now;

      try {
        const t = this.ctx.currentTime;
        const s = Math.max(0.5, Math.min(1.8, scale));
        const dur = 0.78 + s * 0.42;

        // 1. Clean, deep bass boom (smooth 12ms attack — zero click, zero harshness)
        const sub = this.ctx.createOscillator();
        const sGain = this.ctx.createGain();
        sub.type = "sine";
        sub.frequency.setValueAtTime(92, t);
        sub.frequency.exponentialRampToValueAtTime(26, t + dur * 0.65);
        sGain.gain.setValueAtTime(0.0001, t);
        sGain.gain.linearRampToValueAtTime(Math.min(0.42, 0.28 * s), t + 0.012);
        sGain.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.72);
        sub.connect(sGain);
        sGain.connect(this.sfxGain);
        sub.start(t);
        sub.stop(t + dur * 0.76);

        // 2. Smooth warm low-pass pink noise rumble floating into open sky reverb
        const rumble = this.ctx.createBufferSource();
        rumble.buffer = this.pinkBuffer;
        const rFilter = this.ctx.createBiquadFilter();
        rFilter.type = "lowpass";
        rFilter.frequency.setValueAtTime(620, t);
        rFilter.frequency.exponentialRampToValueAtTime(72, t + dur);
        rFilter.Q.value = 0.6;
        const rGain = this.ctx.createGain();
        rGain.gain.setValueAtTime(0.0001, t);
        rGain.gain.linearRampToValueAtTime(Math.min(0.75, 0.52 * s), t + 0.025);
        rGain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        rumble.connect(rFilter);
        rFilter.connect(rGain);
        rGain.connect(this.sfxGain);
        rGain.connect(this.reverbSend);
        rumble.start(t);
        rumble.stop(t + dur + 0.08);
      } catch (e) {
        // Ignore audio issues
      }
    }

    playLockTone(locked) {
      if (!this.initialized || this.muted || !this.ctx) return;
      const now = performance.now();
      const interval = locked ? 120 : 260;
      if (now - this.lastLockBeep < interval) return;
      this.lastLockBeep = now;

      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = locked ? 1180 : 760;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(locked ? 0.06 : 0.038, t + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + (locked ? 0.085 : 0.07));
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.095);
    }

    playMissileWarning() {
      if (!this.initialized || this.muted || !this.ctx) return;
      const now = performance.now();
      if (now - this.lastWarnBeep < 320) return;
      this.lastWarnBeep = now;

      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "triangle"; // much softer & less harsh than square wave
      osc.frequency.setValueAtTime(980, t);
      osc.frequency.setValueAtTime(780, t + 0.07);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.075, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.18);
    }

    playThreatSpawn(isAce = false) {
      if (!this.initialized || this.muted || !this.ctx) return;
      const t = this.ctx.currentTime;
      const freqs = isAce ? [330, 392, 493.88] : [293.66, 392];
      freqs.forEach((f, idx) => {
        const osc = this.ctx.createOscillator();
        const filter = this.ctx.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.value = 900;
        const gain = this.ctx.createGain();
        osc.type = "sawtooth";
        osc.frequency.value = f;
        gain.gain.setValueAtTime(0.0001, t + idx * 0.11);
        gain.gain.linearRampToValueAtTime(0.06, t + idx * 0.11 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + idx * 0.11 + 0.34);
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.sfxGain);
        gain.connect(this.reverbSend);
        osc.start(t + idx * 0.11);
        osc.stop(t + idx * 0.11 + 0.36);
      });
    }

    playPickup() {
      if (!this.initialized || this.muted || !this.ctx) return;
      const t = this.ctx.currentTime;
      const notes = [440, 554.37, 659.25];
      notes.forEach((freq, i) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.0001, t + i * 0.065);
        gain.gain.linearRampToValueAtTime(0.075, t + i * 0.065 + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.065 + 0.3);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        gain.connect(this.reverbSend);
        osc.start(t + i * 0.065);
        osc.stop(t + i * 0.065 + 0.32);
      });
    }

    playWaveClear() {
      if (!this.initialized || this.muted || !this.ctx) return;
      const t = this.ctx.currentTime;
      const chord = [293.66, 369.99, 440, 587.33]; // Warm heroic D major horn swell
      chord.forEach((freq, i) => {
        const osc = this.ctx.createOscillator();
        const filter = this.ctx.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.value = 1100;
        const gain = this.ctx.createGain();
        osc.type = "triangle";
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.0001, t + i * 0.08);
        gain.gain.linearRampToValueAtTime(0.085, t + i * 0.08 + 0.06);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.08 + 0.9);
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.sfxGain);
        gain.connect(this.reverbSend);
        osc.start(t + i * 0.08);
        osc.stop(t + i * 0.08 + 0.95);
      });
    }

    playCapture() {
      if (!this.initialized || this.muted || !this.ctx) return;
      const t = this.ctx.currentTime;
      const notes = [329.63, 440, 554.37, 659.25];
      notes.forEach((freq, i) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = "triangle";
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.0001, t + i * 0.065);
        gain.gain.linearRampToValueAtTime(0.08, t + i * 0.065 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.065 + 0.48);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        gain.connect(this.reverbSend);
        osc.start(t + i * 0.065);
        osc.stop(t + i * 0.065 + 0.5);
      });
    }
  }

  global.SoundEngine = SoundEngine;
})(window);
