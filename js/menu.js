// ============================================================
//  Menus : écran titre, pause, options.
//  Les boutons ont un attribut data-action (voir index.html).
// ============================================================
class Menu {
  constructor(game) {
    this.game = game;
    this.screens = {
      title: document.getElementById('title-screen'),
      pause: document.getElementById('pause-screen'),
      options: document.getElementById('options-screen'),
      coop: document.getElementById('coop-screen'),
      inventory: document.getElementById('inventory-screen'),
      travel: document.getElementById('travel-screen'),
      profile: document.getElementById('profile-screen'),
    };
    this.profileName = document.getElementById('profile-name');
    this.profileStatus = document.getElementById('profile-status');
    this.profileName.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this.handle('profile-ok');
      if (e.key === 'Escape') this.profileName.blur();
    });
    this.profileName.addEventListener('input', () => this.previewProfile());
    this.titleNote = document.getElementById('title-note');
    this.coopStatus = document.getElementById('coop-status');
    this.coopInfo = document.getElementById('coop-info');
    this.joinAddress = document.getElementById('join-address');
    this.joinAddress.value = localStorage.getItem('coop-last-address') || '';
    this.joinAddress.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this.handle('join');
      if (e.key === 'Escape') this.joinAddress.blur();
    });
    this.current = null;
    this.optionsReturn = 'title';

    document.getElementById('version').textContent = 'v' + CONFIG.VERSION;

    // Boutons
    document.querySelectorAll('[data-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        Sound.init();
        Sound.play('click');
        btn.blur(); // sinon Espace ré-appuierait sur le bouton
        this.handle(btn.dataset.action);
      });
    });

    // Options : affiche les valeurs et les applique en direct
    document.querySelectorAll('[data-setting]').forEach((input) => {
      const name = input.dataset.setting;
      if (input.type === 'checkbox') input.checked = !!Settings.values[name];
      else input.value = Settings.values[name];
      input.addEventListener('input', () => {
        const value = input.type === 'checkbox' ? input.checked : parseFloat(input.value);
        Settings.set(name, value);
        this.game.applySettings();
      });
    });

    this.refreshTitle();
  }

  // Bouton "Continuer" seulement s'il existe une sauvegarde
  refreshTitle() {
    const hasSave = !!Save.load();
    this.screens.title.querySelector('[data-action="continue"]').classList.toggle('hidden', !hasSave);
    this.screens.title.querySelector('[data-action="new"]').textContent = hasSave ? 'Nouvelle partie' : 'Jouer';

    // Message laissé par une partie en coop terminée (affiché jusqu'au début du jeu)
    const stored = sessionStorage.getItem('coop-message');
    if (stored) { this.note = stored; sessionStorage.removeItem('coop-message'); }
    if (this.game.state === 'playing') this.note = null;
    this.titleNote.textContent = this.note || '';
    this.titleNote.classList.toggle('hidden', !this.note);
    document.getElementById('title-profile').innerHTML = Profile.exists
      ? `👤 ${Profile.name}${Profile.bootDev ? ' <span class="dev-tag">MODE DEV</span>' : ''}` : '';
  }

  // Écran "Ton personnage"
  showProfile() {
    this.profileName.value = Profile.name;
    document.getElementById('profile-back').classList.toggle('hidden', !Profile.exists);
    this.previewProfile();
    this.show('profile');
    setTimeout(() => this.profileName.focus(), 50);
  }

  previewProfile() {
    const v = this.profileName.value;
    const err = v.trim() ? Profile.check(v) : '';
    this.profileStatus.classList.toggle('error', !!err);
    this.profileStatus.textContent = err
      || (Profile.isDevName(v) ? '🛠️ Pseudo développeur : mode dev (ressources, téléportation, outils F2), sauvegarde à part.' : '');
  }

  saveProfile() {
    const v = this.profileName.value;
    const err = Profile.check(v);
    if (err) { Sound.play('deny'); this.previewProfile(); this.profileStatus.textContent = err; this.profileStatus.classList.add('error'); return; }
    const wasDev = Profile.bootDev;
    Profile.set(v);
    // Passage en mode dev (ou retour) : autre sauvegarde, on recharge le jeu
    if (Profile.dev !== wasDev) {
      this.game.skipSave = true;
      location.reload();
      return;
    }
    this.refreshTitle();
    this.show('title');
  }

  // Écran pause : boutons et infos selon le mode (solo, hôte, invité)
  refreshPause() {
    const coop = this.game.coop;
    const byAction = (a) => this.screens.pause.querySelector(`[data-action="${a}"]`);
    byAction('host').classList.toggle('hidden', !!coop);
    byAction('invite').classList.toggle('hidden', !(coop && coop.isHost && coop.info.steamLobby));
    byAction('title').textContent = !coop ? 'Menu principal'
      : coop.isHost ? 'Fermer la partie' : 'Quitter la partie';

    this.coopInfo.classList.toggle('hidden', !coop);
    if (!coop) return;
    const others = [...coop.peers.values()].map((p) => p.name).join(', ') || 'personne pour l’instant';
    let html = `🤝 <b>Coop</b> — ${coop.playerCount} joueur${coop.playerCount > 1 ? 's' : ''}<br>Avec : ${others}`;
    if (coop.isHost) {
      if (coop.addressText) html += `<br>Adresse à donner (réseau local) :<br><b>${coop.addressText}</b>`;
      html += '<br><small>Le monde continue pendant la pause.</small>';
    }
    this.coopInfo.innerHTML = html;
  }

  setCoopStatus(text, error = false) {
    this.coopStatus.textContent = text;
    this.coopStatus.classList.toggle('error', error);
  }

  show(name) {
    for (const key in this.screens) this.screens[key].classList.toggle('hidden', key !== name);
    this.current = name;
    if (name === 'pause') this.refreshPause();
  }

  hideAll() {
    for (const key in this.screens) this.screens[key].classList.add('hidden');
    this.current = null;
  }

  handle(action) {
    const g = this.game;
    switch (action) {
      case 'continue':
        g.startPlaying();
        break;
      case 'new':
        if (Save.load() && !confirm('Commencer une nouvelle partie ? La sauvegarde actuelle sera effacée.')) return;
        g.newGame();
        break;
      case 'resume':
        g.resume();
        break;
      case 'options':
        this.optionsReturn = this.current;
        this.show('options');
        break;
      case 'back':
        this.show(this.optionsReturn);
        break;
      case 'title':
        if (g.coop && g.coop.isHost && g.coop.peers.size
            && !confirm('Fermer la partie ? Tes amis seront déconnectés.')) return;
        g.backToTitle();
        break;
      case 'inventory':
        g.openInventory();
        break;
      case 'travel-close':
        g.resume();
        break;
      case 'profile':
        this.showProfile();
        break;
      case 'profile-ok':
        this.saveProfile();
        break;
      case 'profile-back':
        this.show('title');
        break;
      case 'coop':
        this.setCoopStatus('');
        this.show('coop');
        break;
      case 'coop-back':
        this.show('title');
        break;
      case 'host':
        g.hostCoop();
        break;
      case 'join': {
        const address = this.joinAddress.value.trim();
        localStorage.setItem('coop-last-address', address);
        g.joinCoop('lan', address);
        break;
      }
      case 'invite':
        Net.api.invite();
        break;
      case 'quit':
        if (g.state !== 'title') Save.save(g);
        Platform.quit();
        break;
    }
  }

  // Touche Échap
  onEscape() {
    const g = this.game;
    if (g.dialog && g.dialog.isOpen) g.dialog.close();
    else if (this.current === 'options') this.handle('back');
    else if (this.current === 'coop') this.show('title');
    else if (this.current === 'profile') { if (Profile.exists) this.show('title'); }
    else if (this.current === 'inventory') g.closeInventory();
    else if (this.current === 'travel') g.resume();
    else if (g.state === 'choosing') g.picker.cancel();
    else if (g.state === 'playing') g.pause();
    else if (g.state === 'paused') g.resume();
  }
}
