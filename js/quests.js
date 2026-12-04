// ============================================================
//  Quêtes des PNJ (les textes et récompenses sont dans npcs.js).
//  QuestBook : avancement de chaque PNJ (sauvegardé ; en coop,
//  c'est celui de l'hôte, partagé par l'équipe).
//  QuestDialog : la fenêtre de discussion avec un PNJ.
// ============================================================
const HARVEST_TEXT = {
  trees: ['Abattre', 'arbre mort', 'arbres morts'],
  debris: ['Fouiller', 'tas de débris', 'tas de débris'],
  wrecks: ['Démonter', 'épave de voiture', 'épaves de voiture'],
  ruins: ['Abattre', 'mur en ruine', 'murs en ruine'],
  zombies: ['Éliminer', 'zombie', 'zombies'],
  rocks: ['Casser', 'rocher', 'rochers'],
  copperVeins: ['Exploiter', 'filon de cuivre', 'filons de cuivre'],
  ironVeins: ['Exploiter', 'filon de fer', 'filons de fer'],
  silverVeins: ['Exploiter', 'filon d’argent', 'filons d’argent'],
  goldVeins: ['Exploiter', 'filon d’or', 'filons d’or'],
  bushes: ['Cueillir', 'buisson', 'buissons'],
  safes: ['Forcer', 'coffre-fort', 'coffres-forts'],
};

const resText = (res) => Object.keys(res)
  .map((k) => `${res[k]} ${RESOURCES[k].icon}`).join('  ');

class QuestBook {
  constructor() {
    this.state = {};      // id du PNJ -> { step, active, progress }
    this.completed = 0;   // nombre de quêtes terminées
    for (const n of NPCS) this.state[n.id] = { step: 0, active: false, progress: 0 };
  }

  serialize() {
    return JSON.parse(JSON.stringify({ s: this.state, completed: this.completed }));
  }

  load(data) {
    if (!data) return;
    for (const id in data.s || {}) {
      if (!this.state[id]) continue;
      Object.assign(this.state[id], data.s[id]);
      // Si une quête a été retirée du jeu, on reste sur la dernière
      this.state[id].step = Math.min(this.state[id].step, NPC_BY_ID[id].quests.length);
    }
    this.completed = data.completed || 0;
  }

  quest(id) {
    return NPC_BY_ID[id].quests[this.state[id].step] || null;
  }

  // Progression de l'objectif : { have, need }
  progress(id, game) {
    const q = this.quest(id), st = this.state[id];
    if (!q) return { have: 0, need: 0 };
    const g = q.goal;
    if (g.type === 'harvest') return { have: Math.min(st.progress, g.count), need: g.count };
    if (g.type === 'base') return { have: Math.min(game.base.level, g.level), need: g.level };
    // deliver : on compte chaque ressource demandée
    let have = 0, need = 0;
    for (const k in g.res) { need += g.res[k]; have += Math.min(game.player.inventory[k] || 0, g.res[k]); }
    return { have, need };
  }

  isComplete(id, game) {
    const p = this.progress(id, game);
    return p.need > 0 && p.have >= p.need;
  }

  status(id, game) {
    const st = this.state[id];
    if (!this.quest(id)) return 'done';
    if (!st.active) return 'available';
    return this.isComplete(id, game) ? 'ready' : 'active';
  }

  // Texte de l'objectif, avec l'avancement
  goalText(id, game) {
    const q = this.quest(id);
    if (!q) return '';
    const g = q.goal, p = this.progress(id, game);
    if (g.type === 'harvest') {
      const [verb, one, many] = HARVEST_TEXT[g.stat];
      return `${verb} ${g.count} ${g.count > 1 ? many : one} (${p.have}/${p.need})`;
    }
    if (g.type === 'base') return `Améliorer la base : ${BASE_LEVELS[g.level - 1].name} (niv. ${p.have}/${p.need})`;
    const parts = Object.keys(g.res).map((k) =>
      `${Math.min(game.player.inventory[k] || 0, g.res[k])}/${g.res[k]} ${RESOURCES[k].icon}`);
    return `Apporter ${parts.join('  ')}`;
  }

  // Parler au PNJ : accepte ou rend la quête. Renvoie l'évènement ou null.
  // (en solo ou par l'hôte en coop)
  interact(id, game) {
    const st = this.state[id], q = this.quest(id);
    if (!q) return null;
    const step = st.step;
    if (!st.active) {
      st.active = true;
      st.progress = 0;
      return { kind: 'accept', step };
    }
    if (!this.isComplete(id, game)) return null;

    const inv = game.player.inventory;
    if (q.goal.type === 'deliver') for (const k in q.goal.res) inv[k] -= q.goal.res[k];
    for (const k in q.reward) inv[k] = (inv[k] || 0) + q.reward[k];
    this.completed++;
    st.active = false;
    st.progress = 0;
    if (!q.repeat) st.step++;
    return { kind: 'done', step };
  }

  // Un objet a été détruit : avance les quêtes de récolte.
  // Renvoie les PNJ dont la quête vient d'être remplie.
  onHarvest(stat) {
    const ready = [];
    for (const n of NPCS) {
      const st = this.state[n.id], q = this.quest(n.id);
      if (!q || !st.active || q.goal.type !== 'harvest' || q.goal.stat !== stat) continue;
      if (st.progress >= q.goal.count) continue;
      st.progress++;
      if (st.progress === q.goal.count) ready.push(n.id);
    }
    return ready;
  }

