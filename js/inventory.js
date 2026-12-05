// ============================================================
//  Écran d'inventaire (touche I, établi, coffre) et barre
//  d'objets en bas de l'écran.
//
//  Dans l'inventaire (comme Minecraft) :
//   - clic gauche   : prendre / poser / échanger une pile
//   - clic droit    : prendre la moitié / poser un seul objet
//   - Maj + clic    : envoyer la pile de l'autre côté
//                     (barre <-> sac, sac <-> coffre, tenue)
//   - touches 1 à 9 : échanger la case survolée avec la case
//                     de la barre d'objets
//   - poubelle      : détruit la pile tenue à la souris
// ============================================================
class InventoryScreen {
  constructor(game) {
    this.game = game;
    const $ = (id) => document.getElementById(id);
    this.el = $('inventory-screen');
    this.chestBox = $('inv-chest');
    this.chestCells = $('inv-chest-cells');
    this.mainCells = $('inv-main');
    this.hotCells = $('inv-hot');
    this.armorEl = $('inv-armor');
    this.extraEl = $('inv-extra');
    this.stats = $('inv-stats');
    this.statGrid = $('inv-statgrid');
    this.craftTitle = $('inv-craft-title');
    // Onglets de la colonne de gauche : Personnage / Talents
    this.leftTab = 'char';
    this.ttab = 'general';
    this.talentsEl = $('inv-talents');
    $('inv-left').addEventListener('click', (e) => {
      const b = e.target.closest('[data-ltab],[data-ttab],[data-talent]');
      if (!b || b.disabled) return;
      b.blur();
      if (b.dataset.ltab) this.leftTab = b.dataset.ltab;
      else if (b.dataset.ttab) this.ttab = b.dataset.ttab;
      else if (this.game.jobs.learn(b.dataset.talent)) {
        Sound.play('upgrade');
        Save.save(this.game);
      } else Sound.play('deny');
      Sound.play('click');
      this.render(true);
    });
    this.craft = $('inv-craft');
    this.jobsEl = $('inv-jobs');
    this.tabsEl = $('inv-ltabs');
    this.charEl = $('inv-char');
    this.cursorEl = $('inv-cursor');
    this.tipEl = $('inv-tip');
    this.pickupBtn = $('inv-pickup');
    this.chest = null;     // coffre ouvert (ou null)
    this.hover = null;     // case survolée { box, i }
    this.mouse = { x: 0, y: 0 };
    this.last = {};
    this.timer = 0;

    // Cases : on agit dès l'appui (plus réactif qu'un clic)
    this.el.addEventListener('mousedown', (e) => {
      const c = e.target.closest('[data-box]');
      if (!c) return;
      e.preventDefault();
      this.onCell(c.dataset.box, c.dataset.i, e.button, e.shiftKey);
    });
    this.el.addEventListener('contextmenu', (e) => e.preventDefault());
    this.el.addEventListener('mousemove', (e) => {
      this.mouse = { x: e.clientX, y: e.clientY };
      const c = e.target.closest('[data-box]');
      this.hover = c ? { box: c.dataset.box, i: c.dataset.i } : null;
      this.placeFloating();
    });
    this.el.addEventListener('mouseleave', () => { this.hover = null; this.placeFloating(); });

    // Boutons (atelier, fermer, ramasser le coffre)
    this.el.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || b.disabled) return;
      b.blur();
      const g = this.game;
      if (b.dataset.craft) g.craft(b.dataset.craft);
      else if (b.dataset.inv === 'close') g.closeInventory();
      else if (b.dataset.inv === 'pickup' && this.chest) g.pickupChest(this.chest);
      this.render(true);
    });
  }

  get gear() { return this.game.gear; }

  open(chest = null, bench = false) {
    this.chest = chest;
    this.bench = bench;
    this.hover = null;
    this.render(true);
  }

  // Fermeture : la pile tenue à la souris retourne dans le sac (ou dans le coffre)
  close() {
    const gear = this.gear;
    if (gear.cursor) {
      this.edit(() => {
        const cur = gear.cursor;
        gear.cursor = null;
        let left = gear.inv.addStack(cur, gear.order(cur.id));
        if (left && this.chest) left = this.chest.slots.add(cur.id, left);
        if (left) gear.extra[cur.id] = (gear.extra[cur.id] || 0) + left;
      });
    }
    this.chest = null;
    this.hover = null;
    this.tipEl.classList.add('hidden');
    this.cursorEl.classList.add('hidden');
  }

  update(dt) {
    // Touches 1-9 sur une case survolée : échange avec la barre d'objets
    const input = this.game.input;
    for (let k = 1; k <= HOTBAR; k++) {
      if (!input.wasPressed('Digit' + k, 'Numpad' + k)) continue;
      const h = this.hover;
      if (h && (h.box === 'inv' || h.box === 'chest') && !(h.box === 'inv' && +h.i === k - 1)) {
        this.edit(() => {
          const a = this.get(h.box, h.i), b = this.get('inv', k - 1);
          this.set(h.box, h.i, b);
          this.set('inv', k - 1, a);
        });
      } else if (!h) {
        this.gear.select(k - 1);
        this.render(true);
      }
    }
    this.timer -= dt;
    if (this.timer <= 0) { this.timer = 0.3; this.render(); }
  }

  // ---------- Accès aux cases ----------
  // box : 'inv' (0-35), 'chest' (0-26), 'armor' (gloves/boots/bag)
  get(box, i) {
    if (box === 'inv') return this.gear.inv.s[i];
    if (box === 'chest') return this.chest ? this.chest.slots.s[i] : null;
    if (box === 'armor') {
      const id = this.gear.armor[i], d = this.gear.armorDur[i];
      return id ? (d != null ? { id, n: 1, d } : { id, n: 1 }) : null;
    }
    return null;
  }

  set(box, i, st) {
    const v = st && st.n > 0 ? st : null;
    if (box === 'inv') this.gear.inv.s[i] = v;
    else if (box === 'chest' && this.chest) this.chest.slots.s[i] = v;
    else if (box === 'armor') {
      this.gear.armor[i] = v ? v.id : null;
      if (v && v.d != null) this.gear.armorDur[i] = v.d; else delete this.gear.armorDur[i];
    }
  }

  accepts(box, i, id) {
    if (box === 'armor') return slotAccepts(i, id);
    return box === 'inv' || (box === 'chest' && !!this.chest);
  }

  // ---------- Clics ----------
  onCell(box, i, button, shift) {
    const gear = this.gear;
    if (box === 'trash') {
      if (gear.cursor && button === 0) {
        this.edit(() => { gear.cursor = null; });
        Sound.play('deny');
      }
      return;
    }
    if (box === 'extra') { this.edit(() => this.takeExtra(i)); return; }
    this.edit(() => {
      if (shift && button === 0) this.quickMove(box, i);
      else if (button === 2) this.rightClick(box, i);
      else if (button === 0) this.leftClick(box, i);
    });
    Sound.play('click');
  }

  leftClick(box, i) {
    const gear = this.gear, cur = gear.cursor, st = this.get(box, i);
    if (!cur) {
      if (st) { gear.cursor = { ...st }; this.set(box, i, null); }
      return;
    }
    if (!this.accepts(box, i, cur.id)) return;
    const max = box === 'armor' ? 1 : itemMax(cur.id);
    if (!st) {
      const k = Math.min(cur.n, max);
      this.set(box, i, { ...cur, n: k });
      cur.n -= k;
    } else if (st.id === cur.id) {
      const k = Math.min(cur.n, max - st.n);
      st.n += k;
      cur.n -= k;
      this.set(box, i, st);
    } else if (cur.n <= max) {   // échange
      this.set(box, i, { ...cur });
      gear.cursor = { ...st };
      return;
    }
    if (cur.n <= 0) gear.cursor = null;
  }

  rightClick(box, i) {
    const gear = this.gear, cur = gear.cursor, st = this.get(box, i);
    if (!cur) {
      if (st) {
        const k = Math.ceil(st.n / 2);
        gear.cursor = { ...st, n: k };
        st.n -= k;
        this.set(box, i, st);
      }
      return;
    }
    if (!this.accepts(box, i, cur.id)) return;
    const max = box === 'armor' ? 1 : itemMax(cur.id);
    if (!st) {
      this.set(box, i, { ...cur, n: 1 });
      cur.n--;
    } else if (st.id === cur.id && st.n < max) {
      st.n++;
      cur.n--;
      this.set(box, i, st);
    }
    if (cur.n <= 0) gear.cursor = null;
  }

  // Maj + clic : la pile part de l'autre côté
  quickMove(box, i) {
    const gear = this.gear, st = this.get(box, i);
    if (!st) return;
    const it = ITEMS[st.id];
    let left = st.n;
    if (box === 'armor' || box === 'chest') {
      left = gear.inv.addStack(st, gear.order(st.id));
    } else if (it.kind === 'gear' && gear.equipSlotFor(st.id)) {
      this.set('armor', gear.equipSlotFor(st.id), st);
      left = 0;
    } else if (this.chest) {
      left = this.chest.slots.addStack(st);
    } else {
      left = gear.inv.addStack(st, +i < HOTBAR ? MAIN_IDX : HOT_IDX);
    }
    this.set(box, i, left ? { id: st.id, n: left } : null);
  }

  // Réserve : prendre une pile à la souris
  takeExtra(id) {
    const gear = this.gear, have = gear.extra[id] || 0;
    if (!have || (gear.cursor && gear.cursor.id !== id)) return;
    const n0 = gear.cursor ? gear.cursor.n : 0;
    const k = Math.min(have, itemMax(id) - n0);
    if (k <= 0) return;
    gear.cursor = { id, n: n0 + k };
    gear.extra[id] -= k;
    if (!gear.extra[id]) delete gear.extra[id];
  }

  // Applique un changement, puis prévient l'équipe en coop
  // (ressources d'équipe mises dans un coffre / jetées, contenu du coffre).
  edit(fn) {
    const g = this.game;
    const snap = () => Object.fromEntries(Object.keys(RESOURCES).map((k) => [k, this.gear.count(k)]));
    const before = g.coop ? snap() : null;
    const chestBefore = g.coop && this.chest ? JSON.stringify(this.chest.slots.serialize()) : null;
    fn();
    if (g.coop) {
      const after = snap(), d = {};
      let any = false;
      for (const k in after) if (after[k] !== before[k]) { d[k] = after[k] - before[k]; any = true; }
      const changed = this.chest && JSON.stringify(this.chest.slots.serialize()) !== chestBefore;
      if (any || changed) g.chests.syncEdit(changed ? this.chest : null, any ? d : null);
    }
    this.render(true);
  }

  // ---------- Affichage ----------
  cell(box, i, st, cls = '', label = '') {
    const it = st && ITEMS[st.id];
    return `<div class="cell${cls}" data-box="${box}" data-i="${i}">${label}`
      + (it ? `<span class="ic">${it.img || it.icon}</span>${st.n > 1 ? `<b>${st.n}</b>` : ''}${durBar(st)}` : '') + '</div>';
  }

  // Pile à la souris + bulle d'info de la case survolée
  placeFloating() {
    const gear = this.gear, { x, y } = this.mouse;
    const cur = gear.cursor;
    this.cursorEl.classList.toggle('hidden', !cur);
    if (cur) {
      const html = `<span class="ic">${ITEMS[cur.id].img || ITEMS[cur.id].icon}</span>${cur.n > 1 ? `<b>${cur.n}</b>` : ''}`;
      if (this.cursorEl.innerHTML !== html) this.cursorEl.innerHTML = html;
      this.cursorEl.style.left = (x - 23) + 'px';
      this.cursorEl.style.top = (y - 23) + 'px';
    }
    const h = this.hover;
    let tip = '';
    if (h && !cur) {
      if (h.box === 'trash') tip = '<b>🗑️ Poubelle</b><span>Pose une pile ici pour la détruire</span>';
      else if (h.box === 'extra') tip = `<b>${ITEMS[h.i].img || ITEMS[h.i].icon} ${ITEMS[h.i].name}</b><span>Réserve : clique pour reprendre une pile</span>`;
      else {
        const st = this.get(h.box, h.i);
        if (st) {
          const it = ITEMS[st.id], g = GEAR[st.id];
          const use = this.gear.useLabel(st.id);
          tip = `<b>${it.img || it.icon} ${it.name}${st.n > 1 ? ` ×${st.n}` : ''}</b><span>${it.desc || ''}${tierNote(st.id)}</span>`
            + (maxDur(st.id) ? `<em>🔧 Usure : ${durOf(st)} / ${maxDur(st.id)}</em>` : '')
            + (g && g.slot ? `<em>${GEAR_SLOTS[g.slot].name}</em>` : '')
            + (use ? `<em>En main : [R] ${use}</em>` : '');
        } else if (h.box === 'armor') {
          tip = `<b>${GEAR_SLOTS[h.i].icon} ${GEAR_SLOTS[h.i].name}</b><span>${WEAPON_SLOTS.includes(h.i)
            ? 'Arme équipée : utilisée quand tu n’en tiens pas en main' : 'Emplacement vide · Maj + clic sur un objet pour l’équiper'}</span>`;
        }
      }
    }
    this.tipEl.classList.toggle('hidden', !tip);
    if (tip) {
      if (this.tipEl.innerHTML !== tip) this.tipEl.innerHTML = tip;
      this.tipEl.style.left = Math.min(x + 18, window.innerWidth - 280) + 'px';
      this.tipEl.style.top = Math.min(y + 18, window.innerHeight - 110) + 'px';
    }
  }

  // Met une partie à jour seulement si elle a changé
  put(el, key, html) {
    if (this.last[key] === html) return;
    this.last[key] = html;
    el.innerHTML = html;
  }

  render(force = false) {
    const g = this.game, gear = this.gear, inv = g.player.inventory;
    if (force) this.last = {};

    // Coffre ouvert
    this.chestBox.classList.toggle('hidden', !this.chest);
    if (this.chest) {
      this.put(this.chestCells, 'chest', this.chest.slots.s.map((st, i) => this.cell('chest', i, st)).join(''));
      this.pickupBtn.disabled = !this.chest.slots.isEmpty();
      this.pickupBtn.title = this.chest.slots.isEmpty() ? '' : 'Vide d’abord le coffre';
    }

    // Sac et barre d'objets
    this.put(this.mainCells, 'main', MAIN_IDX.map((i) => this.cell('inv', i, gear.inv.s[i])).join(''));
    this.put(this.hotCells, 'hot', HOT_IDX.map((i) => this.cell('inv', i, gear.inv.s[i],
      i === gear.sel ? ' sel' : '', `<i class="num">${i + 1}</i>`)).join(''));

    // Réserve (ce qui ne rentre pas dans les cases)
    const extra = Object.keys(gear.extra).filter((k) => gear.extra[k] > 0);
    this.put(this.extraEl, 'extra', extra.length
      ? '<h3>📦 Réserve</h3><p class="note-small">Ne rentre pas dans ton sac : clique pour reprendre (fais de la place ou pose un coffre).</p><div class="extra-row">'
        + extra.map((k) => `<div class="chip" data-box="extra" data-i="${k}">${ITEMS[k].img || ITEMS[k].icon} <b>${gear.extra[k]}</b></div>`).join('') + '</div>'
      : '');

    // Personnage : mannequin entouré de ses emplacements d'équipement
    const eq = (k) => {
      const id = gear.armor[k];
      const c = id ? this.cell('armor', k, this.get('armor', k))
        : `<div class="cell ph" data-box="armor" data-i="${k}"><span class="ic">${GEAR_SLOTS[k].icon}</span></div>`;
      return `<div class="eq">${c}<small>${GEAR_SLOTS[k].name}</small></div>`;
    };
    const onBody = (k, cls) => (gear.armor[k] ? `<span class="on-body ${cls}">${ITEMS[gear.armor[k]].icon}</span>` : '');
    const held = gear.heldId;
    this.put(this.armorEl, 'armor', `
      <div class="doll">
        <div class="doll-col">${['head', 'chest', 'legs', 'boots'].map(eq).join('')}</div>
        <div class="doll-fig">
          <svg viewBox="0 0 100 200" aria-hidden="true"><defs><linearGradient id="dollg" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#5d6b7c"/><stop offset="1" stop-color="#2d3642"/></linearGradient></defs>
            <circle cx="50" cy="24" r="15" fill="url(#dollg)"/>
            <path d="M30 44 Q50 38 70 44 L78 96 L70 98 L66 64 L66 110 L34 110 L34 64 L30 98 L22 96 Z" fill="url(#dollg)"/>
            <path d="M34 110 L66 110 L64 186 L53 186 L50 124 L47 186 L36 186 Z" fill="url(#dollg)"/></svg>
          ${onBody('head', 'b-head')}${onBody('chest', 'b-chest')}${onBody('ring', 'b-ring')}${onBody('gloves', 'b-hand')}
          ${onBody('legs', 'b-legs')}${onBody('boots', 'b-feet')}${onBody('bag', 'b-bag')}
          ${held ? `<span class="on-body b-held" title="En main">${ITEMS[held].icon}</span>` : ''}
          <div class="doll-name">${(typeof Profile !== 'undefined' && Profile.exists && Profile.name) || g.stats.heir || 'Survivant'}</div>
        </div>
        <div class="doll-col">${['ring', 'gloves', 'bag'].map(eq).join('')}</div>
      </div>
      <div class="doll-weapons">${WEAPON_SLOTS.map(eq).join('')}</div>`);
    const S = gear.stats();
    this.put(this.statGrid, 'statgrid', Object.keys(STATS).map((k) =>
      `<div class="stat${S[k] ? '' : ' zero'}"><span>${STATS[k].icon}</span><small>${STATS[k].name}</small><b>${S[k]}</b></div>`).join(''));

    // Statistiques
    const base = g.base.data;
    const dmg = (stat) => base.harvestPower + gear.powerFor(stat);
    const speed = Math.round((base.speedBonus * gear.speed - 1) * 100);
    const gun = gear.weaponIn('gun');
    this.put(this.stats, 'stats', `
      <div><span>Dégâts (arbres)</span><b>${dmg('trees')}</b></div>
      <div><span>Dégâts (débris, épaves, ruines)</span><b>${dmg('debris')}</b></div>
      <div><span>Dégâts (rochers, filons)</span><b>${dmg('ironVeins')}</b></div>
      <div><span>Dégâts (zombies, touche E)</span><b>${g.meleeDamage()}</b></div>
      <div><span>Arme à feu (touche F)</span><b>${gun ? `${gun.weapon.dmg} dégâts · ${gun.weapon.range} cases` : 'aucune'}</b></div>
      <div><span>Munitions</span><b>${gear.ammo} 🔹</b></div>
      <div><span>Vitesse</span><b>+${speed} %</b></div>
      <div><span>Cadence de frappe</span><b>+${Math.round(gear.haste * 100)} %</b></div>
      <div><span>Ressource bonus</span><b>${Math.round(gear.luck * 100)} %</b></div>`);

    // Atelier : munitions, nourriture et coffre, puis armes, puis le reste
    const cost = (c) => Object.keys(c).map((k) => {
      const ok = (inv[k] || 0) >= c[k];
      return `<span class="${ok ? '' : 'missing'}">${c[k]} ${RESOURCES[k].img}</span>`;
    }).join(' ');
    const rank = (id) => (!GEAR[id].slot ? 0 : GEAR[id].weapon ? 1 : 2);
    this.craftTitle.textContent = this.bench ? '🔨 Établi' : '🛠️ Fabrication de base';
    this.put(this.craft, 'craft', (g.coop ? '<p class="note-small" style="margin:0 0 8px">Ressources partagées avec l’équipe</p>' : '')
      + (this.bench ? '' : '<p class="note-small" style="margin:0 0 8px">🔨 Ici, seulement l’essentiel. Tout le reste se fabrique à l’<b>établi</b>, dans ta base.</p>')
      + Object.keys(GEAR).filter((id) => GEAR[id].cost && (this.bench || BASIC_CRAFT.includes(id)) && (!GEAR[id].slot || !gear.has(id)))
        .sort((a, b) => rank(a) - rank(b)).map((id) => {
          const it = GEAR[id], block = gear.craftBlock(id, g);
          const soft = block === 'Pas assez de ressources' || block === 'Inventaire plein';
          return `<div class="recipe${block ? ' locked' : ''}"><div class="card-icon">${it.icon}</div>
            <div class="recipe-text"><b>${it.name}</b><span>${it.desc}${tierNote(id)}</span>
            <span>${cost(it.cost)}${it.base ? ` · base niv. ${it.base}` : ''}</span></div>
            <button class="small" data-craft="${id}" ${block ? `disabled title="${block}"` : ''}>${block && !soft ? '🔒' : 'Fabriquer'}</button></div>`;
        }).join(''));

    this.put(this.jobsEl, 'jobs', g.jobs ? g.jobs.html() : '');
    // Onglets Personnage / Talents
    const jb = g.jobs, pts = jb ? ['general', ...Object.keys(JOBS)].reduce((s, t) => s + Math.max(0, jb.points(t)), 0) : 0;
    this.put(this.tabsEl, 'ltabs', `<button class="ltab${this.leftTab === 'char' ? ' on' : ''}" data-ltab="char">🧍 Personnage</button>`
      + `<button class="ltab${this.leftTab === 'talents' ? ' on' : ''}" data-ltab="talents">⭐ Talents${pts ? ` <i>${pts}</i>` : ''}</button>`);
    this.charEl.classList.toggle('hidden', this.leftTab !== 'char');
    this.talentsEl.classList.toggle('hidden', this.leftTab !== 'talents');
    if (this.leftTab === 'talents' && jb) this.put(this.talentsEl, 'talents', jb.talentsHtml(this.ttab));
    this.placeFloating();
  }
}

