// ============================================================
//  Clavier + souris.
//  - isDown(code)      : touche maintenue (position physique, donc
//                        ZQSD sur AZERTY = WASD sur QWERTY)
//  - wasPressed(code)  : touche appuyée pendant cette image
//  - wasKey(lettre)    : lettre tapée (selon la disposition du clavier)
//  - mouseDX/mouseDY   : déplacement de la souris en glissant (cette image)
//  - wheel             : molette pour le zoom (Ctrl + molette, cette image)
//  - scroll            : molette pour la barre d'objets (cette image)
//  - rightClicks       : clics droits sans glisser (cette image)
//  - leftClicks        : clics gauches sans glisser (cette image)
//  - mouseX/mouseY     : position de la souris sur l'écran
//  - lockedLeftDown / lockedLeftPresses : clic gauche quand la souris est
//                        capturée (vue à la 1re personne)
// ============================================================
class Input {
  constructor(element) {
    this.down = new Set();
    this.pressedCodes = new Set();
    this.pressedKeys = new Set();
    this.shift = false;
    this.dragging = false;
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.wheel = 0;
    this.scroll = 0;
    this.rightClicks = 0;
    this.leftClicks = 0;
    this.mouseX = null;
    this.mouseY = null;
    this.lockedLeftDown = false;
    this.lockedLeftPresses = 0;
    const locked = () => document.pointerLockElement === element;
    this.downAt = null;

    const blocked = ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];

    window.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT' && e.target.type === 'text') return; // on écrit dans un champ
      if (blocked.includes(e.code)) e.preventDefault();
      this.shift = e.shiftKey;
      if (!e.repeat) {
        this.pressedCodes.add(e.code);
        this.pressedKeys.add(e.key.toLowerCase());
      }
      this.down.add(e.code);
    });
    window.addEventListener('keyup', (e) => {
      this.shift = e.shiftKey;
      this.down.delete(e.code);
    });
    window.addEventListener('blur', () => { this.down.clear(); this.dragging = false; this.lockedLeftDown = false; });

    element.addEventListener('pointerdown', (e) => {
      this.dragging = true;
      this.downAt = { x: e.clientX, y: e.clientY, b: e.button };
      if (e.button === 0 && locked()) { this.lockedLeftDown = true; this.lockedLeftPresses++; }
      element.setPointerCapture(e.pointerId);
    });
    element.addEventListener('pointermove', (e) => {
      this.mouseX = e.clientX;
      this.mouseY = e.clientY;
      if (!this.dragging && !locked()) return;
      this.mouseDX += e.movementX;
      this.mouseDY += e.movementY;
    });
    element.addEventListener('pointerup', (e) => {
      this.dragging = false;
      if (e.button === 0) this.lockedLeftDown = false;
      const d = this.downAt;
      const still = d && d.b === e.button && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 8;
      if (still && e.button === 2) this.rightClicks++;
      if (still && e.button === 0) this.leftClicks++;
      this.downAt = null;
    });
    element.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (e.ctrlKey || !Settings.values.wheelHotbar) this.wheel += e.deltaY;
      else this.scroll += e.deltaY;
    }, { passive: false });
    element.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  isDown(...codes) { return codes.some((c) => this.down.has(c)); }
  wasPressed(...codes) { return codes.some((c) => this.pressedCodes.has(c)); }
  wasKey(...keys) { return keys.some((k) => this.pressedKeys.has(k)); }

  // À appeler à la fin de chaque image.
  endFrame() {
    this.pressedCodes.clear();
    this.pressedKeys.clear();
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.wheel = 0;
    this.scroll = 0;
    this.rightClicks = 0;
    this.leftClicks = 0;
    this.lockedLeftPresses = 0;
  }
}
