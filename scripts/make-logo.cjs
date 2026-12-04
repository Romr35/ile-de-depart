// Fabrique les images du logo à partir des dessins assets/icon.svg et assets/logo.svg :
//   assets/logo.png  logo complet (écran titre)
//   assets/icon.png  emblème 512 × 512 (Steam, réseaux…)
//   assets/icon.ico  icône de l'exe et de la fenêtre (16 à 256 px)
// Lancer après avoir modifié un SVG : npm run logo
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const ASSETS = path.join(__dirname, '..', 'assets');
const LOGO_WIDTH = 1500;
const ICO_SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256];

// Une image chargée par <img> ne peut pas charger d'autre fichier :
// on recopie l'emblème à la place de la balise <image href="icon.svg">.
function inlineIcon(logo, icon) {
  const tag = logo.match(/<image\b[^>]*>/)[0];
  const attr = (name) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))[1];
  const inner = icon.replace(/^[\s\S]*?<svg\b[^>]*>/, '').replace(/<\/svg>\s*$/, '');
  return logo.replace(tag,
    `<svg x="${attr('x')}" y="${attr('y')}" width="${attr('width')}" height="${attr('height')}" viewBox="0 0 512 512">${inner}</svg>`);
}

// Dessine le SVG dans un canvas de la taille voulue. Rend un PNG, ou les pixels RGBA.
async function render(win, svg, w, h, raw = false) {
  const url = 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
  const out = await win.webContents.executeJavaScript(`(async () => {
    const img = new Image();
    img.src = ${JSON.stringify(url)};
    await img.decode();
    const c = document.createElement('canvas');
    c.width = ${w}; c.height = ${h};
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, 0, 0, ${w}, ${h});
    if (${raw}) {
      const px = g.getImageData(0, 0, ${w}, ${h}).data;
      let s = '';
      for (let i = 0; i < px.length; i += 8192) s += String.fromCharCode.apply(null, px.subarray(i, i + 8192));
      return btoa(s);
    }
    return c.toDataURL('image/png').split(',')[1];
  })()`);
  return Buffer.from(out, 'base64');
}

// Image BMP 32 bits (format attendu dans un .ico pour les petites tailles).
function dib(size, rgba) {
  const head = Buffer.alloc(40);
  head.writeUInt32LE(40, 0);
  head.writeInt32LE(size, 4);
  head.writeInt32LE(size * 2, 8); // hauteur doublée : couleurs + masque
  head.writeUInt16LE(1, 12);
  head.writeUInt16LE(32, 14);
  head.writeUInt32LE(size * size * 4, 20);
  const px = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const s = ((size - 1 - y) * size + x) * 4; // lignes de bas en haut
      const d = (y * size + x) * 4;
      px[d] = rgba[s + 2]; px[d + 1] = rgba[s + 1]; px[d + 2] = rgba[s]; px[d + 3] = rgba[s + 3];
    }
  }
  const mask = Buffer.alloc(Math.ceil(size / 32) * 4 * size); // transparence déjà dans l'alpha
  return Buffer.concat([head, px, mask]);
}

function ico(images) {
  const head = Buffer.alloc(6);
  head.writeUInt16LE(0, 0);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(images.length, 4);
  const dir = Buffer.alloc(16 * images.length);
  let offset = head.length + dir.length;
  images.forEach(({ size, data }, i) => {
    const o = i * 16;
    dir.writeUInt8(size >= 256 ? 0 : size, o);
    dir.writeUInt8(size >= 256 ? 0 : size, o + 1);
    dir.writeUInt16LE(1, o + 4);
    dir.writeUInt16LE(32, o + 6);
    dir.writeUInt32LE(data.length, o + 8);
    dir.writeUInt32LE(offset, o + 12);
    offset += data.length;
  });
  return Buffer.concat([head, dir, ...images.map((im) => im.data)]);
}

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false });
  await win.loadURL('about:blank');
  try {
    const icon = fs.readFileSync(path.join(ASSETS, 'icon.svg'), 'utf8');
    const logo = inlineIcon(fs.readFileSync(path.join(ASSETS, 'logo.svg'), 'utf8'), icon);
    const [, , vw, vh] = logo.match(/viewBox="([^"]+)"/)[1].split(/\s+/).map(Number);

    const logoH = Math.round(LOGO_WIDTH * vh / vw);
    fs.writeFileSync(path.join(ASSETS, 'logo.png'), await render(win, logo, LOGO_WIDTH, logoH));
    fs.writeFileSync(path.join(ASSETS, 'icon.png'), await render(win, icon, 512, 512));

    const images = [];
    for (const size of ICO_SIZES) {
      const data = size >= 256
        ? await render(win, icon, size, size)
        : dib(size, await render(win, icon, size, size, true));
      images.push({ size, data });
    }
    fs.writeFileSync(path.join(ASSETS, 'icon.ico'), ico(images));
    console.log(`logo.png ${LOGO_WIDTH}×${logoH}, icon.png 512×512, icon.ico (${ICO_SIZES.join(', ')})`);
  } catch (e) {
    console.error(e);
    process.exitCode = 1;
  }
  app.quit();
});
