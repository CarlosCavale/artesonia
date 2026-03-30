/**
 * clase1.js — lógica completa de la Clase 1.
 * Maneja: navegación de pasos, tabs aprendo/practico, diagramas de acordes SVG,
 * mástil interactivo (e en la cima, E abajo), checklist de postura,
 * entrenador de acordes, player flotante expandible (con metrónomo + EQ).
 */
(function () {
  'use strict';

  /* ─── AUDIO ENGINE ─────────────────────────── */
  const audio = new window.EstudioGuitarraAudio();

  function ensureAudio() {
    audio._ensureContext();
    if (audio.ctx.state !== 'running') {
      return audio.ctx.resume();
    }
    return Promise.resolve();
  }

  /* ─── ESTADO ────────────────────────────────── */
  const state = {
    currentStep: 0,
    totalSteps: 7,
    bpm: 88,
    fpMode: 'backing',
    panelOpen: false,
    metroOn: false,
    postureChecked: 0,
    postureTotal: 7,
    chordTrainerTimer: null,
    chordTrainerActive: false,
    chordTrainerIdx: 0,
    chordProg: ['Em', 'Am', 'G', 'C'],
    scaleMode: 'none',
    anyPlaying: false,
    anyPlayingTimer: null,
    oyeBacking: false,
    // Sesión de acompañamiento
    sess: {
      timeSig: '4/4',
      root: 'C',
      scaleMode: 'major',
      chordOptions: [],        // 7 acordes diatónicos [{name, notes}, ...]
      selectedNotes: [null, null, null, null], // MIDI notes de los 4 slots
      playing: false,
    },
  };

  /* ─── HELPERS DEL PLAYER ─────────────────────── */
  /**
   * Notifica al player que hay audio activo.
   * durationMs: cuánto dura el sonido (null = hasta que se llame a fpStop).
   */
  function notifyAudioStart(durationMs) {
    state.anyPlaying = true;
    updatePulse(true);
    updatePlayState();
    if (state.anyPlayingTimer) clearTimeout(state.anyPlayingTimer);
    if (durationMs != null) {
      state.anyPlayingTimer = setTimeout(function () {
        if (!audio.isPlaying && !state.sess.playing) {
          state.anyPlaying = false;
          updatePulse(false);
          updatePlayState();
        }
      }, durationMs + 300);
    }
  }

  function updatePulse(on) {
    const pulse = document.getElementById('fp-pulse');
    if (!pulse) return;
    const active = (on !== undefined) ? on : (audio.isPlaying || state.anyPlaying || state.sess.playing);
    pulse.classList.toggle('off', !active);
  }

  function updatePlayState() {
    const playBtn = document.getElementById('fp-play');
    if (!playBtn) return;
    const isActive = audio.isPlaying || state.anyPlaying || state.sess.playing;
    if (isActive) {
      /* Hay audio → mostrar ■ (stop) habilitado */
      playBtn.innerHTML = '&#9632;';
      playBtn.disabled = false;
      playBtn.classList.remove('inactive');
      playBtn.title = 'Detener todo';
    } else if (state.metroOn) {
      /* Metro activo pero sin audio → ▶ habilitado */
      playBtn.innerHTML = '&#9654;';
      playBtn.disabled = false;
      playBtn.classList.remove('inactive');
      playBtn.title = 'Iniciar metrónomo';
    } else {
      /* Nada activo → ▶ deshabilitado */
      playBtn.innerHTML = '&#9654;';
      playBtn.disabled = true;
      playBtn.classList.add('inactive');
      playBtn.title = 'Play (activo cuando hay audio o metrónomo)';
    }
  }

  /* ─── PASO A PASO ────────────────────────────── */
  window.goToStep = function (n) {
    n = Math.max(0, Math.min(state.totalSteps - 1, n));
    document.querySelectorAll('.eg-step-section').forEach((s, i) => {
      s.classList.toggle('active', i === n);
    });
    document.querySelectorAll('.step-btn').forEach((btn, i) => {
      btn.classList.toggle('active', i === n);
      btn.classList.toggle('done', i < n);
    });
    state.currentStep = n;
    updateHeaderNav();
    /* Cierra menú hamburger si estaba abierto */
    const stepsNav = document.getElementById('cls-steps-nav');
    if (stepsNav) stepsNav.classList.remove('open');
    const hambBtn = document.getElementById('steps-hamburger');
    if (hambBtn) { hambBtn.textContent = '☰ Lecciones'; hambBtn.classList.remove('open'); }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  function updateHeaderNav() {
    const n = state.currentStep;
    const total = state.totalSteps;
    const prev = document.getElementById('header-prev');
    const next = document.getElementById('header-next');
    if (prev) prev.disabled = n === 0;
    if (next) {
      next.textContent = n === total - 1 ? '✓' : 'Sig. ›';
      next.disabled = false;
    }
  }

  /* Alias para compatibilidad con código existente */
  function updateFloatNav() { updateHeaderNav(); }

  /**
   * Desbloquea la siguiente clase en la landing (localStorage).
   * @param {number} completedClassIndex — número de clase terminada (1 para Clase 1).
   */
  window.egMarkClassComplete = function (completedClassIndex) {
    var KEY = 'eg_max_unlocked_class';
    var n = Math.max(1, Math.min(6, parseInt(completedClassIndex, 10) || 1));
    var newMax = Math.min(6, n + 1);
    var cur = parseInt(localStorage.getItem(KEY) || '1', 10);
    if (newMax > cur) localStorage.setItem(KEY, String(newMax));
    var tip = document.getElementById('eg-complete-hint');
    if (tip) {
      tip.hidden = false;
      tip.textContent = 'Listo. En el inicio de EstudioGuitarra ya puedes acceder a la Clase ' + newMax + ' cuando esté publicada.';
    }
  };

  window.fpPrev = function () {
    if (state.currentStep > 0) goToStep(state.currentStep - 1);
  };

  window.fpNext = function () {
    if (state.currentStep < state.totalSteps - 1) {
      goToStep(state.currentStep + 1);
    } else {
      window.location.href = '/estudioguitarra/';
    }
  };

  window.toggleStepsMenu = function () {
    const nav = document.getElementById('cls-steps-nav');
    const btn = document.getElementById('steps-hamburger');
    if (!nav) return;
    const isOpen = nav.classList.toggle('open');
    if (btn) {
      btn.textContent = isOpen ? '✕ Cerrar' : '☰ Lecciones';
      btn.classList.toggle('open', isOpen);
    }
  };

  /* ─── TABS ───────────────────────────────────── */
  window.switchTab = function (sectionId, tabName) {
    const section = document.getElementById(sectionId);
    if (!section) return;
    section.querySelectorAll('.eg-tab-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.tab === tabName);
    });
    section.querySelectorAll('.eg-tab-panel').forEach(p => {
      p.classList.toggle('hidden', p.dataset.panel !== tabName);
    });
  };

  /* ─── CHECKLIST DE POSTURA ───────────────────── */
  window.togglePosture = function (el) {
    const wasChecked = el.classList.contains('checked');
    el.classList.toggle('checked');
    const mark = el.querySelector('.posture-check');
    const isChecked = el.classList.contains('checked');
    mark.textContent = isChecked ? '✓' : '';
    state.postureChecked += isChecked ? 1 : -1;
    state.postureChecked = Math.max(0, Math.min(state.postureTotal, state.postureChecked));
    const pct = (state.postureChecked / state.postureTotal) * 100;
    const bar = document.getElementById('posture-bar');
    const ok = document.getElementById('posture-ok');
    if (bar) bar.style.width = pct + '%';
    if (ok) ok.classList.toggle('visible', state.postureChecked === state.postureTotal);
  };

  /* ─── DIAGRAMAS SVG DE ACORDES ───────────────── */
  const CHORDS = {
    Em: {
      name: 'Em', full: 'Mi menor', char: 'Oscuro, expresivo',
      frets: [0, 2, 2, 0, 0, 0], fingers: [null, 2, 3, null, null, null], start: 1,
      midi: [40, 47, 52, 55, 59, 64],
      tip: 'Curva los dedos 2 y 3. Las otras 4 cuerdas suenan limpias al aire.',
    },
    Am: {
      name: 'Am', full: 'La menor', char: 'Melancólico, intenso',
      frets: [-1, 0, 2, 2, 1, 0], fingers: [null, null, 3, 2, 1, null], start: 1,
      midi: [null, 45, 52, 57, 60, 64],
      tip: 'La cuerda E grave no se toca. Arco con dedos 1, 2, 3.',
    },
    G: {
      name: 'G', full: 'Sol mayor', char: 'Brillante, resonante',
      frets: [3, 2, 0, 0, 0, 3], fingers: [2, 1, null, null, null, 3], start: 1,
      midi: [43, 47, 50, 55, 59, 67],
      tip: 'Arquea bien los 3 dedos para no apagar las cuerdas al aire del centro.',
    },
    C: {
      name: 'C', full: 'Do mayor', char: 'Cálido, equilibrado',
      frets: [-1, 3, 2, 0, 1, 0], fingers: [null, 3, 2, null, 1, null], start: 1,
      midi: [null, 48, 52, 55, 60, 64],
      tip: 'El dedo 1 en la cuerda B, traste 1, es el más difícil. E grave no se toca.',
    },
    D: {
      name: 'D', full: 'Re mayor', char: 'Alegre, brillante',
      frets: [-1, -1, 0, 2, 3, 2], fingers: [null, null, null, 1, 3, 2], start: 1,
      midi: [null, null, 50, 57, 62, 66],
      tip: 'Solo las 4 cuerdas agudas. Forma triangular con dedos 1, 2, 3.',
    },
    Am7: {
      name: 'Am7', full: 'La menor séptima', char: 'Suave, jazz / latin',
      frets: [-1, 0, 2, 0, 1, 0], fingers: [null, null, 2, null, 1, null], start: 1,
      midi: [null, 45, 52, 55, 60, 64],
      tip: 'Como Am, pero la 3.ª cuerda al aire (Sol) para la séptima menor. E grave no suena.',
    },
  };

  /** Acompañamiento «Oye cómo va»: Am7 → D9 (una negra por compás, teclado). D9 = D F# A C E. */
  const OYE_SESSION_CHORDS = [
    [45, 52, 55, 60, 64],
    [50, 54, 57, 60, 64],
  ];

  function buildChordSVG(chord) {
    const { name, frets, fingers, start } = chord;
    const sx = [10, 30, 50, 70, 90, 110];
    const fy = [32, 57, 82, 107, 132];
    const dy = [44.5, 69.5, 94.5, 119.5];
    const sn = ['E', 'A', 'D', 'G', 'B', 'e'];
    const st = '.cn{font:bold 14px "DM Sans",sans-serif;fill:#e4e8f0}'
      + '.cm{font:bold 17px "DM Sans",sans-serif;fill:#d05a5a}'
      + '.co{fill:none;stroke:#8890a4;stroke-width:1.5}'
      + '.cd{fill:#e8a54b}'
      + '.cf{font:bold 9px "DM Sans",sans-serif;fill:#1a1208}'
      + '.cs{font:9px "DM Sans",sans-serif;fill:#8890a4}'
      + '.cfn{font:9px "DM Sans",sans-serif;fill:#6b7685}';
    let o = `<svg viewBox="0 0 130 158" xmlns="http://www.w3.org/2000/svg" class="chord-svg"><style>${st}</style>`;
    o += `<text x="65" y="15" text-anchor="middle" class="cn">${name}</text>`;
    if (start === 1) {
      o += `<rect x="10" y="30" width="100" height="5" rx="2" fill="#c8d0e0"/>`;
    } else {
      o += `<text x="5" y="${dy[0] + 4}" text-anchor="end" class="cfn">${start}fr</text>`;
    }
    for (let f = 1; f <= 4; f++) {
      o += `<line x1="10" y1="${fy[f]}" x2="110" y2="${fy[f]}" stroke="#232733" stroke-width="1"/>`;
    }
    for (let s = 0; s < 6; s++) {
      o += `<line x1="${sx[s]}" y1="32" x2="${sx[s]}" y2="132" stroke="#2e3444" stroke-width="1.5"/>`;
    }
    for (let s = 0; s < 6; s++) {
      const x = sx[s], fr = frets[s];
      if (fr === -1) {
        o += `<text x="${x}" y="27" text-anchor="middle" class="cm">×</text>`;
      } else if (fr === 0) {
        o += `<circle cx="${x}" cy="22" r="6" class="co"/>`;
      } else {
        const af = fr - start;
        if (af >= 0 && af < 4) {
          o += `<circle cx="${x}" cy="${dy[af]}" r="9" class="cd"/>`;
          if (fingers && fingers[s]) {
            o += `<text x="${x}" y="${dy[af] + 3.5}" text-anchor="middle" class="cf">${fingers[s]}</text>`;
          }
        }
      }
      if (fr !== -1) {
        o += `<text x="${x}" y="152" text-anchor="middle" class="cs">${sn[s]}</text>`;
      }
    }
    return o + '</svg>';
  }

  function renderOyeChords() {
    const row = document.getElementById('oyc-chord-row');
    if (!row) return;
    row.innerHTML = '';
    ['Am7', 'D'].forEach(function (key) {
      const chord = CHORDS[key];
      if (!chord) return;
      const div = document.createElement('div');
      div.className = 'chord-card';
      div.title = 'Clic para escuchar ' + chord.full;
      div.innerHTML = buildChordSVG(chord)
        + '<div class="chord-full-name">' + chord.full + '</div>'
        + '<div class="chord-char">' + chord.char + '</div>'
        + '<div class="chord-tip">' + chord.tip + '</div>';
      div.addEventListener('click', function () { playChordCard(div, chord); });
      row.appendChild(div);
    });
  }

  function renderChords() {
    const row = document.getElementById('chord-row');
    if (!row) return;
    ['Em', 'Am', 'G', 'C', 'D'].forEach(function (key) {
      const chord = CHORDS[key];
      if (!chord) return;
      const div = document.createElement('div');
      div.className = 'chord-card';
      div.title = `Clic para escuchar ${chord.full}`;
      div.innerHTML = buildChordSVG(chord)
        + `<div class="chord-full-name">${chord.full}</div>`
        + `<div class="chord-char">${chord.char}</div>`
        + `<div class="chord-tip">${chord.tip}</div>`;
      div.addEventListener('click', () => playChordCard(div, chord));
      row.appendChild(div);
    });
  }

  function playChordCard(el, chord) {
    ensureAudio().then(() => {
      audio.setBpm(state.bpm);
      const notes = chord.midi.filter(m => m !== null);
      audio.playChord(notes, 0.7, 1.8);
      el.classList.add('playing');
      setTimeout(() => el.classList.remove('playing'), 1900);
      notifyAudioStart(2200);
    }).catch(() => {});
  }

  /* ─── MÁSTIL INTERACTIVO (Paso 2 — Practico) ─── */
  /* e (aguda) arriba, E grave abajo. MIDI +1 octava respecto a 1.ª posición “física” para un timbre más claro al explorar. */
  const STRINGS_DEF = [
    { label: 'e  1ª', midi: 76 },  // fila 0 = arriba = más aguda
    { label: 'B  2ª', midi: 71 },
    { label: 'G  3ª', midi: 67 },
    { label: 'D  4ª', midi: 62 },
    { label: 'A  5ª', midi: 57 },
    { label: 'E  6ª', midi: 52 },  // fila 5 = abajo = más grave
  ];

  const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  function midiNote(midi) { return NOTE_NAMES[midi % 12]; }

  const SCALE_PATTERNS = {
    none: { notes: NOTE_NAMES, root: null },
    cmajor: { notes: ['C', 'D', 'E', 'F', 'G', 'A', 'B'], root: 'C' },
    aminor_penta: { notes: ['A', 'C', 'D', 'E', 'G'], root: 'A' },
  };

  function buildFretboard(scaleKey) {
    const container = document.getElementById('fretboard');
    if (!container) return;
    const pattern = SCALE_PATTERNS[scaleKey || 'none'];

    // Cabecera: celda vacía + etiquetas de traste
    let html = '<div class="fb-header"></div>';
    ['Al aire', 'Traste 1', 'Traste 2', 'Traste 3', 'Traste 4'].forEach(t => {
      html += `<div class="fb-header">${t}</div>`;
    });

    // Filas de cuerdas (e arriba, E abajo)
    STRINGS_DEF.forEach(str => {
      html += `<div class="fb-string-label">${str.label}</div>`;
      for (let f = 0; f <= 4; f++) {
        const midi = str.midi + f;
        const noteName = midiNote(midi);
        const inScale = pattern.notes.includes(noteName);
        const isRoot = pattern.root === noteName;
        const cls = 'fret-btn' + (isRoot ? ' root' : (inScale ? ' in-scale' : ''));
        html += `<button class="${cls}" data-midi="${midi}" title="${noteName} — clic para escuchar">`
          + `<span>${noteName}</span></button>`;
      }
    });

    container.innerHTML = html;
    container.querySelectorAll('.fret-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const m = parseInt(btn.dataset.midi, 10);
        ensureAudio().then(() => {
          audio.setBpm(state.bpm);
          audio.playNote(m, 0.55, 0.55);
          notifyAudioStart(800);
        }).catch(() => {});
      });
    });
  }

  window.selectScale = function (btn, scaleKey) {
    document.querySelectorAll('.scale-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    state.scaleMode = scaleKey;
    buildFretboard(scaleKey);
  };

  /* ─── DEMOS DE ESCALAS ───────────────────────── */
  window.demoScale = function (type) {
    ensureAudio().then(() => {
      audio.setBpm(state.bpm);
      audio.playScaleDemo(type);
      const beatDur = 60 / state.bpm;
      const noteCount = type === 'pentatonic' ? 10 : 16;
      notifyAudioStart(Math.ceil(noteCount * beatDur * 500) + 600);
    }).catch(() => {});
  };

  /* ─── MELODÍAS DE DEMO ───────────────────────── */
  /* Notas MIDI de la melodía (Am pentatónica, 1.ª posición) */
  const MELODY_A = [
    64, null, 60, null, 67, 67, 64, null,
    64, null, 67, 64, null, 62, 62, 60,
  ];
  const MELODY_B = [
    64, null, 67, 64, null, 67, 64, null,
    64, null, 67, 64, null, 60, 62, null,
  ];

  /**
   * Reproduce una melodía con la síntesis de guitarra del motor (mismos niveles / variantes del player).
   * Usa state.bpm para el espaciado entre notas (corcheas: media negra = 60/BPM s).
   */
  function scheduleMelody(notes) {
    return ensureAudio().then(() => {
      audio.setBpm(state.bpm);
      const ctx = audio.ctx;
      const beatDur = (60 / state.bpm) * 0.5;
      let t = ctx.currentTime + 0.1;
      notes.forEach(midi => {
        if (midi !== null) audio._playGuitar(t, beatDur * 0.85, midi, 0.52);
        t += beatDur;
      });
      notifyAudioStart(Math.ceil(notes.length * beatDur * 1000) + 600);
    }).catch(() => {});
  }

  /** Al escuchar demo de melodía: 60 BPM en player y motor (solo en este instante; el usuario puede cambiar después). */
  function applyMelodyDemoBpm() {
    state.bpm = 60;
    updateFpBpm();
  }

  window.demoMelody = function () {
    applyMelodyDemoBpm();
    scheduleMelody([...MELODY_A, ...MELODY_A, ...MELODY_B]);
  };
  window.demoMelodyPartA = function () {
    applyMelodyDemoBpm();
    scheduleMelody([...MELODY_A]);
  };
  window.demoMelodyPartB = function () {
    applyMelodyDemoBpm();
    scheduleMelody([...MELODY_B]);
  };

  /**
   * Paso Tablatura — Practico: escala de Do mayor en 1.ª posición (12 notas, orden de tab).
   * MIDI: A③→D→E→F→G→A→B→C→D→E→F→G (desde Do3 hasta Sol4).
   */
  const TABLATURE_C_MAJOR_SCALE = [
    48, 50, 52, 53, 55, 57, 59, 60, 62, 64, 65, 67,
  ];

  window.demoTablaturaCmajor = function () {
    applyMelodyDemoBpm();
    scheduleMelody(TABLATURE_C_MAJOR_SCALE);
  };

  /** Fragmento «Oye cómo va» — corcheas; e=MIDI64+n, B=MIDI59+n (afinación estándar). */
  const MELODY_OYE_PHRASE = [69, 69, 71, 72, 74, 71, 67, 69];

  window.demoOyeMelody = function () {
    state.bpm = 120;
    updateFpBpm();
    scheduleMelody(MELODY_OYE_PHRASE.concat(MELODY_OYE_PHRASE));
  };

  /**
   * Base estable: cha-chá sintético + órgano al 70 % y percusión al 80 %, progresión Am7/D9 (sin guitarra de acompañamiento).
   */
  window.toggleOyeComoVaBacking = function () {
    if (state.oyeBacking) {
      fpStopAll();
      return;
    }
    ensureAudio().then(function () {
      fpStopAll();
      audio.backingStyle = 'oye';
      audio.setDrumVariant('latin');
      window.fpSelectInst('drum', 'latin');
      audio.setDrumVolume(0.8);
      var dsl = document.getElementById('fp-drum-vol');
      if (dsl) {
        dsl.value = '0.8';
        window.fpSetDrumVol(0.8);
      }
      audio.setKeyboardVariant('organ');
      window.fpSelectInst('keyboard', 'organ');
      audio.setKeyboardVolume(0.7);
      var ksl = document.getElementById('fp-keyboard-vol');
      if (ksl) {
        ksl.value = '0.7';
        window.fpSetKeyboardVol(0.7);
      }
      audio.setSessionChords(OYE_SESSION_CHORDS);
      audio.timeSig = '4/4';
      state.bpm = 120;
      audio.setBpm(state.bpm);
      var bel = document.getElementById('fp-bpm-val');
      if (bel) bel.value = state.bpm;
      state.oyeBacking = true;
      audio.start('light');
      notifyAudioStart(null);
      updatePlayState();
      var btn = document.getElementById('oye-backing-btn');
      if (btn) {
        btn.textContent = '⏹ Detener base';
        btn.classList.add('running');
      }
    }).catch(function () {});
  };

  /* ─── ENTRENADOR DE ACORDES ──────────────────── */
  const CHORD_MIDI_MAP = {
    Em: [40, 47, 52, 55, 59, 64],
    Am: [45, 52, 57, 60, 64],
    G:  [43, 47, 50, 55, 59, 67],
    C:  [48, 52, 55, 60, 64],
  };

  function updateProgDisplay(idx) {
    document.querySelectorAll('#prog-display .prog-chord-box').forEach((box, i) => {
      box.classList.toggle('current', i === idx);
    });
  }

  /**
   * Entrenador: usa el metrónomo del player (modo metro → 4 clicks por compás en 4/4).
   * Los acordes cambian al inicio de cada compás; detener con el botón ■ del player.
   */
  window.startChordTrainer = function () {
    ensureAudio().then(() => {
      stopChordTrainer();
      if (audio.isPlaying) audio.stop();
      fpSessStop();
      audio.setBpm(state.bpm);
      audio.timeSig = '4/4';
      state.metroOn = true;
      audio.setMetronomeEnabled(true);
      const iconBtn = document.getElementById('fp-metro-icon-btn');
      if (iconBtn) iconBtn.classList.add('on');

      state.chordTrainerActive = true;
      state.chordTrainerIdx = 0;
      updateProgDisplay(0);

      audio.start('metro');
      notifyAudioStart(null);
      updatePlayState();
    }).catch(() => {});
  };

  window.stopChordTrainer = function () {
    state.chordTrainerActive = false;
    if (state.chordTrainerTimer) {
      clearInterval(state.chordTrainerTimer);
      state.chordTrainerTimer = null;
    }
    if (!audio.isPlaying) {
      state.anyPlaying = false;
      updatePulse(false);
    }
    updatePlayState();
  };

  /* ─── PLAYER FLOTANTE ────────────────────────── */
  function updateFpBpm() {
    const el = document.getElementById('fp-bpm-val');
    if (el) el.value = state.bpm;
    audio.setBpm(state.bpm);
  }

  window.fpBpm = function (delta) {
    state.bpm = Math.max(1, Math.min(300, state.bpm + delta));
    updateFpBpm();
  };

  window.fpBpmInput = function (v) {
    const n = Math.max(1, Math.min(300, parseInt(v, 10) || state.bpm));
    state.bpm = n;
    audio.setBpm(n);
    const el = document.getElementById('fp-bpm-val');
    if (el) el.value = n;
  };

  /** Detiene TODO: scheduler, one-shots, entrenador y sesión */
  function fpStopAll() {
    audio.stopAll();
    stopChordTrainer();
    fpSessStop();
    state.oyeBacking = false;
    var oyeBtn = document.getElementById('oye-backing-btn');
    if (oyeBtn) {
      oyeBtn.textContent = '▶ Reproducir base (Am7 → D9)';
      oyeBtn.classList.remove('running');
    }
    if (state.anyPlayingTimer) { clearTimeout(state.anyPlayingTimer); state.anyPlayingTimer = null; }
    state.anyPlaying = false;
    updatePulse(false);
    updatePlayState();
  }

  /** Botón play/stop dinámico */
  window.fpTogglePlayStop = function () {
    const isActive = audio.isPlaying || state.anyPlaying || state.sess.playing;
    if (isActive) {
      fpStopAll();
    } else if (state.metroOn) {
      ensureAudio().then(function () {
        audio.setBpm(state.bpm);
        audio.start('metro');
        updatePulse(true);
        updatePlayState();
      }).catch(function (e) { console.error('[C1] metro start error:', e); });
    }
  };

  /* Compat: exponer fpStop (usado por otros llamadores legacy) */
  window.fpStop = fpStopAll;

  window.fpToggleExpand = function () {
    state.panelOpen = !state.panelOpen;
    const panel = document.getElementById('float-panel');
    const btn = document.getElementById('fp-expand-btn');
    if (panel) panel.classList.toggle('open', state.panelOpen);
    if (btn) {
      btn.classList.toggle('open', state.panelOpen);
      btn.textContent = state.panelOpen ? '▼ Cerrar' : '▲ Opciones';
    }
  };

  window.fpToggleMetro = function () {
    state.metroOn = !state.metroOn;
    audio.setMetronomeEnabled(state.metroOn);
    const iconBtn = document.getElementById('fp-metro-icon-btn');
    if (iconBtn) iconBtn.classList.toggle('on', state.metroOn);
    if (!state.metroOn && audio.isPlaying && audio.mode === 'metro') {
      audio.stopAll();
      updatePulse(false);
      state.chordTrainerActive = false;
    }
    updatePlayState();
  };

  function pctLabel(v) { return Math.round(parseFloat(v) * 100) + '%'; }

  window.fpSetDrumVol = function (v) {
    audio.setDrumVolume(parseFloat(v));
    const el = document.getElementById('fp-drum-pct');
    if (el) el.textContent = pctLabel(v);
  };
  window.fpSetKeyboardVol = function (v) {
    audio.setKeyboardVolume(parseFloat(v));
    const el = document.getElementById('fp-keyboard-pct');
    if (el) el.textContent = pctLabel(v);
  };
  window.fpSetOrganVol = window.fpSetKeyboardVol; // compat alias
  window.fpSetGuitarVol = function (v) {
    audio.setGuitarVolume(parseFloat(v));
    const el = document.getElementById('fp-guitar-pct');
    if (el) el.textContent = pctLabel(v);
  };
  window.fpSetMasterVol = function (v) {
    audio.setVolume(parseFloat(v));
    const el = document.getElementById('fp-master-pct');
    if (el) el.textContent = pctLabel(v);
  };

  /* ─── MUTE ──────────────────────────────────── */
  window.fpToggleMute = function (inst) {
    const setterMap = { drum: 'setDrumMuted', keyboard: 'setKeyboardMuted', guitar: 'setGuitarMuted' };
    const muted = !audio[inst + 'Muted'];
    audio[setterMap[inst]](muted);
    const btn = document.getElementById('fp-mute-' + inst);
    if (btn) btn.classList.toggle('muted', muted);
    const row = document.getElementById('fp-row-' + inst);
    if (row) row.classList.toggle('muted-row', muted);
  };

  /** Silencia o activa una pista del mixer (audio + UI), sin alternar. */
  function fpSetMuteState(inst, muted) {
    const setterMap = { drum: 'setDrumMuted', keyboard: 'setKeyboardMuted', guitar: 'setGuitarMuted' };
    if (!setterMap[inst]) return;
    audio[setterMap[inst]](!!muted);
    const btn = document.getElementById('fp-mute-' + inst);
    if (btn) btn.classList.toggle('muted', !!muted);
    const row = document.getElementById('fp-row-' + inst);
    if (row) row.classList.toggle('muted-row', !!muted);
  }

  /* ─── VARIANTES DE INSTRUMENTO ──────────────── */
  const INST_VARIANT_LABELS = {
    drum:     { acoustic: '🥁 Acústica', electronic: '⚡ Electrónica', latin: '🎺 Latina' },
    keyboard: { organ: '🎹 Órgano Hammond', piano: '🎵 Piano', strings: '🎻 Strings' },
    guitar:   { clean: '🎸 Clean', rock: '🔥 Rock', jazz: '🎷 Jazz' },
  };

  window.fpToggleInstMenu = function (inst) {
    const menu = document.getElementById('fp-inst-menu-' + inst);
    if (!menu) return;
    document.querySelectorAll('.fp-inst-menu').forEach(m => { if (m !== menu) m.classList.remove('open'); });
    menu.classList.toggle('open');
  };

  window.fpSelectInst = function (inst, variant) {
    const setterMap = { drum: 'setDrumVariant', keyboard: 'setKeyboardVariant', guitar: 'setGuitarVariant' };
    audio[setterMap[inst]](variant);
    const label = INST_VARIANT_LABELS[inst][variant] || variant;
    const nameBtn = document.querySelector('#fp-row-' + inst + ' .fp-inst-name');
    if (nameBtn) nameBtn.innerHTML = label + ' <span class="fp-inst-arrow">▾</span>';
    const menu = document.getElementById('fp-inst-menu-' + inst);
    if (menu) menu.classList.remove('open');
    // Mark active item
    const items = document.querySelectorAll('#fp-inst-menu-' + inst + ' button');
    items.forEach(b => b.classList.remove('active'));
    const idx = Object.keys(INST_VARIANT_LABELS[inst]).indexOf(variant);
    if (items[idx]) items[idx].classList.add('active');
  };

  /* ─── SESIÓN DE ACOMPAÑAMIENTO ──────────────── */
  const SESS_MIDI = { C:60,'C#':61,D:62,'D#':63,E:64,F:65,'F#':66,G:67,'G#':68,A:69,'A#':70,B:71 };
  const MAJOR_SCALE    = [0,2,4,5,7,9,11];
  const MINOR_SCALE    = [0,2,3,5,7,8,10];
  const MAJOR_QUALITY  = ['maj','min','min','maj','maj','min','dim'];
  const MINOR_QUALITY  = ['min','dim','maj','min','min','maj','maj'];
  const CHORD_INTV     = { maj:[0,4,7], min:[0,3,7], dim:[0,3,6] };
  /* NOTE_NAMES ya declarado arriba (mástil interactivo) */

  function buildDiatonicChords(root, scaleType) {
    /** Una octava por debajo del registro típico de práctica (teclado de sesión). */
    const rootMidi = (SESS_MIDI[root] || 60) - 12;
    const scale    = scaleType === 'major' ? MAJOR_SCALE : MINOR_SCALE;
    const quality  = scaleType === 'major' ? MAJOR_QUALITY : MINOR_QUALITY;
    return scale.map((interval, i) => {
      const chordRoot = rootMidi + interval;
      const noteName  = NOTE_NAMES[chordRoot % 12];
      const qual      = quality[i];
      const suffix    = qual === 'min' ? 'm' : qual === 'dim' ? '°' : '';
      const notes     = CHORD_INTV[qual].map(n => chordRoot + n);
      return { name: noteName + suffix, notes };
    });
  }

  function fpSessUpdateChordSelects() {
    const chords = state.sess.chordOptions;
    for (let i = 0; i < 4; i++) {
      const sel = document.getElementById('sess-chord-' + i);
      if (!sel) continue;
      const prevIdx = sel.selectedIndex >= 0 ? sel.selectedIndex : i;
      sel.innerHTML = '';
      chords.forEach((ch, idx) => {
        const opt = document.createElement('option');
        opt.value = idx;
        opt.textContent = ch.name;
        sel.appendChild(opt);
      });
      // Default: I II IV V (índices 0,1,3,4)
      const defaults = [0, 1, 3, 4];
      sel.selectedIndex = Math.min(prevIdx >= 0 ? prevIdx : defaults[i], chords.length - 1);
      // Actualizar notas seleccionadas
      const chordIdx = parseInt(sel.value);
      if (chords[chordIdx]) state.sess.selectedNotes[i] = chords[chordIdx].notes;
    }
  }

  window.fpSessUpdateChords = function () {
    const rootEl = document.getElementById('sess-root');
    if (rootEl) state.sess.root = rootEl.value;
    state.sess.chordOptions = buildDiatonicChords(state.sess.root, state.sess.scaleMode);
    fpSessUpdateChordSelects();
  };

  window.fpSessUpdateChord = function (idx, sel) {
    const chordIdx = parseInt(sel.value);
    const ch = state.sess.chordOptions[chordIdx];
    if (ch) state.sess.selectedNotes[idx] = ch.notes;
  };

  window.fpSessTimeSig = function (btn, sig) {
    state.sess.timeSig = sig;
    audio.timeSig = sig;
    document.querySelectorAll('.sess-ts-btn').forEach(b => b.classList.remove('active'));
    if (btn) btn.classList.add('active');
  };

  window.fpSessScaleMode = function (btn, mode) {
    state.sess.scaleMode = mode;
    document.querySelectorAll('.sess-mode-btn').forEach(b => b.classList.remove('active'));
    if (btn) btn.classList.add('active');
    window.fpSessUpdateChords();
  };

  function fpSessStop() {
    if (!state.sess.playing) return;
    state.sess.playing = false;
    const btn = document.getElementById('sess-start-btn');
    if (btn) { btn.innerHTML = '▶ Comenzar sesión'; btn.classList.remove('running'); }
  }

  window.fpSessToggle = function () {
    if (state.sess.playing) {
      fpStopAll();
    } else {
      const notes = state.sess.selectedNotes.filter(n => n && n.length > 0);
      if (notes.length === 0) return;
      fpStopAll();
      ensureAudio().then(function () {
        audio.setSessionChords(notes);
        audio.timeSig = state.sess.timeSig;
        audio.setBpm(state.bpm);
        fpSetMuteState('guitar', true);
        state.sess.playing = true;
        audio.start('session');
        updatePulse(true);
        updatePlayState();
        const btn = document.getElementById('sess-start-btn');
        if (btn) { btn.innerHTML = '⏹ Detener sesión'; btn.classList.add('running'); }
      }).catch(function (e) { console.error('[C1] sess start error:', e); });
    }
  };

  /* ─── CERRAR PANEL / MENÚS AL HACER CLICK FUERA ── */
  document.addEventListener('click', function (e) {
    // Cerrar menús de instrumento si click fuera
    document.querySelectorAll('.fp-inst-menu.open').forEach(menu => {
      const row = menu.closest('.fp-eq-row');
      if (row && !row.contains(e.target)) menu.classList.remove('open');
    });
    // Cerrar panel expandible si click fuera
    if (state.panelOpen) {
      const bar = document.getElementById('float-bar');
      if (bar && !bar.contains(e.target)) window.fpToggleExpand();
    }
  });

  /* ─── BEAT CALLBACK → pulso visual + entrenador acordes (compás en beat 0) ─ */
  audio.setBeatCallback(function (ref) {
    var beat = ref.beat;
    if (beat === 0) {
      const pulse = document.getElementById('fp-pulse');
      if (pulse) {
        pulse.style.transform = 'scale(1.6)';
        setTimeout(function () { pulse.style.transform = ''; }, 120);
      }
    }
    if (state.chordTrainerActive && beat === 0) {
      state.chordTrainerIdx = ref.bar % state.chordProg.length;
      updateProgDisplay(state.chordTrainerIdx);
      const name = state.chordProg[state.chordTrainerIdx];
      const notes = CHORD_MIDI_MAP[name];
      if (notes) audio.playChord(notes, 0.65, 1.6);
    }
  });

  /* ─── INIT ───────────────────────────────────── */
  function init() {
    audio.setBpm(state.bpm);
    updateFpBpm();
    updateHeaderNav();
    updatePlayState();
    renderChords();
    renderOyeChords();
    buildFretboard('none');
    window.fpSessUpdateChords(); // poblar dropdowns de acordes con C mayor
    window.fpSelectInst('keyboard', 'piano'); // mixer: teclado inicial = piano
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
