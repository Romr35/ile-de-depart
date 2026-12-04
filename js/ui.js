// ============================================================
//  Interface (HTML par-dessus la 3D) : inventaire, consignes,
//  messages, mini-carte, aide. Le style est dans index.html.
// ============================================================
// « le facteur zombie », « le coureur », « le zombie »… (l'ancienne vie n'est connue que de l'hôte)
function zombieLabel(z) {
  if (z.life && ZOMBIE_LIVES[z.life]) return 'le ' + ZOMBIE_LIVES[z.life].name;
  if (z.kind && z.type !== 'walker') return 'le ' + z.kind.name.toLowerCase();
  return 'le zombie';
}

class UI {
  constructor(game) {
    this.game = game;
    this.hud = document.getElementById('hud');
    this.prompt = document.getElementById('prompt');
    this.toasts = document.getElementById('toasts');
    this.help = document.getElementById('help');
    this.minimap = document.getElementById('minimap');
    this.helpTimer = 0;
    this.minimapOn = true;
    this.lastHud = '';
    this.lastPrompt = '';
    this.healthEl = document.getElementById('health');
    this.healthNum = this.healthEl.querySelector('.h-num');
    this.healthFill = this.healthEl.querySelector('.h-fill');
    this.healthStatus = this.healthEl.querySelector('.h-status');
    this.healthWeapon = this.healthEl.querySelector('.h-weapon');
    this.hurtEl = document.getElementById('hurt');
    this.fadeEl = document.getElementById('fade');
    this.lastHealth = '';
    document.getElementById('message').classList.add('hidden');
    this.buildMinimap();
  }

  // Affiche ou cache l'interface de jeu (cachée dans les menus).
  setInGame(on) {
    this.hud.classList.toggle('hidden', !on);
    this.healthEl.classList.toggle('hidden', !on);
    if (this.game.hotbar) this.game.hotbar.show(on);
    if (!on) this.hurtEl.style.opacity = 0;
    this.minimap.classList.toggle('hidden', !on || !this.minimapOn);
    this.inGame = on;
    if (!on) {
      this.prompt.classList.add('hidden');
      this.help.classList.add('hidden');
      this.lastPrompt = '';
    }
  }

  // Affiche l'aide quelques secondes (début de partie).
  showHelpFor(seconds) {
    this.help.classList.remove('hidden');
    this.helpTimer = seconds;
  }

  // ---------- Mini-carte ----------
  buildMinimap() {
    const w = this.game.world;
    const s = CONFIG.MINIMAP_SCALE;
    this.mm = document.createElement('canvas');
    this.mm.width = w.w;
    this.mm.height = w.h;
    this.mmCtx = this.mm.getContext('2d');
    this.mmData = this.mmCtx.createImageData(w.w, w.h);
    for (let i = 0; i < w.w * w.h; i++) this.paintMinimapPixel(i);
    this.mmCtx.putImageData(this.mmData, 0, 0);

    this.minimap.width = Math.round(w.w * s);
    this.minimap.height = Math.round(w.h * s);
    this.mapCtx = this.minimap.getContext('2d');
  }

  paintMinimapPixel(i) {
    const w = this.game.world;
    const o = w.objects[i];
    const pc = (this.game.places && this.game.places.tileColor(i))
      || (this.game.survivors && this.game.survivors.tileColor(i))
      || (this.game.factions && this.game.factions.tileColor(i))
      || (this.game.evac && this.game.evac.tileColor(i))
      || (this.game.heritage && this.game.heritage.tileColor(i))
      || (this.game.dog && this.game.dog.tileColor(i));                // chien errant (marron)      // ancien perso zombie (violet)              // aire d'atterrissage (H)      // émissaire d'une faction   // survivant qui attend (vert)   // lieux spéciaux (voir places.js)
    const c = pc || (o ? OBJ_INFO[o].minimap : TILE_INFO[w.tiles[i]].color);
    const d = this.mmData.data;
    d[i * 4] = c[0];
    d[i * 4 + 1] = c[1];
    d[i * 4 + 2] = c[2];
    d[i * 4 + 3] = 255;
  }

  // Fondu au noir (on = true) ou retour à l'image
  fade(on, seconds = 0.25) {
    this.fadeEl.style.transitionDuration = seconds + 's';
    this.fadeEl.style.opacity = on ? 1 : 0;
  }