// ------------------------------------------------------------
//  Barre d'objets en bas de l'écran (pendant le jeu)
// ------------------------------------------------------------
class HotbarHud {
  constructor(game) {
    this.game = game;
    this.el = document.getElementById('hotbar');
    this.row = this.el.querySelector('.hb-row');
    this.nameEl = document.getElementById('hotbar-name');
    this.last = '';
    this.lastHeld = undefined;
    this.nameT = 0;
  }

  show(on) { this.el.classList.toggle('hidden', !on); }

  update(dt) {
    const gear = this.game.gear;
    const key = gear.sel + '|' + HOT_IDX.map((i) => { const st = gear.inv.s[i]; return st ? st.id + st.n + ':' + (st.d != null ? st.d : '') : ''; }).join(',');
    if (key !== this.last) {
      this.last = key;
      this.row.innerHTML = HOT_IDX.map((i) => {
        const st = gear.inv.s[i], it = st && ITEMS[st.id];
        return `<div class="cell${i === gear.sel ? ' sel' : ''}"><i class="num">${i + 1}</i>`
          + (it ? `<span class="ic">${it.img || it.icon}</span>${st.n > 1 ? `<b>${st.n}</b>` : ''}${durBar(st)}` : '') + '</div>';
      }).join('');
    }
    // Nom de l'objet en main, affiché un instant quand il change
    const held = gear.heldId;
    if (held !== this.lastHeld) {
      const first = this.lastHeld === undefined;
      this.lastHeld = held;
      const use = gear.useLabel(held);
      this.nameEl.innerHTML = held ? `${ITEMS[held].name}${use ? ` <span class="key">[R] ${use}</span>` : ''}` : 'Mains vides';
      this.nameT = first ? 0 : 2;
    }
    if (this.nameT > 0) this.nameT -= dt;
    this.nameEl.style.opacity = this.nameT > 0 ? Math.min(1, this.nameT * 2).toFixed(2) : 0;
  }
}
