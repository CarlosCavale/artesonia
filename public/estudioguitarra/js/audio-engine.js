/**
 * EstudioGuitarraAudio — Motor de síntesis Web Audio API.
 * Variantes: percusión (acústica/electrónica/latina), teclado (órgano/piano/strings), guitarra (clean/rock/jazz).
 * Compases: 4/4, 3/4, 6/8. Modo sesión con progresión de acordes personalizable.
 */
(function (global) {
  'use strict';

  function mtof(midi) { return 440 * Math.pow(2, (midi - 69) / 12); }

  class EstudioGuitarraAudio {
    constructor() {
      this.ctx = null;
      this.masterGain = null;
      this.drumGain   = null;
      this.keyboardGain = null;
      this.guitarGain = null;
      this.clickGain  = null;
      this._noiseBuffer = null;
      this._activeSources = new Set();   // rastrea TODOS los nodos activos para stopAll()

      this.isPlaying = false;
      this.bpm    = 88;
      this.timeSig = '4/4';              // '4/4' | '3/4' | '6/8'
      this.mode   = 'backing';           // 'backing'|'scale'|'chords'|'light'|'metro'|'session'
      this._onBeat = null;
      this._timerId = null;
      this._lookahead = 0.14;
      this._scheduleInterval = 25;
      this._nextBarTime = 0;
      this._barIndex    = 0;

      this.metronomeEnabled = false;

      // Variantes de instrumentos
      this.drumVariant     = 'acoustic';  // acoustic | electronic | latin
      this.keyboardVariant = 'piano';       // organ | piano | strings
      this.guitarVariant   = 'clean';     // clean | rock | jazz

      // Mutes (true = silenciado)
      this.drumMuted     = false;
      this.keyboardMuted = false;
      this.guitarMuted   = false;

      // Sesión de acompañamiento
      this._sessionChords = [];           // Array de arrays MIDI [[60,64,67], ...]
      /** 'oye' = patrón latino estable tipo cha-cha (repertorio clase 1) */
      this.backingStyle = null;
    }

    /* ─── CONTEXTO ─────────────────────────────── */
    _ensureContext() {
      if (this.ctx) return;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) { console.error('[EGA] Web Audio API no disponible'); return; }
      this.ctx = new AC();

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.72;
      this.masterGain.connect(this.ctx.destination);

      this.drumGain = this.ctx.createGain();
      this.drumGain.gain.value = 1.0;
      this.drumGain.connect(this.masterGain);

      this.keyboardGain = this.ctx.createGain();
      this.keyboardGain.gain.value = 1.0;
      this.keyboardGain.connect(this.masterGain);

      this.guitarGain = this.ctx.createGain();
      this.guitarGain.gain.value = 1.0;
      this.guitarGain.connect(this.masterGain);

      this.clickGain = this.ctx.createGain();
      this.clickGain.gain.value = 0.65;
      this.clickGain.connect(this.masterGain);

      const len  = this.ctx.sampleRate * 2;
      const buf  = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this._noiseBuffer = buf;
    }

    resume() {
      this._ensureContext();
      return this.ctx.resume();
    }

    setVolume(v)  { if (this.masterGain)   this.masterGain.gain.value   = Math.max(0, Math.min(1, v)); }
    setBpm(bpm)   { this.bpm = Math.max(1, Math.min(300, bpm)); }
    setDrumVolume(v)     { if (this.drumGain)     this.drumGain.gain.value     = Math.max(0, Math.min(1, v)); }
    setKeyboardVolume(v) { if (this.keyboardGain) this.keyboardGain.gain.value = Math.max(0, Math.min(1, v)); }
    setGuitarVolume(v)   { if (this.guitarGain)   this.guitarGain.gain.value   = Math.max(0, Math.min(1, v)); }
    setMetronomeEnabled(on) { this.metronomeEnabled = !!on; }
    setDrumVariant(v)     { this.drumVariant     = v; }
    setKeyboardVariant(v) { this.keyboardVariant = v; }
    setGuitarVariant(v)   { this.guitarVariant   = v; }
    setDrumMuted(m)     { this.drumMuted     = m; }
    setKeyboardMuted(m) { this.keyboardMuted = m; }
    setGuitarMuted(m)   { this.guitarMuted   = m; }
    setSessionChords(chords) { this._sessionChords = chords || []; }

    /* ─── TRACKING DE FUENTES ───────────────────── */
    _track(src) {
      this._activeSources.add(src);
      src.onended = () => this._activeSources.delete(src);
      return src;
    }

    /* ─── SCHEDULER ─────────────────────────────── */
    _getBarDur() {
      const q = 60 / this.bpm;
      if (this.timeSig === '3/4') return 3 * q;
      if (this.timeSig === '6/8') return 3 * q;
      return 4 * q;
    }

    _scheduler() {
      if (!this.isPlaying || !this.ctx) return;
      const now = this.ctx.currentTime;
      while (this._nextBarTime < now + this._lookahead) {
        this._scheduleBar(this._nextBarTime);
        this._nextBarTime += this._getBarDur();
        this._barIndex++;
      }
    }

    _scheduleBar(barStart) {
      const q = 60 / this.bpm;
      const mode = this.mode;
      let beatDur, barDur, numBeats, eighthDur, numEighths;

      if (this.timeSig === '3/4') {
        beatDur = q; barDur = 3*q; numBeats = 3; eighthDur = q/2; numEighths = 6;
      } else if (this.timeSig === '6/8') {
        eighthDur = q/2; barDur = 3*q; numEighths = 6; beatDur = q*1.5; numBeats = 2;
      } else {
        beatDur = q; barDur = 4*q; numBeats = 4; eighthDur = q/2; numEighths = 8;
      }

      // Metrónomo / beat callback
      for (let b = 0; b < numBeats; b++) {
        const bt = barStart + b * beatDur;
        if (mode === 'metro') {
          this._playMetroBeat(bt, b === 0);
        } else {
          this._playMetronomeClick(bt, b === 0);
        }
        if (this._onBeat) {
          try { this._onBeat({ beat: b, time: bt, bar: this._barIndex }); } catch(e) {}
        }
      }
      if (mode === 'metro') return;

      // Percusión
      if (!this.drumMuted) {
        this._scheduleDrums(barStart, beatDur, eighthDur, numEighths);
      }

      // Acorde del compás
      const chord = this._chordForBar(this._barIndex);

      // Teclado
      if (!this.keyboardMuted) {
        if (this.backingStyle === 'oye' && mode === 'light') {
          this._playKeyboardOyeChaCha(barStart, eighthDur, this._barIndex, chord);
        } else {
          const vel = (mode === 'chords' || mode === 'session') ? 0.9 : 0.75;
          this._playKeyboard(barStart, barDur * 0.97, chord, mode === 'light' ? 0.45 : vel);
        }
      }
      if (mode === 'light') return;

      // Guitarra — melodía en backing/scale
      if (!this.guitarMuted && (mode === 'backing' || mode === 'scale')) {
        const notes = this._pentatonicPattern(this._barIndex);
        notes.forEach((midi, i) => {
          const t = barStart + i * eighthDur;
          const vel = 0.35 + (i % 4 === 0 ? 0.2 : 0);
          if (mode === 'scale' && i % 2 === 1) return;
          this._playGuitar(t, q * 0.42, midi, vel);
        });
      }

      // Guitarra — rasgueo en modo acordes o sesión
      if (!this.guitarMuted && (mode === 'chords' || mode === 'session')) {
        for (let b = 0; b < numBeats; b++) {
          const t = barStart + b * beatDur;
          chord.forEach((m, j) => {
            this._playGuitar(t + j * 0.045, beatDur * 0.55, m, 0.38);
          });
        }
      }
    }

    _chordForBar(barIdx) {
      if (this._sessionChords && this._sessionChords.length > 0) {
        return this._sessionChords[barIdx % this._sessionChords.length];
      }
      const pool = [[60,64,67],[65,69,72],[67,71,74],[60,64,67]];
      return pool[barIdx % 4];
    }

    _pentatonicPattern(barIdx) {
      const pent = [60, 63, 65, 67, 70, 72];
      const off  = barIdx % pent.length;
      const seq  = [];
      for (let i = 0; i < 8; i++) seq.push(pent[(off + i) % pent.length]);
      return seq;
    }

    /* ─── DRUMS ─────────────────────────────────── */
    _scheduleDrums(barStart, beatDur, eighthDur, numEighths) {
      const sig = this.timeSig;
      switch (this.drumVariant) {
        case 'electronic': this._drumsElectronic(barStart, beatDur, eighthDur, numEighths, sig); break;
        case 'latin':      this._drumsLatin(barStart, beatDur, eighthDur, numEighths, sig);      break;
        default:           this._drumsAcoustic(barStart, beatDur, eighthDur, numEighths, sig);
      }
    }

    _drumsAcoustic(barStart, beatDur, eighthDur, numEighths, sig) {
      if (sig === '3/4') {
        this._kick(barStart);
        this._snare(barStart + beatDur); this._snare(barStart + 2*beatDur);
        for (let h = 0; h < 6; h++) this._hihat(barStart + h*eighthDur, h === 0);
      } else if (sig === '6/8') {
        this._kick(barStart); this._kick(barStart + 3*eighthDur);
        this._snare(barStart + 2*eighthDur); this._snare(barStart + 5*eighthDur);
        for (let h = 0; h < 6; h++) this._hihat(barStart + h*eighthDur, h % 3 === 0);
      } else {
        this._kick(barStart); this._kick(barStart + 2*beatDur);
        this._snare(barStart + beatDur); this._snare(barStart + 3*beatDur);
        for (let h = 0; h < 8; h++) this._hihat(barStart + h*eighthDur, h % 4 === 0);
      }
    }

    _drumsElectronic(barStart, beatDur, eighthDur, numEighths, sig) {
      if (sig === '3/4') {
        this._kick808(barStart);
        this._clap808(barStart + beatDur); this._clap808(barStart + 2*beatDur);
        for (let h = 0; h < 6; h++) this._hihat808(barStart + h*eighthDur, h === 0);
      } else if (sig === '6/8') {
        this._kick808(barStart); this._kick808(barStart + 3*eighthDur);
        this._clap808(barStart + 2*eighthDur); this._clap808(barStart + 5*eighthDur);
        for (let h = 0; h < 6; h++) this._hihat808(barStart + h*eighthDur, h % 3 === 0);
      } else {
        this._kick808(barStart); this._kick808(barStart + 2*beatDur);
        this._clap808(barStart + beatDur); this._clap808(barStart + 3*beatDur);
        for (let h = 0; h < 8; h++) this._hihat808(barStart + h*eighthDur, h % 2 === 0);
        // Extra hihat open en contratiem pos 3 y 7
        this._hihatOpen808(barStart + 3*eighthDur); this._hihatOpen808(barStart + 7*eighthDur);
      }
    }

    _drumsLatin(barStart, beatDur, eighthDur, numEighths, sig) {
      // Clave patrón + congas
      const e = eighthDur;
      if (sig === '3/4') {
        this._clave(barStart); this._clave(barStart + e*2); this._clave(barStart + e*4);
        this._conga(barStart, false); this._conga(barStart + e, true); this._conga(barStart + e*3, false);
      } else if (sig === '6/8') {
        // Patrón de guajira 6/8
        this._clave(barStart); this._clave(barStart + e*2); this._clave(barStart + e*3); this._clave(barStart + e*5);
        [0,1,2,3,4,5].forEach((h,i) => this._conga(barStart + h*e, i===0||i===3));
      } else {
        if (this.backingStyle === 'oye') {
          this._drumsLatinOye(barStart, beatDur, e);
        } else {
          // Son clave 3-2: 1 y2 3 4 y + 1 2 y (simplificado)
          [0, e * 1.5, e * 2.5, e * 4, e * 5.5].forEach(off => this._clave(barStart + off));
          // Congas graves en 1 y 3
          this._conga(barStart, false); this._conga(barStart + 2 * beatDur, false);
          // Congas agudas en 2 y 4 (on and off)
          this._conga(barStart + beatDur, true); this._conga(barStart + beatDur + e, true);
          this._conga(barStart + 3 * beatDur, true); this._conga(barStart + 3 * beatDur + e, true);
        }
      }
    }

    /**
     * Cha-chá «Oye cómo va»: cencerro (campana boca/cerca), tumbao en congas, güiro largo-corto-corto + acento en 4,
     * timbales en cáscara en contratiempos, bombo suave en 1 y 3.
     */
    _drumsLatinOye(barStart, beatDur, e) {
      const t = i => barStart + i * e;

      this._kick(barStart);
      this._kick(barStart + 2 * beatDur);

      // Cencerro cha-chá: B (boca) en tiempos fuertes — b (parte estrecha) en el cierre "cha-cha"
      [0, 2, 4, 5].forEach(i => this._cencerroBoca(t(i)));
      this._cencerroCerca(t(6));
      this._cencerroCerca(t(7));

      // Congas — tumbao adaptado: 1 talón+slap, 2 slap seco, 3 punta/talón, 4 dos abiertos (cha-cha-chá)
      this._conga(t(0), false);
      this._congaSlap(t(0) + e * 0.12);
      this._congaSlap(t(2));
      this._conga(t(4), true);
      this._conga(t(5), false);
      this._conga(t(6), true);
      this._conga(t(7), true);

      // Güiro: largo al inicio, cortos, acento largo en tiempo 4
      this._guiroLargo(barStart, e * 1.85);
      this._guiroCorto(t(2));
      this._guiroCorto(t(3));
      this._guiroLargo(t(6), e * 1.15, true);

      // Timbales — cáscara en contratiempos (& de cada tiempo)
      [1, 3, 5, 7].forEach(i => this._timbaleCascara(t(i)));
    }

    /**
     * Primer compás: Am7 en corcheas 1,3,6 · última corchea D9 (anticipo al siguiente compás).
     * Segundo compás: silencio negra + silencio corchea, luego D9 en corcheas 4 y 6, cierre en silencio negra.
     */
    _playKeyboardOyeChaCha(barStart, eighthDur, barIdx, chord) {
      const hitDur = eighthDur * 0.4;
      const vel = 0.52;
      const ch = this._sessionChords && this._sessionChords.length >= 2
        ? this._sessionChords
        : [chord, chord];
      const am7 = ch[0];
      const d9 = ch[1];

      if ((barIdx % 2) === 0) {
        [0, 2, 5].forEach(i => {
          this._playKeyboard(barStart + i * eighthDur, hitDur, am7, vel);
        });
        this._playKeyboard(barStart + 7 * eighthDur, hitDur, d9, vel);
      } else {
        [3, 5].forEach(i => {
          this._playKeyboard(barStart + i * eighthDur, hitDur, d9, vel);
        });
      }
    }

    _kick(t) {
      const c = this.ctx, osc = c.createOscillator(), g = c.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(180, t);
      osc.frequency.exponentialRampToValueAtTime(48, t + 0.06);
      g.gain.setValueAtTime(0.001, t);
      g.gain.exponentialRampToValueAtTime(0.95, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(g); g.connect(this.drumGain);
      this._track(osc); osc.start(t); osc.stop(t + 0.3);
    }

    _snare(t) {
      const c = this.ctx;
      const noise = c.createBufferSource(); noise.buffer = this._noiseBuffer;
      const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1200;
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2800; bp.Q.value = 0.7;
      const g = c.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.exponentialRampToValueAtTime(0.55, t + 0.003);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      noise.connect(hp); hp.connect(bp); bp.connect(g); g.connect(this.drumGain);
      this._track(noise); noise.start(t); noise.stop(t + 0.2);
      const tone = c.createOscillator(), tg = c.createGain();
      tone.type = 'triangle'; tone.frequency.setValueAtTime(220, t);
      tone.frequency.exponentialRampToValueAtTime(160, t + 0.05);
      tg.gain.setValueAtTime(0.001, t); tg.gain.exponentialRampToValueAtTime(0.22, t + 0.002);
      tg.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
      tone.connect(tg); tg.connect(this.drumGain);
      this._track(tone); tone.start(t); tone.stop(t + 0.12);
    }

    _hihat(t, accent) {
      const c = this.ctx;
      const noise = c.createBufferSource(); noise.buffer = this._noiseBuffer;
      const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 7000;
      const g = c.createGain(); const peak = accent ? 0.14 : 0.09;
      g.gain.setValueAtTime(0.001, t); g.gain.exponentialRampToValueAtTime(peak, t + 0.002);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
      noise.connect(hp); hp.connect(g); g.connect(this.drumGain);
      this._track(noise); noise.start(t); noise.stop(t + 0.08);
    }

    _kick808(t) {
      const c = this.ctx, osc = c.createOscillator(), g = c.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(240, t);
      osc.frequency.exponentialRampToValueAtTime(28, t + 0.5);
      g.gain.setValueAtTime(0.001, t);
      g.gain.exponentialRampToValueAtTime(1.1, t + 0.003);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
      osc.connect(g); g.connect(this.drumGain);
      this._track(osc); osc.start(t); osc.stop(t + 0.58);
    }

    _clap808(t) {
      const c = this.ctx;
      // Doble noise burst para efecto de aplauso
      [0, 0.012].forEach(offset => {
        const noise = c.createBufferSource(); noise.buffer = this._noiseBuffer;
        const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1800; bp.Q.value = 1.5;
        const g = c.createGain();
        g.gain.setValueAtTime(0.001, t + offset);
        g.gain.exponentialRampToValueAtTime(0.7, t + offset + 0.001);
        g.gain.exponentialRampToValueAtTime(0.001, t + offset + 0.07);
        noise.connect(bp); bp.connect(g); g.connect(this.drumGain);
        this._track(noise); noise.start(t + offset); noise.stop(t + offset + 0.08);
      });
    }

    _hihat808(t, accent) {
      const c = this.ctx;
      const noise = c.createBufferSource(); noise.buffer = this._noiseBuffer;
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 9500; bp.Q.value = 0.6;
      const g = c.createGain(); const peak = accent ? 0.18 : 0.1;
      g.gain.setValueAtTime(0.001, t); g.gain.exponentialRampToValueAtTime(peak, t + 0.001);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.035);
      noise.connect(bp); bp.connect(g); g.connect(this.drumGain);
      this._track(noise); noise.start(t); noise.stop(t + 0.04);
    }

    _hihatOpen808(t) {
      const c = this.ctx;
      const noise = c.createBufferSource(); noise.buffer = this._noiseBuffer;
      const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 8000;
      const g = c.createGain();
      g.gain.setValueAtTime(0.001, t); g.gain.exponentialRampToValueAtTime(0.12, t + 0.002);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      noise.connect(hp); hp.connect(g); g.connect(this.drumGain);
      this._track(noise); noise.start(t); noise.stop(t + 0.2);
    }

    _conga(t, high) {
      const c = this.ctx, osc = c.createOscillator(), g = c.createGain();
      const bp = c.createBiquadFilter(); bp.type = 'bandpass';
      bp.frequency.value = high ? 430 : 220; bp.Q.value = 7;
      osc.type = 'sine'; osc.frequency.value = high ? 430 : 220;
      osc.frequency.exponentialRampToValueAtTime(high ? 370 : 180, t + 0.06);
      g.gain.setValueAtTime(0.001, t); g.gain.exponentialRampToValueAtTime(0.55, t + 0.003);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(bp); bp.connect(g); g.connect(this.drumGain);
      this._track(osc); osc.start(t); osc.stop(t + 0.25);
    }

    _clave(t) {
      const c = this.ctx, osc = c.createOscillator(), g = c.createGain();
      osc.type = 'sine'; osc.frequency.value = 2450;
      g.gain.setValueAtTime(0.001, t); g.gain.exponentialRampToValueAtTime(0.42, t + 0.001);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
      osc.connect(g); g.connect(this.drumGain);
      this._track(osc); osc.start(t); osc.stop(t + 0.06);
    }

    /** Campana cha-chá — boca (grave). */
    _cencerroBoca(t) {
      const c = this.ctx, osc = c.createOscillator(), g = c.createGain();
      osc.type = 'sine'; osc.frequency.value = 920;
      g.gain.setValueAtTime(0.001, t); g.gain.exponentialRampToValueAtTime(0.48, t + 0.002);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(g); g.connect(this.drumGain);
      this._track(osc); osc.start(t); osc.stop(t + 0.16);
    }

    /** Campana cha-chá — parte estrecha (agudo). */
    _cencerroCerca(t) {
      const c = this.ctx, osc = c.createOscillator(), g = c.createGain();
      osc.type = 'sine'; osc.frequency.value = 3100;
      g.gain.setValueAtTime(0.001, t); g.gain.exponentialRampToValueAtTime(0.38, t + 0.001);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
      osc.connect(g); g.connect(this.drumGain);
      this._track(osc); osc.start(t); osc.stop(t + 0.05);
    }

    /** Conga — slap / galleta (más corto y brillante que el tono abierto). */
    _congaSlap(t) {
      const c = this.ctx;
      const noise = c.createBufferSource(); noise.buffer = this._noiseBuffer;
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 680; bp.Q.value = 5;
      const g = c.createGain();
      g.gain.setValueAtTime(0.001, t); g.gain.exponentialRampToValueAtTime(0.42, t + 0.001);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
      noise.connect(bp); bp.connect(g); g.connect(this.drumGain);
      this._track(noise); noise.start(t); noise.stop(t + 0.09);
    }

    /**
     * Güiro — ruido blanco en banda ancha (HP+LP). El bandpass estrecho anterior dejaba casi sin señal.
     * Dos rutas paralelas (graves/agudos) suman a un bus con una sola envolvente tipo raspado.
     */
    _guiroLargo(t, duration, accent) {
      const c = this.ctx;
      const peak = accent ? 0.36 : 0.28;
      const bus = c.createGain();
      bus.connect(this.drumGain);
      bus.gain.setValueAtTime(0.001, t);
      bus.gain.linearRampToValueAtTime(peak, t + Math.min(0.055, duration * 0.11));
      bus.gain.setValueAtTime(peak * 0.9, t + duration * 0.42);
      bus.gain.exponentialRampToValueAtTime(0.001, t + duration);

      const addPath = (hpHz, lpHz, w) => {
        const noise = c.createBufferSource(); noise.buffer = this._noiseBuffer;
        const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = hpHz; hp.Q.value = 0.707;
        const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = lpHz; lp.Q.value = 0.707;
        lp.frequency.setValueAtTime(lpHz, t);
        lp.frequency.exponentialRampToValueAtTime(Math.max(3800, lpHz * 0.52), t + duration * 0.88);
        const g = c.createGain(); g.gain.value = w;
        noise.connect(hp); hp.connect(lp); lp.connect(g); g.connect(bus);
        this._track(noise);
        noise.start(t); noise.stop(t + duration + 0.03);
      };
      addPath(700, 15000, 0.52);
      addPath(1800, 10000, 0.48);
    }

    /** Güiro — golpe corto (banda ancha, más nivel que antes). */
    _guiroCorto(t) {
      const c = this.ctx;
      const noise = c.createBufferSource(); noise.buffer = this._noiseBuffer;
      const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1400; hp.Q.value = 0.707;
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 11000; lp.Q.value = 0.707;
      const g = c.createGain();
      g.gain.setValueAtTime(0.001, t); g.gain.exponentialRampToValueAtTime(0.18, t + 0.002);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
      noise.connect(hp); hp.connect(lp); lp.connect(g); g.connect(this.drumGain);
      this._track(noise); noise.start(t); noise.stop(t + 0.09);
    }

    /** Timbales — golpe en cáscara (costado). */
    _timbaleCascara(t) {
      const c = this.ctx;
      const noise = c.createBufferSource(); noise.buffer = this._noiseBuffer;
      const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 3500;
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 6200; bp.Q.value = 0.9;
      const g = c.createGain();
      g.gain.setValueAtTime(0.001, t); g.gain.exponentialRampToValueAtTime(0.065, t + 0.001);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.035);
      noise.connect(hp); hp.connect(bp); bp.connect(g); g.connect(this.drumGain);
      this._track(noise); noise.start(t); noise.stop(t + 0.045);
    }

    /* ─── TECLADO ───────────────────────────────── */
    _playKeyboard(t, duration, midiNotes, vel) {
      switch (this.keyboardVariant) {
        case 'piano':   this._piano(t, duration, midiNotes, vel);   break;
        case 'strings': this._strings(t, duration, midiNotes, vel); break;
        default:        this._organ(t, duration, midiNotes, vel);
      }
    }

    _organ(t, duration, midiNotes, vel) {
      const c = this.ctx, v = vel * 0.30;
      midiNotes.forEach((midi, i) => {
        const f = mtof(midi), det = i * 3;
        for (let k = 0; k < 2; k++) {
          const osc = c.createOscillator(), lp = c.createBiquadFilter(), g = c.createGain();
          osc.type = 'sawtooth'; osc.frequency.value = f;
          osc.detune.value = det + (k === 0 ? -6 : 6);
          lp.type = 'lowpass'; lp.frequency.setValueAtTime(3200, t); lp.Q.value = 0.5;
          g.gain.setValueAtTime(0.001, t);
          g.gain.linearRampToValueAtTime(v, t + 0.04);
          g.gain.setValueAtTime(v * 0.85, t + duration * 0.85);
          g.gain.exponentialRampToValueAtTime(0.001, t + duration);
          osc.connect(lp); lp.connect(g); g.connect(this.keyboardGain);
          this._track(osc); osc.start(t); osc.stop(t + duration + 0.02);
        }
      });
    }

    _piano(t, duration, midiNotes, vel) {
      const c = this.ctx, dur = Math.min(duration, 1.6);
      midiNotes.forEach(midi => {
        const f = mtof(midi);
        // Armónicos de piano: fundamental + 2nd + 3rd + 4th
        const harmonics  = [1, 2, 3, 4, 6];
        const harmVols   = [1.0, 0.45, 0.22, 0.12, 0.06];
        harmonics.forEach((h, idx) => {
          const osc = c.createOscillator(), g = c.createGain();
          osc.type = 'sine'; osc.frequency.value = f * h;
          const peak = vel * 0.22 * harmVols[idx];
          g.gain.setValueAtTime(0.001, t);
          g.gain.linearRampToValueAtTime(peak, t + 0.007);
          g.gain.exponentialRampToValueAtTime(0.001, t + dur);
          osc.connect(g); g.connect(this.keyboardGain);
          this._track(osc); osc.start(t); osc.stop(t + dur + 0.01);
        });
      });
    }

    _strings(t, duration, midiNotes, vel) {
      const c = this.ctx, v = vel * 0.18;
      midiNotes.forEach((midi, i) => {
        const f = mtof(midi);
        for (let k = 0; k < 3; k++) {
          const osc = c.createOscillator(), lp = c.createBiquadFilter(), g = c.createGain();
          osc.type = 'sawtooth'; osc.frequency.value = f;
          osc.detune.value = (k - 1) * 9;
          lp.type = 'lowpass'; lp.frequency.value = 2200; lp.Q.value = 0.3;
          // Strings: ataque lento y sostenido
          g.gain.setValueAtTime(0.001, t);
          g.gain.linearRampToValueAtTime(v / 3, t + 0.35); // slow attack
          g.gain.setValueAtTime(v / 3, t + Math.max(duration - 0.4, 0.4));
          g.gain.exponentialRampToValueAtTime(0.001, t + duration);
          osc.connect(lp); lp.connect(g); g.connect(this.keyboardGain);
          this._track(osc); osc.start(t); osc.stop(t + duration + 0.05);
        }
      });
    }

    /* ─── GUITARRA ──────────────────────────────── */
    _playGuitar(t, duration, midi, vel) {
      switch (this.guitarVariant) {
        case 'rock': this._guitarRock(t, duration, midi, vel); break;
        case 'jazz': this._guitarJazz(t, duration, midi, vel); break;
        default:     this._guitarClean(t, duration, midi, vel);
      }
    }

    _guitarClean(t, duration, midi, vel) {
      const c = this.ctx, f = mtof(midi);
      const carrier = c.createOscillator(), mod = c.createOscillator();
      const modGain = c.createGain(), filt = c.createBiquadFilter(), g = c.createGain();
      carrier.type = 'square'; carrier.frequency.value = f;
      mod.type = 'sine'; mod.frequency.value = f * 0.5;
      modGain.gain.value = f * 0.35;
      mod.connect(modGain); modGain.connect(carrier.frequency);
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(4200, t);
      filt.frequency.exponentialRampToValueAtTime(900, t + Math.min(duration, 0.35));
      const peak = vel * 0.42;
      g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(peak, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t + duration);
      carrier.connect(filt); filt.connect(g); g.connect(this.guitarGain);
      this._track(carrier); this._track(mod);
      carrier.start(t); mod.start(t);
      carrier.stop(t + duration + 0.02); mod.stop(t + duration + 0.02);
    }

    _guitarRock(t, duration, midi, vel) {
      const c = this.ctx, f = mtof(midi);
      const carrier = c.createOscillator(), mod = c.createOscillator();
      const modGain = c.createGain();
      carrier.type = 'sawtooth'; carrier.frequency.value = f;
      mod.type = 'sine'; mod.frequency.value = f * 0.5;
      modGain.gain.value = f * 0.18;
      mod.connect(modGain); modGain.connect(carrier.frequency);

      // Waveshaper (soft clipping con ganancia)
      const ws = c.createWaveShaper();
      const n = 512, curve = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const x = (i * 2) / n - 1;
        curve[i] = (Math.PI + 180) * x / (Math.PI + 180 * Math.abs(x));
      }
      ws.curve = curve; ws.oversample = '2x';

      const mid = c.createBiquadFilter(); mid.type = 'peaking';
      mid.frequency.value = 1200; mid.Q.value = 0.8; mid.gain.value = 6; // midrange boost

      const filt = c.createBiquadFilter(); filt.type = 'lowpass';
      filt.frequency.setValueAtTime(3500, t);
      filt.frequency.exponentialRampToValueAtTime(1200, t + Math.min(duration, 0.25));

      const g = c.createGain(); const peak = vel * 0.38;
      g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(peak, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.001, t + duration);

      carrier.connect(ws); ws.connect(mid); mid.connect(filt); filt.connect(g); g.connect(this.guitarGain);
      this._track(carrier); this._track(mod);
      carrier.start(t); mod.start(t);
      carrier.stop(t + duration + 0.02); mod.stop(t + duration + 0.02);
    }

    _guitarJazz(t, duration, midi, vel) {
      const c = this.ctx, f = mtof(midi);
      const carrier = c.createOscillator();
      carrier.type = 'square'; carrier.frequency.value = f;

      // Fuzz suave
      const ws = c.createWaveShaper();
      const curve = new Float32Array(256);
      for (let i = 0; i < 256; i++) {
        const x = i / 127.5 - 1;
        curve[i] = x / (1 + 2.5 * Math.abs(x));
      }
      ws.curve = curve;

      // Tono cálido: LP bajo + ligero boost en medios bajos
      const filt = c.createBiquadFilter(); filt.type = 'lowpass';
      filt.frequency.setValueAtTime(1400, t);
      filt.frequency.exponentialRampToValueAtTime(650, t + Math.min(duration, 0.3));

      const shelf = c.createBiquadFilter(); shelf.type = 'lowshelf';
      shelf.frequency.value = 400; shelf.gain.value = 3;

      const g = c.createGain(); const peak = vel * 0.4;
      g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(peak, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t + duration * 1.1);

      carrier.connect(ws); ws.connect(shelf); shelf.connect(filt); filt.connect(g); g.connect(this.guitarGain);
      this._track(carrier);
      carrier.start(t); carrier.stop(t + duration * 1.1 + 0.02);
    }

    /* ─── METRÓNOMO ─────────────────────────────── */
    _playMetroBeat(t, accent) {
      const c = this.ctx, osc = c.createOscillator(), g = c.createGain();
      osc.type = 'sine'; osc.frequency.value = accent ? 1600 : 1050;
      g.gain.setValueAtTime(0.001, t);
      g.gain.exponentialRampToValueAtTime(accent ? 0.65 : 0.38, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
      osc.connect(g); g.connect(this.clickGain);
      this._track(osc); osc.start(t); osc.stop(t + 0.06);
    }

    _playMetronomeClick(t, accent) {
      if (!this.metronomeEnabled) return;
      this._playMetroBeat(t, accent);
    }

    /* ─── START / STOP / STOP-ALL ───────────────── */
    start(mode) {
      this._ensureContext();
      if (this.ctx.state !== 'running') this.ctx.resume();
      if (this.isPlaying) this.stop();
      this.mode = mode || 'backing';
      this.isPlaying = true;
      this._barIndex = 0;
      const now = this.ctx.currentTime;
      this._nextBarTime = now + 0.05;
      this._timerId = window.setInterval(() => this._scheduler(), this._scheduleInterval);
      this._scheduler();
    }

    stop() {
      this.isPlaying = false;
      this.backingStyle = null;
      if (this._timerId) { clearInterval(this._timerId); this._timerId = null; }
    }

    /** Detiene scheduler Y todos los nodos activos (one-shots incluidos) */
    stopAll() {
      this.stop();
      this._activeSources.forEach(src => { try { src.stop(0); } catch(e) {} });
      this._activeSources.clear();
    }

    setBeatCallback(fn) { this._onBeat = typeof fn === 'function' ? fn : null; }

    /* ─── API PÚBLICA PARA LECCIONES ────────────── */
    playNote(midi, vel, duration) {
      this._ensureContext();
      this._playGuitar(this.ctx.currentTime + 0.01, duration != null ? duration : 0.45, midi, vel != null ? vel : 0.5);
    }

    playChord(midiNotes, vel, duration) {
      this._ensureContext();
      this._playKeyboard(this.ctx.currentTime + 0.01, duration != null ? duration : 1.4, midiNotes, vel != null ? vel : 0.65);
    }

    playScaleDemo(type) {
      this._ensureContext();
      const t0 = this.ctx.currentTime + 0.02;
      const beatDur = 60 / this.bpm;
      const major = [60,62,64,65,67,69,71,72];
      /* La menor pentatónica: A C D E G (no Do menor: eso sería 60,63,65,67,70). */
      const penta = [57, 60, 62, 64, 67];
      const seq = type === 'pentatonic' ? [...penta, ...penta.slice().reverse()] : [...major, ...major.slice().reverse()];
      seq.forEach((midi, i) => this._playGuitar(t0 + i * beatDur * 0.5, beatDur * 0.45, midi, 0.5));
    }

    playClick() {
      this._ensureContext();
      const t = this.ctx.currentTime;
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = 'sine'; o.frequency.value = 1000;
      g.gain.setValueAtTime(0.2, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
      o.connect(g); g.connect(this.clickGain);
      this._track(o); o.start(t); o.stop(t + 0.06);
    }

    // Compat aliases (código heredado usa organGain, este nuevo usa keyboardGain)
    setOrganVolume(v) { this.setKeyboardVolume(v); }
  }

  global.EstudioGuitarraAudio = EstudioGuitarraAudio;
})(typeof window !== 'undefined' ? window : global);