  // Petit texte à lire (lettre, journal…), fermé par un clic, E ou Échap ou au bout de 25 s
  showNote(title, text) {
    let el = document.getElementById('note');
    if (!el) {
      el = document.createElement('div');
      el.id = 'note';
      el.className = 'panel';
      el.addEventListener('mousedown', () => el.classList.add('hidden'));
      document.getElementById('ui').appendChild(el);
    }
    el.innerHTML = '';
    const h = document.createElement('h3'); h.textContent = title;
    const p = document.createElement('p'); p.textContent = text;
    const s = document.createElement('small'); s.textContent = '(clic pour fermer)';
    el.append(h, p, s);
    el.classList.remove('hidden');
    clearTimeout(this.noteT);
    this.noteT = setTimeout(() => el.classList.add('hidden'), 25000);
  }

  toast(text, color = '#fff') {
    const el = document.createElement('div');
    el.className = 'toast panel';
    el.textContent = text;
    el.style.color = color;
    this.toasts.appendChild(el);
    setTimeout(() => el.remove(), 3000);
    while (this.toasts.children.length > 4) this.toasts.firstChild.remove();
  }

  update(dt, input) {
    const world = this.game.world;
    if (world.changed.length) {
      for (const i of world.changed) this.paintMinimapPixel(i);
      world.changed.length = 0;
      this.mmCtx.putImageData(this.mmData, 0, 0);
    }

    if (this.helpTimer > 0) {
      this.helpTimer -= dt;
      if (this.helpTimer <= 0) this.help.classList.add('hidden');
    }
    if (input.wasKey('h')) { this.help.classList.toggle('hidden'); this.helpTimer = 0; }
    if (input.wasKey('m')) {
      this.minimapOn = !this.minimapOn;
      this.minimap.classList.toggle('hidden', !this.minimapOn);
    }

    this.updateHud();
    this.updateHealth();
    this.updatePrompt();
    if (!this.minimap.classList.contains('hidden')) {
      if (this.game.inside) this.drawInteriorMap();
      else this.drawMinimap();
    }
  }

  updateHud() {
    const { player, base } = this.game;
    // Ressources sur deux colonnes (grisées tant qu'on n'en a pas)
    const res = '<div class="res-grid">' + Object.keys(RESOURCES).map((k) => {
      const n = player.inventory[k] || 0;
      return `<span class="${n ? '' : 'zero'}">${RESOURCES[k].icon} ${RESOURCES[k].name} <b>${n >= 10000 ? n.toLocaleString('fr-FR') : n}</b></span>`;
    }).join('') + '</div>';
    const lines = [];
    if (Profile.exists) lines.push(`👤 ${Profile.name}${this.game.dev.on ? ' <span class="dev-tag">DEV · F2</span>' : ''}`);
    lines.push(`🏠 ${base.data.name} (niv. ${base.level}/${BASE_LEVELS.length})${this.game.inside ? ' — à l’intérieur' : ''}`);
    if (this.game.horde) lines.push(`☠️ Jour ${this.game.horde.day} de survie`);
    const wt = this.game.weather;
    if (wt && wt.type !== 'clear') lines.push(`${wt.info.icon} ${wt.info.name}`);
    const crewLine = this.game.survivors && this.game.survivors.hudLine();
    if (crewLine) lines.push(crewLine);
    const facLine = this.game.factions && this.game.factions.hudLine();
    if (facLine) lines.push(facLine);
    const evLine = this.game.evac && this.game.evac.hudLine();
    if (evLine) lines.push(evLine);
    const herLine = this.game.heritage && this.game.heritage.hudLine();
    if (herLine) lines.push(herLine);
    const dogLine = this.game.dog && this.game.dog.hudLine();
    if (dogLine) lines.push(dogLine);
    const coop = this.game.coop;
    if (coop) lines.push(`🤝 Coop : ${coop.playerCount} joueur${coop.playerCount > 1 ? 's' : ''}${coop.isHost ? ' (hôte)' : ''}`);

    // Quêtes en cours
    const quests = this.game.quests.activeList(this.game);
    let questHtml = '';
    if (quests.length) {
      questHtml = '<div class="q-head">📜 Quêtes</div>' + quests.map((q) =>
        `<div class="q${q.ready ? ' ready' : ''}">${q.ready ? '✔' : '•'} ${q.npc.name} : ${q.goal}</div>`).join('');
    }
    const html = res + lines.join('<br>') + questHtml + '<div class="hint">[I] Inventaire · [H] Aide</div>';
    if (html !== this.lastHud) {
      this.hud.innerHTML = html;
      this.lastHud = html;
    }
  }

