// Generates the Android launcher icons and splash screens from the new
// Hisabuna Kitabuna logo: green/red rupee strokes beside a dark ledger with a
// lime bar chart, over cream, with the two-line wordmark on the splash.
// Headless Chrome renders the SVG; no external services.
// Run with: node scripts/make-assets.cjs
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

const ROOT = path.join(__dirname, '..');
const RES = path.join(ROOT, 'android', 'app', 'src', 'main', 'res');
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

// Logo palette, sampled from the supplied artwork. Cream matches the app bg.
const CREAM = '#FAEED8';
const INK = '#242020';
const GREEN = '#1A6B3C';
const RED = '#A63B2B';
const LIME = '#E5F489';

const fontB64 = fs.readFileSync(path.join(ROOT, 'www', 'fonts', 'jost-700.woff2')).toString('base64');

// The mark on its own grid: rupee strokes on the left (x 18..235), ledger on
// the right (x 263..608). Every bar and stroke is rounded like the original.
const MARK = `
  <g fill="none" stroke-linecap="round" stroke-linejoin="round">
    <path d="M511 30 H150 L208 520" stroke="${GREEN}" stroke-width="54"/>
    <path d="M45 190 H120 Q170 195 180 275 L196 520" stroke="${RED}" stroke-width="54"/>
  </g>
  <rect x="263" y="68" width="345" height="497" rx="34" fill="${INK}"/>
  <rect x="298" y="150" width="281" height="70" rx="16" fill="${LIME}"/>
  <g fill="${LIME}">
    <path d="M316 466a24 24 0 0 1 24-24h5a24 24 0 0 1 24 24v87h-53z"/>
    <path d="M407 390a24 24 0 0 1 24-24h4a24 24 0 0 1 24 24v163h-52z"/>
    <path d="M497 320a24 24 0 0 1 24-24h5a24 24 0 0 1 24 24v233h-53z"/>
  </g>`;

// Two lines, centred under the mark: dark "hisabuna", green "kitabuna".
const WORD = `
  <g font-family="Jost" font-weight="700" text-anchor="middle" textLength="640" lengthAdjust="spacingAndGlyphs">
    <text x="313" y="730" font-size="150" fill="${INK}">hisabuna</text>
    <text x="313" y="895" font-size="150" fill="${GREEN}">kitabuna</text>
  </g>`;

const MARK_BOX = { x1: 18, y1: 3, x2: 608, y2: 565 };
const FULL_BOX = { x1: -10, y1: 3, x2: 636, y2: 935 };

function svg({ w, h, markOnly = false, circle = false, maskRatio = 1, ratio = 0.8, bg = CREAM }) {
  const box = markOnly ? MARK_BOX : FULL_BOX;
  const bw = box.x2 - box.x1;
  const bh = box.y2 - box.y1;
  const scale = (Math.min(w, h) * ratio) / Math.max(bw, bh);
  const cx = w / 2;
  const cy = h / 2;
  const tx = cx - ((box.x1 + box.x2) / 2) * scale;
  const ty = cy - ((box.y1 + box.y2) / 2) * scale;
  const clip = circle
    ? `<clipPath id="c"><circle cx="${cx}" cy="${cy}" r="${(Math.min(w, h) / 2) * maskRatio}"/></clipPath>`
    : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs>${clip}</defs>
  <g ${circle ? 'clip-path="url(#c)"' : ''}>
    ${bg ? `<rect width="${w}" height="${h}" fill="${bg}"/>` : ''}
    <g transform="translate(${tx} ${ty}) scale(${scale})">
      ${MARK}
      ${markOnly ? '' : WORD}
    </g>
  </g>
</svg>`;
}

function htmlFor(svgMarkup) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    @font-face { font-family: 'Jost'; font-weight: 700; src: url(data:font/woff2;base64,${fontB64}) format('woff2'); }
    html, body { margin: 0; padding: 0; background: transparent; overflow: hidden; }
    svg { display: block; }
  </style></head><body>${svgMarkup}</body></html>`;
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
  save(`icon-${d}`, { w: s, h: s, markOnly: true, ratio: 0.78 }, dir, 'ic_launcher.png');
  // Circle inset: the whole mark stays inside the round mask (bbox diagonal
  // 803 units at 0.62 of 48dp still leaves a margin on every side).
  save(`icon-round-${d}`, { w: s, h: s, markOnly: true, circle: true, ratio: 0.62 }, dir, 'ic_launcher_round.png');
  const f = Math.round(108 * scale);
  // Keep the whole mark inside Android's 66dp safe circle: the furthest corner
  // (the ledger's bottom-right) is 407/590 of the mark width from its centre.
  save(`icon-fg-${d}`, { w: f, h: f, markOnly: true, ratio: 0.44, transparent: true }, dir, 'ic_launcher_foreground.png');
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
  save(`splash-${dir}`, { w, h, ratio: 0.72 }, path.join(RES, dir), 'splash.png');
}

// Human previews (committed so the design is easy to check later).
const previews = path.join(ROOT, 'tests', 'screens');
fs.mkdirSync(previews, { recursive: true });
fs.copyFileSync(render('preview-icon', { w: 1024, h: 1024, markOnly: true, circle: true, ratio: 0.62 }),
  path.join(previews, 'icon-preview.png'));
fs.copyFileSync(render('preview-icon-square', { w: 1024, h: 1024, markOnly: true, ratio: 0.78 }),
  path.join(previews, 'icon-preview-square.png'));
fs.copyFileSync(render('preview-splash', { w: 390, h: 844, ratio: 0.72 }),
  path.join(previews, 'splash-preview.png'));
// What a circular launcher shows for the adaptive icon (72dp mask of 108dp).
fs.copyFileSync(render('preview-adaptive', { w: 1024, h: 1024, markOnly: true, circle: true, maskRatio: 0.667, ratio: 0.44 }),
  path.join(previews, 'icon-preview-adaptive.png'));
console.log(`  tests/screens/icon-preview.png, icon-preview-square.png, icon-preview-adaptive.png, splash-preview.png`);

fs.rmSync(tmp, { recursive: true, force: true });
console.log('assets done');
