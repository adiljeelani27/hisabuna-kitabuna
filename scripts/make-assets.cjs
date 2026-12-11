// Generates the Android launcher icons and splash screens with the
// Hisabuna Kitabuna identity: dark charcoal, lime HK monogram, lime wordmark.
// Headless Chrome renders the SVG; no external services.
// Run with: node scripts/make-assets.cjs
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

const ROOT = path.join(__dirname, '..');
const RES = path.join(ROOT, 'android', 'app', 'src', 'main', 'res');
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

const BG = '#242020';
const LIME = '#E5F489';

const fontB64 = fs.readFileSync(path.join(ROOT, 'www', 'fonts', 'jost-600.woff2')).toString('base64');

// The mark is drawn on its own 1024 grid: H at x 190..482, K arms to x 830.
// The dot sits in the open angle of the K.
const MARK = `
  <g fill="${LIME}">
    <rect x="190" y="160" width="102" height="502"/>
    <rect x="380" y="160" width="102" height="502"/>
    <rect x="190" y="360" width="292" height="102"/>
    <polygon points="482,462 830,255 830,152 482,360"/>
    <polygon points="482,360 830,570 830,662 482,462"/>
    <circle cx="650" cy="411" r="36"/>
  </g>`;

const WORD = `
  <text x="512" y="838" text-anchor="middle" font-family="Jost" font-weight="600"
        font-size="50" letter-spacing="12.5" fill="${LIME}">HISABUNA KITABUNA</text>`;

const MARK_BOX = { x1: 190, y1: 152, x2: 830, y2: 662 };
const FULL_BOX = { x1: 122, y1: 152, x2: 902, y2: 845 };

function svg({ w, h, markOnly = false, circle = false, ratio = 0.8, bg = BG }) {
  const box = markOnly ? MARK_BOX : FULL_BOX;
  const bw = box.x2 - box.x1;
  const bh = box.y2 - box.y1;
  const scale = (Math.min(w, h) * ratio) / Math.max(bw, bh);
  const cx = w / 2;
  const cy = h / 2;
  const tx = cx - ((box.x1 + box.x2) / 2) * scale;
  const ty = cy - ((box.y1 + box.y2) / 2) * scale;
  const clip = circle
    ? `<clipPath id="c"><circle cx="${cx}" cy="${cy}" r="${Math.min(w, h) / 2}"/></clipPath>`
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
    @font-face { font-family: 'Jost'; font-weight: 600; src: url(data:font/woff2;base64,${fontB64}) format('woff2'); }
    html, body { margin: 0; padding: 0; background: transparent; overflow: hidden; }
    svg { display: block; }
  </style></head><body>${svgMarkup}</body></html>`;
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cashbook-assets-'));

function render(name, { w, h, transparent = false, ...rest }) {
  const htmlPath = path.join(tmp, `${name}.html`);
  const outPath = path.join(tmp, `${name}.png`);
  fs.writeFileSync(htmlPath, htmlFor(svg({ w, h, bg: transparent ? '' : BG, ...rest })));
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
  save(`icon-${d}`, { w: s, h: s, markOnly: true, ratio: 0.82 }, dir, 'ic_launcher.png');
  save(`icon-round-${d}`, { w: s, h: s, markOnly: true, circle: true, ratio: 0.72 }, dir, 'ic_launcher_round.png');
  const f = Math.round(108 * scale);
  save(`icon-fg-${d}`, { w: f, h: f, markOnly: true, ratio: 0.56, transparent: true }, dir, 'ic_launcher_foreground.png');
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
  save(`splash-${dir}`, { w, h, ratio: 0.62 }, path.join(RES, dir), 'splash.png');
}

// Human previews (committed so the design is easy to check later).
const previews = path.join(ROOT, 'tests', 'screens');
fs.mkdirSync(previews, { recursive: true });
fs.copyFileSync(render('preview-icon', { w: 1024, h: 1024, markOnly: true, ratio: 0.72 }), path.join(previews, 'icon-preview.png'));
fs.copyFileSync(render('preview-splash', { w: 390, h: 844, ratio: 0.58 }), path.join(previews, 'splash-preview.png'));
console.log(`  tests/screens/icon-preview.png, splash-preview.png`);

fs.rmSync(tmp, { recursive: true, force: true });
console.log('assets done');