  // Barre de vie + voile rouge quand on est touché
  updateHealth() {
    const h = this.game.health, gear = this.game.gear;
    const hp = Math.ceil(h.hp);
    const held = gear.heldId, gun = gear.weaponIn('gun');
    const key = `${hp}|${h.infected}|${held}|${gun && gun.id}|${gear.ammo}`;
    if (key !== this.lastHealth) {
      const it = held && ITEMS[held], use = gear.useLabel(held);
      this.healthWeapon.innerHTML =
        `${it ? `${it.icon} ${it.name}` : '✋ Mains vides'} <span class="key">${use ? `[R] ${use}` : '[E]'}</span><br>`
        + (gun
          ? `${gun.icon} ${gun.name} : <span class="${gear.ammo ? '' : 'out'}">${gear.ammo} 🔹</span> <span class="key">[F]</span>`
          : '<span class="key">🔫 Pas d’arme à feu (atelier : I)</span>');
      this.lastHealth = key;
      this.healthNum.textContent = `${hp} / ${HEALTH.max}`;
      this.healthFill.style.width = (100 * h.hp / HEALTH.max).toFixed(1) + '%';
      this.healthEl.classList.toggle('infected', h.infected);
    }
    // Ligne d'état : infection (étape et compte à rebours) ou fatigue
    const tired = h.tiredStage;
    const showStatus = h.infected || !!tired;
    if (this.healthStatus.classList.contains('hidden') === showStatus) this.healthStatus.classList.toggle('hidden', !showStatus);
    let txt = '';
    if (h.infected) {
      const left = Math.ceil(h.timeLeft), st = h.stage;
      txt = `🦠 ${st.name} — ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} avant de te transformer · 💊 antibiotiques, 🧪 antidote ou Henri le docteur`;
    } else if (tired) {
      txt = `${tired.dim ? '😵' : '🥱'} ${tired.name} (${Math.round(h.fatigue)} %) — dors dans ton lit à la base, ou sur un sac de couchage 🛌`;
    }
    if (txt && this.healthStatus.textContent !== txt) {
      this.healthStatus.textContent = txt;
      this.healthStatus.classList.toggle('tired', !h.infected);
    }
    let o = Math.max(0, h.flash) / 0.35 * 0.8;
    if (h.infected) o = Math.max(o, 0.18 + 0.12 * Math.sin(this.game.time * 2.5));
    this.hurtEl.style.opacity = o.toFixed(2);
    this.hurtEl.classList.toggle('infected', h.infected && h.flash <= 0);
  }

