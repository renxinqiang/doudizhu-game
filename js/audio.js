/**
 * Procedural Web Audio API synthesizer for Chinese Dou Dizhu (斗地主).
 * Zero external audio assets; safe for <script defer> (including file://) and Node.js.
 */
(function (root) {
  'use strict';

  var STORAGE_KEY = 'ddz_muted';

  // C Major Pentatonic frequencies (warm Chinese guzheng / jade chime palette)
  var NOTES = {
    G3: 196.00,
    A3: 220.00,
    C4: 261.63,
    D4: 293.66,
    E4: 329.63,
    G4: 392.00,
    A4: 440.00,
    C5: 523.25,
    D5: 587.33,
    E5: 659.25,
    G5: 783.99,
    A5: 880.00,
    C6: 1046.50,
    E6: 1318.51,
    G6: 1567.98
  };

  var STRAIGHT_TYPES = {
    straight: true,
    double_straight: true,
    airplane: true,
    airplane_wings_single: true,
    airplane_wings_pair: true
  };

  var MULTI_CARD_TYPES = {
    pair: true,
    triple: true,
    triple_one: true,
    triple_two: true,
    four_two_single: true,
    four_two_pair: true
  };

  var ctx = null;
  var masterGain = null;
  var noiseBuffer = null;
  var muted = readStoredMute();
  var lastSelectTime = -1;
  var unlockBound = false;

  function readStoredMute() {
    try {
      if (typeof localStorage !== 'undefined' && localStorage) {
        return localStorage.getItem(STORAGE_KEY) === 'true';
      }
    } catch (e) {
      // Ignore storage errors (private mode, sandboxed file://, Node.js)
    }
    return false;
  }

  function writeStoredMute(value) {
    try {
      if (typeof localStorage !== 'undefined' && localStorage) {
        localStorage.setItem(STORAGE_KEY, value ? 'true' : 'false');
      }
    } catch (e) {
      // Ignore storage errors
    }
  }

  function getAudioContextCtor() {
    if (typeof window === 'undefined') {
      return null;
    }
    return window.AudioContext || window.webkitAudioContext || null;
  }

  function createNoiseBuffer(audioCtx) {
    var sampleRate = audioCtx.sampleRate || 44100;
    var length = Math.floor(sampleRate * 1.2);
    var buffer = audioCtx.createBuffer(1, length, sampleRate);
    var data = buffer.getChannelData(0);
    // Subtle pink-ish warmth blended with white noise for natural paper & felt texture
    var last = 0;
    for (var i = 0; i < length; i++) {
      var white = Math.random() * 2 - 1;
      last = (last + 0.35 * white) / 1.35;
      data[i] = white * 0.65 + last * 0.35;
    }
    return buffer;
  }

  function ensureContext() {
    try {
      if (!ctx) {
        var AudioCtx = getAudioContextCtor();
        if (!AudioCtx) {
          return null;
        }
        ctx = new AudioCtx();

        masterGain = ctx.createGain();
        masterGain.gain.value = muted ? 0 : 0.85;

        if (typeof ctx.createDynamicsCompressor === 'function') {
          var compressor = ctx.createDynamicsCompressor();
          compressor.threshold.value = -14;
          compressor.knee.value = 18;
          compressor.ratio.value = 4;
          compressor.attack.value = 0.004;
          compressor.release.value = 0.16;
          masterGain.connect(compressor);
          compressor.connect(ctx.destination);
        } else {
          masterGain.connect(ctx.destination);
        }

        noiseBuffer = createNoiseBuffer(ctx);
      }

      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        var res = ctx.resume();
        if (res && typeof res.catch === 'function') {
          res.catch(function () {});
        }
      }

      return ctx;
    } catch (e) {
      return null;
    }
  }

  function bindAutoUnlock() {
    if (unlockBound || typeof document === 'undefined' || !document.addEventListener) {
      return;
    }
    unlockBound = true;

    var onGesture = function () {
      init();
      if (ctx && ctx.state === 'running') {
        try {
          document.removeEventListener('pointerdown', onGesture, true);
          document.removeEventListener('keydown', onGesture, true);
          document.removeEventListener('touchstart', onGesture, true);
        } catch (e) {
          // Ignore listener cleanup errors
        }
      }
    };

    try {
      document.addEventListener('pointerdown', onGesture, { capture: true, passive: true });
      document.addEventListener('keydown', onGesture, { capture: true, passive: true });
      document.addEventListener('touchstart', onGesture, { capture: true, passive: true });
    } catch (e) {
      // Fallback for older browsers not supporting options object
      try {
        document.addEventListener('pointerdown', onGesture, true);
        document.addEventListener('keydown', onGesture, true);
      } catch (e2) {
        // Ignore
      }
    }
  }

  function readyContext() {
    if (muted) {
      return null;
    }
    return ensureContext();
  }

  // --- Synthesis building blocks ---

  function playNoiseBurst(audioCtx, opts) {
    if (!noiseBuffer) {
      noiseBuffer = createNoiseBuffer(audioCtx);
    }
    var start = opts.start;
    var duration = opts.duration;
    var gainPeak = opts.gain || 0.2;
    var attack = opts.attack || 0.003;

    var src = audioCtx.createBufferSource();
    src.buffer = noiseBuffer;

    var filter = audioCtx.createBiquadFilter();
    filter.type = opts.filterType || 'bandpass';
    filter.frequency.setValueAtTime(opts.freqStart || 1800, start);
    if (opts.freqEnd && opts.freqEnd !== opts.freqStart) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(20, opts.freqEnd), start + duration);
    }
    filter.Q.setValueAtTime(opts.q || 1.2, start);

    var gain = audioCtx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(gainPeak, start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(masterGain);

    var maxOffset = Math.max(0, noiseBuffer.duration - duration - 0.02);
    var offset = maxOffset > 0 ? Math.random() * maxOffset : 0;
    src.start(start, offset, duration + 0.02);
  }

  function playTone(audioCtx, opts) {
    var start = opts.start;
    var duration = opts.duration;
    var peak = opts.gain || 0.16;
    var attack = opts.attack || 0.006;

    var osc = audioCtx.createOscillator();
    osc.type = opts.type || 'sine';
    osc.frequency.setValueAtTime(opts.freqStart, start);
    if (opts.freqEnd && opts.freqEnd !== opts.freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.freqEnd), start + duration);
    }

    var gain = audioCtx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(peak, start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    if (opts.lowpass) {
      var lp = audioCtx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(opts.lowpass, start);
      osc.connect(lp);
      lp.connect(gain);
    } else {
      osc.connect(gain);
    }

    gain.connect(masterGain);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  // Plucked chime / guzheng-inspired harmonic note
  function playChimeNote(audioCtx, freq, start, duration, gainPeak) {
    playTone(audioCtx, {
      type: 'triangle',
      freqStart: freq,
      start: start,
      duration: duration,
      attack: 0.005,
      gain: gainPeak,
      lowpass: Math.min(4800, freq * 4.2)
    });
    // Gentle octave shimmer for clarity and warmth
    playTone(audioCtx, {
      type: 'sine',
      freqStart: freq * 2,
      start: start,
      duration: duration * 0.65,
      attack: 0.004,
      gain: gainPeak * 0.24
    });
  }

  function playCardSlapAt(audioCtx, start, intensity) {
    var scale = intensity || 1;
    // Crisp paper edge snap
    playNoiseBurst(audioCtx, {
      start: start,
      duration: 0.048,
      attack: 0.002,
      filterType: 'bandpass',
      freqStart: 2200,
      freqEnd: 950,
      q: 1.15,
      gain: 0.24 * scale
    });
    // Felt tabletop resonant thump
    playTone(audioCtx, {
      type: 'sine',
      freqStart: 185,
      freqEnd: 64,
      start: start,
      duration: 0.072,
      attack: 0.002,
      gain: 0.26 * scale
    });
    // Subtle wooden table body knock
    playTone(audioCtx, {
      type: 'triangle',
      freqStart: 320,
      freqEnd: 130,
      start: start,
      duration: 0.036,
      attack: 0.002,
      gain: 0.09 * scale,
      lowpass: 900
    });
  }

  // --- Public API ---

  function init() {
    var audioCtx = ensureContext();
    return Boolean(audioCtx);
  }

  function playDeal() {
    var audioCtx = readyContext();
    if (!audioCtx) {
      return;
    }
    try {
      var now = audioCtx.currentTime;
      var count = 6;
      for (var i = 0; i < count; i++) {
        var t = now + i * 0.034;
        var freq = 1900 + (i % 3) * 260 + Math.random() * 140;
        playNoiseBurst(audioCtx, {
          start: t,
          duration: 0.032,
          attack: 0.003,
          filterType: 'bandpass',
          freqStart: freq,
          freqEnd: freq * 0.68,
          q: 1.8,
          gain: 0.13 + (i === count - 1 ? 0.03 : 0)
        });
        playTone(audioCtx, {
          type: 'sine',
          freqStart: 240 + i * 14,
          freqEnd: 135,
          start: t,
          duration: 0.026,
          attack: 0.002,
          gain: 0.045
        });
      }
    } catch (e) {
      // Never throw during gameplay
    }
  }

  function playSelect() {
    var audioCtx = readyContext();
    if (!audioCtx) {
      return;
    }
    try {
      var now = audioCtx.currentTime;
      // Light throttle so drag-selecting across many cards sounds silky, not harsh
      if (now - lastSelectTime < 0.022) {
        return;
      }
      lastSelectTime = now;

      // Crisp light card edge tick
      playNoiseBurst(audioCtx, {
        start: now,
        duration: 0.016,
        attack: 0.001,
        filterType: 'highpass',
        freqStart: 2600,
        q: 0.9,
        gain: 0.11
      });
      playTone(audioCtx, {
        type: 'sine',
        freqStart: 880,
        freqEnd: 580,
        start: now,
        duration: 0.024,
        attack: 0.001,
        gain: 0.095
      });
    } catch (e) {
      // Never throw during gameplay
    }
  }

  function playBomb() {
    var audioCtx = readyContext();
    if (!audioCtx) {
      return;
    }
    try {
      var now = audioCtx.currentTime;

      // Punchy impact crack
      playNoiseBurst(audioCtx, {
        start: now,
        duration: 0.14,
        attack: 0.002,
        filterType: 'bandpass',
        freqStart: 900,
        freqEnd: 140,
        q: 0.85,
        gain: 0.42
      });

      // Deep sub-bass boom
      playTone(audioCtx, {
        type: 'sine',
        freqStart: 150,
        freqEnd: 34,
        start: now,
        duration: 0.52,
        attack: 0.004,
        gain: 0.55
      });

      // Warm distorted-free punch overtone (low-passed triangle)
      playTone(audioCtx, {
        type: 'triangle',
        freqStart: 220,
        freqEnd: 46,
        start: now,
        duration: 0.28,
        attack: 0.003,
        gain: 0.26,
        lowpass: 420
      });

      // Low-pass rumble tail
      playNoiseBurst(audioCtx, {
        start: now + 0.015,
        duration: 0.55,
        attack: 0.01,
        filterType: 'lowpass',
        freqStart: 420,
        freqEnd: 65,
        q: 0.7,
        gain: 0.34
      });

      // Dramatic war-drum / gong fifth accent
      playTone(audioCtx, {
        type: 'triangle',
        freqStart: 110,
        freqEnd: 98,
        start: now + 0.02,
        duration: 0.62,
        attack: 0.015,
        gain: 0.14,
        lowpass: 360
      });
    } catch (e) {
      // Never throw during gameplay
    }
  }

  function playRocket() {
    var audioCtx = readyContext();
    if (!audioCtx) {
      return;
    }
    try {
      var now = audioCtx.currentTime;

      // Rising whoosh noise
      playNoiseBurst(audioCtx, {
        start: now,
        duration: 0.27,
        attack: 0.025,
        filterType: 'bandpass',
        freqStart: 380,
        freqEnd: 3400,
        q: 1.9,
        gain: 0.25
      });

      // Rising launch whistle
      playTone(audioCtx, {
        type: 'sine',
        freqStart: 320,
        freqEnd: 1380,
        start: now,
        duration: 0.24,
        attack: 0.015,
        gain: 0.14
      });

      // Explosion impact at apex
      var burst = now + 0.22;
      playTone(audioCtx, {
        type: 'sine',
        freqStart: 165,
        freqEnd: 36,
        start: burst,
        duration: 0.54,
        attack: 0.003,
        gain: 0.5
      });
      playNoiseBurst(audioCtx, {
        start: burst,
        duration: 0.45,
        attack: 0.004,
        filterType: 'lowpass',
        freqStart: 1200,
        freqEnd: 120,
        q: 0.8,
        gain: 0.32
      });

      // Bright triumphant explosion chord (pentatonic shimmer)
      var chord = [NOTES.C5, NOTES.G5, NOTES.C6, NOTES.E6, NOTES.G6];
      for (var i = 0; i < chord.length; i++) {
        playChimeNote(
          audioCtx,
          chord[i],
          burst + i * 0.018,
          0.62 - i * 0.04,
          0.11 - i * 0.01
        );
      }
    } catch (e) {
      // Never throw during gameplay
    }
  }

  function playStraight() {
    var audioCtx = readyContext();
    if (!audioCtx) {
      return;
    }
    try {
      var now = audioCtx.currentTime;
      // Tactile card slap grounding the play
      playCardSlapAt(audioCtx, now, 0.85);

      // Ascending Chinese pentatonic arpeggio
      var run = [NOTES.C5, NOTES.D5, NOTES.E5, NOTES.G5, NOTES.A5, NOTES.C6];
      for (var i = 0; i < run.length; i++) {
        playChimeNote(
          audioCtx,
          run[i],
          now + 0.02 + i * 0.052,
          0.26 + (i === run.length - 1 ? 0.2 : 0),
          0.11 + i * 0.008
        );
      }
    } catch (e) {
      // Never throw during gameplay
    }
  }

  function playCard(comboType) {
    if (comboType === 'bomb') {
      playBomb();
      return;
    }
    if (comboType === 'rocket') {
      playRocket();
      return;
    }
    if (comboType && STRAIGHT_TYPES[comboType]) {
      playStraight();
      return;
    }

    var audioCtx = readyContext();
    if (!audioCtx) {
      return;
    }
    try {
      var now = audioCtx.currentTime;
      playCardSlapAt(audioCtx, now, 1.0);

      // Subtle second feathered slap for multi-card hands (pairs, triples, four-with-two)
      if (comboType && MULTI_CARD_TYPES[comboType]) {
        playCardSlapAt(audioCtx, now + 0.032, 0.58);
      }
    } catch (e) {
      // Never throw during gameplay
    }
  }

  function playPass() {
    var audioCtx = readyContext();
    if (!audioCtx) {
      return;
    }
    try {
      var now = audioCtx.currentTime;
      // Soft low walnut table double-knock
      playTone(audioCtx, {
        type: 'sine',
        freqStart: 215,
        freqEnd: 125,
        start: now,
        duration: 0.07,
        attack: 0.002,
        gain: 0.2
      });
      playNoiseBurst(audioCtx, {
        start: now,
        duration: 0.025,
        attack: 0.001,
        filterType: 'bandpass',
        freqStart: 620,
        freqEnd: 320,
        q: 2.2,
        gain: 0.09
      });

      // Soft muted follow-up tap
      playTone(audioCtx, {
        type: 'triangle',
        freqStart: 175,
        freqEnd: 105,
        start: now + 0.075,
        duration: 0.08,
        attack: 0.003,
        gain: 0.14,
        lowpass: 480
      });
    } catch (e) {
      // Never throw during gameplay
    }
  }

  function playBid(bid) {
    var audioCtx = readyContext();
    if (!audioCtx) {
      return;
    }
    try {
      var now = audioCtx.currentTime;
      var level = Number(bid) || 0;

      if (level <= 0) {
        // 0 = 不叫: soft muted neutral-descending tone
        playTone(audioCtx, {
          type: 'sine',
          freqStart: NOTES.D4,
          freqEnd: NOTES.C4,
          start: now,
          duration: 0.14,
          attack: 0.008,
          gain: 0.11,
          lowpass: 720
        });
        return;
      }

      var sequence;
      if (level === 1) {
        sequence = [NOTES.C5, NOTES.E5];
      } else if (level === 2) {
        sequence = [NOTES.C5, NOTES.E5, NOTES.G5];
      } else {
        // 3分 (叫地主): brightest ascending pentatonic chime
        sequence = [NOTES.C5, NOTES.E5, NOTES.G5, NOTES.C6];
      }

      for (var i = 0; i < sequence.length; i++) {
        var isLast = i === sequence.length - 1;
        playChimeNote(
          audioCtx,
          sequence[i],
          now + i * 0.072,
          isLast ? 0.36 : 0.22,
          isLast ? 0.15 : 0.11
        );
      }
    } catch (e) {
      // Never throw during gameplay
    }
  }

  function playWin() {
    var audioCtx = readyContext();
    if (!audioCtx) {
      return;
    }
    try {
      var now = audioCtx.currentTime;

      // Upbeat celebratory Chinese pentatonic fanfare
      var melody = [
        { note: NOTES.C5, time: 0.00, dur: 0.18, gain: 0.14 },
        { note: NOTES.D5, time: 0.09, dur: 0.18, gain: 0.14 },
        { note: NOTES.E5, time: 0.18, dur: 0.20, gain: 0.15 },
        { note: NOTES.G5, time: 0.28, dur: 0.24, gain: 0.16 },
        { note: NOTES.E5, time: 0.42, dur: 0.16, gain: 0.13 },
        { note: NOTES.G5, time: 0.52, dur: 0.22, gain: 0.15 },
        { note: NOTES.C6, time: 0.64, dur: 0.68, gain: 0.19 }
      ];

      for (var i = 0; i < melody.length; i++) {
        var m = melody[i];
        playChimeNote(audioCtx, m.note, now + m.time, m.dur, m.gain);
      }

      // Warm supporting celebratory chord on finale
      var chordStart = now + 0.64;
      var chordNotes = [NOTES.C4, NOTES.G4, NOTES.E5, NOTES.G5];
      for (var j = 0; j < chordNotes.length; j++) {
        playTone(audioCtx, {
          type: 'sine',
          freqStart: chordNotes[j],
          start: chordStart,
          duration: 0.72,
          attack: 0.02,
          gain: 0.07
        });
      }
    } catch (e) {
      // Never throw during gameplay
    }
  }

  function playLose() {
    var audioCtx = readyContext();
    if (!audioCtx) {
      return;
    }
    try {
      var now = audioCtx.currentTime;

      // Gentle descending pentatonic resolving cadence
      var cadence = [
        { note: NOTES.E4, time: 0.00, dur: 0.28, gain: 0.13 },
        { note: NOTES.D4, time: 0.18, dur: 0.28, gain: 0.12 },
        { note: NOTES.C4, time: 0.36, dur: 0.32, gain: 0.12 },
        { note: NOTES.A3, time: 0.56, dur: 0.36, gain: 0.11 },
        { note: NOTES.G3, time: 0.76, dur: 0.56, gain: 0.13 }
      ];

      for (var i = 0; i < cadence.length; i++) {
        var step = cadence[i];
        playTone(audioCtx, {
          type: 'triangle',
          freqStart: step.note,
          start: now + step.time,
          duration: step.dur,
          attack: 0.014,
          gain: step.gain,
          lowpass: 900
        });
        playTone(audioCtx, {
          type: 'sine',
          freqStart: step.note * 0.5,
          start: now + step.time,
          duration: step.dur * 0.9,
          attack: 0.02,
          gain: step.gain * 0.35
        });
      }
    } catch (e) {
      // Never throw during gameplay
    }
  }

  function toggleMute() {
    muted = !muted;
    writeStoredMute(muted);
    try {
      if (ctx && masterGain) {
        var now = ctx.currentTime;
        if (typeof masterGain.gain.cancelScheduledValues === 'function') {
          masterGain.gain.cancelScheduledValues(now);
        }
        if (typeof masterGain.gain.setTargetAtTime === 'function') {
          masterGain.gain.setTargetAtTime(muted ? 0 : 0.85, now, 0.015);
        } else {
          masterGain.gain.value = muted ? 0 : 0.85;
        }
      }
      if (!muted) {
        ensureContext();
      }
    } catch (e) {
      // Ignore Web Audio state errors
    }
    return muted;
  }

  function isMuted() {
    return muted;
  }

  bindAutoUnlock();

  var AudioEngine = {
    init: init,
    playDeal: playDeal,
    playSelect: playSelect,
    playCard: playCard,
    playPass: playPass,
    playBid: playBid,
    playBomb: playBomb,
    playRocket: playRocket,
    playStraight: playStraight,
    playWin: playWin,
    playLose: playLose,
    toggleMute: toggleMute,
    isMuted: isMuted
  };

  if (typeof window !== 'undefined') {
    window.DDZ = window.DDZ || {};
    window.DDZ.Audio = AudioEngine;
  } else if (root && typeof root === 'object') {
    root.DDZ = root.DDZ || {};
    root.DDZ.Audio = AudioEngine;
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = AudioEngine;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
