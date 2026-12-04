// ============================================================
//  Sons et musique, entièrement générés par le code (Web Audio).
//  Aucun fichier audio => aucun problème de droits d'auteur.
//  Pour utiliser de vrais fichiers plus tard : charger un .ogg avec
//  fetch + decodeAudioData et le jouer sur this.sfx ou this.music.
// ============================================================
const Sound = {
  ctx: null,
  master: null,
  sfx: null,
  music: null,
  musicTimer: null,

  // Le navigateur exige un clic/une touche avant de jouer du son.
  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.connect(this.ctx.destination);
    this.sfx = this.ctx.createGain();
    this.sfx.connect(this.master);
    this.music = this.ctx.createGain();

    // Écho doux pour la musique
    const delay = this.ctx.createDelay();
    delay.delayTime.value = 0.38;
    const feedback = this.ctx.createGain();
    feedback.gain.value = 0.35;
    const wet = this.ctx.createGain();
    wet.gain.value = 0.4;
    this.music.connect(this.master);
    this.music.connect(delay);
    delay.connect(feedback);
    feedback.connect(delay);
    delay.connect(wet);
    wet.connect(this.master);

    // Bruit blanc réutilisable
    const len = this.ctx.sampleRate;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

    this.applyVolumes();
    this.startMusic();
  },

  applyVolumes() {
    if (!this.ctx) return;
    const v = Settings.values;
    this.master.gain.value = v.masterVolume;
    this.sfx.gain.value = v.sfxVolume;
    this.music.gain.value = v.musicVolume * 0.5;
  },

  // ---------- Briques de base ----------
  tone(freq, dur, { type = 'sine', vol = 0.3, slide = 0, delay = 0, attack = 0.005, out = this.sfx } = {}) {
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(out);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  },

  burst(dur, { freq = 1000, q = 1, type = 'bandpass', vol = 0.3, delay = 0 } = {}) {
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.sfx);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.05);
  },

  // ---------- Effets du jeu ----------
  play(name) {
    if (!this.ctx) return;
    const r = 1 + (Math.random() - 0.5) * 0.15; // petite variation
    switch (name) {
      case 'chop':
        this.burst(0.12, { freq: 900 * r, q: 2, vol: 0.5 });
        this.tone(140 * r, 0.12, { type: 'triangle', vol: 0.5, slide: -60 });
        break;
      case 'rock':
        this.burst(0.08, { freq: 3000 * r, q: 3, vol: 0.4 });
        this.tone(320 * r, 0.08, { type: 'square', vol: 0.12, slide: -120 });
        break;
      case 'metal':
        this.tone(520 * r, 0.3, { type: 'square', vol: 0.08, slide: -80 });
        this.tone(1340 * r, 0.4, { type: 'sine', vol: 0.12 });
        this.burst(0.06, { freq: 4500, q: 4, vol: 0.3 });
        break;
      case 'ore':       // pioche sur un filon : choc + tintement
        this.burst(0.08, { freq: 2600 * r, q: 3, vol: 0.35 });
        this.tone(880 * r, 0.25, { type: 'sine', vol: 0.12 });
        this.tone(1760 * r, 0.18, { type: 'sine', vol: 0.05, delay: 0.02 });
        break;
      case 'leaf':      // froissement de feuilles
        this.burst(0.18, { freq: 3800 * r, q: 0.6, type: 'highpass', vol: 0.22 });
        this.burst(0.1, { freq: 1500 * r, q: 1, vol: 0.12, delay: 0.05 });
        break;
      case 'collect':
        this.tone(660, 0.12, { type: 'triangle', vol: 0.25 });
        this.tone(990, 0.18, { type: 'triangle', vol: 0.25, delay: 0.08 });
        break;
      case 'upgrade':
        [523, 659, 784, 1047].forEach((f, i) =>
          this.tone(f, 0.35, { type: 'triangle', vol: 0.25, delay: i * 0.1 }));
        break;
      case 'achievement':
        [784, 988, 1175].forEach((f, i) =>
          this.tone(f, 0.4, { type: 'sine', vol: 0.22, delay: i * 0.12 }));
        break;
      case 'deny':
        this.tone(220, 0.15, { type: 'square', vol: 0.1, slide: -60 });
        break;
      case 'door':      // porte en tôle : grincement puis claquement
        this.tone(260 * r, 0.3, { type: 'sawtooth', vol: 0.04, slide: 160, attack: 0.06 });
        this.burst(0.14, { freq: 500, q: 1, vol: 0.35, delay: 0.24 });
        this.tone(85, 0.18, { type: 'triangle', vol: 0.3, slide: -25, delay: 0.24 });
        break;
      case 'sleep':     // petite berceuse
        [659, 523, 440, 330].forEach((f, i) =>
          this.tone(f, 0.6, { type: 'sine', vol: 0.12, delay: i * 0.22 }));
        break;
      case 'radio':     // grésillement + bips
        this.burst(0.45, { freq: 2500, q: 0.5, vol: 0.12 });
        this.tone(1200, 0.07, { type: 'square', vol: 0.04, delay: 0.45 });
        this.tone(900, 0.07, { type: 'square', vol: 0.04, delay: 0.56 });
        break;
      case 'hurt':      // le joueur prend un coup
        this.tone(180 * r, 0.12, { type: 'sawtooth', vol: 0.12, slide: -70 });
        this.burst(0.07, { freq: 600, q: 1, vol: 0.25 });
        break;
      case 'zombie':    // grognement
        this.tone(95 * r, 0.7, { type: 'sawtooth', vol: 0.07, slide: -35, attack: 0.15 });
        this.tone(140 * r, 0.5, { type: 'triangle', vol: 0.05, slide: -50, attack: 0.1, delay: 0.1 });
        this.burst(0.5, { freq: 300 * r, q: 3, vol: 0.12 });
        break;
      case 'bark':      // aboiement (chien compagnon)
        this.tone(520 * r, 0.09, { type: 'square', vol: 0.09, slide: -260 });
        this.burst(0.08, { freq: 900 * r, q: 2, vol: 0.2 });
        this.tone(480 * r, 0.1, { type: 'square', vol: 0.08, slide: -240, delay: 0.18 });
        this.burst(0.08, { freq: 850 * r, q: 2, vol: 0.18, delay: 0.18 });
        break;
      case 'zhit':      // coup porté à un zombie
        this.burst(0.1, { freq: 400 * r, q: 1.5, vol: 0.5 });
        this.tone(110 * r, 0.12, { type: 'triangle', vol: 0.4, slide: -40 });
        break;
      case 'zdie':
        this.tone(120, 0.9, { type: 'sawtooth', vol: 0.08, slide: -80, attack: 0.05 });
        this.burst(0.3, { freq: 250, q: 1, vol: 0.3, delay: 0.1 });
        break;
      case 'infect':
        [440, 415, 392, 349].forEach((f, i) =>
          this.tone(f, 0.3, { type: 'sine', vol: 0.18, delay: i * 0.12 }));
        break;
      case 'heal':
        [523, 784, 1047].forEach((f, i) =>
          this.tone(f, 0.3, { type: 'sine', vol: 0.2, delay: i * 0.08 }));
        break;
      case 'shot':      // coup de feu
        this.burst(0.22, { freq: 1800 * r, q: 0.7, vol: 0.55 });
        this.burst(0.35, { freq: 250, q: 0.8, type: 'lowpass', vol: 0.6 });
        this.tone(90 * r, 0.18, { type: 'triangle', vol: 0.45, slide: -50 });
        break;
      case 'shotgun':
        this.burst(0.35, { freq: 1200 * r, q: 0.6, vol: 0.65 });
        this.burst(0.5, { freq: 180, q: 0.7, type: 'lowpass', vol: 0.8 });
        this.tone(70 * r, 0.25, { type: 'triangle', vol: 0.5, slide: -40 });
        this.burst(0.06, { freq: 2500, q: 5, vol: 0.25, delay: 0.45 });   // pompe
        this.burst(0.06, { freq: 2200, q: 5, vol: 0.25, delay: 0.58 });
        break;
      case 'empty':     // chargeur vide
        this.burst(0.03, { freq: 3500, q: 6, vol: 0.3 });
        this.tone(1400, 0.04, { type: 'square', vol: 0.05 });
        break;
      case 'swish':     // coup de mêlée dans le vide
        this.burst(0.12, { freq: 1400 * r, q: 1.2, vol: 0.25 });
        break;
      case 'click':
        this.tone(900, 0.05, { type: 'sine', vol: 0.15 });
        break;
      case 'step':
        this.burst(0.05, { freq: 350 * r, q: 1, type: 'lowpass', vol: 0.12 });
        break;
    }
  },

  // ---------- Musique d'ambiance sombre (générée à l'infini) ----------
  startMusic() {
    // Notes graves de la mineur, accords lents et lourds
    const scale = [110, 130.8, 146.8, 164.8, 196, 220, 261.6];
    const chords = [[55, 82.4], [49, 73.4], [43.65, 65.4], [41.2, 61.7]];
    let beat = 0;
    const tick = () => {
      if (beat % 8 === 0) {
        const chord = chords[(beat / 8) % chords.length];
        for (const f of chord) this.tone(f, 7, { type: 'triangle', vol: 0.16, attack: 2, out: this.music });
      }
      if (Math.random() < 0.3) {
        const f = scale[Math.floor(Math.random() * scale.length)];
        this.tone(f, 2.2, { type: 'sine', vol: 0.1, attack: 0.05, out: this.music });
      }
      beat++;
    };
    this.musicTimer = setInterval(tick, 850);
    this.startWind();
  },

  // Vent continu qui monte et descend
  startWind() {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 450;
    filter.Q.value = 0.8;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.05;

    // Oscillateurs très lents qui font varier le souffle
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoFreq = this.ctx.createGain();
    lfoFreq.gain.value = 250;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 0.035;
    lfo.connect(lfoFreq);
    lfoFreq.connect(filter.frequency);
    lfo.connect(lfoGain);
    lfoGain.connect(gain.gain);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfx);
    src.start();
    lfo.start();
  },
};

// Active le son au premier clic ou à la première touche.
window.addEventListener('pointerdown', () => Sound.init());
window.addEventListener('keydown', () => Sound.init());