  updatePrompt() {
    const g = this.game;
    let text = '', color = '#fff';

    if (g.dialog.isOpen) {
      text = '';
    } else if (g.fishing && g.fishing.active) {
      [text, color] = g.fishing.prompt();
    } else if (g.atPier && !g.inside) {
      text = '[E] Prendre le bateau ⛵ (voyager vers une autre région)';
      color = '#bfe3f0';
    } else if (g.fishSpot && !g.inside) {
      text = '[E] Pêcher';
      color = '#bfe3f0';
    } else if (g.inside) {
      [text, color] = this.furniturePrompt(g);
    } else if (g.nearNpc) {
      const status = g.quests.status(g.nearNpc.id, g);
      let extra = { available: ' — nouvelle quête !', ready: ' — quête terminée !', active: '', done: '' }[status];
      const h = g.health;
      if (g.nearNpc.id === 'henri' && (h.infected || h.hp < HEALTH.max)) extra = ' — se faire soigner';
      text = `[E] Parler à ${g.nearNpc.data.name}${extra}`;
      color = status === 'ready' ? '#9ff59f' : status === 'available' ? '#ffe07a' : '#fff';
    } else if (g.zTarget) {
      const zk = g.zTarget.kind, zname = zombieLabel(g.zTarget);
      text = `[Clic / E] Frapper ${zname}  (${Math.ceil(g.zTarget.hp)}/${Math.max(Math.ceil(g.zTarget.hp), g.zTarget.maxHp || ZOMBIE.hp)})`;
      color = '#ff9c9c';
    } else if (g.aTarget) {
      text = `[E] Chasser : ${g.aTarget.name}  (${Math.ceil(g.aTarget.hp)}/${g.aTarget.info.hp})`;
      color = '#e0b07a';
    } else if (g.nearChest) {
      text = '[E] Ouvrir le coffre 🧰';
      color = '#ffe07a';
    } else if (g.truck && g.truck.driving && !g.inside) {
      text = '🚚 ZQSD : conduire · [E] Descendre' + (g.truck.level >= 4 ? ' · blindé' : '');
      color = '#ffe07a';
    } else if (g.nearTruck) {
      [text, color] = g.truck.prompt();
    } else if (g.nearDog) {
      [text, color] = g.dog.prompt();
    } else if (g.nearEvac) {
      [text, color] = g.evac.prompt();
    } else if (g.nearEnvoy) {
      [text, color] = g.factions.prompt();
    } else if (g.nearSurvivor) {
      [text, color] = g.survivors.prompt();
    } else if (g.nearCrate) {
      [text, color] = g.places.prompt(g.nearCrate);
    } else if (g.nearBuild && (g.buildAct || !g.target)) {
      text = g.builds.useText(g.nearBuild);
      color = '#ffc27a';
    } else if (g.target) {
      const info = OBJ_INFO[g.target.type];
      const hp = g.world.objectHp[g.target.index];
      text = `[E] Récolter : ${info.name}  (${hp}/${info.hp})`;
      const need = g.missingTool(g.target);
      if (need) { text = `${info.name}  —  ${need}`; color = '#ff9c9c'; }
      else if (g.bagFull(g.target)) { text += '  —  🎒 inventaire plein !'; color = '#ff9c9c'; }
    } else if (g.atDoor) {
      text = `[E] Entrer dans la base (${g.base.data.name})`;
      color = '#ffe07a';
    } else if (g.inBaseZone) {
      [text, color] = this.upgradePrompt(g, 'Améliorer en');
      if (g.base.level === 1 && g.base.next) text += '   ·   🚪 on pourra entrer dedans';
    }

    // Un zombie à portée de tir : on rappelle la touche F
    if (!g.inside && !g.dialog.isOpen && !g.nearNpc && g.gunTarget && g.gear.ammo > 0) {
      const gz = g.gunTarget, gmax = Math.max(Math.ceil(gz.hp), gz.maxHp || ZOMBIE.hp);
      text = text ? `${text}   ·   [Clic / F] Tirer` : `[Clic / F] Tirer sur ${zombieLabel(gz)}  (${Math.ceil(gz.hp)}/${gmax})`;
      if (!g.target && !g.inBaseZone) color = '#ff9c9c';
    }

    const key = text + color;
    if (key === this.lastPrompt) return;
    this.lastPrompt = key;
    this.prompt.classList.toggle('hidden', !text);
    this.prompt.textContent = text;
    this.prompt.style.color = color;
  }

  // Amélioration de la base : [texte, couleur]
  upgradePrompt(g, label) {
    const next = g.base.next;
    if (!next) return ['🏰 Ta base est au niveau maximum !', '#ffe07a'];
    const costs = Object.keys(next.cost).map((k) => `${RESOURCES[k].icon} ${next.cost[k]}`).join('   ');
    return [`[E] ${label} ${next.name} — ${costs}`, g.base.canAfford(g.player.inventory) ? '#9ff59f' : '#ff9c9c'];
  }

  // Dans la base : ce que fait le meuble le plus proche
  furniturePrompt(g) {
    const it = g.nearItem, h = g.health;
    if (g.nearChest) return ['[E] Ouvrir le coffre 🧰', '#ffe07a'];
    if (!it) return ['', '#fff'];
    switch (it.use) {
      case 'exit': return ['[E] Sortir de la base', '#ffe07a'];
      case 'workbench': return ['[E] Établi : fabriquer des objets', '#fff'];
      case 'plans': return this.upgradePrompt(g, 'Table des plans : améliorer en');
      case 'sleep':
        return [h.hp >= HEALTH.max ? '[E] Dormir (tu es en pleine forme)' : '[E] Dormir : PV au maximum', '#9fd8ff'];
      case 'infirmary':
        return [h.infected ? '[E] Lit d’infirmerie : soigner l’infection' : '[E] Lit d’infirmerie : se soigner', '#9fd8ff'];
      case 'radio': return ['[E] Allumer la radio', '#fff'];
    }
    return ['', '#fff'];
  }

