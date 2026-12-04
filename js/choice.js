// ============================================================
//  Fenêtre de choix (factions, dilemmes moraux…).
//
//  game.choice.open({ title, text, options: [{ label, cost, fn }], cancel })
//  - cost : { wood: 6, food: 3, … } (food = viandes ou poissons) ;
//    l'option est grisée si on n'a pas de quoi payer, et payée
//    automatiquement quand on la choisit. Une clé qui n'est pas une
//    ressource est un objet (ex. antibiotics: 1).
//  - touches 1 à 4 ou clic pour choisir, Échap = cancel() (s'il existe).
//  Le jeu continue derrière (on peut encore bouger, pas agir).
// ============================================================
class Choice {
  constructor(game) {
    this.game = game;
    this.cur = null;
    this.el = document.createElement('div');
    this.el.id = 'choice';
    this.el.className = 'panel hidden';
    document.getElementById('ui').appendChild(this.el);
  }

  get isOpen() { return !!this.cur; }

  // Payer / vérifier un coût (inventaire d'équipe ; food = viandes puis poissons)
  static has(g, cost) {
    const inv = g.player.inventory;
    return Object.entries(cost || {}).every(([k, n]) =>
      (k === 'food' ? (inv.meat || 0) + (inv.fish || 0) : RESOURCES[k] ? inv[k] || 0 : g.gear.count(k)) >= n);
  }
  static pay(g, cost) {
    const inv = g.player.inventory;
    for (const [k, n] of Object.entries(cost || {})) {
      if (k !== 'food' && !RESOURCES[k]) { g.gear.take(k, n); continue; }
      if (k !== 'food') { inv[k] -= n; continue; }
      let need = n;
      for (const f of ['meat', 'fish']) { const m = Math.min(need, inv[f] || 0); inv[f] -= m; need -= m; }
    }
    if (g.coop) Net.api.broadcast({ t: 'inv', inv: { ...inv } });
    g.onGearChanged();
  }
  static costText(cost) {
    return Object.entries(cost || {}).map(([k, n]) => `${n} ${k === 'food' ? '🍖' : RESOURCES[k] ? RESOURCES[k].icon : ITEMS[k].icon}`).join(' ');
  }

  open(c) {
    this.cur = c;
    const g = this.game;
    this.el.innerHTML = '';
    const h = document.createElement('h3'); h.textContent = c.title;
    const p = document.createElement('p'); p.textContent = c.text;
    this.el.append(h, p);
    c.options.forEach((o, k) => {
      const ok = Choice.has(g, o.cost);
      const b = document.createElement('button');
      b.className = 'choice-btn' + (ok ? '' : ' off');
      b.textContent = `${k + 1}. ${o.label}${o.cost ? ` (${Choice.costText(o.cost)})` : ''}`;
      b.addEventListener('click', (e) => { e.currentTarget.blur(); this.pick(k); });
      this.el.appendChild(b);
    });
    if (c.cancel) {
      const s = document.createElement('small'); s.textContent = c.cancelText || '[Échap] partir';
      this.el.appendChild(s);
    }
    this.el.classList.remove('hidden');
    Sound.play('click');
  }

  close() {
    this.cur = null;
    this.el.classList.add('hidden');
  }

  pick(k) {
    const c = this.cur, o = c && c.options[k];
    if (!o) return;
    if (!Choice.has(this.game, o.cost)) {
      Sound.play('deny');
      this.game.ui.toast(`Il te manque de quoi payer : ${Choice.costText(o.cost)}`, '#ff9c9c');
      return;
    }
    this.close();
    if (!c.remote) Choice.pay(this.game, o.cost);   // remote : c'est l'hôte qui paie (voir shared.js)
    o.fn();
  }

  // Appelé chaque image avant le reste du jeu : consomme les touches
  update() {
    if (!this.cur) return;
    const input = this.game.input;
    for (let k = 1; k <= 4; k++) if (input.wasPressed('Digit' + k, 'Numpad' + k)) { this.pick(k - 1); break; }
    if (this.cur && input.wasPressed('Escape')) {
      const c = this.cur;
      this.close();
      if (c.cancel) c.cancel();
    }
    // Trop loin de celui qui parle : on ferme
    if (this.cur && this.cur.at && Math.hypot(this.cur.at.x - this.game.player.x, this.cur.at.y - this.game.player.y) > CONFIG.TILE * 4) {
      const c = this.cur;
      this.close();
      if (c.cancel) c.cancel();
    }
    input.pressedCodes.clear();
    input.pressedKeys.clear();
  }
}
