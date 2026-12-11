// Generates the Android launcher icons and splash screens from the supplied
// logo (assets/logo-wallet.svg): rupee strokes, wallet card and the two-line
// "hisabuna kitabuna" wordmark, drawn as paths on cream.
// Headless Chrome renders the SVG; no external services.
// Run with: node scripts/make-assets.cjs
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

const ROOT = path.join(__dirname, '..');
const RES = path.join(ROOT, 'android', 'app', 'src', 'main', 'res');
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

// Palette from the artwork. Cream matches the app background.
const CREAM = '#FAEED8';

// The logo file is a 1440x1440 lockup. Its content, measured from the artwork:
//   mark    x 366..1104, y 168..863
//   word    x 344..1097, y 939..1286
//   lockup  x 344..1104, y 168..1286
const LOGO_SVG = fs.readFileSync(path.join(ROOT, 'assets', 'logo-wallet.svg'), 'utf8');
const INNER = LOGO_SVG
  .replace(/^[\s\S]*?<svg[^>]*>/, '')
  .replace(/<\/svg>\s*$/, '')
  .replace(/<metadata>[\s\S]*?<\/metadata>/g, '')
  .replace(/<rect width="1440" height="1440" fill="#FAEED8"\/>/, '')
  .replace(/<title>[\s\S]*?<\/title>/, '');

const MARK_BOX = { x1: 366, y1: 168, x2: 1104, y2: 863 };
const FULL_BOX = { x1: 344, y1: 168, x2: 1104, y2: 1286 };

// Lock-screen lockup: the mark, then the two word paths set on ONE line
// (dark "hisabuna" + green "kitabuna") centred under it. The word boxes come
// from the path data so the words join on the same baseline.
const MARK_GROUP = LOGO_SVG.match(/<g transform="translate\(65,0\)">[\s\S]*?<\/g>/)[0];
const WORD_DARK = LOGO_SVG.match(/<path fill="#231F20" d="[^"]+"\/>/)[0];
const WORD_GREEN = LOGO_SVG.match(/<path fill="#1E5B34" d="[^"]+"\/>/)[0];
const W1 = { x1: 344.16, x2: 1097.53, y1: 939, y2: 1098.29 };   // hisabuna
const W2 = { x1: 360.19, x2: 1080.93, y1: 1129, y2: 1287.09 };  // kitabuna

function lockupSvg() {
  const w = 1000;
  const h = 900;
  const markTarget = 720;
  const wordTarget = 850;   // slightly wider than the mark, like the reference
  const wordGap = 60;
  const wordTop = 770;
  const markScale = markTarget / (MARK_BOX.x2 - MARK_BOX.x1);
  const markTx = (w - markTarget) / 2 - MARK_BOX.x1 * markScale;
  const markTy = 40 - MARK_BOX.y1 * markScale;
  const wordShift = W1.x2 + wordGap - W2.x1;
  const wordW = W2.x2 + wordShift - W1.x1;
  const wordScale = wordTarget / wordW;
  const wordTx = (w - wordTarget) / 2 - W1.x1 * wordScale;
  const wordTy = wordTop - W1.y1 * wordScale;
  const n = (v) => Number(v.toFixed(4));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
  <g transform="translate(${n(markTx)} ${n(markTy)}) scale(${n(markScale)})">${MARK_GROUP}</g>
  <g transform="translate(${n(wordTx)} ${n(wordTy)}) scale(${n(wordScale)})">
    ${WORD_DARK}
    <g transform="translate(${n(wordShift)} ${n(W1.y1 - W2.y1)})">${WORD_GREEN}</g>
  </g>
</svg>\n`;
}

function svg({ w, h, box = MARK_BOX, ratio = 0.8, circle = false, maskRatio = 1, bg = CREAM }) {
  const bw = box.x2 - box.x1;
  const bh = box.y2 - box.y1;
  const scale = (Math.min(w, h) * ratio) / Math.max(bw, bh);
  const tx = w / 2 - ((box.x1 + box.x2) / 2) * scale;
  const ty = h / 2 - ((box.y1 + box.y2) / 2) * scale;
  // The artwork is one lockup; a box clip is what turns it into "mark only".
  const bx = tx + box.x1 * scale;
  const by = ty + box.y1 * scale;
  const clip = circle
    ? `<clipPath id="c"><circle cx="${w / 2}" cy="${h / 2}" r="${(Math.min(w, h) / 2) * maskRatio}"/></clipPath>`
    : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs>${clip}<clipPath id="b"><rect x="${bx}" y="${by}" width="${bw * scale}" height="${bh * scale}"/></clipPath></defs>
  <g ${circle ? 'clip-path="url(#c)"' : ''}>
    ${bg ? `<rect width="${w}" height="${h}" fill="${bg}"/>` : ''}
    <g clip-path="url(#b)">
      <g transform="translate(${tx} ${ty}) scale(${scale})">${INNER}</g>
    </g>
  </g>
</svg>`;
}