  // Mini-carte dans la base : le plan de l'intérieur
  drawInteriorMap() {
    const g = this.game, inter = g.interior, ctx = this.mapCtx;
    const T = CONFIG.TILE, W = this.minimap.width, H = this.minimap.height;
    const s = Math.floor(Math.min((W - 8) / inter.w, (H - 8) / inter.h));
    const x0 = Math.floor((W - inter.w * s) / 2), y0 = Math.floor((H - inter.h * s) / 2);
    this.interiorMap = { s, x0, y0 };   // pour la téléportation du mode dev
    ctx.fillStyle = '#0d0a08';
    ctx.fillRect(0, 0, W, H);
    const colors = { '#': '#3a332d', o: '#c98a4a', D: '#ffb347', '.': '#8a7a62', u: '#9a5a44' };
    for (let y = 0; y < inter.h; y++) {
      for (let x = 0; x < inter.w; x++) {
        const c = inter.grid[y][x];
        ctx.fillStyle = colors[c] || (FURNITURE[c] && FURNITURE[c].use ? '#e0c068' : '#5e4a34');
        ctx.fillRect(x0 + x * s, y0 + y * s, s, s);
      }
    }
    const dot = (px, py, color) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x0 + ((px - inter.ox) / T) * s, y0 + ((py - inter.oy) / T) * s, Math.max(3, s * 0.3), 0, Math.PI * 2);
      ctx.fill();
    };
    if (g.coop) {
      for (const p of g.coop.peers.values()) {
        if (inter.containsPx(p.avatar.x, p.avatar.y)) dot(p.avatar.x, p.avatar.y, (PLAYER_COLORS[p.color] || PLAYER_COLORS[1]).dot);
      }
    }
    dot(g.player.x, g.player.y, g.coop ? (PLAYER_COLORS[g.coop.myColor] || PLAYER_COLORS[0]).dot : '#ff4d4d');
  }

  drawMinimap() {
    const { world, player, base, rig } = this.game;
    const ctx = this.mapCtx;
    const s = CONFIG.MINIMAP_SCALE;
    const T = CONFIG.TILE;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.mm, 0, 0, world.w * s, world.h * s);

    // Base (sur l'île seulement)
    if (this.game.onIsland) {
      ctx.fillStyle = '#ffcc33';
      ctx.fillRect((base.x / T) * s - 3, (base.y / T) * s - 3, 6, 6);
    }

    // Horde migratoire : cercle rouge qui pulse
    const mv = this.game.migView;
    if (mv && !this.game.inside) {
      const r = 7 + 2 * Math.sin(this.game.time * 4);
      ctx.strokeStyle = '#ff4a3a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc((mv.x / T) * s, (mv.y / T) * s, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,74,58,0.35)';
      ctx.fill();
    }

    // Ponton du bateau
    if (world.pier) {
      ctx.font = '11px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('⛵', (world.pier.tx + 0.5 + world.pier.dx) * s, (world.pier.ty + 0.5 + world.pier.dy) * s);
    }

    // PNJ : jaune = nouvelle quête, vert = quête à rendre
    for (const npc of this.game.onIsland ? this.game.npcs : []) {
      const status = this.game.quests.status(npc.id, this.game);
      ctx.fillStyle = { available: '#ffd34d', ready: '#6dff7a' }[status] || '#d8dde3';
      const nx = (npc.x / T) * s, ny = (npc.y / T) * s;
      ctx.beginPath();
      ctx.moveTo(nx, ny - 5); ctx.lineTo(nx + 4, ny); ctx.lineTo(nx, ny + 5); ctx.lineTo(nx - 4, ny);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Zombies proches (petits points rouges)
    ctx.fillStyle = '#e0362a';
    for (const z of this.game.horde.zombies) {
      if (!z.alive || Math.hypot(z.x - player.x, z.y - player.y) > 14 * T) continue;
      ctx.fillRect((z.x / T) * s - 1.5, (z.y / T) * s - 1.5, 3, 3);
    }

    // Autres joueurs (coop)
    if (this.game.coop) {
      for (const p of this.game.coop.peers.values()) {
        ctx.fillStyle = (PLAYER_COLORS[p.color] || PLAYER_COLORS[1]).dot;
        ctx.beginPath();
        ctx.arc((p.avatar.x / T) * s, (p.avatar.y / T) * s, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Joueur + direction de la caméra
    const px = (player.x / T) * s, py = (player.y / T) * s;
    const f = rig.forward;
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + f.x * 12, py + f.y * 12);
    ctx.stroke();
    ctx.fillStyle = this.game.coop ? (PLAYER_COLORS[this.game.coop.myColor] || PLAYER_COLORS[0]).dot : '#ff4d4d';
    ctx.beginPath();
    ctx.arc(px, py, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
}