  // Quêtes en cours (pour l'interface)
  activeList(game) {
    return NPCS.filter((n) => this.state[n.id].active && this.quest(n.id)).map((n) => ({
      npc: n, title: this.quest(n.id).title,
      goal: this.goalText(n.id, game), ready: this.isComplete(n.id, game),
    }));
  }
}

// ------------------------------------------------------------
//  Fenêtre de discussion
// ------------------------------------------------------------
class QuestDialog {
  constructor(game) {
    this.game = game;
    this.npc = null;
    this.el = document.getElementById('dialog');
    this.who = this.el.querySelector('.who');
    this.say = this.el.querySelector('.say');
    this.box = this.el.querySelector('.quest');
    this.mainBtn = this.el.querySelector('[data-dlg="main"]');
    this.el.querySelector('[data-dlg="close"]').addEventListener('click', () => { Sound.play('click'); this.close(); });
    this.mainBtn.addEventListener('click', (e) => { e.currentTarget.blur(); this.primary(false); });
    this.healBtn = this.el.querySelector('[data-dlg="heal"]');
    this.healBtn.addEventListener('click', (e) => { e.currentTarget.blur(); this.game.healPlayer(); });
    this.box.addEventListener('click', (e) => {
      const b = e.target.closest('[data-buy]');
      if (b) { b.blur(); this.game.buyLoot(b.dataset.buy); }
    });
    this.lastHtml = '';
  }

  // Henri le docteur soigne les blessures et l'infection
  get canHeal() {
    const h = this.game.health;
    return !!this.npc && this.npc.id === 'henri' && (h.infected || h.hp < HEALTH.max);
  }

  get isOpen() { return !!this.npc; }

  open(npc) {
    this.npc = npc;
    this.el.classList.remove('hidden');
    this.lastHtml = '';
    this.render();
    Sound.play('click');
  }

  close() {
    this.npc = null;
    this.el.classList.add('hidden');
  }

  // Bouton principal (ou touche E) : accepter / rendre / au revoir
  primary(healFirst = true) {
    if (!this.npc) return;
    if (healFirst && this.canHeal) { this.game.healPlayer(); return; }   // E : se faire soigner d'abord
    const status = this.game.quests.status(this.npc.id, this.game);
    if (status === 'available' || status === 'ready') this.game.questAction(this.npc.id);
    else if (status === 'done') this.close();
    else Sound.play('deny');
  }

  // Met à jour le contenu (appelé chaque image tant que c'est ouvert)
  render() {
    if (!this.npc) return;
    const g = this.game, d = this.npc.data, id = this.npc.id;
    const book = g.quests, q = book.quest(id), status = book.status(id, g);

    let say, btn, quest = '';
    if (status === 'done') {
      say = d.bye;
      btn = 'Au revoir';
    } else {
      const head = `<div class="q-title">${q.repeat ? '🔁' : '📜'} ${q.title}</div>`;
      const goal = `<div>Objectif : ${book.goalText(id, g)}</div>`;
      const reward = `<div class="q-reward">Récompense : ${resText(q.reward)}</div>`;
      quest = head + goal + reward;
      if (status === 'available') {
        say = book.state[id].step === 0 ? `${d.hello} ${q.text}` : q.text; // première rencontre
        btn = '[E] Accepter';
      } else if (status === 'ready') {
        say = 'Parfait, c’est exactement ce qu’il me fallait !';
        btn = q.goal.type === 'deliver' ? `[E] Donner ${resText(q.goal.res)}` : '[E] Rendre la quête';
      } else {
        say = 'Alors, ça avance ? Reviens me voir quand c’est fait.';
        btn = 'Pas encore terminé';
      }
    }

    // Victor : boutique des butins rares (très cher : le farm reste plus rentable)
    if (id === 'victor') {
      const ok = Choice.has(g, LOOT.price);
      quest += `<div class="q-title" style="margin-top:8px">🛒 Butins rares · ${Choice.costText(LOOT.price)} pièce</div><div class="shop">`
        + Object.keys(RESOURCES).filter((k) => RESOURCES[k].loot).map((k) =>
          `<button class="small${ok ? '' : ' disabled'}" data-buy="${k}" title="${RESOURCES[k].name}">${RESOURCES[k].icon} ${RESOURCES[k].name} (${g.player.inventory[k] || 0})</button>`).join(' ')
        + '</div>';
    }

    // Henri : soin gratuit si on est blessé ou infecté
    const heal = this.canHeal, infected = g.health.infected;
    if (heal) {
      say = infected
        ? 'Tu as été mordu… Cette fièvre, c’est l’infection. Laisse-moi te soigner, vite !'
        : 'Tu es blessé. Approche, je vais te recoudre.';
      btn = btn.replace('[E] ', '');
    }
    const healText = '[E] 💉 Me soigner';

    const html = `${d.name}|${say}|${quest}|${btn}|${status}|${heal}|${infected}`;
    if (html === this.lastHtml) return;
    this.healBtn.classList.toggle('hidden', !heal);
    this.healBtn.textContent = healText;
    this.lastHtml = html;
    this.who.innerHTML = `${d.name} <small>${d.title}</small>`;
    this.who.style.color = d.marker;
    this.say.textContent = `« ${say} »`;
    this.box.innerHTML = quest;
    this.box.classList.toggle('hidden', !quest);
    this.mainBtn.textContent = btn;
    this.mainBtn.classList.toggle('disabled', status === 'active');
    this.mainBtn.classList.toggle('ready', status === 'ready' && !heal);
  }
}