function htmlFor(markup) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    html, body { margin: 0; padding: 0; background: transparent; overflow: hidden; }
    svg { display: block; }
  </style></head><body>${markup}</body></html>`;
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cashbook-assets-'));

function render(name, { w, h, transparent = false, ...rest }) {
  const htmlPath = path.join(tmp, `${name}.html`);
  const outPath = path.join(tmp, `${name}.png`);
  fs.writeFileSync(htmlPath, htmlFor(svg({ w, h, bg: transparent ? '' : CREAM, ...rest })));
  const args = [
    '--headless=new', '--disable-gpu', '--hide-scrollbars',
    `--window-size=${w},${h}`,
    `--user-data-dir=${path.join(tmp, 'profile')}`,
    `--screenshot=${outPath}`,
    `file:///${htmlPath.replaceAll('\\', '/')}`,
  ];
  if (transparent) args.push('--default-background-color=00000000');
  const res = spawnSync(CHROME, args, { encoding: 'utf8' });
  if (res.status !== 0 || !fs.existsSync(outPath)) {
    throw new Error(`render failed for ${name}: ${res.stderr || res.stdout}`);
  }
  return outPath;
}

function save(name, spec, destDir, destName) {
  const png = render(name, spec);
  fs.mkdirSync(destDir, { recursive: true });
  fs.copyFileSync(png, path.join(destDir, destName));
  console.log(`  ${path.relative(ROOT, path.join(destDir, destName))} (${spec.w}x${spec.h})`);
}

const densities = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };

console.log('launcher icons:');
for (const [d, scale] of Object.entries(densities)) {
  const dir = path.join(RES, `mipmap-${d}`);
  const s = Math.round(48 * scale);
  // The full lockup (mark + wordmark), centred. Legacy icons get 0.70 so the
  // wordmark is readable wherever the launcher does not mask the corners.
  save(`icon-${d}`, { w: s, h: s, box: FULL_BOX, ratio: 0.70 }, dir, 'ic_launcher.png');
  // Round icon: the lockup corner sits ~0.84 of the radius at 0.70, so every
  // pixel of the mark and the wordmark stays inside the circular mask.
  save(`icon-round-${d}`, { w: s, h: s, box: FULL_BOX, circle: true, ratio: 0.70 }, dir, 'ic_launcher_round.png');
  // Adaptive foreground: the lockup's far corner must fit Android's 66dp safe
  // circle, which allows at most 0.50 of the 108dp canvas.
  const f = Math.round(108 * scale);
  save(`icon-fg-${d}`, { w: f, h: f, box: FULL_BOX, ratio: 0.50, transparent: true }, dir, 'ic_launcher_foreground.png');
}

console.log('splash screens:');
const splashes = [
  ['drawable', 480, 320],
  ['drawable-land-mdpi', 480, 320], ['drawable-land-hdpi', 800, 480], ['drawable-land-xhdpi', 1280, 720],
  ['drawable-land-xxhdpi', 1600, 960], ['drawable-land-xxxhdpi', 1920, 1280],
  ['drawable-port-mdpi', 320, 480], ['drawable-port-hdpi', 480, 800], ['drawable-port-xhdpi', 720, 1280],
  ['drawable-port-xxhdpi', 960, 1600], ['drawable-port-xxxhdpi', 1280, 1920],
];
for (const [dir, w, h] of splashes) {
  save(`splash-${dir}`, { w, h, box: FULL_BOX, ratio: 0.72 }, path.join(RES, dir), 'splash.png');
}

// Human previews (committed so the design is easy to check later).
const previews = path.join(ROOT, 'tests', 'screens');
fs.mkdirSync(previews, { recursive: true });
const preview = (name, spec) => fs.copyFileSync(render(name, spec), path.join(previews, `${name}.png`));
preview('icon-preview', { w: 1024, h: 1024, box: FULL_BOX, circle: true, ratio: 0.70 });
preview('icon-preview-square', { w: 1024, h: 1024, box: FULL_BOX, ratio: 0.70 });
// What a circular launcher shows for the adaptive icon (72dp mask of 108dp).
preview('icon-preview-adaptive', { w: 1024, h: 1024, box: FULL_BOX, circle: true, maskRatio: 0.667, ratio: 0.50 });
// Same lockup, full circle: the launcher reference.
preview('icon-preview-lockup', { w: 1024, h: 1024, box: FULL_BOX, circle: true, ratio: 0.70 });
preview('splash-preview', { w: 390, h: 844, box: FULL_BOX, ratio: 0.72 });
console.log('  tests/screens/icon-preview*.png, splash-preview.png');

// Brand lockup used by the PIN lock screen (transparent, one-line wordmark).
const imgDir = path.join(ROOT, 'www', 'img');
fs.mkdirSync(imgDir, { recursive: true });
fs.writeFileSync(path.join(imgDir, 'brand-lockup.svg'), lockupSvg());
console.log('  www/img/brand-lockup.svg');

fs.rmSync(tmp, { recursive: true, force: true });
console.log('assets done');
